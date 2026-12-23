// Generador pseudoaleatorio determinista (mulberry32) con estado clonable.
// Se usa para TODO lo aleatorio del simulador: dados y cartas del motor, decisiones de los humanos simulados y la propia
// matriz de partidas. Con la misma semilla, una partida se repite jugada por jugada.

export class Rng {
  state: number;
  constructor(seed: number) { this.state = seed >>> 0; }
  next(): number {
    const a = (this.state = (this.state + 0x6d2b79f5) | 0);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** Copia independiente con el mismo estado: sirve para repetir una jugada y comprobar que el motor es puro. */
  clone(): Rng { const r = new Rng(0); r.state = this.state; return r; }
  /** Función `() => number` que consume el motor (comparte el estado de este generador). */
  fn = (): number => this.next();
  int(n: number): number { return Math.floor(this.next() * n); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(list: readonly T[]): T { return list[this.int(list.length)]; }
  shuffle<T>(list: readonly T[]): T[] { const r = [...list]; for (let i = r.length - 1; i > 0; i--) { const j = this.int(i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; }
  hex(len: number): string { let s = ''; while (s.length < len) s += this.int(16).toString(16); return s; }
  /** UUID v4 con forma válida (como los `auth.users.id` de Supabase), derivado de la semilla. */
  uuid(): string { const h = this.hex(32); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[this.int(4)]}${h.slice(17, 20)}-${h.slice(20, 32)}`; }
}

/** Mezcla varios valores en una semilla de 32 bits (FNV-1a), para derivar la semilla de cada partida de la matriz. */
export function hashSeed(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const ch of parts.join('|')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
