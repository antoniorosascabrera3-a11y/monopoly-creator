import { describe, it, expect } from 'vitest';
import { applyAction, applyTimeout, botStep, can, classicConfig, createGame, modeConfig, specialBlock, SPECIAL_CONFIG, SPECIAL_IDS, OFFENSIVE, EVENT_PARAMS, rentFor, type Action, type GameState, type SpecialId } from '@engine/index.ts';

const face = (n: number) => (n - 0.5) / 6;
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const dice = (...d: number[]) => seq(...d.map(face));
const noSp = { ...classicConfig(), rules: { ...classicConfig().rules, specialCards: false } };
const mk = (n = 3, c = noSp): GameState => {
  const s = createGame(Array.from({ length: n }, (_, i) => ({ id: 'abcd'[i], name: 'JUG' + i, token: 't', color: '#000' })), c, () => 0.99, 0);
  s.turn = s.players.findIndex((p) => p.id === 'a'); return s;
};
const P = (s: GameState, id: string) => s.players.find((p) => p.id === id)!;
const give = (s: GameState, id: string, ...c: SpecialId[]) => { P(s, id).specials.push(...c); return s; };
const run = (s: GameState, a: Action, who: string, c = noSp, r = dice(1, 2)) => applyAction(s, a, who, c, r, 0);
const own = (s: GameState, id: string, ...tiles: number[]) => { for (const t of tiles) s.props[t] = { owner: id, houses: 0, mortgaged: false }; };

describe('10 cartas nuevas', () => {
  it('hay 15 cartas, las ofensivas están identificadas y el nivel seguro las excluye', () => {
    expect(SPECIAL_IDS).toHaveLength(15);
    for (const o of OFFENSIVE) expect(SPECIAL_IDS).toContain(o);
    const safe = modeConfig('competitive'); expect(safe.rules.specialLevel).toBe('safe');
    // sacar muchas cartas del cofre en nivel seguro nunca da ofensivas
    for (let k = 0; k < 60; k++) {
      const s = mk(2, safe); const r = seq(0.05, (k % 15) / 15 + 0.01);
      const t = applyAction(s, { type: 'roll' }, 'a', safe, seq(face(1), face(1), 0.05, (k + 0.5) / 60), 0);
      for (const c of P(t, 'a').specials) expect(OFFENSIVE).not.toContain(c);
      void r;
    }
  });
  it('Intercambio: solo tras lanzar, cambia posiciones y no en cárcel', () => {
    const s = give(mk(), 'a', 'swap'); P(s, 'b').pos = 20;
    expect(specialBlock(s, noSp, 'a', 'swap')).toMatch(/después de lanzar/);
    s.phase = 'end'; P(s, 'a').pos = 7;
    const t = run(s, { type: 'useSpecial', card: 'swap', targets: ['b'] }, 'a');
    expect(P(t, 'a').pos).toBe(20); expect(P(t, 'b').pos).toBe(7); expect(P(t, 'a').specials).toHaveLength(0);
    P(s, 'b').inJail = true; P(s, 'c').inJail = true; expect(specialBlock(s, noSp, 'a', 'swap')).toBeTruthy();
  });
  it('Congelación: el rival pierde el uso de cartas solo en su siguiente turno', () => {
    const s = give(give(mk(2), 'a', 'freeze'), 'b', 'mirror');
    const t = run(s, { type: 'useSpecial', card: 'freeze', targets: ['b'] }, 'a');
    expect(P(t, 'b').frozen).toBe('pending');
    let u = run(t, { type: 'roll' }, 'a'); if (u.phase === 'buy') u = run(u, { type: 'decline' }, 'a'); while (u.phase === 'auction') u = run(u, { type: 'pass' }, u.auction!.active[u.auction!.idx]);
    if (u.phase !== 'end') u.phase = 'end';
    u = run(u, { type: 'endTurn' }, 'a');
    expect(u.players[u.turn].id).toBe('b'); expect(P(u, 'b').frozen).toBe('active');
    expect(specialBlock(u, noSp, 'b', 'mirror')).toMatch(/congelado/);
  });
  it('Auditoría, Inversión inteligente (15 %), Espejo y Dado de precisión se activan', () => {
    let s = give(mk(), 'a', 'audit', 'smartInvest', 'mirror', 'precisionDie');
    s = run(s, { type: 'useSpecial', card: 'audit', targets: ['b'] }, 'a'); expect(P(s, 'a').audit).toBe('b');
    s = run(s, { type: 'useSpecial', card: 'smartInvest' }, 'a'); expect(P(s, 'a').investLeft).toBeGreaterThan(0);
    s = run(s, { type: 'useSpecial', card: 'mirror' }, 'a'); expect(P(s, 'a').mirror).toBe(true);
    expect(() => run(s, { type: 'useSpecial', card: 'precisionDie', value: 9 }, 'a')).toThrow();
    s = run(s, { type: 'useSpecial', card: 'precisionDie', value: 6 }, 'a'); expect(P(s, 'a').rollMod).toBe('precise');
    const money0 = P(s, 'a').money;
    s = run(s, { type: 'roll' }, 'a'); // 6 casillas → Ferrocarril (casilla 6 en este tablero?) o similar
    expect(s.dice).toEqual([6, 0]); expect(P(s, 'a').pos).toBe(6);
    if (s.phase === 'buy') { const price = noSp.board[6].price!; s = run(s, { type: 'buy' }, 'a'); expect(P(s, 'a').money).toBe(money0 - price + Math.floor(price * 0.15)); }
  });
  it('Espejo devuelve el Bazooka al atacante una sola vez', () => {
    let s = give(mk(), 'a', 'bazooka'); P(s, 'b').mirror = true; const m = P(s, 'a').money;
    s = run(s, { type: 'useSpecial', card: 'bazooka', targets: ['b'] }, 'a');
    expect(P(s, 'a').money).toBe(m - SPECIAL_CONFIG.bazooka.moneyLoss); expect(P(s, 'b').mirror).toBe(false); expect(P(s, 'b').money).toBe(1500);
  });
  it('Reparación reconstruye una casa destruida respetando grupo completo', () => {
    let s = give(give(mk(), 'b', 'bazooka'), 'a', 'repair'); own(s, 'a', 1, 3); s.props[1].houses = 1; s.props[3].houses = 1;
    s.turn = s.players.findIndex((p) => p.id === 'b'); s.phase = 'roll'; P(s, 'b').pos = 2;
    s = run(s, { type: 'useSpecial', card: 'bazooka', targets: ['a'] }, 'b');
    expect(s.destroyed!['a']).toHaveLength(2);
    const lost = s.destroyed!['a'][0]; s.turn = s.players.findIndex((p) => p.id === 'a'); s.phase = 'roll';
    expect(specialBlock(s, noSp, 'a', 'repair')).toBeNull();
    s = run(s, { type: 'useSpecial', card: 'repair', tile: lost }, 'a'); expect(s.props[lost].houses).toBe(1); expect(s.destroyed!['a']).toHaveLength(1);
  });
  it('Banco de emergencia: +$500 ahora y se devuelve $600 al 5.º turno propio', () => {
    let s = give(mk(2), 'a', 'emergencyBank'); s = run(s, { type: 'useSpecial', card: 'emergencyBank' }, 'a');
    expect(P(s, 'a').money).toBe(2000); expect(P(s, 'a').loan).toEqual({ amount: 600, left: 5 });
    expect(specialBlock(give(s, 'a', 'emergencyBank'), noSp, 'a', 'emergencyBank')).toMatch(/préstamo/);
    for (let k = 0; k < 5; k++) { s.phase = 'end'; s.turn = s.players.findIndex((p) => p.id === 'a'); s = run(s, { type: 'endTurn' }, 'a'); s.phase = 'end'; s = run(s, { type: 'endTurn' }, s.players[s.turn].id); }
    expect(P(s, 'a').loan).toBeNull(); expect(P(s, 'a').money).toBe(1400);
  });
  it('Robo de suerte pasa una carta; Última oportunidad evita una bancarrota cubrible y se gasta', () => {
    let s = give(give(mk(2), 'a', 'luckSteal'), 'b', 'repair');
    s = run(s, { type: 'useSpecial', card: 'luckSteal', targets: ['b'] }, 'a'); expect(P(s, 'a').specials).toEqual(['repair']); expect(P(s, 'b').specials).toHaveLength(0);
    s = give(mk(2), 'a', 'lastChance'); P(s, 'a').money = 100; s.phase = 'debt'; s.debt = { payer: 'a', amount: 350, creditor: 'b' };
    s = run(s, { type: 'bankrupt' }, 'a'); expect(P(s, 'a').bankrupt).toBe(false); expect(P(s, 'a').specials).toHaveLength(0); expect(P(s, 'b').money).toBe(1850);
    s = mk(2); give(s, 'a', 'lastChance'); P(s, 'a').money = 100; s.phase = 'debt'; s.debt = { payer: 'a', amount: 900, creditor: 'b' };
    s = run(s, { type: 'bankrupt' }, 'a'); expect(P(s, 'a').bankrupt).toBe(true);
  });
});

describe('eventos, modos, bots e inactividad', () => {
  it('los eventos modifican alquiler, precio y construcción', () => {
    const s = mk(2); own(s, 'b', 1);
    const base = rentFor(s, noSp, 1, 7);
    s.event = { kind: 'crisis', until: 9 }; expect(rentFor(s, noSp, 1, 7)).toBe(Math.floor(base * EVENT_PARAMS.rentCrisis));
    s.event = { kind: 'boom', until: 9 }; expect(rentFor(s, noSp, 1, 7)).toBe(Math.floor(base * EVENT_PARAMS.rentBoom));
    s.event = { kind: 'freeze', until: 9 }; own(s, 'a', 1, 3); s.phase = 'roll';
    expect(can(s, { type: 'build', tile: 1 }, 'a', noSp)).toBe(false);
  });
  it('se dispara un evento al terminar la ronda cuando están activados', () => {
    const c = modeConfig('chaos'); c.rules.eventEvery = 2; let s = mk(2, c); let seen = false;
    for (let k = 0; k < 12 && !seen; k++) { s.phase = 'end'; s = applyAction(s, { type: 'endTurn' }, s.players[s.turn].id, c, seq(0.3, 0.5), 0); seen = s.log.some((l) => l.startsWith('Evento:')); }
    expect(seen).toBe(true); expect(s.hist!.length).toBeGreaterThan(1);
  });
  it('el modo competitivo fija reglas y no tiene eventos ni bots de reemplazo', () => {
    const c = modeConfig('competitive'); expect(c.rules).toMatchObject({ startMoney: 1500, events: false, botReplace: false, rollSeconds: 20, manageSeconds: 60, specialLevel: 'safe', mode: 'competitive' });
  });
  it('Millonario termina al alcanzar el patrimonio objetivo', () => {
    const c = modeConfig('millionaire'); let s = mk(2, c); P(s, 'a').money = 4100;
    s = applyAction(s, { type: 'roll' }, 'a', c, dice(1, 2), 0); expect(s.phase).toBe('over'); expect(s.winner).toBe('a');
  });
  it('un bot completa partidas enteras con acciones legales (sin trampas)', () => {
    for (const lvl of ['easy', 'normal', 'hard'] as const) {
      const c = { ...noSp }; let s = createGame([{ id: 'a', name: 'A', token: 't', color: '#000', bot: lvl }, { id: 'b', name: 'B', token: 't', color: '#000', bot: lvl }, { id: 'c', name: 'C', token: 't', color: '#000', bot: lvl }], c, seq(0.1, 0.9, 0.4, 0.7, 0.2), 0);
      let now = 0, n = 0; const r = seq(0.13, 0.57, 0.31, 0.88, 0.42, 0.66);
      while (s.phase !== 'over' && n++ < 6000) {
        const who = s.auction ? s.auction.active[s.auction.idx] : s.debt ? s.debt.payer : s.players[s.turn].id;
        const a = botStep(s, c, lvl, who); expect(a, `bot sin jugada en fase ${s.phase}`).not.toBeNull();
        expect(can(s, a!, who, c)).toBe(true); now += 1000; s = applyAction(s, a!, who, c, r, now);
      }
      expect(s.phase).toBe('over');
    }
  });
  it('inactividad: 3 vencimientos seguidos = abandono; casual con botReplace pone un bot', () => {
    const run3 = (c: ReturnType<typeof classicConfig>) => {
      let s = mk(3, c); let now = 0;
      for (let k = 0; k < 12 && !P(s, 'a').bankrupt && !P(s, 'a').bot; k++) {
        while (s.players[s.turn].id !== 'a') { s.phase = 'end'; s = applyAction(s, { type: 'endTurn' }, s.players[s.turn].id, c, seq(0.3), now); }
        now = s.timer!.deadline + 1; s = applyTimeout(s, c, seq(0.3, 0.5), now).state;
        if (s.phase === 'buy') { s = applyTimeout(s, c, seq(0.3), (now = s.timer!.deadline + 1)).state; }
      }
      return P(s, 'a');
    };
    expect(run3(noSp).bankrupt).toBe(true);
    const bc = { ...noSp, rules: { ...noSp.rules, botReplace: true } }; const pa = run3(bc); expect(pa.bot).toBe('normal'); expect(pa.bankrupt).toBe(false);
  });
  it('contraoferta invierte los papeles del trato', () => {
    let s = mk(2); own(s, 'a', 1); own(s, 'b', 3);
    s = run(s, { type: 'propose', to: 'b', giveMoney: 0, getMoney: 0, give: [1], get: [] } as Action, 'a');
    s = run(s, { type: 'counterTrade', giveMoney: 0, getMoney: 0, give: [3], get: [1] }, 'b');
    expect(s.trade).toMatchObject({ from: 'b', to: 'a', give: [3], get: [1] });
  });
  it('estadísticas: alquiler cobrado y pagado, compras y casillas quedan registrados', () => {
    let s = mk(2); own(s, 'b', 3); P(s, 'a').pos = 0;
    s = run(s, { type: 'roll' }, 'a', noSp, dice(1, 2));
    const rent = noSp.board[3].rent![0];
    expect(P(s, 'a').st!.paid).toBe(rent); expect(P(s, 'b').st!.rent).toBe(rent); expect(s.income![3]).toBe(rent);
    let t = mk(2); t = run(t, { type: 'roll' }, 'a', noSp, dice(1, 2)); t = run(t, { type: 'buy' }, 'a');
    expect(P(t, 'a').st!.bought).toBe(1); expect(P(t, 'a').st!.spent).toBe(noSp.board[3].price);
  });
  it('los bots juegan solos mediante el temporizador del servidor y la partida termina sin humanos vivos', () => {
    const c = { ...noSp }; let s = createGame([{ id: 'h', name: 'H', token: 't', color: '#000' }, { id: 'b1', name: 'B1', token: 't', color: '#000', bot: 'hard' }, { id: 'b2', name: 'B2', token: 't', color: '#000', bot: 'easy' }], c, seq(0.2, 0.8, 0.5), 0);
    const r = seq(0.11, 0.62, 0.35, 0.93, 0.48); let now = 0, botMoves = 0;
    for (let n = 0; n < 8000 && s.phase !== 'over'; n++) {
      const who = s.auction ? s.auction.active[s.auction.idx] : s.debt ? s.debt.payer : s.players[s.turn].id;
      const isBot = !!s.players.find((p) => p.id === who)?.bot;
      if (isBot) { expect(s.timer!.deadline - s.timer!.startsAt).toBeLessThan(3000); now = s.timer!.deadline; s = applyTimeout(s, c, r, now).state; botMoves++; }
      else { now = s.timer!.deadline; s = applyTimeout(s, c, r, now).state; } // el humano nunca responde → ausencias → abandona
    }
    expect(botMoves).toBeGreaterThan(5); expect(s.phase).toBe('over'); expect(s.left).toContain('h');
  });
});
