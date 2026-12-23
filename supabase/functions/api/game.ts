// Partida: jugadas de las personas, turnos automáticos (bots y vencimientos) y recuperación de partidas detenidas.
//
// Cada cambio del estado pasa por `game_apply` (SQL): comprueba la versión, guarda el estado nuevo y el historial en UNA transacción.
// Si dos procesos intentan avanzar la misma partida a la vez, solo uno gana; el otro ve «stale» y vuelve a leer. Los pasos automáticos
// usan un identificador determinista (sala + versión), así que ejecutar dos veces el mismo paso nunca lo aplica dos veces.
import { admin, dbError, fail, Fail, logServer, must, rng, rpc, sleep, uuidFrom } from './lib.ts';
import { finalizeIfOver } from './progress.ts';
import { applyAction, applyTimeoutSafe, RuleError, TIMER_CONFIG, type Action, type GameState } from '../_shared/engine/index.ts';
import { getRoom, members, type RoomRow } from './rooms.ts';

/** Cuánto puede esperar una llamada `tick` de un navegador a que venza el siguiente turno automático (así un bot juega a su ritmo con una sola llamada). */
export const TICK_BUDGET_MS = 20_000;
/** Presupuesto de una ejecución programada (pg_cron). Debe quedar muy por debajo del límite de la función. */
export const CRON_BUDGET_MS = 35_000;
const MAX_STEPS = 400; // tope de pasos automáticos por ejecución (una partida normal necesita muchos menos)

interface Cur { state: GameState; version: number }
interface ApplyRes { ok: boolean; duplicate?: boolean; version?: number; error?: string }
type Actor = { id: string; type: 'human' | 'bot' | 'system'; user: string | null };

async function loadState(roomId: string): Promise<Cur | null> {
  const { data, error } = await admin.from('game_states').select('state, version').eq('room_id', roomId).maybeSingle();
  if (error) throw await dbError('loadState', error, 'No se pudo leer la partida, inténtalo de nuevo', { roomId });
  return data ? { state: data.state as GameState, version: data.version as number } : null;
}

async function commit(roomId: string, expected: number, actionId: string, who: Actor, action: unknown, state: GameState): Promise<ApplyRes> {
  return await rpc<ApplyRes>('game_apply', {
    p_room: roomId, p_expected: expected, p_action_id: actionId, p_actor_id: who.id, p_actor_type: who.type, p_user: who.user, p_action: action, p_state: state,
    p_due_ms: state.phase === 'over' ? null : (state.timer?.deadline ?? null), p_over: state.phase === 'over',
  }, 'game_apply', 'No se pudo guardar la jugada, inténtalo otra vez', { roomId });
}

/** Resultados y premios de una partida terminada. La sala ya quedó «finished» dentro de `game_apply`; si esto falla, `cronTick` lo reintenta. */
export async function finishRoom(room: Pick<RoomRow, 'id' | 'config' | 'ranked' | 'mode'>, state: unknown) {
  try { await finalizeIfOver(room, state); } catch (e) { await logServer('error', 'finalize', (e as Error).message, { roomId: room.id }); }
}

/** Jugada de una persona. Reintenta con el estado vigente si otra jugada se adelantó, y es idempotente por `actionId`. */
export async function play(uid: string, roomId: string, actionId: string, action: Action) {
  const room = await getRoom(roomId);
  must(room.status === 'playing', 'La partida no está en curso');
  must((await members(room.id)).some((m) => m.user_id === uid), 'No participas en esta partida', 403);
  for (let attempt = 0; attempt < 5; attempt++) {
    const cur = await loadState(room.id); must(cur, 'No hay estado de partida', 404);
    const { state, version } = cur!; const now = Date.now(); const tm = state.timer;
    // Si el tiempo ya venció (más allá de un margen por la red), primero se resuelve el vencimiento y la jugada tardía se rechaza.
    if (tm && now > tm.deadline + TIMER_CONFIG.lateToleranceMs && state.phase !== 'over') { await advanceRoom(room.id, { maxSteps: 1, budgetMs: 0 }); fail('Se acabó el tiempo: la jugada llegó tarde'); }
    const next = applyAction(state, action, uid, room.config, rng, now); // lanza RuleError con el motivo si la jugada es ilegal
    const res = await commit(room.id, version, actionId, { id: uid, type: 'human', user: uid }, action, next);
    if (res.ok) { if (next.phase === 'over' && !res.duplicate) await finishRoom(room, next); return res.duplicate ? { ok: true, duplicate: true } : { ok: true }; }
    if (res.error === 'stale') {
      // Otra jugada se adelantó. Si la que se adelantó es ESTA MISMA (doble clic, reintento de red), ya está aplicada: no se repite ni se rechaza.
      const { data: seen, error: seenErr } = await admin.from('game_actions').select('id').eq('room_id', room.id).eq('action_id', actionId).maybeSingle();
      if (seenErr) throw await dbError('play', seenErr, 'No se pudo guardar la jugada, inténtalo otra vez', { roomId: room.id, userId: uid });
      if (seen) return { ok: true, duplicate: true };
      await sleep(15 * (attempt + 1)); continue; // si no, se vuelve a calcular con el estado vigente
    }
    throw new Fail('No se pudo registrar la jugada');
  }
  throw new Fail('Hubo mucha actividad simultánea, inténtalo otra vez', 409);
}

export interface AdvanceRes { steps: number; idle?: boolean; waitMs?: number; busy?: boolean; over?: boolean; error?: string }

/**
 * Hace avanzar la partida mientras haya turnos automáticos vencidos: jugadas de bots (a su ritmo natural) y vencimientos de tiempo de las
 * personas. Lo usan los navegadores (`tick`) y la ejecución programada (`cronTick`); es seguro que corran a la vez.
 * Espera hasta `budgetMs` a que venza el siguiente temporizador; si falta más que eso, devuelve cuánto falta.
 */
export async function advanceRoom(roomId: string, o: { budgetMs?: number; maxSteps?: number } = {}): Promise<AdvanceRes> {
  const t0 = Date.now(); const budget = o.budgetMs ?? 0; const maxSteps = o.maxSteps ?? MAX_STEPS;
  const room = await getRoom(roomId);
  if (room.status !== 'playing') return { steps: 0, idle: true };
  let steps = 0, conflicts = 0;
  let cur = await loadState(roomId);
  for (;;) {
    if (!cur) return { steps, idle: true };
    const { state, version } = cur; const tm = state.timer;
    if (!tm || state.phase === 'over') return { steps, idle: true, over: state.phase === 'over' };
    const now = Date.now();
    if (now < tm.deadline) { // todavía no toca: esperar si cabe en el presupuesto
      const wait = tm.deadline - now;
      if (steps >= maxSteps || Date.now() - t0 + wait > budget) return { steps, waitMs: wait };
      await sleep(wait + 15); cur = await loadState(roomId); continue; // pudo haber jugadas mientras esperaba
    }
    if (steps >= maxSteps) return { steps, busy: true };
    let r: ReturnType<typeof applyTimeoutSafe>;
    try { r = applyTimeoutSafe(state, room.config, rng, now); } catch (e) {
      if (e instanceof RuleError) return { steps, waitMs: 250 }; // el reloj de otra instancia iba unos milisegundos por delante: se reintenta enseguida
      await logServer('error', 'advance', `No se pudo calcular el turno automático: ${(e as Error).message}`, { roomId }, { phase: state.phase, turn: state.turn, version });
      return { steps, error: 'engine' };
    }
    const isBot = !!state.players.find((p) => p.id === r.actor)?.bot;
    // Las jugadas de bots se anotan como «bot» y los vencimientos de tiempo de una persona como «system»: nunca se atribuyen a una cuenta.
    const who: Actor = isBot ? { id: r.actor, type: 'bot', user: null } : { id: 'system', type: 'system', user: null };
    const action = { ...r.action, timeout: true, deadline: tm.deadline, ...(isBot ? {} : { for: r.actor }), ...(r.recovered ? { recovered: true } : {}) };
    const res = await commit(roomId, version, await uuidFrom(`${roomId}:${version + 1}:auto`), who, action, r.state);
    if (res.ok) {
      conflicts = 0;
      if (res.duplicate) { cur = await loadState(roomId); continue; } // otro proceso ya hizo este mismo paso
      steps++;
      if (r.recovered) await logServer('warn', 'advance', `Un turno automático falló y se aplicó una acción segura: ${r.recovered}`, { roomId }, { actor: r.actor, applied: r.action, phase: state.phase });
      if (r.state.phase === 'over') { await finishRoom(room, r.state); return { steps, idle: true, over: true }; }
      cur = { state: r.state, version: version + 1 }; continue;
    }
    if (res.error === 'stale') { if (++conflicts > 6) return { steps, busy: true }; await sleep(20 * conflicts); cur = await loadState(roomId); continue; }
    await logServer('error', 'advance', `game_apply respondió ${res.error ?? 'sin motivo'}`, { roomId }, { version });
    return { steps, error: res.error ?? 'unknown' };
  }
}

/**
 * Vencimiento de temporizadores, decidido SOLO por el servidor. Cualquier miembro de la sala puede llamarlo (el navegador lo hace cuando ve
 * vencer la cuenta, aunque el jugador activo esté desconectado); si no venció nada, no hace nada. A diferencia de antes, una sola llamada
 * encadena los turnos de los bots a su ritmo hasta que le toque a una persona (o se agote el presupuesto), sin depender de muchas llamadas.
 */
export async function tickOp(uid: string, roomId: unknown) {
  const room = await getRoom(roomId);
  must((await members(room.id)).some((m) => m.user_id === uid), 'No participas en esta partida', 403);
  if (room.status !== 'playing') return { ok: true, idle: true };
  const r = await advanceRoom(room.id, { budgetMs: TICK_BUDGET_MS });
  if (r.error) throw new Fail('No se pudo avanzar la partida, inténtalo otra vez', 503);
  return { ok: true, ...(r.steps ? { expired: true, steps: r.steps } : {}), ...(r.idle ? { idle: true } : {}), ...(r.waitMs !== undefined && !r.steps ? { waitMs: r.waitMs } : {}), ...(r.busy ? { busy: true } : {}) };
}

/**
 * Ejecución programada (pg_cron → Edge Function): lo que NO depende de que haya un navegador abierto.
 *  1. Avanza las partidas con un turno automático vencido hace más de 8 s (bots detenidos, tiempos de jugadores ausentes).
 *  2. Cierra sin premios las partidas en las que no hubo ningún humano en 45 minutos.
 *  3. Reintenta guardar los resultados de partidas terminadas que no quedaron registradas.
 */
export async function cronTick() {
  const t0 = Date.now(); const out = { rooms: 0, steps: 0, reaped: 0, finalized: 0, errors: 0 };
  const due = await rpc<{ room_id: string }[]>('due_rooms', { p_grace_seconds: 8, p_limit: 20 }, 'cron', 'No se pudo consultar las partidas pendientes');
  const queue = [...(due ?? [])]; out.rooms = queue.length;
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const left = CRON_BUDGET_MS - (Date.now() - t0); if (left <= 0) return;
      try { const r = await advanceRoom(item.room_id, { budgetMs: left }); out.steps += r.steps; if (r.error) out.errors++; }
      catch (e) { out.errors++; await logServer('error', 'cron', `advanceRoom: ${(e as Error).message}`, { roomId: item.room_id }); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
  try {
    const stale = await rpc<{ room_id: string }[]>('stale_playing_rooms', { p_idle_minutes: 45, p_limit: 10 }, 'cron', 'No se pudo consultar las partidas abandonadas');
    for (const s of stale ?? []) { const r = await rpc<{ reaped?: boolean }>('reap_stale_room', { p_room: s.room_id, p_idle_minutes: 45 }, 'cron', 'No se pudo cerrar la partida abandonada', { roomId: s.room_id }); if (r.reaped) out.reaped++; }
    const pending = await rpc<{ room_id: string }[]>('pending_finalize', { p_limit: 5 }, 'cron', 'No se pudo consultar los resultados pendientes');
    for (const p of pending ?? []) {
      const room = await getRoom(p.room_id); const cur = await loadState(p.room_id);
      if (cur) { await finalizeIfOver(room, cur.state); out.finalized++; }
    }
  } catch (e) { out.errors++; await logServer('error', 'cron', (e as Error).message); }
  return { ok: true, ...out, ms: Date.now() - t0 };
}
