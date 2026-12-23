// Escenarios de bots contra el stack REAL (PostgreSQL + PostgREST + Edge Function `api` en Deno).
// Cada función SOLO observa y devuelve datos (sin aserciones): así sirven igual para demostrar el fallo
// (bots_baseline.int.test.ts, código del commit 23974b1) y para demostrar la corrección (misma lectura, expectativa contraria).
import { actorOf, api, callApi, createUser, gameRow, pgErrors, roomRow, sleep, uuid, type BotRow, type StackHandle, type TestUser } from '../helpers/stack';

export interface Ctx { stack: StackHandle }
type Json = Record<string, any>;

const LEVELS = ['easy', 'normal', 'hard'] as const;
const dupes = (xs: string[]) => [...new Set(xs.filter((x, i) => xs.indexOf(x) !== i))];
export const duplicatesOf = (bots: BotRow[], extraTokens: string[] = [], extraColors: string[] = []) => ({
  tokens: dupes([...bots.map((b) => b.token), ...extraTokens]), colors: dupes([...bots.map((b) => b.color), ...extraColors]), names: dupes(bots.map((b) => b.name)),
});

export async function makeRoom(ctx: Ctx, name = 'Anfitrión', extra: Json = {}) {
  const host = await createUser(ctx.stack, name);
  const created = await api(ctx.stack, host, { op: 'create', name, ...extra });
  return { host, roomId: created.roomId as string, code: created.code as string };
}
export async function joinRoom(ctx: Ctx, code: string, name: string) {
  const user = await createUser(ctx.stack, name);
  await api(ctx.stack, user, { op: 'join', code, name });
  return user;
}
const myPlayerRow = async (stack: StackHandle, roomId: string, uid: string) => (await stack.sql<{ token: string; color: string }>('select token, color from public.room_players where room_id = $1 and user_id = $2', [roomId, uid])).rows[0];

// ───────── (a) añadir bots uno tras otro (camino feliz) ─────────
export async function sequentialAddBots(ctx: Ctx, count = 7) {
  const { host, roomId } = await makeRoom(ctx);
  const steps: Json[] = [];
  for (let i = 0; i < count; i++) {
    const level = LEVELS[i % 3];
    const r = await callApi(ctx.stack, host, { op: 'addBot', roomId, level });
    steps.push({ i: i + 1, level, status: r.status, ms: r.ms, body: r.body, storedBots: (await roomRow(ctx.stack, roomId))!.bots.length });
  }
  const over = await callApi(ctx.stack, host, { op: 'addBot', roomId, level: 'normal' }); // el octavo bot ya no cabe (anfitrión + 7)
  const row = (await roomRow(ctx.stack, roomId))!; const mine = await myPlayerRow(ctx.stack, roomId, host.id);
  return { roomId, steps, overCapacity: { status: over.status, body: over.body }, bots: row.bots, duplicates: duplicatesOf(row.bots, [mine.token], [mine.color]) };
}

// ───────── (b) varias altas de bot a la vez (doble clic, dos pestañas, reintento del navegador) ─────────
export async function concurrentAddBots(ctx: Ctx, { rounds = 10, parallel = 4 } = {}) {
  const out: Json[] = [];
  for (let i = 0; i < rounds; i++) {
    const { host, roomId } = await makeRoom(ctx, `Anfitrión ${i}`);
    const rs = await Promise.all(Array.from({ length: parallel }, (_, k) => callApi(ctx.stack, host, { op: 'addBot', roomId, level: LEVELS[k % 3] })));
    const row = (await roomRow(ctx.stack, roomId))!; const mine = await myPlayerRow(ctx.stack, roomId, host.id);
    const okResponses = rs.filter((r) => r.ok && r.body.ok === true).length;
    out.push({ round: i, statuses: rs.map((r) => r.status), okResponses, stored: row.bots.length, lost: okResponses - row.bots.length, duplicates: duplicatesOf(row.bots, [mine.token], [mine.color]), names: row.bots.map((b) => b.name) });
  }
  const sum = (k: string) => out.reduce((a, r) => a + (r[k] as number), 0);
  return { parallel, rounds: out, totals: { requested: rounds * parallel, okResponses: sum('okResponses'), stored: sum('stored'), lost: sum('lost'), roundsWithLoss: out.filter((r) => r.lost > 0).length, roundsWithDuplicates: out.filter((r) => r.duplicates.tokens.length || r.duplicates.colors.length || r.duplicates.names.length).length } };
}

// ───────── (c) quitar un bot mientras se añade otro ─────────
export async function removeAddRace(ctx: Ctx, { rounds = 15 } = {}) {
  const out: Json[] = [];
  for (let i = 0; i < rounds; i++) {
    const { host, roomId } = await makeRoom(ctx, `Anfitrión ${i}`);
    await api(ctx.stack, host, { op: 'addBot', roomId, level: 'normal' }); await api(ctx.stack, host, { op: 'addBot', roomId, level: 'normal' });
    const before = (await roomRow(ctx.stack, roomId))!.bots; const [a, b] = before.map((x) => x.id);
    const [rm, add] = await Promise.all([callApi(ctx.stack, host, { op: 'removeBot', roomId, botId: a }), callApi(ctx.stack, host, { op: 'addBot', roomId, level: 'hard' })]);
    const after = (await roomRow(ctx.stack, roomId))!.bots; const ids = after.map((x) => x.id);
    const removedStillThere = ids.includes(a); const newPresent = ids.some((id) => id !== a && id !== b); const keptPresent = ids.includes(b);
    out.push({ round: i, removeStatus: rm.status, addStatus: add.status, finalCount: after.length, removedStillThere, newPresent, keptPresent, outcome: !removedStillThere && newPresent && keptPresent ? 'correcto' : [removedStillThere ? 'el bot quitado reaparece' : '', !newPresent ? 'el bot nuevo se perdió' : '', !keptPresent ? 'el otro bot se perdió' : ''].filter(Boolean).join(' + ') });
  }
  const hist: Record<string, number> = {}; for (const r of out) hist[r.outcome] = (hist[r.outcome] ?? 0) + 1;
  return { rounds: out, histogram: hist, wrong: out.filter((r) => r.outcome !== 'correcto').length };
}

// ───────── (d) reclamar la ficha de un bot (setPlayer) mientras se añade otro bot ─────────
export async function pieceClaimVsAddBot(ctx: Ctx, { rounds = 15 } = {}) {
  const out: Json[] = [];
  for (let i = 0; i < rounds; i++) {
    const { host, roomId } = await makeRoom(ctx, `Anfitrión ${i}`);
    await api(ctx.stack, host, { op: 'addBot', roomId, level: 'normal' });
    const botTok = (await roomRow(ctx.stack, roomId))!.bots[0].token;
    const [claim, add] = await Promise.all([callApi(ctx.stack, host, { op: 'setPlayer', roomId, token: botTok }), callApi(ctx.stack, host, { op: 'addBot', roomId, level: 'hard' })]);
    const bots = (await roomRow(ctx.stack, roomId))!.bots; const mine = await myPlayerRow(ctx.stack, roomId, host.id);
    const dup = duplicatesOf(bots, [mine.token], [mine.color]);
    out.push({ round: i, claimStatus: claim.status, claimBody: claim.body.error ?? 'ok', addStatus: add.status, finalBots: bots.length, hostToken: mine.token, botTokens: bots.map((b) => b.token), duplicateTokens: dup.tokens, duplicateColors: dup.colors, addLost: add.ok && bots.length < 2, outcome: bots.length < 2 ? 'el bot nuevo se perdió' : dup.tokens.length ? 'ficha duplicada (anfitrión y bot con la misma pieza)' : 'correcto' });
  }
  const hist: Record<string, number> = {}; for (const r of out) hist[r.outcome] = (hist[r.outcome] ?? 0) + 1;
  return { rounds: out, histogram: hist, wrong: out.filter((r) => r.outcome !== 'correcto').length };
}

// ───────── fallo de escritura inyectado en PostgreSQL (disparador que lanza un error real de la base) ─────────
async function withFailingTrigger<T>(stack: StackHandle, table: string, column: string, condition: string, fn: () => Promise<T>): Promise<T> {
  const name = `_inject_fail_${column}`;
  await stack.sql(`create or replace function public.${name}() returns trigger language plpgsql as $$ begin if ${condition} then raise exception 'fallo de escritura inyectado en ${table}.${column}' using errcode = '53300'; end if; return new; end $$`);
  await stack.sql(`create trigger ${name} before update of ${column} on public.${table} for each row execute function public.${name}()`);
  try { return await fn(); } finally { await stack.sql(`drop trigger if exists ${name} on public.${table}`); await stack.sql(`drop function if exists public.${name}()`); }
}

/** «A veces no pasa absolutamente nada»: si la escritura de `rooms.bots` falla, ¿qué responde la API y qué queda guardado? */
export async function addBotWhileWritesFail(ctx: Ctx) {
  const { host, roomId } = await makeRoom(ctx);
  const pgFrom = ctx.stack.logOffset('postgres');
  const res = await withFailingTrigger(ctx.stack, 'rooms', 'bots', 'jsonb_array_length(new.bots) > jsonb_array_length(old.bots)', async () => {
    const r = await callApi(ctx.stack, host, { op: 'addBot', roomId, level: 'normal' });
    return { status: r.status, body: r.body, storedBots: (await roomRow(ctx.stack, roomId))!.bots.length };
  });
  return { ...res, pgErrors: pgErrors(ctx.stack, pgFrom).slice(0, 6) };
}

/** Pulsar «Empezar» cuando falla el cambio de estado de la sala: ¿queda la sala atascada en el lobby con una partida a medias? */
export async function startWhileStatusWriteFails(ctx: Ctx) {
  const { host, roomId } = await makeRoom(ctx); await api(ctx.stack, host, { op: 'addBot', roomId, level: 'normal' });
  const out = await withFailingTrigger(ctx.stack, 'rooms', 'status', `new.status = 'playing'`, async () => {
    const first = await callApi(ctx.stack, host, { op: 'start', roomId });
    const room = (await roomRow(ctx.stack, roomId))!; const gs = await gameRow(ctx.stack, roomId);
    return { first: { status: first.status, body: first.body }, roomStatus: room.status, hasGameState: !!gs };
  });
  const retry = await callApi(ctx.stack, host, { op: 'start', roomId }); // con la escritura ya sana: ¿se puede reintentar?
  const room = (await roomRow(ctx.stack, roomId))!;
  return { ...out, retryAfterRepair: { status: retry.status, body: retry.body }, roomStatusAfterRetry: room.status };
}

// ───────── partida con bots ─────────
/** Juega las jugadas de los humanos (por fase) hasta que le toque a un bot. Devuelve lo que hizo. */
export async function playHumansUntilBot(ctx: Ctx, roomId: string, humans: TestUser[], maxSteps = 40) {
  const log: Json[] = [];
  for (let i = 0; i < maxSteps; i++) {
    const gs = await gameRow(ctx.stack, roomId); if (!gs) return { reached: false, reason: 'sin estado', log };
    const s = gs.state; const actor = actorOf(s); const pl = s.players.find((p: Json) => p.id === actor);
    if (s.phase === 'over') return { reached: false, reason: 'partida terminada', log };
    if (pl?.bot) return { reached: true, reason: 'turno de bot', botId: actor as string, level: pl.bot as string, phase: s.phase as string, log };
    const user = humans.find((h) => h.id === actor); if (!user) return { reached: false, reason: `actor desconocido ${String(actor)}`, log };
    const type = s.phase === 'roll' ? 'roll' : s.phase === 'buy' ? 'decline' : s.phase === 'auction' ? 'pass' : s.phase === 'debt' ? 'payDebt' : 'endTurn';
    const r = await callApi(ctx.stack, user, { op: 'action', roomId, actionId: uuid(), action: { type } });
    log.push({ step: i, phase: s.phase, type, status: r.status, error: r.body.error ?? null });
    if (!r.ok) return { reached: false, reason: `acción rechazada: ${String(r.body.error)}`, log };
  }
  return { reached: false, reason: 'demasiados pasos', log };
}

/** Líneas del log del gateway (JSON) que tocan `game_actions` desde `from`: método, ruta y estado HTTP que devolvió PostgREST. */
export function gatewayRestCalls(stack: StackHandle, from: number, table = 'game_actions') {
  return stack.readLog('gateway', from).split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) as Json; } catch { return null; } })
    .filter((o): o is Json => !!o && typeof o.path === 'string' && o.path.includes(`/rest/v1/${table}`)).map((o) => ({ t: o.t, method: o.method, path: o.path, status: o.status }));
}

export type Driver = 'browser' | 'none';
/**
 * «Un humano + un bot»: se juega hasta el turno del bot y se observa si el servidor lo hace avanzar cuando vence su temporizador.
 * driver `browser` imita a src/screens/Game.tsx: avisa con `tick` unos 1,3 s después del vencimiento y repite cada 2,5 s.
 * driver `none` no llama a nada: comprueba si la partida avanza sola (solo lo conseguirá una solución que no dependa del navegador).
 */
export async function botTurnFreeze(ctx: Ctx, { level = 'normal', driver = 'browser' as Driver, ticks = 4, observeMs = 9000, bots = 1 } = {}) {
  const { host, roomId, code } = await makeRoom(ctx, 'Humano');
  for (let i = 0; i < bots; i++) await api(ctx.stack, host, { op: 'addBot', roomId, level });
  await api(ctx.stack, host, { op: 'start', roomId });
  const first = (await gameRow(ctx.stack, roomId))!; const firstActor = actorOf(first.state);
  const played = await playHumansUntilBot(ctx, roomId, [host]);
  void code;
  if (!played.reached) return { setup: { firstActorIsBot: first.state.players.find((p: Json) => p.id === firstActor)?.bot != null, played }, reached: false as const };
  const before = (await gameRow(ctx.stack, roomId))!; const timer = before.state.timer as Json;
  const pgFrom = ctx.stack.logOffset('postgres'); const gwFrom = ctx.stack.logOffset('gateway'); const fnFrom = ctx.stack.logOffset('fn:api');
  const obs: Json[] = []; const t0 = Date.now();
  if (driver === 'browser') {
    await sleep(Math.max(0, timer.deadline + 1300 - Date.now()));
    for (let i = 0; i < ticks; i++) {
      const r = await callApi(ctx.stack, host, { op: 'tick', roomId });
      const gs = (await gameRow(ctx.stack, roomId))!;
      obs.push({ n: i + 1, afterDeadlineMs: r.at - timer.deadline, status: r.status, body: { ...r.body, now: undefined }, version: gs.version, actorNow: actorOf(gs.state), phase: gs.state.phase });
      if (i < ticks - 1) await sleep(2500);
    }
  } else {
    await sleep(observeMs);
  }
  const after = (await gameRow(ctx.stack, roomId))!;
  const actions = (await ctx.stack.sql<{ version: number; actor: string; timeout: string | null }>(`select version, user_id::text as actor, action->>'timeout' as timeout from public.game_actions where room_id = $1 order by version, id`, [roomId])).rows;
  return {
    setup: { firstActorIsBot: false, humanMoves: played.log.length, botId: played.botId, level: played.level, phase: played.phase },
    reached: true as const, driver, timerDeadlineIn: timer.deadline - t0,
    versionBefore: before.version, versionAfter: after.version, advanced: after.version > before.version,
    stillBotsTurn: actorOf(after.state) === played.botId, observedForMs: Date.now() - t0,
    ticks: obs, actionRows: actions,
    pgErrors: pgErrors(ctx.stack, pgFrom).slice(0, 8), gatewayGameActions: gatewayRestCalls(ctx.stack, gwFrom).slice(0, 12), functionLog: ctx.stack.readLog('fn:api', fnFrom).split('\n').filter(Boolean).slice(0, 8),
  };
}

// ───────── (f) varios jugadores avisan del vencimiento a la vez ─────────
/** Tres humanos; el temporizador vence; los tres navegadores llaman a `tick` a la vez. Debe quedar UNA fila de historial por versión. */
export async function concurrentTicks(ctx: Ctx, { rounds = 10, humans = 3 } = {}) {
  const out: Json[] = [];
  for (let i = 0; i < rounds; i++) {
    const { host, roomId, code } = await makeRoom(ctx, `Anfitrión ${i}`);
    const users: TestUser[] = [host]; for (let k = 1; k < humans; k++) users.push(await joinRoom(ctx, code, `Jugador ${k}`));
    await api(ctx.stack, host, { op: 'start', roomId });
    const before = (await gameRow(ctx.stack, roomId))!;
    await ctx.stack.sql(`update public.game_states set state = jsonb_set(state, '{timer,deadline}', to_jsonb(((extract(epoch from clock_timestamp()) * 1000)::bigint - 5000))) where room_id = $1`, [roomId]);
    const rs = await Promise.all(users.map((u) => callApi(ctx.stack, u, { op: 'tick', roomId })));
    const after = (await gameRow(ctx.stack, roomId))!;
    const rows = (await ctx.stack.sql<{ version: number; actor: string }>(`select version, user_id::text as actor from public.game_actions where room_id = $1 order by version, id`, [roomId])).rows;
    const atNext = rows.filter((r) => r.version === before.version + 1).length;
    out.push({ round: i, historyRowsTotal: rows.length, statuses: rs.map((r) => r.status), bodies: rs.map((r) => ({ expired: r.body.expired ?? false, busy: r.body.busy ?? false, waitMs: r.body.waitMs !== undefined, idle: r.body.idle ?? false, error: r.body.error ?? null })), versionBefore: before.version, versionAfter: after.version, historyRowsForNewVersion: atNext, advancedBy: after.version - before.version, historyMatchesState: atNext === 1 && after.version === before.version + 1 });
  }
  const hist: Record<string, number> = {}; for (const r of out) { const k = `estado +${r.advancedBy}, filas de historial = ${r.historyRowsForNewVersion}`; hist[k] = (hist[k] ?? 0) + 1; }
  return { humans, rounds: out, histogram: hist, inconsistent: out.filter((r) => !r.historyMatchesState).length };
}

// ───────── control: un vencimiento de un humano, SIN concurrencia y SIN bots, sí debe funcionar ─────────
/** Descarta que el fallo sea del entorno: el mismo camino `tick` con un solo llamador y solo humanos. */
export async function controlHumanTimeout(ctx: Ctx) {
  const { host, roomId, code } = await makeRoom(ctx, 'Anfitrión'); const guest = await joinRoom(ctx, code, 'Invitado');
  await api(ctx.stack, host, { op: 'start', roomId });
  const before = (await gameRow(ctx.stack, roomId))!;
  await ctx.stack.sql(`update public.game_states set state = jsonb_set(state, '{timer,deadline}', to_jsonb(((extract(epoch from clock_timestamp()) * 1000)::bigint - 5000))) where room_id = $1`, [roomId]);
  const r = await callApi(ctx.stack, guest, { op: 'tick', roomId });
  const after = (await gameRow(ctx.stack, roomId))!;
  const rows = (await ctx.stack.sql<{ version: number; actor: string }>(`select version, user_id::text as actor from public.game_actions where room_id = $1 order by version, id`, [roomId])).rows;
  return { status: r.status, body: { ...r.body, now: undefined }, versionBefore: before.version, versionAfter: after.version, historyRows: rows.length, actorWasHuman: rows[0] ? [host.id, guest.id].includes(rows[0].actor) : null };
}
