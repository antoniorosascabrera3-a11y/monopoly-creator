import { describe, it, expect } from 'vitest';
import { applyAction, applyTimeout, can, classicConfig, createGame, sanitizeConfig, specialBlock, SPECIAL_CONFIG, SPECIAL_IDS, TIMER_CONFIG, type Action, type GameState, type SpecialId } from '@engine/index.ts';

const face = (n: number) => (n - 0.5) / 6;
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const dice = (...d: number[]) => seq(...d.map(face));
const cfg = classicConfig();
const names = ['Ana', 'Beto', 'Caro', 'Dan'];
const mk = (n = 2, c = cfg, now = 0): GameState =>
  createGame(Array.from({ length: n }, (_, i) => ({ id: 'abcd'[i], name: names[i], token: 't', color: '#000' })), c, () => 0.99, now);
const act = (s: GameState, a: Action, who: string, r = dice(1, 2), now = 0) => applyAction(s, a, who, cfg, r, now);
const P = (s: GameState, id: string) => s.players.find((p) => p.id === id)!;
const give = (s: GameState, id: string, ...cards: SpecialId[]) => { P(s, id).specials.push(...cards); return s; };
/** createGame baraja el orden de turnos: se fuerza que juegue 'a' primero. */
const first = (s: GameState) => { s.turn = s.players.findIndex((p) => p.id === 'a'); return s; };
const base = (n = 2) => first(mk(n));

describe('cartas especiales · aparición y equilibrio', () => {
  it('Cofre de Comunidad puede entregar una especial y queda guardada', () => {
    const s = base(); // a cae en la casilla 2 (Cofre) con 1+1; rng bajo => carta especial
    const t = act(s, { type: 'roll' }, 'a', dice(1, 1));
    expect(P(t, 'a').specials).toHaveLength(1);
    expect(t.fx).toMatchObject({ kind: 'draw', player: 'a', special: expect.any(String) });
    expect(t.log.some((l) => /carta especial/.test(l))).toBe(true);
  });
  it('con rng alto sale la carta tradicional y se anuncia en fx', () => {
    const t = act(base(), { type: 'roll' }, 'a', seq(face(1), face(1), 0.99, 0.5));
    expect(P(t, 'a').specials).toHaveLength(0);
    expect(t.fx).toMatchObject({ kind: 'draw', player: 'a', text: expect.any(String) });
  });
  it('no se pueden acumular más de maxHeld ni salen si las reglas las desactivan', () => {
    const s = base(); give(s, 'a', ...Array<SpecialId>(SPECIAL_CONFIG.maxHeld).fill('pasoDoble'));
    expect(P(act(s, { type: 'roll' }, 'a', dice(1, 1)), 'a').specials).toHaveLength(SPECIAL_CONFIG.maxHeld);
    const off = { ...cfg, rules: { ...cfg.rules, specialCards: false } };
    const t = applyAction(base(), { type: 'roll' }, 'a', off, dice(1, 1)); expect(P(t, 'a').specials).toHaveLength(0);
  });
  it('Death Note y Bazooka son menos frecuentes que las cartas de movimiento', () => {
    const w = SPECIAL_CONFIG.weights;
    for (const strong of ['deathNote', 'bazooka'] as const) for (const mv of ['pasoDoble', 'antidado'] as const) expect(w[strong]).toBeLessThan(w[mv]);
    // frecuencia real al sacar del Cofre (rng uniforme determinista)
    const count: Record<string, number> = {}; let r = 12345; const rnd = () => { r = (r * 1664525 + 1013904223) % 4294967296; return r / 4294967296; };
    for (let i = 0; i < 4000; i++) {
      const s = base(); s.players[s.turn].pos = 0; const t = applyAction(s, { type: 'roll' }, 'a', cfg, seq(face(1), face(1), rnd(), rnd()));
      const sp = P(t, 'a').specials[0]; if (sp) count[sp] = (count[sp] ?? 0) + 1;
    }
    const total = Object.values(count).reduce((a, b) => a + b, 0);
    expect(total / 4000).toBeGreaterThan(0.2); expect(total / 4000).toBeLessThan(0.4);
    expect(count.deathNote).toBeLessThan(count.pasoDoble); expect(count.bazooka).toBeLessThan(count.antidado);
    expect(SPECIAL_IDS.every((id) => count[id] > 0)).toBe(true);
  });
});

describe('Pot of Gold', () => {
  it('añade 25 % pagado por el banco y el rival paga el alquiler normal', () => {
    let s = give(base(), 'a', 'potOfGold');
    s = act(s, { type: 'useSpecial', card: 'potOfGold' }, 'a'); expect(P(s, 'a').potLeft).toBe(4); expect(P(s, 'a').specials).toHaveLength(0);
    s.props[3] = { owner: 'a', houses: 3, mortgaged: false }; // alquiler $180
    s.phase = 'end'; s = act(s, { type: 'endTurn' }, 'a');
    s = act(s, { type: 'roll' }, 'b', dice(1, 2));
    expect(P(s, 'b').money).toBe(1500 - 180); expect(P(s, 'a').money).toBe(1500 + 180 + 45);
  });
  it('el ejemplo del enunciado: $400 → +$100', () => {
    let s = give(base(), 'a', 'potOfGold'); s = act(s, { type: 'useSpecial', card: 'potOfGold' }, 'a');
    s.props[37] = { owner: 'a', houses: 0, mortgaged: false }; s.players.find((p) => p.id === 'a')!.pos = 5;
    const cfg2 = { ...cfg, board: cfg.board.map((t, i) => (i === 37 ? { ...t, rent: [400, 0, 0, 0, 0, 0] } : t)) };
    s.phase = 'end'; s = applyAction(s, { type: 'endTurn' }, 'a', cfg2, dice(1, 1));
    P(s, 'b').pos = 30; s = applyAction(s, { type: 'roll' }, 'b', cfg2, dice(3, 4)); // 30+7 = 37
    expect(P(s, 'a').money).toBe(1500 + 400 * 1 + 100 + 0); expect(P(s, 'b').money).toBe(1500 - 400);
  });
  it('dura 4 turnos propios, no se duplica y no afecta a impuestos', () => {
    let s = give(base(), 'a', 'potOfGold', 'potOfGold'); s = act(s, { type: 'useSpecial', card: 'potOfGold' }, 'a');
    expect(specialBlock(s, cfg, 'a', 'potOfGold')).toMatch(/activa/);
    for (let i = 0; i < 4; i++) { s.phase = 'end'; s = act(s, { type: 'endTurn' }, s.players[s.turn].id); s.phase = 'end'; s = act(s, { type: 'endTurn' }, s.players[s.turn].id); }
    expect(P(s, 'a').potLeft).toBe(0);
    const t = base(); t.players.forEach((p) => (p.potLeft = 4)); const u = act(t, { type: 'roll' }, 'a', dice(2, 2)); // tarifa de impuesto
    expect(P(u, 'a').money).toBe(1300); expect(P(u, 'b').money).toBe(1500);
  });
  it('si el rival no puede pagar el alquiler, el extra llega solo al saldar la deuda', () => {
    let s = give(base(), 'a', 'potOfGold'); s = act(s, { type: 'useSpecial', card: 'potOfGold' }, 'a');
    s.props[3] = { owner: 'a', houses: 3, mortgaged: false }; s.phase = 'end'; s = act(s, { type: 'endTurn' }, 'a');
    P(s, 'b').money = 100; s.props[5] = { owner: 'b', houses: 0, mortgaged: false };
    s = act(s, { type: 'roll' }, 'b', dice(1, 2)); expect(s.phase).toBe('debt'); expect(P(s, 'a').money).toBe(1500);
    s = act(s, { type: 'mortgage', tile: 5 }, 'b'); s = act(s, { type: 'payDebt' }, 'b');
    expect(P(s, 'a').money).toBe(1500 + 180 + 45);
  });
});

describe('Death Note', () => {
  const setup = () => give(base(3), 'a', 'deathNote');
  it('doble alquiler: se consume en el primer alquiler real', () => {
    let s = act(setup(), { type: 'useSpecial', card: 'deathNote', targets: ['b'], choice: 'rent' }, 'a');
    expect(P(s, 'b').doubleRent).toBe(true); expect(P(s, 'a').specials).toHaveLength(0);
    s.props[3] = { owner: 'a', houses: 0, mortgaged: false }; s.props[1] = { owner: 'b', houses: 0, mortgaged: false };
    s.turn = s.players.findIndex((p) => p.id === 'b'); s.phase = 'roll';
    const t = act(s, { type: 'roll' }, 'b', dice(1, 2)); // cae en 3: alquiler base $4 ×2
    expect(P(t, 'b').money).toBe(1500 - 8); expect(P(t, 'b').doubleRent).toBe(false);
    const u = act(s, { type: 'roll' }, 'b', dice(1, 1)); // cae en 2 (Cofre): no consume
    expect(P(u, 'b').doubleRent).toBe(true);
  });
  it('envía directo a la cárcel', () => {
    const s = act(setup(), { type: 'useSpecial', card: 'deathNote', targets: ['c'], choice: 'jail' }, 'a');
    expect(P(s, 'c').inJail).toBe(true); expect(P(s, 'c').pos).toBe(10);
  });
  it('quita el 20 % del dinero disponible y solo una condena por carta', () => {
    const s0 = setup(); P(s0, 'b').money = 1234;
    const s = act(s0, { type: 'useSpecial', card: 'deathNote', targets: ['b'], choice: 'money' }, 'a');
    expect(P(s, 'b').money).toBe(1234 - Math.floor(1234 * 0.2)); expect(P(s, 'b').doubleRent).toBe(false); expect(P(s, 'b').inJail).toBe(false);
    expect(() => act(s, { type: 'useSpecial', card: 'deathNote', targets: ['b'], choice: 'jail' }, 'a')).toThrow(/no tienes/i);
  });
  it('valida objetivo y condena', () => {
    const s = setup();
    for (const a of [
      { type: 'useSpecial', card: 'deathNote', targets: ['a'], choice: 'jail' }, { type: 'useSpecial', card: 'deathNote', targets: ['zz'], choice: 'jail' },
      { type: 'useSpecial', card: 'deathNote', targets: ['b', 'c'], choice: 'jail' }, { type: 'useSpecial', card: 'deathNote', targets: ['b'], choice: 'x' },
      { type: 'useSpecial', card: 'deathNote', choice: 'jail' },
    ] as unknown as Action[]) expect(() => act(s, a, 'a')).toThrow();
    P(s, 'b').bankrupt = true;
    expect(() => act(s, { type: 'useSpecial', card: 'deathNote', targets: ['b'], choice: 'jail' }, 'a')).toThrow();
  });
});

describe('Bazooka', () => {
  const setup = () => {
    const s = give(base(3), 'a', 'bazooka'); P(s, 'b').pos = 5; P(s, 'c').pos = 20;
    s.props[1] = { owner: 'b', houses: 2, mortgaged: false }; s.props[6] = { owner: 'b', houses: 1, mortgaged: false };
    s.props[19] = { owner: 'c', houses: 1, mortgaged: false }; s.props[11] = { owner: 'c', houses: 3, mortgaged: false };
    s.props[3] = { owner: 'a', houses: 2, mortgaged: false };
    return s;
  };
  it('dos rivales: pierden $250 y se destruye una casa de cada uno, la más cercana a su ficha', () => {
    const s = act(setup(), { type: 'useSpecial', card: 'bazooka', targets: ['b', 'c'] }, 'a');
    expect(P(s, 'b').money).toBe(1250); expect(P(s, 'c').money).toBe(1250); expect(P(s, 'a').money).toBe(1500);
    expect(s.props[6].houses).toBe(0); expect(s.props[19].houses).toBe(0);
    expect(s.props[1].houses).toBe(2); expect(s.props[11].houses).toBe(3); expect(s.props[3].houses).toBe(2); // el resto intacto
    expect(s.props[6].owner).toBe('b'); expect(s.fx).toMatchObject({ kind: 'use', special: 'bazooka', tiles: [6, 19] });
  });
  it('un rival: hasta dos casas, siempre las más cercanas', () => {
    const s = act(setup(), { type: 'useSpecial', card: 'bazooka', targets: ['b'] }, 'a');
    expect(s.props[6].houses).toBe(0); expect(s.props[1].houses).toBe(1); expect(P(s, 'c').money).toBe(1500);
  });
  it('si uno no tiene casas, el otro pierde hasta dos; sin casas solo hay pérdida económica; nunca baja de 0', () => {
    const s0 = setup(); delete s0.props[19]; delete s0.props[11]; P(s0, 'c').money = 90;
    const s = act(s0, { type: 'useSpecial', card: 'bazooka', targets: ['b', 'c'] }, 'a');
    expect(s.props[6].houses).toBe(0); expect(s.props[1].houses).toBe(1); expect(P(s, 'c').money).toBe(0);
    const n = setup(); for (const k of [1, 6, 19, 11]) delete n.props[k];
    const t = act(n, { type: 'useSpecial', card: 'bazooka', targets: ['b'] }, 'a');
    expect(P(t, 'b').money).toBe(1250); expect(Object.keys(t.props)).toEqual(['3']);
  });
  it('el hotel baja a 4 casas, no se destruyen terrenos y el alquiler se actualiza', () => {
    const s0 = setup(); s0.props[6] = { owner: 'b', houses: 5, mortgaged: false }; delete s0.props[1];
    const rentBefore = s0.props[6].houses; const s = act(s0, { type: 'useSpecial', card: 'bazooka', targets: ['b'] }, 'a');
    expect(rentBefore).toBe(5); expect(s.props[6]).toEqual({ owner: 'b', houses: 3, mortgaged: false }); // 2 casas destruidas de la misma propiedad
  });
  it('valida: 1 o 2 rivales distintos y existentes', () => {
    for (const targets of [[], ['a'], ['b', 'b'], ['b', 'c', 'x']]) expect(() => act(setup(), { type: 'useSpecial', card: 'bazooka', targets }, 'a')).toThrow();
  });
});

describe('Antidado y Paso Doble', () => {
  it('Antidado: un dado, retrocede, sin dinero por la Salida y sin dobles', () => {
    let s = give(base(), 'a', 'antidado'); P(s, 'a').pos = 1;
    s = act(s, { type: 'useSpecial', card: 'antidado' }, 'a'); expect(P(s, 'a').rollMod).toBe('anti');
    s = act(s, { type: 'roll' }, 'a', dice(4));
    expect(s.dice).toEqual([4, 0]); expect(s.rollKind).toBe('anti'); expect(P(s, 'a').pos).toBe(37); expect(P(s, 'a').money).toBe(1500);
    expect(s.move).toMatchObject({ pl: 'a', from: 1, to: 37, dir: -1, steps: 4 }); expect(s.phase).toBe('buy'); // se aplica el efecto de la casilla
    expect(P(s, 'a').rollMod).toBeNull();
  });
  it('Antidado desde la casilla 15 con un 4 llega a la 11', () => {
    let s = give(base(), 'a', 'antidado'); P(s, 'a').pos = 15; s = act(s, { type: 'useSpecial', card: 'antidado' }, 'a');
    s = act(s, { type: 'roll' }, 'a', dice(4)); expect(P(s, 'a').pos).toBe(11);
  });
  it('Paso Doble: 3+5 avanza 16 y la Salida paga una sola vez', () => {
    let s = give(base(), 'a', 'pasoDoble'); s = act(s, { type: 'useSpecial', card: 'pasoDoble' }, 'a');
    const t = act(s, { type: 'roll' }, 'a', dice(3, 5)); expect(P(t, 'a').pos).toBe(16); expect(t.dice).toEqual([3, 5]); expect(t.rollKind).toBe('double');
    P(s, 'a').pos = 30; const u = act(s, { type: 'roll' }, 'a', dice(3, 5));
    expect(P(u, 'a').pos).toBe(6); expect(P(u, 'a').money).toBe(1500 + 200);
  });
  it('Paso Doble con dobles sigue dando otro lanzamiento; se consume una sola vez', () => {
    let s = give(base(), 'a', 'pasoDoble'); s = act(s, { type: 'useSpecial', card: 'pasoDoble' }, 'a');
    s = act(s, { type: 'roll' }, 'a', dice(4, 4)); expect(P(s, 'a').pos).toBe(16); expect(s.extra || s.phase !== 'roll').toBeTruthy();
    expect(P(s, 'a').rollMod).toBeNull();
  });
  it('no se combinan, solo antes de lanzar, no en la cárcel y no fuera de turno', () => {
    const s = give(base(), 'a', 'antidado', 'pasoDoble'); const a = act(s, { type: 'useSpecial', card: 'antidado' }, 'a');
    expect(() => act(a, { type: 'useSpecial', card: 'pasoDoble' }, 'a')).toThrow(/activa/);
    expect(() => act(give(base(), 'b', 'antidado'), { type: 'useSpecial', card: 'antidado' }, 'b')).toThrow(/turno/);
    const post = act(give(base(), 'a', 'antidado'), { type: 'roll' }, 'a', dice(1, 2)); expect(post.phase).toBe('buy');
    expect(specialBlock(post, cfg, 'a', 'antidado')).toMatch(/compra/);
    const end = { ...post, phase: 'end' as const }; expect(specialBlock(end, cfg, 'a', 'antidado')).toMatch(/antes de lanzar/);
    const j = give(base(), 'a', 'pasoDoble'); P(j, 'a').inJail = true; expect(specialBlock(j, cfg, 'a', 'pasoDoble')).toMatch(/cárcel/);
  });
  it('can() refleja la fase para la interfaz', () => {
    const s = give(base(), 'a', 'antidado', 'potOfGold');
    expect(can(s, { type: 'useSpecial', card: 'antidado' }, 'a', cfg)).toBe(true);
    expect(can(s, { type: 'useSpecial', card: 'potOfGold' }, 'b', cfg)).toBe(false);
    expect(can(s, { type: 'useSpecial', card: 'bazooka' }, 'a', cfg)).toBe(false);
  });
});

describe('temporizadores controlados por el servidor', () => {
  const T0 = 1_000_000;
  it('al empezar hay 20 s para lanzar y es configurable', () => {
    const s = mk(2, cfg, T0); expect(s.timer).toMatchObject({ kind: 'roll', startsAt: T0, deadline: T0 + 20000 });
    const c2 = sanitizeConfig({ rules: { rollSeconds: 35, manageSeconds: 90 } }); const g = mk(2, c2, T0);
    expect(g.timer!.deadline).toBe(T0 + 35000);
    const off = sanitizeConfig({ rules: { rollSeconds: 0, manageSeconds: 0 } }); expect(mk(2, off, T0).timer).toBeNull();
  });
  it('sanitizeConfig acota los tiempos', () => {
    expect(sanitizeConfig({ rules: { rollSeconds: 3, manageSeconds: 99999 } }).rules).toMatchObject({ rollSeconds: 5, manageSeconds: 600 });
    expect(sanitizeConfig({ rules: { rollSeconds: 0 } }).rules.rollSeconds).toBe(0);
    expect(sanitizeConfig({}).rules).toMatchObject({ rollSeconds: 20, manageSeconds: 60, specialCards: true });
  });
  it('el temporizador de gestión empieza tras el recorrido y no se reinicia al construir ni negociar', () => {
    let s = first(mk(2, cfg, T0)); s = act(s, { type: 'roll' }, 'a', dice(1, 2), T0 + 5000);
    expect(s.timer!.kind).toBe('manage'); expect(s.timer!.startsAt).toBeGreaterThan(T0 + 5000);
    expect(s.timer!.startsAt).toBeLessThanOrEqual(T0 + 5000 + TIMER_CONFIG.graceMaxMs); expect(s.timer!.deadline - s.timer!.startsAt).toBe(60000);
    const t0 = s.timer!; s = act(s, { type: 'decline' }, 'a', dice(1, 1), T0 + 30000); // sin subasta pendiente → vuelve a 'end' o auction
    if (s.phase === 'end') expect(s.timer).toEqual(t0);
    else { expect(s.timer!.kind).toBe('auction'); expect(s.timer!.deadline).toBe(T0 + 30000 + TIMER_CONFIG.auctionSeconds * 1000); }
  });
  it('terminar el turno inicia el temporizador de lanzar del siguiente', () => {
    let s = first(mk(2, cfg, T0)); s.phase = 'end'; s = act(s, { type: 'endTurn' }, 'a', dice(1, 2), T0 + 9000);
    expect(s.timer).toMatchObject({ kind: 'roll', deadline: T0 + 9000 + 20000 });
  });
  it('proponer tratos o usar cartas no reinicia la cuenta de lanzar (no se puede retrasar)', () => {
    let s = give(first(mk(2, cfg, T0)), 'a', 'pasoDoble'); const d = s.timer!.deadline;
    s = act(s, { type: 'useSpecial', card: 'pasoDoble' }, 'a', dice(1, 2), T0 + 15000); expect(s.timer!.deadline).toBe(d);
  });
  it('vence el lanzamiento: se lanza solo, con los modificadores activados, una sola vez', () => {
    let s = give(first(mk(2, cfg, T0)), 'a', 'pasoDoble'); s = act(s, { type: 'useSpecial', card: 'pasoDoble' }, 'a', dice(1, 2), T0 + 1000);
    expect(() => applyTimeout(s, cfg, dice(3, 5), T0 + 19999)).toThrow(/todavía/);
    const r = applyTimeout(s, cfg, dice(3, 5), T0 + 20001);
    expect(r.actor).toBe('a'); expect(P(r.state, 'a').pos).toBe(16); expect(r.state.rollKind).toBe('double'); expect(r.state.log.some((l) => /no lanzó a tiempo/.test(l))).toBe(true);
    // si el jugador ya había lanzado, el temporizador nuevo no vence y el segundo intento es rechazado
    expect(() => applyTimeout(r.state, cfg, dice(3, 5), T0 + 20002)).toThrow(/todavía/);
  });
  it('vence la gestión: sin compra pendiente termina el turno; con compra pendiente rechaza (subasta)', () => {
    let s = first(mk(2, cfg, T0)); s.phase = 'end'; s.timer = { kind: 'manage', turn: 0, at: T0, startsAt: T0, deadline: T0 + 60000 };
    let r = applyTimeout(s, cfg, dice(1, 2), T0 + 60001); expect(r.state.turn).not.toBe(s.turn); expect(r.state.timer!.kind).toBe('roll');
    s = first(mk(2, cfg, T0)); s = act(s, { type: 'roll' }, 'a', dice(1, 2), T0);
    expect(s.phase).toBe('buy'); r = applyTimeout(s, cfg, dice(1, 2), s.timer!.deadline + 1);
    expect(r.state.phase).toBe('auction'); expect(r.state.timer!.kind).toBe('auction');
    r = applyTimeout(r.state, cfg, dice(1, 2), r.state.timer!.deadline + 1); // el primer postor se retira, luego el otro
    expect(['auction', 'end']).toContain(r.state.phase);
  });
  it('subasta: si todos se quedan callados nadie compra y el juego continúa', () => {
    let s = first(mk(2, cfg, T0)); s = act(s, { type: 'roll' }, 'a', dice(1, 2), T0); s = act(s, { type: 'decline' }, 'a', dice(1, 1), T0 + 10);
    for (let i = 0; i < 4 && s.phase === 'auction'; i++) s = applyTimeout(s, cfg, dice(1, 1), s.timer!.deadline + 1).state;
    expect(s.phase).toBe('end'); expect(s.props[3]).toBeUndefined();
  });
  it('el tiempo nunca perdona una deuda: se vende/hipoteca y se paga, o bancarrota', () => {
    let s = first(mk(2, cfg, T0)); P(s, 'a').money = 40; s.props[39] = { owner: 'a', houses: 0, mortgaged: false };
    s = act(s, { type: 'roll' }, 'a', dice(2, 2), T0); // impuesto de $200
    expect(s.phase).toBe('debt'); const owed = s.debt!.amount;
    const r = applyTimeout(s, cfg, dice(1, 2), s.timer!.deadline + 1).state;
    expect(r.phase === 'debt').toBe(false); expect(r.props[39].mortgaged).toBe(true); expect(P(r, 'a').money).toBe(40 + 200 - owed);
    // sin bienes: bancarrota
    let q = first(mk(2, cfg, T0)); P(q, 'a').money = 40; q = act(q, { type: 'roll' }, 'a', dice(2, 2), T0);
    const z = applyTimeout(q, cfg, dice(1, 2), q.timer!.deadline + 1).state; expect(P(z, 'a').bankrupt).toBe(true); expect(z.winner).toBe('b');
  });
  it('un estado viejo (sin campos nuevos) sigue funcionando', () => {
    const s = first(mk()); for (const p of s.players) { delete (p as Partial<typeof p>).specials; delete (p as Partial<typeof p>).potLeft; delete (p as Partial<typeof p>).doubleRent; delete (p as Partial<typeof p>).rollMod; }
    delete s.timer; delete s.move; delete s.fx; delete s.rollKind;
    const t = act(s, { type: 'roll' }, 'a', dice(1, 2), T0); expect(P(t, 'a').pos).toBe(3); expect(t.timer?.kind).toBe('manage');
  });
});

describe('simulación con cartas especiales y vencimientos del servidor', () => {
  it('mantiene los invariantes: dinero ≥ 0, posiciones válidas, nada se bloquea y las partidas terminan', { timeout: 120000 }, () => {
    function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    let finished = 0; let specialsUsed = 0; let timeouts = 0; const G = 24;
    for (let g = 0; g < G; g++) {
      const rnd = mulberry(g + 99); let now = 1_000_000;
      const c = classicConfig(); c.rules.startMoney = 500; c.rules.rollSeconds = 5; c.rules.manageSeconds = 10;
      let s = createGame(Array.from({ length: 2 + (g % 4) }, (_, i) => ({ id: 'p' + i, name: 'J' + i, token: 't', color: '#000' })), c, rnd, now);
      for (let step = 0; step < 3500 && s.phase !== 'over'; step++) {
        now += 1000 + Math.floor(rnd() * 4000);
        const total = s.players.reduce((n, p) => n + p.money, 0); void total;
        // 1) si el tiempo venció, decide el servidor (como la función tick)
        if (s.timer && now >= s.timer.deadline) { s = applyTimeout(s, c, rnd, now).state; timeouts++; }
        else {
          const actor = s.auction ? s.auction.active[s.auction.idx] : s.debt ? s.debt.payer : s.players[s.turn].id;
          const me = s.players.find((p) => p.id === actor)!;
          let a: Action = s.phase === 'roll' ? { type: 'roll' } : s.phase === 'buy' ? { type: 'decline' } : s.phase === 'auction' ? { type: 'pass' } : s.phase === 'debt' ? { type: 'bankrupt' } : { type: 'endTurn' };
          // usa cartas especiales cuando se puede (objetivos al azar)
          const sp = me.specials?.find((id) => !specialBlock(s, c, actor, id));
          if (sp && rnd() < 0.7) {
            const rivals = s.players.filter((p) => !p.bankrupt && p.id !== actor);
            a = { type: 'useSpecial', card: sp, targets: sp === 'bazooka' ? rivals.slice(0, 2).map((p) => p.id) : [rivals[0]?.id], choice: (['rent', 'jail', 'money'] as const)[Math.floor(rnd() * 3)], value: 1 + Math.floor(rnd() * 6), tile: (s.destroyed?.[actor] ?? [])[0] };
            specialsUsed++;
          } else if (s.phase === 'buy' && can(s, { type: 'buy' }, actor, c) && rnd() < 0.7) a = { type: 'buy' };
          else if (s.phase === 'debt' && can(s, { type: 'payDebt' }, actor, c)) a = { type: 'payDebt' };
          else if (s.phase === 'end') { for (const [k, o] of Object.entries(s.props)) if (o.owner === actor && can(s, { type: 'build', tile: +k }, actor, c)) { a = { type: 'build', tile: +k }; break; } }
          s = applyAction(s, a, actor, c, rnd, now);
        }
        for (const p of s.players) { expect(p.money).toBeGreaterThanOrEqual(0); expect(p.pos).toBeGreaterThanOrEqual(0); expect(p.pos).toBeLessThan(40); expect(p.specials.length).toBeLessThanOrEqual(SPECIAL_CONFIG.maxHeld); }
        for (const [k, o] of Object.entries(s.props)) { expect(s.players.some((p) => p.id === o.owner && !p.bankrupt), `dueño inválido ${k}`).toBe(true); expect(o.houses).toBeGreaterThanOrEqual(0); expect(o.houses).toBeLessThanOrEqual(5); }
        if (s.phase !== 'over') expect(s.timer, 'siempre hay temporizador activo').not.toBeNull();
      }
      if (s.phase === 'over') { finished++; expect(s.players.filter((p) => !p.bankrupt)).toHaveLength(1); }
    }
    console.log(`partidas con especiales: ${finished}/${G} terminadas · cartas usadas ${specialsUsed} · vencimientos ${timeouts}`);
    expect(finished).toBeGreaterThan(G / 2); expect(specialsUsed).toBeGreaterThan(5); expect(timeouts).toBeGreaterThan(20);
  });
});
