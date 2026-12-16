// Genera las canciones en un hilo aparte para que el juego no se trabe (cada una tarda unas décimas de segundo).
import { renderSong } from './songs';
const ctx = self as unknown as { onmessage: ((e: MessageEvent<{ id: string }>) => void) | null; postMessage(m: unknown, t?: Transferable[]): void };
ctx.onmessage = (e) => {
  let buf: Float32Array | null = null;
  try { buf = renderSong(e.data.id); } catch { buf = null; } // si algo falla, se responde igual (null) para que la pantalla no se quede esperando
  ctx.postMessage({ id: e.data.id, buf }, buf ? [buf.buffer] : []);
};
