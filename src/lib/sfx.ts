// Efectos de sonido 100 % originales: se sintetizan con Web Audio (ruido filtrado, parciales metálicos inarmónicos y
// envolventes), así que no hay archivos ni licencias. Cada efecto imita el sonido real de lo que ocurre.

export type SfxName =
  | 'coins' | 'cash' | 'loss' | 'spend' | 'jailIn' | 'jailOut' | 'dice' | 'chest' | 'reveal'
  | 'potOfGold' | 'deathNote' | 'bazooka' | 'antidado' | 'pasoDoble'
  | 'warn' | 'timeout' | 'turn' | 'error' | 'click';

type Ctx = BaseAudioContext;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

let noiseBuf: AudioBuffer | null = null;
const noiseFor = (c: Ctx) => {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
  const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (noiseBuf = b);
};

interface Out { c: Ctx; dest: AudioNode }

/** Tono con envolvente (ataque corto, caída exponencial) y barrido de frecuencia opcional. */
function tone(o: Out, t: number, f: number, dur: number, vol: number, type: OscillatorType = 'sine', to?: number, attack = 0.005, filter?: number) {
  const osc = o.c.createOscillator(); const g = o.c.createGain();
  osc.type = type; osc.frequency.setValueAtTime(f, t); if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node: AudioNode = osc;
  if (filter) { const lp = o.c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = filter; osc.connect(lp); node = lp; }
  node.connect(g).connect(o.dest); osc.start(t); osc.stop(t + dur + 0.05);
}
/** Ruido filtrado (golpes, chasquidos, aire). */
function noise(o: Out, t: number, dur: number, vol: number, type: BiquadFilterType, f: number, q = 1, to?: number, attack = 0.003) {
  const s = o.c.createBufferSource(); s.buffer = noiseFor(o.c); s.loop = true;
  const flt = o.c.createBiquadFilter(); flt.type = type; flt.frequency.setValueAtTime(f, t); flt.Q.value = q; if (to) flt.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = o.c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(flt).connect(g).connect(o.dest); s.start(t, rand(0, 1)); s.stop(t + dur + 0.05);
}
/** Metal golpeado: varios parciales inarmónicos con caída rápida (monedas, rejas, campanas). */
function metal(o: Out, t: number, base: number, ratios: number[], dur: number, vol: number) {
  ratios.forEach((r, i) => tone(o, t, base * r, dur / (1 + i * 0.6), vol / (1 + i * 0.7), 'sine', undefined, 0.001));
}
const COIN = [1, 2.76, 5.4, 8.93];
const coin = (o: Out, t: number, f = rand(2300, 3100), v = 0.16) => { metal(o, t, f / 2, COIN, 0.22, v); noise(o, t, 0.02, v * 0.5, 'highpass', 6000); };

const FX: Record<SfxName, (o: Out, t: number) => void> = {
  // ── dinero ──
  coins: (o, t) => { for (let i = 0; i < 7; i++) coin(o, t + i * rand(0.045, 0.09) + (i > 4 ? 0.05 : 0)); },
  cash: (o, t) => { // caja registradora: clic mecánico, campanilla y monedas
    noise(o, t, 0.05, 0.3, 'bandpass', 1500, 2); noise(o, t + 0.07, 0.04, 0.25, 'bandpass', 900, 3);
    metal(o, t + 0.12, 1318, [1, 2.0, 3.0, 4.17], 0.9, 0.22); metal(o, t + 0.12, 1760, [1, 2.4], 0.6, 0.1);
    for (let i = 0; i < 5; i++) coin(o, t + 0.3 + i * rand(0.05, 0.08), rand(2400, 3200), 0.12);
  },
  loss: (o, t) => { // pérdida: dos notas descendentes apagadas + moneda que cae sin brillo + golpe sordo
    tone(o, t, 392, 0.32, 0.2, 'triangle', 370, 0.01, 1400); tone(o, t + 0.2, 277, 0.5, 0.22, 'triangle', 233, 0.01, 1100);
    noise(o, t + 0.05, 0.12, 0.2, 'lowpass', 500); tone(o, t + 0.34, 90, 0.35, 0.3, 'sine', 55);
  },
  spend: (o, t) => { for (let i = 0; i < 3; i++) coin(o, t + i * 0.07, 2500 - i * 350, 0.1); noise(o, t, 0.06, 0.12, 'bandpass', 1200, 2); },
  // ── cárcel ──
  jailIn: (o, t) => { // reja de hierro que se cierra: choque, resonancia y cerrojo
    noise(o, t, 0.08, 0.5, 'highpass', 2500); metal(o, t, 180, [1, 2.32, 4.1, 6.3, 9.1], 1.3, 0.34);
    tone(o, t, 70, 0.35, 0.5, 'sine', 40); noise(o, t + 0.28, 0.03, 0.4, 'bandpass', 3200, 6); noise(o, t + 0.36, 0.03, 0.35, 'bandpass', 2400, 6);
  },
  jailOut: (o, t) => { // cerrojo que se libera, chirrido de bisagra y tope suave
    noise(o, t, 0.03, 0.4, 'bandpass', 3000, 6); noise(o, t + 0.09, 0.03, 0.35, 'bandpass', 2200, 6);
    tone(o, t + 0.16, 260, 0.55, 0.12, 'sawtooth', 640, 0.08, 900); noise(o, t + 0.16, 0.5, 0.06, 'bandpass', 700, 8, 1600, 0.1);
    metal(o, t + 0.72, 220, [1, 2.4, 4.8], 0.5, 0.16); tone(o, t + 0.72, 80, 0.2, 0.3, 'sine', 50);
  },
  // ── dados ──
  dice: (o, t) => { // dados de plástico rodando y rebotando sobre madera: choques cada vez más espaciados y apagados
    let at = 0; let gap = 0.03; let v = 1;
    for (let i = 0; i < 13; i++) {
      noise(o, t + at, 0.02, v, 'bandpass', rand(1700, 4200), 2.5); tone(o, t + at, rand(180, 260), 0.04, v * 0.5, 'triangle', 120);
      at += gap; gap *= 1.14; v *= 0.93;
    }
    noise(o, t + at, 0.03, 0.6, 'bandpass', 1500, 2); tone(o, t + at, 150, 0.08, 0.6, 'sine', 90);
  },
  // ── cartas ──
  chest: (o, t) => { // tapa de cofre que se abre (chirrido), golpe de madera y destello
    tone(o, t, 180, 0.4, 0.1, 'sawtooth', 520, 0.05, 800); noise(o, t, 0.4, 0.05, 'bandpass', 600, 8, 1400, 0.08);
    tone(o, t + 0.42, 110, 0.15, 0.3, 'sine', 70); noise(o, t + 0.42, 0.05, 0.25, 'lowpass', 900);
    [1046, 1318, 1568, 2093].forEach((f, i) => tone(o, t + 0.5 + i * 0.07, f, 0.45, 0.1, 'sine'));
  },
  reveal: (o, t) => { noise(o, t, 0.35, 0.12, 'bandpass', 800, 2, 4000, 0.15); [784, 988, 1175, 1568].forEach((f, i) => tone(o, t + 0.2 + i * 0.06, f, 0.5, 0.09, 'triangle')); },
  // ── cartas especiales ──
  potOfGold: (o, t) => { for (let i = 0; i < 14; i++) coin(o, t + i * 0.05 + rand(0, 0.03), rand(2200, 3400), 0.11); [523, 659, 784, 1047, 1319].forEach((f, i) => tone(o, t + 0.35 + i * 0.06, f, 0.9, 0.08, 'sine')); },
  deathNote: (o, t) => { // zumbido grave con trémolo, campana oscura, susurro y golpe de libro
    tone(o, t, 55, 2.2, 0.28, 'sawtooth', 48, 0.5, 220); tone(o, t, 58.5, 2.2, 0.2, 'sawtooth', 50, 0.5, 220);
    metal(o, t + 0.5, 156, [1, 1.5, 2.43, 3.9], 2.4, 0.2); noise(o, t, 1.1, 0.1, 'bandpass', 3800, 6, 2200, 0.9);
    noise(o, t + 1.15, 0.07, 0.5, 'lowpass', 700); tone(o, t + 1.15, 70, 0.3, 0.4, 'sine', 40);
  },
  bazooka: (o, t) => { // disparo (silbido), explosión (ruido que se apaga + subgrave) y escombros
    noise(o, t, 0.45, 0.22, 'bandpass', 600, 3, 3200, 0.05);
    const b = t + 0.5; noise(o, b, 1.3, 0.8, 'lowpass', 2400, 0.7, 70, 0.004); tone(o, b, 80, 0.9, 0.7, 'sine', 28, 0.004); noise(o, b, 0.12, 0.5, 'highpass', 1500);
    for (let i = 0; i < 8; i++) noise(o, b + 0.15 + i * rand(0.04, 0.09), 0.04, 0.15, 'bandpass', rand(1500, 4500), 3);
  },
  antidado: (o, t) => { // cinta rebobinando: barrido descendente con tartamudeo y clics hacia atrás
    for (let i = 0; i < 6; i++) tone(o, t + i * 0.07, 1500 - i * 190, 0.09, 0.1, 'sawtooth', 700 - i * 90, 0.005, 2500);
    noise(o, t, 0.5, 0.1, 'bandpass', 3000, 3, 500, 0.02); tone(o, t + 0.45, 300, 0.25, 0.14, 'triangle', 150);
  },
  pasoDoble: (o, t) => { // zumbido ascendente de velocidad con doble impulso
    tone(o, t, 260, 0.35, 0.14, 'sawtooth', 1800, 0.02, 3000); tone(o, t + 0.16, 360, 0.35, 0.12, 'sawtooth', 2600, 0.02, 3500);
    noise(o, t, 0.5, 0.14, 'bandpass', 500, 2, 6000, 0.1); tone(o, t + 0.5, 1568, 0.25, 0.1, 'sine');
  },
  // ── avisos ──
  warn: (o, t) => { tone(o, t, 988, 0.09, 0.18, 'square', undefined, 0.003, 3500); tone(o, t + 0.12, 988, 0.09, 0.18, 'square', undefined, 0.003, 3500); },
  timeout: (o, t) => { tone(o, t, 392, 0.14, 0.2, 'square', undefined, 0.003, 2500); tone(o, t + 0.15, 262, 0.28, 0.22, 'square', undefined, 0.003, 2500); },
  turn: (o, t) => { [523, 659, 784].forEach((f, i) => tone(o, t + i * 0.09, f, 0.22, 0.12, 'triangle')); },
  error: (o, t) => { tone(o, t, 160, 0.16, 0.14, 'sawtooth', 120, 0.005, 900); },
  click: (o, t) => { noise(o, t, 0.02, 0.12, 'bandpass', 2600, 3); },
};

export const SFX_NAMES = Object.keys(FX) as SfxName[];
/** Renderiza un efecto en cualquier contexto (también OfflineAudioContext, para las pruebas). */
/** Ajuste de nivel por efecto para que todos suenen parejos (medido con render offline). */
const LEVEL: Partial<Record<SfxName, number>> = { jailIn: 0.65, bazooka: 0.6, spend: 0.6, dice: 0.9, antidado: 1.8, pasoDoble: 1.7, reveal: 2, turn: 1.6, click: 1.5, error: 1.5, loss: 1.2, chest: 1.1 };
function leveled(c: Ctx, dest: AudioNode, name: SfxName) { const g = c.createGain(); g.gain.value = LEVEL[name] ?? 1; g.connect(dest); return g; }
export function renderSfx(c: Ctx, dest: AudioNode, name: SfxName, at = 0) { FX[name]({ c, dest: leveled(c, dest, name) }, at + 0.01); }

// ── Reproductor con control de volumen, límite de repeticiones y desbloqueo por gesto del usuario ──
let ctx: AudioContext | null = null; let master: GainNode | null = null;
const last = new Map<SfxName, number>();
let volume = 0.8;
export const setSfxVolume = (v: number) => { volume = Math.min(1, Math.max(0, v)); if (master) master.gain.value = volume; };

function engine(): AudioContext | null {
  try {
    if (!ctx) {
      ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = volume;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
      master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}
/** Los navegadores solo permiten audio tras un gesto: se prepara en el primer toque. */
if (typeof window !== 'undefined') window.addEventListener('pointerdown', () => { engine(); }, { once: true, capture: true });

/** Reproduce un efecto. Un mismo efecto no se repite dentro de 120 ms (evita dobles sonidos por actualizaciones repetidas). */
export function sfx(name: SfxName, enabled = true) {
  if (!enabled) return;
  const now = performance.now(); if (now - (last.get(name) ?? -1e9) < 120) return; last.set(name, now);
  const c = engine(); if (!c || !master) return;
  try { FX[name]({ c, dest: leveled(c, master, name) }, c.currentTime + 0.005); } catch { /* sin audio */ }
}

/** Compatibilidad con el código anterior. */
export function beep(kind: 'dice' | 'money' | 'turn' | 'error', enabled: boolean) {
  sfx(kind === 'money' ? 'coins' : kind, enabled);
}
