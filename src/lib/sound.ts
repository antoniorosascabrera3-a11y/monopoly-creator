let ctx: AudioContext | null = null;
export function beep(kind: 'dice' | 'money' | 'turn' | 'error', enabled: boolean) {
  if (!enabled) return;
  try {
    ctx ??= new AudioContext();
    const notes: Record<string, number[]> = { dice: [220, 180, 260], money: [660, 880], turn: [523, 659, 784], error: [160] };
    notes[kind].forEach((f, i) => {
      const o = ctx!.createOscillator(); const g = ctx!.createGain();
      o.frequency.value = f; o.type = kind === 'error' ? 'sawtooth' : 'triangle';
      g.gain.setValueAtTime(0.0001, ctx!.currentTime + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.12, ctx!.currentTime + i * 0.09 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx!.currentTime + i * 0.09 + 0.12);
      o.connect(g).connect(ctx!.destination); o.start(ctx!.currentTime + i * 0.09); o.stop(ctx!.currentTime + i * 0.09 + 0.14);
    });
  } catch { /* sin audio */ }
}
