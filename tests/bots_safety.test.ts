// Fase 2 · Red de seguridad del motor para los turnos automáticos: un bot (o un vencimiento) jamás debe dejar la partida detenida.
import { describe, expect, it } from 'vitest';
import { actorOf, applyAction, applyTimeout, applyTimeoutSafe, BOT_FOLLOWUP_MS, BOT_MAX_ACTIONS_PER_TURN, BOT_THINK_MS, botStep, can, classicConfig, createGame, repairState, RuleError, safeAction, type Action, type GameState } from '@engine/index.ts';

const cfg = { ...classicConfig(), rules: { ...classicConfig().rules, specialCards: false } };
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const bots = (n = 2, level: 'easy' | 'normal' | 'hard' = 'normal') => createGame(Array.from({ length: n }, (_, i) => ({ id: `bot-${i}`, name: `B${i}`, token: 't', color: '#000', bot: level })), cfg, seq(0.1, 0.9, 0.4, 0.7, 0.2), 0);
const mixed = () => createGame([{ id: 'h', name: 'H', token: 't', color: '#000' }, { id: 'bot-1', name: 'B1', token: 't', color: '#000', bot: 'normal' }], cfg, () => 0.99, 0);
const actorTurn = (s: GameState) => s.players[s.turn];
// Una partida solo con bots termina sola («No quedan jugadores humanos»), así que las partidas largas llevan 1 humano activo que juega con la lógica del bot normal.
const withHuman = (nBots: number, level: 'easy' | 'normal' | 'hard', rng: () => number) =>
  createGame([{ id: 'h', name: 'H', token: 't', color: '#000' }, ...Array.from({ length: nBots }, (_, i) => ({ id: `bot-${i}`, name: `B${i}`, token: 't', color: '#000', bot: level }))], cfg, rng, 0);
type Stepper = typeof applyTimeout;
/** Un paso de la partida: el humano activo juega por sí mismo; a un bot le vence su temporizador (como hace el servidor). */
function step(s: GameState, rng: () => number, fn: Stepper, clock: { t: number }) {
  const who = actorOf(s)!; const p = s.players.find((x) => x.id === who)!;
  if (!p.bot) {
    const a = botStep(s, cfg, 'normal', who) ?? ({ type: s.phase === 'auction' ? 'pass' : 'endTurn' } as Action);
    clock.t += 400; return { state: applyAction(s, a, who, cfg, rng, clock.t), actor: who, action: a, bot: false as const, recovered: undefined as string | undefined };
  }
  clock.t = Math.max(clock.t, s.timer!.deadline) + 1;
  return { ...fn(s, cfg, rng, clock.t), bot: true as const, recovered: (fn as unknown as { recovered?: never }).recovered };
}

describe('RuleError: jugada ilegal ≠ fallo del motor', () => {
  it('una acción ilegal lanza RuleError con el mensaje original', () => {
    const s = mixed(); s.turn = 0;
    let e: unknown; try { applyAction(s, { type: 'buy' }, 'h', cfg, () => 0.5, 0); } catch (x) { e = x; }
    expect(e).toBeInstanceOf(RuleError); expect(e).toBeInstanceOf(Error); expect((e as Error).message.length).toBeGreaterThan(3);
  });
  it('actuar fuera de turno y un jugador inexistente también son RuleError', () => {
    const s = mixed(); s.turn = 0;
    expect(() => applyAction(s, { type: 'roll' }, 'bot-1', cfg, () => 0.5, 0)).toThrow(RuleError);
    expect(() => applyAction(s, { type: 'roll' }, 'nadie', cfg, () => 0.5, 0)).toThrow(RuleError);
  });
});

describe('applyTimeoutSafe', () => {
  it('en una partida normal da exactamente el mismo resultado que applyTimeout (no cambia el comportamiento)', () => {
    let a = withHuman(3, 'normal', seq(0.1, 0.9, 0.4, 0.7, 0.2)), b = structuredClone(a); const ca = { t: 0 }, cb = { t: 0 }; let botSteps = 0;
    for (let i = 0; i < 600 && a.phase !== 'over'; i++) {
      const ra = step(a, seq(0.3, 0.6, 0.15, 0.85, 0.5, 0.05), applyTimeout, ca), rb = step(b, seq(0.3, 0.6, 0.15, 0.85, 0.5, 0.05), (p, c, r, n) => { const x = applyTimeoutSafe(p, c, r, n); expect(x.recovered).toBeUndefined(); return x; }, cb);
      expect(rb.actor).toBe(ra.actor); expect(rb.action).toEqual(ra.action); if (ra.bot) botSteps++;
      expect({ ...rb.state, botActs: undefined }).toEqual({ ...ra.state, botActs: undefined }); a = ra.state; b = rb.state;
    }
    expect(botSteps).toBeGreaterThan(40); // la comparación sí cubrió muchas jugadas de bots
  });
  it('si todavía no vence, sigue lanzando el error de siempre (no lo disfraza de fallo)', () => {
    const s = bots(2);
    expect(() => applyTimeoutSafe(s, cfg, () => 0.5, s.timer!.deadline - 1)).toThrow(/todavía no vence/);
  });
  it('un bot cuyo cálculo falla por un error inesperado avanza con una acción segura y lo avisa', () => {
    const s = bots(2); s.phase = 'debt'; s.debt = null; // estado incoherente: botStep lee `debt.amount` y revienta con TypeError
    s.timer = { kind: 'manage', turn: s.turnCount, at: 0, startsAt: 0, deadline: 0 };
    expect(() => applyTimeout(s, cfg, () => 0.5, 1)).toThrow(TypeError);
    const r = applyTimeoutSafe(s, cfg, () => 0.5, 1);
    expect(r.recovered).toMatch(/null|undefined|amount/i);
    expect(r.state).not.toEqual(s);
    expect(r.state.phase).not.toBe('debt'); expect(r.state.players.every((p) => !p.bankrupt)).toBe(true); // se repara el estado: no se elimina a nadie por un fallo del servidor
  });
  it('un temporizador de humano también se resuelve con la salida segura si el cálculo normal falla', () => {
    const s = mixed(); s.turn = 0; s.phase = 'debt'; s.debt = null; s.timer = { kind: 'manage', turn: s.turnCount, at: 0, startsAt: 0, deadline: 0 };
    const r = applyTimeoutSafe(s, cfg, () => 0.5, 1);
    expect(r.actor).toBe('h'); expect(r.state).not.toEqual(s);
  });
});

describe('safeAction: siempre devuelve algo legal o null (nunca una acción ilegal)', () => {
  it('en cada fase propone una acción que el motor acepta', () => {
    const s = bots(2); const who = actorTurn(s).id;
    for (const phase of ['roll', 'end'] as const) {
      const st = structuredClone(s); st.phase = phase;
      const a = safeAction(st, cfg, who); expect(a).not.toBeNull();
      expect(can(st, a!, who, cfg)).toBe(true);
    }
  });
  it('en un estado sin salida (fase «subasta» sin subasta: ni abandonar es legal) devuelve null en lugar de una acción que fallaría', () => {
    const s = bots(2); s.phase = 'auction'; s.auction = null;
    expect(safeAction(s, cfg, actorTurn(s).id)).toBeNull();
  });
});

const four = () => { const s = createGame(['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), token: 't', color: '#000' })), cfg, () => 0.99, 0); s.turn = s.players.findIndex((p) => p.id === 'a'); return s; };
const face = (n: number) => (n - 0.5) / 6;
describe('subasta con un postor ausente (hallazgo F-01 del simulador): la partida nunca se queda sin salida', () => {
  /** a (en turno) rechaza comprar → subasta; a puja, b se retira y le toca a c, que ya tiene 2 ausencias. */
  function auctionWithIdleBidder(botReplace: boolean) {
    const c0 = { ...cfg, rules: { ...cfg.rules, botReplace, auctions: true } };
    let s = four(); let now = 0; const r = seq(face(1), face(2));
    s = applyAction(s, { type: 'roll' }, 'a', c0, r, now); expect(s.phase).toBe('buy');
    s = applyAction(s, { type: 'decline' }, 'a', c0, () => 0.5, now); expect(s.phase).toBe('auction');
    s = applyAction(s, { type: 'bid', amount: 10 }, 'a', c0, () => 0.5, now);
    s = applyAction(s, { type: 'pass' }, 'b', c0, () => 0.5, now);
    expect(actorOf(s)).toBe('c'); s.players.find((p) => p.id === 'c')!.idle = 2;
    return { s, c0, now: s.timer!.deadline + 1 };
  }
  it('al llegar c a 3 ausencias sin reemplazo por bot, abandona y la partida SIGUE (antes quedaba en fase «subasta» sin subasta)', () => {
    const { s, c0, now } = auctionWithIdleBidder(false);
    const r = applyTimeout(s, c0, () => 0.5, now);
    expect(r.state.left).toContain('c'); expect(r.state.players.find((p) => p.id === 'c')!.bankrupt).toBe(true);
    expect(r.state.phase).not.toBe('auction'); expect(r.state.auction).toBeNull();
    expect(r.state.timer).not.toBeNull(); // el siguiente turno ya tiene temporizador
    const next = actorOf(r.state)!; expect(['a', 'b', 'd']).toContain(next);
    const a = safeAction(r.state, c0, next); expect(a).not.toBeNull(); expect(() => applyAction(r.state, a!, next, c0, () => 0.5, now)).not.toThrow();
  });
  it('con reemplazo por bot, el postor ausente pasa a ser bot y la subasta continúa', () => {
    const { s, c0, now } = auctionWithIdleBidder(true);
    const r = applyTimeout(s, c0, () => 0.5, now);
    expect(r.state.players.find((p) => p.id === 'c')!.bot).toBe('normal'); expect(r.state.phase).toBe('auction'); expect(r.state.auction).not.toBeNull();
  });
  it('un estado ya guardado en producción con «subasta» sin subasta se repara solo, sin perder nada', () => {
    const { s } = auctionWithIdleBidder(false);
    const stuck = structuredClone(s); stuck.auction = null; // el estado que dejaba el motor anterior
    stuck.timer = { kind: 'manage', turn: stuck.turnCount, at: 0, startsAt: 0, deadline: 0 };
    const fixed = repairState(stuck, cfg, 1);
    expect(fixed).not.toBeNull(); expect(fixed!.phase).not.toBe('auction'); expect(fixed!.players.map((p) => p.money)).toEqual(stuck.players.map((p) => p.money));
    const r = applyTimeoutSafe(stuck, cfg, () => 0.5, 1);
    expect(r.recovered).toMatch(/reparado/); expect(r.state.phase).not.toBe('auction');
    expect(repairState(r.state, cfg, 1)).toBeNull(); // un estado sano no se toca
  });
  it('lo mismo con «deuda» sin deuda y con un jugador eliminado en la lista de postores', () => {
    const s = four(); s.phase = 'debt'; s.debt = null; s.timer = { kind: 'manage', turn: s.turnCount, at: 0, startsAt: 0, deadline: 0 };
    expect(repairState(s, cfg, 1)!.phase).not.toBe('debt');
    const t = four(); t.phase = 'auction'; t.auction = { tile: 3, bid: 20, leader: 'a', active: ['a', 'c', 'd'], idx: 1 }; t.players.find((p) => p.id === 'c')!.bankrupt = true;
    const fixed = repairState(t, cfg, 1)!; expect(fixed.auction?.active ?? []).not.toContain('c');
  });
});

describe('tope de acciones de un bot por turno', () => {
  it('cada acción de bot suma al contador del turno y un turno nuevo lo reinicia', () => {
    let s = withHuman(3, 'normal', seq(0.1, 0.9, 0.4, 0.7, 0.2)); const clock = { t: 0 }; const seen: number[] = []; let botSteps = 0;
    for (let i = 0; i < 400 && s.phase !== 'over'; i++) {
      const r = step(s, seq(0.3, 0.6, 0.15, 0.85, 0.5, 0.05), applyTimeoutSafe, clock);
      if (r.bot) { botSteps++; expect(r.state.botActs).toBeDefined(); expect(r.state.botActs!.turn).toBe(s.turnCount); seen.push(r.state.botActs!.n); }
      s = r.state;
    }
    expect(botSteps).toBeGreaterThan(30);
    expect(Math.max(...seen)).toBeLessThanOrEqual(BOT_MAX_ACTIONS_PER_TURN);
    expect(seen.filter((n) => n === 1).length).toBeGreaterThan(5); // el contador volvió a empezar en turnos distintos
  });
  it('al superar el tope, el bot solo hace la acción más conservadora (cierra el turno) aunque botStep quisiera construir', () => {
    const s = bots(2); const bot = actorTurn(s); s.phase = 'end'; s.turnCount = 7;
    for (const i of [1, 3]) s.props[i] = { owner: bot.id, houses: 0, mortgaged: false }; bot.money = 5000;
    s.timer = { kind: 'manage', turn: 7, at: 0, startsAt: 0, deadline: 0 };
    const natural = botStep(s, cfg, bot.bot!, bot.id); expect(natural).not.toBeNull();
    s.botActs = { turn: 7, n: BOT_MAX_ACTIONS_PER_TURN };
    const r = applyTimeoutSafe(s, cfg, () => 0.5, 1);
    expect(r.action).toEqual({ type: 'endTurn' } satisfies Action); expect(r.state.turn).not.toBe(s.turn);
  });
});

describe('todas las acciones automáticas avanzan el estado (nunca se repite el mismo estado)', () => {
  it('partidas con bots de todos los niveles avanzan con cada paso y sin recuperaciones inesperadas', () => {
    let total = 0, finished = 0;
    for (const lvl of ['easy', 'normal', 'hard'] as const) for (let seed = 1; seed <= 2; seed++) {
      let k = seed * 7919; const r = () => { k = (k * 16807) % 2147483647; return k / 2147483647; };
      let s = withHuman(3, lvl, r); const clock = { t: 0 };
      for (let i = 0; i < 1800 && s.phase !== 'over'; i++) {
        const before = s.seq;
        const res = step(s, r, (p, c, rr, n) => { const x = applyTimeoutSafe(p, c, rr, n); expect(x.recovered, `recuperación inesperada (${lvl}, semilla ${seed}, paso ${i})`).toBeUndefined(); return x; }, clock);
        s = res.state; total++;
        if (s.phase !== 'over') expect(s.seq, `el estado no avanzó (${lvl}, semilla ${seed}, paso ${i})`).toBeGreaterThan(before); // seq cuenta cada acción aplicada
      }
      if (s.phase === 'over') finished++;
    }
    expect(total).toBeGreaterThan(1000);
  }, 60_000);
});

describe('ritmo de los bots y registro (hallazgos F-02 y F-08 del simulador)', () => {
  it('la pausa entre acciones de gestión consecutivas del mismo bot es corta (construye varias casas seguidas)', () => {
    const s = mixed(); const bi = s.players.findIndex((p) => p.id === 'bot-1'); s.turn = bi; s.phase = 'end';
    for (const t of [1, 3]) s.props[t] = { owner: 'bot-1', houses: 0, mortgaged: false }; // grupo marrón completo: puede construir
    s.players[bi].money = 5000;
    s.timer = { kind: 'manage', turn: s.turnCount, at: 0, startsAt: 0, deadline: 0 };
    const r1 = applyTimeout(s, cfg, () => 0.5, 1);
    expect(r1.action.type).toBe('build'); expect(r1.state.phase).toBe('end'); expect(r1.state.turn).toBe(bi);
    expect(r1.state.timer!.deadline - r1.state.timer!.startsAt).toBeLessThanOrEqual(BOT_FOLLOWUP_MS);
    // la primera acción de un turno (tras tirar los dados) sigue usando el ritmo normal del nivel
    const t = mixed(); t.turn = t.players.findIndex((p) => p.id === 'bot-1'); t.phase = 'roll'; t.timer = { kind: 'roll', turn: t.turnCount, at: 0, startsAt: 0, deadline: 0 };
    const r2 = applyTimeout(t, cfg, seq(0.3, 0.3), 1);
    if (r2.state.timer && actorOf(r2.state) === 'bot-1' && r2.state.phase !== 'end') expect(r2.state.timer.deadline - r2.state.timer.startsAt).toBe(BOT_THINK_MS.normal);
  });
  it('el registro de la partida nunca pasa de 150 líneas, tampoco con los avisos de «se acabó el tiempo»', () => {
    const s = mixed(); s.turn = 0; s.log = Array.from({ length: 150 }, (_, i) => `línea ${i}`);
    s.timer = { kind: 'roll', turn: s.turnCount, at: 0, startsAt: 0, deadline: 0 };
    const r = applyTimeout(s, cfg, () => 0.5, 1); expect(r.state.log.length).toBeLessThanOrEqual(150);
    expect(r.state.log.some((l) => /no lanzó a tiempo/.test(l))).toBe(true);
  });
  it('el tope por turno es holgado (120): el turno más largo medido en 1 000 partidas fue de 61 acciones', () => { expect(BOT_MAX_ACTIONS_PER_TURN).toBeGreaterThanOrEqual(120); });
});
