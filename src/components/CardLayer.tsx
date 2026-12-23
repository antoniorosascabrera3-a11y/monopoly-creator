import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bomb, BookX, Coins, ChevronsRight, Layers, Undo2, X, Lock, Crosshair, ArrowLeftRight, Snowflake, Search, TrendingUp, Hammer, FlipHorizontal2, Target, Landmark, HandCoins, HeartPulse } from 'lucide-react';
import { SPECIALS, SPECIAL_CONFIG, specialBlock, type Action, type Config, type Fx, type GameState, type SpecialId } from '@engine/index.ts';
import { SpecialArt, SpecialCardFace, SPECIAL_THEME } from './specialArt';
import { Modal, TokenIcon } from './ui';
import { useApp } from '../lib/ctx';
import { t, T, tServer, displayName } from '../lib/i18n';

export const SPECIAL_ICON: Record<SpecialId, typeof Coins> = { potOfGold: Coins, deathNote: BookX, bazooka: Bomb, antidado: Undo2, pasoDoble: ChevronsRight, swap: ArrowLeftRight, freeze: Snowflake, audit: Search, smartInvest: TrendingUp, repair: Hammer, mirror: FlipHorizontal2, precisionDie: Target, emergencyBank: Landmark, luckSteal: HandCoins, lastChance: HeartPulse };
/** Cartas que piden elegir un rival (y cuántos). */
const RIVAL_PICK: Partial<Record<SpecialId, number>> = { deathNote: 1, bazooka: SPECIAL_CONFIG.bazooka.maxTargets, swap: 1, freeze: 1, audit: 1, luckSteal: 1 };

/** Baúl SVG (Cofre de Comunidad). La tapa rota hacia atrás al abrirse. */
function ChestArt({ open }: { open: boolean }) {
  return (
    <div className="relative" style={{ width: 200, height: 150, perspective: 600 }}>
      <motion.div className="absolute inset-x-0 top-0" style={{ height: 70, transformOrigin: '50% 100%', transformStyle: 'preserve-3d' }} animate={{ rotateX: open ? -118 : 0 }} transition={{ type: 'spring', stiffness: 240, damping: 16 }}>
        <svg viewBox="0 0 200 70" className="h-full w-full"><path d="M10 70 V30 Q10 6 100 6 Q190 6 190 30 V70 Z" fill="#8a4b16" stroke="#3b1d06" strokeWidth="4" /><path d="M10 40 H190" stroke="#e7b33b" strokeWidth="8" /><path d="M60 8 V70 M140 8 V70" stroke="#e7b33b" strokeWidth="7" /><rect x="86" y="44" width="28" height="26" rx="4" fill="#f6d36b" stroke="#3b1d06" strokeWidth="3" /></svg>
      </motion.div>
      <svg viewBox="0 0 200 80" className="absolute inset-x-0 bottom-0" style={{ height: 82 }}><rect x="10" y="4" width="180" height="72" rx="6" fill="#9a5520" stroke="#3b1d06" strokeWidth="4" /><path d="M10 28 H190" stroke="#e7b33b" strokeWidth="8" /><path d="M60 4 V76 M140 4 V76" stroke="#e7b33b" strokeWidth="7" />{[24, 100, 176].map((x) => <circle key={x} cx={x} cy="52" r="4" fill="#f6d36b" stroke="#3b1d06" strokeWidth="2" />)}</svg>
      <AnimatePresence>{open && <motion.div className="absolute left-1/2 top-[44px] h-40 w-40 -translate-x-1/2 rounded-full" style={{ background: 'radial-gradient(circle, #fff7c2cc, #ffd23f66 45%, transparent 70%)' }} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1.6, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }} />}</AnimatePresence>
    </div>
  );
}
/** Mazo de Suerte: cartas apiladas con signo de interrogación. */
function DeckArt({ spin }: { spin: boolean }) {
  return (
    <div className="relative" style={{ width: 150, height: 190 }}>
      {[0, 1, 2, 3].map((i) => (
        <motion.div key={i} className="absolute inset-0 rounded-2xl border-4" style={{ background: 'linear-gradient(160deg,#ff9a3c,#c2410c)', borderColor: '#4c1d95', boxShadow: '0 6px 18px #0008' }} animate={spin ? { rotate: (i - 1.5) * 14, x: (i - 1.5) * 26 } : { rotate: 0, x: 0 }} transition={{ type: 'spring', stiffness: 120, damping: 12, delay: i * 0.04 }}>
          <div className="flex h-full items-center justify-center text-7xl font-black" style={{ color: '#4c1d95', fontFamily: 'Lilita One, sans-serif' }}>?</div>
        </motion.div>
      ))}
    </div>
  );
}
const DECK_THEME = {
  chest: { a: '#f6e7b8', b: '#c9962f', ink: '#3a2a00', glow: '#f0b429', label: T('Cofre de Comunidad'), mark: '✦' },
  chance: { a: '#ffd8a8', b: '#e8590c', ink: '#3b0764', glow: '#f97316', label: T('Suerte'), mark: '?' },
} as const;
/** Carta tradicional con marco decorativo; cada mazo tiene su propio diseño. */
function TraditionalCard({ deck, text }: { deck: 'chance' | 'chest'; text: string }) {
  const th = DECK_THEME[deck];
  return (
    <div className="relative overflow-hidden rounded-3xl p-2" style={{ width: 'min(88vw, 340px)', background: `linear-gradient(160deg, ${th.a}, ${th.b})`, color: th.ink, boxShadow: `0 0 0 3px #0007, 0 0 0 7px ${th.glow}99, 0 18px 60px ${th.glow}77` }}>
      <div className="rounded-2xl border-2 border-dashed p-5 text-center" style={{ borderColor: `${th.ink}88` }}>
        <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-[0.2em]"><span>{th.mark}</span><span>{th.label}</span><span>{th.mark}</span></div>
        <div className="my-4 flex justify-center">{deck === 'chest' ? <Layers size={54} strokeWidth={1.8} /> : <span className="display text-7xl leading-none">?</span>}</div>
        <p className="display text-xl leading-snug">{text}</p>
        <div className="mt-3 text-[11px] font-bold uppercase tracking-widest opacity-70">{deck === 'chest' ? t('Se aplica ahora') : t('El destino decide')}</div>
      </div>
      <motion.div className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 skew-x-[-18deg]" style={{ background: 'linear-gradient(90deg, transparent, #ffffff66, transparent)' }} initial={{ x: 0 }} animate={{ x: '420%' }} transition={{ duration: 1.3, delay: 0.7 }} />
    </div>
  );
}
/** Partículas y efectos con la temática de cada carta especial, detrás de la carta. */
function ThemeFx({ id }: { id: SpecialId }) {
  const { particles } = useApp();
  const th = SPECIAL_THEME[id]; const dots = useMemo(() => Array.from({ length: 22 }, (_, i) => ({ x: (i * 41) % 100, d: 1.6 + ((i * 7) % 10) / 6, delay: ((i * 3) % 10) / 12, s: 6 + (i % 5) * 4 })), []);
  const Icon = SPECIAL_ICON[id];
  if (!particles) return null;
  if (id === 'potOfGold') return <>{dots.map((c, i) => <motion.span key={i} className="absolute rounded-full" style={{ left: `${c.x}%`, top: '60%', width: c.s + 6, height: c.s + 6, background: 'radial-gradient(circle at 35% 30%, #fff6b0, #e0a100)', boxShadow: '0 0 12px #ffd23f' }} initial={{ y: 0, opacity: 0 }} animate={{ y: [-10, -240 - c.s * 6], opacity: [0, 1, 0] }} transition={{ duration: c.d, delay: c.delay, repeat: 2 }} />)}</>;
  if (id === 'deathNote' || id === 'luckSteal') return <>{dots.map((c, i) => <motion.span key={i} className="absolute rounded-full" style={{ left: `${c.x}%`, top: '70%', width: c.s, height: c.s, background: id === 'deathNote' ? '#12001a' : th.glow, boxShadow: `0 0 14px ${id === 'deathNote' ? '#c1121f' : th.glow}` }} initial={{ y: 0, opacity: 0 }} animate={{ y: [0, -200 - c.s * 8], opacity: [0, 0.9, 0], x: [0, (i % 2 ? 40 : -40)] }} transition={{ duration: c.d + 0.6, delay: c.delay, repeat: 2 }} />)}</>;
  if (id === 'bazooka') return <>{[0, 0.25, 0.5].map((d, i) => <motion.div key={i} className="absolute left-1/2 top-1/2 h-32 w-32 -translate-x-1/2 -translate-y-1/2 rounded-full border-4" style={{ borderColor: i ? '#ffd23f' : '#ff5a1f' }} initial={{ scale: 0, opacity: 0 }} animate={{ scale: [0, 7], opacity: [0.9, 0] }} transition={{ duration: 1.2, delay: 0.9 + d }} />)}{dots.slice(0, 10).map((c, i) => <motion.span key={i} className="absolute left-1/2 top-1/2 rounded-full" style={{ width: c.s * 2, height: c.s * 2, background: '#6b7280', opacity: 0.5 }} initial={{ scale: 0 }} animate={{ x: (i - 5) * 40, y: [-10, -160 - i * 8], scale: [0, 1.4], opacity: [0.6, 0] }} transition={{ duration: 1.8, delay: 1 + i * 0.03 }} />)}</>;
  if (id === 'antidado') return <>{[0, 1, 2, 3].map((i) => <motion.div key={i} className="absolute left-0 top-1/2" style={{ marginTop: (i - 1.5) * 90, color: th.glow }} initial={{ x: '100vw', opacity: 0 }} animate={{ x: '-20vw', opacity: [0, 1, 0] }} transition={{ duration: 1.6, delay: 0.5 + i * 0.12, repeat: 1 }}><Undo2 size={90} strokeWidth={2.6} /></motion.div>)}</>;
  if (id === 'pasoDoble') return <>{Array.from({ length: 10 }, (_, i) => <motion.div key={i} className="absolute h-1 rounded-full" style={{ top: `${8 + i * 9}%`, width: 180 + (i % 3) * 120, background: `linear-gradient(90deg, transparent, ${th.glow})` }} initial={{ x: '-40vw', opacity: 0 }} animate={{ x: '120vw', opacity: [0, 1, 0] }} transition={{ duration: 0.8, delay: 0.5 + i * 0.05, repeat: 2, repeatDelay: 0.5 }} />)}<motion.div className="absolute right-[12%] top-[18%] display text-7xl" style={{ color: th.glow, textShadow: `0 0 20px ${th.glow}` }} initial={{ scale: 0, rotate: -20 }} animate={{ scale: [0, 1.4, 1], rotate: 0 }} transition={{ delay: 1.1, type: 'spring' }}>×2</motion.div></>;
  return <>{dots.slice(0, 14).map((c, i) => <motion.span key={i} className="absolute" style={{ left: `${c.x}%`, top: '65%', color: th.glow }} initial={{ y: 0, opacity: 0 }} animate={{ y: [0, -220], opacity: [0, 1, 0], rotate: 180 }} transition={{ duration: c.d, delay: c.delay, repeat: 2 }}><Icon size={c.s + 10} /></motion.span>)}</>;
}

/**
 * Secuencia de obtención de carta (en 2D y 3D, por encima de todo):
 * fondo oscuro → cofre (o mazo) → se abre con sonido → la carta emerge, gira y revela su ilustración, nombre y efecto
 * → se queda ~5 s (o hasta “Continuar”) y se desvanece, o vuela al inventario si es una carta guardable.
 */
export function CardReveal({ fx, state, onClose, onRevealed, seconds = 4 }: { fx: Extract<Fx, { kind: 'draw' }> | null; state: GameState; onClose: () => void; onRevealed?: () => void; seconds?: number }) {
  const [stage, setStage] = useState(0); // 0 cofre cerrado · 1 abierto · 2 carta visible
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!fx) return; setStage(0); setLeaving(false);
    const t1 = setTimeout(() => setStage(1), 350), t2 = setTimeout(() => { setStage(2); onRevealed?.(); }, 850);
    const t3 = setTimeout(() => setLeaving(true), (0.85 + seconds) * 1000), t4 = setTimeout(onClose, (0.85 + seconds) * 1000 + 700);
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter') close(); };
    const close = () => { setLeaving(true); setTimeout(onClose, 600); };
    window.addEventListener('keydown', k); return () => { [t1, t2, t3, t4].forEach(clearTimeout); window.removeEventListener('keydown', k); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fx?.id]);
  const { uid } = useApp();
  const who = state.players.find((p) => p.id === fx?.player);
  const deck = fx?.deck ?? 'chest';
  const sp = fx?.special; const info = sp ? SPECIALS[sp] : null;
  const mine = fx?.player === uid;
  return (
    <AnimatePresence>
      {fx && (
        <motion.div key={fx.id} className="fixed inset-0 z-[70] flex items-center justify-center overflow-hidden p-4" style={{ background: 'radial-gradient(circle at 50% 50%, #000000aa, #000000dd)' }} initial={{ opacity: 0 }} animate={{ opacity: leaving ? 0 : 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }} role="dialog" aria-label={t('Carta obtenida')}>
          {stage >= 1 && sp && <div className="pointer-events-none absolute inset-0"><ThemeFx id={sp} /></div>}
          <div className="relative flex flex-col items-center gap-3">
            <div className="text-center text-sm font-extrabold uppercase tracking-widest text-white drop-shadow">{who ? t('{name} saca una carta', { name: displayName(who.name) }) : t('Carta')} · {t(DECK_THEME[deck].label)}</div>
            <div className="relative flex min-h-[330px] items-center justify-center">
              <AnimatePresence mode="wait">
                {stage < 2 ? (
                  <motion.div key="box" initial={{ y: 60, scale: 0.5, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 20, scale: 0.8, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }}>
                    {deck === 'chest' ? <motion.div animate={stage === 0 ? { rotate: [0, -3, 3, -2, 0] } : {}} transition={{ duration: 0.6, delay: 0.3 }}><ChestArt open={stage >= 1} /></motion.div> : <DeckArt spin={stage >= 1} />}
                  </motion.div>
                ) : (
                  <motion.div key="card" initial={{ y: 120, scale: 0.3, rotateY: 180, opacity: 0 }} animate={leaving ? (sp ? { x: '-40vw', y: '40vh', scale: 0.1, opacity: 0 } : { y: -40, scale: 0.9, opacity: 0 }) : { y: 0, scale: 1, rotateY: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 110, damping: 14, duration: 0.6 }} style={{ perspective: 900 }}>
                    {sp ? <SpecialCardFace id={sp} /> : <TraditionalCard deck={deck} text={fx.text ?? ''} />}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            {stage >= 2 && <motion.div className="max-w-sm text-center text-sm font-semibold text-white" initial={{ opacity: 0 }} animate={{ opacity: leaving ? 0 : 1 }} transition={{ delay: 0.4 }}>{info ? (mine ? t('{short}. Queda guardada en “Mis cartas”.', { short: t(info.short) }) : t('{short}. La guarda {v}.', { short: t(info.short), v: who?.name ?? t('otro jugador') })) : (mine ? t('El efecto se aplica de inmediato.') : t('La carta es de {v}: el efecto ya se aplicó.', { v: who?.name ?? t('otro jugador') }))}</motion.div>}
            <button className="btn btn-gold" style={{ visibility: stage >= 2 ? 'visible' : 'hidden' }} onClick={() => { setLeaving(true); setTimeout(onClose, 600); }}>{t('Continuar')}</button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Aviso breve de una carta (no tapa la pantalla ni pide nada): se usa cuando la carta llegó tarde o ya empezó otra tirada,
 * para no ponerla encima de la jugada de otro. Siempre dice quién la sacó. Se cierra solo.
 */
export function CardNotice({ fx, state, onClose, ms = 4500 }: { fx: Extract<Fx, { kind: 'draw' }> | null; state: GameState; onClose: () => void; ms?: number }) {
  useEffect(() => { if (!fx) return; const tl = setTimeout(onClose, ms); return () => clearTimeout(tl); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fx?.id]);
  const whoName = fx ? state.players.find((p) => p.id === fx.player)?.name : undefined;
  const who = fx ? (whoName ? displayName(whoName) : t('Un jugador')) : '';
  const th = fx ? DECK_THEME[fx.deck] : null; const info = fx?.special ? SPECIALS[fx.special] : null;
  return (
    <AnimatePresence>
      {fx && th && (
        <motion.button key={fx.id} type="button" onClick={onClose} aria-live="polite" className="fixed left-1/2 top-24 z-[66] w-[min(92vw,360px)] -translate-x-1/2 cursor-pointer rounded-2xl p-1 text-left"
          style={{ background: `linear-gradient(160deg, ${th.a}, ${th.b})`, color: th.ink, boxShadow: `0 0 0 2px #0007, 0 0 0 4px ${th.glow}99, 0 10px 30px #0006` }}
          initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 24 }}>
          <div className="rounded-xl border border-dashed px-3 py-2" style={{ borderColor: `${th.ink}88` }}>
            <div className="text-[11px] font-extrabold uppercase tracking-widest">{t('{who} sacó una carta · {label}', { who, label: t(th.label) })}</div>
            <div className="display mt-0.5 text-base leading-snug">{info ? t(info.name) : tServer(fx.text ?? '')}</div>
          </div>
        </motion.button>
      )}
    </AnimatePresence>
  );
}

export function ActivationFx({ fx, state, reduce }: { fx: Extract<Fx, { kind: 'use' }> | null; state: GameState; reduce?: boolean }) {
  const [shown, setShown] = useState<typeof fx>(null);
  useEffect(() => { if (!fx) return; setShown(fx); const tl = setTimeout(() => setShown(null), reduce ? 1600 : 3000); return () => clearTimeout(tl); }, [fx, reduce]);
  const coins = useMemo(() => Array.from({ length: 26 }, (_, i) => ({ x: (i * 37) % 100, d: 0.9 + ((i * 13) % 10) / 10, delay: ((i * 7) % 10) / 14 })), []);
  const th = shown ? SPECIAL_THEME[shown.special] : null; const Icon = shown ? SPECIAL_ICON[shown.special] : null;
  const names = (ids: string[]) => ids.map((id) => displayName(state.players.find((p) => p.id === id)?.name ?? '')).join(t(' y '));
  const byRaw = state.players.find((p) => p.id === shown?.player)?.name; const by = byRaw ? displayName(byRaw) : byRaw;
  return (
    <AnimatePresence>
      {shown && th && Icon && (
        <motion.div key={shown.id} className="pointer-events-none fixed inset-0 z-[55] overflow-hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-hidden>
          {shown.special === 'deathNote' && <><motion.div className="absolute inset-0" style={{ background: 'radial-gradient(circle, transparent 20%, #0a0010ee 80%)' }} initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} transition={{ duration: 3 }} />
            <motion.div className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full border-2" style={{ borderColor: '#c1121f', boxShadow: '0 0 60px #c1121f, inset 0 0 60px #c1121f55' }} initial={{ scale: 0.2, rotate: 0, opacity: 0 }} animate={{ scale: [0.2, 1, 1.15], rotate: 180, opacity: [0, 1, 0] }} transition={{ duration: 2.6 }} /></>}
          {shown.special === 'bazooka' && <><motion.div className="absolute inset-0 bg-white" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.9, 0] }} transition={{ duration: 0.6, delay: 0.5 }} />
            {[0, 0.15, 0.3].map((d, i) => <motion.div key={i} className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full border-4" style={{ borderColor: i ? '#ffd23f' : '#ff5a1f' }} initial={{ scale: 0, opacity: 0 }} animate={{ scale: [0, 9], opacity: [0.9, 0] }} transition={{ duration: 1.3, delay: 0.5 + d }} />)}
            <motion.div className="absolute left-0 top-1/2 h-3 w-10 rounded-full" style={{ background: 'linear-gradient(90deg,transparent,#ffd23f)' }} initial={{ x: -50 }} animate={{ x: '50vw', opacity: [1, 1, 0] }} transition={{ duration: 0.5, ease: 'easeIn' }} /></>}
          {shown.special === 'potOfGold' && coins.map((c, i) => <motion.span key={i} className="absolute -top-8 h-7 w-7 rounded-full border-2" style={{ left: `${c.x}%`, background: 'radial-gradient(circle at 35% 30%, #fff6b0, #e0a100)', borderColor: '#8a5a00' }} initial={{ y: -40, rotate: 0 }} animate={{ y: '110vh', rotate: 720 }} transition={{ duration: c.d + 0.8, delay: c.delay, ease: 'easeIn' }} />)}
          {shown.special === 'antidado' && [0, 1, 2].map((i) => <motion.div key={i} className="absolute top-1/2" style={{ marginTop: (i - 1) * 90, color: th.glow }} initial={{ x: '100vw', opacity: 0 }} animate={{ x: '-30vw', opacity: [0, 1, 0] }} transition={{ duration: 1.5, delay: i * 0.14 }}><Undo2 size={84} strokeWidth={2.6} /></motion.div>)}
          {shown.special === 'pasoDoble' && Array.from({ length: 10 }, (_, i) => <motion.div key={i} className="absolute h-1 rounded-full" style={{ top: `${8 + i * 9}%`, width: 160 + (i % 3) * 120, background: `linear-gradient(90deg, transparent, ${th.glow})` }} initial={{ x: '-40vw', opacity: 0 }} animate={{ x: '120vw', opacity: [0, 1, 0] }} transition={{ duration: 0.9, delay: i * 0.05 }} />)}
          <motion.div className="absolute inset-x-0 top-[22%] flex flex-col items-center gap-1 text-center" initial={{ y: 20, opacity: 0, scale: 0.8 }} animate={{ y: 0, opacity: [0, 1, 1, 0], scale: 1 }} transition={{ duration: reduce ? 1.6 : 3, times: [0, 0.12, 0.8, 1] }}>
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl" style={{ background: `linear-gradient(160deg, ${th.a}, ${th.b})`, color: th.ink, boxShadow: `0 0 40px ${th.glow}` }}><Icon size={34} /></div>
            <div className="display text-3xl text-white drop-shadow-[0_2px_8px_rgba(0,0,0,.8)]">{t(SPECIALS[shown.special].name)}</div>
            <div className="rounded-full bg-black/60 px-3 py-1 text-sm font-bold text-white">{by}{shown.targets.length ? ` → ${names(shown.targets)}` : ''}{shown.lost ? ` · −$${shown.lost}` : ''}{shown.tiles?.length ? (shown.tiles.length > 1 ? t(' · {n} casas destruidas', { n: shown.tiles.length }) : t(' · {n} casa destruida', { n: shown.tiles.length })) : ''}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const CHOICES = [
  { id: 'rent', label: T('Pagará el doble de alquiler'), sub: T('La próxima vez que deba pagar renta') },
  { id: 'jail', label: T('Directo a la cárcel'), sub: T('Pierde su posición actual') },
  { id: 'money', label: T('Pierde el {pct} % de su dinero'), sub: T('Del dinero disponible ahora') },
] as const;

/** Panel “Mis cartas”: inventario, descripciones, motivo si no se puede usar y selección de objetivos. */
export function MyCards({ open, onClose, state, cfg, uid, busy, onUse }: { open: boolean; onClose: () => void; state: GameState; cfg: Config; uid: string; busy: boolean; onUse: (a: Action) => Promise<boolean> }) {
  const me = state.players.find((p) => p.id === uid);
  const cards = me?.specials ?? [];
  const [pick, setPick] = useState<SpecialId | null>(null);
  const [targets, setTargets] = useState<string[]>([]); const [choice, setChoice] = useState<'rent' | 'jail' | 'money'>('rent');
  const [value, setValue] = useState(6); const [rtile, setRtile] = useState<number | null>(null);
  const rivals = state.players.filter((p) => p.id !== uid && !p.bankrupt);
  const use = async (card: SpecialId) => {
    if (RIVAL_PICK[card] || card === 'precisionDie' || card === 'repair') { setPick(card); setTargets([]); setRtile(null); return; }
    if (await onUse({ type: 'useSpecial', card })) onClose();
  };
  const confirm = async () => {
    if (!pick) return;
    const a: Action = pick === 'deathNote' ? { type: 'useSpecial', card: pick, targets, choice } : pick === 'precisionDie' ? { type: 'useSpecial', card: pick, value } : pick === 'repair' ? { type: 'useSpecial', card: pick, tile: rtile ?? undefined } : { type: 'useSpecial', card: pick, targets };
    if (await onUse(a)) { setPick(null); onClose(); }
  };
  const max = (pick && RIVAL_PICK[pick]) || 1;
  const lost = (state.destroyed?.[uid] ?? []).filter((v, i, a) => a.indexOf(v) === i);
  const toggle = (id: string) => setTargets((tl) => (tl.includes(id) ? tl.filter((x) => x !== id) : max === 1 ? [id] : tl.length < max ? [...tl, id] : tl));
  return (
    <>
      <Modal open={open && !pick} onClose={onClose} title={t('Mis cartas')}>
        {me && (me.potLeft > 0 || me.rollMod || me.doubleRent || me.mirror || me.loan || (me.investLeft ?? 0) > 0 || me.frozen) && (
          <div className="mb-3 flex flex-wrap gap-1.5 text-xs font-bold">
            {me.potLeft > 0 && <span className="chip chip-gold">{me.potLeft > 1 ? t('Pot of Gold activo · {potLeft} turnos', { potLeft: me.potLeft }) : t('Pot of Gold activo · {potLeft} turno', { potLeft: me.potLeft })}</span>}
            {me.rollMod && <span className="chip chip-gold">{t('{v} listo para el próximo lanzamiento', { v: me.rollMod === 'anti' ? t('Antidado') : me.rollMod === 'precise' ? t('Dado de precisión ({rollValue})', { rollValue: me.rollValue }) : t('Paso Doble') })}</span>}
            {me.mirror && <span className="chip chip-gold">{t('Espejo activo')}</span>}
            {(me.investLeft ?? 0) > 0 && <span className="chip chip-gold">{t('Inversión inteligente · {investLeft} turno(s)', { investLeft: me.investLeft })}</span>}
            {me.loan && <span className="chip chip-bad">{t('Préstamo: devuelves ${amount} en {left} turno(s)', { amount: me.loan.amount, left: me.loan.left })}</span>}
            {me.frozen && <span className="chip chip-bad">{me.frozen === 'active' ? t('Congelado: sin cartas este turno') : t('Congelado en tu próximo turno')}</span>}
            {me.doubleRent && <span className="chip chip-bad">{t('Death Note: tu próximo alquiler será doble')}</span>}
          </div>
        )}
        {cards.length === 0 && <p className="muted text-sm">{t('Aún no tienes cartas especiales. Pueden salir al caer en una casilla del Cofre de Comunidad (máximo {maxHeld} guardadas).', { maxHeld: SPECIAL_CONFIG.maxHeld })}</p>}
        <ul className="space-y-3">
          {cards.map((id, i) => {
            const why = specialBlock(state, cfg, uid, id);
            return (
              <li key={id + i}>
                <SpecialCardFace id={id} compact>
                  <div className="flex items-center gap-2">
                    <button className="btn btn-gold !py-1 text-sm" disabled={!!why || busy} onClick={() => use(id)}>{t('Usar')}</button>
                    {why && <span className="flex items-center gap-1 text-xs font-bold" style={{ opacity: 0.9 }}><Lock size={12} /> {why}</span>}
                  </div>
                </SpecialCardFace>
              </li>
            );
          })}
        </ul>
        <button className="btn mt-4 w-full" onClick={onClose}>{t('Cerrar')}</button>
      </Modal>

      <Modal open={!!pick} onClose={() => setPick(null)} title={pick ? `${t(SPECIALS[pick].name)}: ${pick === 'precisionDie' ? t('elige el resultado') : pick === 'repair' ? t('elige la casa a reconstruir') : max > 1 ? t('elige hasta {max} rivales', { max }) : t('elige a un rival')}` : ''}>
        {pick && <div className="mb-3 overflow-hidden rounded-xl"><SpecialArt id={pick} className="block w-full" /></div>}
        {pick === 'precisionDie' && <div className="grid grid-cols-6 gap-2">{[1, 2, 3, 4, 5, 6].map((n) => <button key={n} className={`pick justify-center !text-xl ${value === n ? 'pick-on' : ''}`} onClick={() => setValue(n)} aria-pressed={value === n}>{n}</button>)}</div>}
        {pick === 'repair' && <ul className="grid gap-2">{lost.map((i) => <li key={i}><button className={`pick ${rtile === i ? 'pick-on' : ''}`} onClick={() => setRtile(i)} aria-pressed={rtile === i}><span className="h-4 w-4 rounded-sm" style={{ background: cfg.board[i].color ?? '#999' }} /><span className="flex-1 text-left font-bold">{tServer(cfg.board[i].name)}</span></button></li>)}</ul>}
        {pick && RIVAL_PICK[pick] && <ul className="grid gap-2">
          {rivals.filter((p) => pick !== 'swap' || !p.inJail).map((p) => { const on = targets.includes(p.id); return (
            <li key={p.id}><button className={`pick ${on ? 'pick-on' : ''}`} onClick={() => toggle(p.id)} aria-pressed={on}>
              <TokenIcon token={p.token} color={p.color} size={30} /><span className="min-w-0 flex-1 truncate text-left font-bold">{displayName(p.name)}</span>
              <span className="text-sm font-bold">${p.money}</span><span className="muted text-xs">{t('{n} con casas', { n: Object.values(state.props).filter((o) => o.owner === p.id && o.houses > 0).length })}</span>
            </button></li>); })}
        </ul>}
        {pick === 'swap' && <p className="muted mt-3 text-xs">{t('Tu ficha y la del rival intercambian casilla; solo se resuelve la casilla a la que llegas tú.')}</p>}
        {pick === 'mirror' && null}
        {pick === 'deathNote' && <div className="mt-3"><div className="lbl">{t('Condena (solo una)')}</div><ul className="grid gap-2">{CHOICES.map((c) => (
          <li key={c.id}><button className={`pick ${choice === c.id ? 'pick-on' : ''}`} onClick={() => setChoice(c.id)} aria-pressed={choice === c.id}><span className="flex-1 text-left"><b>{t(c.label, { pct: SPECIAL_CONFIG.deathNote.moneyLossPct })}</b><span className="muted block text-xs">{t(c.sub)}</span></span></button></li>))}</ul></div>}
        {pick === 'bazooka' && <p className="muted mt-3 text-xs"><Crosshair className="mr-1 inline" size={12} />{t('Cada uno pierde hasta ${moneyLoss}. Se destruyen hasta {maxHouses} casas en total (las más cercanas a sus fichas). No se tocan terrenos ni dueños.', { moneyLoss: SPECIAL_CONFIG.bazooka.moneyLoss, maxHouses: SPECIAL_CONFIG.bazooka.maxHouses })}</p>}
        <div className="mt-4 flex gap-2"><button className="btn flex-1" onClick={() => setPick(null)}>{t('Volver')}</button><button className="btn btn-brand flex-1" disabled={busy || (!!pick && !!RIVAL_PICK[pick] && targets.length === 0) || (pick === 'repair' && rtile === null)} onClick={confirm}>{t('Confirmar')}</button></div>
      </Modal>
    </>
  );
}
