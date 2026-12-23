// Edge Function "api": único punto de escritura de salas y partidas.
// El navegador envía INTENCIONES; aquí se validan, se tiran los dados y se guarda el estado oficial.
//   rooms.ts → sala de espera y bots · game.ts → jugadas, turnos automáticos y recuperación · progress/social/moderation/payments → el resto.
import { admin, Fail, logServer, must, UUID } from './lib.ts';
import { progressOps } from './progress.ts';
import { socialOps } from './social.ts';
import { paymentOps, type AuthUser } from './payments.ts';
import { moderationOps, assertNotBanned, cleanText } from './moderation.ts';
import { RuleError, type Action } from '../_shared/engine/index.ts';
import { code, COLORS, getRoom, leaveLobby, members, roomOps, TOKENS } from './rooms.ts';
import { cronTick, play, tickOp } from './game.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
// `now` calibra el reloj del cliente con el del servidor.
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b && typeof b === 'object' ? { ...(b as object), now: Date.now() } : b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const ACTIONS = ['roll', 'buy', 'decline', 'bid', 'pass', 'build', 'sell', 'mortgage', 'unmortgage', 'payFine', 'useCard', 'payDebt', 'bankrupt', 'endTurn', 'resign', 'propose', 'useSpecial', 'counterTrade', 'acceptTrade', 'rejectTrade', 'cancelTrade'];
const GUARDED = new Set(['create', 'join', 'setPlayer', 'start', 'action', 'addBot', 'fillBots', 'setBot', 'clearBots', 'rematch', 'queueJoin', 'chat', 'emote', 'invite', 'friendRequest', 'setName']);

// deno-lint-ignore no-explicit-any
async function handle(uid: string, b: any, user?: AuthUser) {
  if (GUARDED.has(b.op)) await assertNotBanned(uid); // cuentas suspendidas: no pueden crear/entrar a salas, jugar ni chatear
  if (b.op === 'create' || b.op === 'join' || b.op === 'setPlayer') { await cleanText(b.name, 'nombre'); await cleanText(b.roomName, 'nombre de la sala'); }
  switch (b.op) {
    case 'leave': {
      const room = await getRoom(b.roomId);
      if (room.status === 'lobby') return await leaveLobby(uid, room.id);
      if (room.status === 'playing') return await play(uid, room.id, crypto.randomUUID(), { type: 'resign' });
      return { ok: true };
    }
    case 'action': {
      must(typeof b.actionId === 'string' && UUID.test(b.actionId), 'actionId inválido');
      must(b.action && ACTIONS.includes(b.action.type), `Acción desconocida: ${b.action?.type ?? 'sin tipo'}`);
      return await play(uid, b.roomId, b.actionId, b.action as Action);
    }
    case 'tick': return await tickOp(uid, b.roomId);
    default: {
      const r = (await roomOps(uid, b)) ?? (await moderationOps(uid, b, { getRoom, members, play })) ?? (await progressOps(uid, b)) ?? (await paymentOps(uid, b, user)) ?? (await socialOps(uid, b, { getRoom, members, code, TOKENS, COLORS }));
      if (r === undefined) throw new Fail('Operación desconocida');
      return r;
    }
  }
}

/** Comparación en tiempo constante para el secreto de la ejecución programada. */
function sameSecret(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length; for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  let op = '', uid = '';
  try {
    const cron = req.headers.get('x-cron-secret');
    if (cron !== null) { // ejecución programada (pg_cron): no es una persona, se identifica con un secreto que solo conoce la base y esta función
      const expected = Deno.env.get('CRON_SECRET');
      if (!expected || !sameSecret(cron, expected)) return json({ error: 'No autorizado' }, 401);
      op = 'cronTick'; return json(await cronTick());
    }
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return json({ error: 'Sesión no válida' }, 401);
    uid = data.user.id;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') return json({ error: 'Solicitud inválida' }, 400);
    op = String(body.op ?? '');
    return json(await handle(uid, body, data.user));
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message }, e.status);
    if (e instanceof RuleError) return json({ error: e.message }, 400); // jugada ilegal o fuera de turno: es normal, no es un fallo
    const m = (e as Error)?.message || 'Error';
    await logServer('error', op || 'api', m, { userId: uid || undefined }, { stack: (e as Error)?.stack?.split('\n').slice(0, 4) });
    // Errores de programación (nunca son mensajes para la persona): respuesta genérica. Los demás módulos (pagos, etc.) conservan su mensaje propio.
    if (e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError || e instanceof SyntaxError) return json({ error: 'Error inesperado del servidor, inténtalo otra vez' }, 500);
    return json({ error: m }, 400);
  }
});
