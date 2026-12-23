// Simulador determinista de partidas completas.
//
// Juega una partida del MISMO motor que usa el servidor (`supabase/functions/_shared/engine`), con las mismas reglas de
// tiempo: los bots solo mueven cuando vence su temporizador (`applyTimeout`, como hace `tick` en la Edge Function), los
// humanos simulados actúan con retardo o dejan vencer el tiempo, y el reloj es VIRTUAL (salta al próximo vencimiento: una
// partida de horas se juega en milisegundos). Tras cada transición comprueba los invariantes de `invariants.ts` y, en vez de
// lanzar, recoge cada violación con la semilla, el paso y un resumen del estado para poder repetirla.
//
// Lo que NO modela (ver docs/evidence/sim-1000.md): PostgreSQL, Edge Functions, red, Realtime ni el navegador.
import {
  applyAction, applyTimeout, actorOf, botStep, can, classicConfig, createGame, extendedConfig, isThemeId, maxPlayersFor, netWorth, themeConfig,
  THEME_ORDER, TIMER_CONFIG,
  type Action, type BotLevel, type Config, type GameState, type PlayerInit,
} from '../../supabase/functions/_shared/engine/index.ts';
import * as Engine from '../../supabase/functions/_shared/engine/index.ts';
import { Rng, UUID_RE, hashSeed } from './rng.ts';
import { buildGroups, checkState, checkTransition, maxLegitJumpMs, summarize, type Issue } from './invariants.ts';
import { chooseHuman, newMemo, respondToTrade, type PolicyMemo } from './policies.ts';
import type { HumanPolicy, Outcome, PlayerSpec, SimOptions, SimResult, SimStats, Severity, Violation } from './types.ts';

export * from './types.ts';
export { LEVELS, PERSONALITIES } from './levels.ts';

export const BOARD_IDS: string[] = ['classic', 'extended', ...THEME_ORDER];
export const T0 = 1_000_000_000_000;
const MAX_EXAMPLES_PER_CODE = 3;
const MAX_ACTIONS_IN_TURN = 600;
const FP_WINDOW = 200; const FP_REPEATS = 10;

export function boardConfig(boardId: string): Config {
  if (boardId === 'classic') return classicConfig();
  if (boardId === 'extended') return extendedConfig();
  if (isThemeId(boardId)) return themeConfig(boardId);
  throw new Error(`Tablero desconocido: ${boardId}`);
}
export const playerCap = (boardId: string) => maxPlayersFor(boardConfig(boardId).board.length);

interface Meta { id: string; kind: 'bot' | 'human'; level?: string; policy?: HumanPolicy; seat: number; leaveAt: number; gone: boolean; memo: PolicyMemo }

const newStats = (): SimStats => ({
  steps: 0, rounds: 0, turnCount: 0, virtualMs: 0, maxJumpMs: 0, maxActionsInTurn: 0, botActions: {}, humanActions: {}, timeoutsHuman: 0, timeoutsBot: 0,
  auctions: 0, trades: { proposed: 0, accepted: 0, rejected: 0, countered: 0, cancelled: 0, toBots: 0, toBotsIgnored: 0 },
  bankruptcies: 0, resigns: 0, idleReplaced: 0, idleAbandoned: 0, nonUuidActorActions: 0, specialsUsed: 0, eventsStarted: 0, purityChecks: 0, hiddenInfoChecks: 0, safeActionChecks: 0, humanWaitN: 0, humanWaitSumMs: 0, humanWaitMaxMs: 0,
});

const fingerprint = (s: GameState) => JSON.stringify([
  s.phase, s.turn, s.dice, s.doubles, s.players.map((p) => [p.money, p.pos, p.inJail, p.jailTurns, p.jailCards, p.bankrupt, p.specials.length, p.bot ?? 0]),
  Object.entries(s.props).map(([k, o]) => [k, o.owner, o.houses, o.mortgaged]), s.debt, s.auction, s.trade, s.event?.kind ?? 0,
]);

/** Lo que un bot NO debe poder ver: orden de los mazos, cartas especiales de los rivales y su dado elegido. */
function hideSecrets(s: GameState, me: string, rng: Rng): GameState {
  const c = structuredClone(s);
  c.decks = { chance: rng.shuffle(c.decks.chance), chest: rng.shuffle(c.decks.chest) };
  for (const p of c.players) if (p.id !== me) { p.specials = []; p.rollValue = undefined; p.audit = null; }
  c.fx = null;
  return c;
}

// El servidor llama a `applyTimeoutSafe` si el motor la ofrece (envuelve a `applyTimeout` con una salida segura); si no, a `applyTimeout`.
type TimeoutFn = (prev: GameState, cfg: Config, rng: () => number, now: number) => { state: GameState; actor: string; action: Action; recovered?: string };
const E = Engine as unknown as { applyTimeoutSafe?: TimeoutFn; safeAction?: (s: GameState, cfg: Config, pid: string) => Action; RuleError?: new (m: string) => Error };
export const SAFE_TIMEOUT_AVAILABLE = typeof E.applyTimeoutSafe === 'function';
const isRuleError = (e: unknown) => (E.RuleError ? e instanceof E.RuleError : true);

const act = (a: Action) => (a.type === 'useSpecial' ? `useSpecial:${a.card}` : a.type);

export function simulateGame(opts: SimOptions): SimResult {
  const wall0 = performance.now();
  const driver = opts.driver ?? 'server';
  const setup = new Rng(opts.seed); const engine = new Rng(hashSeed(opts.seed, 'motor')); const pol = new Rng(hashSeed(opts.seed, 'humanos')); const aux = new Rng(hashSeed(opts.seed, 'auditoria'));
  const cfg = boardConfig(opts.boardId); Object.assign(cfg.rules, opts.rules ?? {});
  const groups = buildGroups(cfg);
  const maxSteps = opts.maxSteps ?? 20000; const maxRounds = opts.maxRounds ?? 120;
  const timeoutFn: TimeoutFn = opts.timeoutMode === 'raw' || !E.applyTimeoutSafe ? applyTimeout : E.applyTimeoutSafe;
  const purityEvery = opts.purityEvery ?? 5; const hiddenInfo = opts.hiddenInfo ?? true; const actorColumn = opts.actorColumn ?? 'uuid';

  // ── jugadores
  const metas = new Map<string, Meta>();
  const init: PlayerInit[] = opts.players.map((sp: PlayerSpec, i) => {
    const id = sp.kind === 'bot' ? `bot-${setup.hex(8)}` : setup.uuid();
    metas.set(id, sp.kind === 'bot'
      ? { id, kind: 'bot', level: sp.level, seat: i, leaveAt: 0, gone: false, memo: newMemo() }
      : { id, kind: 'human', policy: sp.policy, seat: i, leaveAt: sp.leaveAt ?? 6 + setup.int(50), gone: false, memo: newMemo() });
    const base: Record<string, unknown> = { id, name: sp.kind === 'bot' ? `Bot ${i + 1} (${sp.level})` : `Humano ${i + 1}`, token: `t${i}`, color: `#${i}${i}${i}` };
    if (sp.kind === 'bot' && driver === 'server') { base.bot = sp.level as BotLevel; if (sp.personality) base.personality = sp.personality; }
    return base as unknown as PlayerInit;
  });

  const stats = newStats(); const violations: Violation[] = []; const counts: Record<string, number> = {}; const examples: Record<string, number> = {};
  const trace: string[] = []; let step = 0; let now = T0; let outcome: Outcome = 'finished'; let aborted = false;
  let s = createGame(init, cfg, engine.fn, now);
  const startPlayers = s.players.length;
  const sctx = () => ({ cfg, groups, now, driver, startPlayers });

  const report = (code: string, severity: Severity, message: string, st: GameState) => {
    counts[code] = (counts[code] ?? 0) + 1;
    if ((examples[code] ?? 0) >= MAX_EXAMPLES_PER_CODE) return;
    examples[code] = (examples[code] ?? 0) + 1;
    violations.push({ code, severity, step, turnCount: st.turnCount, message, snippet: `${summarize(st)} || jugadas previas: ${trace.join(' ; ')}` });
  };
  const reportAll = (list: Issue[], st: GameState) => { for (const i of list) report(i.code, i.severity, i.message, st); };
  const traceMax = opts.traceSize ?? 8;
  const push = (t: string) => { trace.push(t); if (trace.length > traceMax) trace.shift(); };
  reportAll(checkState(s, sctx()), s);

  const leftAt = new Map<string, number>();
  const fpWindow: string[] = []; const fpCount = new Map<string, number>();
  let turnKey = s.turnCount; let turnActions = 0;

  /** Aplica una transición, comprueba todo y devuelve false si la partida no puede continuar. */
  const transition = (kind: 'action' | 'timeout' | 'interrupt', actorId: string, action: Action | null, claimedLegal = true): boolean => {
    const prev = s; const prevJson = JSON.stringify(prev); const snapshot = engine.clone();
    const meta = metas.get(actorId); const isBotActor = !!prev.players.find((p) => p.id === actorId)?.bot || (driver === 'direct' && meta?.kind === 'bot');
    let next: GameState; let acted: Action; let who = actorId; let single = true;
    try {
      if (kind === 'timeout') {
        let proposed: Action | null | undefined; // lo que decidiría el bot por sí mismo (antes de que el motor pueda sustituirlo por una acción segura)
        if (driver === 'server' && isBotActor && botStep.length <= 4) {
          const lvl = prev.players.find((p) => p.id === actorId)!.bot!; proposed = botStep(prev, cfg, lvl, actorId);
          if (hiddenInfo && stats.botActions && (stats.timeoutsBot & 1) === 0) { // los bots no deben depender de información oculta (se comprueba en una de cada dos decisiones para ahorrar tiempo)
            const a2 = botStep(hideSecrets(prev, actorId, aux), cfg, lvl, actorId); stats.hiddenInfoChecks++;
            if (JSON.stringify(proposed) !== JSON.stringify(a2)) report('T07-bot-usa-informacion-oculta', 'error', `El bot ${actorId} decide distinto si se le ocultan los mazos y las cartas de los rivales: ${JSON.stringify(proposed)} vs ${JSON.stringify(a2)}`, prev);
          }
        }
        if (driver === 'server' && isBotActor && E.safeAction && (stats.timeoutsBot % 7) === 0) { // la red de seguridad debe dar SIEMPRE una acción legal
          const sa = E.safeAction(prev, cfg, actorId); stats.safeActionChecks++;
          if (!can(prev, sa, actorId, cfg)) report('S20-safeAction-no-es-legal', 'error', `safeAction devolvió ${JSON.stringify(sa)}, que no es legal en este estado: la red de seguridad no rescataría la partida`, prev);
        }
        const r = timeoutFn(prev, cfg, engine.fn, now); next = r.state; acted = r.action; who = r.actor; single = isBotActor;
        if (who !== actorOf(prev)) report('T02-actor-fuera-de-turno', 'error', `El vencimiento lo resolvió ${who} pero debía actuar ${String(actorOf(prev))}`, prev);
        if (r.recovered) report('R01-bot-recuperado-con-accion-segura', 'warn', `La decisión de ${who} falló («${r.recovered}») y el motor aplicó la acción segura ${JSON.stringify(r.action)}`, prev);
        else if (proposed !== undefined && JSON.stringify(proposed) !== JSON.stringify(r.action)) report('R02-decision-del-bot-sustituida', 'warn', `El bot ${who} propuso ${JSON.stringify(proposed)} y el motor aplicó ${JSON.stringify(r.action)} (decisión nula, ilegal o tope de acciones por turno)`, prev);
      } else { acted = action!; next = applyAction(prev, acted, actorId, cfg, engine.fn, now); }
    } catch (e) {
      const msg = (e as Error).message; const where = ((e as Error).stack ?? '').split('\n').slice(1, 14).map((l) => l.trim().replace(/^at /, '').replace(/\(?file:\/\/[^)]*\/([^/)]+:\d+):\d+\)?/, '$1')).join(' ← ');
      if (kind === 'timeout' && isBotActor) {
        const lvl = prev.players.find((p) => p.id === actorId)?.bot ?? meta?.level ?? 'normal'; let proposed: Action | null = null;
        try { proposed = botStep(prev, cfg, lvl as BotLevel, actorId); } catch { proposed = null; }
        const illegal = proposed && !can(prev, proposed, actorId, cfg);
        report(illegal ? 'T01-bot-propone-accion-ilegal' : 'T01-excepcion-en-turno-de-bot', 'error', `El turno del bot ${actorId} (${lvl}) lanzó «${msg}»${isRuleError(e) ? '' : ' (error interno, no una regla)'} con la acción propuesta ${JSON.stringify(proposed)}: el servidor no podría avanzar la partida [${where}]`, prev);
      } else if (kind === 'timeout') report('T01-excepcion-en-vencimiento-humano', 'error', `El vencimiento de ${actorId} lanzó «${msg}»${isRuleError(e) ? '' : ' (error interno, no una regla)'} [${where}]`, prev);
      else report(claimedLegal ? 'T01-accion-legal-lanza' : 'T01-accion-rechazada-por-el-motor', 'error', `${actorId} hizo ${JSON.stringify(action)}${claimedLegal ? ' (legal según can)' : ''} y el motor lanzó «${msg}»${isRuleError(e) ? '' : ' (error interno, no una regla)'}`, prev);
      return false;
    }
    step++; stats.steps++;
    if (JSON.stringify(prev) !== prevJson) report('T04-muta-el-estado-previo', 'error', `applyAction/applyTimeout modificó el estado de entrada (${act(acted)})`, prev);
    if (purityEvery > 0 && step % purityEvery === 0) { // misma entrada + mismo azar ⇒ mismo resultado
      stats.purityChecks++; const again = snapshot;
      try {
        const n2 = kind === 'timeout' ? timeoutFn(prev, cfg, again.fn, now).state : applyAction(prev, acted, actorId, cfg, again.fn, now);
        if (JSON.stringify(n2) !== JSON.stringify(next)) report('T05-motor-no-determinista', 'error', `Repetir ${act(acted)} con el mismo estado y el mismo azar dio otro resultado`, prev);
      } catch (e) { report('T05-motor-no-determinista', 'error', `Repetir ${act(acted)} lanzó «${(e as Error).message}» la segunda vez`, prev); }
    }

    // estadísticas
    const actedByBot = isBotActor || !!prev.players.find((p) => p.id === who)?.bot;
    const tab = actedByBot ? stats.botActions : stats.humanActions; tab[act(acted)] = (tab[act(acted)] ?? 0) + 1;
    if (kind === 'timeout') { if (actedByBot) stats.timeoutsBot++; else stats.timeoutsHuman++; }
    if (!UUID_RE.test(who)) { stats.nonUuidActorActions++; }
    if (acted.type === 'useSpecial') stats.specialsUsed++;
    if (acted.type === 'resign') stats.resigns++;
    if (!prev.auction && next.auction) stats.auctions++;
    if (next.fx?.kind === 'event' && next.fx.id !== prev.fx?.id) stats.eventsStarted++;
    if (acted.type === 'propose') { stats.trades.proposed++; if (next.players.find((p) => p.id === acted.to)?.bot) stats.trades.toBots++; }
    if (acted.type === 'acceptTrade') stats.trades.accepted++;
    if (acted.type === 'rejectTrade') stats.trades.rejected++;
    if (acted.type === 'counterTrade') stats.trades.countered++;
    if (acted.type === 'cancelTrade') stats.trades.cancelled++;
    if (prev.trade && !next.trade && prev.players.find((p) => p.id === prev.trade!.to)?.bot && !['acceptTrade', 'rejectTrade', 'counterTrade', 'cancelTrade'].includes(acted.type)) stats.trades.toBotsIgnored++;
    next.players.forEach((p, i) => {
      const q = prev.players[i];
      if (p.replaced && !q.replaced) stats.idleReplaced++;
      if (p.bankrupt && !q.bankrupt) stats.bankruptcies++;
    });
    if ((next.left?.length ?? 0) > (prev.left?.length ?? 0) && kind === 'timeout') stats.idleAbandoned++;

    // frontera con la base de datos: game_actions.user_id es uuid (los bots no lo son)
    if (actorColumn === 'uuid' && !UUID_RE.test(who)) report('B01-actor-no-uuid-en-game_actions', 'info', `La acción ${act(acted)} de ${who} no cabe en game_actions.user_id (uuid): el INSERT falla con 22P02`, prev);

    if (prev.turn !== next.turn && next.phase !== 'over') { // cuánto espera un humano entre el final de su turno y el siguiente
      const left = prev.players[prev.turn]?.id; if (left && metas.get(left)?.kind === 'human') leftAt.set(left, now);
      const back = next.players[next.turn]?.id; const bm = back ? metas.get(back) : undefined;
      if (back && bm?.kind === 'human' && bm.policy !== 'afk' && leftAt.has(back)) { const gap = now - leftAt.get(back)!; stats.humanWaitN++; stats.humanWaitSumMs += gap; stats.humanWaitMaxMs = Math.max(stats.humanWaitMaxMs, gap); leftAt.delete(back); }
    }
    trace.push(`${kind[0]}:${who.slice(0, 8)}:${act(acted)}${single ? '' : '*'}`); if (trace.length > traceMax) trace.shift();
    s = next;
    reportAll(checkState(s, sctx()), s);
    reportAll(checkTransition({ cfg, groups, prev, next, kind, actor: who, action: acted, single }), prev);

    // límite de turnos del modo y bucles
    const lim = cfg.rules.maxTurns;
    if (lim > 0 && s.phase !== 'over' && s.turnCount > lim * s.players.length + s.players.length) report('T10-limite-de-turnos-no-se-aplica', 'error', `turnCount=${s.turnCount} supera maxTurns×jugadores=${lim * s.players.length}`, s);
    if (s.turnCount !== turnKey) { turnKey = s.turnCount; turnActions = 0; }
    turnActions++; stats.maxActionsInTurn = Math.max(stats.maxActionsInTurn, turnActions);
    if (turnActions > MAX_ACTIONS_IN_TURN) { report('T10-bucle-en-el-turno', 'error', `Más de ${MAX_ACTIONS_IN_TURN} acciones sin que cambie el turno`, s); return false; }
    const fp = fingerprint(s); fpWindow.push(fp); fpCount.set(fp, (fpCount.get(fp) ?? 0) + 1);
    if (fpWindow.length > FP_WINDOW) { const old = fpWindow.shift()!; const c = (fpCount.get(old) ?? 1) - 1; if (c <= 0) fpCount.delete(old); else fpCount.set(old, c); }
    if ((fpCount.get(fp) ?? 0) >= FP_REPEATS) { report('T10-estado-repetido', 'error', `El mismo estado se repitió ${FP_REPEATS} veces en las últimas ${FP_WINDOW} jugadas (posible bucle)`, s); return false; }
    return true;
  };

  // ── bucle principal
  const nonStall = () => !aborted;
  /** Primera acción básica legal para `id` (para no inventar jugadas ilegales si el estado es raro); null si ninguna lo es. */
  const anyLegal = (st: GameState, id: string): Action | null => {
    const basics: Action[] = [{ type: 'roll' }, { type: 'buy' }, { type: 'decline' }, { type: 'pass' }, { type: 'endTurn' }, { type: 'payDebt' }, { type: 'bankrupt' }];
    for (const a of basics) if (can(st, a, id, cfg)) return a;
    for (const [k, o] of Object.entries(st.props)) if (o.owner === id) for (const type of ['sell', 'mortgage'] as const) { const a: Action = { type, tile: +k }; if (can(st, a, id, cfg)) return a; }
    return null;
  };
  mainLoop: while (nonStall()) {
    if (s.phase === 'over') break;
    if (stats.steps >= maxSteps) { report('T10-tope-de-pasos', 'error', `La partida no terminó en ${maxSteps} transiciones`, s); outcome = 'stalled'; break; }
    if (cfg.rules.maxTurns === 0 && (s.round ?? 0) >= maxRounds) { outcome = 'capped'; report('G01-partida-sin-fin', 'warn', `Sin límite de turnos la partida llevaba ${s.round} rondas sin ganador`, s); break; }

    // 1) abandonos y desconexiones programados; 2) respuestas a tratos (fuera de turno)
    for (const m of metas.values()) {
      if (m.kind !== 'human' || m.gone) continue;
      const pl = s.players.find((p) => p.id === m.id); if (!pl || pl.bankrupt) { m.gone = true; continue; }
      // quien abandona tiende a irse justo cuando alguien le debe dinero (caso límite: el acreedor sale con la deuda abierta)
      const owedToMe = s.debt?.creditor === m.id && m.policy === 'leaves' && s.phase === 'debt' && pol.chance(0.15);
      if ((m.policy === 'leaves' || m.policy === 'drops') && (s.turnCount >= m.leaveAt || owedToMe)) {
        if (m.policy === 'drops') { m.policy = 'afk'; push(`desconecta:${m.id.slice(0, 8)}`); continue; }
        if (s.phase !== 'auction') { m.gone = true; if (!transition('interrupt', m.id, { type: 'resign' })) break mainLoop; continue mainLoop; }
      }
    }
    if (s.trade) {
      const to = metas.get(s.trade.to);
      if (to && to.kind === 'human' && to.policy !== 'afk' && to.policy !== 'passive' && pol.chance(0.6)) {
        const a = respondToTrade(s, cfg, to.id, pol);
        if (a) { if (!transition('interrupt', to.id, a)) break; continue; }
      }
    }

    // 3) quien debe actuar
    const actorId = actorOf(s); const actor = s.players.find((p) => p.id === actorId);
    if (!actorId || !actor || actor.bankrupt) { report('S10-actor-invalido', 'error', `No hay a quién pedirle la siguiente decisión (${String(actorId)})`, s); outcome = 'stalled'; break; }
    const meta = metas.get(actorId)!; const t = s.timer;

    if (driver === 'direct') { // IA contra IA sin temporizador: mide la calidad de las decisiones
      const lvl = meta.level as BotLevel; let a: Action | null = null;
      try { a = botStep(s, cfg, lvl, actorId); } catch (e) { report('T01-excepcion-en-botStep', 'error', `botStep lanzó «${(e as Error).message}»`, s); outcome = 'crashed'; break; }
      if (hiddenInfo && botStep.length <= 4) { stats.hiddenInfoChecks++; const a2 = botStep(hideSecrets(s, actorId, aux), cfg, lvl, actorId); if (JSON.stringify(a) !== JSON.stringify(a2)) report('T07-bot-usa-informacion-oculta', 'error', `El bot ${actorId} decide distinto con la información oculta cambiada`, s); }
      now += 1000;
      if (a !== null && !can(s, a, actorId, cfg)) { report('T01-bot-propone-accion-ilegal', 'error', `botStep(${lvl}) propuso ${JSON.stringify(a)}, que el motor rechaza`, s); outcome = 'crashed'; break; }
      const act1 = a ?? anyLegal(s, actorId);
      if (!act1) { report('T03-ningun-jugador-puede-actuar', 'error', `No hay ninguna acción legal para ${actorId} en fase ${s.phase} (partida bloqueada)`, s); outcome = 'stalled'; break; }
      if (!transition('action', actorId, act1)) { outcome = 'crashed'; break; }
      continue;
    }

    // — servidor: los bots juegan al vencer su temporizador
    if (actor.bot) {
      if (!t) { report('S10-sin-temporizador', 'error', `El bot ${actorId} debe jugar y no hay temporizador`, s); outcome = 'stalled'; break; }
      if (!Number.isFinite(t.deadline)) { report('S10-temporizador-no-finito', 'error', `Temporizador del bot con vencimiento no finito (${t.deadline}). Nivel «${String(actor.bot)}»`, s); outcome = 'stalled'; break; }
      const jump = Math.max(0, t.deadline - now); stats.maxJumpMs = Math.max(stats.maxJumpMs, jump);
      if (jump > maxLegitJumpMs(cfg)) report('T09-salto-de-reloj-excesivo', 'error', `El bot habría esperado ${jump} ms (máximo razonable ${maxLegitJumpMs(cfg)})`, s);
      now = Math.max(now, t.deadline);
      if (!transition('timeout', actorId, null)) { outcome = 'crashed'; break; }
      continue;
    }
    // — humanos
    const policy = meta.policy ?? 'active';
    if (policy === 'afk') {
      if (!t) { outcome = 'waiting'; report('G02-humano-ausente-sin-limite-de-tiempo', 'info', 'Un humano ausente bloquea la partida porque la sala no tiene límite de tiempo (diseño)', s); break; }
      const jump = Math.max(0, t.deadline - now); stats.maxJumpMs = Math.max(stats.maxJumpMs, jump);
      if (jump > maxLegitJumpMs(cfg)) report('T09-salto-de-reloj-excesivo', 'error', `El humano ausente habría esperado ${jump} ms (máximo razonable ${maxLegitJumpMs(cfg)})`, s);
      now = Math.max(now, t.deadline);
      if (!transition('timeout', actorId, null)) { outcome = 'crashed'; break; }
      continue;
    }
    const delay = policy === 'passive' ? 1500 + pol.int(6000) : 400 + pol.int(3500);
    let target = now + delay; if (t) target = Math.max(target, t.startsAt);
    const distracted = policy !== 'passive' && !!t && pol.chance(0.03);
    if (t && (distracted || target >= t.deadline)) { now = Math.max(now, t.deadline); if (!transition('timeout', actorId, null)) { outcome = 'crashed'; break; } continue; }
    now = target;
    let a: Action | null = chooseHuman(s, cfg, actorId, policy, pol, meta.memo);
    if (!can(s, a, actorId, cfg)) a = anyLegal(s, actorId); // la política siempre propone algo legal; si no, el estado es el problema
    if (!a) { report('T03-ningun-jugador-puede-actuar', 'error', `No hay ninguna acción legal para ${actorId} en fase ${s.phase} (partida bloqueada)`, s); outcome = 'stalled'; break; }
    if (!transition('action', actorId, a)) { outcome = 'crashed'; break; }
  }

  // ── cierre
  if (s.phase === 'over') {
    const last = s.log.slice(-4).join(' | '); const al = s.players.filter((p) => !p.bankrupt); const w = s.players.find((p) => p.id === s.winner);
    const worth = (id: string) => netWorth(s, cfg, s.players.find((p) => p.id === id)!);
    let endReason = 'desconocido';
    if (/gana la partida/.test(last)) { endReason = 'eliminacion'; if (!(al.length === 1 && al[0].id === s.winner)) report('E01-ganador-no-es-el-ultimo', 'error', 'Terminó por eliminación pero el ganador no es el único jugador vivo', s); }
    else if (/límite de turnos/.test(last)) { endReason = 'limite-de-turnos'; if (!(cfg.rules.maxTurns > 0 && s.turnCount >= cfg.rules.maxTurns * s.players.length)) report('E02-fin-por-limite-prematuro', 'error', 'Terminó por límite de turnos antes de alcanzarlo', s); if (w && al.some((p) => worth(p.id) > worth(w.id))) report('E03-ganador-sin-mayor-patrimonio', 'error', 'El ganador por límite de turnos no tiene el mayor patrimonio', s); }
    else if (/patrimonio objetivo/.test(last)) { endReason = 'patrimonio-objetivo'; if (!(w && cfg.rules.targetWealth > 0 && worth(w.id) >= cfg.rules.targetWealth)) report('E04-objetivo-no-alcanzado', 'error', 'Terminó por patrimonio objetivo sin alcanzarlo', s); }
    else if (/No quedan jugadores humanos/.test(last)) { endReason = 'sin-humanos'; if (al.some((p) => !p.bot)) report('E05-fin-sin-humanos-con-humanos-vivos', 'error', 'La partida acabó por “sin humanos” habiendo humanos vivos', s); if (w && al.some((p) => worth(p.id) > worth(w.id))) report('E03-ganador-sin-mayor-patrimonio', 'error', 'El ganador “sin humanos” no tiene el mayor patrimonio', s); }
    else report('E06-fin-sin-razon-conocida', 'error', `La partida terminó sin una razón reconocible: ${last}`, s);
    stats.rounds = s.round ?? 0; stats.turnCount = s.turnCount; stats.virtualMs = now - T0;
    const meta = s.winner ? metas.get(s.winner) : undefined;
    return finish(outcome === 'finished' ? 'finished' : outcome, endReason, meta ? { id: s.winner!, kind: meta.kind, level: meta.level, replaced: !!w?.replaced } : { id: String(s.winner), kind: 'none' });
  }
  stats.rounds = s.round ?? 0; stats.turnCount = s.turnCount; stats.virtualMs = now - T0;
  return finish(outcome === 'finished' ? 'stalled' : outcome, outcome === 'capped' ? 'sin-fin (tope de rondas)' : outcome === 'waiting' ? 'esperando a un humano ausente' : 'sin terminar', null);

  function finish(o: Outcome, endReason: string, winner: SimResult['winner']): SimResult {
    return {
      options: opts, outcome: o, endReason, winner, stats, violations, violationCounts: counts, wallMs: performance.now() - wall0,
      finalWorth: s.players.map((p, i) => { const m = metas.get(p.id)!; return { id: p.id, kind: m.kind, level: m.level, worth: netWorth(s, cfg, p), bankrupt: p.bankrupt, seat: m.seat, turnPos: i }; }),
    };
  }
}

export { TIMER_CONFIG };
