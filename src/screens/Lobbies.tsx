import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../lib/ctx';
import { api } from '../lib/api';
import { supabase } from '../lib/supabase';
import { PlayerName } from '../components/AdminName';
import { classicConfig, sanitizeConfig, modeConfig, themeConfig, maxPlayersFor, isThemeId, MODES, THEMES, THEME_ORDER, type Config, type Mode, type ThemeId } from '@engine/index.ts';
import { t, errText, T, fmtTime } from '../lib/i18n';
import { MapPreview } from '../components/MapPreview';
import { Page, Num, Toggle } from '../components/ui';
import { Globe, Lock, Users, RefreshCw, LogIn, Search, Play } from 'lucide-react';
import { motion } from 'framer-motion';

const msg = errText;
const STATUS: Record<string, string> = { lobby: T('En espera'), playing: T('En juego'), finished: T('Terminada') };

export function Create() {
  const { name, setName, go, toast, draft, setDraft, uid } = useApp();
  const [n, setN] = useState(name);
  const [saved, setSaved] = useState<{ id: string; name: string; config: Config }[]>([]);
  const [pick, setPick] = useState<string>(draft ? 'draft' : 'classic');
  const [busy, setBusy] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [roomName, setRoomName] = useState(''); const [mode, setMode] = useState<string>('classic');
  const [rollS, setRollS] = useState<number | null>(null); const [manS, setManS] = useState<number | null>(null);
  useEffect(() => { supabase.from('rule_configs').select('id,name,config').eq('owner', uid).order('created_at', { ascending: false }).then(({ data }) => setSaved((data ?? []) as never)); }, [uid]);
  const base: Config = pick === 'classic' ? classicConfig() : isThemeId(pick) ? themeConfig(pick) : pick === 'draft' && draft ? draft.config : sanitizeConfig(saved.find((s) => s.id === pick)?.config);
  // Los tiempos se pueden ajustar al crear la sala (el servidor vuelve a validarlos).
  const mbase = mode === 'classic' ? base : modeConfig(mode as Mode, base);
  const chosen: Config = { ...mbase, rules: { ...mbase.rules, ...(rollS !== null ? { rollSeconds: rollS } : {}), ...(manS !== null ? { manageSeconds: manS } : {}) } };
  const r = chosen.rules;
  const cap = maxPlayersFor(chosen.board.length); const [maxP, setMaxP] = useState<number | null>(null); const players = Math.min(maxP ?? cap, cap);

  const create = async () => {
    if (!n.trim()) return toast(t('Escribe tu nombre de jugador'), 'err');
    setBusy(true);
    try { setName(n.trim()); const res = await api<{ roomId: string }>({ op: 'create', name: n.trim(), config: chosen, isPublic, roomName: roomName.trim(), mode, maxPlayers: players }); setDraft(null); go({ name: 'room', roomId: res.roomId }); }
    catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); }
  };
  return (
    <Page title={t('Crear sala')}>
      <div className="panel space-y-4 p-4">
        <div><label className="lbl" htmlFor="n">{t('Tu nombre de jugador')}</label><input id="n" className="field" maxLength={20} value={n} onChange={(e) => setN(e.target.value)} /></div>
        <div>
          <label className="lbl" htmlFor="cfg">{t('Configuración de la partida')}</label>
          <select id="cfg" className="field" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="classic">{t('Toñopoly clásico · 40 casillas · hasta 8 jugadores')}</option>
            <optgroup label={t('Mapas de Estados Unidos · 48 casillas · hasta 6 jugadores')}>
              {THEME_ORDER.filter((id) => THEMES[id].region === 'us').map((id) => <option key={id} value={id}>{THEMES[id].icon} {t(THEMES[id].name)}</option>)}
            </optgroup>
            <optgroup label={t('Mapas de México · 48 casillas · hasta 6 jugadores')}>
              {THEME_ORDER.filter((id) => THEMES[id].region === 'mx').map((id) => <option key={id} value={id}>{THEMES[id].icon} {t(THEMES[id].name)}</option>)}
            </optgroup>
            {(draft || saved.length > 0) && <optgroup label={t('Mis configuraciones')}>
              {draft && <option value="draft">{t('Borrador')}: {draft.name}</option>}
              {saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </optgroup>}
          </select>
        </div>
        {isThemeId(pick) && <MapPreview id={pick} />}
        <div><label className="lbl" htmlFor="np">{t('¿Cuántos jugadores van a jugar? (máx. {cap} en este tablero)', { cap })}</label><select id="np" className="field" value={players} onChange={(e) => setMaxP(Number(e.target.value))}>{Array.from({ length: cap - 1 }, (_, i) => i + 2).map((n2) => <option key={n2} value={n2}>{t('{n2} jugadores', { n2 })}</option>)}</select></div>
        <div><label className="lbl" htmlFor="md">{t('Modalidad')}</label><select id="md" className="field" value={mode} onChange={(e) => setMode(e.target.value)}>{(Object.keys(MODES) as (keyof typeof MODES)[]).filter((k) => k !== 'competitive' && k !== 'custom').map((k) => <option key={k} value={k}>{t(MODES[k].name)}</option>)}</select><p className="muted mt-1 text-xs">{t(MODES[mode as keyof typeof MODES]?.text ?? '')}{mode !== 'classic' ? t(' Reemplaza las reglas correspondientes de la configuración elegida.') : ''}</p></div>
        <div><label className="lbl" htmlFor="rn">{t('Nombre de la sala')}</label><input id="rn" className="field" maxLength={30} placeholder={t('Sala de {v}', { v: n || t('tu nombre') })} value={roomName} onChange={(e) => setRoomName(e.target.value)} /></div>
        <div>
          <div className="lbl">{t('Visibilidad')}</div>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('Visibilidad de la sala')}>
            <button type="button" role="radio" aria-checked={!isPublic} className={`pick ${!isPublic ? 'pick-on' : ''}`} onClick={() => setIsPublic(false)}><Lock size={18} /><span className="text-left"><b>{t('Privada')}</b><span className="muted block text-xs">{t('Solo con código')}</span></span></button>
            <button type="button" role="radio" aria-checked={isPublic} className={`pick ${isPublic ? 'pick-on' : ''}`} onClick={() => setIsPublic(true)}><Globe size={18} /><span className="text-left"><b>{t('Pública')}</b><span className="muted block text-xs">{t('Aparece en Explorar salas')}</span></span></button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="lbl">{t('Segundos para lanzar (0 = sin límite)')}</label><Num min={0} max={600} value={r.rollSeconds} onChange={setRollS} /></div>
          <div><label className="lbl">{t('Segundos para gestionar (0 = sin límite)')}</label><Num min={0} max={600} value={r.manageSeconds} onChange={setManS} /></div>
        </div>
        <ul className="muted grid grid-cols-2 gap-1 text-sm">
          <li>{t('Dinero inicial: ${startMoney}', { startMoney: r.startMoney })}</li><li>{t('Salida: ${goSalary}', { goSalary: r.goSalary })}</li>
          <li>{t('Subastas: {v}', { v: r.auctions ? t('sí') : t('no') })}</li><li>{t('Hipotecas: {v}', { v: r.mortgages ? t('sí') : t('no') })}</li>
          <li>{t('Fianza: ${jailFine}', { jailFine: r.jailFine })}</li><li>{t('Rondas máx.: {v}', { v: r.maxTurns || t('sin límite') })}</li><li>{t('Cartas especiales: {v}', { v: r.specialCards ? t('sí') : t('no') })}</li>
        </ul>
        <div className="flex gap-2"><button className="btn btn-brand flex-1" disabled={busy} onClick={create}><Play size={16} />{t('Crear sala')}</button><button className="btn" onClick={() => go({ name: 'creator' })}>{t('Personalizar')}</button></div>
      </div>
    </Page>
  );
}

export function Join({ code: initial }: { code?: string }) {
  const { name, setName, go, toast } = useApp();
  const [code, setCode] = useState((initial ?? '').toUpperCase());
  const [n, setN] = useState(name);
  const [busy, setBusy] = useState(false);
  const join = async () => {
    if (!n.trim()) return toast(t('Escribe tu nombre de jugador'), 'err');
    setBusy(true);
    try { setName(n.trim()); const res = await api<{ roomId: string }>({ op: 'join', code, name: n.trim() }); go({ name: 'room', roomId: res.roomId }); }
    catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); }
  };
  return (
    <Page title={t('Unirse a una sala')}>
      <div className="panel space-y-4 p-4">
        <div><label className="lbl" htmlFor="c">{t('Código de sala')}</label>
          <input id="c" className="field display text-center text-3xl tracking-[0.3em]" maxLength={5} autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="XXXXX" /></div>
        <div><label className="lbl" htmlFor="jn">{t('Tu nombre de jugador')}</label><input id="jn" className="field" maxLength={20} value={n} onChange={(e) => setN(e.target.value)} /></div>
        <button className="btn btn-brand w-full" disabled={busy || code.length !== 5} onClick={join}>{t('Entrar a la sala')}</button>
        <p className="muted text-xs">{t('¿Perdiste la conexión? Escribe el mismo código para volver a tu lugar.')}</p>
      </div>
    </Page>
  );
}

interface PublicRoom { id: string; code: string; name: string; host_name: string; players: number; max_players: number; status: 'lobby' | 'playing'; created_at: string; host_role?: string | null; host_color?: string | null }

/** Explorador de salas públicas: se actualiza solo (cada 4 s, al volver a la pestaña y al reconectar). */
function PublicRooms() {
  const { name, setName, go, toast } = useApp();
  const [rows, setRows] = useState<PublicRoom[] | null>(null);
  const [err, setErr] = useState<string | null>(null); const [joining, setJoining] = useState<string | null>(null);
  const [nick, setNick] = useState(name); const [q, setQ] = useState(''); const [updated, setUpdated] = useState(0); const [spin, setSpin] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('list_public_rooms');
    if (error) {
      const missing = error.code === 'PGRST202' || error.code === '42883' || /list_public_rooms|schema cache/i.test(error.message);
      setErr(missing ? t('Falta ejecutar la migración de salas públicas en Supabase (SQL Editor). Hasta entonces el explorador no puede funcionar.') : /fetch|network/i.test(error.message) ? t('Sin conexión con Supabase. Reintentando automáticamente…') : t('Error al consultar las salas: {message}', { message: error.message })); return;
    }
    setErr(null); setRows((data ?? []) as PublicRoom[]); setUpdated(Date.now());
  }, []);
  useEffect(() => {
    load(); const iv = setInterval(() => { if (!document.hidden) load(); }, 4000);
    const vis = () => { if (!document.hidden) load(); }; document.addEventListener('visibilitychange', vis); window.addEventListener('online', load);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); window.removeEventListener('online', load); };
  }, [load]);
  const join = async (r: PublicRoom) => {
    if (!nick.trim()) return toast(t('Escribe tu nombre de jugador'), 'err');
    setJoining(r.id);
    try { setName(nick.trim()); const res = await api<{ roomId: string }>({ op: 'join', code: r.code, name: nick.trim() }); go({ name: 'room', roomId: res.roomId }); }
    catch (e) { toast(msg(e), 'err'); load(); } finally { setJoining(null); }
  };
  const list = (rows ?? []).filter((r) => !q.trim() || (r.name + r.host_name).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="panel p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="display flex items-center gap-2 text-xl"><Globe size={20} />{t('Explorar salas')}</h2><span className="flex-1" />
        <div className="relative"><Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 opacity-60" /><input className="field !w-40 !py-1.5 !pl-8 text-sm" placeholder={t('Buscar')} aria-label={t('Buscar sala')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className="btn !px-3 !py-1.5" onClick={async () => { setSpin(true); await load(); setTimeout(() => setSpin(false), 400); }} aria-label={t('Actualizar lista')}><RefreshCw size={15} className={spin ? 'animate-spin' : ''} />{t('Actualizar')}</button>
      </div>
      <div className="mb-3"><label className="lbl" htmlFor="nick">{t('Tu nombre de jugador')}</label><input id="nick" className="field" maxLength={20} value={nick} onChange={(e) => setNick(e.target.value)} /></div>
      {err && <div className="mb-2 rounded-lg border-2 p-2 text-sm font-semibold" style={{ borderColor: 'var(--bad)', color: 'var(--bad)' }} role="alert">⚠ {err}</div>}
      {rows === null && !err && <p className="muted flex items-center gap-2 text-sm"><RefreshCw size={14} className="animate-spin" />{t('Buscando salas…')}</p>}
      {rows && !err && list.length === 0 && <div className="rounded-lg border-2 border-dashed p-4 text-center text-sm" style={{ borderColor: 'var(--line)' }}><b>{t('No hay salas públicas abiertas.')}</b><br /><span className="muted">{t('Crea una marcándola como pública y aparecerá aquí para todos.')}</span></div>}
      {updated > 0 && !err && <p className="muted mb-1 text-[11px]">{t('Se actualiza sola cada 4 s · última vez {v}', { v: fmtTime(updated) })}</p>}
      <ul className="space-y-2">
        {list.map((r, i) => {
          const full = r.players >= r.max_players; const open = r.status === 'lobby' && !full;
          return (
            <motion.li key={r.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className="flex items-center gap-3 rounded-xl border p-2.5" style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-extrabold">{r.name}</div>
                <div className="muted truncate text-xs">{t('Anfitrión:')}{' '}<PlayerName name={r.host_name} staff={{ role: r.host_role, color: r.host_color }} /></div>
              </div>
              <span className="chip" title={t('Jugadores')}><Users size={12} />{r.players}/{r.max_players}</span>
              <span className={`chip ${r.status === 'lobby' ? 'chip-gold' : ''}`}>{r.status === 'lobby' ? (full ? t('Llena') : t('En espera')) : t('En juego')}</span>
              <button className="btn btn-gold !py-1.5" disabled={!open || joining === r.id} onClick={() => join(r)}><LogIn size={15} />{joining === r.id ? t('Entrando…') : t('Unirse')}</button>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}

export function Online() {
  const { uid, go } = useApp();
  const [rows, setRows] = useState<{ room_id: string; rooms: { code: string; status: string; created_at: string } | null }[] | null>(null);
  useEffect(() => { supabase.from('room_players').select('room_id, rooms(code,status,created_at)').eq('user_id', uid).then(({ data }) => setRows((data ?? []) as never)); }, [uid]);
  const list = (rows ?? []).filter((r) => r.rooms).sort((a, b) => b.rooms!.created_at.localeCompare(a.rooms!.created_at));
  return (
    <Page title={t('Jugar online')} wide>
      <div className="mb-4 grid grid-cols-2 gap-3"><button className="btn btn-brand" onClick={() => go({ name: 'create' })}><Play size={16} />{t('Crear sala')}</button><button className="btn" onClick={() => go({ name: 'join' })}><Lock size={16} />{t('Unirme con código')}</button></div>
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]"><PublicRooms />
      <div className="panel self-start p-4">
        <h2 className="display mb-2 text-lg">{t('Mis partidas')}</h2>
        {rows === null && <p className="muted text-sm">{t('Cargando…')}</p>}
        {rows && list.length === 0 && <p className="muted text-sm">{t('Todavía no tienes partidas. Crea una sala o entra con el código de un amigo.')}</p>}
        <ul className="space-y-2">{list.map((r) => (
          <li key={r.room_id} className="flex items-center gap-3"><span className="display text-lg tracking-widest">{r.rooms!.code}</span><span className="muted flex-1 text-sm">{t(STATUS[r.rooms!.status])}</span><button className="btn !py-1" onClick={() => go({ name: 'room', roomId: r.room_id })}>{r.rooms!.status === 'playing' ? t('Reconectar') : t('Entrar')}</button></li>
        ))}</ul>
      </div></div>
    </Page>
  );
}
