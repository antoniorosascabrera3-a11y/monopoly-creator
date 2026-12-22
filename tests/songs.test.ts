import { describe, expect, it } from 'vitest';
import { ROLL_SONGS, SONG_SECONDS } from '@engine/index.ts';
import { SONG_IDS, TARGET_RMS, hasSong, renderSong, songBpm } from '../src/lib/songs/songs';
import { SR } from '../src/lib/songs/dsp';
import { getSongMode, getSongVolume, shouldPlaySong } from '../src/lib/songPrefs';

const rendered = new Map<string, Float32Array>();
const get = (id: string) => { let b = rendered.get(id); if (!b) { b = renderSong(id)!; rendered.set(id, b); } return b; };
const rms = (b: Float32Array, a = 0, z = b.length) => { let s = 0; for (let i = a; i < z; i++) s += b[i] * b[i]; return Math.sqrt(s / Math.max(1, z - a)); };

describe('canciones: catálogo ↔ sintetizador', () => {
  it('cada canción del catálogo tiene su arreglo y al revés', () => {
    expect(new Set(SONG_IDS)).toEqual(new Set(ROLL_SONGS.map((s) => s.id)));
    for (const s of ROLL_SONGS) { expect(hasSong(s.id), s.id).toBe(true); expect(songBpm(s.id), s.id).toBe(s.bpm); }
    expect(hasSong('rs_none')).toBe(false); expect(renderSong('rs_none')).toBeNull(); expect(renderSong('no_existe')).toBeNull();
  });
});

describe('canciones: el audio generado', () => {
  for (const s of ROLL_SONGS) {
    it(`${s.id} (${s.name}): dura 6,5–10,6 s, sin NaN, volumen parejo, sin cortes ni silencios`, () => {
      const b = get(s.id); const secs = b.length / SR;
      expect(secs, 'duración').toBeGreaterThan(SONG_SECONDS - 1.5); expect(secs, 'duración').toBeLessThan(SONG_SECONDS + 2.6);
      let peak = 0, dc = 0; for (let i = 0; i < b.length; i++) { const x = b[i]; expect(Number.isFinite(x), `muestra ${i}`).toBe(true); peak = Math.max(peak, Math.abs(x)); dc += x; }
      expect(peak, 'pico').toBeLessThanOrEqual(0.97); expect(peak, 'pico').toBeGreaterThan(0.3);
      expect(Math.abs(dc / b.length), 'componente continua').toBeLessThan(0.01);
      expect(rms(b), 'volumen medio (igual en todas)').toBeGreaterThan(TARGET_RMS * 0.9); expect(rms(b)).toBeLessThan(TARGET_RMS * 1.1);
      // sin silencios largos: ninguna ventana de 0,5 s (sin contar la cola final) es casi muda
      const W = Math.round(SR * 0.5); let minW = 1; for (let a = 0; a + W <= b.length - SR * 1.2; a += W) minW = Math.min(minW, rms(b, a, a + W));
      expect(minW, 'ventana más silenciosa').toBeGreaterThan(0.02);
      // empieza y termina sin chasquidos: entra en pocos ms y se apaga al final
      expect(Math.abs(b[0])).toBeLessThan(0.02); expect(rms(b, b.length - 200)).toBeLessThan(0.02);
    });
  }
  it('es determinista: la misma canción suena igual en todos los dispositivos', () => {
    for (const id of ['rs_trap', 'rs_corrido', 'rs_lofi']) { const a = get(id), b = renderSong(id)!; expect(b.length).toBe(a.length); let diff = 0; for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - b[i])); expect(diff, id).toBe(0); }
  });
  it('todas las canciones son distintas entre sí (ninguna es copia de otra)', () => {
    // huella: energía en 6 bandas (por diferencias sucesivas suavizadas) y ritmo; dos canciones iguales darían huellas casi idénticas
    const bands = [[0, 0.01], [0.01, 0.03], [0.03, 0.08], [0.08, 0.2], [0.2, 0.45], [0.45, 1]] as const;
    const print = (b: Float32Array) => {
      const N = 2048, hann = (i: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N); const e = new Float64Array(bands.length); let frames = 0;
      for (let a = 0; a + N <= b.length; a += N * 4) { // DFT gruesa por bandas (barata): 48 frecuencias repartidas en escala logarítmica
        frames++; for (let f = 0; f < 48; f++) { const w = (2 * Math.PI * (40 * Math.pow(9000 / 40, f / 47))) / SR; let re = 0, im = 0; for (let i = 0; i < N; i += 2) { const x = b[a + i] * hann(i); re += x * Math.cos(w * i); im -= x * Math.sin(w * i); } e[Math.min(bands.length - 1, Math.floor((f / 48) * bands.length))] += re * re + im * im; }
      }
      const tot = e.reduce((x, y) => x + y, 0) || 1; return [...e].map((x) => x / tot);
    };
    const fp = SONG_IDS.map((id) => ({ id, f: print(get(id)) })); let minD = 1, who = '';
    for (let i = 0; i < fp.length; i++) for (let j = i + 1; j < fp.length; j++) { const d = fp[i].f.reduce((s, x, k) => s + Math.abs(x - fp[j].f[k]), 0); if (d < minD) { minD = d; who = `${fp[i].id}/${fp[j].id}`; } }
    expect(minD, `las más parecidas: ${who}`).toBeGreaterThan(0.01);
    // y además ninguna se parece en forma de onda a otra
    for (let i = 0; i < SONG_IDS.length; i++) for (let j = i + 1; j < SONG_IDS.length; j++) { const a = get(SONG_IDS[i]), b = get(SONG_IDS[j]); const n = Math.min(a.length, b.length, SR * 4); let ab = 0, aa = 0, bb = 0; for (let k = 0; k < n; k++) { ab += a[k] * b[k]; aa += a[k] * a[k]; bb += b[k] * b[k]; } expect(Math.abs(ab / Math.sqrt(aa * bb)), `${SONG_IDS[i]} vs ${SONG_IDS[j]}`).toBeLessThan(0.5); }
  });
  it('el ritmo cae en el tempo anunciado: los golpes se repiten a un múltiplo exacto del pulso', () => {
    for (const s of ROLL_SONGS) {
      const b = get(s.id); const hop = Math.round(SR * 0.005); const n = Math.floor(b.length / hop); const env = new Float64Array(n);
      let prev = 0; for (let k = 0; k < n; k++) { let e = 0; for (let i = k * hop; i < (k + 1) * hop; i++) { const d = b[i] - (i ? b[i - 1] : 0); e += d * d; } e = Math.sqrt(e / hop); env[k] = Math.max(0, e - prev); prev = e; } // aumentos de energía en agudos = golpes
      const ac = (L: number) => { let t = 0, m = 0; for (let k = 0; k + L < n; k++) { t += env[k] * env[k + L]; m += env[k] * env[k]; } return t / (m || 1); };
      let bestL = 0, bestV = -1; for (let L = 30; L < 480; L++) { const v = ac(L); if (v > bestV) { bestV = v; bestL = L; } } // retardos de 0,15 a 2,4 s
      const halfBeat = 30 / s.bpm; const k = (bestL * 0.005) / halfBeat, nearest = Math.round(k);
      expect(bestV, `${s.id}: los golpes casi no se repiten`).toBeGreaterThan(0.3);
      expect(Math.abs(k - nearest) / nearest, `${s.id} a ${s.bpm} BPM: la repetición más fuerte cae a ${(bestL * 0.005).toFixed(3)} s (${(k / 2).toFixed(2)} pulsos)`).toBeLessThan(0.025);
    }
  });
});

describe('preferencias de las canciones', () => {
  it('por defecto: se oyen las de todos y a volumen 0,7 (sin almacenamiento disponible)', () => { expect(getSongMode()).toBe('all'); expect(getSongVolume()).toBe(0.7); });
  it('quién se oye: todos / solo la mía / apagadas, y nunca con el sonido apagado', () => {
    expect(shouldPlaySong('all', true, 'otro', 'yo')).toBe(true); expect(shouldPlaySong('all', true, 'yo', 'yo')).toBe(true);
    expect(shouldPlaySong('mine', true, 'otro', 'yo')).toBe(false); expect(shouldPlaySong('mine', true, 'yo', 'yo')).toBe(true);
    expect(shouldPlaySong('off', true, 'yo', 'yo')).toBe(false);
    for (const m of ['all', 'mine', 'off'] as const) expect(shouldPlaySong(m, false, 'yo', 'yo'), m).toBe(false);
    expect(shouldPlaySong('mine', true, 'yo', undefined)).toBe(false);
  });
});
