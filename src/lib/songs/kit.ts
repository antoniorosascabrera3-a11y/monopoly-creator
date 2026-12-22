// Herramientas comunes para escribir canciones: contexto de tiempo, definición de una canción, acordes y rejilla de 16 pasos.
import type { Mix } from './dsp';

export interface Ctx { m: Mix; bpm: number; spb: number; s16: number; bar: number; bars: number; swing: number; /** instante (s) de un paso */ t(bar: number, step: number): number }
export interface Def {
  bpm: number; seed: number; swing?: number;
  /** cantidad de reverberación (0–1) y tamaño de sala */ wet?: number; room?: number;
  /** saturación del bus musical */ drive?: number; echo?: [number, number, number]; wow?: [number, number];
  /** "sidechain": los instrumentos bajan de volumen con cada bombo (profundidad 0–1) */ duck?: number;
  build(c: Ctx): void; end?(c: Ctx, t: number): void;
}
export const MIN7 = [0, 3, 7, 10], MAJ7 = [0, 4, 7, 11], DOM7 = [0, 4, 7, 10], MIN = [0, 3, 7], MAJ = [0, 4, 7];
export const ch = (root: number, type: number[]) => type.map((n) => root + n);
/** Recorre un patrón de 16 pasos por compás (`.` = silencio). Un arreglo de patrones se reparte por compás. */
export function grid(c: Ctx, pats: string | string[], f: (t: number, k: string, bar: number, step: number) => void) {
  const list = Array.isArray(pats) ? pats : [pats];
  for (let b = 0; b < c.bars; b++) { const p = list[b % list.length]; for (let s = 0; s < 16; s++) { const k = p[s]; if (k && k !== '.' && k !== ' ') f(c.t(b, s), k, b, s); } }
}
export const vel = (k: string) => (k === 'X' ? 1 : k === 'x' ? 0.75 : k === 'g' ? 0.35 : 0.6);

