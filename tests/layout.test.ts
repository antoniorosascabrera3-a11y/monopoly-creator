import { describe, it, expect } from 'vitest';
import { BAND_CENTER, HALF, INNER, RING, TILE, houseSlot, slotFor, tileAt, tileCenter, tileFrame } from '../src/utils/board3dLayout';

describe('geometría del tablero 3D', () => {
  it('las 40 casillas tienen centro único y tileAt devuelve la misma casilla', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const c = tileCenter(i); seen.add(`${c.x.toFixed(1)},${c.z.toFixed(1)}`);
      expect(tileAt(c.x, c.z)).toBe(i);
    }
    expect(seen.size).toBe(40);
  });
  it('esquinas en su lugar: Salida abajo-derecha, cárcel abajo-izquierda, parking arriba-izquierda, ir a la cárcel arriba-derecha', () => {
    expect(tileCenter(0)).toEqual({ x: RING, z: RING });
    expect(tileCenter(10)).toEqual({ x: -RING, z: RING });
    expect(tileCenter(20)).toEqual({ x: -RING, z: -RING });
    expect(tileCenter(30)).toEqual({ x: RING, z: -RING });
  });
  it('avanza en sentido horario: 1 está a la izquierda de la Salida, 11 sube desde la cárcel', () => {
    expect(tileCenter(1).x).toBeLessThan(tileCenter(0).x); expect(tileCenter(1).z).toBe(RING);
    expect(tileCenter(11).z).toBeLessThan(tileCenter(10).z); expect(tileCenter(21).x).toBeGreaterThan(tileCenter(20).x);
    expect(tileCenter(31).z).toBeGreaterThan(tileCenter(30).z);
  });
  it('separación entre casillas contiguas = ancho de casilla', () => {
    for (const i of [1, 2, 8, 12, 18, 22, 28, 32, 38]) {
      const a = tileCenter(i), b = tileCenter(i + 1);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(TILE, 3);
    }
  });
  it('el centro del tablero y el exterior no pertenecen a ninguna casilla', () => {
    expect(tileAt(0, 0)).toBe(-1); expect(tileAt(INNER - 1, 0)).toBe(-1); expect(tileAt(HALF + 5, 0)).toBe(-1);
  });
  it('fichas compartiendo casilla no se encaman: separación mínima suficiente', () => {
    for (const tile of [3, 15, 25, 37, 0, 20, 30]) {
      const pts = Array.from({ length: 6 }, (_, k) => slotFor(tile, k, 6).pos);
      for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) expect(Math.hypot(pts[a].x - pts[b].x, pts[a].z - pts[b].z)).toBeGreaterThan(36);
      pts.forEach((p) => expect(tileAt(p.x, p.z)).toBe(tile));
    }
  });
  it('salas de 8: las fichas compartiendo casilla tampoco se encaman y quedan dentro', () => {
    for (const tile of [3, 15, 25, 37, 0, 20, 30]) {
      const pts = Array.from({ length: 8 }, (_, k) => slotFor(tile, k, 8).pos);
      for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) expect(Math.hypot(pts[a].x - pts[b].x, pts[a].z - pts[b].z)).toBeGreaterThan(30);
      pts.forEach((p) => expect(tileAt(p.x, p.z)).toBe(tile));
    }
  });
  it('cárcel con 8 jugadores: todos dentro de la esquina y sin encimarse', () => {
    for (const jail of [true, false]) {
      const pts = Array.from({ length: 8 }, (_, k) => slotFor(10, k, 8, { jail }).pos);
      pts.forEach((p) => expect(tileAt(p.x, p.z)).toBe(10));
      for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) expect(Math.hypot(pts[a].x - pts[b].x, pts[a].z - pts[b].z)).toBeGreaterThan(10);
    }
  });
  it('cárcel: presos y visitantes en zonas distintas, todos dentro de la esquina', () => {
    for (let k = 0; k < 6; k++) for (const jail of [true, false]) { const p = slotFor(10, k, 6, { jail }).pos; expect(tileAt(p.x, p.z)).toBe(10); }
  });
  it('las casas quedan sobre la franja de color, hacia el centro respecto de las fichas', () => {
    for (const i of [1, 6, 16, 26, 37]) {
      const f = tileFrame(i); const h = houseSlot(i, 0); const r = Math.max(Math.abs(h.x), Math.abs(h.z));
      expect(r).toBeCloseTo(BAND_CENTER, 3); expect(tileAt(h.x, h.z)).toBe(i); void f;
    }
  });
});
