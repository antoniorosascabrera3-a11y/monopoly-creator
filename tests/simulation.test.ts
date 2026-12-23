import { describe, it, expect } from 'vitest';
import { applyAction, can, classicConfig, createGame, themeConfig, THEME_ORDER, type Action, type GameState } from '@engine/index.ts';

function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Bot simple pero agresivo: compra, construye, subasta y, si no puede pagar, hipoteca o quiebra. */
function choose(s: GameState, uid: string, cfg: ReturnType<typeof classicConfig>, rnd: () => number): Action {
  const ok = (a: Action) => can(s, a, uid, cfg);
  if (s.auction) { const bid: Action = { type: 'bid', amount: s.auction.bid + 10 }; return rnd() < 0.5 && ok(bid) ? bid : { type: 'pass' }; }
  if (s.phase === 'debt') {
    if (ok({ type: 'payDebt' })) return { type: 'payDebt' };
    for (const [k, o] of Object.entries(s.props)) if (o.owner === uid) for (const type of ['sell', 'mortgage'] as const) if (ok({ type, tile: +k })) return { type, tile: +k };
    return { type: 'bankrupt' };
  }
  if (s.phase === 'roll') { const p = s.players[s.turn]; if (p.inJail && rnd() < 0.3 && ok({ type: 'payFine' })) return { type: 'payFine' }; return { type: 'roll' }; }
  if (s.phase === 'buy') return ok({ type: 'buy' }) && rnd() < 0.8 ? { type: 'buy' } : { type: 'decline' };
  for (const [k, o] of Object.entries(s.props)) if (o.owner === uid && ok({ type: 'build', tile: +k })) return { type: 'build', tile: +k };
  return { type: 'endTurn' };
}

describe('simulación de partidas completas con bots', () => {
  it('mantiene los invariantes y las partidas terminan con un único ganador', { timeout: 120000 }, () => {
    const cfg = classicConfig(); cfg.rules.startMoney = 500; cfg.rules.specialCards = false; // esta simulación comprueba la economía clásica
    let finished = 0; let bankruptcies = 0; const G = 24;
    for (let g = 0; g < G; g++) {
      const rnd = mulberry(g + 7);
      let s = createGame(Array.from({ length: 2 + (g % 5) }, (_, i) => ({ id: 'p' + i, name: 'J' + i, token: 't', color: '#000' })), cfg, rnd);
      for (let step = 0; step < 3000 && s.phase !== 'over'; step++) {
        const actor = s.auction ? s.auction.active[s.auction.idx] : s.debt ? s.debt.payer : s.players[s.turn].id;
        s = applyAction(s, choose(s, actor, cfg, rnd), actor, cfg, rnd);
        if (step % 5 === 0) {
          for (const p of s.players) { expect(p.money).toBeGreaterThanOrEqual(0); expect(p.pos).toBeLessThan(40); }
          for (const [k, o] of Object.entries(s.props)) { expect(s.players.some((p) => p.id === o.owner && !p.bankrupt), `dueño inválido en ${k}`).toBe(true); expect(o.houses).toBeLessThanOrEqual(5); }
        }
      }
      bankruptcies += s.players.filter((p) => p.bankrupt).length;
      if (s.phase === 'over') { finished++; expect(s.winner).toBeTruthy(); expect(s.players.filter((p) => !p.bankrupt)).toHaveLength(1); }
    }
    console.log(`partidas terminadas: ${finished}/${G}, bancarrotas: ${bankruptcies}`);
    expect(bankruptcies).toBeGreaterThan(10);
    expect(finished).toBeGreaterThan(G / 2);
  });

  it('salas de 7 y 8 jugadores: se mantienen los invariantes y la partida avanza', { timeout: 120000 }, () => {
    const cfg = classicConfig(); cfg.rules.startMoney = 500; cfg.rules.specialCards = false;
    for (const n of [7, 8]) for (let g = 0; g < 3; g++) {
      const rnd = mulberry(100 + g * 7 + n);
      let s = createGame(Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'J' + i, token: 't', color: '#000' })), cfg, rnd);
      expect(s.players).toHaveLength(n);
      for (let step = 0; step < 2500 && s.phase !== 'over'; step++) {
        const actor = s.auction ? s.auction.active[s.auction.idx] : s.debt ? s.debt.payer : s.players[s.turn].id;
        s = applyAction(s, choose(s, actor, cfg, rnd), actor, cfg, rnd);
        if (step % 5 === 0) {
          for (const p of s.players) { expect(p.money).toBeGreaterThanOrEqual(0); expect(p.pos).toBeLessThan(40); }
          for (const [k, o] of Object.entries(s.props)) expect(s.players.some((p) => p.id === o.owner && !p.bankrupt), `dueño inválido en ${k}`).toBe(true);
        }
      }
      expect(s.round ?? 1).toBeGreaterThan(5);
    }
  });

  it('mapas de 48 casillas (los 14): posiciones, cárcel y propiedades se mantienen válidas', { timeout: 240000 }, () => {
    for (const id of THEME_ORDER) for (let g = 0; g < (id === 'metro' || id === 'mexico' ? 3 : 1); g++) {
      const cfg = themeConfig(id); cfg.rules.startMoney = 500; cfg.rules.specialCards = false;
      const rnd = mulberry(500 + g * 11 + [...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
      let s = createGame(Array.from({ length: 3 + g * 2 }, (_, i) => ({ id: 'p' + i, name: 'J' + i, token: 't', color: '#000' })), cfg, rnd);
      expect(s.size).toBe(48);
      let jailed = 0; let wins = 0;
      for (let step = 0; step < 3000 && s.phase !== 'over'; step++) {
        const actor = s.auction ? s.auction.active[s.auction.idx] : s.debt ? s.debt.payer : s.players[s.turn].id;
        s = applyAction(s, choose(s, actor, cfg, rnd), actor, cfg, rnd);
        for (const p of s.players) { expect(p.pos).toBeGreaterThanOrEqual(0); expect(p.pos).toBeLessThan(48); expect(p.money).toBeGreaterThanOrEqual(0); if (p.inJail) { jailed++; expect(p.pos).toBe(12); } }
        for (const k of Object.keys(s.props)) { expect(+k).toBeLessThan(48); expect(['property', 'station', 'utility']).toContain(cfg.board[+k].type); }
      }
      wins += s.phase === 'over' ? 1 : 0;
      expect(s.players.some((p) => p.pos > 40) || (s.round ?? 0) > 3).toBe(true);
    }
  });
});
