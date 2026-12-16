// Síntesis de audio en JavaScript puro (sin WebAudio ni archivos): osciladores, filtros, reverberación y mezcla.
// Todo se calcula en un arreglo Float32Array, así las canciones se pueden generar y analizar también fuera del navegador (pruebas).
export const SR = 22050;
export const TAU = Math.PI * 2;
export type Buf = Float32Array;

export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Generador pseudoaleatorio con semilla: las canciones suenan igual cada vez que se generan. */
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Corrección PolyBLEP: quita el "aliasing" (zumbido metálico) de las ondas con saltos. */
const blep = (t: number, dt: number) => { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; };
export type Wave = 'sine' | 'saw' | 'square' | 'tri' | 'pulse';
export class Osc {
  ph: number;
  constructor(public type: Wave = 'sine', phase = 0) { this.ph = phase; }
  next(f: number, pw = 0.5): number {
    const dt = f / SR; let y: number; const p = this.ph;
    switch (this.type) {
      case 'sine': y = Math.sin(TAU * p); break;
      case 'saw': y = 2 * p - 1 - blep(p, dt); break;
      case 'square': y = (p < 0.5 ? 1 : -1) + blep(p, dt) - blep((p + 0.5) % 1, dt); break;
      case 'pulse': y = (p < pw ? 1 : -1) + blep(p, dt) - blep((p + 1 - pw) % 1, dt); break;
      default: y = 1 - 4 * Math.abs(p - 0.5); break;
    }
    this.ph += dt; if (this.ph >= 1) this.ph -= 1; return y;
  }
}

/** Filtro bicuadrático (RBJ). Los coeficientes se pueden recalcular con `set` para barridos de frecuencia. */
export class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0; private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  constructor(public type: 'lp' | 'hp' | 'bp' = 'lp', fc = 1000, q = 0.707) { this.set(fc, q); }
  set(fc: number, q = 0.707) {
    const f = clamp(fc, 20, SR * 0.45), w = (TAU * f) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q); let b0: number, b1: number, b2: number;
    if (this.type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; } else if (this.type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; } else { b0 = al; b1 = 0; b2 = -al; }
    const a0 = 1 + al; this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = (-2 * c) / a0; this.a2 = (1 - al) / a0;
  }
  p(x: number) { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}
export class OnePole {
  private y = 0; private a: number;
  constructor(fc: number) { this.a = 1 - Math.exp((-TAU * fc) / SR); }
  lp(x: number) { this.y += this.a * (x - this.y); return this.y; }
  hp(x: number) { return x - this.lp(x); }
}

/* ───────── Mezcla ───────── */
export interface Mix { drums: Buf; music: Buf; wet: Buf; n: number; r: () => number; duck: Float32Array | null }
export const newMix = (seconds: number, seed: number): Mix => { const n = Math.ceil(seconds * SR); return { drums: new Float32Array(n), music: new Float32Array(n), wet: new Float32Array(n), n, r: rng(seed), duck: null }; };
export interface VoiceOpt { bus?: 'drums' | 'music'; send?: number; gain?: number }
/** Escribe una voz en la mezcla: `gen(t, i)` devuelve cada muestra (t = segundos desde el inicio de la nota). */
export function voice(m: Mix, t0: number, len: number, gen: (t: number, i: number) => number, o: VoiceOpt = {}) {
  const s0 = Math.round(t0 * SR), n = Math.min(Math.ceil(len * SR), m.n - s0); if (n <= 0 || s0 < 0) return;
  const dst = o.bus === 'drums' ? m.drums : m.music, g = o.gain ?? 1, send = o.send ?? 0;
  for (let i = 0; i < n; i++) { const y = gen(i / SR, i) * g; if (y !== y) continue; dst[s0 + i] += y; if (send) m.wet[s0 + i] += y * send; }
}

/** Reverberación tipo Schroeder (4 peines + 2 pasa-todo), aplicada a todo el arreglo. */
export function reverb(src: Buf, room = 0.8, damp = 0.35): Buf {
  const out = new Float32Array(src.length);
  const combs = [0.0297, 0.0371, 0.0411, 0.0437].map((d) => ({ b: new Float32Array(Math.round(d * SR)), i: 0, lp: 0 }));
  const aps = [0.005, 0.0017].map((d) => ({ b: new Float32Array(Math.round(d * SR)), i: 0 }));
  for (let n = 0; n < src.length; n++) {
    let s = 0; const x = src[n] * 0.25;
    for (const c of combs) { const y = c.b[c.i]; c.lp = y * (1 - damp) + c.lp * damp; c.b[c.i] = x + c.lp * room; c.i = (c.i + 1) % c.b.length; s += y; }
    for (const a of aps) { const y = a.b[a.i]; const z = s + y * 0.5; a.b[a.i] = z; s = y - z * 0.5; a.i = (a.i + 1) % a.b.length; }
    out[n] = s;
  }
  return out;
}
/** Eco con realimentación (en el sitio). */
export function echo(buf: Buf, secs: number, fb: number, mixAmt: number, tone = 0.45) {
  const d = Math.max(1, Math.round(secs * SR)), line = new Float32Array(d); let i = 0, lp = 0;
  for (let n = 0; n < buf.length; n++) { const y = line[i]; lp = y * (1 - tone) + lp * tone; line[i] = buf[n] + lp * fb; i = (i + 1) % d; buf[n] += y * mixAmt; }
}
/** "Wow": variación lenta de velocidad, como un casete viejo (re-muestrea con interpolación lineal). */
export function wow(buf: Buf, depth: number, hz: number): Buf {
  const out = new Float32Array(buf.length);
  for (let n = 0; n < buf.length; n++) { const p = n + Math.sin((TAU * hz * n) / SR) * depth * SR * 0.004; const i = Math.floor(p), f = p - i; out[n] = (buf[i] ?? 0) * (1 - f) + (buf[i + 1] ?? 0) * f; }
  return out;
}
