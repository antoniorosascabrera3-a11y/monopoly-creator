import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Mail, LogOut, UserPlus, KeyRound, Pencil, Trophy, Swords } from 'lucide-react';
import { ACHIEVEMENTS, MODES, rankOf, levelOf, SEASON_CONFIG, RANKS, STREAK_TIERS, type Mode } from '@engine/index.ts';
import { useApp } from '../lib/ctx';
import { supabase } from '../lib/supabase';
import { api } from '../lib/api';
import { Page } from '../components/ui';
import { PlayerName, isAdmin, staffOf } from '../components/AdminName';
import { Avatar, LevelBadge, RankBar, RankEmblem, StreakFlame, titleText, rankLabel } from '../components/Rank';
import { t, errText, fmtDate } from '../lib/i18n';

const msg = errText;

/** Cuenta: registro (convierte al invitado en cuenta conservando su progreso), inicio de sesión, recuperación y cierre de sesión. */
export function Auth({ mode: m0 }: { mode?: 'login' | 'register' | 'recover' | 'newpass' }) {
  const { guest, email: cur, go, toast } = useApp();
  const [mode, setMode] = useState(m0 ?? (guest ? 'register' : 'login'));
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<string>) => { setBusy(true); try { toast(await f(), 'ok'); } catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); } };
  const checkPw = () => { if (pw.length < 8) throw new Error(t('La contraseña debe tener al menos 8 caracteres')); };
  if (!guest && mode !== 'newpass') return (
    <Page title={t('Cuenta')}>
      <div className="panel space-y-3 p-4"><p className="flex items-center gap-2 text-sm"><Mail size={16} />{t('Sesión iniciada como')}{' '}<b>{cur}</b></p>
        <button className="btn" onClick={async () => { await supabase.auth.signOut(); location.href = location.pathname; }}><LogOut size={16} />{t('Cerrar sesión')}</button></div>
    </Page>
  );
  return (
    <Page title={mode === 'register' ? t('Crear cuenta') : mode === 'login' ? t('Iniciar sesión') : mode === 'recover' ? t('Recuperar contraseña') : t('Nueva contraseña')}>
      <div className="panel space-y-3 p-4">
        {mode === 'register' && <p className="muted text-sm">{t('Eres invitado. Al crear tu cuenta')}{' '}<b>{t('conservas todo tu progreso')}</b>{' '}{t('(nivel, monedas, partidas) y podrás entrar desde otros dispositivos.')}</p>}
        {mode === 'login' && guest && <p className="text-sm font-semibold" style={{ color: 'var(--bad)' }}>{t('Al iniciar sesión en otra cuenta, el progreso de este invitado no se mezcla con ella.')}</p>}
        {mode !== 'newpass' && <div><label className="lbl" htmlFor="em">{t('Correo electrónico')}</label><input id="em" className="field" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>}
        {mode !== 'recover' && <div><label className="lbl" htmlFor="pw">{mode === 'newpass' ? t('Nueva contraseña') : t('Contraseña')}</label><input id="pw" className="field" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} /></div>}
        {mode === 'register' && <button className="btn btn-brand w-full" disabled={busy} onClick={() => run(async () => { checkPw(); const { error } = await supabase.auth.updateUser({ email: email.trim(), password: pw }); if (error) throw error; return t('Cuenta creada. Si tu proyecto exige confirmación, revisa tu correo.'); })}><UserPlus size={16} />{t('Crear cuenta')}</button>}
        {mode === 'login' && <button className="btn btn-brand w-full" disabled={busy} onClick={() => run(async () => { const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw }); if (error) throw new Error(/invalid/i.test(error.message) ? t('Correo o contraseña incorrectos') : error.message); setTimeout(() => (location.href = location.pathname), 400); return t('Sesión iniciada'); })}><KeyRound size={16} />{t('Entrar')}</button>}
        {mode === 'recover' && <button className="btn btn-brand w-full" disabled={busy} onClick={() => run(async () => { const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin }); if (error) throw error; return t('Si el correo existe, recibirás un enlace para restablecerla.'); })}>{t('Enviar enlace')}</button>}
        {mode === 'newpass' && <button className="btn btn-brand w-full" disabled={busy} onClick={() => run(async () => { checkPw(); const { error } = await supabase.auth.updateUser({ password: pw }); if (error) throw error; setTimeout(() => go({ name: 'menu' }), 600); return t('Contraseña actualizada'); })}>{t('Guardar contraseña')}</button>}
        <div className="flex flex-wrap gap-3 text-sm font-semibold">
          {mode !== 'register' && mode !== 'newpass' && guest && <button className="underline" onClick={() => setMode('register')}>{t('Crear cuenta')}</button>}
          {mode !== 'login' && mode !== 'newpass' && <button className="underline" onClick={() => setMode('login')}>{t('Ya tengo cuenta')}</button>}
          {mode !== 'recover' && mode !== 'newpass' && <button className="underline" onClick={() => setMode('recover')}>{t('Olvidé mi contraseña')}</button>}
          <button className="underline" onClick={() => go({ name: 'menu' })}>{t('Seguir como invitado')}</button>
        </div>
      </div>
    </Page>
  );
}

interface Pub { display_role?: string | null; name_color?: string | null; id: string; username: string; avatar: string; frame: string; title: string; rating: number; peak_rating: number; xp: number; games: number; wins: number; ranked_games: number; ranked_wins: number; streak: number; best_streak: number; totals: Record<string, number>; created_at: string; online: boolean; achievements: string[] }
interface Hist { room_id: string; finished_at: string; mode: string; ranked: boolean; place: number; players: number; rating_delta: number; xp: number; coins: number }
const Stat = ({ k, v }: { k: string; v: string | number }) => <div className="rounded-lg p-2 text-center" style={{ background: 'color-mix(in srgb, var(--ink) 6%, transparent)' }}><div className="display text-lg leading-tight">{v}</div><div className="muted text-[11px] font-semibold">{k}</div></div>;

/** Perfil propio (editable) o público de otro jugador (con comparación de estadísticas). */
export function ProfileScreen({ userId }: { userId?: string }) {
  const { uid, me, go, toast, refreshMe, guest } = useApp();
  const mine = !userId || userId === uid;
  const [pub, setPub] = useState<Pub | null>(null); const [hist, setHist] = useState<Hist[]>([]); const [name, setName] = useState(''); const [edit, setEdit] = useState(false);
  useEffect(() => {
    if (mine) { supabase.rpc('my_history', { lim: 15 }).then(({ data }) => setHist((data ?? []) as Hist[])); return; }
    api<{ profile: Pub | null }>({ op: 'publicProfile', userId }).then((r) => setPub(r.profile)).catch((e) => toast(msg(e), 'err'));
  }, [userId, mine, toast]);
  const mp = me?.profile; const p: Pub | null = mine && mp ? { id: uid, username: mp.username ?? '', avatar: mp.avatar, frame: mp.frame, title: mp.title, rating: mp.rating, peak_rating: mp.peak_rating, xp: mp.xp, games: mp.games, wins: mp.wins, ranked_games: mp.ranked_games, ranked_wins: mp.ranked_wins, streak: mp.streak, best_streak: mp.best_streak, totals: mp.totals ?? {}, created_at: mp.created_at, online: true, achievements: me!.achievements.map((a) => a.achievement_id), display_role: mp.display_role, name_color: mp.name_color } : pub;
  if (!p) return <Page title={t('Perfil')}><p className="muted text-sm">{mine && !me ? t('Cargando tu perfil… (si no carga, revisa que la Edge Function y la migración estén desplegadas)') : t('Cargando…')}</p></Page>;
  const wr = p.games ? Math.round((100 * p.wins) / p.games) : 0; const lv = levelOf(p.xp); const rk = rankOf(p.rating);
  return (
    <Page title={mine ? t('Mi perfil') : p.username} wide>
      {isAdmin(staffOf(p)) && <div className="panel mb-3 flex items-center gap-2 p-2 text-sm font-bold" style={{ borderColor: '#ffd23f' }}>{t('Administrador de Toñopoly · su rango competitivo ({label}) es independiente de este rol.', { label: rk.label })}</div>}
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="panel space-y-3 p-4 text-center">
          <div className="flex justify-center"><Avatar avatar={p.avatar} frame={p.frame} size={84} admin={isAdmin(staffOf(p))} /></div>
          <div>{edit && mine ? (
            <div className="flex gap-2"><input className="field" maxLength={16} value={name} onChange={(e) => setName(e.target.value)} aria-label={t('Nombre de usuario')} /><button className="btn btn-brand" onClick={async () => { try { await api({ op: 'setName', name }); toast(t('Nombre guardado'), 'ok'); setEdit(false); refreshMe(); } catch (e) { toast(msg(e), 'err'); } }}>OK</button></div>
          ) : <div className="display flex items-center justify-center gap-2 text-2xl"><PlayerName name={p.username} staff={staffOf(p)} />{mine && <button className="btn !p-1" onClick={() => { setName(p.username); setEdit(true); }} aria-label={t('Cambiar nombre')}><Pencil size={14} /></button>}</div>}
            <div className="muted text-sm font-semibold">{titleText(p.title)}</div></div>
          <div className="flex items-center justify-center gap-3"><RankEmblem points={p.rating} size={52} showLabel /><StreakFlame n={p.streak} size={30} /></div>
          <RankBar points={p.rating} />
          <div className="flex items-center justify-center gap-2 text-sm font-bold">{t('Nivel')}{' '}<LevelBadge xp={p.xp} /><span className="muted text-xs">{t('({into}/{need} XP)', { into: lv.into, need: lv.need })}</span></div>
          {mine && guest && <div className="rounded-lg border-2 border-dashed p-2 text-xs" style={{ borderColor: 'var(--gold)' }}>{t('Eres invitado.')}{' '}<button className="font-bold underline" onClick={() => go({ name: 'auth', mode: 'register' })}>{t('Crea una cuenta')}</button>{' '}{t('para no perder tu progreso.')}</div>}
          {mine && <div className="flex flex-wrap justify-center gap-2"><button className="btn !py-1 text-sm" onClick={() => go({ name: 'shop' })}>{t('Tienda y colección')}</button><button className="btn !py-1 text-sm" onClick={() => go({ name: 'auth' })}>{t('Cuenta')}</button></div>}
          {!mine && <button className="btn btn-brand" onClick={async () => { try { await api({ op: 'friendRequest', userId: p.id }); toast(t('Solicitud enviada'), 'ok'); } catch (e) { toast(msg(e), 'err'); } }}>{t('Añadir amigo')}</button>}
        </div>
        <div className="space-y-4">
          <div className="panel p-4">
            <h2 className="display mb-2 flex items-center gap-2 text-lg"><Trophy size={18} />{t('Estadísticas{v}', { v: !mine && me ? t(' (tú vs. él)') : '' })}</h2>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              <Stat k={t('Partidas')} v={p.games} /><Stat k={t('Victorias')} v={p.wins} /><Stat k={t('% victorias')} v={`${wr}%`} /><Stat k={t('Mejor racha')} v={p.best_streak} />
              <Stat k={t('Clasificatorias')} v={p.ranked_games} /><Stat k={t('Pico de puntos')} v={p.peak_rating} /><Stat k={t('Rango')} v={rankLabel(rk)} /><Stat k={t('Rentas cobradas')} v={`$${p.totals?.rent ?? 0}`} />
            </div>
            {!mine && mp && <div className="mt-3 text-xs"><div className="lbl">{t('Tú')}</div><div className="grid grid-cols-4 gap-2"><Stat k={t('Partidas')} v={mp.games} /><Stat k={t('Victorias')} v={mp.wins} /><Stat k={t('% vict.')} v={`${mp.games ? Math.round((100 * mp.wins) / mp.games) : 0}%`} /><Stat k={t('Puntos')} v={mp.rating} /></div></div>}
          </div>
          <div className="panel p-4">
            <h2 className="display mb-2 text-lg">{t('Logros ({n}/{n2})', { n: p.achievements.length, n2: ACHIEVEMENTS.length })}</h2>
            <ul className="grid gap-2 sm:grid-cols-2">{ACHIEVEMENTS.map((a) => { const on = p.achievements.includes(a.id); return <li key={a.id} className="rounded-lg border-2 p-2 text-sm" style={{ borderColor: on ? 'var(--gold)' : 'var(--line)', opacity: on ? 1 : 0.5 }}><b>{on ? '🏆 ' : '🔒 '}{t(a.name)}</b><div className="muted text-xs">{t(a.text)}</div></li>; })}</ul>
          </div>
          {mine && <div className="panel p-4">
            <h2 className="display mb-2 flex items-center gap-2 text-lg"><Swords size={18} />{t('Historial reciente')}</h2>
            {hist.length === 0 && <p className="muted text-sm">{t('Aún no hay partidas válidas registradas.')}</p>}
            <ul className="space-y-1 text-sm">{hist.map((h) => <li key={h.room_id} className="flex items-center gap-2"><b className="w-8">{h.place}º</b><span className="muted flex-1 text-xs">{t('{v} · {players} jugadores · {v2}', { v: fmtDate(h.finished_at), players: h.players, v2: h.ranked ? t('Clasificatoria') : (MODES[h.mode as Mode] ? t(MODES[h.mode as Mode].name) : h.mode) })}</span>{h.ranked && <b style={{ color: h.rating_delta >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{h.rating_delta >= 0 ? '+' : ''}{h.rating_delta}</b>}<span className="muted text-xs">{t('+{xp} XP', { xp: h.xp })}</span></li>)}</ul>
          </div>}
          {mine && <div className="panel p-4">
            <h2 className="display mb-2 text-lg">{t('Temporada {id}', { id: me?.season?.id })}</h2>
            <p className="muted mb-2 text-xs">{t('Dura {days} días{v}. Al cerrar, tus puntos se reducen parcialmente y recibes monedas según tu rango.', { days: SEASON_CONFIG.days, v: me?.season?.ends_at ? t(' · termina el {v}', { v: fmtDate(me.season.ends_at) }) : '' })}</p>
            <div className="flex flex-wrap gap-2">{me?.seasonHistory.map((h) => <span key={h.season} className="chip"><RankEmblem points={RANKS.find((r) => r.id === h.rank_id)?.min ?? 0} size={18} />{t('T{season}: {final_rating} pts', { season: h.season, final_rating: h.final_rating })}</span>)}</div>
            <details className="mt-3 text-xs"><summary className="cursor-pointer font-bold">{t('Tabla de rachas')}</summary><ul className="mt-1 grid grid-cols-2 gap-1">{STREAK_TIERS.map((tl) => <li key={tl.at}><b>{tl.at}</b> · {t(tl.title)}</li>)}</ul></details>
          </div>}
        </div>
      </div>
      <motion.span className="sr-only" initial={false}>{p.id}</motion.span>
    </Page>
  );
}
