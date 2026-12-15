import { describe, expect, it } from 'vitest';
import { PIECES, pieceAssignments, pieceName, pieceOfToken, pieceToken } from '@engine/index.ts';

describe('fichas 3D', () => {
  it('hay 10 piezas con id único y token válido', () => {
    expect(PIECES).toHaveLength(10);
    expect(new Set(PIECES.map((p) => p.id)).size).toBe(10);
    for (const p of PIECES) expect(pieceOfToken(pieceToken(p.id))).toBe(p.id);
    expect(PIECES.map((p) => p.id)).toEqual(expect.arrayContaining(['cadena', 'rubik', 'chuyin', 'caballo']));
  });
  it('los tokens que no son piezas (emoji, imagen, id desconocido) no cuentan como pieza', () => {
    expect(pieceOfToken('🎩')).toBeNull(); expect(pieceOfToken('data:image/png;base64,xx')).toBeNull(); expect(pieceOfToken('3d:dragon')).toBeNull();
  });
  it('respeta la elección de cada jugador', () => {
    const a = pieceAssignments([{ id: 'a', token: pieceToken('rubik') }, { id: 'b', token: pieceToken('caballo') }]);
    expect(a.get('a')).toBe('rubik'); expect(a.get('b')).toBe('caballo');
  });
  it('a quien no eligió (emoji o repetida) le da la primera pieza libre, sin repetir', () => {
    const a = pieceAssignments([{ id: 'a', token: '🎩' }, { id: 'b', token: pieceToken('payaso') }, { id: 'c', token: pieceToken('payaso') }, { id: 'd', token: pieceToken('clasico') }]);
    expect(a.get('b')).toBe('payaso'); expect(a.get('d')).toBe('clasico');
    expect(new Set(a.values()).size).toBe(4);
    expect(a.get('a')).toBe('deportivo'); expect(a.get('c')).toBe('combi');
  });
  it('es determinista y los nombres visibles existen', () => {
    const p = [{ id: 'x', token: '🚗' }, { id: 'y', token: '🐶' }];
    expect([...pieceAssignments(p)]).toEqual([...pieceAssignments(p)]);
    expect(pieceName('chuyin')).toBe('Chuyín'); expect(pieceName('cadena')).toBe('Cadena');
  });
});
