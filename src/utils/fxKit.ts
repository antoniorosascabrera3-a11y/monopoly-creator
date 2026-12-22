// Piezas comunes de los efectos de victoria: tipos, generador con semilla, lista de partículas con límite y avance con gravedad/arrastre.
export const FX_DURATION = 9;
export type Ctx = CanvasRenderingContext2D;
/** `k`: factor de tamaño según la pantalla (0.55 en pantallas pequeñas … 1.35 en grandes) para que las partículas guarden proporción. */
export interface FxEnv { w: number; h: number; rng: () => number; t: number; k: number }
export const sizeFactor = (w: number, h: number) => Math.min(1.35, Math.max(0.55, Math.min(w, h) / 600));
export interface Effect { step(dt: number, e: FxEnv): void; draw(g: Ctx, e: FxEnv): void; count(): number }

/** Generador pseudoaleatorio con semilla (para pruebas repetibles). */
export function mulberry32(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const TAU = Math.PI * 2;
export const hsl = (h: number, s = 100, l = 55, a = 1) => `hsla(${((h % 360) + 360) % 360},${s}%,${l}%,${a})`;
export const GAY = ['#f43f5e', '#22c55e', '#38bdf8', '#ffd23f', '#a855f7', '#fb923c', '#ec4899'];

/** Lista con límite: al llenarse sobrescribe la partícula más antigua, así nunca crece sin control. */
export class Pool<T extends { on: boolean }> {
  items: T[] = []; private i = 0;
  constructor(private cap: number, private make: () => T) {}
  add(init: (p: T) => void) { let p: T; if (this.items.length < this.cap) { p = this.make(); this.items.push(p); } else { p = this.items[this.i]; this.i = (this.i + 1) % this.cap; } p.on = true; init(p); return p; }
  get live() { let n = 0; for (const p of this.items) if (p.on) n++; return n; }
}
export interface P { on: boolean; x: number; y: number; vx: number; vy: number; a: number; life: number; age: number; s: number; r: number; vr: number; h: number; k: number; }
export const mk = (): P => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, a: 0, life: 1, age: 0, s: 1, r: 0, vr: 0, h: 0, k: 0 });
/** Avanza partículas con gravedad/arrastre y las apaga al terminar su vida o salir de la pantalla. */
export function advance(pool: Pool<P>, dt: number, e: FxEnv, o: { g?: number; drag?: number; offscreen?: boolean } = {}) {
  for (const p of pool.items) {
    if (!p.on) continue; p.age += dt; if (p.age >= p.life) { p.on = false; continue; }
    if (o.drag) { const f = Math.max(0, 1 - o.drag * dt); p.vx *= f; p.vy *= f; }
    p.vy += (o.g ?? 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
    if (o.offscreen !== false && (p.y > e.h + 80 || p.y < -200 || p.x < -120 || p.x > e.w + 120)) p.on = false;
  }
}

