// Batería e instrumentos sintetizados (todo original, sin muestras). Cada función escribe una nota en la mezcla.
import { Biquad, OnePole, Osc, SR, TAU, clamp, lerp, mtof, voice, type Mix, type VoiceOpt } from './dsp';

const exp = Math.exp, sin = Math.sin, tanh = Math.tanh;
const D = { bus: 'drums' } as const;

/* ───────── Batería ───────── */
export function kick(m: Mix, t: number, v = 1, o: { f0?: number; f1?: number; tau?: number; click?: number; drive?: number } = {}) {
  const f0 = o.f0 ?? 150, f1 = o.f1 ?? 48, tau = o.tau ?? 0.12, click = o.click ?? 0.3, drive = o.drive ?? 1; let ph = 0;
  voice(m, t, 0.5, (tt) => { ph += (TAU * (f1 + (f0 - f1) * exp(-tt / 0.03))) / SR; return tanh(drive * (sin(ph) * exp(-tt / tau) + (m.r() * 2 - 1) * click * exp(-tt / 0.004))); }, { ...D, gain: 0.95 * v });
}
export function snare(m: Mix, t: number, v = 1, o: { tone?: number; len?: number; hp?: number } = {}) {
  const hp = new Biquad('hp', o.hp ?? 1300, 0.8), tone = o.tone ?? 190, len = o.len ?? 0.11; let ph = 0;
  voice(m, t, len * 4, (tt) => { ph += (TAU * (tone + 50 * exp(-tt / 0.02))) / SR; return hp.p(m.r() * 2 - 1) * exp(-tt / len) * 0.75 + sin(ph) * exp(-tt / 0.055) * 0.55; }, { ...D, gain: 0.8 * v, send: 0.12 });
}
export function clap(m: Mix, t: number, v = 1) {
  const bp = new Biquad('bp', 1500, 1.1);
  voice(m, t, 0.4, (tt) => { const burst = tt < 0.012 ? 1 : tt < 0.024 ? 0.8 : tt < 0.036 ? 0.7 : 0; const tail = exp(-(tt - 0.036) / 0.09) * (tt >= 0.036 ? 0.7 : 0); return bp.p(m.r() * 2 - 1) * (burst + tail) * 1.6; }, { ...D, gain: 0.7 * v, send: 0.22 });
}
export function hat(m: Mix, t: number, v = 1, open = false) {
  let prev = 0; const tau = open ? 0.13 : 0.028;
  voice(m, t, tau * 5, (tt) => { const n = m.r() * 2 - 1; const y = n - prev * 0.85; prev = n; return y * exp(-tt / tau); }, { ...D, gain: (open ? 0.3 : 0.38) * v });
}
export function conga(m: Mix, t: number, v = 1, f = 220) {
  let ph = 0; voice(m, t, 0.3, (tt) => { ph += (TAU * (f + f * 0.5 * exp(-tt / 0.012))) / SR; return sin(ph) * exp(-tt / 0.09) + (m.r() * 2 - 1) * exp(-tt / 0.005) * 0.3; }, { ...D, gain: 0.7 * v, send: 0.08 });
}
export function tom(m: Mix, t: number, v = 1, f = 120) {
  let ph = 0; voice(m, t, 0.5, (tt) => { ph += (TAU * (f + f * 0.8 * exp(-tt / 0.04))) / SR; return sin(ph) * exp(-tt / 0.16); }, { ...D, gain: 0.8 * v, send: 0.15 });
}
export function cowbell(m: Mix, t: number, v = 1, f = 587, o: { tau?: number; drive?: number } = {}) {
  const a = new Osc('square'), b = new Osc('square'), bp = new Biquad('bp', f * 2.2, 1.6), tau = o.tau ?? 0.16;
  voice(m, t, tau * 6, (tt) => tanh((o.drive ?? 1) * bp.p(a.next(f) + b.next(f * 1.4983))) * exp(-tt / tau) * 1.4, { bus: 'music', gain: 0.55 * v, send: 0.08 });
}
export function guiro(m: Mix, t: number, v = 1, long = false) {
  const bp = new Biquad('bp', 3200, 2.2), n = long ? 0.11 : 0.045;
  voice(m, t, n * 2, (tt) => bp.p(m.r() * 2 - 1) * (0.5 + 0.5 * sin(tt * 2 * Math.PI * 160)) * exp(-tt / (n * 0.7)), { ...D, gain: 0.7 * v });
}
export function crash(m: Mix, t: number, v = 1, len = 1.1) { let prev = 0; voice(m, t, len, (tt) => { const n = m.r() * 2 - 1; const y = n - prev * 0.8; prev = n; return y * exp(-tt / (len * 0.28)); }, { ...D, gain: 0.34 * v, send: 0.2 }); }
export function riser(m: Mix, t: number, len: number, v = 1) { const bp = new Biquad('bp', 500, 1.2); let k = 0; voice(m, t, len, (tt, i) => { if ((i & 31) === 0) { k = tt / len; bp.set(300 + 6000 * k * k, 1.4); } return bp.p(m.r() * 2 - 1) * (0.1 + 1.6 * (tt / len) ** 2); }, { ...D, gain: 0.5 * v, send: 0.15 }); }
export function scratch(m: Mix, t: number, len = 0.28, v = 1) { const bp = new Biquad('bp', 1500, 3); voice(m, t, len, (tt, i) => { if ((i & 15) === 0) bp.set(900 + 1700 * Math.abs(sin((tt / len) * Math.PI * 3)), 3); return bp.p(m.r() * 2 - 1) * sin((tt / len) * Math.PI) * 2.2; }, { ...D, gain: 0.5 * v }); }

/* ───────── Bajos ───────── */
/** Bajo 808: seno con caída de tono, cola larga y saturación. `slide` = nota MIDI a la que se desliza al final. */
export function bass808(m: Mix, t: number, dur: number, midi: number, v = 1, o: { slide?: number; drive?: number; tau?: number } = {}) {
  const f = mtof(midi), f2 = o.slide !== undefined ? mtof(o.slide) : f, drive = o.drive ?? 1.6, tau = o.tau ?? dur * 0.7; let ph = 0;
  voice(m, t, dur + 0.15, (tt) => { const k = o.slide !== undefined ? clamp((tt - dur * 0.45) / (dur * 0.5), 0, 1) : 0; const fr = lerp(f, f2, k * k) * (1 + 0.9 * exp(-tt / 0.02)); ph += (TAU * fr) / SR; const env = Math.min(1, tt / 0.004) * exp(-tt / tau) * (tt > dur ? exp(-(tt - dur) / 0.04) : 1); return tanh(drive * sin(ph)) * env; }, { bus: 'music', gain: 0.9 * v });
}
export function sawBass(m: Mix, t: number, dur: number, midi: number, v = 1, o: { cut?: number; res?: number; sub?: boolean; pw?: number } = {}) {
  const f = mtof(midi), a = new Osc(o.pw ? 'pulse' : 'saw'), s = new Osc('sine'), lp = new Biquad('lp', 300, o.res ?? 1.6), cut = o.cut ?? 900;
  voice(m, t, dur + 0.08, (tt, i) => { if ((i & 15) === 0) lp.set(150 + cut * exp(-tt / 0.09), o.res ?? 1.6); const env = Math.min(1, tt / 0.004) * (tt > dur ? exp(-(tt - dur) / 0.03) : 1); return (lp.p(a.next(f, o.pw)) * 0.8 + (o.sub === false ? 0 : s.next(f) * 0.6)) * env; }, { bus: 'music', gain: 0.7 * v });
}
export function tuba(m: Mix, t: number, dur: number, midi: number, v = 1) {
  const f = mtof(midi), a = new Osc('saw'), b = new Osc('square'), lp = new Biquad('lp', 420, 0.9);
  voice(m, t, dur + 0.05, (tt) => { const env = Math.min(1, tt / 0.012) * exp(-tt / (dur * 1.1)) * (tt > dur ? exp(-(tt - dur) / 0.03) : 1); return lp.p(a.next(f) * 0.7 + b.next(f * 0.5) * 0.5) * env * 1.8; }, { bus: 'music', gain: 0.85 * v, send: 0.05 });
}

/* ───────── Instrumentos melódicos ───────── */
/** Cuerda pulsada (Karplus-Strong): guitarra, vihuela, guitarrón, requinto. */
export function pluck(m: Mix, t: number, dur: number, midi: number, v = 1, o: { bright?: number; decay?: number; bend?: number; send?: number; gain?: number } = {}) {
  const f = mtof(midi), N = Math.max(2, Math.round(SR / f)), buf = new Float32Array(N), bright = o.bright ?? 0.5, decay = o.decay ?? 0.996; const lp = new OnePole(900 + bright * 5000);
  for (let i = 0; i < N; i++) buf[i] = lp.lp(m.r() * 2 - 1) * 2; let p = 0, last = 0;
  voice(m, t, Math.max(dur, 0.2) + 0.5, (tt) => { const y = buf[p], nxt = buf[(p + 1) % N]; const nv = (y + nxt) * 0.5 * decay; buf[p] = nv; p = (p + 1) % N; last = last * 0.55 + y * 0.45; return last * (tt > dur ? exp(-(tt - dur) / 0.15) : 1); }, { bus: 'music', gain: (o.gain ?? 1.1) * v, send: o.send ?? 0.15 });
}
export function strum(m: Mix, t: number, midis: number[], v = 1, o: { gap?: number; up?: boolean; dur?: number; bright?: number } = {}) {
  const list = o.up ? [...midis].reverse() : midis; list.forEach((n, i) => pluck(m, t + i * (o.gap ?? 0.012), o.dur ?? 0.35, n, v * (0.8 + 0.2 * (i / list.length)), { bright: o.bright ?? 0.7, decay: 0.993, gain: 0.7 }));
}
/** Piano eléctrico (FM): acordes suaves de lo-fi. */
export function epiano(m: Mix, t: number, dur: number, midi: number, v = 1, o: { send?: number } = {}) {
  const f = mtof(midi), c = new Osc('sine'), mo = new Osc('sine'), tine = new Osc('sine');
  voice(m, t, dur + 0.5, (tt) => { const idx = 1.2 * exp(-tt / 0.35) + 0.25; const mod = mo.next(f) * idx; const y = sin(TAU * c.ph + mod); c.ph += f / SR; if (c.ph >= 1) c.ph -= 1; return (y * 0.9 + tine.next(f * 14) * exp(-tt / 0.03) * 0.25) * Math.min(1, tt / 0.004) * exp(-tt / 1.1) * (tt > dur ? exp(-(tt - dur) / 0.25) : 1); }, { bus: 'music', gain: 0.32 * v, send: o.send ?? 0.25 });
}
/** Piano acústico simple (armónicos con caída distinta) para el boom bap. */
export function piano(m: Mix, t: number, dur: number, midi: number, v = 1, o: { lp?: number } = {}) {
  const f = mtof(midi), parts = [1, 2, 3, 4, 5, 6].map((h) => ({ o: new Osc('sine'), h, a: 1 / h ** 1.15, tau: 1.4 / h ** 0.8 })), lp = new Biquad('lp', o.lp ?? 3800, 0.7);
  voice(m, t, dur + 0.6, (tt) => { let s = 0; for (const p of parts) s += p.o.next(f * p.h * (1 + 0.0004 * p.h * p.h)) * p.a * exp(-tt / p.tau); s += (m.r() * 2 - 1) * exp(-tt / 0.006) * 0.3; return lp.p(s) * Math.min(1, tt / 0.003) * (tt > dur ? exp(-(tt - dur) / 0.2) : 1); }, { bus: 'music', gain: 0.3 * v, send: 0.18 });
}
/** Sintetizador con dientes de sierra desafinados y filtro con envolvente: líder, arpegio, bajo, acordes. */
export function sawLead(m: Mix, t: number, dur: number, midi: number, v = 1, o: { detune?: number; c0?: number; c1?: number; cdec?: number; atk?: number; rel?: number; vib?: number; voices?: number; send?: number; res?: number; gain?: number } = {}) {
  const f = mtof(midi), nv = o.voices ?? 3, det = o.detune ?? 0.006, oscs = Array.from({ length: nv }, () => new Osc('saw', m.r())), lp = new Biquad('lp', o.c1 ?? 1500, o.res ?? 1), atk = o.atk ?? 0.005, rel = o.rel ?? 0.1;
  voice(m, t, dur + rel * 4, (tt, i) => { if ((i & 15) === 0) lp.set((o.c1 ?? 1500) + ((o.c0 ?? 4000) - (o.c1 ?? 1500)) * exp(-tt / (o.cdec ?? 0.12)), o.res ?? 1); const vb = 1 + (o.vib ? sin(TAU * 5.5 * tt) * o.vib * Math.min(1, tt / 0.25) : 0); let s = 0; for (let k = 0; k < nv; k++) s += oscs[k].next(f * vb * (1 + (k - (nv - 1) / 2) * det)); return lp.p(s / nv) * Math.min(1, tt / atk) * (tt > dur ? exp(-(tt - dur) / rel) : 1); }, { bus: 'music', gain: (o.gain ?? 0.55) * v, send: o.send ?? 0.15 });
}
export function pad(m: Mix, t: number, dur: number, midi: number, v = 1, o: { cut?: number; atk?: number } = {}) {
  const f = mtof(midi), oscs = [new Osc('saw', 0.1), new Osc('saw', 0.5), new Osc('saw', 0.8)], lp = new Biquad('lp', o.cut ?? 1200, 0.8), atk = o.atk ?? 0.5;
  voice(m, t, dur + 0.8, (tt) => { const s = oscs[0].next(f * 0.997) + oscs[1].next(f) + oscs[2].next(f * 1.003); return lp.p(s / 3) * Math.min(1, tt / atk) * (tt > dur ? exp(-(tt - dur) / 0.3) : 1); }, { bus: 'music', gain: 0.4 * v, send: 0.4 });
}
/** Acordeón (lengüetas desafinadas + temblor + formantes). */
export function accordion(m: Mix, t: number, dur: number, midi: number, v = 1) {
  const f = mtof(midi), a = new Osc('saw'), b = new Osc('saw', 0.3), c = new Osc('pulse', 0.6), f1 = new Biquad('bp', 900, 1.1), f2 = new Biquad('bp', 2100, 1.4);
  voice(m, t, dur + 0.08, (tt) => { const trem = 1 + 0.22 * sin(TAU * 6 * tt); const s = a.next(f) + b.next(f * 1.0045) * 0.8 + c.next(f * 2 * 0.998, 0.3) * 0.5; return (f1.p(s) * 0.9 + f2.p(s) * 0.5 + s * 0.12) * trem * Math.min(1, tt / 0.012) * (tt > dur ? exp(-(tt - dur) / 0.04) : 1); }, { bus: 'music', gain: 0.48 * v, send: 0.12 });
}
/** Trompeta / metales: ataque con soplido, vibrato tardío y brillo que sube. */
export function brass(m: Mix, t: number, dur: number, midi: number, v = 1, o: { vib?: number; send?: number } = {}) {
  const f = mtof(midi), a = new Osc('saw'), b = new Osc('saw', 0.4), lp = new Biquad('lp', 600, 1.2);
  voice(m, t, dur + 0.08, (tt, i) => { if ((i & 15) === 0) lp.set(500 + 2600 * (1 - exp(-tt / 0.07)), 1.2); const vb = 1 + 0.006 * sin(TAU * 5.3 * tt) * (o.vib ?? 1) * clamp((tt - 0.15) / 0.25, 0, 1); const y = lp.p(a.next(f * vb) + b.next(f * vb * 1.003)) + (m.r() * 2 - 1) * 0.05 * exp(-tt / 0.05); return y * Math.min(1, tt / 0.02) * (tt > dur ? exp(-(tt - dur) / 0.05) : 1); }, { bus: 'music', gain: 0.4 * v, send: o.send ?? 0.14 });
}
/** Campana / caja de música (FM inarmónica): melodía del trap. */
export function bell(m: Mix, t: number, dur: number, midi: number, v = 1) {
  const f = mtof(midi), c = new Osc('sine'), mo = new Osc('sine');
  voice(m, t, dur + 0.6, (tt) => { const mod = mo.next(f * 3.5) * 2.2 * exp(-tt / 0.25); const y = sin(TAU * c.ph + mod); c.ph += f / SR; if (c.ph >= 1) c.ph -= 1; return y * exp(-tt / 0.55) * Math.min(1, tt / 0.002); }, { bus: 'music', gain: 0.32 * v, send: 0.3 });
}
/** Ruido de vinilo (crepitar) sobre toda la pista. */
export function vinyl(m: Mix, amt = 0.05) {
  const hp = new OnePole(900); let pop = 0;
  for (let i = 0; i < m.n; i++) { if (m.r() < 0.0006) pop = (m.r() * 2 - 1) * 0.9; pop *= 0.7; const hiss = hp.hp(m.r() * 2 - 1) * 0.12; m.music[i] += (pop + hiss) * amt; }
}
