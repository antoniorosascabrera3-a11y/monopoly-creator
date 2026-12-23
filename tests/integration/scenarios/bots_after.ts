// Escenarios de bots contra el stack REAL, para el código CORREGIDO. Igual que scenarios/bots.ts, solo observan y devuelven datos;
// las aserciones están en bots.int.test.ts. Los escenarios de la línea base (a–i) se reutilizan tal cual desde scenarios/bots.ts.
import { actorOf, api, callApi, createUser, gameRow, pgErrors, roomRow, sleep, uuid, type ApiResult, type StackHandle, type TestUser } from '../helpers/stack';
import { makeRoom, joinRoom, playHumansUntilBot, duplicatesOf, type Ctx } from './bots';

type Json = Record<string, any>;

export interface HistoryRow { version: number; actor_id: string | null; actor_type: string; user_id: string | null; timeout: string | null; for: string | null; type: string | null }
export async function history(stack: StackHandle, roomId: string): Promise<HistoryRow[]> {
  return (await stack.sql<HistoryRow>(`select version, actor_id, actor_type, user_id::text as user_id, action->>'timeout' as timeout, action->>'for' as "for", action->>'type' as type from public.game_actions where room_id = $1 order by version, id`, [roomId])).rows;
}
export async function serverLog(stack: StackHandle, roomId?: string) {
  // sin try/catch a propósito: si la consulta falla, la prueba debe fallar (antes un error aquí devolvía «sin registros» y daba un falso verde)
  const q = roomId ? `select level, op, code, message from public.server_log where room_id = $1 order by at` : `select level, op, code, message from public.server_log order by at`;
  return (await stack.sql<{ level: string; op: string; code: string | null; message: string }>(q, roomId ? [roomId] : [])).rows;
}
/** Deja SOLO esta sala pendiente para la ejecución programada: las salas de otras pruebas (misma base) también tienen turnos vencidos y harían esperar al cron. */
async function onlyThisRoomDue(stack: StackHandle, roomId: string) { await stack.sql(`update public.game_states set due_at = null where room_id <> $1`, [roomId]); }
/** Todas las versiones del historial son consecutivas y sin repetir (ni huecos ni filas dobles). */
export function contiguous(rows: HistoryRow[]) {
  const vs = rows.map((r) => r.version); const uniq = new Set(vs);
  return { rows: rows.length, distinct: uniq.size, min: vs[0] ?? null, max: vs[vs.length - 1] ?? null, ok: rows.length === uniq.size && (rows.length === 0 || vs[vs.length - 1] - vs[0] + 1 === rows.length) };
}

export async function callCron(stack: StackHandle, secret: string | null): Promise<ApiResult> {
  const at = Date.now(); const headers: Record<string, string> = { 'content-type': 'application/json' }; if (secret !== null) headers['x-cron-secret'] = secret;
  const res = await fetch(`${stack.url}/functions/v1/api`, { method: 'POST', headers, body: '{}' });
  const text = await res.text(); let body: Json; try { body = JSON.parse(text) as Json; } catch { body = { raw: text }; }
  return { status: res.status, ok: res.ok, body, ms: Date.now() - at, at };
}

// ───────── capacidad validada en el servidor ─────────
/** `parallel` altas simultáneas en una sala con sitio para `free` bots: solo caben `free`, el resto se rechaza con un mensaje, y nada se duplica. */
export async function capacityStorm(ctx: Ctx, { parallel = 10 } = {}) {
  const { host, roomId } = await makeRoom(ctx, 'Anfitrión');
  const rs = await Promise.all(Array.from({ length: parallel }, (_, k) => callApi(ctx.stack, host, { op: 'addBot', roomId, level: (['easy', 'normal', 'hard'] as const)[k % 3] })));
  const row = (await roomRow(ctx.stack, roomId))!; const mine = (await ctx.stack.sql<{ token: string; color: string }>('select token, color from public.room_players where room_id = $1 and user_id = $2', [roomId, host.id])).rows[0];
  return { parallel, statuses: rs.map((r) => r.status), accepted: rs.filter((r) => r.ok && r.body.ok === true).length, rejected: rs.filter((r) => !r.ok).map((r) => ({ status: r.status, error: r.body.error })), stored: row.bots.length, duplicates: duplicatesOf(row.bots, [mine.token], [mine.color]) };
}

// ───────── idempotencia (reintentos del navegador) ─────────
export async function reqIdempotency(ctx: Ctx) {
  const { host, roomId } = await makeRoom(ctx, 'Anfitrión'); const reqId = uuid();
  const rs = await Promise.all([1, 2, 3].map(() => callApi(ctx.stack, host, { op: 'addBot', roomId, level: 'normal', reqId })));
  const again = await callApi(ctx.stack, host, { op: 'addBot', roomId, level: 'normal', reqId });
  const storedSameReq = (await roomRow(ctx.stack, roomId))!.bots.length;
  const other = await callApi(ctx.stack, host, { op: 'addBot', roomId, level: 'hard', reqId: uuid() });
  const storedAfterOther = (await roomRow(ctx.stack, roomId))!.bots.length;
  return { statuses: [...rs, again].map((r) => r.status), botIds: [...rs, again].map((r) => r.body.bot?.id as string), storedSameReq, otherStatus: other.status, storedAfterOther };
}

// ───────── rellenar, cambiar de nivel, quitar todos ─────────
export async function fillSetClear(ctx: Ctx) {
  const { host, roomId, code } = await makeRoom(ctx, 'Anfitrión'); const friend = await joinRoom(ctx, code, 'Amiga');
  const fill = await callApi(ctx.stack, host, { op: 'fillBots', roomId, level: 'hard' });
  const full = (await roomRow(ctx.stack, roomId))!;
  const noRoom = await callApi(ctx.stack, host, { op: 'addBot', roomId, level: 'easy' });
  const first = full.bots[0]; const set = await callApi(ctx.stack, host, { op: 'setBot', roomId, botId: first.id, level: 'easy' });
  const afterSet = (await roomRow(ctx.stack, roomId))!; const changed = afterSet.bots.find((b) => b.id === first.id)!;
  const notHost = await callApi(ctx.stack, friend, { op: 'addBot', roomId, level: 'normal' });
  const clear = await callApi(ctx.stack, host, { op: 'clearBots', roomId });
  const cleared = (await roomRow(ctx.stack, roomId))!;
  const again = await callApi(ctx.stack, host, { op: 'fillBots', roomId, level: 'normal', count: 3 });
  const three = (await roomRow(ctx.stack, roomId))!;
  const players = (await ctx.stack.sql<{ token: string; color: string }>('select token, color from public.room_players where room_id = $1', [roomId])).rows;
  return {
    fill: { status: fill.status, added: fill.body.added, stored: full.bots.length, maxPlayers: full.max_players }, noRoomLeft: { status: noRoom.status, error: noRoom.body.error },
    setBot: { status: set.status, before: { id: first.id, level: first.level, token: first.token, color: first.color, name: first.name }, after: { id: changed.id, level: changed.level, token: changed.token, color: changed.color, name: changed.name }, sameCount: afterSet.bots.length === full.bots.length },
    onlyHostCanAdd: { status: notHost.status, error: notHost.body.error }, clear: { status: clear.status, stored: cleared.bots.length, humansKept: (await ctx.stack.sql('select 1 from public.room_players where room_id = $1', [roomId])).rowCount },
    fillThree: { status: again.status, added: again.body.added, stored: three.bots.length }, duplicates: duplicatesOf(three.bots, players.map((p) => p.token), players.map((p) => p.color)),
  };
}

// ───────── el bot mueve gracias a `tick` (comportamiento del navegador) ─────────
export async function botTurnAfter(ctx: Ctx, { level = 'normal', bots = 1, ticks = 3 } = {}) {
  const { host, roomId } = await makeRoom(ctx, 'Humano');
  for (let i = 0; i < bots; i++) await api(ctx.stack, host, { op: 'addBot', roomId, level });
  await api(ctx.stack, host, { op: 'start', roomId });
  const first = (await gameRow(ctx.stack, roomId))!;
  const played = await playHumansUntilBot(ctx, roomId, [host]);
  if (!played.reached) return { reached: false as const, played, firstPhase: first.state.phase };
  const before = (await gameRow(ctx.stack, roomId))!; const timer = before.state.timer as Json; const pgFrom = ctx.stack.logOffset('postgres');
  await sleep(Math.max(0, timer.deadline + 1300 - Date.now())); // el navegador avisa ~1,3 s después del vencimiento
  const obs: Json[] = [];
  for (let i = 0; i < ticks; i++) {
    const r = await callApi(ctx.stack, host, { op: 'tick', roomId }); const gs = (await gameRow(ctx.stack, roomId))!;
    obs.push({ n: i + 1, status: r.status, ms: r.ms, body: { ...r.body, now: undefined }, version: gs.version, actorNow: actorOf(gs.state), phase: gs.state.phase });
    if (actorOf(gs.state) === host.id) break;
  }
  const after = (await gameRow(ctx.stack, roomId))!; const rows = (await history(ctx.stack, roomId)).filter((r) => r.version > before.version);
  return { reached: true as const, botId: played.botId, level: played.level, versionBefore: before.version, versionAfter: after.version, advanced: after.version > before.version, ticks: obs, newRows: rows, humanTurnAgain: actorOf(after.state) === host.id, pgErrors: pgErrors(ctx.stack, pgFrom).slice(0, 6), rowsContiguous: contiguous(rows) };
}

// ───────── varios navegadores avisan del vencimiento a la vez ─────────
export async function concurrentTicksAfter(ctx: Ctx, { rounds = 10, humans = 3 } = {}) {
  const out: Json[] = [];
  for (let i = 0; i < rounds; i++) {
    const { host, roomId, code } = await makeRoom(ctx, `Anfitrión ${i}`);
    const users: TestUser[] = [host]; for (let k = 1; k < humans; k++) users.push(await joinRoom(ctx, code, `Jugador ${k}`));
    await api(ctx.stack, host, { op: 'start', roomId });
    const before = (await gameRow(ctx.stack, roomId))!;
    await ctx.stack.sql(`update public.game_states set state = jsonb_set(state, '{timer,deadline}', to_jsonb(((extract(epoch from clock_timestamp()) * 1000)::bigint - 5000))) where room_id = $1`, [roomId]);
    const rs = await Promise.all(users.map((u) => callApi(ctx.stack, u, { op: 'tick', roomId })));
    const after = (await gameRow(ctx.stack, roomId))!; const rows = await history(ctx.stack, roomId);
    out.push({ round: i, statuses: rs.map((r) => r.status), versionBefore: before.version, versionAfter: after.version, advancedBy: after.version - before.version, rows: rows.length, rowAtNewVersion: rows.filter((r) => r.version === before.version + 1).length, types: rows.map((r) => `${r.actor_type}/${r.user_id === null ? 'sin cuenta' : 'con cuenta'}`), contiguous: contiguous(rows).ok, consistent: rows.length === after.version - before.version && contiguous(rows).ok });
  }
  const hist: Record<string, number> = {}; for (const r of out) { const k = `estado +${r.advancedBy}, filas de historial = ${r.rows}`; hist[k] = (hist[k] ?? 0) + 1; }
  return { humans, rounds: out, histogram: hist, inconsistent: out.filter((r) => !r.consistent).length, errors: out.filter((r) => r.statuses.some((s: number) => s !== 200)).length };
}

// ───────── control: vencimiento de una persona ─────────
export async function humanTimeoutAfter(ctx: Ctx) {
  const { host, roomId, code } = await makeRoom(ctx, 'Anfitrión'); const guest = await joinRoom(ctx, code, 'Invitado');
  await api(ctx.stack, host, { op: 'start', roomId });
  const before = (await gameRow(ctx.stack, roomId))!; const idleId = actorOf(before.state)!;
  await ctx.stack.sql(`update public.game_states set state = jsonb_set(state, '{timer,deadline}', to_jsonb(((extract(epoch from clock_timestamp()) * 1000)::bigint - 5000))) where room_id = $1`, [roomId]);
  const r = await callApi(ctx.stack, guest, { op: 'tick', roomId });
  const after = (await gameRow(ctx.stack, roomId))!; const rows = await history(ctx.stack, roomId);
  return { status: r.status, body: { ...r.body, now: undefined }, versionBefore: before.version, versionAfter: after.version, rows, idleId, idleCountNow: (after.state.players.find((p: Json) => p.id === idleId) as Json)?.idle ?? null };
}

// ───────── una persona contra 7 bots, jugando de verdad ─────────
/** Un humano pasivo (tira, no compra, termina turno) contra 7 bots durante `ms`: el navegador avisa con `tick` cuando le toca a un bot. */
export async function humanVsSevenBots(ctx: Ctx, { ms = 70_000 } = {}) {
  const { host, roomId } = await makeRoom(ctx, 'Humano');
  const levels = ['easy', 'normal', 'hard', 'normal', 'hard', 'easy', 'hard'] as const;
  for (const level of levels) await api(ctx.stack, host, { op: 'addBot', roomId, level });
  const roster = (await roomRow(ctx.stack, roomId))!.bots;
  await api(ctx.stack, host, { op: 'start', roomId });
  const pgFrom = ctx.stack.logOffset('postgres'); const t0 = Date.now(); const ticks: Json[] = []; let humanMoves = 0; let rejected = 0; let lastError: string | null = null;
  while (Date.now() - t0 < ms) {
    const gs = (await gameRow(ctx.stack, roomId))!; const s = gs.state; if (s.phase === 'over') break;
    const actor = actorOf(s);
    if (actor === host.id) {
      const order = s.phase === 'roll' ? ['roll'] : s.phase === 'buy' ? ['decline'] : s.phase === 'auction' ? ['pass'] : s.phase === 'debt' ? ['payDebt', 'bankrupt'] : ['endTurn'];
      let done = false;
      for (const type of order) { const r = await callApi(ctx.stack, host, { op: 'action', roomId, actionId: uuid(), action: { type } }); if (r.ok) { humanMoves++; done = true; break; } rejected++; lastError = String(r.body.error); }
      if (!done) await sleep(400);
    } else {
      const r = await callApi(ctx.stack, host, { op: 'tick', roomId });
      ticks.push({ status: r.status, ms: r.ms, expired: !!r.body.expired, steps: r.body.steps ?? 0, idle: !!r.body.idle, waitMs: r.body.waitMs ?? null, error: r.body.error ?? null });
      if (!r.ok) await sleep(1000);
    }
  }
  const end = (await gameRow(ctx.stack, roomId))!; const rows = await history(ctx.stack, roomId); const log = await serverLog(ctx.stack, roomId);
  const byType: Record<string, number> = {}; for (const r of rows) byType[r.actor_type] = (byType[r.actor_type] ?? 0) + 1;
  const botRows = rows.filter((r) => r.actor_type === 'bot'); const botIds = new Set(roster.map((b) => b.id));
  const perBot: Record<string, number> = {}; for (const r of botRows) perBot[r.actor_id ?? '?'] = (perBot[r.actor_id ?? '?'] ?? 0) + 1;
  return {
    elapsedMs: Date.now() - t0, roster: roster.map((b) => ({ id: b.id, level: b.level, name: b.name })), version: end.version, phase: end.state.phase, round: end.state.round ?? null, humanMoves, humanRejected: rejected, lastHumanError: lastError,
    tickCalls: ticks.length, tickStatuses: [...new Set(ticks.map((t) => t.status))], tickFailures: ticks.filter((t) => t.status !== 200).length, tickSteps: ticks.reduce((a, t) => a + (t.steps as number), 0), maxTickMs: Math.max(0, ...ticks.map((t) => t.ms as number)),
    historyRows: rows.length, byActorType: byType, botsThatPlayed: Object.keys(perBot).length, perBot, allBotIdsKnown: botRows.every((r) => botIds.has(r.actor_id ?? '')), botRowsWithAccount: botRows.filter((r) => r.user_id !== null).length, contiguous: contiguous(rows),
    serverLog: log, pgErrors: pgErrors(ctx.stack, pgFrom).slice(0, 8),
  };
}

// ───────── la ejecución programada mueve a los bots SIN ningún navegador ─────────
export async function cronWithoutBrowser(ctx: Ctx, secret: string) {
  const { host, roomId } = await makeRoom(ctx, 'Humano');
  for (let i = 0; i < 3; i++) await api(ctx.stack, host, { op: 'addBot', roomId, level: i === 0 ? 'hard' : 'normal' });
  await api(ctx.stack, host, { op: 'start', roomId });
  const played = await playHumansUntilBot(ctx, roomId, [host]);
  if (!played.reached) return { reached: false as const, played };
  await onlyThisRoomDue(ctx.stack, roomId);
  const before = (await gameRow(ctx.stack, roomId))!; const timer = before.state.timer as Json;
  const early = await callCron(ctx.stack, secret); // todavía dentro del margen de 8 s: no debe tocar la partida
  const mid = (await gameRow(ctx.stack, roomId))!;
  await sleep(Math.max(0, timer.deadline + 9500 - Date.now())); // NADIE llama a `tick`: pasan los 8 s de margen del cron
  const cron = await callCron(ctx.stack, secret);
  const after = (await gameRow(ctx.stack, roomId))!; const rows = (await history(ctx.stack, roomId)).filter((r) => r.version > before.version);
  const wrong = await callCron(ctx.stack, 'secreto-equivocado'); const none = await callCron(ctx.stack, null);
  return {
    reached: true as const, botId: played.botId, versionBefore: before.version, versionDuringGrace: mid.version, versionAfter: after.version, advanced: after.version > before.version,
    early: { status: early.status, body: { ...early.body, now: undefined } }, cron: { status: cron.status, ms: cron.ms, body: { ...cron.body, now: undefined } },
    wrongSecret: { status: wrong.status, error: wrong.body.error }, noHeader: { status: none.status, error: none.body.error },
    newRows: rows.map((r) => ({ version: r.version, actor_type: r.actor_type, actor_id: r.actor_id, user_id: r.user_id })), contiguous: contiguous(rows),
  };
}

// ───────── estado ya atascado en producción (subasta sin subasta): se repara solo ─────────
export async function stuckAuctionRepair(ctx: Ctx) {
  const { host, roomId, code } = await makeRoom(ctx, 'Anfitrión'); const guest = await joinRoom(ctx, code, 'Invitada');
  await api(ctx.stack, host, { op: 'start', roomId });
  const before = (await gameRow(ctx.stack, roomId))!;
  await ctx.stack.sql(`update public.game_states set state = jsonb_set(jsonb_set(jsonb_set(state, '{phase}', '"auction"'), '{auction}', 'null'::jsonb), '{timer,deadline}', to_jsonb(((extract(epoch from clock_timestamp()) * 1000)::bigint - 5000))) where room_id = $1`, [roomId]);
  const stuck = (await gameRow(ctx.stack, roomId))!;
  const r = await callApi(ctx.stack, guest, { op: 'tick', roomId });
  const after = (await gameRow(ctx.stack, roomId))!; const log = await serverLog(ctx.stack, roomId);
  const again = await callApi(ctx.stack, guest, { op: 'tick', roomId });
  return { stuckPhase: stuck.state.phase, stuckHasAuction: stuck.state.auction !== null, versionBefore: before.version, tick: { status: r.status, body: { ...r.body, now: undefined } }, versionAfter: after.version, phaseAfter: after.state.phase, hasAuctionAfter: after.state.auction !== null && after.state.auction !== undefined, logTail: (after.state.log as string[]).slice(-2), serverLog: log, secondTick: { status: again.status } };
}

// ───────── partida terminada con bots: resultados sin romper nada ─────────
export async function resignEndsVsBots(ctx: Ctx) {
  const { host, roomId } = await makeRoom(ctx, 'Humano');
  for (const level of ['easy', 'normal', 'hard'] as const) await api(ctx.stack, host, { op: 'addBot', roomId, level });
  await api(ctx.stack, host, { op: 'start', roomId });
  await api(ctx.stack, host, { op: 'me' }); // crea el perfil: así la comparación de saldos antes/después no es vacía
  const profileBefore = (await ctx.stack.sql<{ row: Json }>('select to_jsonb(p) as row from public.profiles p where p.id = $1', [host.id])).rows[0]?.row ?? null;
  const leave = await callApi(ctx.stack, host, { op: 'leave', roomId }); // abandonar al inicio (fase de tirar dados, siempre legal): la partida se queda sin humanos y termina
  const room = (await roomRow(ctx.stack, roomId))!; const gs = (await gameRow(ctx.stack, roomId))!;
  const res = (await ctx.stack.sql<{ valid: boolean; winner: string | null; ranked: boolean }>('select valid, winner::text, ranked from public.match_results where room_id = $1', [roomId])).rows;
  const profileAfter = (await ctx.stack.sql<{ row: Json }>('select to_jsonb(p) as row from public.profiles p where p.id = $1', [host.id])).rows[0]?.row ?? null;
  const rows = await history(ctx.stack, roomId); const log = await serverLog(ctx.stack, roomId);
  const lastBot = await callApi(ctx.stack, host, { op: 'tick', roomId });
  return { leave: { status: leave.status, body: { ...leave.body, now: undefined } }, roomStatus: room.status, phase: gs.state.phase, matchResults: res, humanRows: rows.filter((r) => r.actor_type === 'human').map((r) => ({ type: r.type, hasAccount: r.user_id !== null })), profileBefore, profileAfter, serverLog: log, tickAfterOver: { status: lastBot.status, body: { ...lastBot.body, now: undefined } } };
}

// ───────── partida VÁLIDA (2 personas + 2 bots) que termina: estadísticas y premios solo para las personas ─────────
export async function validMatchWithBots(ctx: Ctx) {
  const { host, roomId, code } = await makeRoom(ctx, 'Ana'); const guest = await joinRoom(ctx, code, 'Beto');
  for (const level of ['normal', 'hard'] as const) await api(ctx.stack, host, { op: 'addBot', roomId, level });
  await api(ctx.stack, host, { op: 'start', roomId }); await api(ctx.stack, host, { op: 'me' }); await api(ctx.stack, guest, { op: 'me' });
  // la partida «lleva un buen rato»: sin esto una partida de segundos no cuenta (regla existente de partidas válidas)
  await ctx.stack.sql(`update public.game_states set state = jsonb_set(state, '{turnCount}', '200'::jsonb) where room_id = $1`, [roomId]);
  const row = async (u: TestUser) => (await ctx.stack.sql<{ games: number; coins: number; diamonds: number; xp: number; rating: number }>('select games, coins, diamonds, xp, rating from public.profiles where id = $1', [u.id])).rows[0];
  const before = { host: await row(host), guest: await row(guest) };
  const r1 = await callApi(ctx.stack, guest, { op: 'leave', roomId }); const r2 = await callApi(ctx.stack, host, { op: 'leave', roomId });
  const room = (await roomRow(ctx.stack, roomId))!; const gs = (await gameRow(ctx.stack, roomId))!;
  const res = (await ctx.stack.sql<{ valid: boolean; winner: string | null; ranked: boolean; summary: Json }>('select valid, winner::text, ranked, summary from public.match_results where room_id = $1', [roomId])).rows;
  const after = { host: await row(host), guest: await row(guest) }; const log = await serverLog(ctx.stack, roomId);
  const players = (res[0]?.summary?.players ?? []) as Json[];
  return { leaves: [r1.status, r2.status], roomStatus: room.status, phase: gs.state.phase, matchResults: res.map((r) => ({ valid: r.valid, winner: r.winner, ranked: r.ranked })), summaryPlayers: players.map((p) => ({ bot: !!p.bot, place: p.place, abandoned: !!p.abandoned })), humansInSummary: res[0]?.summary?.humans ?? null, gamesDelta: { host: after.host.games - before.host.games, guest: after.guest.games - before.guest.games }, balances: { before, after }, serverLog: log };
}

// ───────── partida abandonada: la cierra el servidor, sin premios ─────────
export async function reaper(ctx: Ctx, secret: string) {
  const { host, roomId } = await makeRoom(ctx, 'Humano'); await api(ctx.stack, host, { op: 'addBot', roomId, level: 'normal' }); await api(ctx.stack, host, { op: 'start', roomId });
  await api(ctx.stack, host, { op: 'me' }); // crea el perfil: así la comparación de saldos antes/después no es vacía
  const profileBefore = (await ctx.stack.sql<{ row: Json }>('select to_jsonb(p) as row from public.profiles p where p.id = $1', [host.id])).rows[0]?.row ?? null;
  await onlyThisRoomDue(ctx.stack, roomId);
  const fresh = await callCron(ctx.stack, secret); const stillPlaying = (await roomRow(ctx.stack, roomId))!.status; // con actividad reciente: no se toca
  await ctx.stack.sql(`update public.game_states set updated_at = now() - interval '3 hours' where room_id = $1`, [roomId]);
  await ctx.stack.sql(`update public.room_players set seen_at = now() - interval '3 hours' where room_id = $1`, [roomId]);
  await ctx.stack.sql(`update public.rooms set created_at = now() - interval '3 hours' where id = $1`, [roomId]); // una sala nueva nunca se cierra: la partida «tiene 3 horas» sin ningún humano
  const cron = await callCron(ctx.stack, secret);
  const room = (await roomRow(ctx.stack, roomId))!; const gs = (await gameRow(ctx.stack, roomId))!;
  const res = (await ctx.stack.sql<{ valid: boolean; winner: string | null; summary: Json }>('select valid, winner::text, summary from public.match_results where room_id = $1', [roomId])).rows;
  const profileAfter = (await ctx.stack.sql<{ row: Json }>('select to_jsonb(p) as row from public.profiles p where p.id = $1', [host.id])).rows[0]?.row ?? null;
  const again = await callCron(ctx.stack, secret);
  return { stillPlayingWithActivity: stillPlaying, freshCron: { status: fresh.status, reaped: fresh.body.reaped }, cron: { status: cron.status, reaped: cron.body.reaped, errors: cron.body.errors }, roomStatus: room.status, phase: gs.state.phase, matchResults: res.map((r) => ({ valid: r.valid, winner: r.winner, reaped: r.summary?.reaped ?? null })), profileBefore, profileAfter, secondCron: { status: again.status, reaped: again.body.reaped } };
}

// ───────── un usuario creado sin pasar por la sala no puede mover bots ajenos ─────────
export async function outsiderCannotDrive(ctx: Ctx) {
  const { host, roomId } = await makeRoom(ctx, 'Anfitrión'); await api(ctx.stack, host, { op: 'addBot', roomId, level: 'normal' }); await api(ctx.stack, host, { op: 'start', roomId });
  const stranger = await createUser(ctx.stack, 'Intruso');
  const a = await callApi(ctx.stack, stranger, { op: 'tick', roomId }); const b = await callApi(ctx.stack, stranger, { op: 'addBot', roomId, level: 'hard' }); const c = await callApi(ctx.stack, stranger, { op: 'action', roomId, actionId: uuid(), action: { type: 'roll' } });
  return { tick: { status: a.status, error: a.body.error }, addBot: { status: b.status, error: b.body.error }, action: { status: c.status, error: c.body.error } };
}

// ───────── las funciones internas NO se pueden llamar desde el navegador (PostgREST con la sesión de una persona) ─────────
const INTERNAL = ['lobby_add_bot', 'lobby_fill_bots', 'lobby_remove_bot', 'lobby_clear_bots', 'lobby_update_bot', 'lobby_set_replace', 'lobby_join', 'lobby_leave', 'lobby_set_player', 'room_start', 'game_apply', 'touch_room', 'due_rooms', 'stale_playing_rooms', 'reap_stale_room', 'pending_finalize'];
export async function rpcPermissions(ctx: Ctx) {
  const privileges = (await ctx.stack.sql<{ name: string; anon: boolean; authenticated: boolean; service_role: boolean }>(
    `select p.proname as name, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as authenticated, has_function_privilege('service_role', p.oid, 'execute') as service_role
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = any($1) order by 1`, [INTERNAL])).rows;
  const { host, roomId } = await makeRoom(ctx, 'Anfitrión'); const other = await createUser(ctx.stack, 'Otro');
  const args = { p_room: roomId, p_host: host.id, p_bot: { level: 'normal' }, p_names: [], p_name_fmt: 'Bot {n} (normal)', p_tokens: ['3d:payaso', '3d:clasico', '3d:deportivo'], p_colors: ['#e11d48', '#2563eb', '#16a34a'], p_req: null };
  const post = async (key: string, token: string) => { const r = await fetch(`${ctx.stack.url}/rest/v1/rpc/lobby_add_bot`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: key, authorization: `Bearer ${token}` }, body: JSON.stringify(args) }); return { status: r.status, body: (await r.text()).slice(0, 140) }; };
  const asUser = await post(ctx.stack.anonKey, other.token); const asHost = await post(ctx.stack.anonKey, host.token); const asAnon = await post(ctx.stack.anonKey, ctx.stack.anonKey);
  const afterDenied = (await roomRow(ctx.stack, roomId))!.bots.length;
  const asService = await post(ctx.stack.serviceKey, ctx.stack.serviceKey); const afterService = (await roomRow(ctx.stack, roomId))!.bots.length;
  // el latido solo marca la fila de quien llama
  const count = async () => (await ctx.stack.sql<{ n: number }>('select count(*)::int as n from public.room_players where room_id = $1 and seen_at is not null', [roomId])).rows[0].n;
  const beatBy = async (token: string) => (await fetch(`${ctx.stack.url}/rest/v1/rpc/touch_room`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: ctx.stack.anonKey, authorization: `Bearer ${token}` }, body: JSON.stringify({ p_room: roomId }) })).status;
  const seenBefore = await count(); const outsiderBeat = await beatBy(other.token); const seenAfterOutsider = await count(); const hostBeat = await beatBy(host.token); const seenAfterHost = await count();
  const serverLogReadable = await fetch(`${ctx.stack.url}/rest/v1/server_log?select=id&limit=1`, { headers: { apikey: ctx.stack.anonKey, authorization: `Bearer ${host.token}` } });
  return { privileges, deniedCalls: { otherUser: asUser, host: asHost, anon: asAnon }, botsAfterDenied: afterDenied, serviceCall: { status: asService.status }, botsAfterService: afterService, heartbeat: { outsiderStatus: outsiderBeat, hostStatus: hostBeat, seenBefore, seenAfterOutsider, seenAfterHost }, serverLogStatus: serverLogReadable.status };
}
