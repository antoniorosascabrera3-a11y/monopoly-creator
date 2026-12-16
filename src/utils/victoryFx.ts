// Efectos de victoria en Canvas 2D (sin imágenes ni librerías). La simulación (`step`) está separada del dibujo (`draw`) para poder probarla sin navegador.
// Cada efecto dura `duration` segundos y se puede repetir en bucle (vista previa de la tienda). El `kind` viene de WIN_FX (cosmetics.ts).
import type { WinFxKind } from '@engine/index.ts';

export const FX_DURATION = 9;
type Ctx = CanvasRenderingContext2D;
/** `k`: factor de tamaño según la pantalla (0.55 en pantallas pequeñas … 1.35 en grandes) para que las partículas guarden proporción. */
export interface FxEnv { w: number; h: number; rng: () => number; t: number; k: number }
export const sizeFactor = (w: number, h: number) => Math.min(1.35, Math.max(0.55, Math.min(w, h) / 600));
interface Effect { step(dt: number, e: FxEnv): void; draw(g: Ctx, e: FxEnv): void; count(): number }

/** Generador pseudoaleatorio con semilla (para pruebas repetibles). */
export function mulberry32(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const TAU = Math.PI * 2;
const hsl = (h: number, s = 100, l = 55, a = 1) => `hsla(${((h % 360) + 360) % 360},${s}%,${l}%,${a})`;
const GAY = ['#f43f5e', '#22c55e', '#38bdf8', '#ffd23f', '#a855f7', '#fb923c', '#ec4899'];

/** Lista con límite: al llenarse sobrescribe la partícula más antigua, así nunca crece sin control. */
class Pool<T extends { on: boolean }> {
  items: T[] = []; private i = 0;
  constructor(private cap: number, private make: () => T) {}
  add(init: (p: T) => void) { let p: T; if (this.items.length < this.cap) { p = this.make(); this.items.push(p); } else { p = this.items[this.i]; this.i = (this.i + 1) % this.cap; } p.on = true; init(p); return p; }
  get live() { let n = 0; for (const p of this.items) if (p.on) n++; return n; }
}
interface P { on: boolean; x: number; y: number; vx: number; vy: number; a: number; life: number; age: number; s: number; r: number; vr: number; h: number; k: number; }
const mk = (): P => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, a: 0, life: 1, age: 0, s: 1, r: 0, vr: 0, h: 0, k: 0 });
/** Avanza partículas con gravedad/arrastre y las apaga al terminar su vida o salir de la pantalla. */
function advance(pool: Pool<P>, dt: number, e: FxEnv, o: { g?: number; drag?: number; offscreen?: boolean } = {}) {
  for (const p of pool.items) {
    if (!p.on) continue; p.age += dt; if (p.age >= p.life) { p.on = false; continue; }
    if (o.drag) { const f = Math.max(0, 1 - o.drag * dt); p.vx *= f; p.vy *= f; }
    p.vy += (o.g ?? 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
    if (o.offscreen !== false && (p.y > e.h + 80 || p.y < -200 || p.x < -120 || p.x > e.w + 120)) p.on = false;
  }
}

/* ───────── Los 13 efectos ───────── */
const FX: Record<WinFxKind, (e: FxEnv) => Effect> = {
  confetti(e) {
    const pool = new Pool<P>(260, mk); let burst = 0, acc = 0;
    const shoot = (x: number, ang: number) => { for (let i = 0; i < 26; i++) pool.add((p) => { const a = ang + (e.rng() - 0.5) * 0.9, v = 520 + e.rng() * 520; Object.assign(p, { x, y: e.h + 10, vx: Math.cos(a) * v, vy: -Math.sin(a) * v, life: 5 + e.rng() * 2, age: 0, s: (6 + e.rng() * 6) * e.k, r: e.rng() * TAU, vr: (e.rng() - 0.5) * 14, h: Math.floor(e.rng() * GAY.length), k: e.rng() * TAU }); }); };
    return {
      step(dt) { burst += dt; acc += dt; if (burst > 0 && e.t < 3.4) { shoot(0, 1.15); shoot(e.w, Math.PI - 1.15); burst = -1.1; }
        while (acc > 0.05 && e.t < 5) { acc -= 0.05; pool.add((p) => Object.assign(p, { x: e.rng() * e.w, y: -20, vx: (e.rng() - 0.5) * 60, vy: 60 + e.rng() * 120, life: 6, age: 0, s: (6 + e.rng() * 6) * e.k, r: e.rng() * TAU, vr: (e.rng() - 0.5) * 10, h: Math.floor(e.rng() * GAY.length), k: e.rng() * TAU })); }
        advance(pool, dt, e, { g: 420, drag: 1.6 }); for (const p of pool.items) if (p.on) { p.vy = Math.min(p.vy, 190 + p.s * 6); p.x += Math.sin(p.age * 5 + p.k) * 38 * dt; } },
      draw(g) { for (const p of pool.items) { if (!p.on) continue; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.scale(1, Math.cos(p.age * 7 + p.k)); g.globalAlpha = Math.min(1, (p.life - p.age) * 2); g.fillStyle = GAY[p.h]; g.fillRect(-p.s / 2, -p.s * 0.3, p.s, p.s * 0.6); g.restore(); } },
      count: () => pool.live,
    };
  },
  fireworks(e) {
    const rockets = new Pool<P>(12, mk), sparks = new Pool<P>(900, mk); let next = 0.2;
    return {
      step(dt) { next -= dt; if (next <= 0 && e.t < 7) { next = 0.45 + e.rng() * 0.5; rockets.add((p) => Object.assign(p, { x: e.w * (0.15 + e.rng() * 0.7), y: e.h + 10, vx: (e.rng() - 0.5) * 60, vy: -(e.h * (0.9 + e.rng() * 0.5)), life: 0.8 + e.rng() * 0.35, age: 0, h: e.rng() * 360, s: 1 })); }
        for (const p of rockets.items) { if (!p.on) continue; p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy *= 1 - dt * 0.9;
          if (p.age >= p.life) { p.on = false; const n = 70 + Math.floor(e.rng() * 30), ring = e.rng() < 0.4; for (let i = 0; i < n; i++) sparks.add((s) => { const a = (i / n) * TAU + e.rng() * 0.1, v = ring ? 260 : 80 + e.rng() * 300; Object.assign(s, { x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.1 + e.rng() * 0.8, age: 0, s: 2 + e.rng() * 2, h: p.h + (e.rng() - 0.5) * 40, k: e.rng() < 0.2 ? 1 : 0 }); }); } }
        advance(sparks, dt, e, { g: 150, drag: 1.4 }); },
      draw(g) { g.globalCompositeOperation = 'lighter';
        for (const p of rockets.items) if (p.on) { g.fillStyle = hsl(p.h, 100, 75); g.beginPath(); g.arc(p.x, p.y, 3, 0, TAU); g.fill(); for (let i = 1; i < 8; i++) { g.fillStyle = hsl(p.h, 100, 70, 0.5 - i * 0.06); g.beginPath(); g.arc(p.x - p.vx * 0.012 * i, p.y - p.vy * 0.012 * i, 2.6 - i * 0.2, 0, TAU); g.fill(); } }
        for (const s of sparks.items) { if (!s.on) continue; const k = 1 - s.age / s.life; g.fillStyle = hsl(s.h, 100, s.k ? 85 : 62, k); g.beginPath(); g.arc(s.x, s.y, s.s * (0.4 + k * 0.6), 0, TAU); g.fill(); g.fillStyle = hsl(s.h, 100, 60, k * 0.25); g.beginPath(); g.arc(s.x, s.y, s.s * 3.2 * k, 0, TAU); g.fill(); }
        g.globalCompositeOperation = 'source-over'; },
      count: () => rockets.live + sparks.live,
    };
  },
  goldrain(e) {
    const pool = new Pool<P>(220, mk), glints = new Pool<P>(80, mk); let acc = 0;
    return {
      step(dt) { acc += dt; while (acc > 0.035 && e.t < 6.5) { acc -= 0.035; pool.add((p) => Object.assign(p, { x: e.rng() * e.w, y: -30, vx: (e.rng() - 0.5) * 50, vy: 160 + e.rng() * 140, life: 7, age: 0, s: (10 + e.rng() * 9) * e.k, r: 0, vr: 0, k: e.rng() * TAU })); }
        advance(pool, dt, e, { g: 260 }); for (const p of pool.items) if (p.on && p.y > e.h - 6 && p.vy > 0) { p.on = false; glints.add((q) => Object.assign(q, { x: p.x, y: e.h - 8, vx: 0, vy: 0, life: 0.45, age: 0, s: p.s * 1.2 })); } advance(glints, dt, e); },
      draw(g) { for (const p of pool.items) { if (!p.on) continue; const sx = Math.abs(Math.cos(p.age * 6 + p.k)); g.save(); g.translate(p.x, p.y); g.scale(Math.max(0.12, sx), 1); const gr = g.createRadialGradient(-p.s * 0.25, -p.s * 0.25, 1, 0, 0, p.s); gr.addColorStop(0, '#fff6b0'); gr.addColorStop(0.55, '#f2b705'); gr.addColorStop(1, '#a8740a'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, p.s, 0, TAU); g.fill(); g.lineWidth = 2; g.strokeStyle = '#7a5200'; g.stroke(); g.fillStyle = '#7a5200'; g.font = `bold ${p.s * 1.1}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 0, 1); g.restore(); }
        g.globalCompositeOperation = 'lighter'; for (const q of glints.items) if (q.on) { const k = 1 - q.age / q.life; g.fillStyle = `rgba(255,224,120,${k})`; g.beginPath(); g.arc(q.x, q.y, q.s * (1.5 - k), 0, TAU); g.fill(); } g.globalCompositeOperation = 'source-over'; },
      count: () => pool.live + glints.live,
    };
  },
  balloons(e) {
    const pool = new Pool<P>(60, mk); let acc = 0;
    return {
      step(dt) { acc += dt; while (acc > 0.16 && e.t < 6) { acc -= 0.16; pool.add((p) => Object.assign(p, { x: e.rng() * e.w, y: e.h + 80, vx: 0, vy: -(90 + e.rng() * 110), life: 12, age: 0, s: (26 + e.rng() * 18) * e.k, h: Math.floor(e.rng() * 360), k: e.rng() * TAU })); }
        advance(pool, dt, e, { offscreen: false }); for (const p of pool.items) if (p.on) { p.x += Math.sin(p.age * 1.6 + p.k) * 28 * dt; if (p.y < -120) p.on = false; } },
      draw(g) { for (const p of pool.items) { if (!p.on) continue; const w = p.s, h = p.s * 1.25; g.save(); g.translate(p.x, p.y); g.rotate(Math.sin(p.age * 1.6 + p.k) * 0.12);
        g.strokeStyle = 'rgba(80,80,80,.55)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, h); g.quadraticCurveTo(8, h + 26, -4, h + 54); g.stroke();
        const gr = g.createRadialGradient(-w * 0.3, -h * 0.35, 2, 0, 0, w * 1.1); gr.addColorStop(0, hsl(p.h, 90, 78)); gr.addColorStop(1, hsl(p.h, 85, 46)); g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, TAU); g.fill();
        g.fillStyle = hsl(p.h, 85, 40); g.beginPath(); g.moveTo(0, h - 2); g.lineTo(-6, h + 8); g.lineTo(6, h + 8); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(-w * 0.4, -h * 0.4, w * 0.16, h * 0.28, -0.5, 0, TAU); g.fill(); g.restore(); } },
      count: () => pool.live,
    };
  },
  neon(e) {
    const rings = new Pool<P>(30, mk), dots = new Pool<P>(200, mk); let acc = 0, n = 0;
    return {
      step(dt) { acc += dt; while (acc > 0.32 && e.t < 6.5) { acc -= 0.32; n++; rings.add((p) => Object.assign(p, { x: e.w / 2, y: e.h * 0.45, life: 2.6, age: 0, s: 0, h: n * 47, vr: 330 + (n % 3) * 40 })); for (let i = 0; i < 6; i++) dots.add((q) => { const a = e.rng() * TAU, v = 160 + e.rng() * 260; Object.assign(q, { x: e.w / 2, y: e.h * 0.45, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.2, age: 0, s: 3 + e.rng() * 3, h: n * 47 + e.rng() * 60 }); }); }
        for (const p of rings.items) if (p.on) { p.age += dt; p.s += p.vr * dt; if (p.age >= p.life) p.on = false; } advance(dots, dt, e, { drag: 1.5 }); },
      draw(g) { g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
        for (const p of rings.items) { if (!p.on) continue; const k = 1 - p.age / p.life; g.strokeStyle = hsl(p.h, 100, 60, k * 0.9); g.shadowColor = hsl(p.h, 100, 60); g.shadowBlur = 18; g.lineWidth = 2 + 7 * k; g.beginPath(); g.arc(p.x, p.y, p.s, 0, TAU); g.stroke(); }
        g.shadowBlur = 0; for (const q of dots.items) if (q.on) { const k = 1 - q.age / q.life; g.fillStyle = hsl(q.h, 100, 65, k); g.beginPath(); g.arc(q.x, q.y, q.s * k + 1, 0, TAU); g.fill(); } g.globalCompositeOperation = 'source-over'; },
      count: () => rings.live + dots.live,
    };
  },
  sakura(e) {
    const pool = new Pool<P>(140, mk); let acc = 0;
    return {
      step(dt) { acc += dt; while (acc > 0.06 && e.t < 6.5) { acc -= 0.06; pool.add((p) => Object.assign(p, { x: -40 + e.rng() * (e.w + 80), y: -30, vx: 40 + e.rng() * 70, vy: 50 + e.rng() * 60, life: 14, age: 0, s: (9 + e.rng() * 8) * e.k, r: e.rng() * TAU, vr: (e.rng() - 0.5) * 3, h: 335 + e.rng() * 25, k: e.rng() * TAU })); }
        advance(pool, dt, e); for (const p of pool.items) if (p.on) { p.x += Math.sin(p.age * 1.8 + p.k) * 34 * dt; p.y += Math.cos(p.age * 1.3 + p.k) * 10 * dt; } },
      draw(g) { for (const p of pool.items) { if (!p.on) continue; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.scale(1, 0.45 + 0.55 * Math.abs(Math.cos(p.age * 2.2 + p.k))); const gr = g.createLinearGradient(-p.s, 0, p.s, 0); gr.addColorStop(0, hsl(p.h, 85, 90)); gr.addColorStop(1, hsl(p.h, 80, 72)); g.fillStyle = gr;
        g.beginPath(); g.moveTo(0, -p.s); g.bezierCurveTo(p.s * 0.9, -p.s * 0.8, p.s * 0.8, p.s * 0.6, 0, p.s); g.bezierCurveTo(-p.s * 0.8, p.s * 0.6, -p.s * 0.9, -p.s * 0.8, 0, -p.s); g.fill();
        g.strokeStyle = hsl(p.h, 70, 62, 0.7); g.lineWidth = 1; g.beginPath(); g.moveTo(0, -p.s * 0.8); g.lineTo(0, p.s * 0.6); g.stroke(); g.restore(); } },
      count: () => pool.live,
    };
  },
  flames(e) {
    const pool = new Pool<P>(520, mk); let acc = 0;
    return {
      step(dt) { acc += dt; const rate = e.t < 6 ? 0.008 : 0.05; while (acc > rate) { if (e.t > 8) { acc = 0; break; } acc -= rate; pool.add((p) => Object.assign(p, { x: e.rng() * e.w, y: e.h + 10, vx: (e.rng() - 0.5) * 40, vy: -(110 + e.rng() * 170) * e.k, life: 0.7 + e.rng() * 0.7, age: 0, s: (24 + e.rng() * 32) * e.k, k: e.rng() })); }
        advance(pool, dt, e, { drag: 0.5 }); for (const p of pool.items) if (p.on) p.x += Math.sin(p.age * 6 + p.k * 9) * 26 * dt; },
      draw(g) { g.globalCompositeOperation = 'lighter'; for (const p of pool.items) { if (!p.on) continue; const k = p.age / p.life, r = p.s * (1 - k * 0.55); const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); const hue = 52 - k * 50;
        gr.addColorStop(0, hsl(hue, 100, 70 - k * 25, 0.55 * (1 - k))); gr.addColorStop(1, hsl(hue - 8, 100, 45, 0)); g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill(); } g.globalCompositeOperation = 'source-over'; },
      count: () => pool.live,
    };
  },
  money(e) {
    const pool = new Pool<P>(120, mk); let acc = 0;
    return {
      step(dt) { acc += dt; while (acc > 0.07 && e.t < 6.5) { acc -= 0.07; pool.add((p) => Object.assign(p, { x: e.rng() * e.w, y: -40, vx: (e.rng() - 0.5) * 60, vy: 90 + e.rng() * 100, life: 10, age: 0, s: (30 + e.rng() * 14) * e.k, r: e.rng() * TAU, vr: (e.rng() - 0.5) * 4, h: 110 + e.rng() * 30, k: e.rng() * TAU })); }
        advance(pool, dt, e); for (const p of pool.items) if (p.on) p.x += Math.sin(p.age * 2.2 + p.k) * 70 * dt; },
      draw(g) { for (const p of pool.items) { if (!p.on) continue; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(p.age * 2.6 + p.k))); const w = p.s * 1.7, h = p.s;
        g.fillStyle = hsl(p.h, 45, 52); g.fillRect(-w / 2, -h / 2, w, h); g.strokeStyle = hsl(p.h, 55, 28); g.lineWidth = 2; g.strokeRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
        g.fillStyle = hsl(p.h, 45, 74); g.beginPath(); g.arc(0, 0, h * 0.32, 0, TAU); g.fill(); g.fillStyle = hsl(p.h, 55, 26); g.font = `bold ${h * 0.5}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 0, 1); g.restore(); } },
      count: () => pool.live,
    };
  },
  diamonds(e) {
    const pool = new Pool<P>(150, mk); let acc = 0;
    return {
      step(dt) { acc += dt; while (acc > 0.05 && e.t < 6.5) { acc -= 0.05; pool.add((p) => Object.assign(p, { x: e.rng() * e.w, y: -30, vx: (e.rng() - 0.5) * 40, vy: 120 + e.rng() * 140, life: 9, age: 0, s: (11 + e.rng() * 12) * e.k, r: (e.rng() - 0.5) * 0.6, vr: (e.rng() - 0.5) * 1.5, h: 175 + e.rng() * 60, k: e.rng() * TAU })); }
        advance(pool, dt, e, { g: 60 }); },
      draw(g) { for (const p of pool.items) { if (!p.on) continue; const s = p.s; g.save(); g.translate(p.x, p.y); g.rotate(p.r);
        const gr = g.createLinearGradient(-s, -s, s, s); gr.addColorStop(0, hsl(p.h, 90, 88)); gr.addColorStop(0.5, hsl(p.h, 95, 60)); gr.addColorStop(1, hsl(p.h + 40, 90, 40)); g.fillStyle = gr;
        g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.8, -s * 0.2); g.lineTo(0, s); g.lineTo(-s * 0.8, -s * 0.2); g.closePath(); g.fill(); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.2; g.stroke();
        g.beginPath(); g.moveTo(-s * 0.8, -s * 0.2); g.lineTo(s * 0.8, -s * 0.2); g.moveTo(-s * 0.3, -s * 0.2); g.lineTo(0, s); g.moveTo(s * 0.3, -s * 0.2); g.lineTo(0, s); g.stroke();
        const tw = Math.max(0, Math.sin(p.age * 8 + p.k)); if (tw > 0.7) { g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,255,255,${(tw - 0.7) * 3})`; g.beginPath(); g.moveTo(0, -s * 1.8); g.lineTo(s * 0.18, 0); g.lineTo(0, s * 1.8); g.lineTo(-s * 0.18, 0); g.closePath(); g.moveTo(-s * 1.8, 0); g.lineTo(0, -s * 0.18); g.lineTo(s * 1.8, 0); g.lineTo(0, s * 0.18); g.closePath(); g.fill(); } g.restore(); } },
      count: () => pool.live,
    };
  },
  lightning(e) {
    const bolts: { pts: [number, number][]; age: number; life: number; w: number }[] = []; const rain = new Pool<P>(220, mk); let next = 0.3, flash = 0, acc = 0;
    const strike = () => { const pts: [number, number][] = []; let x = e.w * (0.12 + e.rng() * 0.76), y = -10; pts.push([x, y]); while (y < e.h * (0.55 + e.rng() * 0.35)) { y += 18 + e.rng() * 34; x += (e.rng() - 0.5) * 70; pts.push([x, y]); } bolts.push({ pts, age: 0, life: 0.38, w: 3 + e.rng() * 3 }); flash = 1; };
    return {
      step(dt) { next -= dt; if (next <= 0 && e.t < 7) { next = 0.5 + e.rng() * 0.9; strike(); } flash = Math.max(0, flash - dt * 3.2);
        for (let i = bolts.length - 1; i >= 0; i--) { bolts[i].age += dt; if (bolts[i].age > bolts[i].life) bolts.splice(i, 1); }
        acc += dt; while (acc > 0.012 && e.t < 7.5) { acc -= 0.012; rain.add((p) => Object.assign(p, { x: e.rng() * (e.w + 200), y: -20, vx: -160, vy: 900 + e.rng() * 300, life: 2, age: 0, s: 12 + e.rng() * 10 })); } advance(rain, dt, e); },
      draw(g) {
        g.strokeStyle = 'rgba(190,210,255,.5)'; g.lineWidth = 1.2; g.beginPath(); for (const p of rain.items) if (p.on) { g.moveTo(p.x, p.y); g.lineTo(p.x + p.vx * 0.012, p.y - p.s); } g.stroke();
        g.globalCompositeOperation = 'lighter'; for (const b of bolts) { const k = 1 - b.age / b.life; g.shadowColor = '#9cc4ff'; g.shadowBlur = 24; g.strokeStyle = `rgba(210,230,255,${k})`; g.lineWidth = b.w * (0.5 + k); g.lineJoin = 'round'; g.beginPath(); b.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.shadowBlur = 0; g.strokeStyle = `rgba(255,255,255,${k})`; g.lineWidth = Math.max(1, b.w * 0.35); g.stroke(); }
        if (flash > 0) { g.fillStyle = `rgba(220,235,255,${flash * 0.45})`; g.fillRect(0, 0, e.w, e.h); } g.globalCompositeOperation = 'source-over'; },
      count: () => bolts.length + rain.live,
    };
  },
  meteors(e) {
    const m = new Pool<P>(40, mk), embers = new Pool<P>(260, mk); let acc = 0; const stars = Array.from({ length: 70 }, () => ({ x: e.rng(), y: e.rng() * 0.7, k: e.rng() * TAU, s: 0.6 + e.rng() * 1.6 }));
    return {
      step(dt) { acc += dt; while (acc > 0.22 && e.t < 7) { acc -= 0.22; m.add((p) => { const sp = 900 + e.rng() * 700; Object.assign(p, { x: e.w * (0.25 + e.rng() * 0.95), y: -60, vx: -sp * 0.55, vy: sp * 0.83, life: 3, age: 0, s: 3 + e.rng() * 4, h: 15 + e.rng() * 40 }); }); }
        for (const p of m.items) if (p.on) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y > e.h * (0.82 + (p.s % 1) * 0.15) || p.x < -100) { p.on = false; for (let i = 0; i < 9; i++) embers.add((q) => { const a = -Math.PI * (0.15 + e.rng() * 0.7), v = 80 + e.rng() * 220; Object.assign(q, { x: p.x, y: Math.min(p.y, e.h - 4), vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.8 + e.rng() * 0.6, age: 0, s: 2 + e.rng() * 2.5, h: p.h }); }); } }
        advance(embers, dt, e, { g: 420, drag: 0.8 }); },
      draw(g) {
        g.fillStyle = '#fff'; for (const s of stars) { g.globalAlpha = (0.35 + 0.65 * Math.abs(Math.sin(e.t * 1.3 + s.k))) * Math.min(1, e.t * 1.5); g.beginPath(); g.arc(s.x * e.w, s.y * e.h, s.s, 0, TAU); g.fill(); } g.globalAlpha = 1;
        g.globalCompositeOperation = 'lighter'; for (const p of m.items) { if (!p.on) continue; const len = 190, nx = p.vx / Math.hypot(p.vx, p.vy), ny = p.vy / Math.hypot(p.vx, p.vy); const gr = g.createLinearGradient(p.x, p.y, p.x - nx * len, p.y - ny * len); gr.addColorStop(0, hsl(p.h, 100, 75, 0.95)); gr.addColorStop(1, hsl(p.h, 100, 50, 0)); g.strokeStyle = gr; g.lineCap = 'round'; g.lineWidth = p.s * 1.6; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - nx * len, p.y - ny * len); g.stroke(); g.fillStyle = hsl(p.h, 100, 88); g.beginPath(); g.arc(p.x, p.y, p.s * 1.3, 0, TAU); g.fill(); }
        for (const q of embers.items) if (q.on) { const k = 1 - q.age / q.life; g.fillStyle = hsl(q.h, 100, 62, k); g.beginPath(); g.arc(q.x, q.y, q.s * k + 0.5, 0, TAU); g.fill(); } g.globalCompositeOperation = 'source-over'; },
      count: () => m.live + embers.live,
    };
  },
  aurora(e) {
    const stars = Array.from({ length: 80 }, () => ({ x: e.rng(), y: e.rng() * 0.6, k: e.rng() * TAU, s: 0.5 + e.rng() * 1.4 }));
    const bands = [{ h: 140, y: 0.2, a: 0.9, sp: 0.35, ph: 0 }, { h: 175, y: 0.26, a: 0.75, sp: 0.28, ph: 1.7 }, { h: 265, y: 0.3, a: 0.7, sp: 0.22, ph: 3.1 }, { h: 310, y: 0.24, a: 0.5, sp: 0.31, ph: 4.4 }];
    return {
      step() {},
      draw(g) { const fade = Math.min(1, e.t / 1.5) * (e.t > FX_DURATION - 1.5 ? Math.max(0, (FX_DURATION - e.t) / 1.5) : 1);
        g.fillStyle = '#fff'; for (const s of stars) { g.globalAlpha = fade * (0.3 + 0.7 * Math.abs(Math.sin(e.t * 1.1 + s.k))); g.beginPath(); g.arc(s.x * e.w, s.y * e.h, s.s, 0, TAU); g.fill(); } g.globalAlpha = 1;
        g.globalCompositeOperation = 'lighter'; const step = Math.max(8, Math.round(e.w / 90));
        for (const b of bands) { for (let x = 0; x <= e.w; x += step) { const u = x / e.w, wave = Math.sin(u * 5 + e.t * b.sp * 2 + b.ph) * 0.07 + Math.sin(u * 11 - e.t * b.sp * 3 + b.ph) * 0.03, top = (b.y + wave) * e.h, hgt = e.h * (0.28 + 0.1 * Math.sin(u * 7 + e.t * b.sp + b.ph));
          const gr = g.createLinearGradient(0, top, 0, top + hgt); gr.addColorStop(0, hsl(b.h, 100, 60, 0)); gr.addColorStop(0.25, hsl(b.h, 100, 62, 0.5 * b.a * fade)); gr.addColorStop(1, hsl(b.h + 40, 100, 50, 0)); g.fillStyle = gr; g.fillRect(x - step * 0.25, top, step * 1.5, hgt); } }
        g.globalCompositeOperation = 'source-over'; },
      count: () => (e.t < FX_DURATION ? 1 : 0),
    };
  },
  rgb(e) {
    const p1 = new Pool<P>(700, mk), rings = new Pool<P>(24, mk); let fired = 0; const waves = [0.05, 0.9, 1.7, 2.6];
    const boom = (cx: number, cy: number, n: number, hue0: number) => { for (let i = 0; i < n; i++) p1.add((p) => { const a = (i / n) * TAU + e.rng() * 0.05, v = 140 + e.rng() * 520; Object.assign(p, { x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.6 + e.rng() * 1.2, age: 0, s: 2.5 + e.rng() * 3.5, h: hue0 + (i / n) * 360 }); }); rings.add((r) => Object.assign(r, { x: cx, y: cy, life: 1.8, age: 0, s: 0, vr: 620, h: hue0 })); };
    return {
      step(dt) { while (fired < waves.length && e.t >= waves[fired]) { boom(e.w / 2 + (fired ? (e.rng() - 0.5) * e.w * 0.5 : 0), e.h * (fired ? 0.3 + e.rng() * 0.3 : 0.45), fired ? 220 : 360, fired * 70); fired++; }
        advance(p1, dt, e, { drag: 1.1, g: 90 }); for (const r of rings.items) if (r.on) { r.age += dt; r.s += r.vr * dt; r.vr *= 1 - dt * 1.4; if (r.age >= r.life) r.on = false; } },
      draw(g) { g.globalCompositeOperation = 'lighter';
        for (const r of rings.items) { if (!r.on) continue; const k = 1 - r.age / r.life; const gr = g.createRadialGradient(r.x, r.y, Math.max(0, r.s - 50), r.x, r.y, r.s + 6); gr.addColorStop(0, 'rgba(0,0,0,0)'); for (let i = 0; i <= 6; i++) gr.addColorStop(0.1 + i * 0.14, hsl(r.h + i * 60, 100, 55, 0.55 * k)); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(r.x, r.y, r.s + 8, 0, TAU); g.fill(); }
        for (const p of p1.items) { if (!p.on) continue; const k = 1 - p.age / p.life; g.strokeStyle = hsl(p.h + p.age * 140, 100, 60, k); g.lineWidth = p.s * (0.4 + k * 0.7); g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045); g.stroke(); g.fillStyle = hsl(p.h + p.age * 140, 100, 80, k); g.beginPath(); g.arc(p.x, p.y, p.s * 0.6 * k + 0.5, 0, TAU); g.fill(); }
        g.globalCompositeOperation = 'source-over'; },
      count: () => p1.live + rings.live,
    };
  },
};

/** Efectos que sabe dibujar el motor (las pruebas comprueban que coinciden con el catálogo). */
export const FX_KINDS = Object.keys(FX) as WinFxKind[];

/** Los efectos de luz (se dibujan sumando brillo) se ven poco sobre un fondo claro: al fondo se les pone un velo oscuro que entra y sale suavemente. */
const VEIL: Partial<Record<WinFxKind, number>> = { fireworks: 0.5, neon: 0.5, rgb: 0.55, lightning: 0.4, meteors: 0.55, aurora: 0.6, flames: 0.3, diamonds: 0.22 };
export const veilAlpha = (kind: WinFxKind, t: number, duration = FX_DURATION) => (VEIL[kind] ?? 0) * Math.min(1, t / 0.8) * (t < duration ? 1 : Math.max(0, 1 - (t - duration) / 1.5));

/** Opacidad del lienzo al final: lo que aún no terminó de caer o subir se desvanece en 2 s (de duración + 1,5 s a duración + 3,5 s) y no desaparece de golpe. */
export const fxFade = (t: number, duration = FX_DURATION) => Math.min(1, Math.max(0, 1 - (t - (duration + 1.5)) / 2));

/** Un efecto en marcha sobre un canvas. `step`/`draw` se pueden llamar a mano (pruebas); `start`/`stop` lo animan con requestAnimationFrame. */
export class VictoryFx {
  private fx: Effect; env: FxEnv; private raf = 0; private ctx: Ctx | null = null; private last = 0; private dpr = 1; finished = false;
  constructor(private canvas: HTMLCanvasElement | null, readonly kind: WinFxKind, private o: { duration?: number; loop?: boolean; seed?: number; width?: number; height?: number } = {}) {
    const rng = o.seed !== undefined ? mulberry32(o.seed) : Math.random;
    this.env = { w: o.width ?? 800, h: o.height ?? 600, rng, t: 0, k: sizeFactor(o.width ?? 800, o.height ?? 600) };
    this.fx = FX[kind](this.env);
    if (canvas) { this.ctx = canvas.getContext('2d'); this.resize(); }
  }
  get duration() { return this.o.duration ?? FX_DURATION; }
  resize() {
    if (!this.canvas) return; const r = this.canvas.getBoundingClientRect(); const w = Math.max(1, Math.round(r.width || this.canvas.clientWidth || 800)), h = Math.max(1, Math.round(r.height || this.canvas.clientHeight || 600));
    this.dpr = Math.min(window.devicePixelRatio || 1, w * h > 1_200_000 ? 1.25 : 2); this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr); this.env.w = w; this.env.h = h; this.env.k = sizeFactor(w, h);
  }
  /** Avanza la simulación `dt` segundos (en pasos pequeños para que no se salten partículas). */
  step(dt: number) {
    let left = Math.min(dt, 0.25); while (left > 1e-6) { const d = Math.min(left, 1 / 30); this.env.t += d; this.fx.step(d, this.env); left -= d; }
    if (this.env.t >= this.duration) { if (this.o.loop) this.reset(); else if (this.fx.count() === 0 || this.env.t >= this.duration + 4) this.finished = true; }
  }
  reset() { this.env.t = 0; this.fx = FX[this.kind](this.env); this.finished = false; if (this.canvas) this.canvas.style.opacity = ''; }
  count() { return this.fx.count(); }
  draw(g: Ctx | null = this.ctx) { if (!g) return; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.env.w, this.env.h); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.shadowBlur = 0;
    const fade = fxFade(this.env.t, this.duration); if (this.canvas) this.canvas.style.opacity = fade < 1 ? String(fade) : '';
    const v = veilAlpha(this.kind, this.env.t, this.duration); if (v > 0.004) { g.fillStyle = `rgba(6,10,28,${v})`; g.fillRect(0, 0, this.env.w, this.env.h); }
    this.fx.draw(g, this.env); }
  start(onDone?: () => void) {
    this.stop(); this.last = 0;
    const loop = (now: number) => { const dt = this.last ? (now - this.last) / 1000 : 1 / 60; this.last = now; this.step(dt); this.draw(); if (this.finished) { this.raf = 0; this.ctx?.clearRect(0, 0, this.env.w, this.env.h); onDone?.(); return; } this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
}
