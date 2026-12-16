import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bomb, BookX, Coins, ChevronsRight, Layers, Undo2, X, Lock, Crosshair } from 'lucide-react';
import { SPECIALS, SPECIAL_CONFIG, specialBlock, type Action, type Config, type Fx, type GameState, type SpecialId } from '@engine/index.ts';
import { SpecialArt, SpecialCardFace, SPECIAL_THEME } from './specialArt';
import { Modal, TokenIcon } from './ui';

export const SPECIAL_ICON: Record<SpecialId, typeof Coins> = { potOfGold: Coins, deathNote: BookX, bazooka: Bomb, antidado: Undo2, pasoDoble: ChevronsRight };

/** Ventana flotante que revela la carta del Cofre de Comunidad. Se cierra sola o con ✕ / clic fuera / Escape. */
export function CardReveal({ fx, state, onClose, seconds = 7 }: { fx: Extract<Fx, { kind: 'draw' }> | null; state: GameState; onClose: () => void; seconds?: number }) {
  useEffect(() => {
    if (!fx) return;
    const t = setTimeout(onClose, seconds * 1000);
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => { clearTimeout(t); window.removeEventListener('keydown', k); };
  }, [fx, onClose, seconds]);
  const who = state.players.find((p) => p.id === fx?.player);
  return (
    <AnimatePresence>
      {fx && (
        <motion.div key={fx.id} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} role="dialog" aria-label="Carta obtenida">
          <motion.div className="relative flex flex-col items-center gap-3" initial={{ y: 80, scale: 0.6, rotateY: 100, opacity: 0 }} animate={{ y: 0, scale: 1, rotateY: 0, opacity: 1 }} exit={{ y: -40, scale: 0.85, opacity: 0 }} transition={{ type: 'spring', stiffness: 170, damping: 15 }} style={{ perspective: 900 }} onClick={(e) => e.stopPropagation()}>
            <div className="text-center text-sm font-extrabold uppercase tracking-widest text-white drop-shadow">{who ? `${who.name} obtiene una carta` : 'Carta obtenida'}</div>
            {fx.special ? <SpecialCardFace id={fx.special} /> : (
              <div className="rounded-2xl p-4 text-center shadow-2xl" style={{ width: 'min(86vw, 300px)', background: 'linear-gradient(160deg,#f6e7b8,#d6a840)', color: '#3a2a00', boxShadow: '0 0 0 2px #0006, 0 0 0 4px #f0b42988' }}>
                <div className="text-[10px] font-bold uppercase tracking-[0.18em] opacity-80">Cofre de Comunidad</div>
                <Layers className="mx-auto my-3" size={42} />
                <p className="display text-lg leading-snug">{fx.text}</p>
              </div>
            )}
            <button className="hud-btn !px-3" onClick={onClose} aria-label="Cerrar carta"><X size={14} /> Cerrar</button>
            <motion.div className="h-1 w-48 origin-left rounded-full" style={{ background: 'var(--gold)' }} initial={{ scaleX: 1 }} animate={{ scaleX: 0 }} transition={{ duration: seconds, ease: 'linear' }} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Animación de activación de una carta especial (pantalla completa, sin bloquear la interacción). */
export function ActivationFx({ fx, state, reduce }: { fx: Extract<Fx, { kind: 'use' }> | null; state: GameState; reduce?: boolean }) {
  const [shown, setShown] = useState<typeof fx>(null);
  useEffect(() => { if (!fx) return; setShown(fx); const t = setTimeout(() => setShown(null), reduce ? 1600 : 3000); return () => clearTimeout(t); }, [fx, reduce]);
  const coins = useMemo(() => Array.from({ length: 26 }, (_, i) => ({ x: (i * 37) % 100, d: 0.9 + ((i * 13) % 10) / 10, delay: ((i * 7) % 10) / 14 })), []);
  const th = shown ? SPECIAL_THEME[shown.special] : null; const Icon = shown ? SPECIAL_ICON[shown.special] : null;
  const names = (ids: string[]) => ids.map((id) => state.players.find((p) => p.id === id)?.name ?? '').join(' y ');
  const by = state.players.find((p) => p.id === shown?.player)?.name;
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
            <div className="display text-3xl text-white drop-shadow-[0_2px_8px_rgba(0,0,0,.8)]">{SPECIALS[shown.special].name}</div>
            <div className="rounded-full bg-black/60 px-3 py-1 text-sm font-bold text-white">{by}{shown.targets.length ? ` → ${names(shown.targets)}` : ''}{shown.lost ? ` · −$${shown.lost}` : ''}{shown.tiles?.length ? ` · ${shown.tiles.length} casa${shown.tiles.length > 1 ? 's' : ''} destruida${shown.tiles.length > 1 ? 's' : ''}` : ''}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const CHOICES = [
  { id: 'rent', label: 'Pagará el doble de alquiler', sub: 'La próxima vez que deba pagar renta' },
  { id: 'jail', label: 'Directo a la cárcel', sub: 'Pierde su posición actual' },
  { id: 'money', label: `Pierde el ${SPECIAL_CONFIG.deathNote.moneyLossPct} % de su dinero`, sub: 'Del dinero disponible ahora' },
] as const;

/** Panel “Mis cartas”: inventario, descripciones, motivo si no se puede usar y selección de objetivos. */
export function MyCards({ open, onClose, state, cfg, uid, busy, onUse }: { open: boolean; onClose: () => void; state: GameState; cfg: Config; uid: string; busy: boolean; onUse: (a: Action) => Promise<boolean> }) {
  const me = state.players.find((p) => p.id === uid);
  const cards = me?.specials ?? [];
  const [pick, setPick] = useState<SpecialId | null>(null);
  const [targets, setTargets] = useState<string[]>([]); const [choice, setChoice] = useState<'rent' | 'jail' | 'money'>('rent');
  const rivals = state.players.filter((p) => p.id !== uid && !p.bankrupt);
  const use = async (card: SpecialId) => {
    if (card === 'deathNote' || card === 'bazooka') { setPick(card); setTargets([]); return; }
    if (await onUse({ type: 'useSpecial', card })) onClose();
  };
  const confirm = async () => {
    if (!pick) return;
    const a: Action = pick === 'deathNote' ? { type: 'useSpecial', card: pick, targets, choice } : { type: 'useSpecial', card: pick, targets };
    if (await onUse(a)) { setPick(null); onClose(); }
  };
  const max = pick === 'bazooka' ? SPECIAL_CONFIG.bazooka.maxTargets : 1;
  const toggle = (id: string) => setTargets((t) => (t.includes(id) ? t.filter((x) => x !== id) : max === 1 ? [id] : t.length < max ? [...t, id] : t));
  return (
    <>
      <Modal open={open && !pick} onClose={onClose} title="Mis cartas">
        {me && (me.potLeft > 0 || me.rollMod || me.doubleRent) && (
          <div className="mb-3 flex flex-wrap gap-1.5 text-xs font-bold">
            {me.potLeft > 0 && <span className="chip chip-gold">Pot of Gold activo · {me.potLeft} turno{me.potLeft > 1 ? 's' : ''}</span>}
            {me.rollMod && <span className="chip chip-gold">{me.rollMod === 'anti' ? 'Antidado' : 'Paso Doble'} listo para el próximo lanzamiento</span>}
            {me.doubleRent && <span className="chip chip-bad">Death Note: tu próximo alquiler será doble</span>}
          </div>
        )}
        {cards.length === 0 && <p className="muted text-sm">Aún no tienes cartas especiales. Pueden salir al caer en una casilla del Cofre de Comunidad (máximo {SPECIAL_CONFIG.maxHeld} guardadas).</p>}
        <ul className="space-y-3">
          {cards.map((id, i) => {
            const why = specialBlock(state, cfg, uid, id);
            return (
              <li key={id + i}>
                <SpecialCardFace id={id} compact>
                  <div className="flex items-center gap-2">
                    <button className="btn btn-gold !py-1 text-sm" disabled={!!why || busy} onClick={() => use(id)}>Usar</button>
                    {why && <span className="flex items-center gap-1 text-xs font-bold" style={{ opacity: 0.9 }}><Lock size={12} /> {why}</span>}
                  </div>
                </SpecialCardFace>
              </li>
            );
          })}
        </ul>
        <button className="btn mt-4 w-full" onClick={onClose}>Cerrar</button>
      </Modal>

      <Modal open={!!pick} onClose={() => setPick(null)} title={pick === 'deathNote' ? 'Death Note: elige a un rival' : `Bazooka: elige hasta ${max} rival${max > 1 ? 'es' : ''}`}>
        {pick && <div className="mb-3 overflow-hidden rounded-xl"><SpecialArt id={pick} className="block w-full" /></div>}
        <ul className="grid gap-2">
          {rivals.map((p) => { const on = targets.includes(p.id); return (
            <li key={p.id}><button className={`pick ${on ? 'pick-on' : ''}`} onClick={() => toggle(p.id)} aria-pressed={on}>
              <TokenIcon token={p.token} color={p.color} size={30} /><span className="min-w-0 flex-1 truncate text-left font-bold">{p.name}</span>
              <span className="text-sm font-bold">${p.money}</span><span className="muted text-xs">{Object.values(state.props).filter((o) => o.owner === p.id && o.houses > 0).length} con casas</span>
            </button></li>); })}
        </ul>
        {pick === 'deathNote' && <div className="mt-3"><div className="lbl">Condena (solo una)</div><ul className="grid gap-2">{CHOICES.map((c) => (
          <li key={c.id}><button className={`pick ${choice === c.id ? 'pick-on' : ''}`} onClick={() => setChoice(c.id)} aria-pressed={choice === c.id}><span className="flex-1 text-left"><b>{c.label}</b><span className="muted block text-xs">{c.sub}</span></span></button></li>))}</ul></div>}
        {pick === 'bazooka' && <p className="muted mt-3 text-xs"><Crosshair className="mr-1 inline" size={12} />Cada uno pierde hasta ${SPECIAL_CONFIG.bazooka.moneyLoss}. Se destruyen hasta {SPECIAL_CONFIG.bazooka.maxHouses} casas en total (las más cercanas a sus fichas). No se tocan terrenos ni dueños.</p>}
        <div className="mt-4 flex gap-2"><button className="btn flex-1" onClick={() => setPick(null)}>Volver</button><button className="btn btn-brand flex-1" disabled={busy || targets.length === 0} onClick={confirm}>Confirmar</button></div>
      </Modal>
    </>
  );
}
