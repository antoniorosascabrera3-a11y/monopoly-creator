import { describe, expect, it } from 'vitest';
import { FREE_PIECE_TOKENS, FREE_PIECES, PIECES, dedupePieces, freeToken, holderOfPiece, pieceToken, planClaim, type Holder } from '@engine/index.ts';

const T = (id: string) => pieceToken(id);
const H = (id: string, token: string, o: Partial<Holder> = {}): Holder => ({ id, name: id.toUpperCase(), token, bot: false, set: true, ...o });

describe('reparto de fichas en la sala de espera', () => {
  it('la lista de fichas libres incluye todas las piezas y cada una es un token válido', () => {
    expect(FREE_PIECE_TOKENS).toHaveLength(FREE_PIECES.length);
    expect(new Set(FREE_PIECE_TOKENS).size).toBe(FREE_PIECES.length);
  });

  it('una ficha libre se puede tomar sin mover a nadie', () => {
    const plan = planClaim([H('a', T('payaso')), H('b', T('clasico'))], 'a', T('rubik'));
    expect(plan).toEqual({ ok: true, moves: [] });
  });

  it('una ficha que otro jugador ELIGIÓ no se puede quitar y el mensaje dice quién la tiene', () => {
    const plan = planClaim([H('a', T('payaso')), H('b', T('rubik'), { name: 'Beto' })], 'a', T('rubik'));
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.error).toContain('Beto');
  });

  it('una ficha asignada sola a otro jugador (no elegida) se puede tomar: ese jugador recibe otra libre', () => {
    const holders = [H('a', T('payaso')), H('b', T('rubik'), { set: false })];
    const plan = planClaim(holders, 'a', T('rubik'));
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.moves).toHaveLength(1);
      const mv = plan.moves[0];
      expect(mv.id).toBe('b'); expect(mv.bot).toBe(false);
      expect(mv.token).not.toBe(T('rubik'));
      // aplicado el cambio, nadie comparte pieza (b puede recibir la que `a` deja libre)
      const after = holders.map((h) => (h.id === 'a' ? T('rubik') : h.id === mv.id ? mv.token : h.token));
      expect(new Set(after).size).toBe(after.length);
    }
  });

  it('la ficha de un bot también se puede tomar y el bot recibe otra', () => {
    const holders = [H('a', T('payaso')), H('bot1', T('caballo'), { bot: true, set: false })];
    const plan = planClaim(holders, 'a', T('caballo'));
    expect(plan.ok).toBe(true);
    if (plan.ok) { expect(plan.moves[0]).toMatchObject({ id: 'bot1', bot: true }); expect(plan.moves[0].token).not.toBe(T('caballo')); }
  });

  it('la ficha de reemplazo nunca choca con otra que ya esté en uso', () => {
    // 9 participantes con piezas distintas; el décimo pide la del noveno (asignada sola) → la única libre es la suya
    const ids = PIECES.map((p) => p.id);
    const holders = ids.slice(0, 9).map((id, i) => H(`p${i}`, T(id), { set: i < 8 }));
    const plan = planClaim(holders, 'yo', T(ids[8]));
    expect(plan.ok).toBe(true);
    if (plan.ok) expect(plan.moves[0].token).toBe(T(ids[9]));
  });

  it('con todas las piezas ocupadas, quien cambia le deja la suya a la persona desplazada (intercambio)', () => {
    const ids = PIECES.map((p) => p.id);
    const holders = ids.map((id, i) => H(i === 9 ? 'yo' : `p${i}`, T(id), { set: i === 9 }));
    const plan = planClaim(holders, 'yo', T(ids[0]));
    expect(plan.ok).toBe(true);
    if (plan.ok) { expect(plan.moves).toHaveLength(1); expect(plan.moves[0]).toMatchObject({ id: 'p0', token: T(ids[9]) }); }
  });

  it('si de verdad no hay ninguna pieza libre para la persona desplazada, se rechaza en vez de dejar a dos con la misma', () => {
    const pool = [T('payaso'), T('clasico')];
    const holders = [H('yo', '🎩'), H('b', pool[0], { set: false }), H('c', pool[1])];
    const plan = planClaim(holders, 'yo', pool[0], pool);
    expect(plan.ok).toBe(false);
  });

  it('freeToken respeta la favorita si está libre y si no usa la primera libre', () => {
    expect(freeToken(new Set(), FREE_PIECE_TOKENS, T('rubik'))).toBe(T('rubik'));
    expect(freeToken(new Set([T('rubik')]), FREE_PIECE_TOKENS, T('rubik'))).toBe(T('payaso'));
    expect(freeToken(new Set([T('payaso'), T('clasico')]), FREE_PIECE_TOKENS)).toBe(T('deportivo'));
    expect(freeToken(new Set(FREE_PIECE_TOKENS), FREE_PIECE_TOKENS)).toBe(FREE_PIECE_TOKENS[0]); // todas ocupadas: no truena
  });

  it('dedupePieces deja una pieza distinta a cada participante y no toca emojis ni imágenes', () => {
    const out = dedupePieces([{ token: T('payaso') }, { token: T('payaso') }, { token: '🎩' }, { token: '🎩' }, { token: T('clasico') }]);
    const pieces = out.map((x) => x.token).filter((t) => t.startsWith('3d:'));
    expect(new Set(pieces).size).toBe(pieces.length);
    expect(out[0].token).toBe(T('payaso')); expect(out[2].token).toBe('🎩'); expect(out[3].token).toBe('🎩'); expect(out[4].token).toBe(T('clasico'));
    expect(out[1].token).not.toBe(T('payaso'));
  });

  it('holderOfPiece encuentra a quien tiene la pieza (jugador o bot)', () => {
    const hs = [H('a', T('payaso')), H('bot1', T('rubik'), { bot: true })];
    expect(holderOfPiece(hs, 'rubik')?.id).toBe('bot1'); expect(holderOfPiece(hs, 'caballo')).toBeNull();
  });
});
