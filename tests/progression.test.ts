import { describe, it, expect } from 'vitest';
import { rankOf, ratingChanges, levelOf, xpToNext, streakTier, pickMissions, dayKey, weekKey, summarize, applyAction, classicConfig, createGame, seasonReset, SHOP, FREE_ITEMS, DEFAULT_EQUIP, RANKS, awards, achievementsFor } from '@engine/index.ts';

describe('rangos y puntos', () => {
  it('9 rangos con los umbrales pedidos y divisiones III→I (Magnate sin divisiones)', () => {
    expect(RANKS.map((r) => r.min)).toEqual([0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000]);
    expect(rankOf(0).label).toBe('Hierro III'); expect(rankOf(170).label).toBe('Hierro II'); expect(rankOf(499).label).toBe('Hierro I');
    expect(rankOf(500).label).toBe('Bronce III'); expect(rankOf(1500).name).toBe('Oro'); expect(rankOf(3999).label).toBe('Gran Maestro I');
    expect(rankOf(4000).label).toBe('Magnate'); expect(rankOf(9000).division).toBeNull();
  });
  it('Elo multijugador: 4 jugadores iguales ≈ +35/+12/−12/−35, suma ≈ 0', () => {
    const d = ratingChanges([1, 2, 3, 4].map((p) => ({ id: 'p' + p, place: p, rating: 1500 })));
    expect(d.p1).toBe(35); expect(d.p4).toBe(-35); expect(Math.abs(d.p2)).toBeLessThanOrEqual(12); expect(d.p2 + d.p3).toBe(0);
  });
  it('ganar a rivales mejores da más; abandonar siempre resta; el piso es 0', () => {
    const hi = ratingChanges([{ id: 'a', place: 1, rating: 1000 }, { id: 'b', place: 2, rating: 2000 }]);
    const lo = ratingChanges([{ id: 'a', place: 1, rating: 2000 }, { id: 'b', place: 2, rating: 1000 }]);
    expect(hi.a).toBeGreaterThan(lo.a);
    const ab = ratingChanges([{ id: 'a', place: 1, rating: 1500, abandoned: true }, { id: 'b', place: 2, rating: 1500 }]); expect(ab.a).toBeLessThan(0);
    expect(ratingChanges([{ id: 'a', place: 2, rating: 10 }, { id: 'b', place: 1, rating: 10 }]).a).toBe(-10);
  });
});
describe('xp, rachas, misiones, temporadas', () => {
  it('nivel crece de forma monótona', () => {
    expect(levelOf(0).level).toBe(1); expect(levelOf(xpToNext(1)).level).toBe(2); expect(levelOf(xpToNext(1) + xpToNext(2) - 1).level).toBe(2);
  });
  it('rachas: umbrales y títulos', () => {
    expect(streakTier(1)).toBeNull(); expect(streakTier(2)?.title).toBe('En llamas'); expect(streakTier(7)?.title).toBe('Pesadilla financiera'); expect(streakTier(50)?.title).toBe('Dios del capitalismo'); expect(streakTier(12)?.flame).toBe('crown');
  });
  it('misiones: 3 diarias y 5 semanales deterministas por periodo', () => {
    const d = new Date('2026-12-15T12:00:00Z');
    expect(pickMissions('daily', dayKey(d))).toHaveLength(3); expect(pickMissions('weekly', weekKey(d))).toHaveLength(5);
    expect(pickMissions('daily', dayKey(d), 'u1').map((m) => m.id)).toEqual(pickMissions('daily', dayKey(d), 'u1').map((m) => m.id));
    expect(weekKey(new Date('2026-12-13T00:00:00Z'))).toBe(weekKey(new Date('2026-12-07T10:00:00Z')));
  });
  it('reinicio de temporada parcial', () => { expect(seasonReset(2000)).toBe(1600); expect(seasonReset(1000)).toBe(1000); expect(seasonReset(200)).toBe(520); });
  it('tienda: ids únicos, objetos gratis equipados por defecto', () => {
    expect(new Set(SHOP.map((x) => x.id)).size).toBe(SHOP.length);
    for (const id of Object.values(DEFAULT_EQUIP)) expect(FREE_ITEMS).toContain(id);
  });
});
describe('resumen de partida', () => {
  it('puestos, validez y premios salen del estado real', () => {
    const cfg = { ...classicConfig(), rules: { ...classicConfig().rules, specialCards: false } };
    let s = createGame(['a', 'b', 'c'].map((id) => ({ id, name: id, token: 't', color: '#000' })), cfg, () => 0.9, 0);
    s.turn = s.players.findIndex((p) => p.id === 'a');
    s = applyAction(s, { type: 'roll' }, 'a', cfg, () => 0.1, 0);
    let m = summarize(s, cfg); expect(m.valid).toBe(false); expect(m.players).toHaveLength(3);
    s.turnCount = 40; s.players.find((p) => p.id === 'c')!.bankrupt = true; s.elim = ['c']; s.winner = 'b'; s.phase = 'over';
    m = summarize(s, cfg); expect(m.valid).toBe(true); expect(m.players.map((p) => p.id)).toEqual(['b', 'a', 'c']);
    expect(awards(m).every((x) => m.players.some((p) => p.id === x.player))).toBe(true);
    expect(achievementsFor(m.players[0], true, 10)).toContain('legend');
  });
});

describe('catálogo y resultados', () => {
  it('la tienda solo ofrece tipos con efecto real y sin ids repetidos', () => {
    // cada tipo de objeto se aplica de verdad en algún sitio del juego (si se agrega un tipo nuevo, hay que indicar dónde se usa)
    const effect: Record<string, string> = {
      tokenColor: 'color de la ficha en la partida', winFx: 'efecto de victoria de la pantalla de resultados', frame: 'marco del avatar', avatar: 'avatar', title: 'título del perfil', emote: 'emote suelto del chat',
      piece: 'ficha 3D RGB en el tablero', trail: 'estela de la ficha al moverse', rollSound: 'canción al tirar los dados', emotePack: 'paquete de 8 emotes animados del chat',
    };
    expect(SHOP.every((i) => i.type in effect)).toBe(true);
    for (const t of Object.keys(effect)) expect(SHOP.some((i) => i.type === t), `no hay objetos de tipo ${t}`).toBe(true);
    expect(new Set(SHOP.map((i) => i.id)).size).toBe(SHOP.length);
    for (const id of Object.values(DEFAULT_EQUIP)) expect(FREE_ITEMS).toContain(id);
  });
  it('summarize incluye a los eliminados aunque falte el orden de eliminación', () => {
    const cfg = classicConfig(); const s = createGame([{ id: 'a', name: 'A', token: 'x', color: '#111' }, { id: 'b', name: 'B', token: 'y', color: '#222' }], cfg, Math.random, 0);
    s.players.find((p) => p.id === 'b')!.bankrupt = true; s.winner = 'a'; s.phase = 'over';
    const m = summarize(s, cfg);
    expect(m.players.map((p) => p.id)).toEqual(['a', 'b']); expect(m.players[0].place).toBe(1);
  });
});
