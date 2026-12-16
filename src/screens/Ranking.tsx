import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Swords, Loader2 } from 'lucide-react';
import { RANKS, RANK_CONFIG, rankOf, modeConfig } from '@engine/index.ts';
import { useApp } from '../lib/ctx';
import { supabase } from '../lib/supabase';
import { api } from '../lib/api';
import { Page } from '../components/ui';
import { PlayerName, isAdmin, staffOf } from '../components/AdminName';
import { Avatar, RankBar, RankEmblem, StreakFlame, titleText } from '../components/Rank';

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Error');
interface Row { display_role?: string | null; name_color?: string | null; pos: number; user_id: string; username: string; avatar: string; frame: string; title: string; rating: number; value: number; games: number }
const KINDS = [['rating', 'Competitivo'], ['wins', 'Victorias'], ['streak_best', 'Mejor racha'], ['streak_active', 'Racha activa'], ['winrate', '% victorias'], ['friends_rating', 'Amigos']] as const;
const PERIODS = [['week', 'Semanal'], ['season', 'Temporada'], ['all', 'Histórico']] as const;
const MEDAL = ['#f5b800', '#c0c7d1', '#cd7f32'];

/** Clasificaciones (calculadas en el servidor con partidas válidas). El % de victorias exige mínimo 10 partidas. */
export function Ranking() {
  const { go } = useApp(); const [kind, setKind] = useState<(typeof KINDS)[number][0]>('rating'); const [period, setPeriod] = useState<(typeof PERIODS)[number][0]>('season');
  const [rows, setRows] = useState<Row[] | null>(null); const [err, setErr] = useState('');
  useEffect(() => { setRows(null); setErr(''); supabase.rpc('leaderboard', { kind, period, lim: 50 }).then(({ data, error }) => { if (error) setErr(/leaderboard|schema cache/i.test(error.message) ? 'Falta ejecutar la migración de cuentas y progresión en Supabase.' : error.message); else setRows((data ?? []) as Row[]); }); }, [kind, period]);
  const fmt = (v: number) => (kind === 'winrate' ? `${v}%` : String(Math.round(v)));
  return (
    <Page title="Clasificación" wide>
      <div className="mb-3 flex flex-wrap gap-1">{KINDS.map(([k, l]) => <button key={k} className={`btn !py-1 text-sm ${kind === k ? 'btn-gold' : ''}`} onClick={() => setKind(k)}>{l}</button>)}</div>
      <div className="mb-3 flex gap-1">{PERIODS.map(([k, l]) => <button key={k} className={`chip ${period === k ? 'chip-gold' : ''}`} onClick={() => setPeriod(k)}>{l}</button>)}</div>
      {kind === 'winrate' && <p className="muted mb-2 text-xs">Solo jugadores con al menos 10 partidas en el periodo.</p>}
      {err && <p className="text-sm font-semibold" style={{ color: 'var(--bad)' }}>{err}</p>}
      {!rows && !err && <p className="muted text-sm">Cargando…</p>}
      {rows?.length === 0 && <p className="muted text-sm">Aún no hay datos para esta clasificación.</p>}
      <ul className="space-y-1.5">{rows?.map((r, i) => (
        <motion.li key={r.user_id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.02 }}>
          <button className="panel flex w-full items-center gap-3 p-2 text-left" onClick={() => go({ name: 'profile', userId: r.user_id })} style={i < 3 ? { boxShadow: `0 0 0 2px ${MEDAL[i]}` } : undefined}>
            <span className="display w-8 text-center text-xl" style={{ color: MEDAL[i] ?? 'var(--muted)' }}>{r.pos}</span>
            <Avatar avatar={r.avatar} frame={r.frame} size={34} admin={isAdmin(staffOf(r))} />
            <span className="min-w-0 flex-1"><b className="block truncate"><PlayerName name={r.username} staff={staffOf(r)} /></b><span className="muted text-xs">{titleText(r.title)} · {r.games} partidas</span></span>
            <RankEmblem points={r.rating} size={26} /><b className="w-16 text-right text-lg">{fmt(r.value)}</b>
          </button></motion.li>))}</ul>
    </Page>
  );
}

/** Cola competitiva: 4 jugadores de rango parecido (la ventana se amplía con la espera), reglas fijas, sin bots. */
export function Compete() {
  const { me, go, toast } = useApp(); const [st, setSt] = useState<{ status: string; waited?: number; found?: number; need?: number; roomId?: string }>({ status: 'idle' });
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => { if (poll.current) clearInterval(poll.current); poll.current = null; };
  const check = useCallback(async () => { try { const r = await api<typeof st>({ op: 'queueStatus' }); setSt(r); if (r.status === 'matched' && r.roomId) { stop(); go({ name: 'room', roomId: r.roomId }); } if (r.status === 'idle') stop(); } catch (e) { toast(msg(e), 'err'); stop(); setSt({ status: 'idle' }); } }, [go, toast]);
  useEffect(() => { api<typeof st>({ op: 'queueStatus' }).then((r) => { setSt(r); if (r.status === 'searching') { poll.current = setInterval(check, 2000); } }).catch(() => {}); return () => { stop(); }; }, [check]);
  const join = async () => { try { const r = await api<typeof st>({ op: 'queueJoin' }); setSt(r); if (r.status === 'matched' && r.roomId) go({ name: 'room', roomId: r.roomId }); else { stop(); poll.current = setInterval(check, 2000); } } catch (e) { toast(msg(e), 'err'); } };
  const leave = async () => { stop(); await api({ op: 'queueLeave' }).catch(() => {}); setSt({ status: 'idle' }); };
  const rules = modeConfig('competitive').rules; const pts = me?.profile.rating ?? RANK_CONFIG.startRating; const rk = rankOf(pts);
  return (
    <Page title="Partida clasificatoria">
      <div className="panel space-y-3 p-4 text-center">
        <div className="flex justify-center"><RankEmblem points={pts} size={72} showLabel /></div><RankBar points={pts} />
        <div className="flex justify-center gap-4 text-sm"><span><b>{me?.profile.ranked_games ?? 0}</b> partidas</span><StreakFlame n={me?.profile.streak ?? 0} />{rk.division && <span className="muted">{rk.label}</span>}</div>
        {(me?.profile.ranked_games ?? 0) < RANK_CONFIG.placementGames && <p className="muted text-xs">Primeras {RANK_CONFIG.placementGames} partidas: tu rango se está calibrando.</p>}
        {st.status === 'searching' ? (
          <div className="space-y-2"><div className="flex items-center justify-center gap-2 font-bold"><Loader2 className="animate-spin" />Buscando rivales… {st.waited ?? 0} s</div><div className="muted text-sm">{st.found}/{st.need} jugadores encontrados · la búsqueda se amplía con el tiempo</div><button className="btn" onClick={leave}>Cancelar búsqueda</button></div>
        ) : <button className="btn btn-brand btn-play w-full" onClick={join} disabled={!me?.profile.username}><Swords size={20} />Buscar partida</button>}
        {!me && <p className="muted text-xs">Cargando tu perfil…</p>}
      </div>
      <div className="panel mt-3 p-4 text-sm">
        <h2 className="display mb-1 text-lg">Reglas fijas</h2>
        <ul className="muted list-disc space-y-0.5 pl-5 text-xs"><li>${rules.startMoney} iniciales, salida ${rules.goSalary}, subastas y {rules.maxTurns} turnos por jugador como máximo.</li><li>Tiempos obligatorios: {rules.rollSeconds} s para lanzar y {rules.manageSeconds} s para gestionar.</li><li>Cartas especiales sin efectos devastadores, sin eventos y sin bots.</li><li>Puntos por puesto (4 jugadores de igual nivel): +35 / +12 / −12 / −35. Abandonar resta puntos extra. No se ganan puntos por comprar o construir.</li><li>Rangos: {RANKS.map((r) => r.name).join(' · ')}.</li></ul>
      </div>
    </Page>
  );
}
