import { describe, it, expect } from 'vitest';
import { applyAction, can, classicConfig, createGame, netWorth, rentFor, sanitizeConfig, type Action, type GameState } from '@engine/index.ts';

const face = (n: number) => (n - 0.5) / 6;
const seq = (...v: number[]) => { let i = 0; return () => v[i++ % v.length]; };
const dice = (...d: number[]) => seq(...d.map(face));
const cfg = classicConfig();
const mk = (n = 2): GameState =>
  createGame(Array.from({ length: n }, (_, i) => ({ id: 'abcdef'[i], name: ['Ana', 'Beto', 'Caro', 'Dan', 'Eli', 'Flor'][i], token: 't', color: '#000' })), cfg, () => 0.99);
// Las pruebas de cartas tradicionales desactivan las especiales para que el mazo sea el único que decide.
const noSp = { ...cfg, rules: { ...cfg.rules, specialCards: false } };
const actC = (s: GameState, a: Action, who: string, r = dice(1, 2)) => applyAction(s, a, who, noSp, r);
const act = (s: GameState, a: Action, who: string, r = dice(1, 2)) => applyAction(s, a, who, cfg, r);

describe('tablero y configuración', () => {
  it('tiene 40 casillas y reglas clásicas', () => {
    expect(cfg.board).toHaveLength(40);
    expect(cfg.rules.startMoney).toBe(1500);
    expect(cfg.board[0].type).toBe('go'); expect(cfg.board[10].type).toBe('jail'); expect(cfg.board[30].type).toBe('gotojail');
  });
  it('sanitizeConfig recorta valores absurdos y rechaza basura', () => {
    const c = sanitizeConfig({ rules: { startMoney: 9e12, maxDoubles: -4, auctions: 'x' }, board: [{ name: 'x'.repeat(99) }], cards: 'no' });
    expect(c.rules.startMoney).toBe(1_000_000); expect(c.rules.maxDoubles).toBe(2); expect(c.rules.auctions).toBe(true);
    expect(c.board[0].name).toHaveLength(30); expect(c.board).toHaveLength(40);
    expect(c.cards.some((k) => k.deck === 'chance')).toBe(true);
    expect(sanitizeConfig(null).board).toHaveLength(40);
  });
});

describe('turnos', () => {
  it('solo juega quien tiene el turno y no se lanza dos veces', () => {
    const s = mk();
    expect(() => act(s, { type: 'roll' }, 'b')).toThrow(/turno/i);
    const s2 = act(s, { type: 'roll' }, 'a');
    expect(s2.players[0].pos).toBe(3);
    expect(() => act(s2, { type: 'roll' }, 'a')).toThrow();
    expect(() => act(s2, { type: 'endTurn' }, 'a')).toThrow(); // aún debe decidir sobre la compra
  });
  it('el estado original no se modifica (sin mutaciones ocultas)', () => {
    const s = mk(); const copy = JSON.stringify(s); act(s, { type: 'roll' }, 'a'); expect(JSON.stringify(s)).toBe(copy);
  });
  it('dobles dan otro lanzamiento y tres seguidos mandan a la cárcel', () => {
    let s = mk();
    const r = dice(2, 2, 3, 3, 1, 1);
    s = act(s, { type: 'roll' }, 'a', r); // pos 4: impuesto de $200
    expect(s.players[0].money).toBe(1300); expect(s.phase).toBe('roll');
    s = act(s, { type: 'roll' }, 'a', r); expect(s.players[0].pos).toBe(10); expect(s.phase).toBe('roll');
    s = act(s, { type: 'roll' }, 'a', r);
    expect(s.players[0].inJail).toBe(true); expect(s.phase).toBe('end');
  });
  it('endTurn pasa al siguiente jugador', () => {
    let s = mk(); s.phase = 'end'; s = act(s, { type: 'endTurn' }, 'a');
    expect(cur(s)).toBe('b'); expect(s.phase).toBe('roll');
  });
});
const cur = (s: GameState) => s.players[s.turn].id;

describe('economía', () => {
  it('comprar descuenta el precio y asigna dueño', () => {
    let s = act(mk(), { type: 'roll' }, 'a');
    expect(s.phase).toBe('buy');
    s = act(s, { type: 'buy' }, 'a');
    expect(s.players[0].money).toBe(1440); expect(s.props[3].owner).toBe('a'); expect(s.phase).toBe('end');
  });
  it('no se puede comprar sin dinero', () => {
    let s = act(mk(), { type: 'roll' }, 'a'); s.players[0].money = 10;
    expect(() => act(s, { type: 'buy' }, 'a')).toThrow(/dinero/);
  });
  it('la carta "avanza hasta la Salida" cobra el sueldo de salida', () => {
    const s = act(mk(), { type: 'roll' }, 'a', dice(3, 4)); // pos 7 = Suerte, primera carta: ir a Salida
    expect(s.players[0].pos).toBe(0);
    expect(s.players[0].money).toBe(1700);
  });
  it('pasar por la Salida con los dados cobra el sueldo', () => {
    const s = mk(); s.players[0].pos = 38;
    const t = act(s, { type: 'roll' }, 'a', dice(1, 2)); // 38 + 3 = 1 (Mediterráneo)
    expect(t.players[0].pos).toBe(1); expect(t.players[0].money).toBe(1700);
  });
  it('el alquiler se paga al dueño y se duplica con el grupo completo', () => {
    let s = act(mk(), { type: 'roll' }, 'a'); s = act(s, { type: 'buy' }, 'a'); s = act(s, { type: 'endTurn' }, 'a');
    s = act(s, { type: 'roll' }, 'b');
    expect(s.players[1].money).toBe(1496); expect(s.players[0].money).toBe(1444);
    const t = structuredClone(s); t.props[1] = { owner: 'a', houses: 0, mortgaged: false };
    expect(rentFor(t, cfg, 3, 7)).toBe(8);
    t.props[3].houses = 2; expect(rentFor(t, cfg, 3, 7)).toBe(60);
  });
  it('estaciones y servicios', () => {
    const s = mk(); s.props[5] = { owner: 'a', houses: 0, mortgaged: false }; s.props[15] = { owner: 'a', houses: 0, mortgaged: false };
    expect(rentFor(s, cfg, 5, 7)).toBe(50);
    s.props[12] = { owner: 'a', houses: 0, mortgaged: false }; expect(rentFor(s, cfg, 12, 7)).toBe(28);
  });
});

describe('construcción e hipotecas', () => {
  const owned = () => { const s = mk(); s.phase = 'end'; s.props[1] = { owner: 'a', houses: 0, mortgaged: false }; s.props[3] = { owner: 'a', houses: 0, mortgaged: false }; return s; };
  it('requiere el grupo completo y construye de forma pareja', () => {
    let s = owned();
    s = act(s, { type: 'build', tile: 1 }, 'a'); expect(s.props[1].houses).toBe(1); expect(s.players[0].money).toBe(1450);
    expect(() => act(s, { type: 'build', tile: 1 }, 'a')).toThrow(/pareja/);
    s = act(s, { type: 'build', tile: 3 }, 'a'); expect(s.props[3].houses).toBe(1);
    delete (s.props as Record<number, unknown>)[3];
    expect(() => act(s, { type: 'build', tile: 1 }, 'a')).toThrow(/grupo/);
  });
  it('hipotecar da la mitad y deshipotecar cuesta +10%', () => {
    const s = mk(); s.phase = 'end'; s.props[5] = { owner: 'a', houses: 0, mortgaged: false };
    let t = act(s, { type: 'mortgage', tile: 5 }, 'a'); expect(t.players[0].money).toBe(1600);
    expect(rentFor(t, cfg, 5, 7)).toBe(0);
    t = act(t, { type: 'unmortgage', tile: 5 }, 'a'); expect(t.players[0].money).toBe(1490);
  });
  it('no hipoteca con casas en el grupo y respeta la regla desactivada', () => {
    const s = owned(); s.props[1].houses = 1;
    expect(() => act(s, { type: 'mortgage', tile: 3 }, 'a')).toThrow(/construcciones/);
    const c2 = { ...cfg, rules: { ...cfg.rules, mortgages: false } };
    expect(() => applyAction(owned(), { type: 'mortgage', tile: 1 }, 'a', c2, dice(1, 2))).toThrow(/desactivadas/);
  });
  it('no se puede tocar propiedades ajenas', () => {
    const s = owned(); expect(() => act(s, { type: 'mortgage', tile: 1 }, 'b')).toThrow();
    expect(can(s, { type: 'build', tile: 99 }, 'a', cfg)).toBe(false);
  });
});

describe('cárcel y cartas', () => {
  it('fianza obligatoria al tercer intento', () => {
    const s = mk(); s.players[0].inJail = true; s.players[0].pos = 10; s.players[0].jailTurns = 2;
    const t = act(s, { type: 'roll' }, 'a', dice(1, 2));
    expect(t.players[0].inJail).toBe(false); expect(t.players[0].money).toBe(1450); expect(t.players[0].pos).toBe(13);
  });
  it('dobles sacan de la cárcel sin dar otro turno', () => {
    const s = mk(); s.players[0].inJail = true; s.players[0].pos = 10;
    const t = act(s, { type: 'roll' }, 'a', dice(2, 2));
    expect(t.players[0].inJail).toBe(false); expect(t.players[0].pos).toBe(14); expect(t.phase).toBe('buy');
  });
  it('sin dobles sigue preso; se puede pagar la fianza antes de tirar', () => {
    const s = mk(); s.players[0].inJail = true; s.players[0].pos = 10;
    const t = act(s, { type: 'roll' }, 'a', dice(1, 2)); expect(t.players[0].inJail).toBe(true); expect(t.phase).toBe('end');
    const u = act(s, { type: 'payFine' }, 'a'); expect(u.players[0].inJail).toBe(false); expect(u.players[0].money).toBe(1450);
  });
  it('carta de cumpleaños cobra a los demás', () => {
    const s = mk(); s.decks.chest = ['chest-3'];
    const t = actC(s, { type: 'roll' }, 'a', dice(1, 1));
    expect(t.players[0].money).toBe(1510); expect(t.players[1].money).toBe(1490);
  });
  it('carta de ir a la cárcel y carta de salir gratis', () => {
    const s = mk(); s.decks.chest = ['chest-5'];
    expect(actC(s, { type: 'roll' }, 'a', dice(1, 1)).players[0].inJail).toBe(true);
    const u = mk(); u.decks.chest = ['chest-2'];
    const v = actC(u, { type: 'roll' }, 'a', dice(1, 1)); expect(v.players[0].jailCards).toBe(1);
    v.players[0].inJail = true; v.phase = 'roll'; v.extra = false;
    const w = actC(v, { type: 'useCard' }, 'a'); expect(w.players[0].inJail).toBe(false); expect(w.decks.chest).toContain('chest-2');
  });
  it('carta de pagar impuestos genera deuda si no hay fondos', () => {
    const s = mk(); s.decks.chest = ['chest-7']; s.players[0].money = 40;
    const t = actC(s, { type: 'roll' }, 'a', dice(1, 1)); expect(t.phase).toBe('debt'); expect(t.debt?.amount).toBe(100);
  });
});

describe('subastas', () => {
  it('rechazar la compra abre subasta y gana la última puja', () => {
    let s = act(mk(), { type: 'roll' }, 'a'); s = act(s, { type: 'decline' }, 'a');
    expect(s.phase).toBe('auction');
    expect(() => act(s, { type: 'bid', amount: 50 }, 'b')).toThrow(/turno/);
    s = act(s, { type: 'bid', amount: 100 }, 'a');
    expect(() => act(s, { type: 'bid', amount: 90 }, 'b')).toThrow(/más/);
    s = act(s, { type: 'pass' }, 'b');
    expect(s.props[3].owner).toBe('a'); expect(s.players[0].money).toBe(1400); expect(s.phase).toBe('end');
  });
  it('sin subastas, rechazar simplemente continúa', () => {
    const c2 = { ...cfg, rules: { ...cfg.rules, auctions: false } };
    let s = applyAction(mk(), { type: 'roll' }, 'a', c2, dice(1, 2));
    s = applyAction(s, { type: 'decline' }, 'a', c2, dice(1, 2)); expect(s.phase).toBe('end'); expect(s.props[3]).toBeUndefined();
  });
  it('nadie puja: la propiedad queda libre', () => {
    let s = act(mk(), { type: 'roll' }, 'a'); s = act(s, { type: 'decline' }, 'a');
    s = act(s, { type: 'pass' }, 'a'); s = act(s, { type: 'pass' }, 'b');
    expect(s.props[3]).toBeUndefined(); expect(s.phase).toBe('end');
  });
});

describe('bancarrota y victoria', () => {
  it('deuda → bancarrota entrega todo al acreedor y declara ganador', () => {
    const s = mk(); s.props[3] = { owner: 'b', houses: 0, mortgaged: false }; s.players[0].money = 2;
    s.props[1] = { owner: 'a', houses: 0, mortgaged: false };
    let t = act(s, { type: 'roll' }, 'a'); expect(t.phase).toBe('debt');
    expect(() => act(t, { type: 'payDebt' }, 'a')).toThrow(/suficiente/);
    t = act(t, { type: 'bankrupt' }, 'a');
    expect(t.players[0].bankrupt).toBe(true); expect(t.props[1].owner).toBe('b'); expect(t.players[1].money).toBe(1502);
    expect(t.winner).toBe('b'); expect(t.phase).toBe('over');
    expect(() => act(t, { type: 'roll' }, 'b')).toThrow();
  });
  it('vender o hipotecar permite pagar la deuda', () => {
    const s = mk(); s.props[3] = { owner: 'b', houses: 0, mortgaged: false }; s.players[0].money = 2;
    s.props[5] = { owner: 'a', houses: 0, mortgaged: false };
    let t = act(s, { type: 'roll' }, 'a'); t = act(t, { type: 'mortgage', tile: 5 }, 'a'); t = act(t, { type: 'payDebt' }, 'a');
    expect(t.phase).toBe('end'); expect(t.players[0].money).toBe(98); expect(t.debt).toBeNull();
  });
  it('con 3 jugadores el juego sigue tras una bancarrota', () => {
    const s = mk(3); s.props[3] = { owner: 'b', houses: 0, mortgaged: false }; s.players[0].money = 1;
    let t = act(s, { type: 'roll' }, 'a'); t = act(t, { type: 'bankrupt' }, 'a');
    expect(t.phase).toBe('roll'); expect(t.players[t.turn].id).toBe('b'); expect(t.winner).toBeNull();
  });
  it('abandonar equivale a quedar eliminado', () => {
    let s = mk(3); s = act(s, { type: 'resign' }, 'c'); expect(s.players[2].bankrupt).toBe(true); expect(s.phase).toBe('roll');
    s = act(s, { type: 'resign' }, 'b'); expect(s.winner).toBe('a');
  });
  it('límite de turnos: gana quien tiene más patrimonio', () => {
    const c2 = { ...cfg, rules: { ...cfg.rules, maxTurns: 1 } };
    const s = mk(); s.phase = 'end'; s.props[39] = { owner: 'b', houses: 0, mortgaged: false };
    let t = applyAction(s, { type: 'endTurn' }, 'a', c2, dice(1, 2)); t.phase = 'end';
    t = applyAction(t, { type: 'endTurn' }, 'b', c2, dice(1, 2));
    expect(t.phase).toBe('over'); expect(t.winner).toBe('b'); expect(netWorth(t, c2, t.players[1])).toBe(1900);
  });
});

describe('negociación', () => {
  const base = () => { const s = mk(); s.phase = 'end'; s.props[3] = { owner: 'a', houses: 0, mortgaged: false }; s.props[5] = { owner: 'b', houses: 0, mortgaged: false }; return s; };
  const offer = { type: 'propose', to: 'b', giveMoney: 100, getMoney: 0, give: [3], get: [5] } as { type: 'propose'; to: string; giveMoney: number; getMoney: number; give: number[]; get: number[] };
  it('intercambio combinado: propiedades y dinero cambian de manos al aceptar', () => {
    let s = act(base(), offer, 'a');
    expect(s.trade?.to).toBe('b');
    s = act(s, { type: 'acceptTrade' }, 'b');
    expect(s.props[3].owner).toBe('b'); expect(s.props[5].owner).toBe('a');
    expect(s.players[0].money).toBe(1400); expect(s.players[1].money).toBe(1600); expect(s.trade).toBeNull();
  });
  it('solo el destinatario acepta; el que propone puede cancelar; rechazar limpia la oferta', () => {
    const s = act(base(), offer, 'a');
    expect(() => act(s, { type: 'acceptTrade' }, 'a')).toThrow(); expect(() => act(s, { type: 'acceptTrade' }, 'c')).toThrow();
    expect(act(s, { type: 'cancelTrade' }, 'a').trade).toBeNull();
    expect(act(s, { type: 'rejectTrade' }, 'b').trade).toBeNull();
    expect(() => act(s, { type: 'propose', to: 'b', giveMoney: 1, getMoney: 0, give: [], get: [] }, 'a')).toThrow(/pendiente/);
  });
  it('rechaza ofertas ilegales: propiedad ajena, dinero que no se tiene, vacía, con casas, no es tu turno', () => {
    const s = base();
    expect(() => act(s, { ...offer, give: [5] }, 'a')).toThrow(/pertenece/);
    expect(() => act(s, { ...offer, giveMoney: 99999 }, 'a')).toThrow(/dinero/);
    expect(() => act(s, { type: 'propose', to: 'b', giveMoney: 0, getMoney: 0, give: [], get: [] }, 'a')).toThrow(/vacía/);
    expect(() => act(s, { ...offer, to: 'a' }, 'a')).toThrow();
    expect(() => act(s, { ...offer }, 'b')).toThrow(/turno/);
    s.props[1] = { owner: 'a', houses: 1, mortgaged: false }; s.props[3].houses = 1;
    expect(() => act(s, { ...offer, give: [3] }, 'a')).toThrow(/construcciones/);
  });
  it('se vuelve a validar al aceptar (si el dinero ya no está, falla) y se limpia al cambiar de turno', () => {
    let s = act(base(), offer, 'a'); s.players[0].money = 10;
    expect(() => act(s, { type: 'acceptTrade' }, 'b')).toThrow(/dinero/);
    s = act(base(), offer, 'a'); s = act(s, { type: 'endTurn' }, 'a'); expect(s.trade).toBeNull();
  });
});

describe('acreedor, abandono y cárcel', () => {
  it('bancarrota: el acreedor recibe propiedades, casas y dinero', () => {
    const s = mk(3); s.props[3] = { owner: 'b', houses: 0, mortgaged: false }; s.players[0].money = 1;
    s.props[1] = { owner: 'a', houses: 3, mortgaged: false }; s.props[5] = { owner: 'a', houses: 0, mortgaged: true };
    let t = act(s, { type: 'roll' }, 'a'); t = act(t, { type: 'bankrupt' }, 'a');
    expect(t.props[1]).toEqual({ owner: 'b', houses: 3, mortgaged: false }); expect(t.props[5]).toEqual({ owner: 'b', houses: 0, mortgaged: true });
  });
  it('abandonar con una deuda pendiente: todo pasa al rival al que le debes', () => {
    const s = mk(3); s.props[3] = { owner: 'b', houses: 0, mortgaged: false }; s.players[0].money = 1;
    s.props[1] = { owner: 'a', houses: 2, mortgaged: false };
    let t = act(s, { type: 'roll' }, 'a'); expect(t.phase).toBe('debt');
    t = act(t, { type: 'resign' }, 'a');
    expect(t.players.find((p) => p.id === 'a')!.bankrupt).toBe(true); expect(t.props[1]).toEqual({ owner: 'b', houses: 2, mortgaged: false });
  });
  it('abandonar sin deudas: las propiedades vuelven al banco', () => {
    const s = mk(3); s.props[1] = { owner: 'a', houses: 0, mortgaged: false };
    const t = act(s, { type: 'resign' }, 'a'); expect(t.props[1]).toBeUndefined();
  });
  it('en la cárcel: al tercer turno sin dobles pagas la fianza y sales obligatoriamente', () => {
    let s = mk(2); const p = s.players[s.turn]; const id = p.id; p.inJail = true; p.pos = 10; p.jailTurns = 2; const m0 = p.money;
    s = act(s, { type: 'roll' }, id, dice(1, 2));
    const q = s.players.find((x) => x.id === id)!; expect(q.inJail).toBe(false); expect(q.money).toBeLessThan(m0); expect(q.pos).toBe(13);
  });
});
