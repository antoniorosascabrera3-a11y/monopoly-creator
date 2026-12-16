import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../lib/ctx';
import { api } from '../lib/api';
import { supabase } from '../lib/supabase';
import { classicConfig, sanitizeConfig, type Config } from '@engine/index.ts';
import { Page, Num, Toggle } from '../components/ui';
import { Globe, Lock, Users, RefreshCw, LogIn, Search, Play } from 'lucide-react';
import { motion } from 'framer-motion';

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Error');
const STATUS: Record<string, string> = { lobby: 'En espera', playing: 'En juego', finished: 'Terminada' };

export function Create() {
  const { name, setName, go, toast, draft, setDraft, uid } = useApp();
  const [n, setN] = useState(name);
  const [saved, setSaved] = useState<{ id: string; name: string; config: Config }[]>([]);
  const [pick, setPick] = useState<string>(draft ? 'draft' : 'classic');
  const [busy, setBusy] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [rollS, setRollS] = useState<number | null>(null); const [manS, setManS] = useState<number | null>(null);
  useEffect(() => { supabase.from('rule_configs').select('id,name,config').eq('owner', uid).order('created_at', { ascending: false }).then(({ data }) => setSaved((data ?? []) as never)); }, [uid]);
  const base: Config = pick === 'classic' ? classicConfig() : pick === 'draft' && draft ? draft.config : sanitizeConfig(saved.find((s) => s.id === pick)?.config);
  // Los tiempos se pueden ajustar al crear la sala (el servidor vuelve a validarlos).
  const chosen: Config = { ...base, rules: { ...base.rules, ...(rollS !== null ? { rollSeconds: rollS } : {}), ...(manS !== null ? { manageSeconds: manS } : {}) } };
  const r = chosen.rules;

  const create = async () => {
    if (!n.trim()) return toast('Escribe tu nombre de jugador', 'err');
    setBusy(true);
    try { setName(n.trim()); const res = await api<{ roomId: string }>({ op: 'create', name: n.trim(), config: chosen, isPublic, roomName: roomName.trim() }); setDraft(null); go({ name: 'room', roomId: res.roomId }); }
    catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); }
  };
  return (
    <Page title="Crear sala">
      <div className="panel space-y-4 p-4">
        <div><label className="lbl" htmlFor="n">Tu nombre de jugador</label><input id="n" className="field" maxLength={20} value={n} onChange={(e) => setN(e.target.value)} /></div>
        <div>
          <label className="lbl" htmlFor="cfg">Configuración de la partida</label>
          <select id="cfg" className="field" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="classic">Monopoly clásico</option>
            {draft && <option value="draft">Borrador: {draft.name}</option>}
            {saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div><label className="lbl" htmlFor="rn">Nombre de la sala</label><input id="rn" className="field" maxLength={30} placeholder={`Sala de ${n || 'tu nombre'}`} value={roomName} onChange={(e) => setRoomName(e.target.value)} /></div>
        <div>
          <div className="lbl">Visibilidad</div>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Visibilidad de la sala">
            <button type="button" role="radio" aria-checked={!isPublic} className={`pick ${!isPublic ? 'pick-on' : ''}`} onClick={() => setIsPublic(false)}><Lock size={18} /><span className="text-left"><b>Privada</b><span className="muted block text-xs">Solo con código</span></span></button>
            <button type="button" role="radio" aria-checked={isPublic} className={`pick ${isPublic ? 'pick-on' : ''}`} onClick={() => setIsPublic(true)}><Globe size={18} /><span className="text-left"><b>Pública</b><span className="muted block text-xs">Aparece en Explorar salas</span></span></button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="lbl">Segundos para lanzar (0 = sin límite)</label><Num min={0} max={600} value={r.rollSeconds} onChange={setRollS} /></div>
          <div><label className="lbl">Segundos para gestionar (0 = sin límite)</label><Num min={0} max={600} value={r.manageSeconds} onChange={setManS} /></div>
        </div>
        <ul className="muted grid grid-cols-2 gap-1 text-sm">
          <li>Dinero inicial: ${r.startMoney}</li><li>Salida: ${r.goSalary}</li>
          <li>Subastas: {r.auctions ? 'sí' : 'no'}</li><li>Hipotecas: {r.mortgages ? 'sí' : 'no'}</li>
          <li>Fianza: ${r.jailFine}</li><li>Rondas máx.: {r.maxTurns || 'sin límite'}</li><li>Cartas especiales: {r.specialCards ? 'sí' : 'no'}</li>
        </ul>
        <div className="flex gap-2"><button className="btn btn-brand flex-1" disabled={busy} onClick={create}><Play size={16} />Crear sala</button><button className="btn" onClick={() => go({ name: 'creator' })}>Personalizar</button></div>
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
    if (!n.trim()) return toast('Escribe tu nombre de jugador', 'err');
    setBusy(true);
    try { setName(n.trim()); const res = await api<{ roomId: string }>({ op: 'join', code, name: n.trim() }); go({ name: 'room', roomId: res.roomId }); }
    catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); }
  };
  return (
    <Page title="Unirse a una sala">
      <div className="panel space-y-4 p-4">
        <div><label className="lbl" htmlFor="c">Código de sala</label>
          <input id="c" className="field display text-center text-3xl tracking-[0.3em]" maxLength={5} autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="XXXXX" /></div>
        <div><label className="lbl" htmlFor="jn">Tu nombre de jugador</label><input id="jn" className="field" maxLength={20} value={n} onChange={(e) => setN(e.target.value)} /></div>
        <button className="btn btn-brand w-full" disabled={busy || code.length !== 5} onClick={join}>Entrar a la sala</button>
        <p className="muted text-xs">¿Perdiste la conexión? Escribe el mismo código para volver a tu lugar.</p>
      </div>
    </Page>
  );
}

interface PublicRoom { id: string; code: string; name: string; host_name: string; players: number; max_players: number; status: 'lobby' | 'playing'; created_at: string }

/** Explorador de salas públicas: se actualiza solo (cada 4 s, al volver a la pestaña y al reconectar). */
function PublicRooms() {
  const { name, setName, go, toast } = useApp();
  const [rows, setRows] = useState<PublicRoom[] | null>(null);
  const [err, setErr] = useState(false); const [joining, setJoining] = useState<string | null>(null);
  const [nick, setNick] = useState(name); const [q, setQ] = useState('');
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('list_public_rooms');
    if (error) { setErr(true); return; }
    setErr(false); setRows((data ?? []) as PublicRoom[]);
  }, []);
  useEffect(() => {
    load(); const iv = setInterval(() => { if (!document.hidden) load(); }, 4000);
    const vis = () => { if (!document.hidden) load(); }; document.addEventListener('visibilitychange', vis); window.addEventListener('online', load);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); window.removeEventListener('online', load); };
  }, [load]);
  const join = async (r: PublicRoom) => {
    if (!nick.trim()) return toast('Escribe tu nombre de jugador', 'err');
    setJoining(r.id);
    try { setName(nick.trim()); const res = await api<{ roomId: string }>({ op: 'join', code: r.code, name: nick.trim() }); go({ name: 'room', roomId: res.roomId }); }
    catch (e) { toast(msg(e), 'err'); load(); } finally { setJoining(null); }
  };
  const list = (rows ?? []).filter((r) => !q.trim() || (r.name + r.host_name).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="panel p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="display flex items-center gap-2 text-xl"><Globe size={20} />Explorar salas</h2><span className="flex-1" />
        <div className="relative"><Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 opacity-60" /><input className="field !w-40 !py-1.5 !pl-8 text-sm" placeholder="Buscar" aria-label="Buscar sala" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className="btn !px-3 !py-1.5" onClick={load} aria-label="Actualizar lista"><RefreshCw size={15} /></button>
      </div>
      <div className="mb-3"><label className="lbl" htmlFor="nick">Tu nombre de jugador</label><input id="nick" className="field" maxLength={20} value={nick} onChange={(e) => setNick(e.target.value)} /></div>
      {err && <p className="mb-2 text-sm font-semibold" style={{ color: 'var(--bad)' }}>No se pudo cargar la lista. Si acabas de actualizar el juego, falta ejecutar la migración de salas públicas en Supabase.</p>}
      {rows === null && !err && <p className="muted text-sm">Buscando salas…</p>}
      {rows && list.length === 0 && <p className="muted text-sm">No hay salas públicas abiertas ahora mismo. Crea una y márcala como pública para que otros entren.</p>}
      <ul className="space-y-2">
        {list.map((r, i) => {
          const full = r.players >= r.max_players; const open = r.status === 'lobby' && !full;
          return (
            <motion.li key={r.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className="flex items-center gap-3 rounded-xl border p-2.5" style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-extrabold">{r.name}</div>
                <div className="muted truncate text-xs">Anfitrión: {r.host_name}</div>
              </div>
              <span className="chip" title="Jugadores"><Users size={12} />{r.players}/{r.max_players}</span>
              <span className={`chip ${r.status === 'lobby' ? 'chip-gold' : ''}`}>{r.status === 'lobby' ? (full ? 'Llena' : 'En espera') : 'En juego'}</span>
              <button className="btn btn-gold !py-1.5" disabled={!open || joining === r.id} onClick={() => join(r)}><LogIn size={15} />{joining === r.id ? 'Entrando…' : 'Unirse'}</button>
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
    <Page title="Jugar online" wide>
      <div className="mb-4 grid grid-cols-2 gap-3"><button className="btn btn-brand" onClick={() => go({ name: 'create' })}><Play size={16} />Crear sala</button><button className="btn" onClick={() => go({ name: 'join' })}><Lock size={16} />Unirme con código</button></div>
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]"><PublicRooms />
      <div className="panel self-start p-4">
        <h2 className="display mb-2 text-lg">Mis partidas</h2>
        {rows === null && <p className="muted text-sm">Cargando…</p>}
        {rows && list.length === 0 && <p className="muted text-sm">Todavía no tienes partidas. Crea una sala o entra con el código de un amigo.</p>}
        <ul className="space-y-2">{list.map((r) => (
          <li key={r.room_id} className="flex items-center gap-3"><span className="display text-lg tracking-widest">{r.rooms!.code}</span><span className="muted flex-1 text-sm">{STATUS[r.rooms!.status]}</span><button className="btn !py-1" onClick={() => go({ name: 'room', roomId: r.room_id })}>{r.rooms!.status === 'playing' ? 'Reconectar' : 'Entrar'}</button></li>
        ))}</ul>
      </div></div>
    </Page>
  );
}
