// Motor de sonido 100 % original (sin archivos ni licencias). No son pitidos: cada efecto se construye por capas con
// técnicas de foley sintético — ráfagas de ruido con resonadores (madera, papel, tela), metal inarmónico con parciales
// (monedas, campanas, rejas), golpes con caída de tono (bombo, portazos), formantes (voces, bocinas), tremolos y reverberación.
// Cada llamada añade variación aleatoria (tono, tiempos, intensidad) para que no suene repetido.

export type SfxName =
  | 'coins' | 'cash' | 'loss' | 'spend' | 'buy' | 'build' | 'hotel' | 'passGo' | 'jailIn' | 'jailOut' | 'bankrupt' | 'doubles'
  | 'tradeOk' | 'tradeNo' | 'win' | 'gavel' | 'dice' | 'chest' | 'reveal' | 'shuffle' | 'event'
  | 'potOfGold' | 'deathNote' | 'bazooka' | 'antidado' | 'pasoDoble'
  | 'swap' | 'freeze' | 'audit' | 'smartInvest' | 'repair' | 'mirror' | 'precisionDie' | 'emergencyBank' | 'luckSteal' | 'lastChance'
  | 'warn' | 'timeout' | 'turn' | 'error' | 'click';

type Ctx = BaseAudioContext;
export interface Out { c: Ctx; dest: AudioNode; rev?: AudioNode }
/** i = intensidad 0..1 (p. ej. monto), v = variante numérica (casilla, ficha…). */
export interface Opt { i?: number; v?: number }
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

let noiseBuf: AudioBuffer | null = null;
const noiseFor = (c: Ctx) => {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
  const b = c.createBuffer(1, c.sampleRate * 3, c.sampleRate); const d = b.getChannelData(0);
  let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = last * 0.15 + w * 0.85; d[i] = last; }
  return (noiseBuf = b);
};
/** Reverberación: respuesta al impulso sintética (ruido con caída exponencial). */
export function makeReverb(c: Ctx, seconds = 1.5): ConvolverNode {
  const n = Math.floor(c.sampleRate * seconds); const b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); }
  const cv = c.createConvolver(); cv.buffer = b; return cv;
}
const route = (o: Out, node: AudioNode, wet: number, pan = 0) => {
  let n: AudioNode = node;
  if (pan && (o.c as AudioContext).createStereoPanner) { const p = (o.c as AudioContext).createStereoPanner(); p.pan.value = pan; n.connect(p); n = p; }
  n.connect(o.dest);
  if (o.rev && wet > 0) { const g = o.c.createGain(); g.gain.value = wet; n.connect(g).connect(o.rev); }
};

/** Tono con envolvente y barrido. `lp` = filtro pasa bajos. `vib` = [hz, profundidad] vibrato. */
function tone(o: Out, t: number, f: number, dur: number, vol: number, type: OscillatorType = 'sine', to?: number, attack = 0.005, lp?: number, wet = 0.12, vib?: [number, number], pan = 0) {
  const osc = o.c.createOscillator(); const g = o.c.createGain();
  osc.type = type; osc.frequency.setValueAtTime(f, t); if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  if (vib) { const l = o.c.createOscillator(); const lg = o.c.createGain(); l.frequency.value = vib[0]; lg.gain.value = vib[1]; l.connect(lg).connect(osc.frequency); l.start(t); l.stop(t + dur + 0.1); }
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let n: AudioNode = osc; if (lp) { const q = o.c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = lp; osc.connect(q); n = q; }
  n.connect(g); route(o, g, wet, pan); osc.start(t); osc.stop(t + dur + 0.05);
}
/** Ruido filtrado: golpes, aire, papel, multitudes. */
function noise(o: Out, t: number, dur: number, vol: number, type: BiquadFilterType, f: number, q = 1, to?: number, attack = 0.003, wet = 0.1, pan = 0) {
  const s = o.c.createBufferSource(); s.buffer = noiseFor(o.c); s.loop = true;
  const fl = o.c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q; if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = o.c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl).connect(g); route(o, g, wet, pan); s.start(t, rand(0, 2)); s.stop(t + dur + 0.05);
}
/** Parciales inarmónicos con caída: campanas, monedas, rejas. */
function bell(o: Out, t: number, f: number, dur: number, vol: number, ratios = [1, 2.0, 2.76, 4.07, 5.4], wet = 0.25, pan = 0) {
  ratios.forEach((r, i) => tone(o, t, f * r, dur / (1 + i * 0.55), vol / (1 + i * 0.8), 'sine', undefined, 0.001, undefined, wet, undefined, pan));
}
const COIN = [1, 2.76, 5.4, 8.93, 11.3];
const coin = (o: Out, t: number, f = rand(2300, 3300), v = 0.12, pan = rand(-0.5, 0.5)) => { bell(o, t, f / 2, 0.28, v, COIN, 0.18, pan); noise(o, t, 0.012, v * 0.7, 'highpass', 7000, 1, undefined, 0.001, 0, pan); };
/** Golpe de madera/objeto sólido: ráfaga de ruido resonante + cuerpo con caída de tono. */
function knock(o: Out, t: number, f = 220, vol = 0.4, wet = 0.12, pan = 0) {
  noise(o, t, 0.035, vol, 'bandpass', f * 6, 3, undefined, 0.001, wet, pan);
  tone(o, t, f * 1.6, 0.07, vol * 0.9, 'sine', f * 0.8, 0.001, undefined, wet, undefined, pan);
  tone(o, t, f * 3.7, 0.04, vol * 0.35, 'triangle', undefined, 0.001, 3000, wet, undefined, pan);
}
/** Impacto grave (bombo, portazo). */
const thump = (o: Out, t: number, f = 90, dur = 0.35, vol = 0.5) => { tone(o, t, f * 2.2, dur, vol, 'sine', f * 0.5, 0.002, undefined, 0.15); noise(o, t, 0.04, vol * 0.6, 'lowpass', 900, 0.7, undefined, 0.001); };
/** Papel / tela: murmullo de ruido con modulación irregular. */
const rustle = (o: Out, t: number, dur: number, vol: number, hi = 5000) => { for (let k = 0; k < dur * 28; k++) noise(o, t + k * rand(0.02, 0.045), rand(0.012, 0.03), vol * rand(0.3, 1), 'bandpass', rand(2200, hi), 1.2, undefined, 0.002, 0.04); };
/** Trompeta/viento metal sintético: dientes de sierra desafinados con filtro que se abre. */
function brass(o: Out, t: number, f: number, dur: number, vol: number, wet = 0.3) {
  [-6, 6].forEach((d) => { const osc = o.c.createOscillator(); const g = o.c.createGain(); const q = o.c.createBiquadFilter();
    osc.type = 'sawtooth'; osc.frequency.value = f; osc.detune.value = d; q.type = 'lowpass'; q.frequency.setValueAtTime(f * 1.5, t); q.frequency.linearRampToValueAtTime(f * 6, t + 0.08); q.frequency.linearRampToValueAtTime(f * 3, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.04); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(q).connect(g); route(o, g, wet); osc.start(t); osc.stop(t + dur + 0.05); });
}
/** Voz de bocina/formante (sonido “bocina cómica”). */
function honk(o: Out, t: number, f: number, dur: number, vol: number) { tone(o, t, f, dur, vol, 'square', f * 0.96, 0.01, 1800, 0.1); tone(o, t, f * 1.5, dur, vol * 0.5, 'square', f * 1.44, 0.01, 1500, 0.1); noise(o, t, dur, vol * 0.15, 'bandpass', 900, 4); }
/** Motor: diente de sierra grave con trémolo (cilindros) y barrido de revoluciones. */
function motor(o: Out, t: number, f0: number, f1: number, dur: number, vol: number, rough = 28, lp = 900) {
  const osc = o.c.createOscillator(); const g = o.c.createGain(); const q = o.c.createBiquadFilter(); const l = o.c.createOscillator(); const lg = o.c.createGain();
  osc.type = 'sawtooth'; osc.frequency.setValueAtTime(f0, t); osc.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8); q.type = 'lowpass'; q.frequency.value = lp;
  l.frequency.value = rough; lg.gain.value = vol * 0.4; l.connect(lg).connect(g.gain);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.06); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(q).connect(g); route(o, g, 0.08); osc.start(t); l.start(t); osc.stop(t + dur + 0.05); l.stop(t + dur + 0.05);
  noise(o, t, dur, vol * 0.12, 'bandpass', 400, 1, 900);
}

const shimmer = (o: Out, t: number, base = 1318, n = 5, gap = 0.06, vol = 0.07) => { for (let i = 0; i < n; i++) bell(o, t + i * gap, base * Math.pow(1.122, i * 2), 0.7, vol, [1, 2.0, 3.0], 0.35, rand(-0.4, 0.4)); };
const cheers = (o: Out, t: number, dur: number, vol: number) => { for (let k = 0; k < dur * 14; k++) { const f = rand(500, 1400); noise(o, t + k * rand(0.05, 0.09), rand(0.12, 0.3), vol * rand(0.3, 1) * Math.sin((Math.PI * Math.min(1, (k * 0.07) / dur))), 'bandpass', f, 2.5, f * rand(0.8, 1.4), 0.03, 0.2, rand(-0.7, 0.7)); } };
const applause = (o: Out, t: number, dur: number, vol: number) => { const n = Math.floor(dur * 55); for (let k = 0; k < n; k++) { const x = k / n; const env = Math.min(1, x * 5) * (1 - Math.max(0, x - 0.75) * 4); noise(o, t + x * dur, rand(0.01, 0.025), vol * rand(0.3, 1) * Math.max(0, env), 'bandpass', rand(1800, 5200), 1.5, undefined, 0.001, 0.08, rand(-0.9, 0.9)); } };

type Fx = (o: Out, t: number, p: Required<Opt>) => void;
const FX: Record<SfxName, Fx> = {
  // ── dinero ──
  coins: (o, t, p) => { const n = 4 + Math.round(p.i * 14); for (let i = 0; i < n; i++) coin(o, t + i * rand(0.035, 0.075), rand(2200, 3400), 0.08 + p.i * 0.05); },
  cash: (o, t, p) => { // caja registradora: tecla, cajón que se desliza, campanilla y cascada de monedas; más intensa = más monedas, campana doble y brillo
    const k = rand(0.96, 1.05);
    noise(o, t, 0.04, 0.3, 'bandpass', 1800, 3); knock(o, t + 0.03, 360, 0.2); noise(o, t + 0.07, 0.22, 0.09, 'bandpass', 500, 1.2, 1400, 0.05);
    bell(o, t + 0.2, 2093 * k, 1.1, 0.16, [1, 2.0, 3.01, 4.2], 0.3); if (p.i > 0.3) bell(o, t + 0.27, 2637 * k, 0.9, 0.1, [1, 2.0], 0.3);
    const n = 5 + Math.round(p.i * 16); for (let i = 0; i < n; i++) coin(o, t + 0.34 + i * rand(0.03, 0.07), rand(2300, 3500), 0.09 + p.i * 0.05);
    if (p.i > 0.55) { shimmer(o, t + 0.5, 1568, 6, 0.05, 0.06); thump(o, t + 0.2, 70, 0.4, 0.22); }
    if (p.i > 0.85) { shimmer(o, t + 0.9, 2093, 5, 0.06, 0.05); applause(o, t + 0.6, 0.7, 0.05); }
  },
  loss: (o, t, p) => { // monedas que caen mal, descenso apagado y, si es grande, golpe sordo
    const n = 3 + Math.round(p.i * 6); for (let i = 0; i < n; i++) { const tt = t + i * rand(0.05, 0.1); bell(o, tt, rand(900, 1500), 0.2, 0.09, COIN, 0.1, rand(-0.4, 0.4)); noise(o, tt, 0.02, 0.05, 'lowpass', 2500); }
    tone(o, t + 0.05, 330, 0.55, 0.16, 'sawtooth', 150, 0.02, 700); tone(o, t + 0.05, 330 * 1.012, 0.55, 0.12, 'sawtooth', 148, 0.02, 700);
    if (p.i > 0.4) thump(o, t + 0.3, 70, 0.4, 0.3 + p.i * 0.2); if (p.i > 0.75) { tone(o, t + 0.45, 220, 0.8, 0.15, 'sawtooth', 90, 0.02, 500); }
  },
  spend: (o, t) => { for (let i = 0; i < 3; i++) coin(o, t + i * 0.06, 2400 - i * 300, 0.08); rustle(o, t, 0.15, 0.06); },
  buy: (o, t) => { // sello de contrato: crujir de papel, estampado (golpe + cuerpo), y confirmación en dos notas cálidas
    rustle(o, t, 0.18, 0.08); thump(o, t + 0.2, 130, 0.22, 0.5); knock(o, t + 0.2, 180, 0.5); noise(o, t + 0.21, 0.08, 0.2, 'bandpass', 1500, 2);
    bell(o, t + 0.42, 784, 0.9, 0.11, [1, 2.0, 3.0, 4.2], 0.3); bell(o, t + 0.54, 988, 1.1, 0.12, [1, 2.0, 3.0, 4.2], 0.3); coin(o, t + 0.7, 3000, 0.08);
  },
  build: (o, t) => { // martillazos con clavos y tablas
    for (let i = 0; i < 4; i++) { const tt = t + i * rand(0.11, 0.15); knock(o, tt, rand(200, 280), 0.38); bell(o, tt, rand(2600, 3200), 0.1, 0.05, [1, 2.4], 0.05); }
    noise(o, t + 0.55, 0.25, 0.07, 'bandpass', 800, 1.5, 300); knock(o, t + 0.62, 150, 0.3);
  },
  hotel: (o, t) => { // obra grande + remate festivo
    for (let i = 0; i < 7; i++) knock(o, t + i * rand(0.09, 0.12), rand(180, 300), 0.35);
    noise(o, t + 0.2, 0.7, 0.1, 'bandpass', 600, 1.3, 1800, 0.2); thump(o, t + 0.85, 80, 0.45, 0.4);
    [1047, 1319, 1568, 2093].forEach((f, i) => bell(o, t + 0.95 + i * 0.09, f, 1.2, 0.12, [1, 2.0, 3.0, 4.1], 0.35)); applause(o, t + 1.0, 0.9, 0.06);
  },
  passGo: (o, t) => { [1047, 1319, 1568].forEach((f, i) => bell(o, t + i * 0.1, f, 1.1, 0.13, [1, 2.0, 3.0, 4.1], 0.35)); for (let i = 0; i < 14; i++) coin(o, t + 0.25 + i * rand(0.04, 0.07), rand(2300, 3600), 0.09); shimmer(o, t + 0.3, 1760, 4, 0.07, 0.05); },
  jailIn: (o, t) => { // sirena corta, portazo de hierro y candado
    tone(o, t, 600, 0.35, 0.12, 'sawtooth', 900, 0.02, 2500); tone(o, t + 0.35, 900, 0.35, 0.12, 'sawtooth', 600, 0.02, 2500);
    thump(o, t + 0.55, 60, 0.5, 0.6); noise(o, t + 0.55, 0.06, 0.5, 'highpass', 2500); bell(o, t + 0.56, 180, 1.4, 0.3, [1, 2.32, 4.1, 6.3, 9.1], 0.3);
    noise(o, t + 0.95, 0.03, 0.4, 'bandpass', 3200, 7); noise(o, t + 1.04, 0.03, 0.35, 'bandpass', 2400, 7); knock(o, t + 1.1, 420, 0.25);
  },
  jailOut: (o, t) => { // llaves tintineando, cerrojo y bisagra que cede
    for (let i = 0; i < 9; i++) bell(o, t + i * rand(0.035, 0.07), rand(3000, 5200), 0.18, 0.06, [1, 1.9, 3.3], 0.1, rand(-0.5, 0.5));
    noise(o, t + 0.55, 0.03, 0.4, 'bandpass', 3000, 7); knock(o, t + 0.62, 520, 0.3); tone(o, t + 0.8, 260, 0.6, 0.1, 'sawtooth', 700, 0.1, 900); noise(o, t + 0.8, 0.55, 0.06, 'bandpass', 700, 8, 1800, 0.1);
    thump(o, t + 1.4, 80, 0.25, 0.3);
  },
  bankrupt: (o, t) => { // timbal, trombón descendente (wah-wah-wah-waaah), cristal roto
    thump(o, t, 70, 0.9, 0.7); const notes = [392, 370, 349, 262]; notes.forEach((f, i) => { brass(o, t + 0.3 + i * 0.33, f * 0.5, i === 3 ? 1.6 : 0.3, 0.12); });
    for (let i = 0; i < 12; i++) bell(o, t + 1.5 + i * rand(0.01, 0.04), rand(3500, 7000), 0.12, 0.04, [1, 1.7], 0.1, rand(-0.7, 0.7)); thump(o, t + 1.7, 50, 1.0, 0.5);
  },
  doubles: (o, t) => { [784, 988, 1175, 1568].forEach((f, i) => bell(o, t + i * 0.07, f, 0.9, 0.1, [1, 2.0, 3.0], 0.3)); noise(o, t, 0.4, 0.1, 'bandpass', 1500, 2, 6000, 0.15); coin(o, t + 0.35, 3200, 0.1); coin(o, t + 0.42, 3800, 0.08); },
  tradeOk: (o, t) => { for (let k = 0; k < 8; k++) noise(o, t + k * 0.03, 0.04, 0.06, 'bandpass', rand(3000, 6000), 3); thump(o, t + 0.35, 140, 0.2, 0.4); knock(o, t + 0.35, 200, 0.35); bell(o, t + 0.5, 880, 0.9, 0.1, [1, 2.0, 3.0], 0.3); bell(o, t + 0.6, 1175, 1.0, 0.1, [1, 2.0, 3.0], 0.3); },
  tradeNo: (o, t) => { rustle(o, t, 0.35, 0.12, 6500); thump(o, t + 0.35, 100, 0.2, 0.35); tone(o, t + 0.4, 200, 0.3, 0.12, 'sawtooth', 120, 0.01, 600); },
  win: (o, t) => { // fanfarria original en Do mayor, redoble, aplausos y confeti
    for (let i = 0; i < 10; i++) noise(o, t + i * 0.035, 0.05, 0.12, 'bandpass', 3000, 1.5);
    [[523, 0.4, 0.2], [659, 0.55, 0.2], [784, 0.7, 0.2], [1047, 0.9, 0.8]].forEach(([f, at, d]) => { brass(o, t + at, f, d, 0.1); brass(o, t + at, f / 2, d, 0.07); });
    [[1047, 1.0], [1319, 1.0], [1568, 1.0]].forEach(([f, at]) => brass(o, t + at + 0.45, f, 1.1, 0.07)); thump(o, t + 0.9, 90, 0.6, 0.5); bell(o, t + 1.4, 2093, 2, 0.1, [1, 2.0, 3.0, 4.2], 0.4);
    applause(o, t + 1.0, 2.6, 0.09); for (let i = 0; i < 10; i++) noise(o, t + 1.2 + i * rand(0.1, 0.3), 0.05, 0.25, 'bandpass', rand(800, 2500), 1.4);
  },
  gavel: (o, t) => { knock(o, t, 300, 0.7, 0.2); noise(o, t, 0.05, 0.3, 'highpass', 3000); },
  dice: (o, t, p) => { // dados en la mano (traqueteo), rebotes sobre madera con separación creciente y asentamiento
    for (let k = 0; k < 14; k++) noise(o, t + k * 0.022, 0.03, 0.09 + k * 0.004, 'bandpass', rand(1800, 4500), 3, undefined, 0.002, 0.05);
    let at = 0.4; let gap = 0.1; let v = 0.55 * (0.8 + p.i * 0.4);
    for (let i = 0; i < 8; i++) { knock(o, t + at, rand(190, 270), v, 0.1, rand(-0.3, 0.3)); noise(o, t + at, 0.015, v * 0.4, 'highpass', 4500); at += gap; gap *= 0.72; v *= 0.7; }
    knock(o, t + at + 0.03, 170, 0.28); noise(o, t + 0.4, 0.8, 0.04, 'bandpass', 700, 1, 300, 0.1);
  },
  // ── cartas ──
  chest: (o, t) => { // cofre mágico: cerradura, bisagra que cruje, tapa que cae hacia atrás y luz que sube
    noise(o, t, 0.03, 0.35, 'bandpass', 3300, 8); knock(o, t + 0.1, 520, 0.2); tone(o, t + 0.2, 180, 0.5, 0.1, 'sawtooth', 560, 0.1, 900); noise(o, t + 0.2, 0.5, 0.07, 'bandpass', 650, 9, 1500, 0.1);
    knock(o, t + 0.72, 120, 0.5, 0.25); thump(o, t + 0.72, 90, 0.3, 0.3); [1047, 1319, 1568, 2093, 2637].forEach((f, i) => bell(o, t + 0.78 + i * 0.07, f, 1.1, 0.09, [1, 2.0, 3.0], 0.4, -0.5 + i * 0.25));
    noise(o, t + 0.75, 1.0, 0.08, 'bandpass', 1000, 2, 7000, 0.4, 0.3);
  },
  reveal: (o, t) => { noise(o, t, 0.5, 0.1, 'bandpass', 800, 2, 5000, 0.2, 0.25); [784, 988, 1175, 1568].forEach((f, i) => bell(o, t + 0.25 + i * 0.07, f, 1.0, 0.09, [1, 2.0, 3.0], 0.4)); },
  shuffle: (o, t) => { for (let k = 0; k < 24; k++) noise(o, t + k * 0.018 + (k > 12 ? 0.06 : 0), 0.025, 0.12, 'bandpass', rand(2500, 6500), 1.3, undefined, 0.002, 0.05, rand(-0.4, 0.4)); knock(o, t + 0.55, 330, 0.2); tone(o, t + 0.6, 311, 1.2, 0.06, 'sine', 294, 0.2, undefined, 0.5, [5, 3]); tone(o, t + 0.6, 330, 1.2, 0.05, 'sine', 311, 0.2, undefined, 0.5, [4.5, 3]); },
  event: (o, t) => { thump(o, t, 80, 0.5, 0.35); [523, 659, 784].forEach((f, i) => brass(o, t + 0.05 + i * 0.12, f, 0.35, 0.07)); bell(o, t + 0.45, 1047, 1.2, 0.1, [1, 2.0, 3.0], 0.4); },
  // ── cartas especiales ──
  potOfGold: (o, t) => { for (let i = 0; i < 22; i++) coin(o, t + i * rand(0.035, 0.07), rand(2200, 3600), 0.1); shimmer(o, t + 0.2, 1047, 7, 0.07, 0.08); bell(o, t + 0.5, 1568, 2, 0.1, [1, 2.0, 3.0, 4.2], 0.45); },
  deathNote: (o, t) => { // susurros, zumbido grave con trémolo, campana oscura, pluma que rasca y golpe de libro
    tone(o, t, 55, 2.4, 0.22, 'sawtooth', 48, 0.6, 240, 0.3, undefined); tone(o, t, 58.6, 2.4, 0.16, 'sawtooth', 50, 0.6, 240, 0.3);
    for (let k = 0; k < 18; k++) noise(o, t + k * rand(0.05, 0.1), rand(0.05, 0.12), 0.05, 'bandpass', rand(3500, 6500), 6, undefined, 0.02, 0.3, rand(-0.9, 0.9));
    bell(o, t + 0.5, 156, 3, 0.18, [1, 1.5, 2.43, 3.9], 0.5); for (let k = 0; k < 7; k++) noise(o, t + 1.0 + k * 0.05, 0.05, 0.08, 'bandpass', rand(4000, 7000), 4);
    thump(o, t + 1.5, 70, 0.5, 0.45); knock(o, t + 1.5, 140, 0.4);
  },
  bazooka: (o, t) => { // silbido del cohete, explosión (grave + ruido) y escombros
    noise(o, t, 0.5, 0.2, 'bandpass', 500, 3, 3600, 0.05); const b = t + 0.55;
    noise(o, b, 1.6, 0.8, 'lowpass', 2600, 0.7, 60, 0.004, 0.3); tone(o, b, 90, 1.1, 0.8, 'sine', 24, 0.004); noise(o, b, 0.15, 0.5, 'highpass', 1500);
    for (let i = 0; i < 12; i++) knock(o, b + 0.2 + i * rand(0.04, 0.1), rand(300, 900), rand(0.06, 0.16)); thump(o, b + 0.02, 45, 1.2, 0.7);
  },
  antidado: (o, t) => { // cinta que se rebobina: chirrido descendente con tartamudeo
    for (let i = 0; i < 7; i++) tone(o, t + i * 0.065, 1700 - i * 200, 0.09, 0.07, 'sawtooth', 600 - i * 70, 0.004, 2600); noise(o, t, 0.6, 0.1, 'bandpass', 3200, 3, 400, 0.02); knock(o, t + 0.55, 250, 0.3); tone(o, t + 0.5, 320, 0.4, 0.12, 'triangle', 140);
  },
  pasoDoble: (o, t) => { tone(o, t, 240, 0.4, 0.1, 'sawtooth', 1900, 0.02, 3000); tone(o, t + 0.17, 340, 0.4, 0.1, 'sawtooth', 2700, 0.02, 3600); noise(o, t, 0.6, 0.15, 'bandpass', 500, 2, 7000, 0.1); bell(o, t + 0.55, 1568, 0.7, 0.1, [1, 2.0, 3.0], 0.3); coin(o, t + 0.62, 3200, 0.08); },
  swap: (o, t) => { noise(o, t, 0.35, 0.12, 'bandpass', 800, 3, 3000, 0.05, 0.2, -0.8); noise(o, t + 0.18, 0.35, 0.12, 'bandpass', 3000, 3, 800, 0.05, 0.2, 0.8); shimmer(o, t + 0.45, 1175, 3, 0.07, 0.07); },
  freeze: (o, t) => { for (let i = 0; i < 14; i++) bell(o, t + i * 0.03, rand(3500, 7500), 0.5, 0.045, [1, 2.7], 0.5, rand(-0.8, 0.8)); noise(o, t, 0.9, 0.09, 'highpass', 5000, 1, 9000, 0.3, 0.4); thump(o, t + 0.5, 150, 0.3, 0.2); },
  audit: (o, t) => { for (let i = 0; i < 5; i++) { knock(o, t + i * 0.09, 700 + i * 60, 0.15); } rustle(o, t + 0.1, 0.4, 0.06); bell(o, t + 0.55, 1397, 0.8, 0.08, [1, 2.0, 3.0], 0.3); },
  smartInvest: (o, t) => { for (let i = 0; i < 6; i++) coin(o, t + i * 0.07, 2300 + i * 220, 0.08); [659, 784, 988, 1319].forEach((f, i) => bell(o, t + 0.1 + i * 0.1, f, 0.9, 0.09, [1, 2.0, 3.0], 0.3)); },
  repair: (o, t) => { for (let i = 0; i < 4; i++) { knock(o, t + i * 0.13, rand(220, 280), 0.33); bell(o, t + i * 0.13, 3000, 0.1, 0.04, [1, 2.3], 0.05); } shimmer(o, t + 0.6, 988, 3, 0.07, 0.07); },
  mirror: (o, t) => { bell(o, t, 3136, 1.2, 0.12, [1, 2.0, 2.4, 3.9], 0.5); bell(o, t + 0.08, 4186, 1.0, 0.07, [1, 2.0], 0.5); noise(o, t, 0.5, 0.06, 'highpass', 6000, 1, 9000, 0.1, 0.3); },
  precisionDie: (o, t) => { for (let i = 0; i < 4; i++) knock(o, t + i * 0.14, 210 + i * 25, 0.3 - i * 0.04); bell(o, t + 0.7, 2349, 0.7, 0.1, [1, 2.0], 0.3); },
  emergencyBank: (o, t) => { thump(o, t, 80, 0.3, 0.4); knock(o, t, 140, 0.4); for (let i = 0; i < 12; i++) coin(o, t + 0.2 + i * 0.05, rand(2300, 3300), 0.1); bell(o, t + 0.1, 1319, 1.0, 0.1, [1, 2.0, 3.0], 0.3); },
  luckSteal: (o, t) => { noise(o, t, 0.3, 0.1, 'bandpass', 600, 3, 2500, 0.05, 0.2); for (let i = 0; i < 3; i++) coin(o, t + 0.25 + i * 0.07, 2500 + i * 300, 0.09); rustle(o, t + 0.1, 0.25, 0.07); tone(o, t + 0.5, 440, 0.4, 0.07, 'triangle', 330, 0.02, 1500); },
  lastChance: (o, t) => { tone(o, t, 60, 1.0, 0.25, 'sine', 66, 0.05); tone(o, t + 0.3, 60, 0.9, 0.25, 'sine', 68, 0.05); [523, 659, 784, 1047].forEach((f, i) => brass(o, t + 0.9 + i * 0.1, f, 0.8, 0.06)); shimmer(o, t + 1.2, 1568, 5, 0.06, 0.07); },
  // ── avisos ──
  warn: (o, t) => { tone(o, t, 880, 0.12, 0.16, 'triangle', undefined, 0.004, 3000); tone(o, t + 0.14, 880, 0.12, 0.16, 'triangle', undefined, 0.004, 3000); knock(o, t, 1200, 0.08); },
  timeout: (o, t) => { tone(o, t, 392, 0.18, 0.2, 'triangle', undefined, 0.004, 2500); tone(o, t + 0.17, 262, 0.4, 0.22, 'triangle', 220, 0.004, 2000); thump(o, t + 0.2, 100, 0.3, 0.3); },
  turn: (o, t) => { [523, 659, 784].forEach((f, i) => bell(o, t + i * 0.09, f, 0.7, 0.08, [1, 2.0, 3.0], 0.25)); },
  error: (o, t) => { knock(o, t, 140, 0.25); tone(o, t, 180, 0.2, 0.1, 'sawtooth', 120, 0.005, 800); },
  click: (o, t) => { noise(o, t, 0.02, 0.12, 'bandpass', 2600, 3); knock(o, t, 800, 0.05); },
};

/* ───────── Sonido de cada casilla (al aterrizar) ───────── */
export type TileKind = 'station' | 'electric' | 'water' | 'eco' | 'commercial' | 'residential' | 'luxury' | 'jail' | 'parking' | 'go' | 'tax' | 'chest' | 'chance' | 'gotojail';
const birds = (o: Out, t: number, n: number, base: number) => { for (let i = 0; i < n; i++) { const at = t + i * rand(0.12, 0.3) + (i % 3 === 2 ? 0.2 : 0); const f = base * rand(0.85, 1.25); tone(o, at, f, 0.09, 0.05, 'sine', f * rand(1.2, 1.6), 0.005, undefined, 0.2, [rand(20, 40), f * 0.05]); tone(o, at + 0.1, f * 1.3, 0.07, 0.04, 'sine', f * 0.9, 0.005, undefined, 0.2); } };
const TILE: Record<TileKind, (o: Out, t: number, v: number) => void> = {
  station: (o, t, v) => { // tren: traqueteo rítmico, silbato de dos tonos y acople de vagones
    const gap = 0.17 + (v % 3) * 0.02; noise(o, t, 1.9, 0.12, 'lowpass', 320, 0.8, 140, 0.4);
    for (let i = 0; i < 9; i++) noise(o, t + i * gap, 0.1, 0.16 - i * 0.008, 'bandpass', 700, 1.6, 300, 0.01, 0.1);
    const w = 520 + (v % 5) * 22; tone(o, t + 0.2, w, 0.85, 0.09, 'sawtooth', w * 0.99, 0.04, 1600, 0.3, [6, 4]); tone(o, t + 0.2, w * 1.26, 0.85, 0.07, 'sawtooth', w * 1.25, 0.04, 1600, 0.3, [6, 4]);
    knock(o, t + 1.3, 130, 0.35); knock(o, t + 1.45, 150, 0.3); bell(o, t + 1.55, 260, 0.7, 0.1, [1, 2.4, 4.7], 0.2);
  },
  electric: (o, t, v) => { // transformador: zumbido de 100/200 Hz, chisporroteo y descarga
    tone(o, t, 100, 1.8, 0.11, 'sawtooth', 100, 0.1, 500); tone(o, t, 200 + v, 1.8, 0.05, 'square', 200, 0.1, 700);
    for (let i = 0; i < 16 + (v % 6); i++) noise(o, t + rand(0.1, 1.7), rand(0.01, 0.03), rand(0.06, 0.2), 'highpass', rand(3000, 6500), 2, undefined, 0.001);
    tone(o, t + 0.3, 2400, 0.25, 0.06, 'sawtooth', 300, 0.003, 4000); noise(o, t + 0.3, 0.2, 0.12, 'bandpass', 2500, 2, 400);
  },
  water: (o, t, v) => { // agua por tuberías: burbujas ascendentes, flujo y golpe de tubo
    noise(o, t, 1.8, 0.12, 'bandpass', 600 + (v % 4) * 90, 0.8, 1100, 0.3);
    for (let i = 0; i < 22; i++) { const f = rand(350, 900); tone(o, t + rand(0, 1.7), f, 0.08, 0.05, 'sine', f * rand(1.8, 2.8), 0.005, undefined, 0.2, undefined, rand(-0.5, 0.5)); }
    knock(o, t + 0.1, 160 + (v % 3) * 20, 0.35); bell(o, t + 0.1, 200, 0.6, 0.08, [1, 2.6, 4.3], 0.3);
  },
  eco: (o, t, v) => { // calle económica: tráfico que pasa, claxon lejano y ambiente urbano
    noise(o, t, 2.0, 0.1, 'bandpass', 250, 0.8, 700, 0.5); noise(o, t + 0.9, 1.5, 0.08, 'bandpass', 800, 0.8, 300, 0.5);
    honk(o, t + 0.6 + (v % 3) * 0.15, 330 + (v % 4) * 30, 0.2, 0.05); honk(o, t + 1.4, 420, 0.12, 0.04); for (let i = 0; i < 4; i++) knock(o, t + 0.3 + i * 0.4, 500, 0.06);
  },
  commercial: (o, t, v) => { // tienda: murmullo de gente, campanilla de puerta y caja registradora
    cheers(o, t, 1.6, 0.05); bell(o, t, 2349 + (v % 5) * 40, 0.9, 0.09, [1, 2.0, 3.0], 0.2); bell(o, t + 0.12, 3136, 0.7, 0.06, [1, 2.0], 0.2);
    noise(o, t + 0.9, 0.03, 0.2, 'bandpass', 1800, 3); knock(o, t + 0.95, 380, 0.15); bell(o, t + 1.05, 2093, 0.9, 0.09, [1, 2.0, 3.0], 0.25); for (let i = 0; i < 4; i++) coin(o, t + 1.25 + i * 0.06, rand(2400, 3200), 0.07);
  },
  residential: (o, t, v) => { birds(o, t, 9 + (v % 4), 2400 + (v % 6) * 140); noise(o, t, 2.0, 0.025, 'bandpass', 900, 0.6, 400, 0.6, 0.3); tone(o, t + 1.4, 880 + (v % 3) * 40, 0.5, 0.025, 'sine', 870, 0.1, undefined, 0.5); },
  luxury: (o, t, v) => { // deportivo que acelera, derrape y arpegio elegante
    motor(o, t, 70 + (v % 3) * 6, 360, 1.3, 0.22, 34, 1500); noise(o, t + 1.0, 0.35, 0.07, 'bandpass', 3800, 3, 2500, 0.05);
    [523, 659, 784, 988, 1319].forEach((f, i) => { bell(o, t + 0.9 + i * 0.08, f * (1 + (v % 3) * 0.06), 1.2, 0.07, [1, 2.0, 3.0], 0.45, -0.4 + i * 0.2); });
  },
  jail: (o, t) => { bell(o, t, 180, 1.5, 0.3, [1, 2.32, 4.1, 6.3, 9.1], 0.3); for (let i = 0; i < 6; i++) bell(o, t + 0.2 + i * 0.07, rand(500, 900), 0.4, 0.1, [1, 2.5, 4.4], 0.1, rand(-0.5, 0.5)); tone(o, t + 0.9, 650, 0.45, 0.1, 'sawtooth', 930, 0.02, 2500); tone(o, t + 1.35, 930, 0.45, 0.1, 'sawtooth', 650, 0.02, 2500); },
  gotojail: (o, t) => { tone(o, t, 600, 0.35, 0.12, 'sawtooth', 960, 0.02, 2500); tone(o, t + 0.35, 960, 0.35, 0.12, 'sawtooth', 600, 0.02, 2500); thump(o, t + 0.8, 60, 0.5, 0.55); bell(o, t + 0.8, 170, 1.2, 0.25, [1, 2.32, 4.1, 6.3], 0.3); },
  parking: (o, t) => { motor(o, t, 90, 48, 1.2, 0.2, 18, 600); for (let i = 0; i < 3; i++) knock(o, t + 1.0 + i * 0.12, 90, 0.2); for (let i = 0; i < 6; i++) noise(o, t + 1.3 + i * (0.06 - i * 0.005), 0.015, 0.2, 'bandpass', 2800, 5); thump(o, t + 1.7, 70, 0.2, 0.2); },
  go: (o, t) => { honk(o, t, 600, 0.35, 0.08); cheers(o, t, 1.4, 0.08); [1047, 1319, 1568].forEach((f, i) => bell(o, t + i * 0.1, f, 1.0, 0.12, [1, 2.0, 3.0, 4.1], 0.35)); for (let i = 0; i < 16; i++) coin(o, t + 0.3 + i * rand(0.04, 0.07), rand(2300, 3600), 0.09); },
  tax: (o, t) => { rustle(o, t, 0.3, 0.07); thump(o, t + 0.35, 120, 0.2, 0.5); knock(o, t + 0.35, 190, 0.5); thump(o, t + 0.75, 110, 0.2, 0.45); knock(o, t + 0.75, 180, 0.45); noise(o, t + 1.1, 0.12, 0.1, 'bandpass', 1500, 1.5, 400); },
  chest: (o, t) => { FX.chest(o, t, { i: 0.5, v: 0 }); },
  chance: (o, t) => { FX.shuffle(o, t, { i: 0.5, v: 0 }); },
};
/** Clasificación de una casilla para el sonido: según su tipo y el color de su grupo. */
export function tileKindOf(t: { type: string; color?: string }, colorIndex: (c?: string) => number): TileKind {
  switch (t.type) {
    case 'station': return 'station'; case 'utility': return /agua/i.test((t as { name?: string }).name ?? '') ? 'water' : 'electric';
    case 'go': return 'go'; case 'jail': return 'jail'; case 'gotojail': return 'gotojail'; case 'parking': return 'parking'; case 'tax': return 'tax'; case 'chest': return 'chest'; case 'chance': return 'chance';
    default: { const ci = colorIndex(t.color); return ci <= 1 ? 'eco' : ci <= 3 ? 'commercial' : ci <= 5 ? 'residential' : 'luxury'; }
  }
}

/* ───────── Sonidos de las fichas 3D durante el desplazamiento ───────── */
const TOKEN: Record<string, (o: Out, t: number, steps: number) => void> = {
  deportivo: (o, t, n) => { motor(o, t, 80, 420, Math.min(1.6, 0.5 + n * 0.1), 0.17, 38, 1700); noise(o, t + 0.05, 0.25, 0.04, 'bandpass', 3500, 3); },
  clasico: (o, t, n) => { motor(o, t, 55, 130, Math.min(1.6, 0.6 + n * 0.1), 0.18, 12, 520); honk(o, t + 0.1, 420, 0.22, 0.06); },
  combi: (o, t, n) => { motor(o, t, 45, 110, Math.min(1.6, 0.6 + n * 0.1), 0.2, 9, 420); honk(o, t + 0.1, 360, 0.1, 0.07); honk(o, t + 0.25, 360, 0.18, 0.07); },
  coupe: (o, t, n) => { motor(o, t, 70, 240, Math.min(1.5, 0.5 + n * 0.1), 0.13, 22, 1000); },
  futurista: (o, t, n) => { const d = Math.min(1.6, 0.5 + n * 0.1); tone(o, t, 180, d, 0.1, 'sawtooth', 1400, 0.05, 2400, 0.3); tone(o, t, 183, d, 0.08, 'triangle', 1420, 0.05, 2400, 0.3); noise(o, t, d, 0.05, 'bandpass', 2000, 4, 7000, 0.1, 0.3); },
  caballo: (o, t, n) => { for (let i = 0; i < Math.min(n, 12) * 2; i++) { const g = i % 2 ? 0.07 : 0.1; knock(o, t + Math.floor(i / 2) * 0.17 + (i % 2) * 0.06, i % 2 ? 330 : 290, g); } if (Math.random() < 0.3) { tone(o, t + 0.1, 700, 0.5, 0.05, 'sawtooth', 1500, 0.05, 2200, 0.2, [9, 40]); } },
  cadena: (o, t, n) => { for (let i = 0; i < Math.min(n, 12) * 2; i++) bell(o, t + i * 0.085, rand(2200, 3800), 0.14, 0.055, [1, 2.7, 4.9], 0.1, rand(-0.5, 0.5)); },
  rubik: (o, t, n) => { for (let i = 0; i < Math.min(n, 12); i++) { noise(o, t + i * 0.16, 0.02, 0.12, 'bandpass', 3000, 4); knock(o, t + i * 0.16 + 0.04, 900, 0.07); } },
  payaso: (o, t, n) => { honk(o, t, 520, 0.14, 0.1); honk(o, t + 0.18, 660, 0.2, 0.1); for (let i = 0; i < Math.min(n, 12); i++) tone(o, t + 0.3 + i * 0.15, 900 + (i % 2) * 300, 0.07, 0.05, 'sine', 1400, 0.005); },
  chuyin: (o, t, n) => { for (let i = 0; i < Math.min(n, 8); i++) tone(o, t + i * 0.2, 220, 0.28, 0.1, 'sine', 560, 0.01, 1500, 0.15, [14, 40]); tone(o, t + Math.min(n, 8) * 0.2, 1300, 0.35, 0.08, 'sine', 300, 0.01); },
};

/* ───────── Reproductor ───────── */
function buildOut(c: Ctx, dest: AudioNode, name?: string): Out {
  const g = c.createGain(); g.gain.value = (name && LEVEL[name as SfxName]) || 1; g.connect(dest);
  const rev = makeReverb(c, 1.6); const rg = c.createGain(); rg.gain.value = 0.55; rev.connect(rg).connect(dest);
  return { c, dest: g, rev };
}
const LEVEL: Partial<Record<SfxName, number>> = { jailIn: 0.8, bazooka: 0.6, win: 0.9, bankrupt: 0.9, dice: 1.1, antidado: 1.4, pasoDoble: 1.4, reveal: 1.6, turn: 1.8, click: 1.5, error: 1.5, warn: 1.3 };
export const SFX_NAMES = Object.keys(FX) as SfxName[];
export const TILE_KINDS = Object.keys(TILE) as TileKind[];
export const TOKEN_SOUNDS = Object.keys(TOKEN);
/** Renderiza un efecto en cualquier contexto (también OfflineAudioContext, para las pruebas). */
export function renderSfx(c: Ctx, dest: AudioNode, name: SfxName, at = 0, opt: Opt = {}) { FX[name](buildOut(c, dest, name), at + 0.01, { i: opt.i ?? 0.5, v: opt.v ?? 0 }); }
export function renderTile(c: Ctx, dest: AudioNode, kind: TileKind, v = 0, level = 0, at = 0) { playTileOn(buildOut(c, dest), at + 0.01, kind, v, level); }
export function renderToken(c: Ctx, dest: AudioNode, piece: string, steps = 6, at = 0) { TOKEN[piece]?.(buildOut(c, dest), at + 0.01, steps); }

let ctx: AudioContext | null = null; let master: GainNode | null = null; let bus: Out | null = null;
const last = new Map<string, number>();
let volume = 0.8;
export const setSfxVolume = (v: number) => { volume = Math.min(1, Math.max(0, v)); if (master) master.gain.value = volume; };
export const getSfxVolume = () => volume;

function engine(): AudioContext | null {
  try {
    if (!ctx) {
      ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = volume;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.knee.value = 12;
      master.connect(comp).connect(ctx.destination);
      const rev = makeReverb(ctx, 1.6); const rg = ctx.createGain(); rg.gain.value = 0.5; rev.connect(rg).connect(master);
      bus = { c: ctx, dest: master, rev };
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}
/** Contexto de audio y salida general (volumen de efectos incluido): las canciones al tirar los dados se conectan aquí. */
export function audioOut(): { c: AudioContext; dest: AudioNode } | null { const c = engine(); return c && master ? { c, dest: master } : null; }
if (typeof window !== 'undefined') window.addEventListener('pointerdown', () => { engine(); }, { once: true, capture: true });
const gated = (key: string, ms: number) => { const now = performance.now(); if (now - (last.get(key) ?? -1e9) < ms) return false; last.set(key, now); return true; };
const withLevel = (name: string, f: (o: Out) => void) => { if (!bus) return; const g = bus.c.createGain(); g.gain.value = LEVEL[name as SfxName] ?? 1; g.connect(bus.dest); f({ c: bus.c, dest: g, rev: bus.rev }); };

/** Reproduce un efecto. Un mismo efecto no se repite dentro de 120 ms. `i` = intensidad 0..1 (p. ej. según el monto). */
export function sfx(name: SfxName, enabled = true, opt: Opt = {}) {
  if (!enabled || !gated(name, 120)) return;
  const c = engine(); if (!c || !bus) return;
  try { withLevel(name, (o) => FX[name](o, c.currentTime + 0.005, { i: opt.i ?? 0.5, v: opt.v ?? 0 })); } catch { /* sin audio */ }
}
/** Intensidad según el monto: $50 suena modesto, $2.000 suena a premio gordo. */
export const amountIntensity = (n: number) => Math.min(1, Math.max(0, (Math.log10(Math.max(10, Math.abs(n))) - 1.3) / 2.2));
export const moneySfx = (delta: number, enabled: boolean) => { if (delta > 0) sfx('cash', enabled, { i: amountIntensity(delta) }); else if (delta < 0) sfx('loss', enabled, { i: amountIntensity(delta) }); };

function playTileOn(o: Out, t: number, kind: TileKind, v: number, level: number) {
  TILE[kind](o, t, v);
  if (level > 0 && level < 5) { for (let i = 0; i < Math.min(4, level + 1); i++) knock(o, t + 0.2 + i * 0.12, rand(220, 280), 0.18); noise(o, t + 0.2, 0.3, 0.04, 'bandpass', 900, 1.3, 400); }
  if (level >= 5) { bell(o, t + 0.25, 3136, 1.0, 0.1, [1, 2.0, 3.0], 0.3); bell(o, t + 0.45, 3136, 1.1, 0.1, [1, 2.0, 3.0], 0.3); noise(o, t + 0.24, 0.03, 0.2, 'bandpass', 2500, 4); }
}
/** Sonido ambiental de la casilla de destino (1–3 s). `v` = número de casilla (cada una suena algo distinta). `level` = casas (1–4) u hotel (5). */
export function tileSound(kind: TileKind, v: number, level: number, enabled = true) {
  if (!enabled || !gated('tile', 400)) return; const c = engine(); if (!c || !bus) return;
  try { withLevel('tile', (o) => playTileOn(o, c.currentTime + 0.005, kind, v, level)); } catch { /* sin audio */ }
}
export function tokenSound(piece: string, steps: number, enabled = true) {
  if (!enabled || !TOKEN[piece] || !gated('token', 600)) return; const c = engine(); if (!c || !bus) return;
  try { withLevel('token', (o) => { const g = o.c.createGain(); g.gain.value = 0.6; g.connect(o.dest); TOKEN[piece]({ ...o, dest: g }, c.currentTime + 0.005, steps); }); } catch { /* sin audio */ }
}

/* ───────── Ambiente discreto según el escenario 3D ───────── */
let amb: { stop: () => void; id: string } | null = null;
export function setAmbient(id: string | null, enabled: boolean) {
  if (amb && (amb.id !== id || !enabled)) { amb.stop(); amb = null; }
  if (!enabled || !id || amb) return; const c = engine(); if (!c || !master) return;
  const src = c.createBufferSource(); src.buffer = noiseFor(c); src.loop = true; const f = c.createBiquadFilter(); const g = c.createGain();
  f.type = 'bandpass'; f.frequency.value = id === 'studio' ? 220 : 350; f.Q.value = 0.5; g.gain.value = 0.012; src.connect(f).connect(g).connect(master); src.start();
  const iv = setInterval(() => { if (document.hidden || !bus) return; const o = { ...bus, dest: bus.dest }; const t = c.currentTime + 0.02;
    if (id === 'studio') { if (Math.random() < 0.5) tone(o, t, rand(900, 1500), 0.8, 0.008, 'sine', undefined, 0.2, undefined, 0.6, [4, 4]); }
    else { if (Math.random() < 0.4) birds(o, t, 2, 3000); else knock(o, t, rand(500, 800), 0.012); } }, 9000);
  amb = { id, stop: () => { clearInterval(iv); try { g.gain.setTargetAtTime(0, c.currentTime, 0.3); src.stop(c.currentTime + 1.5); } catch { /* */ } } };
}

/** Compatibilidad con el código anterior. */
export function beep(kind: 'dice' | 'money' | 'turn' | 'error', enabled: boolean) { sfx(kind === 'money' ? 'coins' : kind, enabled); }
