// Las 14 canciones originales (compuestas aquí; no hay muestras ni material con derechos de autor). Cada una es un arreglo corto de ~8 s:
// batería + bajo + armonía + melodía propios de su género, programados por pasos de semicorchea y generados con instrumentos.ts.
import { Biquad, clamp, newMix, reverb, echo, wow, SR, type Buf, type Mix } from './dsp';
import * as I from './instruments';

export const SONG_TARGET_SECONDS = 8;
/** Volumen medio al que se normalizan todas las canciones (RMS), para que ninguna suene mucho más fuerte que otra. */
export const TARGET_RMS = 0.2;
export interface Ctx { m: Mix; bpm: number; spb: number; s16: number; bar: number; bars: number; swing: number; /** instante (s) de un paso */ t(bar: number, step: number): number }
interface Def {
  bpm: number; seed: number; swing?: number;
  /** cantidad de reverberación (0–1) y tamaño de sala */ wet?: number; room?: number;
  /** saturación del bus musical */ drive?: number; echo?: [number, number, number]; wow?: [number, number];
  /** "sidechain": los instrumentos bajan de volumen con cada bombo (profundidad 0–1) */ duck?: number;
  build(c: Ctx): void; end?(c: Ctx, t: number): void;
}
const MIN7 = [0, 3, 7, 10], MAJ7 = [0, 4, 7, 11], DOM7 = [0, 4, 7, 10], MIN = [0, 3, 7], MAJ = [0, 4, 7];
const ch = (root: number, type: number[]) => type.map((n) => root + n);
/** Recorre un patrón de 16 pasos por compás (`.` = silencio). Un arreglo de patrones se reparte por compás. */
function grid(c: Ctx, pats: string | string[], f: (t: number, k: string, bar: number, step: number) => void) {
  const list = Array.isArray(pats) ? pats : [pats];
  for (let b = 0; b < c.bars; b++) { const p = list[b % list.length]; for (let s = 0; s < 16; s++) { const k = p[s]; if (k && k !== '.' && k !== ' ') f(c.t(b, s), k, b, s); } }
}
const vel = (k: string) => (k === 'X' ? 1 : k === 'x' ? 0.75 : k === 'g' ? 0.35 : 0.6);

const SONGS: Record<string, Def> = {
  /* ───── RAP ───── */
  rs_boombap: {
    bpm: 90, seed: 11, swing: 0.2, wet: 0.35, room: 0.7, wow: [0.5, 0.35],
    build(c) {
      const prog = [ch(57, MIN7), ch(50, MIN7), ch(57, MIN7), ch(52, DOM7)], roots = [33, 38, 33, 28];
      grid(c, ['X.....x.x.x.....', 'X.....x.x.....x.'], (t, k) => I.kick(c.m, t, vel(k), { f0: 130, f1: 50, tau: 0.14 }));
      grid(c, '....X.......X..g', (t, k) => I.snare(c.m, t, vel(k), { tone: 175, len: 0.13 }));
      grid(c, 'x.g.x.g.x.g.x.go', (t, k) => I.hat(c.m, t, k === 'o' ? 0.6 : vel(k) * 0.8, k === 'o'));
      grid(c, ['X.....x.x.x.....', 'X.....x.x.....x.'], (t, _k, b) => I.sawBass(c.m, t, c.s16 * 3, roots[b % 4], 0.95, { cut: 400, res: 1, pw: 0 }));
      grid(c, ['X.....x...x.....', 'X.......x.....x.'], (t, k, b) => prog[b % 4].forEach((n, i) => I.piano(c.m, t + i * 0.012, c.s16 * (k === 'X' ? 5 : 2.5), n, vel(k) * 0.8, { lp: 2600 })));
      grid(c, ['.............x.x', '..........x.x...'], (t, _k, b) => I.piano(c.m, t, c.s16 * 1.8, [76, 74, 72, 69][b % 4] + 12 - 12, 0.55, { lp: 3000 }));
      I.vinyl(c.m, 0.07);
    },
    end(c, t) { I.kick(c.m, t, 1); ch(57, MIN7).forEach((n) => I.piano(c.m, t, 1.2, n, 0.7, { lp: 2600 })); },
  },
  rs_oldschool: {
    bpm: 100, seed: 23, swing: 0, wet: 0.3, room: 0.6,
    build(c) {
      grid(c, 'X.....x...x.....', (t, k) => I.kick(c.m, t, vel(k), { f0: 160, f1: 55, tau: 0.1, click: 0.4 }));
      grid(c, '....X.......X...', (t) => I.clap(c.m, t, 0.95));
      grid(c, 'x.xxx.xxx.xxx.xx', (t, k, _b, s) => I.hat(c.m, t, s % 4 === 0 ? 0.9 : 0.5));
      grid(c, '......o.......o.', (t) => I.hat(c.m, t, 0.7, true));
      const bass = [31, 31, 34, 36, 34, 31]; const st = [0, 3, 6, 8, 10, 13]; const bchord = [ch(55, MIN), ch(55, MIN), ch(60, MIN), ch(55, MIN)];
      for (let b = 0; b < c.bars; b++) { st.forEach((s, i) => I.sawBass(c.m, c.t(b, s), c.s16 * 1.6, bass[i] + (b === 2 && i > 2 ? 5 : 0), 0.9, { pw: 0.3, cut: 1800, res: 2.4, sub: false })); [0, 6, 10].forEach((s) => bchord[b % 4].forEach((n) => I.sawLead(c.m, c.t(b, s), 0.11, n + 12, 0.45, { c0: 4500, c1: 900, cdec: 0.05, detune: 0.01, voices: 2, rel: 0.04 }))); }
      I.tom(c.m, c.t(1, 14), 0.9, 150); I.tom(c.m, c.t(1, 15), 0.9, 110); I.scratch(c.m, c.t(c.bars - 1, 12), 0.3, 0.9);
      grid(c, '..............x.', (t) => I.cowbell(c.m, t, 0.35, 540));
    },
    end(c, t) { I.kick(c.m, t, 1); I.clap(c.m, t, 1); ch(55, MIN).forEach((n) => I.sawLead(c.m, t, 0.5, n + 12, 0.55, { c0: 3500, c1: 800, voices: 2 })); },
  },
  rs_trap: {
    bpm: 140, seed: 37, swing: 0, wet: 0.35, room: 0.8, drive: 1.1,
    build(c) {
      const A = [[0, 77], [3, 80], [6, 84], [8, 80], [10, 77], [12, 75]], B = [[0, 77], [3, 80], [6, 87], [8, 84], [11, 80], [14, 75]];
      for (let b = 0; b < c.bars; b++) (b % 2 ? B : A).forEach(([s, n]) => I.bell(c.m, c.t(b, s), 0.5, n, 0.9));
      grid(c, ['X..x......x..x..', 'X..x......x.x...'], (t, k) => I.kick(c.m, t, vel(k), { f0: 120, f1: 44, tau: 0.16 }));
      grid(c, '........X.......', (t) => { I.snare(c.m, t, 0.9, { tone: 200, len: 0.1 }); I.clap(c.m, t, 0.8); });
      const hats = ['x.xxx.xxx.xxx.x.', 'x.x.xxx.x.xxxxxx', 'x.xxx.x.xxx.x.x.', 'x.x.x.xxx.x.xxxx'];
      grid(c, hats, (t, _k, b, s) => { I.hat(c.m, t, s % 4 === 0 ? 0.9 : 0.55); if (b % 4 === 1 && s === 14) { I.hat(c.m, t + c.s16 / 2, 0.5); } });
      for (let b = 0; b < c.bars; b++) { // 808: sigue al bombo y se desliza
        I.bass808(c.m, c.t(b, 0), c.s16 * 6, 29, 1, { drive: 2, tau: 0.5 }); I.bass808(c.m, c.t(b, 3), c.s16 * 3, 29, 0.9, { drive: 2 });
        I.bass808(c.m, c.t(b, 10), c.s16 * 4, b % 2 ? 32 : 27, 0.95, { slide: 25, drive: 2 }); I.bass808(c.m, c.t(b, b % 2 ? 12 : 14), c.s16 * 2, 25, 0.9, { drive: 2 });
      }
      for (let k = 0; k < 8; k++) I.hat(c.m, c.t(2, 12) + k * (c.s16 / 2), 0.35 + k * 0.07); // redoble de hi-hats
    },
    end(c, t) { I.kick(c.m, t, 1); I.bass808(c.m, t, 0.8, 29, 1, { drive: 2 }); I.bell(c.m, t, 0.8, 77, 1); },
  },

  /* ───── PHONK ───── */
  rs_phonk1: {
    bpm: 136, seed: 41, wet: 0.45, room: 0.9, drive: 1.5, echo: [0.33, 0.35, 0.25],
    build(c) {
      const pads = [ch(50, MIN), ch(46, MAJ), ch(55, MIN), ch(57, MAJ)], bellN = [86, 0, 0, 84, 0, 0, 81, 0, 0, 0, 82, 0, 0, 0, 0, 0];
      for (let b = 0; b < c.bars; b++) pads[b % 4].forEach((n) => I.pad(c.m, c.t(b, 0), c.bar * 0.98, n, 0.9, { cut: 900, atk: 0.4 }));
      const cow: Record<number, number> = { 0: 587, 3: 587, 6: 698, 8: 587, 11: 523, 14: 698 };
      for (let b = 0; b < c.bars; b++) Object.entries(cow).forEach(([s, f]) => I.cowbell(c.m, c.t(b, +s), 0.8, f * (b % 4 === 3 && +s > 8 ? 1.1225 : 1), { drive: 2.2 }));
      grid(c, ['X.....x..x......', 'X.....x..x....x.'], (t, k) => I.kick(c.m, t, vel(k), { f0: 170, f1: 42, tau: 0.17, drive: 2.5 }));
      grid(c, '....x.......X...', (t) => { I.clap(c.m, t, 0.9); I.snare(c.m, t, 0.5); });
      grid(c, 'x.xxx.xxx.xxx.xx', (t, _k, _b, s) => I.hat(c.m, t, s % 4 === 0 ? 0.8 : 0.45));
      for (let b = 0; b < c.bars; b++) { I.bass808(c.m, c.t(b, 0), c.s16 * 7, [26, 22, 31, 33][b % 4], 1, { drive: 3.2, tau: 0.7 }); I.bass808(c.m, c.t(b, 9), c.s16 * 5, [26, 22, 31, 33][b % 4] + 3, 0.95, { slide: [26, 22, 31, 33][b % 4], drive: 3.2 }); }
      bellN.forEach((n, s) => { if (n && c.bars > 1) I.bell(c.m, c.t(1, s), 0.6, n, 0.55); });
      I.riser(c.m, c.t(c.bars - 1, 8), c.bar / 2, 0.6);
    },
    end(c, t) { I.kick(c.m, t, 1, { drive: 2.5 }); I.bass808(c.m, t, 1, 26, 1, { drive: 3 }); I.cowbell(c.m, t, 0.9, 587, { drive: 2.2 }); },
  },
  rs_phonk2: {
    bpm: 142, seed: 43, wet: 0.35, room: 0.8, drive: 1.9,
    build(c) {
      const pads = [ch(52, MIN), ch(48, MAJ), ch(50, MAJ), ch(47, MAJ)], fr = [659, 784, 659, 494];
      for (let b = 0; b < c.bars; b++) pads[b % 4].forEach((n) => I.pad(c.m, c.t(b, 0), c.bar, n, 0.7, { cut: 1500, atk: 0.2 }));
      grid(c, 'x.xx.xx.x.xx.xx.', (t, _k, b, s) => I.cowbell(c.m, t, s % 4 === 0 ? 0.9 : 0.6, fr[(s >> 2) % 4] * (b % 2 ? 1.122 : 1), { drive: 2.6, tau: 0.1 }));
      grid(c, 'X...x...X..x....', (t, k) => I.kick(c.m, t, vel(k), { f0: 190, f1: 46, tau: 0.15, drive: 3 }));
      grid(c, '....X.......X...', (t) => { I.clap(c.m, t, 1); I.snare(c.m, t, 0.7, { len: 0.08 }); });
      grid(c, 'xxxxxxxxxxxxxxxx', (t, _k, _b, s) => I.hat(c.m, t, s % 2 ? 0.35 : 0.7));
      for (let b = 0; b < c.bars; b++) { const r = [28, 24, 26, 23][b % 4]; I.bass808(c.m, c.t(b, 0), c.s16 * 6, r, 1, { drive: 3.5, tau: 0.4 }); I.bass808(c.m, c.t(b, 6), c.s16 * 5, r + 5, 0.9, { slide: r, drive: 3.5 }); I.bass808(c.m, c.t(b, 12), c.s16 * 3, r, 0.9, { drive: 3.5 }); }
      I.riser(c.m, c.t(0, 0), c.bar, 0.7); I.crash(c.m, c.t(1, 0), 1);
    },
    end(c, t) { I.crash(c.m, t, 1, 1.2); I.kick(c.m, t, 1, { drive: 3 }); I.bass808(c.m, t, 1, 28, 1, { drive: 3.5 }); },
  },

  /* ───── CORRIDO / REGIONAL MEXICANO ───── */
  rs_corrido: {
    bpm: 118, seed: 51, wet: 0.25, room: 0.55,
    build(c) {
      const root = [43, 48, 50, 43], fifth = [50, 43, 45, 50], chords = [[55, 59, 62, 67], [60, 64, 67, 72], [57, 62, 66, 69], [55, 59, 62, 67]];
      const mel = [[[0, 71, 2], [2, 74, 2], [4, 79, 2], [6, 76, 2], [8, 74, 4], [12, 71, 2], [14, 74, 2]], [[0, 72, 2], [2, 76, 2], [4, 79, 2], [6, 76, 2], [8, 72, 4], [12, 76, 2], [14, 79, 2]], [[0, 74, 2], [2, 78, 2], [4, 81, 2], [6, 78, 2], [8, 74, 4], [12, 76, 2], [14, 78, 2]], [[0, 79, 3], [3, 74, 1], [4, 71, 2], [6, 74, 2], [8, 67, 6], [14, 71, 2]]];
      for (let b = 0; b < c.bars; b++) {
        I.pluck(c.m, c.t(b, 0), 0.3, root[b % 4], 1, { bright: 0.25, decay: 0.994, gain: 1.6 }); I.pluck(c.m, c.t(b, 8), 0.3, fifth[b % 4], 0.95, { bright: 0.25, decay: 0.994, gain: 1.6 });
        [4, 12].forEach((s) => I.strum(c.m, c.t(b, s), chords[b % 4], 0.9, { up: s === 12, bright: 0.8 })); [6, 14].forEach((s) => I.strum(c.m, c.t(b, s), chords[b % 4], 0.5, { up: true, dur: 0.15 }));
        mel[b % 4].forEach(([s, n, len]) => I.accordion(c.m, c.t(b, s), c.s16 * len * 0.92, n, 0.9));
      }
      grid(c, 'x.......x.......', (t) => I.kick(c.m, t, 0.65, { f0: 110, f1: 55, tau: 0.1 }));
      grid(c, '....x.......x...', (t) => I.snare(c.m, t, 0.55, { hp: 2500, len: 0.07 }));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => I.hat(c.m, t, s % 4 === 0 ? 0.5 : 0.3));
    },
    end(c, t) { I.kick(c.m, t, 0.9); I.strum(c.m, t, [55, 59, 62, 67, 71], 1, { dur: 1 }); I.accordion(c.m, t, 0.8, 79, 0.9); I.pluck(c.m, t, 0.8, 43, 1, { bright: 0.25, gain: 1.6 }); },
  },
  rs_tumbado: {
    bpm: 96, seed: 53, swing: 0.05, wet: 0.35, room: 0.75, drive: 1.1,
    build(c) {
      const ch5 = [[45, 52, 57, 60, 64], [41, 48, 53, 57, 60], [48, 55, 60, 64, 67], [43, 50, 55, 59, 62]], roots = [33, 29, 36, 31], order = [0, 2, 3, 2, 4, 3, 2, 3];
      for (let b = 0; b < c.bars; b++) {
        order.forEach((k, i) => I.pluck(c.m, c.t(b, i * 2), 0.5, ch5[b % 4][k], i === 0 ? 1 : 0.7, { bright: 0.55, decay: 0.9965, gain: 1.15, send: 0.22 }));
        I.bass808(c.m, c.t(b, 0), c.bar * 0.95, roots[b % 4], 0.9, { drive: 1.3, tau: 1.4 });
      }
      const lead = [[0, 76], [3, 72], [4, 74], [6, 72], [8, 69], [11, 72], [12, 74], [14, 76]], lead2 = [[0, 79], [2, 76], [4, 74], [6, 72], [8, 74], [10, 72], [12, 69], [14, 67]];
      for (let b = 1; b < c.bars; b++) (b % 2 ? lead : lead2).forEach(([s, n]) => I.pluck(c.m, c.t(b, s), 0.4, n + 0, 0.85, { bright: 0.9, decay: 0.9975, gain: 1.2, send: 0.3 }));
      grid(c, 'X.....x...x.....', (t, k) => I.kick(c.m, t, vel(k) * 0.8, { f0: 110, f1: 48, tau: 0.14 }));
      grid(c, '........X.......', (t) => { I.clap(c.m, t, 0.85); I.snare(c.m, t, 0.4); });
      grid(c, 'x.x.x.x.x.x.xxxx', (t, _k, _b, s) => I.hat(c.m, t, s % 4 === 0 ? 0.65 : 0.38));
    },
    end(c, t) { I.pluck(c.m, t, 1.2, 45, 1, { gain: 1.2 }); I.pluck(c.m, t + 0.02, 1.2, 57, 0.9, { gain: 1.2 }); I.pluck(c.m, t + 0.04, 1.2, 64, 0.9, { gain: 1.2 }); I.bass808(c.m, t, 1.4, 33, 1, { drive: 1.4 }); },
  },
  rs_banda: {
    bpm: 104, seed: 59, wet: 0.35, room: 0.7,
    build(c) {
      const r = [36, 41, 43, 36], f5 = [43, 48, 50, 43], stab = [[60, 64, 67, 72], [60, 65, 69, 72], [59, 62, 67, 71], [60, 64, 67, 72]];
      const mel = [[[0, 76, 2], [2, 79, 2], [4, 76, 2], [6, 74, 2], [8, 72, 4], [12, 74, 2], [14, 76, 2]], [[0, 77, 2], [2, 81, 2], [4, 77, 2], [6, 76, 2], [8, 77, 4], [12, 76, 2], [14, 74, 2]], [[0, 74, 2], [2, 79, 2], [4, 74, 2], [6, 71, 2], [8, 74, 4], [12, 76, 2], [14, 79, 2]], [[0, 76, 4], [4, 74, 2], [6, 72, 2], [8, 72, 6], [14, 0, 2]]];
      for (let b = 0; b < c.bars; b++) {
        I.tuba(c.m, c.t(b, 0), c.s16 * 3, r[b % 4], 1); I.tuba(c.m, c.t(b, 8), c.s16 * 3, f5[b % 4], 0.95); I.tuba(c.m, c.t(b, 4), c.s16 * 1.5, r[b % 4] + 12, 0.5); I.tuba(c.m, c.t(b, 12), c.s16 * 1.5, f5[b % 4] - 0, 0.5);
        [2, 6, 10, 14].forEach((s) => stab[b % 4].forEach((n) => I.brass(c.m, c.t(b, s), c.s16 * 1.5, n, 0.55, { vib: 0 })));
        mel[b % 4].forEach(([s, n, len]) => n && I.brass(c.m, c.t(b, s), c.s16 * len * 0.9, n + 12 - 12, 0.9, { vib: 1.2 }));
      }
      grid(c, 'X.......x.......', (t, k) => I.kick(c.m, t, vel(k), { f0: 120, f1: 60, tau: 0.1 }));
      grid(c, '....x.......x...', (t) => I.snare(c.m, t, 0.7, { hp: 2000, len: 0.09 }));
      for (let k = 0; k < 4; k++) I.snare(c.m, c.t(c.bars - 1, 12) + k * c.s16, 0.35 + k * 0.18, { hp: 2200, len: 0.05 }); // redoble
      I.crash(c.m, c.t(0, 0), 0.8); if (c.bars > 2) I.crash(c.m, c.t(2, 0), 0.7);
    },
    end(c, t) { I.crash(c.m, t, 1); I.kick(c.m, t, 1); I.tuba(c.m, t, 0.5, 36, 1); stabEnd(c, t); },
  },
  rs_mariachi: {
    bpm: 108, seed: 61, wet: 0.4, room: 0.8,
    build(c) {
      const root = [38, 43, 45, 38], fifth = [45, 50, 52, 45], vih = [[62, 66, 69, 74], [59, 62, 67, 71], [61, 64, 69, 73], [62, 66, 69, 74]];
      const mel = [[[0, 74, 2], [2, 78, 2], [4, 81, 4], [8, 78, 2], [10, 76, 2], [12, 74, 4]], [[0, 79, 2], [2, 78, 2], [4, 76, 4], [8, 74, 2], [10, 76, 2], [12, 79, 4]], [[0, 81, 2], [2, 80, 2], [4, 78, 4], [8, 76, 2], [10, 78, 2], [12, 80, 4]], [[0, 78, 2], [2, 76, 2], [4, 74, 4], [8, 78, 2], [10, 81, 2], [12, 86, 4]]];
      [62, 66, 69, 74, 78, 81].forEach((n, i) => { I.brass(c.m, c.t(0, i * 1.34), c.s16 * 1.2, n, 0.8, { vib: 0 }); I.brass(c.m, c.t(0, i * 1.34), c.s16 * 1.2, n - 4 + (i % 2 ? 1 : 0), 0.6, { vib: 0 }); });
      for (let b = 0; b < c.bars; b++) {
        [0, 8].forEach((s) => I.pluck(c.m, c.t(b, s), 0.35, root[b % 4], 1, { bright: 0.3, decay: 0.995, gain: 1.7 })); [4, 12].forEach((s) => I.pluck(c.m, c.t(b, s), 0.3, fifth[b % 4], 0.9, { bright: 0.3, decay: 0.995, gain: 1.7 }));
        [2, 6, 10, 14].forEach((s) => I.strum(c.m, c.t(b, s), vih[b % 4], s % 8 === 6 ? 0.9 : 0.65, { up: s % 8 !== 6, dur: 0.18, bright: 0.85 }));
        if (b > 0) mel[b % 4].forEach(([s, n, len]) => { I.brass(c.m, c.t(b, s), c.s16 * len * 0.9, n, 0.8, { vib: 1.4 }); I.brass(c.m, c.t(b, s), c.s16 * len * 0.9, n - 4, 0.65, { vib: 1.4 }); });
      }
    },
    end(c, t) { [74, 78, 81].forEach((n) => I.brass(c.m, t, 0.9, n, 0.9)); I.strum(c.m, t, [62, 66, 69, 74], 1, { dur: 1 }); I.pluck(c.m, t, 0.8, 38, 1, { gain: 1.7 }); },
  },

  /* ───── URBANO / TROPICAL ───── */
  rs_reggaeton: {
    bpm: 94, seed: 67, wet: 0.3, room: 0.6, drive: 1.2,
    build(c) {
      const pr = [ch(57, MIN), ch(53, MAJ), ch(55, MAJ), ch(57, MIN)], roots = [33, 29, 31, 33];
      grid(c, 'X...x...x...x...', (t, k) => I.kick(c.m, t, vel(k), { f0: 130, f1: 48, tau: 0.13 }));
      grid(c, '...x..x....x..x.', (t, _k, _b, s) => { I.snare(c.m, t, s === 6 || s === 14 ? 0.95 : 0.8, { tone: 230, len: 0.085, hp: 1800 }); if (s === 6 || s === 14) I.clap(c.m, t, 0.45); });
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => I.hat(c.m, t, s % 4 === 0 ? 0.7 : 0.4));
      for (let b = 0; b < c.bars; b++) {
        [0, 3, 6, 8, 11, 14].forEach((s, i) => I.bass808(c.m, c.t(b, s), c.s16 * (s === 6 || s === 14 ? 2 : 2.6), roots[b % 4] + (i === 2 || i === 5 ? 7 : 0), 0.95, { drive: 1.5, tau: 0.25 }));
        [0, 3, 6, 8, 11, 14].forEach((s, i) => pr[b % 4].forEach((n, k) => k !== 1 || i % 2 === 0 ? I.sawLead(c.m, c.t(b, s), c.s16 * 1.2, n + 12, 0.45, { c0: 3800, c1: 900, cdec: 0.06, voices: 2, rel: 0.05, send: 0.2 }) : 0));
        const m = [[0, 81], [3, 84], [6, 88], [8, 86], [11, 84], [14, 81]]; if (b > 0) m.forEach(([s, n]) => I.sawLead(c.m, c.t(b, s), c.s16 * 1.7, n - 12 + 12, 0.5, { c0: 5000, c1: 1800, voices: 3, vib: 0.01, rel: 0.1, send: 0.25 }));
      }
    },
    end(c, t) { I.kick(c.m, t, 1); I.bass808(c.m, t, 0.8, 33, 1, { drive: 1.5 }); ch(69, MIN).forEach((n) => I.sawLead(c.m, t, 0.5, n, 0.5, { c0: 3500, c1: 1200 })); },
  },
  rs_cumbia: {
    bpm: 92, seed: 71, swing: 0.08, wet: 0.25, room: 0.55,
    build(c) {
      const bass = [[0, 33, 3], [6, 40, 2], [8, 33, 3], [12, 40, 2], [14, 36, 2]], ch2 = [ch(57, MIN), ch(50, MIN), ch(52, MAJ), ch(57, MIN)];
      const mel = [[[0, 76, 2], [2, 79, 2], [4, 81, 2], [6, 79, 2], [8, 76, 4], [12, 74, 2], [14, 76, 2]], [[0, 77, 2], [2, 81, 2], [4, 84, 2], [6, 81, 2], [8, 77, 4], [12, 76, 2], [14, 74, 2]], [[0, 80, 2], [2, 83, 2], [4, 84, 2], [6, 83, 2], [8, 80, 4], [12, 76, 2], [14, 80, 2]], [[0, 81, 4], [4, 79, 2], [6, 76, 2], [8, 76, 6], [14, 0, 2]]];
      for (let b = 0; b < c.bars; b++) {
        bass.forEach(([s, n, len]) => I.pluck(c.m, c.t(b, s), c.s16 * len, n + 12 - 12, 1, { bright: 0.3, decay: 0.996, gain: 1.7 }));
        [2, 6, 10, 14].forEach((s) => ch2[b % 4].forEach((n) => I.sawLead(c.m, c.t(b, s), c.s16 * 1.1, n + 12, 0.4, { c0: 2600, c1: 1000, cdec: 0.05, voices: 2, rel: 0.04 })));
        mel[b % 4].forEach(([s, n, len]) => n && I.accordion(c.m, c.t(b, s), c.s16 * len * 0.9, n - 12 + 12, 0.85));
      }
      grid(c, 'X.......x.......', (t) => I.kick(c.m, t, 0.8, { f0: 110, f1: 52, tau: 0.11 }));
      grid(c, '....g.......g...', (t) => I.snare(c.m, t, 0.5, { hp: 2800, len: 0.06 }));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => I.guiro(c.m, t, s % 4 === 0 ? 0.95 : 0.6, s % 4 === 0));
      grid(c, '....x.x.....x.x.', (t, _k, _b, s) => I.conga(c.m, t, 0.8, s === 4 || s === 12 ? 300 : 210));
    },
    end(c, t) { I.kick(c.m, t, 0.9); I.conga(c.m, t, 1, 210); I.accordion(c.m, t, 0.7, 81, 0.9); I.pluck(c.m, t, 0.7, 45, 1, { gain: 1.7 }); },
  },

  /* ───── ELECTRÓNICA / CHILL ───── */
  rs_synthwave: {
    bpm: 112, seed: 73, wet: 0.45, room: 0.9, echo: [0.536, 0.4, 0.3],
    build(c) {
      const pr = [ch(57, MIN), ch(53, MAJ), ch(60, MAJ), ch(55, MAJ)], roots = [33, 29, 36, 31], idx = [0, 1, 2, 3, 2, 1, 2, 1];
      for (let b = 0; b < c.bars; b++) {
        pr[b % 4].forEach((n) => I.pad(c.m, c.t(b, 0), c.bar, n, 0.6, { cut: 1400, atk: 0.3 }));
        const tones = [...pr[b % 4], pr[b % 4][0] + 12];
        for (let s = 0; s < 16; s++) I.sawLead(c.m, c.t(b, s), c.s16 * 0.9, tones[idx[s % 8]] + 12, s % 4 === 0 ? 0.6 : 0.42, { c0: 5200, c1: 1500, cdec: 0.08, voices: 2, detune: 0.008, rel: 0.05, send: 0.2 });
        for (let s = 0; s < 16; s += 2) I.sawBass(c.m, c.t(b, s), c.s16 * 1.7, roots[b % 4], 0.8, { cut: 700, res: 1.4 });
      }
      grid(c, 'X...x...X...x...', (t, k) => I.kick(c.m, t, vel(k) * 0.9, { f0: 120, f1: 52, tau: 0.12 }));
      grid(c, '....X.......X...', (t) => { I.snare(c.m, t, 1, { tone: 210, len: 0.16, hp: 1000 }); I.clap(c.m, t, 0.4); });
      grid(c, '..o...o...o...o.', (t) => I.hat(c.m, t, 0.65, true)); grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => I.hat(c.m, t, s % 4 === 0 ? 0.5 : 0.3));
      [12, 13, 14, 15].forEach((s, i) => I.tom(c.m, c.t(c.bars - 1, s), 0.85, 170 - i * 22));
    },
    end(c, t) { I.kick(c.m, t, 1); I.crash(c.m, t, 0.8); ch(57, MIN).forEach((n) => I.pad(c.m, t, 1, n + 12, 0.9, { cut: 2500, atk: 0.02 })); },
  },
  rs_lofi: {
    bpm: 78, seed: 79, swing: 0.28, wet: 0.45, room: 0.8, wow: [0.9, 0.45], echo: [0.46, 0.3, 0.22],
    build(c) {
      const pr = [[50, 53, 57, 60, 64], [43, 50, 53, 59, 64], [48, 55, 59, 62, 64], [41, 48, 52, 57, 64]], roots = [38, 31, 36, 29];
      for (let b = 0; b < c.bars; b++) {
        [[0, 3.6], [6, 1.6], [10, 2.2]].forEach(([s, len], j) => pr[b % 4].forEach((n, i) => I.epiano(c.m, c.t(b, s) + i * 0.014, c.s16 * len, n, j === 0 ? 0.95 : 0.65)));
        I.bass808(c.m, c.t(b, 0), c.s16 * 5, roots[b % 4], 0.8, { drive: 0.9, tau: 0.5 }); I.bass808(c.m, c.t(b, 10), c.s16 * 3, roots[b % 4] + (b % 2 ? 7 : 0), 0.7, { drive: 0.9, tau: 0.3 });
        if (b % 2) [[12, 81], [14, 79]].forEach(([s, n]) => I.epiano(c.m, c.t(b, s), c.s16 * 1.8, n - 12, 0.6));
      }
      grid(c, 'X.....x...x.....', (t, k) => I.kick(c.m, t, vel(k) * 0.65, { f0: 100, f1: 50, tau: 0.12, click: 0.1 }));
      grid(c, '....x.......x...', (t) => I.snare(c.m, t, 0.5, { tone: 170, len: 0.1, hp: 900 }));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => I.hat(c.m, t, s % 4 === 0 ? 0.42 : 0.24));
      I.vinyl(c.m, 0.13);
    },
    end(c, t) { pr0().forEach((n, i) => I.epiano(c.m, t + i * 0.02, 1.8, n, 0.9)); I.kick(c.m, t, 0.6); },
  },
  rs_edm: {
    bpm: 128, seed: 83, wet: 0.35, room: 0.8, duck: 0.72,
    build(c) {
      const pr = [ch(57, MIN), ch(53, MAJ), ch(55, MAJ), ch(60, MAJ)], roots = [33, 29, 31, 36];
      I.riser(c.m, c.t(0, 0), c.bar, 1);
      [0, 8, 10, 12, 13, 14, 15].forEach((s, i, a) => I.snare(c.m, c.t(0, s), 0.35 + (i / a.length) * 0.65, { tone: 220, len: 0.07, hp: 1800 }));
      for (let k = 0; k < 8; k++) I.sawLead(c.m, c.t(0, 8) + k * (c.s16 * 1), c.s16 * 0.8, 57 + k * 2 + 12, 0.35 + k * 0.05, { c0: 3000 + k * 400, c1: 1500, voices: 3, rel: 0.03, send: 0.2 });
      I.crash(c.m, c.t(1, 0), 1);
      for (let b = 1; b < c.bars; b++) {
        [0, 6, 10].forEach((s, j) => pr[b % 4].forEach((n) => I.sawLead(c.m, c.t(b, s), c.s16 * (j === 0 ? 5 : 2.2), n + 12, 0.5, { c0: 4500, c1: 2600, cdec: 0.2, voices: 5, detune: 0.012, atk: 0.004, rel: 0.06, send: 0.2 })));
        [2, 6, 10, 14].forEach((s) => I.sawBass(c.m, c.t(b, s), c.s16 * 1.8, roots[b % 4], 0.95, { cut: 1100, res: 1.8 }));
        const lead = [[0, 81], [3, 84], [6, 88], [8, 86], [11, 84], [14, 81]]; if (b > 1) lead.forEach(([s, n]) => I.sawLead(c.m, c.t(b, s), c.s16 * 2, n, 0.5, { c0: 6000, c1: 2800, voices: 5, detune: 0.014, rel: 0.1, send: 0.25 }));
      }
      for (let b = 1; b < c.bars; b++) { for (let s = 0; s < 16; s += 4) I.kick(c.m, c.t(b, s), 1, { f0: 140, f1: 46, tau: 0.13, drive: 1.3 }); [4, 12].forEach((s) => I.clap(c.m, c.t(b, s), 0.9)); [2, 6, 10, 14].forEach((s) => I.hat(c.m, c.t(b, s), 0.7, true)); for (let s = 0; s < 16; s += 2) I.hat(c.m, c.t(b, s), 0.4); }
    },
    end(c, t) { I.kick(c.m, t, 1); I.crash(c.m, t, 1, 1.4); ch(57, MIN).forEach((n) => I.sawLead(c.m, t, 0.8, n + 12, 0.7, { c0: 5000, c1: 2500, voices: 5, detune: 0.012 })); },
  },
};
// Pequeños apoyos para los finales (acordes que se repiten)
function stabEnd(c: Ctx, t: number) { [60, 64, 67, 72].forEach((n) => I.brass(c.m, t, 0.6, n, 0.7, { vib: 0 })); }
function pr0() { return [50, 53, 57, 60, 64]; }

export const SONG_IDS = Object.keys(SONGS);
export const hasSong = (id: string) => id in SONGS;
export const songBpm = (id: string) => SONGS[id]?.bpm ?? 0;

/** Genera la canción completa (mono, `SR` Hz). Devuelve `null` si el id no existe. Es determinista: siempre suena igual. */
export function renderSong(id: string): Buf | null {
  const d = SONGS[id]; if (!d) return null;
  const spb = 60 / d.bpm, bar = spb * 4, bars = clamp(Math.round(SONG_TARGET_SECONDS / bar), 2, 5), tail = 1.1, endT = bars * bar;
  const m = newMix(endT + tail, d.seed);
  const c: Ctx = { m, bpm: d.bpm, spb, s16: spb / 4, bar, bars, swing: d.swing ?? 0, t: (b, s) => b * bar + s * (spb / 4) + (s % 2 ? (d.swing ?? 0) * (spb / 4) : 0) };
  d.build(c); d.end?.(c, endT);

  // "sidechain": cada bombo baja el volumen de la música y la deja volver
  let duck: Float32Array | null = null;
  if (d.duck) { duck = new Float32Array(m.n).fill(1); for (let b = 1; b < bars; b++) for (let s = 0; s < 16; s += 4) { const s0 = Math.round(c.t(b, s) * SR); for (let i = 0; i < SR * 0.22 && s0 + i < m.n; i++) duck[s0 + i] = Math.min(duck[s0 + i], 1 - d.duck * Math.exp(-i / (SR * 0.075))); } }
  // saturación suave del bus de música
  const drive = d.drive ?? 1; let music = m.music;
  if (drive > 1.05) { music = new Float32Array(m.n); for (let i = 0; i < m.n; i++) music[i] = Math.tanh(m.music[i] * drive) / Math.sqrt(drive); }
  if (d.echo) echo(music, d.echo[0], d.echo[1], d.echo[2]);
  const rev = reverb(m.wet, d.room ?? 0.8, 0.35), wet = d.wet ?? 0.4;
  let out: Buf = new Float32Array(m.n);
  for (let i = 0; i < m.n; i++) out[i] = m.drums[i] + music[i] * (duck ? duck[i] : 1) + rev[i] * wet * 1.6;
  if (d.wow) out = wow(out, d.wow[0], d.wow[1]);
  // quitar componente continua, saturar suave, igualar el volumen entre canciones (RMS) y limitar los picos
  const hp = new Biquad('hp', 28, 0.7), hp2 = new Biquad('hp', 28, 0.7);
  for (let i = 0; i < out.length; i++) out[i] = hp2.p(Math.tanh(hp.p(out[i]) * 1.2));
  let sum = 0; for (let i = 0; i < out.length; i++) sum += out[i] * out[i];
  const rms = Math.sqrt(sum / out.length) || 1, g = TARGET_RMS / rms, fadeOut = Math.round(SR * 0.5), fadeIn = Math.round(SR * 0.004); let peak = 0;
  for (let i = 0; i < out.length; i++) { let k = g; if (i < fadeIn) k *= i / fadeIn; const r = out.length - i; if (r < fadeOut) k *= Math.sin((r / fadeOut) * Math.PI * 0.5); const x = out[i] * k; out[i] = x / Math.pow(1 + Math.pow(Math.abs(x), 4), 0.25); peak = Math.max(peak, Math.abs(out[i])); }
  if (peak > 0.97) { const k = 0.97 / peak; for (let i = 0; i < out.length; i++) out[i] *= k; }
  return out;
}
