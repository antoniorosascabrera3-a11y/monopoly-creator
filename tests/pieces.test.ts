import { describe, expect, it } from 'vitest';
import { FREE_PIECES, PIECES, PREMIUM_PIECES, isPremiumPiece, ownsPiece, pieceAssignments, pieceItemId, pieceName, pieceOfToken, pieceToken } from '@engine/index.ts';

describe('fichas 3D', () => {
  it('hay 10 piezas gratuitas con id único y token válido', () => {
    expect(FREE_PIECES).toHaveLength(10);
    expect(new Set(FREE_PIECES.map((p) => p.id)).size).toBe(10);
    for (const p of FREE_PIECES) expect(pieceOfToken(pieceToken(p.id))).toBe(p.id);
    expect(FREE_PIECES.map((p) => p.id)).toEqual(expect.arrayContaining(['cadena', 'rubik', 'chuyin', 'caballo']));
  });
  it('las premium no se repiten con las gratuitas, todas son válidas y tienen rareza y descripción', () => {
    expect(PREMIUM_PIECES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(PIECES.map((p) => p.id)).size).toBe(PIECES.length);
    for (const p of PREMIUM_PIECES) { expect(pieceOfToken(pieceToken(p.id))).toBe(p.id); expect(isPremiumPiece(p.id)).toBe(true); expect(['rare', 'epic', 'legendary']).toContain(p.rarity); expect(p.desc.length).toBeGreaterThan(10); }
    for (const p of FREE_PIECES) expect(isPremiumPiece(p.id)).toBe(false);
  });
  it('las premium requieren haber comprado su objeto; las gratuitas, no', () => {
    const none = new Set<string>(); const has = new Set([pieceItemId('crown')]);
    expect(ownsPiece(none, 'payaso')).toBe(true); expect(ownsPiece(none, 'crown')).toBe(false);
    expect(ownsPiece(has, 'crown')).toBe(true); expect(ownsPiece(has, 'ufo')).toBe(false);
  });
  it('los tokens que no son piezas (emoji, imagen, id desconocido) no cuentan como pieza', () => {
    expect(pieceOfToken('🎩')).toBeNull(); expect(pieceOfToken('data:image/png;base64,xx')).toBeNull(); expect(pieceOfToken('3d:dragon')).toBeNull();
  });
  it('respeta la elección de cada jugador (también las premium)', () => {
    const a = pieceAssignments([{ id: 'a', token: pieceToken('rubik') }, { id: 'b', token: pieceToken('caballo') }, { id: 'c', token: pieceToken('crown') }]);
    expect(a.get('a')).toBe('rubik'); expect(a.get('b')).toBe('caballo'); expect(a.get('c')).toBe('crown');
  });
  it('a quien no eligió (emoji o repetida) le da la primera pieza GRATUITA libre, sin repetir ni regalar premium', () => {
    const a = pieceAssignments([{ id: 'a', token: '🎩' }, { id: 'b', token: pieceToken('payaso') }, { id: 'c', token: pieceToken('payaso') }, { id: 'd', token: pieceToken('clasico') }]);
    expect(a.get('b')).toBe('payaso'); expect(a.get('d')).toBe('clasico');
    expect(new Set(a.values()).size).toBe(4);
    expect(a.get('a')).toBe('deportivo'); expect(a.get('c')).toBe('combi');
    for (const v of a.values()) expect(isPremiumPiece(v)).toBe(false);
  });
  it('es determinista y los nombres visibles existen', () => {
    const p = [{ id: 'x', token: '🚗' }, { id: 'y', token: '🐶' }];
    expect([...pieceAssignments(p)]).toEqual([...pieceAssignments(p)]);
    expect(pieceName('chuyin')).toBe('Chuyín'); expect(pieceName('cadena')).toBe('Cadena'); expect(pieceName('neon_ring')).toBe('Anillo neón');
  });
});
