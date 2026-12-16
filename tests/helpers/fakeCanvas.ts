// Lienzo falso para probar dibujo sin navegador: acepta cualquier llamada y cuenta los números que no son finitos (NaN / Infinity).
export interface FakeCtx { __bad: number; __calls: number; __log: string[] }
export function fakeCtx(): CanvasRenderingContext2D & FakeCtx {
  const state: Record<string, unknown> = {}; let bad = 0, calls = 0; const log: string[] = [];
  const isBad = (x: unknown) => typeof x === 'number' && !Number.isFinite(x);
  const gradient = () => ({ addColorStop(o: number, c: string) { if (isBad(o)) { bad++; log.push('stop:' + o); } void c; } });
  const g = new Proxy(state, {
    get(t, k: string) {
      if (k === '__bad') return bad; if (k === '__calls') return calls; if (k === '__log') return log;
      if (k in t) return t[k];
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return (...a: unknown[]) => { calls++; if (a.some(isBad)) { bad++; log.push(k + ':' + a.join(',')); } return gradient(); };
      if (k === 'measureText') return () => ({ width: 10 });
      return (...a: unknown[]) => { calls++; if (a.some(isBad)) { bad++; log.push(k + ':' + a.join(',')); } };
    },
    set(t, k: string, v) { if (isBad(v)) { bad++; log.push('set ' + k + '=' + v); } t[k] = v; return true; },
  });
  return g as unknown as CanvasRenderingContext2D & FakeCtx;
}
/** `document` mínimo: solo sabe crear lienzos (lo que necesitan las texturas de las fichas y las estelas). */
export const fakeDocument = () => ({ createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx() }) });
