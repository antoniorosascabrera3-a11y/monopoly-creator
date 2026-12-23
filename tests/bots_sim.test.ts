import { fileURLToPath } from 'node:url';
// Simulación determinista de partidas completas (motor + bots) con invariantes tras cada jugada.
// La corrida grande (1.000 partidas) se hace con `node scripts/sim/run.ts`; aquí va una versión rápida para `npm test`,
// semillas de regresión de los fallos que encontró y una “prueba de la prueba”: se corrompen estados a mano para
// comprobar que cada invariante realmente se dispara.
import { describe, it, expect } from 'vitest';
import { applyAction, classicConfig, createGame, themeConfig, type Action, type Config, type GameState, type PlayerInit } from '@engine/index.ts';
import { BOARD_IDS, LEVELS, simulateGame, type SimOptions, type SimResult } from '../scripts/sim/sim.ts';
import { quickMatrix } from '../scripts/sim/matrix.ts';
import { buildGroups, checkState, checkTransition, type Issue } from '../scripts/sim/invariants.ts';
import { auditBots } from '../scripts/sim/audit.ts';
import { buildLeague } from '../scripts/sim/league.ts';
import { reproF01 } from '../scripts/sim/repro/f01.ts';
import { Rng } from '../scripts/sim/rng.ts';

/** Violaciones que cuentan como fallo (la frontera con la BD y los avisos de “partida sin fin” se informan, no rompen la prueba). */
const errorsOf = (r: SimResult) => r.violations.filter((v) => v.severity === 'error');
const show = (r: SimResult, i: number) => `partida ${i} (semilla ${r.options.seed}, mapa ${r.options.boardId}): ${errorsOf(r).slice(0, 3).map((v) => `${v.code} → ${v.message}`).join(' | ')}`;

describe('simulador: matriz rápida (60 partidas deterministas)', () => {
  const entries = quickMatrix(60, 20261222);
  const results: SimResult[] = [];
  it('juega las 60 partidas sin bloqueos ni violaciones de invariantes', { timeout: 150_000 }, () => {
    for (const e of entries) results.push(simulateGame(e.options));
    const bad = results.map((r, i) => ({ r, i })).filter(({ r }) => errorsOf(r).length || r.outcome === 'stalled' || r.outcome === 'crashed' || r.outcome === 'waiting');
    expect(bad.map(({ r, i }) => show(r, i)), 'partidas con problemas').toEqual([]);
  });
  it('cubre todos los niveles de bot, varios mapas y los dos conductores', () => {
    const levels = new Set(results.flatMap((r) => r.options.players.flatMap((p) => (p.kind === 'bot' ? [p.level] : []))));
    for (const l of LEVELS) expect(levels.has(l), `nivel ${l} sin probar`).toBe(true);
    expect(new Set(results.map((r) => r.options.boardId)).size).toBeGreaterThanOrEqual(8);
    expect(new Set(results.map((r) => r.options.driver ?? 'server'))).toEqual(new Set(['server', 'direct']));
    expect(results.reduce((n, r) => n + r.stats.timeoutsBot, 0)).toBeGreaterThan(500); // los bots jugaron de verdad por vencimiento de su temporizador
  });
  it('es determinista: la misma semilla da la misma partida; otra semilla, otra', () => {
    const a = simulateGame(entries[3].options), b = simulateGame(entries[3].options), c = simulateGame({ ...entries[3].options, seed: entries[3].options.seed + 1 });
    expect(JSON.stringify([a.stats, a.finalWorth, a.violationCounts])).toBe(JSON.stringify([b.stats, b.finalWorth, b.violationCounts]));
    expect(JSON.stringify(a.finalWorth)).not.toBe(JSON.stringify(c.finalWorth));
  });
});

describe('simulador: escenarios de bots que dieron problemas', () => {
  const opts = (o: Partial<SimOptions> & Pick<SimOptions, 'players'>): SimOptions => ({ seed: 11, boardId: 'classic', rules: { maxTurns: 25 }, ...o });
  it('1 humano + 7 bots (clásico): los bots juegan solos por el temporizador hasta el final', { timeout: 60_000 }, () => {
    for (const level of LEVELS) {
      const r = simulateGame(opts({ seed: 100 + LEVELS.indexOf(level), players: [{ kind: 'human', policy: 'active' }, ...Array.from({ length: 7 }, () => ({ kind: 'bot' as const, level }))] }));
      expect(errorsOf(r), `nivel ${level}`).toEqual([]);
      expect(r.outcome).toBe('finished'); expect(r.stats.timeoutsBot).toBeGreaterThan(100);
    }
  });
  it('un humano que se desconecta no deja congelados a los bots: la partida termina', () => {
    for (const botReplace of [true, false]) {
      const r = simulateGame(opts({ seed: 21, rules: { maxTurns: 25, botReplace, rollSeconds: 10, manageSeconds: 30 }, players: [{ kind: 'human', policy: 'drops', leaveAt: 4 }, { kind: 'bot', level: LEVELS[0] }, { kind: 'bot', level: LEVELS[LEVELS.length - 1] }] }));
      expect(errorsOf(r)).toEqual([]); expect(r.outcome).toBe('finished'); expect(r.endReason).toBe('sin-humanos');
    }
  });
  it('humano ausente sin límite de tiempo: se informa como espera (diseño), no como fallo del motor', () => {
    const r = simulateGame(opts({ seed: 31, rules: { maxTurns: 25, rollSeconds: 0, manageSeconds: 0 }, players: [{ kind: 'human', policy: 'afk' }, { kind: 'bot', level: LEVELS[0] }] }));
    expect(r.outcome).toBe('waiting'); expect(errorsOf(r)).toEqual([]);
  });
  it('los tratos propuestos a un bot no bloquean a nadie (se quedan sin respuesta y caducan)', () => {
    let toBots = 0, ignored = 0;
    for (let k = 0; k < 6; k++) {
      const r = simulateGame(opts({ seed: 40 + k, players: [{ kind: 'human', policy: 'active' }, { kind: 'bot', level: LEVELS[k % LEVELS.length] }, { kind: 'bot', level: LEVELS[(k + 1) % LEVELS.length] }] }));
      expect(errorsOf(r)).toEqual([]); expect(r.outcome).toBe('finished'); toBots += r.stats.trades.toBots; ignored += r.stats.trades.toBotsIgnored;
    }
    expect(toBots).toBeGreaterThan(0); expect(ignored).toBeGreaterThan(0);
  });
  it('los 16 mapas se pueden jugar con bots hasta el final', { timeout: 120_000 }, () => {
    for (const [i, boardId] of BOARD_IDS.entries()) {
      const r = simulateGame(opts({ seed: 500 + i, boardId, rules: { maxTurns: 10 }, players: [{ kind: 'human', policy: 'passive' }, { kind: 'bot', level: LEVELS[i % LEVELS.length] }, { kind: 'bot', level: LEVELS[(i + 1) % LEVELS.length] }] }));
      expect(errorsOf(r), boardId).toEqual([]); expect(r.outcome, boardId).toBe('finished');
    }
  });
});

describe('regresiones del motor encontradas por el simulador', () => {
  it('F-01: un postor ausente sin turno no deja la partida en fase «subasta» sin subasta', () => {
    const r = reproF01();
    expect(r.stuck, r.detail).toBe(false);
  });
  it('F-01 dentro de una partida completa (humano que se desconecta durante una subasta, sala sin reemplazo)', { timeout: 60_000 }, () => {
    const o: SimOptions = { seed: 3218923642, boardId: 'parks', players: [{ kind: 'human', policy: 'drops' }, { kind: 'bot', level: 'easy' }, { kind: 'bot', level: 'easy' }, { kind: 'bot', level: 'easy' }, { kind: 'bot', level: 'normal' }, { kind: 'bot', level: 'easy' }], rules: { startMoney: 800, auctions: true, mortgages: true, specialCards: true, specialLevel: 'normal', events: true, eventEvery: 3, botReplace: false, maxTurns: 20, rollSeconds: 20, manageSeconds: 60 } };
    const r = simulateGame(o); expect(errorsOf(r).map((v) => v.code)).toEqual([]);
  });
});

describe('auditoría estática de los bots', () => {
  it('el código de decisión no mira los mazos ni usa azar o reloj propios', () => {
    const rep = auditBots(fileURLToPath(new URL('../supabase/functions/_shared/engine', import.meta.url)));
    expect(rep.files.length).toBeGreaterThan(0);
    expect(rep.findings.filter((f) => f.kind === 'prohibido'), 'patrones prohibidos en el código de los bots').toEqual([]);
  });
});

/* ───────── prueba de la prueba: los invariantes se disparan cuando deben ───────── */
describe('los invariantes detectan lo que dicen detectar', () => {
  const NOW = 5_000_000; const cfg: Config = classicConfig(); cfg.rules.rollSeconds = 20; cfg.rules.manageSeconds = 60;
  const groups = buildGroups(cfg);
  const mkInit = (humans: number, bots: number): PlayerInit[] => [
    ...Array.from({ length: humans }, (_, i) => ({ id: `H${i + 1}`, name: `H${i + 1}`, token: `t${i}`, color: '#111' })),
    ...Array.from({ length: bots }, (_, i) => ({ id: `bot-${i + 1}`, name: `B${i + 1}`, token: `t${i + 9}`, color: '#222', bot: 'normal' as const })),
  ];
  const fresh = (humans = 2, bots = 1): GameState => { const s = createGame(mkInit(humans, bots), cfg, new Rng(5).fn, NOW); return s; };
  const ctxFor = (s: GameState) => ({ cfg, groups, now: NOW, driver: 'server' as const, startPlayers: s.players.length });
  const codes = (l: Issue[]) => l.map((i) => i.code);
  const turnIdx = (s: GameState) => s.turn;
  const other = (s: GameState) => s.players.findIndex((_, i) => i !== s.turn);
  const give = (s: GameState, tile: number, owner: string, houses = 0) => { s.props[tile] = { owner, houses, mortgaged: false }; };
  const brown = cfg.board.flatMap((t, i) => (t.type === 'property' && t.color === cfg.board[1].color ? [i] : []));

  it('un estado recién creado no tiene ninguna violación', () => {
    const s = fresh(); expect(checkState(s, ctxFor(s))).toEqual([]);
  });

  const stateCases: [string, string, (s: GameState) => void][] = [
    ['dinero negativo', 'S01-dinero-negativo', (s) => { s.players[0].money = -5; }],
    ['dinero con decimales', 'S01-dinero-no-entero', (s) => { s.players[0].money = 10.5; }],
    ['dinero NaN', 'S01-dinero-no-entero', (s) => { s.players[0].money = NaN; }],
    ['eliminado que conserva dinero', 'S02-eliminado-con-dinero', (s) => { s.players[other(s)].bankrupt = true; s.players[other(s)].money = 40; }],
    ['propiedad de un eliminado', 'S05-dueno-eliminado', (s) => { const o = other(s); s.players[o].bankrupt = true; s.players[o].money = 0; give(s, 1, s.players[o].id); }],
    ['propiedad de un dueño inexistente', 'S05-dueno-inexistente', (s) => { give(s, 1, 'fantasma'); }],
    ['seis casas', 'S05-casas-fuera-de-rango', (s) => { for (const i of brown) give(s, i, s.players[0].id, 6); }],
    ['casas sin grupo completo', 'S06-casas-sin-grupo-completo', (s) => { give(s, brown[0], s.players[0].id, 2); give(s, brown[1], s.players[other(s)].id, 0); }],
    ['casas con propiedad hipotecada', 'S06-casas-con-hipoteca', (s) => { for (const i of brown) give(s, i, s.players[0].id, 1); s.props[brown[0]].mortgaged = true; }],
    ['fase subasta sin subasta', 'S07-fase-subasta-sin-subasta', (s) => { s.phase = 'auction'; s.auction = null; }],
    ['fase deuda sin deuda', 'S07-fase-deuda-sin-deuda', (s) => { s.phase = 'debt'; s.debt = null; }],
    ['subasta en fase de lanzar', 'S07-subasta-fuera-de-fase', (s) => { s.auction = { tile: 1, bid: 0, leader: null, active: [s.players[0].id], idx: 0 }; }],
    ['deudor que no tiene el turno', 'S15-deudor-no-es-el-turno', (s) => { s.phase = 'debt'; s.debt = { payer: s.players[other(s)].id, amount: 100, creditor: null }; }],
    ['acreedor eliminado', 'S15-acreedor-eliminado', (s) => { const o = other(s); s.phase = 'debt'; s.debt = { payer: s.players[turnIdx(s)].id, amount: 100, creditor: s.players[o].id }; s.players[o].bankrupt = true; s.players[o].money = 0; }],
    ['subasta con índice fuera de rango', 'S14-subasta-indice', (s) => { s.phase = 'auction'; s.auction = { tile: 1, bid: 0, leader: null, active: [s.players[0].id], idx: 3 }; }],
    ['ficha en la cárcel en otra casilla', 'S04-carcel-posicion', (s) => { s.players[0].inJail = true; s.players[0].pos = 5; }],
    ['posición fuera del tablero', 'S03-posicion', (s) => { s.players[0].pos = 99; }],
    ['ganador antes de tiempo', 'S09-ganador-antes-de-tiempo', (s) => { s.winner = s.players[0].id; }],
    ['un solo jugador vivo sin terminar', 'S09-un-solo-jugador-vivo', (s) => { for (const p of s.players.slice(1)) { p.bankrupt = true; p.money = 0; } }],
    ['jugador repetido', 'S12-ids-repetidos', (s) => { s.players[1].id = s.players[0].id; }],
    ['partida terminada con temporizador', 'S10-timer-en-partida-terminada', (s) => { s.phase = 'over'; s.winner = s.players[0].id; }],
    ['temporizador no finito', 'S10-temporizador-no-finito', (s) => { s.timer = { ...s.timer!, deadline: NaN }; }],
    ['temporizador de otro turno', 'S10-temporizador-turno', (s) => { s.timer = { ...s.timer!, turn: 99 }; }],
    ['evento caducado', 'S18-evento-caducado', (s) => { s.round = 7; s.event = { kind: 'boom', until: 5 }; }],
  ];
  for (const [name, code, mutate] of stateCases) {
    it(`detecta: ${name} → ${code}`, () => { const s = fresh(); mutate(s); expect(codes(checkState(s, ctxFor(s)))).toContain(code); });
  }
  it('detecta: un bot que debe jugar sin temporizador o con vencimiento en el pasado', () => {
    const s = fresh(1, 2); s.turn = s.players.findIndex((p) => p.bot); s.timer = null;
    expect(codes(checkState(s, ctxFor(s)))).toContain('S10-sin-temporizador');
    const t = fresh(1, 2); t.turn = t.players.findIndex((p) => p.bot); t.timer = { ...t.timer!, deadline: NOW };
    expect(codes(checkState(t, ctxFor(t)))).toContain('S10-vencimiento-en-el-pasado');
  });

  /** Transición real de una compra, para manipular después el estado resultante. */
  const realBuy = () => {
    const prev = fresh(2, 0); const me = prev.players[prev.turn]; me.pos = 1; prev.phase = 'buy';
    const next = applyAction(prev, { type: 'buy' }, me.id, cfg, new Rng(1).fn, NOW + 100);
    return { prev, next, actor: me.id, action: { type: 'buy' } as Action };
  };
  const tctx = (t: ReturnType<typeof realBuy>, action: Action = t.action, single = true) => ({ cfg, groups, prev: t.prev, next: t.next, kind: 'action' as const, actor: t.actor, action, single });

  it('una compra legítima no genera ninguna incidencia (sin falsos positivos)', () => {
    const t = realBuy(); expect(checkTransition(tctx(t))).toEqual([]); expect(checkState(t.next, { ...ctxFor(t.next), now: NOW + 100 })).toEqual([]);
  });
  it('detecta dinero creado de la nada en una compra (conservación exacta)', () => {
    const t = realBuy(); t.next.players[t.next.turn].money += 500; expect(codes(checkTransition(tctx(t)))).toContain('T18-dinero-no-cuadra');
  });
  it('detecta dinero que desaparece en una compra', () => {
    const t = realBuy(); t.next.players[t.next.turn].money -= 7; expect(codes(checkTransition(tctx(t)))).toContain('T18-dinero-no-cuadra');
  });
  it('detecta una creación enorme de dinero en una tirada (cota)', () => {
    const t = realBuy(); t.next.players[0].money += 1_000_000; expect(codes(checkTransition(tctx(t, { type: 'roll' })))).toContain('T18-dinero-creado');
  });
  it('detecta casas que aparecen sin construir', () => {
    const t = realBuy(); for (const i of brown) give(t.next, i, t.actor, 1); expect(codes(checkTransition(tctx(t, { type: 'roll' })))).toContain('T19-casas-creadas');
  });
  it('detecta que seq no avance y que cambie el orden de los jugadores', () => {
    const t = realBuy(); t.next.seq = t.prev.seq; t.next.players.reverse();
    const c = codes(checkTransition(tctx(t))); expect(c).toContain('T11-seq-no-avanza'); expect(c).toContain('T11-orden-jugadores');
  });
  it('detecta una propiedad que cambia de dueño sin trato ni quiebra', () => {
    const t = realBuy(); give(t.prev, 3, t.actor); give(t.next, 3, t.next.players.find((p) => p.id !== t.actor)!.id);
    expect(codes(checkTransition(tctx(t, { type: 'roll' })))).toContain('T16-cambio-de-dueno-ilegal');
  });
  it('detecta un trato aceptado que no transfiere exactamente lo ofrecido', () => {
    const prev = fresh(2, 0); const a = prev.players[prev.turn], b = prev.players.find((p) => p.id !== a.id)!;
    give(prev, 1, a.id); prev.trade = { from: a.id, to: b.id, giveMoney: 100, getMoney: 0, give: [1], get: [] };
    const next = applyAction(prev, { type: 'acceptTrade' }, b.id, cfg, new Rng(1).fn, NOW);
    const ok = { cfg, groups, prev, next, kind: 'action' as const, actor: b.id, action: { type: 'acceptTrade' } as Action, single: true };
    expect(checkTransition(ok)).toEqual([]);
    const bad = structuredClone(next); bad.props[1].owner = a.id; bad.players.find((p) => p.id === a.id)!.money += 30;
    const c = codes(checkTransition({ ...ok, next: bad })); expect(c).toContain('T17-trato-propiedad'); expect(c).toContain('T17-trato-dinero');
  });
  it('detecta que un humano pase a ser bot sin ser un reemplazo, o que un bot cambie de nivel', () => {
    const t = realBuy(); t.next.players[0].bot = 'hard'; expect(codes(checkTransition(tctx(t)))).toContain('T14-bot-cambia');
    const u = fresh(1, 1); const bi = u.players.findIndex((p) => p.bot); const nx = structuredClone(u); nx.seq++; nx.players[bi].bot = 'hard';
    expect(codes(checkTransition({ cfg, groups, prev: u, next: nx, kind: 'timeout', actor: u.players[bi].id, action: { type: 'endTurn' }, single: true }))).toContain('T14-nivel-cambia');
  });
  it('el tablero temático también cumple el estado inicial', () => {
    const c2 = themeConfig('nyc'); const s = createGame(mkInit(2, 1), c2, new Rng(9).fn, NOW);
    expect(checkState(s, { cfg: c2, groups: buildGroups(c2), now: NOW, driver: 'server', startPlayers: 3 })).toEqual([]);
  });
});

describe('liga de niveles: la estadística distingue lo que debe distinguir', () => {
  const LV = ['a', 'b', 'c'];
  /** 200 partidas inventadas de 3 asientos: el patrimonio de cada nivel sale de `worthOf` con un ruido de ±20 %. */
  const fake = (worthOf: (level: string) => number): SimResult[] => {
    const rng = new Rng(77);
    return Array.from({ length: 200 }, () => {
      const seats = rng.shuffle(LV).map((level, i) => ({ id: `bot-${i}`, kind: 'bot' as const, level, worth: Math.round(worthOf(level) * (0.8 + rng.next() * 0.4)), bankrupt: false, seat: i, turnPos: i }));
      const best = seats.reduce((m, x) => (x.worth > m.worth ? x : m));
      return { finalWorth: seats, winner: { id: best.id, kind: 'bot', level: best.level } } as unknown as SimResult;
    });
  };
  it('reconoce una escalera claramente ordenada', () => {
    const l = buildLeague(fake((x) => ({ a: 1000, b: 2000, c: 3500 }[x] ?? 0)), LV, 400, 1);
    expect(l.ordered).toBe(true); expect(l.pairs.every((p) => p.diff > 0 && p.pNotBetter <= 0.05)).toBe(true);
    expect(l.levels.map((r) => r.level)).toEqual(LV); expect(l.levels[2].wins).toBeGreaterThan(l.levels[0].wins);
  });
  it('no declara ordenados a niveles idénticos', () => {
    const l = buildLeague(fake(() => 2000), LV, 400, 1);
    expect(l.ordered).toBe(false); expect(l.levels.every((r) => Math.abs(r.relWorth - 1) < 0.05)).toBe(true);
  });
  it('detecta un nivel «más fuerte» que juega peor', () => {
    const l = buildLeague(fake((x) => ({ a: 3000, b: 1500, c: 1500 }[x] ?? 0)), LV, 400, 1);
    expect(l.ordered).toBe(false); expect(l.pairs[0].diff).toBeLessThan(0); expect(l.pairs[0].pNotBetter).toBeGreaterThan(0.95);
  });
  it('es determinista: mismos datos y misma semilla dan el mismo informe', () => {
    const r = fake((x) => ({ a: 1000, b: 1200, c: 1100 }[x] ?? 0));
    expect(JSON.stringify(buildLeague(r, LV, 300, 5))).toBe(JSON.stringify(buildLeague(r, LV, 300, 5)));
  });
});
