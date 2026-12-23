import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../lib/ctx';
import { fmtNum } from '../lib/i18n';

/* ───────── Dinero flotante ───────── */
export interface Float { key: string; pid: string; delta: number; x: number; y: number }
/** Cantidad flotante verde/roja junto al panel del jugador. Dura ~1,5 s; las grandes son más intensas. */
export function MoneyFloats({ floats }: { floats: Float[] }) {
  const { particles } = useApp();
  return (
    <div className="pointer-events-none fixed inset-0 z-[65] overflow-hidden" aria-hidden>
      <AnimatePresence>
        {floats.map((f) => {
          const gain = f.delta > 0; const big = Math.min(1, Math.log10(Math.max(10, Math.abs(f.delta))) / 3.4); const size = 22 + big * 20;
          const col = gain ? '#22e06b' : '#ff3b4a';
          return (
            <div key={f.key} className="absolute" style={{ left: f.x, top: f.y, width: 0, height: 0 }}><motion.div className="absolute -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-0.5 font-black tabular-nums" style={{ left: 0, top: 0, color: col, fontSize: size * 0.8, background: 'rgba(12,16,28,.88)', border: `2px solid ${col}`, boxShadow: `0 0 ${8 + big * 16}px ${col}88`, lineHeight: 1.2 }}
              initial={gain ? { y: 0, scale: 0.4, opacity: 0 } : { y: -6, scale: 1.8, opacity: 0, x: 0 }}
              animate={gain ? { y: -70 - big * 30, scale: [0.4, 1.35, 1], opacity: [0, 1, 1, 0] } : { y: [-6, 0, 36], scale: [1.8, 1, 0.95], opacity: [0, 1, 1, 0], x: [0, -5, 5, -3, 0] }}
              exit={{ opacity: 0 }} transition={{ duration: 1.5, times: [0, 0.2, 0.7, 1] }}>
              {gain ? '+' : '−'}${fmtNum(Math.abs(f.delta))}
              {gain && particles && Array.from({ length: 3 + Math.round(big * 6) }, (_, i) => (
                <motion.span key={i} className="absolute left-1/2 top-1/2 h-2.5 w-2.5 rounded-full" style={{ background: 'radial-gradient(circle at 35% 30%, #fff6b0, #e0a100)', boxShadow: '0 0 6px #ffd23f' }}
                  initial={{ x: 0, y: 0, opacity: 0 }} animate={{ x: (i - 4) * 12, y: [0, -30 - (i % 3) * 14, 20], opacity: [0, 1, 0] }} transition={{ duration: 1.2, delay: 0.1 + i * 0.04 }} />
              ))}
            </motion.div></div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

/** Número que sube o baja progresivamente (≈0,8 s). */
export function CountUp({ value, ms = 800 }: { value: number; ms?: number }) {
  const [shown, setShown] = useState(value); const from = useRef(value); const raf = useRef(0);
  useEffect(() => {
    const a = from.current, b = value; if (a === b) return; const t0 = performance.now();
    // k nunca es negativo: el primer cuadro puede traer una hora anterior a t0 y el número bajaría un instante
    const step = (t: number) => { const k = Math.max(0, Math.min(1, (t - t0) / ms)); const e = 1 - Math.pow(1 - k, 3); const v = Math.round(a + (b - a) * e); setShown(v); from.current = v; if (k < 1) raf.current = requestAnimationFrame(step); };
    raf.current = requestAnimationFrame(step); return () => cancelAnimationFrame(raf.current);
  }, [value, ms]);
  return <>{fmtNum(shown)}</>;
}

/** Posición (en pantalla) del panel de un jugador, para anclar el número flotante. */
export function anchorOf(pid: string): { x: number; y: number } {
  const el = document.querySelector(`[data-pl="${pid}"]`) as HTMLElement | null;
  if (!el) return { x: innerWidth / 2, y: innerHeight * 0.3 };
  const r = el.getBoundingClientRect(); return { x: Math.min(innerWidth - 60, Math.max(60, r.left + r.width / 2)), y: r.bottom + 2 };
}

/* ───────── Resultado de los dados: solo el número final ───────── */
/** Valor visible: suma normal; Paso Doble ×2; Antidado en negativo; Dado de precisión = el valor elegido. */
export function shownRoll(dice: [number, number] | null | undefined, kind: string | null | undefined): { n: number; doubles: boolean } | null {
  if (!dice) return null; const [a, b] = dice;
  if (kind === 'anti') return { n: -a, doubles: false };
  if (kind === 'double') return { n: (a + b) * 2, doubles: false };
  if (b === 0) return { n: a, doubles: false };
  return { n: a + b, doubles: a === b };
}
export function DiceResult({ rollKey, dice, kind }: { rollKey: string; dice: [number, number] | null | undefined; kind: string | null | undefined }) {
  const first = useRef(rollKey); const [show, setShow] = useState<{ k: string; n: number; doubles: boolean } | null>(null);
  useEffect(() => {
    if (rollKey === first.current) return; const r = shownRoll(dice, kind); if (!r) return;
    const t1 = setTimeout(() => setShow({ k: rollKey, ...r }), 1100); // cuando los dados terminan de rodar
    const t2 = setTimeout(() => setShow(null), 1100 + 1600);
    return () => { clearTimeout(t1); clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollKey]);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[26%] z-[40] flex justify-center" aria-live="polite">
      <AnimatePresence>
        {show && (
          <motion.div key={show.k} initial={{ scale: 0.3, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 1.25, opacity: 0, y: -24 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}
            className="display select-none" style={{ fontSize: 'clamp(72px, 16vw, 150px)', lineHeight: 1, color: show.doubles ? '#ffd23f' : '#fff', WebkitTextStroke: '3px #0009', textShadow: show.doubles ? '0 0 18px #ffd23f, 0 0 46px #f59e0b, 0 6px 0 #0007' : '0 6px 0 #0007, 0 0 24px #0008' }}>
            {show.n}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
