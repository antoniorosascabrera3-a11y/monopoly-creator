// Edge Function "api": único punto de escritura de salas y partidas.
// El navegador envía INTENCIONES; aquí se validan, se tiran los dados y se guarda el estado oficial.
import { admin, Fail, must, rng, UUID } from './lib.ts';
import { finalizeIfOver, progressOps } from './progress.ts';
import { socialOps } from './social.ts';
import { paymentOps, type AuthUser } from './payments.ts';
import { moderationOps, assertNotBanned, cleanText } from './moderation.ts';
import { applyAction, applyTimeout, classicConfig, createGame, modeConfig, sanitizeConfig, maxPlayersFor, FREE_PIECE_TOKENS, pieceOfToken, planClaim, freeToken, dedupePieces, TIMER_CONFIG, type Action } from '../_shared/engine/index.ts';
import { holdersOf, usedTokens, usedColors, insertPlayer, updatePlayer, favoriteToken, rememberPiece, assertCanUsePiece, type BotRow, type RPRow } from './lobby.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
// `now` calibra el reloj del cliente con el del servidor.
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b && typeof b === 'object' ? { ...(b as object), now: Date.now() } : b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const TOKENS = [...FREE_PIECE_TOKENS]; // por defecto cada jugador recibe una pieza 3D libre (las de pago solo si las eligió y las posee)
/** Capacidad de la sala: la elegida al crearla, sin pasar del tope del tablero. */
const capOf = (room: { max_players?: number | null; config: { board: unknown[] } }) => Math.min(room.max_players ?? 8, maxPlayersFor(room.config.board.length));
const COLORS = ['#e11d48', '#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#0891b2', '#db2777', '#475569'];
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ACTIONS = ['roll', 'buy', 'decline', 'bid', 'pass', 'build', 'sell', 'mortgage', 'unmortgage', 'payFine', 'useCard', 'payDebt', 'bankrupt', 'endTurn', 'resign', 'propose', 'useSpecial', 'counterTrade', 'acceptTrade', 'rejectTrade', 'cancelTrade'];

const code = () => Array.from({ length: 5 }, () => ALPHABET[Math.floor(rng() * ALPHABET.length)]).join('');
const cleanName = (v: unknown) => { const n = typeof v === 'string' ? v.trim().slice(0, 20) : ''; must(n, 'Escribe un nombre de jugador'); return n; };
const cleanToken = (v: unknown) => {
  must(typeof v === 'string' && v.length > 0, 'Ficha inválida');
  const t = v as string;
  if (t.startsWith('3d:')) { must(pieceOfToken(t), 'Pieza 3D desconocida'); return t; }
  must(t.length <= 8 || (t.startsWith('data:image/') && t.length < 30000), 'Ficha inválida'); return t;
};
const cleanRoomName = (v: unknown, host: string) => { const n = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, 30) : ''; return n || `Sala de ${host}`; };
const cleanColor = (v: unknown) => { must(typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v), 'Color inválido'); return v as string; };

async function getRoom(roomId: unknown) {
  must(typeof roomId === 'string' && UUID.test(roomId), 'Sala inválida');
  const { data } = await admin.from('rooms').select('*').eq('id', roomId).maybeSingle();
  must(data, 'La sala no existe', 404);
  return data!;
}
async function members(roomId: string) {
  const { data } = await admin.from('room_players').select('*').eq('room_id', roomId).order('joined_at');
  return data ?? [];
}

const GUARDED = new Set(['create', 'join', 'setPlayer', 'start', 'action', 'addBot', 'rematch', 'queueJoin', 'chat', 'emote', 'invite', 'friendRequest', 'setName']);

// deno-lint-ignore no-explicit-any
async function handle(uid: string, b: any, user?: AuthUser) {
  if (GUARDED.has(b.op)) await assertNotBanned(uid); // cuentas suspendidas: no pueden crear/entrar a salas, jugar ni chatear
  if (b.op === 'create' || b.op === 'join' || b.op === 'setPlayer') { await cleanText(b.name, 'nombre'); await cleanText(b.roomName, 'nombre de la sala'); }
  switch (b.op) {
    case 'create': {
      const name = cleanName(b.name);
      const mode = typeof b.mode === 'string' && /^[a-z]{3,12}$/.test(b.mode) ? b.mode : 'classic';
      let config = b.config ? sanitizeConfig(b.config) : classicConfig();
      if (mode !== 'custom' && mode !== 'classic') config = sanitizeConfig(modeConfig(mode as never, config));
      const cap = maxPlayersFor(config.board.length); const maxPlayers = Math.max(2, Math.min(cap, Math.floor(Number(b.maxPlayers)) || cap));
      for (let i = 0; i < 8; i++) {
        const { data, error } = await admin.from('rooms').insert({ code: code(), host: uid, config, mode, max_players: maxPlayers, is_public: b.isPublic === true, name: cleanRoomName(b.roomName, name) }).select('id, code').single();
        if (error) { if (error.code === '23505') continue; throw new Fail('No se pudo crear la sala'); }
        const fav = await favoriteToken(uid);
        await insertPlayer({ room_id: data.id, user_id: uid, name, token: fav ?? TOKENS[0], color: COLORS[0], token_set: !!fav });
        return { roomId: data.id, code: data.code };
      }
      throw new Fail('No se pudo generar un código único, inténtalo de nuevo');
    }
    case 'join': {
      const c = String(b.code ?? '').trim().toUpperCase();
      must(/^[A-Z0-9]{5}$/.test(c), 'El código debe tener 5 caracteres');
      const { data: room } = await admin.from('rooms').select('*').eq('code', c).maybeSingle();
      must(room, 'No existe una sala con ese código', 404);
      must(!(await admin.from('room_kicks').select('user_id').eq('room_id', room!.id).eq('user_id', uid).maybeSingle()).data, 'Fuiste expulsado de esta sala', 403);
      const list = await members(room!.id);
      if (list.some((m) => m.user_id === uid)) return { roomId: room!.id, code: c }; // reconexión
      must(room!.status === 'lobby', 'La partida ya empezó');
      must(!room!.ranked, 'Las partidas clasificatorias solo se entran por la cola', 403);
      const cap = capOf(room!); must(list.length + (room!.bots?.length ?? 0) < cap, `La sala está llena (máximo ${cap} jugadores)`);
      const name = cleanName(b.name);
      const bots = (room!.bots ?? []) as BotRow[]; const fav = await favoriteToken(uid);
      const token = freeToken(usedTokens(list as RPRow[], bots), TOKENS, fav); // la favorita si está libre; si no, la primera libre (contando también las de los bots)
      const color = COLORS.find((x) => !usedColors(list as RPRow[], bots).has(x)) ?? COLORS[0];
      const { error } = await insertPlayer({ room_id: room!.id, user_id: uid, name, token, color, token_set: !!fav && token === fav });
      must(!error, 'No se pudo entrar a la sala');
      return { roomId: room!.id, code: c };
    }
    case 'setPlayer': {
      const room = await getRoom(b.roomId); must(room.status === 'lobby', 'La partida ya empezó');
      const list = (await members(room.id)) as RPRow[]; must(list.some((m) => m.user_id === uid), 'No estás en esta sala', 403);
      const bots = (room.bots ?? []) as BotRow[];
      const patch: Record<string, unknown> = {};
      if (b.name !== undefined) patch.name = cleanName(b.name);
      if (b.token !== undefined) {
        const tok = cleanToken(b.token);
        if (pieceOfToken(tok)) { // pieza 3D: libre, o de alguien a quien se le asignó sola (recibe otra), o de un bot (recibe otra)
          await assertCanUsePiece(uid, tok); // las premium solo si las compró
          const plan = planClaim(holdersOf(list, bots), uid, tok, TOKENS); must(plan.ok, plan.ok ? '' : plan.error);
          if (plan.ok) {
            for (const mv of plan.moves) {
              if (mv.bot) await admin.from('rooms').update({ bots: bots.map((x) => (x.id === mv.id ? { ...x, token: mv.token } : x)) }).eq('id', room.id);
              else await updatePlayer(room.id, mv.id, { token: mv.token, token_set: false });
            }
          }
        } else must(!list.some((m) => m.user_id !== uid && m.token === tok), 'Esa ficha ya está en uso'); // emoji o imagen
        patch.token = tok; patch.token_set = true;
      }
      if (b.color !== undefined) { const c = cleanColor(b.color); must(!usedColors(list, bots, uid).has(c), 'Ese color ya está en uso'); patch.color = c; }
      await updatePlayer(room.id, uid, patch);
      if (typeof patch.token === 'string') await rememberPiece(uid, patch.token);
      return { ok: true };
    }
    case 'leave': {
      const room = await getRoom(b.roomId);
      if (room.status === 'lobby') {
        await admin.from('room_players').delete().eq('room_id', room.id).eq('user_id', uid);
        const left = await members(room.id);
        if (!left.length) await admin.from('rooms').delete().eq('id', room.id);
        else if (room.host === uid) await admin.from('rooms').update({ host: left[0].user_id }).eq('id', room.id);
        return { ok: true };
      }
      if (room.status === 'playing') return await play(uid, room.id, crypto.randomUUID(), { type: 'resign' });
      return { ok: true };
    }
    case 'start': {
      const room = await getRoom(b.roomId);
      must(room.host === uid, 'Solo el anfitrión puede iniciar', 403);
      must(room.status === 'lobby', 'La partida ya empezó');
      const list = await members(room.id); const bots = (room.bots ?? []) as { id: string; name: string; token: string; color: string; level: 'easy' | 'normal' | 'hard' }[];
      must(list.length + bots.length >= 2, 'Se necesitan al menos 2 jugadores');
      must(!(room.ranked && bots.length), 'No hay bots en partidas clasificatorias');
      const roster = dedupePieces([...list.map((m) => ({ id: m.user_id, name: m.name, token: m.token, color: m.color })), ...bots.map((x) => ({ id: x.id, name: x.name, token: x.token, color: x.color, bot: x.level }))], TOKENS); // sin fichas 3D repetidas
      const state = createGame(roster, room.config, rng, Date.now());
      const { error } = await admin.from('game_states').insert({ room_id: room.id, state, version: 0 });
      must(!error, 'No se pudo iniciar la partida');
      await admin.from('rooms').update({ status: 'playing' }).eq('id', room.id);
      return { ok: true };
    }
    case 'action': {
      must(typeof b.actionId === 'string' && UUID.test(b.actionId), 'actionId inválido');
      must(b.action && ACTIONS.includes(b.action.type), `Acción desconocida: ${b.action?.type ?? 'sin tipo'}`);
      return await play(uid, b.roomId, b.actionId, b.action as Action);
    }
    case 'addBot': {
      const room = await getRoom(b.roomId); must(room.host === uid, 'Solo el anfitrión', 403); must(room.status === 'lobby', 'La partida ya empezó'); must(!room.ranked, 'No hay bots en clasificatorias');
      const level = ['easy', 'normal', 'hard'].includes(b.level) ? b.level : 'normal';
      const list = await members(room.id); const bots = [...(room.bots ?? [])]; must(list.length + bots.length < capOf(room), 'La sala está llena');
      const n = bots.length + 1; const used = usedTokens(list as RPRow[], bots as BotRow[]);
      const usedC = usedColors(list as RPRow[], bots as BotRow[]);
      bots.push({ id: `bot-${crypto.randomUUID().slice(0, 8)}`, name: `Bot ${n} (${level === 'easy' ? 'fácil' : level === 'hard' ? 'difícil' : 'normal'})`, token: TOKENS.find((t) => !used.has(t)) ?? TOKENS[0], color: COLORS.find((c) => !usedC.has(c)) ?? COLORS[0], level });
      await admin.from('rooms').update({ bots }).eq('id', room.id); return { ok: true };
    }
    case 'removeBot': {
      const room = await getRoom(b.roomId); must(room.host === uid, 'Solo el anfitrión', 403); must(room.status === 'lobby', 'La partida ya empezó');
      await admin.from('rooms').update({ bots: (room.bots ?? []).filter((x: { id: string }) => x.id !== b.botId) }).eq('id', room.id); return { ok: true };
    }
    case 'setBotReplace': {
      const room = await getRoom(b.roomId); must(room.host === uid, 'Solo el anfitrión', 403); must(room.status === 'lobby', 'La partida ya empezó'); must(!room.ranked, 'No en clasificatorias');
      await admin.from('rooms').update({ config: { ...room.config, rules: { ...room.config.rules, botReplace: b.value === true } } }).eq('id', room.id); return { ok: true };
    }
    case 'rematch': { // revancha: la primera persona crea la sala nueva con la misma configuración; las demás aceptan entrando
      const room = await getRoom(b.roomId); must(room.status === 'finished', 'La partida aún no terminó'); must(!room.ranked, 'No hay revancha en clasificatorias');
      const list = await members(room.id); const me = list.find((m) => m.user_id === uid); must(me, 'No participaste en esta partida', 403);
      let next = room.next_room as string | null;
      if (!next) {
        for (let i = 0; i < 8 && !next; i++) {
          const { data, error } = await admin.from('rooms').insert({ code: code(), host: uid, config: room.config, mode: room.mode, name: room.name, is_public: false, bots: room.bots ?? [] }).select('id').single();
          if (error) { if (error.code === '23505') continue; throw new Fail('No se pudo crear la revancha'); }
          const { data: set } = await admin.from('rooms').update({ next_room: data.id }).eq('id', room.id).is('next_room', null).select('id');
          if (!set?.length) { await admin.from('rooms').delete().eq('id', data.id); next = (await getRoom(room.id)).next_room; } else next = data.id;
        }
      }
      must(next, 'No se pudo crear la revancha');
      const nl = await members(next!);
      if (!nl.some((m) => m.user_id === uid)) {
        const { data: nr } = await admin.from('rooms').select('host').eq('id', next!).single();
        if (!nl.length && nr) await admin.from('rooms').update({ host: uid }).eq('id', next!);
        const nb = ((await admin.from('rooms').select('bots').eq('id', next!).single()).data?.bots ?? []) as BotRow[];
        const keep = pieceOfToken(me!.token) ? me!.token : null; const tk = freeToken(usedTokens(nl as RPRow[], nb), TOKENS, keep); // conserva la pieza que tenía si sigue libre
        await insertPlayer({ room_id: next, user_id: uid, name: me!.name, token: tk, color: COLORS.find((c) => !usedColors(nl as RPRow[], nb).has(c)) ?? me!.color, token_set: !!keep && tk === keep && (me as RPRow).token_set !== false });
      }
      const { data: nroom } = await admin.from('rooms').select('code').eq('id', next!).single();
      return { roomId: next, code: nroom?.code };
    }
    case 'tick': return await tick(uid, b.roomId);
    default: {
      const r = (await moderationOps(uid, b, { getRoom, members, play })) ?? (await progressOps(uid, b)) ?? (await paymentOps(uid, b, user)) ?? (await socialOps(uid, b, { getRoom, members, code, TOKENS, COLORS }));
      if (r === undefined) throw new Fail('Operación desconocida');
      return r;
    }
  }
}

async function finishRoom(room: { id: string; config: unknown; ranked?: boolean; mode?: string }, state: unknown) {
  await admin.from('rooms').update({ status: 'finished' }).eq('id', room.id);
  try { await finalizeIfOver(room, state); } catch (e) { console.error('finalize', (e as Error).message); } // la partida ya terminó; un fallo de premios no la bloquea (se puede reintentar)
}

async function play(uid: string, roomId: string, actionId: string, action: Action) {
  const room = await getRoom(roomId);
  must(room.status === 'playing', 'La partida no está en curso');
  must((await members(room.id)).some((m) => m.user_id === uid), 'No participas en esta partida', 403);
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: gs } = await admin.from('game_states').select('state, version').eq('room_id', room.id).single();
    must(gs, 'No hay estado de partida', 404);
    const now = Date.now();
    // Si el tiempo ya venció (más allá de un margen por la red), primero se resuelve el vencimiento y la jugada tardía se rechaza.
    const tm = gs!.state.timer;
    if (tm && now > tm.deadline + TIMER_CONFIG.lateToleranceMs && gs!.state.phase !== 'over') { await tick(uid, roomId); throw new Fail('Se acabó el tiempo: la jugada llegó tarde'); }
    const next = applyAction(gs!.state, action, uid, room.config, rng, now); // lanza Error con el motivo si es ilegal
    const ins = await admin.from('game_actions').insert({ room_id: room.id, action_id: actionId, user_id: uid, action, version: gs!.version + 1 });
    if (ins.error) { if (ins.error.code === '23505') return { ok: true, duplicate: true }; throw new Fail('No se pudo registrar la jugada'); }
    const { data: upd } = await admin.from('game_states')
      .update({ state: next, version: gs!.version + 1, updated_at: new Date().toISOString() })
      .eq('room_id', room.id).eq('version', gs!.version).select('version');
    if (upd?.length) {
      if (next.phase === 'over') await finishRoom(room, next);
      return { ok: true };
    }
    await admin.from('game_actions').delete().eq('room_id', room.id).eq('action_id', actionId); // otro jugador se adelantó: reintentar
  }
  throw new Fail('Hubo mucha actividad simultánea, inténtalo otra vez', 409);
}

/**
 * Vencimiento de temporizadores, decidido SOLO por el servidor. Cualquier miembro de la sala puede llamarlo (el cliente lo hace
 * cuando ve vencer la cuenta, aunque el jugador activo esté desconectado); si no venció, no hace nada. El control de versión
 * y la tabla de acciones evitan lanzamientos duplicados o cambios de turno incorrectos si coincide con una jugada manual.
 */
async function tick(uid: string, roomId: unknown) {
  const room = await getRoom(roomId);
  must((await members(room.id)).some((m) => m.user_id === uid), 'No participas en esta partida', 403);
  if (room.status !== 'playing') return { ok: true, idle: true };
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: gs } = await admin.from('game_states').select('state, version').eq('room_id', room.id).single();
    must(gs, 'No hay estado de partida', 404);
    const now = Date.now(); const t = gs!.state.timer;
    if (!t || gs!.state.phase === 'over') return { ok: true, idle: true };
    if (now < t.deadline) return { ok: true, waitMs: t.deadline - now };
    const r = applyTimeout(gs!.state, room.config, rng, now);
    const ins = await admin.from('game_actions').insert({ room_id: room.id, action_id: crypto.randomUUID(), user_id: r.actor, action: { ...r.action, timeout: true, deadline: t.deadline }, version: gs!.version + 1 });
    if (ins.error) throw new Fail('No se pudo registrar el vencimiento');
    const { data: upd } = await admin.from('game_states').update({ state: r.state, version: gs!.version + 1, updated_at: new Date().toISOString() }).eq('room_id', room.id).eq('version', gs!.version).select('version');
    if (upd?.length) { if (r.state.phase === 'over') await finishRoom(room, r.state); return { ok: true, expired: true }; }
    await admin.from('game_actions').delete().eq('room_id', room.id).eq('version', gs!.version + 1).eq('user_id', r.actor).filter('action->>timeout', 'eq', 'true');
  }
  return { ok: true, busy: true };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return json({ error: 'Sesión no válida' }, 401);
    return json(await handle(data.user.id, await req.json(), data.user));
  } catch (e) {
    return json({ error: (e as Error).message || 'Error' }, e instanceof Fail ? e.status : 400);
  }
});
