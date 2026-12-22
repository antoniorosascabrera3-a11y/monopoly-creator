// Instrumentos del segundo paquete de canciones (rock, jazz, latinos, electrónica, 8 bits y orquesta). Todo sintetizado, sin muestras.
import { Biquad, Osc, SR, TAU, clamp, mtof, voice, type Mix } from './dsp';

const exp = Math.exp, sin = Math.sin, tanh = Math.tanh;
const D = { bus: 'drums' } as const;
const MU = { bus: 'music' } as const;

/* ───────── Percusión ───────── */
/** Platillo ride: ruido agudo + parciales inarmónicos con cola larga. */
export function ride(m: Mix, t: number, v = 1, tau = 0.22) {
  const ratios = [1, 1.45, 1.93, 2.51, 3.37], oscs = ratios.map((_, i) => new Osc('square', i * 0.17)), hp = new Biquad('hp', 5200, 0.7); let prev = 0;
  voice(m, t, tau * 5, (tt) => { let s = 0; for (let i = 0; i < oscs.length; i++) s += oscs[i].next(420 * ratios[i]); const n = m.r() * 2 - 1; const y = n - prev * 0.8; prev = n; return hp.p(s * 0.16 + y * 0.5) * exp(-tt / tau) * Math.min(1, tt / 0.001); }, { ...D, gain: 0.45 * v, send: 0.1 });
}
/** Golpe de aro (la caja tocada de lado). */
export function rim(m: Mix, t: number, v = 1) {
  const bp = new Biquad('bp', 2200, 3); let ph = 0;
  voice(m, t, 0.12, (tt) => { ph += (TAU * (1700 + 400 * exp(-tt / 0.004))) / SR; return (bp.p(m.r() * 2 - 1) * 0.7 + sin(ph) * 0.6) * exp(-tt / 0.012); }, { ...D, gain: 0.7 * v, send: 0.1 });
}
/** Maracas / shaker. */
export function shaker(m: Mix, t: number, v = 1, len = 0.05) {
  const hp = new Biquad('hp', 6500, 0.8);
  voice(m, t, len * 5, (tt) => hp.p(m.r() * 2 - 1) * Math.min(1, tt / 0.007) * exp(-tt / len), { ...D, gain: 0.34 * v });
}
/** Claves de madera. */
export function claves(m: Mix, t: number, v = 1) {
  let ph = 0; voice(m, t, 0.18, (tt) => { ph += (TAU * 2400) / SR; return sin(ph) * exp(-tt / 0.025) * Math.min(1, tt / 0.0008); }, { ...D, gain: 0.5 * v, send: 0.06 });
}
/** Timbal grave tipo taiko (parche grande con cola larga). */
export function taiko(m: Mix, t: number, v = 1, f = 62) {
  let ph = 0; voice(m, t, 1.2, (tt) => { ph += (TAU * (f + f * 0.9 * exp(-tt / 0.05))) / SR; return (sin(ph) * exp(-tt / 0.32) + (m.r() * 2 - 1) * exp(-tt / 0.012) * 0.35) * Math.min(1, tt / 0.001); }, { ...D, gain: 0.95 * v, send: 0.3 });
}
/** Bombo 8 bits: triángulo con caída de tono. */
export function chipKick(m: Mix, t: number, v = 1) {
  let ph = 0; voice(m, t, 0.2, (tt) => { ph += (TAU * (46 + 120 * exp(-tt / 0.025))) / SR; const x = (ph / TAU) % 1; return (1 - 4 * Math.abs(x - 0.5)) * exp(-tt / 0.07); }, { ...D, gain: 0.62 * v });
}
/** Ruido 8 bits (retenido por tramos, como un generador de ruido de consola): caja si `len` es largo, hi-hat si es corto. */
export function chipNoise(m: Mix, t: number, v = 1, len = 0.05, div = 6) {
  let cur = 0; voice(m, t, len * 3, (tt, i) => { if (i % div === 0) cur = m.r() > 0.5 ? 1 : -1; return cur * exp(-tt / len) * Math.min(1, tt / 0.0006); }, { ...D, gain: 0.3 * v });
}

/* ───────── Bajos ───────── */
/** Contrabajo: seno + armónico suave, con el "tac" del dedo al inicio. */
export function upright(m: Mix, t: number, dur: number, midi: number, v = 1) {
  const f = mtof(midi), a = new Osc('sine'), b = new Osc('tri'), lp = new Biquad('lp', 750, 0.8);
  voice(m, t, dur + 0.12, (tt) => { const env = Math.min(1, tt / 0.004) * exp(-tt / (dur * 0.9 + 0.1)) * (tt > dur ? exp(-(tt - dur) / 0.04) : 1); const click = (m.r() * 2 - 1) * exp(-tt / 0.006) * 0.3; return lp.p(a.next(f) * 0.9 + b.next(f * 2) * 0.22 + click) * env * 1.5; }, { ...MU, gain: 0.55 * v, send: 0.04 });
}
/** "Reese": tres dientes de sierra desafinados con filtro que se mueve (bajo del drum & bass). */
export function reese(m: Mix, t: number, dur: number, midi: number, v = 1, wob = 2) {
  const f = mtof(midi), a = new Osc('saw'), b = new Osc('saw', 0.3), c = new Osc('saw', 0.6), lp = new Biquad('lp', 500, 1.5);
  voice(m, t, dur + 0.06, (tt, i) => { if ((i & 15) === 0) lp.set(280 + 260 * (0.5 + 0.5 * sin(TAU * wob * tt)), 1.5); const s = a.next(f * 0.994) + b.next(f) + c.next(f * 1.007); return tanh(lp.p(s / 3) * 2.4) * Math.min(1, tt / 0.01) * (tt > dur ? exp(-(tt - dur) / 0.04) : 1); }, { ...MU, gain: 0.75 * v, send: 0.03 });
}
/** Bajo de 8 bits: onda triangular. */
export function chipTri(m: Mix, t: number, dur: number, midi: number, v = 1) {
  const o = new Osc('tri'), f = mtof(midi); voice(m, t, dur + 0.015, (tt) => o.next(f) * Math.min(1, tt / 0.002) * (tt > dur ? exp(-(tt - dur) / 0.008) : 1), { ...MU, gain: 0.4 * v });
}

/* ───────── Guitarras, teclas y cuerdas ───────── */
/** Guitarra eléctrica distorsionada tocando acordes de potencia (`midis` = notas que suenan juntas). `mute` = silenciada con la palma. */
export function distGuitar(m: Mix, t: number, dur: number, midis: number[], v = 1, o: { drive?: number; mute?: boolean; cut?: number; send?: number } = {}) {
  const oscs = midis.flatMap(() => [new Osc('saw', m.r()), new Osc('saw', m.r())]), fs = midis.flatMap((n) => [mtof(n) * 0.998, mtof(n) * 1.003]);
  const lp = new Biquad('lp', o.cut ?? 3200, 0.8), hp = new Biquad('hp', 90, 0.7), drive = o.drive ?? 7, rel = o.mute ? 0.02 : 0.06, len = o.mute ? Math.min(dur, 0.1) : dur;
  voice(m, t, len + rel * 6, (tt) => { let s = 0; for (let i = 0; i < oscs.length; i++) s += oscs[i].next(fs[i]); s /= oscs.length * 0.6; return lp.p(tanh(hp.p(s) * drive)) * Math.min(1, tt / 0.003) * (tt > len ? exp(-(tt - len) / rel) : 1); }, { ...MU, gain: 0.5 * v, send: o.send ?? 0.08 });
}
/** Cuerdas de orquesta: cuatro sierras con vibrato y entrada lenta. */
export function strings(m: Mix, t: number, dur: number, midi: number, v = 1, o: { atk?: number; cut?: number; send?: number } = {}) {
  const f = mtof(midi), det = [0.994, 0.998, 1.002, 1.006], oscs = det.map((_, i) => new Osc('saw', i * 0.23)), lp = new Biquad('lp', o.cut ?? 3200, 0.7), atk = o.atk ?? 0.25;
  voice(m, t, dur + 0.5, (tt) => { const vb = 1 + 0.004 * sin(TAU * 5.1 * tt) * clamp(tt / 0.5, 0, 1); let s = 0; for (let i = 0; i < 4; i++) s += oscs[i].next(f * det[i] * vb); return lp.p(s / 4) * Math.min(1, tt / atk) * (tt > dur ? exp(-(tt - dur) / 0.25) : 1); }, { ...MU, gain: 0.38 * v, send: o.send ?? 0.35 });
}
/** Órgano (barras de armónicos) con un poco de vibrato: reggae y rock. */
export function organ(m: Mix, t: number, dur: number, midi: number, v = 1) {
  const f = mtof(midi), hs = [1, 2, 3, 4, 6], amp = [1, 0.7, 0.5, 0.35, 0.2], oscs = hs.map(() => new Osc('sine'));
  voice(m, t, dur + 0.06, (tt) => { let s = 0; for (let i = 0; i < hs.length; i++) s += oscs[i].next(f * hs[i]) * amp[i]; return (s / 2.6) * Math.min(1, tt / 0.006) * (tt > dur ? exp(-(tt - dur) / 0.02) : 1) * (1 + 0.08 * sin(TAU * 6.5 * tt)); }, { ...MU, gain: 0.5 * v, send: 0.15 });
}
/** Voz de 8 bits: onda de pulso (ciclo de trabajo 12,5 / 25 / 50 %), con vibrato y caída opcionales. */
export function chip(m: Mix, t: number, dur: number, midi: number, v = 1, o: { duty?: number; vib?: number; decay?: number } = {}) {
  const f0 = mtof(midi), os = new Osc('pulse');
  voice(m, t, dur + 0.02, (tt) => os.next(f0 * (o.vib ? 1 + o.vib * sin(TAU * 6 * tt) * clamp(tt / 0.15, 0, 1) : 1), o.duty ?? 0.5) * Math.min(1, tt / 0.002) * (o.decay ? exp(-tt / o.decay) : 1) * (tt > dur ? exp(-(tt - dur) / 0.01) : 1), { ...MU, gain: 0.36 * v });
}
