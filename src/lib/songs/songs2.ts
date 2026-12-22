// Segundo paquete de canciones originales (rock, jazz, latinos, funk, electrónica, 8 bits y orquesta). Igual que las primeras: arreglos de ~8 s
// programados por pasos de semicorchea y sintetizados aquí mismo, sin muestras ni material con derechos de autor.
import { ch, grid, vel, DOM7, MAJ7, MIN7, type Ctx, type Def } from './kit';
import * as I from './instruments';
import * as J from './instruments2';

/** Instante de un compás en pulsos (admite fracciones: el swing del jazz usa tresillos). */
const at = (c: Ctx, bar: number, beats: number) => bar * c.bar + beats * c.spb;
/** Acorde de potencia: fundamental, quinta y octava. */
const pow = (root: number) => [root, root + 7, root + 12];
type Note = readonly [step: number, midi: number, len: number];

export const MORE_SONGS: Record<string, Def> = {
  /* ───── ROCK ───── */
  rs_rock: {
    bpm: 124, seed: 91, wet: 0.3, room: 0.6, drive: 1.3,
    build(c) {
      const roots = [45, 50, 52, 45], lead: Note[][] = [[], [[0, 81, 2], [2, 84, 2], [4, 81, 4]], [[0, 79, 2], [2, 76, 2], [4, 79, 2], [6, 81, 2], [8, 84, 4]], [[0, 88, 2], [2, 84, 2], [4, 81, 3], [8, 79, 2], [10, 76, 2], [12, 81, 4]]];
      grid(c, 'X.x.x.x.X.x.x.xx', (t, k, b) => J.distGuitar(c.m, t, k === 'X' ? c.s16 * 3 : c.s16, pow(roots[b % 4]), k === 'X' ? 1 : 0.7, { mute: k !== 'X', cut: 3000 }));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, b) => I.sawBass(c.m, t, c.s16 * 1.8, roots[b % 4] - 12, 0.9, { cut: 700, res: 1, sub: true }));
      grid(c, 'X.....x.X.x.....', (t, k) => I.kick(c.m, t, vel(k), { f0: 140, f1: 52, tau: 0.12 }));
      grid(c, '....X.......X...', (t) => I.snare(c.m, t, 0.95, { tone: 185, len: 0.12 }));
      grid(c, 'x.x.x.x.x.x.x.xo', (t, k, _b, s) => I.hat(c.m, t, k === 'o' ? 0.7 : s % 4 === 0 ? 0.8 : 0.5, k === 'o'));
      I.crash(c.m, c.t(0, 0), 1); I.crash(c.m, c.t(2, 0), 0.9);
      for (let b = 1; b < c.bars; b++) lead[b % 4].forEach(([s, n, len]) => I.sawLead(c.m, c.t(b, s), c.s16 * len * 0.95, n, 0.55, { voices: 2, detune: 0.004, c0: 4200, c1: 1800, cdec: 0.2, vib: 0.008, send: 0.15 }));
    },
    end(c, t) { I.crash(c.m, t, 1, 1.3); I.kick(c.m, t, 1); J.distGuitar(c.m, t, 1, pow(45), 1, { cut: 3200 }); I.sawBass(c.m, t, 0.9, 33, 1, { cut: 700, sub: true }); },
  },
  rs_punk: {
    bpm: 168, seed: 93, wet: 0.2, room: 0.5, drive: 1.3,
    build(c) {
      const roots = [40, 45, 47, 45, 40];
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, b, s) => J.distGuitar(c.m, t, c.s16 * 1.8, pow(roots[b % 5]), s % 8 === 0 ? 1 : 0.8, { cut: 3600, drive: 8 }));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, b) => I.sawBass(c.m, t, c.s16 * 1.5, roots[b % 5] - 12, 0.85, { cut: 900, pw: 0.4, sub: false }));
      grid(c, 'X.....X.X.X...X.', (t, k) => I.kick(c.m, t, vel(k), { f0: 150, f1: 55, tau: 0.09 }));
      grid(c, '....X.......X...', (t) => I.snare(c.m, t, 1, { tone: 200, len: 0.1, hp: 1800 }));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => I.hat(c.m, t, s % 4 === 0 ? 0.85 : 0.55, s === 14));
      for (let b = 0; b < c.bars; b += 2) I.crash(c.m, c.t(b, 0), 0.8, 0.9);
      [0, 1, 2, 3].forEach((k) => I.tom(c.m, c.t(c.bars - 1, 12 + k), 0.85, [210, 175, 140, 105][k]));
      ([[0, 76, 1], [2, 76, 1], [4, 79, 2], [8, 76, 1], [10, 76, 1], [12, 83, 3]] as Note[]).forEach(([s, n, len]) => I.sawLead(c.m, c.t(2, s), c.s16 * len * 0.9, n, 0.5, { voices: 2, c0: 4500, c1: 2200, cdec: 0.1 }));
    },
    end(c, t) { I.crash(c.m, t, 1, 1.1); I.kick(c.m, t, 1); J.distGuitar(c.m, t, 0.8, pow(40), 1, { cut: 3400, drive: 8 }); },
  },
  rs_metal: {
    bpm: 148, seed: 97, wet: 0.3, room: 0.7, drive: 2.0,
    build(c) {
      const riff = [[0, 40], [1, 40], [3, 40], [4, 40], [6, 41], [7, 40], [8, 40], [9, 40], [11, 40], [12, 43], [13, 42], [14, 41], [15, 40]];
      const harm: Note[] = [[0, 76, 2], [2, 75, 2], [4, 76, 2], [6, 79, 2], [8, 83, 2], [10, 79, 2], [12, 76, 2], [14, 75, 2]];
      for (let b = 0; b < c.bars; b++) riff.forEach(([s, n]) => { J.distGuitar(c.m, c.t(b, s), c.s16, pow(n), 0.95, { mute: true, drive: 12, cut: 2400 }); I.sawBass(c.m, c.t(b, s), c.s16 * 0.9, n - 12, 0.7, { cut: 500, sub: false }); });
      grid(c, ['X.xxX.xxX.xxX.xx', 'XxXxXxXxX.x.X.x.'], (t, k) => I.kick(c.m, t, vel(k), { f0: 120, f1: 50, tau: 0.07, click: 0.45 }));
      grid(c, '....X.......X...', (t) => I.snare(c.m, t, 1, { tone: 215, len: 0.1, hp: 1700 }));
      grid(c, 'x...x...x...x...', (t, _k, _b, s) => J.ride(c.m, t, s === 0 ? 0.9 : 0.6, 0.3));
      I.crash(c.m, c.t(0, 0), 1); I.crash(c.m, c.t(2, 0), 1);
      harm.forEach(([s, n, len]) => I.sawLead(c.m, c.t(c.bars - 1, s), c.s16 * len * 0.9, n, 0.5, { voices: 3, detune: 0.004, c0: 5000, c1: 1800, cdec: 0.15, vib: 0.012, send: 0.2 }));
    },
    end(c, t) { I.crash(c.m, t, 1, 1.4); I.kick(c.m, t, 1); I.kick(c.m, t + 0.07, 0.9); J.distGuitar(c.m, t, 1.2, pow(40), 1, { cut: 2600, drive: 12 }); },
  },

  /* ───── JAZZ ───── */
  rs_jazz: {
    bpm: 132, seed: 101, wet: 0.35, room: 0.7,
    build(c) {
      const walk = [[38, 41, 45, 48], [43, 47, 50, 53], [36, 40, 43, 45], [33, 37, 40, 43]];
      const comp = [[53, 57, 60, 64], [53, 59, 62, 64], [52, 55, 59, 62], [55, 61, 64, 67]];
      const mel: [number, number, number][][] = [
        [[0, 69, 1], [1, 72, 0.667], [1.667, 74, 0.333], [2, 77, 1.5], [3.5, 76, 0.5]], [[0, 74, 1], [1, 71, 1], [2, 67, 1.5], [3.5, 65, 0.5]],
        [[0, 64, 0.667], [0.667, 67, 0.333], [1, 71, 1], [2, 72, 1.5], [3.5, 71, 0.5]], [[0, 69, 1], [1, 73, 1], [2, 76, 1], [3, 73, 0.667]]];
      for (let b = 0; b < c.bars; b++) {
        walk[b % 4].forEach((n, i) => J.upright(c.m, at(c, b, i), c.spb * 0.92, n, 0.95));
        [0, 1, 1 + 2 / 3, 2, 3, 3 + 2 / 3].forEach((x, i) => J.ride(c.m, at(c, b, x), i % 3 === 2 ? 0.45 : 0.85, 0.3));
        [1, 3].forEach((x) => I.hat(c.m, at(c, b, x), 0.45));
        ([[0, 0.9], [1 + 2 / 3, 0.5]] as const).forEach(([x, d]) => comp[b % 4].forEach((n, k) => I.piano(c.m, at(c, b, x) + k * 0.006, c.spb * d, n, 0.9, { lp: 2600 })));
        for (let i = 0; i < 4; i++) I.kick(c.m, at(c, b, i), 0.16, { f0: 90, f1: 50, tau: 0.1, click: 0.05 });
        mel[b % 4].forEach(([x, n, d]) => I.sawLead(c.m, at(c, b, x), c.spb * d * 0.9, n, 0.9, { voices: 2, detune: 0.004, c0: 2600, c1: 1000, cdec: 0.2, atk: 0.03, rel: 0.12, vib: 0.012, send: 0.2 }));
      }
    },
    end(c, t) { [50, 53, 57, 60, 64].forEach((n) => I.piano(c.m, t, 1.2, n, 0.6, { lp: 2400 })); J.ride(c.m, t, 1, 0.8); J.upright(c.m, t, 1.1, 38, 1); },
  },
  rs_bossa: {
    bpm: 120, seed: 103, wet: 0.4, room: 0.75,
    build(c) {
      const chords = [[55, 59, 62, 64], [55, 61, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]], roots = [36, 33, 38, 31], fifths = [43, 40, 45, 38];
      const mel: Note[][] = [[[0, 76, 3], [4, 74, 2], [6, 72, 2], [8, 71, 4], [12, 69, 2]], [[0, 73, 3], [4, 76, 2], [6, 73, 2], [8, 69, 4], [12, 67, 2]], [[0, 74, 3], [4, 72, 2], [6, 69, 2], [8, 65, 4], [12, 69, 2]], [[0, 71, 3], [4, 67, 2], [6, 71, 2], [8, 74, 6]]];
      for (let b = 0; b < c.bars; b++) {
        ([[0, roots, 5], [6, fifths, 2], [8, roots, 5], [14, fifths, 2]] as const).forEach(([s, arr, len]) => J.upright(c.m, c.t(b, s), c.s16 * len, arr[b % 4], 0.8));
        mel[b % 4].forEach(([s, n, len]) => I.epiano(c.m, c.t(b, s), c.s16 * len * 0.9, n, 1.0, { send: 0.3 }));
      }
      grid(c, 'X..x..x...x..x..', (t, k, b) => I.strum(c.m, t, chords[b % 4], vel(k) * 1.7, { gap: 0.01, dur: 0.2, bright: 0.5 }));
      grid(c, 'X..x..x...x..x..', (t, k) => J.rim(c.m, t, vel(k) * 0.8));
      grid(c, 'xxxxxxxxxxxxxxxx', (t, _k, _b, s) => J.shaker(c.m, t, s % 4 === 0 ? 0.8 : 0.4));
      grid(c, 'X.....x.X.....x.', (t, k) => I.kick(c.m, t, vel(k) * 0.35, { f0: 100, f1: 52, tau: 0.1, click: 0.1 }));
    },
    end(c, t) { I.strum(c.m, t, [55, 59, 62, 64, 71], 0.9, { dur: 1.2, bright: 0.35 }); J.upright(c.m, t, 1, 36, 1); },
  },

  /* ───── TROPICAL ───── */
  rs_salsa: {
    bpm: 156, seed: 107, wet: 0.3, room: 0.6,
    build(c) {
      const chords = [[57, 60, 64, 67], [57, 62, 65, 69], [56, 59, 62, 64], [57, 60, 64, 67], [57, 60, 64, 67]], roots = [33, 38, 40, 33, 33], fifths = [40, 45, 47, 40, 40];
      const idx = [0, 2, 1, 3, 2, 1], steps = [0, 3, 6, 8, 11, 14], brassN = [[60, 64, 67, 72], [62, 65, 69, 74], [59, 62, 64, 68], [60, 64, 67, 72], [60, 64, 67, 72]];
      for (let b = 0; b < c.bars; b++) {
        steps.forEach((s, i) => I.piano(c.m, c.t(b, s), c.s16 * 2, chords[b][idx[i]] + (s >= 8 ? 12 : 0), 0.95, { lp: 3600 }));
        [[6, roots[b]], [8, fifths[b]], [12, roots[b]], [14, roots[(b + 1) % 5]]].forEach(([s, n]) => J.upright(c.m, c.t(b, s), c.s16 * 3, n, 0.95));
        (b % 2 ? [4, 8] : [0, 6, 12]).forEach((s) => J.claves(c.m, c.t(b, s), 0.9));
        if (b % 2) [6, 14].forEach((s) => brassN[b].forEach((n) => I.brass(c.m, c.t(b, s), c.s16 * 2, n, 0.75, { vib: 0 })));
      }
      grid(c, 'g.xo.xg.g.xo.xxo', (t, k, _b, s) => I.conga(c.m, t, k === 'g' ? 0.45 : 0.85, k === 'o' ? 235 : k === 'g' ? 310 : 190 + (s % 3) * 8));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => I.cowbell(c.m, t, s % 4 === 0 ? 0.8 : 0.45, 540, { tau: 0.09 }));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => I.conga(c.m, t, 0.4, s % 4 ? 330 : 380));
      grid(c, 'xxxxxxxxxxxxxxxx', (t, _k, _b, s) => J.shaker(c.m, t, s % 2 ? 0.3 : 0.5));
    },
    end(c, t) { [57, 60, 64, 67, 72].forEach((n) => I.brass(c.m, t, 0.7, n, 0.7, { vib: 0 })); I.conga(c.m, t, 1, 200); J.upright(c.m, t, 0.7, 33, 1); J.claves(c.m, t, 1); },
  },
  rs_bachata: {
    bpm: 130, seed: 109, wet: 0.35, room: 0.65,
    build(c) {
      const chords = [[55, 59, 62, 67], [52, 59, 64, 67], [55, 60, 64, 67], [57, 62, 66, 69]], roots = [43, 40, 36, 38], arp = [0, 1, 2, 3, 2, 1, 2, 3];
      for (let b = 0; b < c.bars; b++) {
        for (let i = 0; i < 8; i++) I.pluck(c.m, c.t(b, i * 2), c.s16 * 2, chords[b % 4][arp[i]] + 12, 1, { bright: 0.85, decay: 0.994, gain: 1.7 });
        I.strum(c.m, c.t(b, 0), chords[b % 4], 1.3, { dur: 0.4, bright: 0.5 });
        [[0, 0], [3, 0], [6, 7], [8, 0], [11, 0], [14, 7]].forEach(([s, o]) => J.upright(c.m, c.t(b, s), c.s16 * 2.5, roots[b % 4] + o, 0.9));
      }
      grid(c, 'x.xxx.xxx.xxx.xx', (t, _k, _b, s) => I.conga(c.m, t, s % 4 === 0 ? 0.85 : 0.55, s % 2 ? 340 : 300));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => I.guiro(c.m, t, 0.5, s % 4 === 0));
      grid(c, 'X.......X.......', (t) => I.kick(c.m, t, 0.5, { f0: 100, f1: 55, tau: 0.1, click: 0.1 }));
      grid(c, '....x.......x...', (t) => J.rim(c.m, t, 0.6));
    },
    end(c, t) { I.strum(c.m, t, [55, 59, 62, 67, 71], 0.9, { dur: 1, bright: 0.5 }); J.upright(c.m, t, 0.9, 43, 1); I.conga(c.m, t, 0.9, 260); },
  },
  rs_reggae: {
    bpm: 80, seed: 131, wet: 0.4, room: 0.85, echo: [0.375, 0.42, 0.3],
    build(c) {
      const chords = [[57, 60, 64, 67], [57, 62, 65, 69], [57, 60, 64, 67], [56, 59, 62, 64]], roots = [33, 38, 33, 40];
      grid(c, '........X.......', (t) => { I.kick(c.m, t, 0.9, { f0: 120, f1: 52, tau: 0.14 }); J.rim(c.m, t, 0.9); });
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => I.hat(c.m, t, s % 4 === 2 ? 0.4 : 0.55, s === 14));
      grid(c, '..x...x...x...x.', (t, _k, b) => I.strum(c.m, t, chords[b % 4], 0.75, { gap: 0.006, dur: 0.06, bright: 0.8 }));
      grid(c, '..xx..xx..xx..xx', (t, _k, b) => chords[b % 4].slice(1).forEach((n) => J.organ(c.m, t, c.s16 * 0.8, n, 0.45)));
      for (let b = 0; b < c.bars; b++) ([[0, 0, 5], [6, 0, 2], [8, 7, 3], [12, 3, 2]] as const).forEach(([s, o, len]) => I.sawBass(c.m, c.t(b, s), c.s16 * len, roots[b % 4] + o, 0.95, { cut: 320, res: 1, sub: true }));
    },
    end(c, t) { I.strum(c.m, t, [57, 60, 64, 67], 0.9, { dur: 0.8, bright: 0.8 }); I.sawBass(c.m, t, 1, 33, 1, { cut: 320, sub: true }); I.kick(c.m, t, 0.9); },
  },

  /* ───── FUNK Y DISCO ───── */
  rs_funk: {
    bpm: 110, seed: 113, swing: 0.12, wet: 0.25, room: 0.5, drive: 1.2,
    build(c) {
      const bass: Note[][] = [[[0, 40, 2], [3, 40, 1], [5, 43, 1], [6, 45, 1], [8, 40, 2], [10, 38, 1], [11, 40, 1], [12, 52, 1], [14, 43, 2]], [[0, 40, 2], [3, 40, 1], [5, 43, 1], [6, 45, 1], [8, 47, 2], [10, 45, 1], [11, 43, 1], [12, 40, 1], [14, 38, 2]]];
      const chord = [52, 59, 62, 67], horn = [64, 67, 71, 74];
      grid(c, ['X..x..X...x..x..', 'X..x..X..x.x..x.'], (t, k) => I.kick(c.m, t, vel(k), { f0: 135, f1: 50, tau: 0.1 }));
      grid(c, '....X..g.g..X.g.', (t, k) => I.snare(c.m, t, k === 'g' ? 0.3 : 1, { tone: 190, len: 0.09 }));
      grid(c, 'xxxxxxxxxxxxxxox', (t, k, _b, s) => I.hat(c.m, t, k === 'o' ? 0.8 : s % 2 ? 0.3 : 0.6, k === 'o'));
      for (let b = 0; b < c.bars; b++) bass[b % 2].forEach(([s, n, len]) => I.sawBass(c.m, c.t(b, s), c.s16 * len * 0.8, n, 0.95, { pw: 0.3, cut: 1500, res: 2.2, sub: false }));
      grid(c, 'x.xx.xx.x.xx.xx.', (t, _k, _b, s) => I.strum(c.m, t, chord, s % 4 === 0 ? 0.95 : 0.7, { gap: 0.004, dur: 0.04, bright: 1 }));
      for (let b = 1; b < c.bars; b += 2) [0, 10].forEach((s) => horn.forEach((n) => I.brass(c.m, c.t(b, s), c.s16 * (s ? 2 : 3), n, 0.75, { vib: 0 })));
    },
    end(c, t) { I.kick(c.m, t, 1); I.snare(c.m, t, 1); [64, 67, 71, 74].forEach((n) => I.brass(c.m, t, 0.5, n, 0.7, { vib: 0 })); I.sawBass(c.m, t, 0.6, 40, 1, { pw: 0.3, cut: 1500, sub: false }); },
  },
  rs_disco: {
    bpm: 118, seed: 117, wet: 0.35, room: 0.7,
    build(c) {
      const roots = [45, 50, 43, 48], pads = [[57, 60, 64, 67], [57, 62, 65, 69], [59, 62, 65, 67], [59, 64, 67, 71]];
      const hook: Note[] = [[0, 81, 2], [3, 84, 1], [4, 88, 3], [8, 84, 2], [11, 81, 1], [12, 79, 4]];
      grid(c, 'X...X...X...X...', (t) => I.kick(c.m, t, 0.95, { f0: 130, f1: 52, tau: 0.12 }));
      grid(c, '....X.......X...', (t) => I.clap(c.m, t, 0.9));
      grid(c, '..o...o...o...o.', (t) => I.hat(c.m, t, 0.75, true));
      grid(c, 'xxxxxxxxxxxxxxxx', (t, _k, _b, s) => I.hat(c.m, t, s % 2 ? 0.22 : 0.4));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, b, s) => I.sawBass(c.m, t, c.s16 * 1.7, roots[b % 4] - 12 + ((s / 2) % 2) * 12, 0.85, { cut: 850, res: 1.2, sub: false }));
      grid(c, 'x.xxx.x.x.xxx.x.', (t, _k, b, s) => I.strum(c.m, t, pads[b % 4], s % 4 === 0 ? 0.5 : 0.35, { gap: 0.003, dur: 0.035, bright: 1 }));
      for (let b = 0; b < c.bars; b++) pads[b % 4].forEach((n) => J.strings(c.m, c.t(b, 0), c.bar * 0.98, n, 0.9, { atk: 0.15 }));
      for (let b = 1; b < c.bars; b += 2) hook.forEach(([s, n, len]) => I.sawLead(c.m, c.t(b, s), c.s16 * len * 0.9, n, 0.5, { voices: 2, c0: 4000, c1: 1800, cdec: 0.15, vib: 0.006, send: 0.25 }));
    },
    end(c, t) { I.kick(c.m, t, 1); I.clap(c.m, t, 1); [57, 60, 64, 67, 72].forEach((n) => J.strings(c.m, t, 0.9, n, 0.9, { atk: 0.03 })); I.crash(c.m, t, 0.8, 1); },
  },

  /* ───── ELECTRÓNICA ───── */
  rs_house: {
    bpm: 124, seed: 119, wet: 0.35, room: 0.8, duck: 0.6,
    build(c) {
      const chords = [[57, 60, 64, 67], [53, 57, 60, 64], [60, 64, 67, 71], [55, 59, 62, 67]], roots = [33, 29, 36, 31];
      const rif: Note[] = [[0, 12, 2], [3, 19, 1], [6, 12, 2], [8, 14, 2], [11, 12, 1], [14, 19, 2]];
      grid(c, 'X...X...X...X...', (t) => I.kick(c.m, t, 1, { f0: 140, f1: 48, tau: 0.13, drive: 1.3 }));
      grid(c, '....X.......X...', (t) => I.clap(c.m, t, 0.85));
      grid(c, '..o...o...o...o.', (t) => I.hat(c.m, t, 0.7, true));
      grid(c, 'xxxxxxxxxxxxxxxx', (t, _k, _b, s) => I.hat(c.m, t, s % 2 ? 0.2 : 0.32));
      grid(c, '..x...x...x...x.', (t, _k, b) => I.sawBass(c.m, t, c.s16 * 1.8, roots[b % 4], 0.7, { cut: 700, res: 2, sub: true }));
      grid(c, 'x..x..x...x.x...', (t, _k, b) => chords[b % 4].forEach((n) => I.sawLead(c.m, t, c.s16 * 1.5, n, 0.62, { voices: 2, c0: 3800, c1: 900, cdec: 0.09, send: 0.25 })));
      for (let b = 1; b < c.bars; b++) rif.forEach(([s, o, len]) => I.piano(c.m, c.t(b, s), c.s16 * len, chords[b % 4][0] + o, 0.85, { lp: 3200 }));
      I.riser(c.m, c.t(1, 0), c.bar, 0.55); I.crash(c.m, c.t(2, 0), 0.9);
    },
    end(c, t) { I.kick(c.m, t, 1); I.crash(c.m, t, 0.9, 1.2); [57, 60, 64, 67].forEach((n) => I.sawLead(c.m, t, 0.6, n, 0.5, { voices: 2, c0: 3000, c1: 900 })); },
  },
  rs_techno: {
    bpm: 132, seed: 121, wet: 0.3, room: 0.85, drive: 1.8, echo: [0.34, 0.3, 0.2],
    build(c) {
      const notes = [36, 36, 48, 36, 39, 43, 36, 48, 36, 36, 51, 36, 39, 43, 46, 36];
      grid(c, 'X...X...X...X...', (t) => I.kick(c.m, t, 1, { f0: 150, f1: 42, tau: 0.2, drive: 1.6 }));
      grid(c, '....X.......X...', (t) => I.clap(c.m, t, 0.75));
      grid(c, '..o...o...o...o.', (t) => I.hat(c.m, t, 0.65, true));
      grid(c, 'xxxxxxxxxxxxxxxx', (t, _k, _b, s) => I.hat(c.m, t, s % 2 ? 0.18 : 0.3));
      grid(c, '..x...x...x...x.', (t) => I.sawBass(c.m, t, c.s16 * 1.7, 33, 0.7, { cut: 480, res: 1.4, sub: true }));
      grid(c, 'x.xx.xx.x.xxx.x.', (t, _k, b, s) => I.sawBass(c.m, t, c.s16 * 0.9, notes[s] + 12, 0.85, { cut: b > 0 ? 3400 : 2000, res: 7, sub: false }));
      for (let b = 1; b < c.bars; b++) [57, 60, 64].forEach((n) => I.pad(c.m, c.t(b, 0), c.bar, n, 0.9, { cut: 900, atk: 0.8 }));
      for (let s = 8; s < 16; s++) I.snare(c.m, c.t(c.bars - 1, s), 0.3 + (s - 8) * 0.09, { len: 0.06 });
      I.crash(c.m, c.t(0, 0), 0.7, 1.4);
    },
    end(c, t) { I.kick(c.m, t, 1, { drive: 1.8 }); I.crash(c.m, t, 0.9, 1.2); I.sawBass(c.m, t, 0.5, 33, 1, { cut: 480, sub: true }); },
  },
  rs_dnb: {
    bpm: 174, seed: 123, wet: 0.3, room: 0.7, drive: 1.2,
    build(c) {
      const roots = [29, 25, 32, 27], seconds = [32, 28, 25, 30], pads = [ch(53, MIN7), ch(49, MAJ7), ch(56, MAJ7), ch(51, DOM7)], arp = [3, 2, 0, 1, 2];
      grid(c, 'X.........x.....', (t, k) => I.kick(c.m, t, vel(k), { f0: 130, f1: 48, tau: 0.1 }));
      grid(c, '....X.......X...', (t) => I.snare(c.m, t, 0.95, { tone: 205, len: 0.09, hp: 1500 }));
      grid(c, '.......g.....g.g', (t) => I.snare(c.m, t, 0.3, { len: 0.05 }));
      grid(c, 'x.x.x.x.x.x.x.xo', (t, k, _b, s) => I.hat(c.m, t, k === 'o' ? 0.7 : s % 4 === 0 ? 0.6 : 0.4, k === 'o'));
      for (let b = 0; b < c.bars; b++) {
        J.reese(c.m, c.t(b, 0), c.s16 * 7.5, roots[b % 4], 1, 2 + b % 3); J.reese(c.m, c.t(b, 8), c.s16 * 7.5, seconds[b % 4], 1, 3);
        pads[b % 4].forEach((n) => I.pad(c.m, c.t(b, 0), c.bar, n + 12, 0.7, { cut: 1500, atk: 0.3 }));
        [0, 3, 6, 10, 13].forEach((s, i) => I.bell(c.m, c.t(b, s), 0.35, pads[b % 4][arp[i]] + 24, 0.7));
      }
      I.crash(c.m, c.t(0, 0), 0.9); I.riser(c.m, c.t(c.bars - 1, 0), c.bar, 0.6);
    },
    end(c, t) { I.kick(c.m, t, 1); I.snare(c.m, t, 1); I.crash(c.m, t, 1, 1.2); J.reese(c.m, t, 0.8, 29, 1, 2); },
  },
  rs_chiptune: {
    bpm: 150, seed: 137, wet: 0.12, room: 0.4,
    build(c) {
      const arpN = [[57, 60, 64, 69], [53, 57, 60, 65], [60, 64, 67, 72], [55, 59, 62, 67]], roots = [33, 29, 36, 31];
      const mel: Note[][] = [[[0, 88, 4], [4, 84, 2], [6, 81, 2], [8, 84, 4], [12, 81, 4]], [[0, 81, 4], [4, 84, 2], [6, 89, 2], [8, 88, 4], [12, 84, 4]], [[0, 84, 2], [2, 88, 2], [4, 91, 4], [8, 88, 4], [12, 84, 4]], [[0, 86, 4], [4, 83, 2], [6, 79, 2], [8, 83, 4], [12, 86, 4]]];
      for (let b = 0; b < c.bars; b++) {
        for (let s = 0; s < 16; s++) J.chip(c.m, c.t(b, s), c.s16 * 0.95, arpN[b % 4][s % 4], 0.7, { duty: 0.25, decay: 0.12 });
        for (let s = 0; s < 16; s += 2) J.chipTri(c.m, c.t(b, s), c.s16 * 1.8, roots[b % 4] + (s % 4 ? 12 : 0), 0.9);
        mel[b % 4].forEach(([s, n, len]) => J.chip(c.m, c.t(b, s), c.s16 * len * 0.9, n, 0.6, { duty: 0.5, vib: 0.012 }));
      }
      grid(c, 'X...X...X...X...', (t) => J.chipKick(c.m, t, 1));
      grid(c, '....X.......X...', (t) => J.chipNoise(c.m, t, 0.9, 0.09, 3));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => J.chipNoise(c.m, t, s % 4 === 0 ? 0.7 : 0.45, 0.018, 2));
    },
    end(c, t) { J.chip(c.m, t, 0.7, 81, 0.9, { duty: 0.5 }); J.chip(c.m, t, 0.7, 69, 0.8, { duty: 0.25 }); J.chipTri(c.m, t, 0.7, 33, 1); J.chipKick(c.m, t, 1); },
  },

  /* ───── COUNTRY ───── */
  rs_country: {
    bpm: 112, seed: 127, wet: 0.3, room: 0.6, echo: [0.134, 0.2, 0.18],
    build(c) {
      const chords = [[55, 59, 62, 67], [55, 60, 64, 67], [55, 59, 62, 67], [57, 62, 66, 69]], roots = [43, 48, 43, 50], fifths = [50, 55, 50, 57];
      const lick: Note[][] = [[[0, 67, 2], [2, 69, 1], [3, 71, 1], [4, 74, 3], [8, 71, 2], [10, 69, 2], [12, 67, 4]], [[0, 72, 2], [2, 71, 1], [3, 69, 1], [4, 67, 3], [8, 69, 2], [10, 71, 2], [12, 72, 4]]];
      grid(c, 'X.......X.......', (t) => I.kick(c.m, t, 0.7, { f0: 110, f1: 55, tau: 0.1 }));
      grid(c, '..g.X...g.g.X...', (t, k) => I.snare(c.m, t, k === 'g' ? 0.25 : 0.75, { tone: 200, len: 0.05, hp: 3000 }));
      grid(c, 'x.x.x.x.x.x.x.x.', (t, _k, _b, s) => I.hat(c.m, t, s % 4 === 0 ? 0.5 : 0.3));
      for (let b = 0; b < c.bars; b++) {
        J.upright(c.m, c.t(b, 0), c.s16 * 3, roots[b % 4] - 12 + 12, 0.95); J.upright(c.m, c.t(b, 8), c.s16 * 3, fifths[b % 4] - 12 + 12, 0.9);
        [4, 12].forEach((s) => I.strum(c.m, c.t(b, s), chords[b % 4], 0.85, { dur: 0.25, bright: 0.75 })); [6, 14].forEach((s) => I.strum(c.m, c.t(b, s), chords[b % 4], 0.45, { up: true, dur: 0.12, bright: 0.75 }));
        lick[b % 2].forEach(([s, n, len]) => I.pluck(c.m, c.t(b, s), c.s16 * len, n, 0.8, { bright: 0.95, decay: 0.995, gain: 0.9 }));
      }
    },
    end(c, t) { I.strum(c.m, t, [55, 59, 62, 67, 71], 0.95, { dur: 1, bright: 0.75 }); J.upright(c.m, t, 0.9, 43, 1); I.kick(c.m, t, 0.8); },
  },

  /* ───── ÉPICA ───── */
  rs_epic: {
    bpm: 100, seed: 139, wet: 0.55, room: 0.95,
    build(c) {
      const roots = [38, 34, 31, 33], chords = [[50, 57, 62, 65], [46, 53, 58, 62], [43, 50, 55, 58], [45, 52, 57, 61]];
      for (let b = 0; b < c.bars; b++) {
        chords[b % 4].forEach((n) => { J.strings(c.m, c.t(b, 0), c.bar * 0.98, n + 12, 0.5, { atk: 0.12 }); I.pad(c.m, c.t(b, 0), c.bar, n + 12, 0.5, { cut: 1800, atk: 0.25 }); });
        for (let s = 0; s < 16; s += 2) J.strings(c.m, c.t(b, s), c.s16 * 1.4, chords[b % 4][[1, 2, 3, 2][(s / 2) % 4]] + 12, s % 4 === 0 ? 1 : 0.8, { atk: 0.008, cut: 2800, send: 0.3 });
        for (let s = 0; s < 16; s += 2) J.shaker(c.m, c.t(b, s), s % 4 === 0 ? 0.7 : 0.45);
        if (b > 0) [roots[b % 4] + 12, roots[b % 4] + 19, roots[b % 4] + 24].forEach((n) => I.brass(c.m, c.t(b, 0), c.bar * 0.75, n, 0.75));
        for (let s = 0; s < 16; s += 2) J.taiko(c.m, c.t(b, s), s === 0 ? 1 : s === 8 ? 0.9 : s % 4 === 0 ? 0.5 : 0.36, s % 4 ? 90 : 78);
        I.tuba(c.m, c.t(b, 0), c.bar * 0.9, roots[b % 4] - 12 + 12, 0.8);
      }
      for (let k = 0; k < 4; k++) J.taiko(c.m, c.t(c.bars - 1, 12 + k), 0.5 + k * 0.15, 70);
      I.crash(c.m, c.t(0, 0), 0.45, 1.5); I.crash(c.m, c.t(2, 0), 0.45, 1.5);
    },
    end(c, t) { J.taiko(c.m, t, 0.9); [50, 57, 62, 65, 69].forEach((n) => { J.strings(c.m, t, 1.2, n + 12, 0.7, { atk: 0.04 }); I.brass(c.m, t, 1, n, 0.45); }); },
  },
};
