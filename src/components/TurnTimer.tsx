import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Timer } from 'lucide-react';
import { TIMER_CONFIG, type Timer as TimerT } from '@engine/index.ts';
import { serverNow } from '../lib/clock';
import { sfx } from '../lib/sfx';

const LABEL = { roll: 'Lanzar dados', manage: 'Gestionar turno', auction: 'Subasta' } as const;

/** Cuenta atrás oficial (hora del servidor). Todos la ven; solo suena la advertencia a quien debe actuar. */
export function TurnTimer({ timer, who, mine, sound, compact }: { timer: TimerT | null | undefined; who: string; mine: boolean; sound: boolean; compact?: boolean }) {
  const [, force] = useState(0);
  const lastBeep = useRef(-1);
  useEffect(() => { const id = setInterval(() => force((n) => n + 1), 250); return () => clearInterval(id); }, []);
  const left = timer ? timer.deadline - serverNow() : 0;
  const waiting = !!timer && serverNow() < timer.startsAt;
  const secs = Math.max(0, Math.ceil(left / 1000));
  const total = timer ? timer.deadline - timer.startsAt : 1;
  const frac = !timer ? 0 : waiting ? 1 : Math.max(0, Math.min(1, left / total));
  const warn = !!timer && !waiting && secs <= 10 && left > 0; const danger = warn && secs <= 5;
  useEffect(() => { lastBeep.current = -1; }, [timer?.deadline]);
  useEffect(() => {
    if (!timer || waiting || !mine) return;
    if (danger && secs !== lastBeep.current) { lastBeep.current = secs; sfx('warn', sound); }
    if (left <= 0 && lastBeep.current !== -2) { lastBeep.current = -2; sfx('timeout', sound); }
  });
  if (!timer) return null;
  const color = danger ? '#ef4444' : warn ? '#f5b800' : '#22c55e';
  const R = 15; const C = 2 * Math.PI * R;
  return (
    <div className={`flex items-center gap-2 ${compact ? '' : 'rounded-xl px-2 py-1'}`} role="timer" aria-label={`${LABEL[timer.kind]}: ${secs} segundos`} style={{ background: compact ? undefined : 'color-mix(in srgb, var(--panel) 70%, transparent)' }}>
      <div className="relative h-9 w-9 shrink-0">
        <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90"><circle cx="18" cy="18" r={R} fill="none" stroke="var(--line)" strokeWidth="3.5" /><circle cx="18" cy="18" r={R} fill="none" stroke={color} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} style={{ transition: 'stroke-dashoffset .25s linear, stroke .3s' }} /></svg>
        <motion.span className="absolute inset-0 flex items-center justify-center text-[11px] font-extrabold tabular-nums" style={{ color }} animate={danger ? { scale: [1, 1.18, 1] } : { scale: 1 }} transition={{ duration: 0.5, repeat: danger ? Infinity : 0 }}>{waiting ? <Timer size={14} /> : secs}</motion.span>
      </div>
      <div className="min-w-0 leading-tight" style={{ minWidth: compact ? 120 : 140 }}>
        <div className="truncate text-[11px] font-extrabold uppercase tracking-wider" style={{ color }}>{LABEL[timer.kind]}</div>
        <div className="muted truncate text-[11px]">{waiting ? 'Moviendo ficha…' : mine ? 'Es tu momento' : `Espera a ${who}`}</div>
        <div className="mt-1 h-2 overflow-hidden rounded-full" style={{ background: 'color-mix(in srgb, var(--ink) 18%, transparent)' }} aria-hidden>
          <div className="h-full rounded-full" style={{ width: `${Math.round(frac * 100)}%`, background: color, boxShadow: danger ? `0 0 8px ${color}` : undefined, transition: 'width .25s linear, background .4s' }} />
        </div>
      </div>
    </div>
  );
}
export const GRACE_MAX = TIMER_CONFIG.graceMaxMs;
