import { AnimatePresence, motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { useApp } from '../lib/ctx';
import { pieceOfToken } from '@engine/index.ts';
import { rgbThumb, thumbUrl } from '../utils/vehicles3d';
import { t } from '../lib/i18n';

export function TokenIcon({ token, color, size = 28, fs }: { token: string; color: string; size?: number | string; fs?: string }) {
  const img = token.startsWith('data:image/');
  const piece = pieceOfToken(token);
  const px = typeof size === 'number' ? `${size}px` : size;
  return (
    <span
      className="inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full leading-none shadow ring-1 ring-black/40"
      style={{ width: px, height: px, background: color, border: '2px solid #fff', fontSize: fs ?? (typeof size === 'number' ? `${size * 0.58}px` : undefined) }}
    >
      {piece ? <img src={thumbUrl(piece)} alt="" className={`h-full w-full object-contain p-[6%]${rgbThumb(piece) ? ' rgb-thumb' : ''}`} draggable={false} /> : img ? <img src={token} alt="" className="h-full w-full object-cover" /> : token}
    </span>
  );
}

export function Modal({ open, onClose, children, title, wide = false }: { open: boolean; onClose?: () => void; children: ReactNode; title?: string; wide?: boolean }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-40 flex items-end justify-center bg-black/55 p-3 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div role="dialog" aria-label={title} className={`panel max-h-[90vh] w-full overflow-y-auto p-4 shadow-2xl ${wide ? 'max-w-2xl' : 'max-w-md'}`} initial={{ y: 40, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 28 }} onClick={(e) => e.stopPropagation()}>
            {title && <h2 className="display mb-3 text-xl">{title}</h2>}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Page({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  const { go } = useApp();
  return (
    <div className={`mx-auto w-full px-4 pb-16 pt-4 ${wide ? 'max-w-5xl' : 'max-w-xl'}`}>
      <div className="mb-5 flex items-center gap-3">
        <button className="btn !px-3 !py-1.5" onClick={() => go({ name: 'menu' })} aria-label={t('Volver al menú')}>←</button>
        <h1 className="display text-2xl">{title}</h1>
      </div>
      {children}
    </div>
  );
}

export function Num({ value, onChange, min = 0, max = 1_000_000, className = '' }: { value: number; onChange: (n: number) => void; min?: number; max?: number; className?: string }) {
  return (
    <input className={`field ${className}`} type="number" inputMode="numeric" value={Number.isFinite(value) ? value : 0} min={min} max={max}
      onChange={(e) => onChange(Math.min(max, Math.max(min, Math.round(Number(e.target.value) || 0))))} />
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (b: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-3 rounded-lg border-2 px-3 py-2 text-left" style={{ borderColor: 'var(--line)' }}>
      <span className="text-sm font-semibold">{label}</span>
      <span className="relative h-6 w-11 rounded-full transition-colors" style={{ background: on ? 'var(--ok)' : 'var(--line)' }}>
        <span className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all" style={{ left: on ? 22 : 2 }} />
      </span>
    </button>
  );
}
