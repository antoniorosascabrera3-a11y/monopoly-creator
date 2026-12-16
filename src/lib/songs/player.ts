// Reproduce las canciones: las genera (en un hilo aparte), las guarda en memoria y las toca por la salida de audio del juego.
import { audioOut } from '../sfx';
import { renderSong, hasSong } from './songs';
import { SR } from './dsp';

const cache = new Map<string, Float32Array>();
const waiting = new Map<string, Promise<Float32Array | null>>();
let worker: Worker | null | undefined;
const resolvers = new Map<string, ((b: Float32Array | null) => void)[]>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./songWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: string; buf: Float32Array | null }>) => { const list = resolvers.get(e.data.id) ?? []; resolvers.delete(e.data.id); for (const r of list) r(e.data.buf); };
    worker.onerror = () => { worker = null; for (const [id, list] of resolvers) { resolvers.delete(id); for (const r of list) r(null); } };
  } catch { worker = null; }
  return worker;
}

/** Genera la canción (una sola vez; después sale de la memoria). Devuelve null si el id no existe o falla. */
export function prepareSong(id: string): Promise<Float32Array | null> {
  if (!hasSong(id)) return Promise.resolve(null);
  const hit = cache.get(id); if (hit) return Promise.resolve(hit);
  const w = waiting.get(id); if (w) return w;
  const p = new Promise<Float32Array | null>((resolve) => {
    const done = (b: Float32Array | null) => { if (b) cache.set(id, b); waiting.delete(id); resolve(b); };
    const wk = getWorker();
    if (wk) { resolvers.set(id, [...(resolvers.get(id) ?? []), done]); wk.postMessage({ id }); } else setTimeout(() => { try { done(renderSong(id)); } catch { done(null); } }, 0);
  });
  waiting.set(id, p); return p;
}
export const isSongReady = (id: string) => cache.has(id);
export const songData = (id: string) => cache.get(id) ?? null;

let current: { src: AudioBufferSourceNode; gain: GainNode; id: string; start: number; end: number } | null = null;
let token = 0;
export function stopSong(fade = 0.18) {
  const cur = current; current = null; token++;
  if (!cur) return; const { src, gain } = cur; const c = gain.context;
  try { gain.gain.cancelScheduledValues(c.currentTime); gain.gain.setTargetAtTime(0, c.currentTime, fade / 3); src.stop(c.currentTime + fade + 0.05); } catch { /* ya terminó */ }
}
/** Toca una canción desde el principio (si ya sonaba otra, la baja y entra esta). Devuelve true si empezó a sonar. */
export async function playSong(id: string, volume: number): Promise<boolean> {
  const out = audioOut(); if (!out || volume <= 0) return false;
  const my = ++token; const data = await prepareSong(id); if (!data || my !== token) return false;
  const old = current; current = null; if (old) { const c0 = old.gain.context; try { old.gain.gain.setTargetAtTime(0, c0.currentTime, 0.05); old.src.stop(c0.currentTime + 0.25); } catch { /* ya terminó */ } }
  const { c, dest } = out; const buf = c.createBuffer(1, data.length, SR); buf.getChannelData(0).set(data);
  const src = c.createBufferSource(); src.buffer = buf; const gain = c.createGain(); gain.gain.value = 0.9 * volume; src.connect(gain).connect(dest);
  src.start(); current = { src, gain, id, start: c.currentTime, end: c.currentTime + buf.duration };
  src.onended = () => { try { src.disconnect(); gain.disconnect(); } catch { /* ya desconectado */ } if (current?.src === src) current = null; };
  return true;
}
export const nowPlaying = () => (current && current.gain.context.currentTime < current.end ? current.id : null);
/** Avance de la canción que suena (0 a 1), o null si no suena ninguna. */
export function songProgress(): { id: string; t: number } | null {
  if (!current) return null; const now = current.gain.context.currentTime; if (now >= current.end) return null;
  return { id: current.id, t: Math.min(1, Math.max(0, (now - current.start) / (current.end - current.start))) };
}
