import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Crown, RotateCcw, Home, Coins, Sparkles } from 'lucide-react';
import { summarize, awards, winFxById, type GameState, type Config } from '@engine/index.ts';
import { usePublicProfiles } from '../lib/me';
import { WinFxCanvas } from './WinFxCanvas';
import { api } from '../lib/api';
import { useApp } from '../lib/ctx';
import { sfx } from '../lib/sfx';
import { Modal } from './ui';
import { RankEmblem } from './Rank';
import { PlayerName, useStaff } from './AdminName';
import { t, errText, tServer, displayName } from '../lib/i18n';

interface Extra { xp: number; coins: number; diamonds?: number; capped: boolean; delta: number; ratingBefore: number; ratingAfter: number; streak: number; newAch: string[]; rankBefore: string; rankAfter: string }
const msg = errText;
const PLACE = ['🥇', '🥈', '🥉'];

/** Gráfica real del patrimonio por ronda (datos `hist` del motor; sin datos inventados). */
function WealthChart({ hist, names, colors }: { hist: { r: number; w: Record<string, number> }[]; names: Record<string, string>; colors: Record<string, string> }) {
  if (hist.length < 2) return <p className="muted text-xs">{t('La partida fue demasiado corta para mostrar la evolución del patrimonio.')}</p>;
  const ids = Object.keys(names); const max = Math.max(1, ...hist.flatMap((h) => ids.map((i) => h.w[i] ?? 0)));
  const W = 320, H = 110, x = (i: number) => (i / (hist.length - 1)) * W, y = (v: number) => H - (v / max) * (H - 6) - 3;
  return <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t('Evolución del patrimonio por ronda')}>{ids.map((id) => <polyline key={id} fill="none" stroke={colors[id]} strokeWidth="2.2" strokeLinejoin="round" points={hist.map((h, i) => `${x(i)},${y(h.w[id] ?? 0)}`).join(' ')} />)}</svg>;
}

/** Pantalla de resultados: podio, patrimonio final, estadísticas reales, premios, recompensas del servidor y revancha. */
export function Results({ open, state, cfg, roomId, uid, ranked, sound, onMenu, onRoom }: { open: boolean; state: GameState; cfg: Config; roomId: string; uid: string; ranked: boolean; sound: boolean; onMenu: () => void; onRoom: (id: string) => void }) {
  const { me, particles, anim } = useApp();
  const pubs = usePublicProfiles(state.players.map((p) => p.id));
  const staff = useStaff(state.players.map((p) => p.id));
  const sum = useMemo(() => (open ? summarize(state, cfg, state.left ?? []) : null), [open, state, cfg]);
  const [extra, setExtra] = useState<Extra | null>(null); const [tries, setTries] = useState(0); const [err, setErr] = useState('');
  useEffect(() => { if (open) sfx('win', sound); }, [open, sound]);
  useEffect(() => { // el servidor cierra la partida de forma idempotente; reintenta unos segundos hasta que existan las recompensas
    if (!open || extra || tries > 6) return;
    const tl = setTimeout(async () => { try { const r = await api<{ result: { summary?: { extras?: Record<string, Extra> } } | null }>({ op: 'matchResult', roomId }); const e = r.result?.summary?.extras?.[uid]; if (e) setExtra(e); else setTries((n) => n + 1); } catch (e) { setErr(msg(e)); setTries((n) => n + 1); } }, tries === 0 ? 600 : 1500);
    return () => clearTimeout(tl);
  }, [open, extra, tries, roomId, uid]);
  if (!sum) return <Modal open={false} title="" children={null} />;
  const names = Object.fromEntries(state.players.map((p) => [p.id, displayName(p.name)])); const colors = Object.fromEntries(state.players.map((p) => [p.id, p.color]));
  const aw = awards(sum); const mine = sum.players.find((p) => p.id === uid);
  // El efecto lo elige quien GANA y lo ve toda la sala (los bots y quienes no tienen uno usan el confeti clásico)
  const winnerEq = sum.winner === uid ? me?.profile.equipped : pubs[sum.winner ?? '']?.equipped;
  const fx = winFxById(winnerEq?.winFx);
  return (
    <><Modal open={open} title={t('¡Fin de la partida!')}>
      <div className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 160, damping: 12 }} className="text-center">
          <Crown size={44} className="mx-auto" style={{ color: 'var(--gold)' }} /><div className="display gold-text text-3xl">{names[sum.winner ?? ''] ?? '—'}</div><div className="muted text-xs">{t('gana la partida · {turns} turnos · {rounds} rondas', { turns: sum.turns, rounds: sum.rounds })}</div>{fx.id !== 'wf_conf' && <div className="muted mt-0.5 text-[11px]">{t('Efecto de victoria: {name}', { name: fx.name })}</div>}
        </motion.div>
        <ol className="space-y-1.5">{sum.players.map((p, i) => <motion.li key={p.id} initial={{ x: -14, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.15 + i * 0.1 }} className="flex items-center gap-2 rounded-lg p-2 text-sm" style={{ background: p.id === uid ? 'color-mix(in srgb, var(--gold) 20%, transparent)' : 'color-mix(in srgb, var(--ink) 5%, transparent)' }}>
          <span className="w-7 text-center text-lg">{PLACE[i] ?? `${i + 1}º`}</span><span className="h-3 w-3 rounded-full" style={{ background: colors[p.id] }} /><b className="min-w-0 flex-1 truncate"><PlayerName name={p.name} staff={staff(p.id)} />{p.bot ? ' 🤖' : ''}{p.abandoned ? t(' (abandonó)') : ''}</b><b>${p.worth}</b></motion.li>)}</ol>
        {mine && <div className="grid grid-cols-3 gap-2 text-center text-xs">{[[t('Rentas cobradas'), `$${mine.stats.rent}`], [t('Rentas pagadas'), `$${mine.stats.paid}`], [t('Propiedades'), mine.stats.bought], [t('Casas/hoteles'), mine.stats.houses + mine.stats.hotels], [t('Tratos'), mine.stats.trades], [t('Mayor operación'), `$${mine.stats.biggest}`]].map(([k, v]) => <div key={k as string} className="rounded-lg p-2" style={{ background: 'color-mix(in srgb, var(--ink) 6%, transparent)' }}><div className="display text-base">{v}</div><div className="muted">{k}</div></div>)}</div>}
        <div><div className="lbl">{t('Patrimonio por ronda')}</div><WealthChart hist={sum.hist} names={names} colors={colors} /></div>
        {aw.length > 0 && <ul className="grid gap-1 text-xs sm:grid-cols-2">{aw.map((a) => <li key={a.key} className="rounded-lg border p-2" style={{ borderColor: 'var(--line)' }}><Sparkles size={12} className="mr-1 inline" /><b>{tServer(a.title)}</b>: {names[a.player]} <span className="muted">· {tServer(a.value)}</span></li>)}</ul>}
        <section className="rounded-xl border-2 p-3" style={{ borderColor: 'var(--gold)' }}>
          <div className="lbl">{t('Recompensas')}</div>
          {!sum.valid && <p className="text-sm">{t('Esta partida no cuenta para progreso: se necesitan al menos 2 humanos y una duración mínima.')}</p>}
          {sum.valid && !extra && <p className="muted text-sm">{tries > 6 ? (err || t('No se pudieron cargar las recompensas. Revisa en tu perfil más tarde.')) : t('Calculando recompensas en el servidor…')}</p>}
          {extra && <div className="space-y-1 text-sm"><div className="flex flex-wrap items-center gap-3"><b>{t('+{xp} XP', { xp: extra.xp })}</b><b><Coins size={13} className="inline" /> +{extra.coins}</b>{!!extra.diamonds && <b>💎 +{extra.diamonds}</b>}{extra.streak > 1 && <b>{t('🔥 racha {streak}', { streak: extra.streak })}</b>}</div>
            {extra.capped && <p className="muted text-xs">{t('Alcanzaste el límite diario de recompensas casuales.')}</p>}
            {ranked && <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.4 }} className="flex items-center gap-3"><RankEmblem points={extra.ratingBefore} size={34} /><span>→</span><RankEmblem points={extra.ratingAfter} size={44} showLabel /><b style={{ color: extra.delta >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{t('{v}{delta} pts', { v: extra.delta >= 0 ? '+' : '', delta: extra.delta })}</b></motion.div>}
            {ranked && extra.rankBefore !== extra.rankAfter && <div className="font-extrabold" style={{ color: extra.delta >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{extra.delta >= 0 ? t('¡Subiste a {rank}!', { rank: t(String(extra.rankAfter)) }) : t('Bajaste a {rank}', { rank: t(String(extra.rankAfter)) })}</div>}
            {extra.newAch.length > 0 && <div>{extra.newAch.length > 1 ? t('🏆 Logros nuevos desbloqueados') : t('🏆 Logro nuevo desbloqueado')}</div>}</div>}
        </section>
        <div className="flex gap-2">
          {!ranked && <button className="btn btn-gold flex-1" onClick={async () => { try { const r = await api<{ roomId: string }>({ op: 'rematch', roomId }); onRoom(r.roomId); } catch (e) { setErr(msg(e)); } }}><RotateCcw size={16} />{t('Revancha')}</button>}
          <button className="btn btn-brand flex-1" onClick={onMenu}><Home size={16} />{t('Menú')}</button>
        </div>
        {err && tries <= 6 && <p className="text-xs" style={{ color: 'var(--bad)' }}>{err}</p>}
      </div>
    </Modal>
    {open && particles && anim !== 0 && <div className="pointer-events-none fixed inset-0 z-[90]"><WinFxCanvas kind={fx.kind} /></div>}</>
  );
}
