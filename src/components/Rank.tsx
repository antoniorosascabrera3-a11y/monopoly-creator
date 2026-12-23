import { AdminFrame } from './AdminName';
import { motion } from 'framer-motion';
import { rankOf, streakTier, shopItem, levelOf } from '@engine/index.ts';
import { t } from '../lib/i18n';

/** Emblema de rango: escudo con el color del rango y las divisiones (III → I) como puntos. Magnate lleva corona. */
export function RankEmblem({ points, size = 44, showLabel = false }: { points: number; size?: number; showLabel?: boolean }) {
  const r = rankOf(points); const id = `rk${r.index}${size}`;
  const pips = r.division === null ? 0 : 4 - r.division; // III → 1 punto, II → 2, I → 3
  return (
    <span className="inline-flex items-center gap-2" title={t('{label} · {v} pts', { label: r.label, v: Math.round(points) })}>
      <svg width={size} height={size * 1.12} viewBox="0 0 44 50" role="img" aria-label={rankLabel(r)}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".85" /><stop offset=".35" stopColor={r.color} /><stop offset="1" stopColor={r.color} stopOpacity=".55" /></linearGradient></defs>
        <path d="M22 2 L40 9 V25 C40 36 32 44 22 48 C12 44 4 36 4 25 V9 Z" fill={`url(#${id})`} stroke="#0008" strokeWidth="2" />
        <path d="M22 8 L34 13 V25 C34 32 29 38 22 41 C15 38 10 32 10 25 V13 Z" fill="#0003" />
        {r.division === null
          ? <path d="M12 28 L15 17 L20 24 L22 14 L24 24 L29 17 L32 28 Z" fill="#fff6c9" stroke="#7a5b00" strokeWidth="1.5" strokeLinejoin="round" />
          : <text x="22" y="30" textAnchor="middle" fontSize="15" fontWeight="900" fill="#fff" stroke="#0006" strokeWidth=".6" fontFamily="Lilita One, sans-serif">{t(r.name)[0]}</text>}
        {Array.from({ length: pips }, (_, i) => <circle key={i} cx={22 + (i - (pips - 1) / 2) * 7} cy="38" r="2.3" fill="#fff" stroke="#0007" strokeWidth=".6" />)}
      </svg>
      {showLabel && <span className="display text-base" style={{ color: r.color }}>{rankLabel(r)}</span>}
    </span>
  );
}

/** Barra de progreso del rango actual hacia la siguiente división. */
export function RankBar({ points }: { points: number }) {
  const r = rankOf(points);
  return (
    <div className="w-full">
      <div className="flex items-center justify-between text-xs font-bold"><span style={{ color: r.color }}>{rankLabel(r)}</span><span className="muted">{Math.round(points)}{r.next ? ` / ${r.next}` : ' ' + t('pts')}</span></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full" style={{ background: 'color-mix(in srgb, var(--ink) 12%, transparent)' }}><motion.div className="h-full rounded-full" style={{ background: r.color }} initial={{ width: 0 }} animate={{ width: `${Math.round(r.progress * 100)}%` }} /></div>
    </div>
  );
}

/** Llama de racha: cambia de tamaño y color según los umbrales (2, 3, 5, 7, 10, 15, 20+). */
export function StreakFlame({ n, size = 28, label = true }: { n: number; size?: number; label?: boolean }) {
  const tl = streakTier(n); if (!tl) return null;
  const scale = tl.flame === 'small' ? 0.8 : tl.flame === 'orange' ? 0.95 : tl.flame === 'blue' || tl.flame === 'violet' ? 1.05 : 1.2;
  return (
    <span className="inline-flex items-center gap-1" title={t('{title} · racha de {n}', { title: tl.title, n })}>
      <span className="relative inline-flex" style={{ width: size, height: size }}>
        {(tl.flame === 'aura' || tl.flame === 'legend') && <motion.span className="absolute inset-[-30%] rounded-full" style={{ background: `radial-gradient(circle, ${tl.color}88, transparent 65%)` }} animate={{ scale: [1, 1.25, 1], opacity: [0.8, 0.4, 0.8] }} transition={{ repeat: Infinity, duration: 1.6 }} />}
        <motion.svg viewBox="0 0 24 30" width={size} height={size * 1.2} style={{ overflow: 'visible', transformOrigin: '50% 90%', scale }} animate={{ scaleY: [1, 1.12, 0.96, 1.08, 1], rotate: [-2, 2, -1, 1, -2] }} transition={{ repeat: Infinity, duration: 1.1 }}>
          <path d="M12 1 C14 8 21 11 21 20 C21 26 17 29 12 29 C7 29 3 26 3 20 C3 15 6 13 7 9 C9 11 10 12 10 12 C11 8 11 5 12 1Z" fill={tl.color} stroke="#0006" strokeWidth="1" />
          <path d="M12 14 C13 18 17 19 17 23 C17 26 15 27 12 27 C9 27 7 26 7 23 C7 20 11 19 12 14Z" fill="#fff" opacity=".75" />
          {(tl.flame === 'crown' || tl.flame === 'aura' || tl.flame === 'legend') && <path d="M5 2 L8 -3 L12 1 L16 -3 L19 2 Z" fill="#ffd23f" stroke="#7a5b00" strokeWidth="1" />}
        </motion.svg>
      </span>
      {label && <b className="text-sm" style={{ color: tl.color }}>{n}</b>}
    </span>
  );
}

const frameStyle = (id: string): React.CSSProperties => {
  const v = shopItem(id)?.value;
  if (!v || v === '#00000000') return { boxShadow: 'inset 0 0 0 2px color-mix(in srgb, var(--ink) 25%, transparent)' };
  if (v === 'rainbow') return { background: 'conic-gradient(#f43f5e,#f59e0b,#22c55e,#38bdf8,#a855f7,#f43f5e)', padding: 3 };
  return { boxShadow: `0 0 0 3px ${v}, 0 0 14px ${v}88` };
};
/** Avatar (emoji de la tienda) con su marco. */
export function Avatar({ avatar, frame, size = 40, admin = false }: { avatar?: string; frame?: string; size?: number; admin?: boolean }) {
  const inner = <span className="flex items-center justify-center rounded-full" style={{ width: size, height: size, fontSize: size * 0.56, background: 'color-mix(in srgb, var(--panel) 85%, var(--gold))' }}>{shopItem(avatar ?? 'av_hat')?.value ?? '🎩'}</span>;
  if (admin) return <AdminFrame>{inner}</AdminFrame>;
  const st = frameStyle(frame ?? 'fr_none');
  return st.padding ? <span className="inline-flex rounded-full" style={st}>{inner}</span> : <span className="inline-flex rounded-full" style={st}>{inner}</span>;
}

export function LevelBadge({ xp }: { xp: number }) {
  const l = levelOf(xp);
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-bold" title={t('{into} / {need} XP', { into: l.into, need: l.need })}>
      <span className="flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px]" style={{ background: 'var(--gold)', color: '#2b1d00' }}>{l.level}</span>
      <span className="hidden h-1.5 w-14 overflow-hidden rounded-full sm:inline-block" style={{ background: 'color-mix(in srgb, var(--ink) 15%, transparent)' }}><span className="block h-full" style={{ width: `${(100 * l.into) / l.need}%`, background: 'var(--gold)' }} /></span>
    </span>
  );
}
/** Nombre del rango con su división en números romanos (el nombre se traduce). */
export const rankLabel = (r: { name: string; division: number | null }): string => (r.division ? `${t(r.name)} ${['', 'I', 'II', 'III'][r.division]}` : t(r.name));
export const titleText = (id?: string) => t(shopItem(id ?? 'ti_rookie')?.value ?? 'Novato');
