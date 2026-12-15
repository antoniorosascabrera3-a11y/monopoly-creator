import { useEffect, useState } from 'react';
import { useApp } from '../lib/ctx';
import { api } from '../lib/api';
import { supabase } from '../lib/supabase';
import { classicConfig, sanitizeConfig, type Config } from '@engine/index.ts';
import { Page } from '../components/ui';

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Error');
const STATUS: Record<string, string> = { lobby: 'En espera', playing: 'En juego', finished: 'Terminada' };

export function Create() {
  const { name, setName, go, toast, draft, setDraft, uid } = useApp();
  const [n, setN] = useState(name);
  const [saved, setSaved] = useState<{ id: string; name: string; config: Config }[]>([]);
  const [pick, setPick] = useState<string>(draft ? 'draft' : 'classic');
  const [busy, setBusy] = useState(false);
  useEffect(() => { supabase.from('rule_configs').select('id,name,config').eq('owner', uid).order('created_at', { ascending: false }).then(({ data }) => setSaved((data ?? []) as never)); }, [uid]);
  const chosen: Config = pick === 'classic' ? classicConfig() : pick === 'draft' && draft ? draft.config : sanitizeConfig(saved.find((s) => s.id === pick)?.config);
  const r = chosen.rules;

  const create = async () => {
    if (!n.trim()) return toast('Escribe tu nombre de jugador', 'err');
    setBusy(true);
    try { setName(n.trim()); const res = await api<{ roomId: string }>({ op: 'create', name: n.trim(), config: chosen }); setDraft(null); go({ name: 'room', roomId: res.roomId }); }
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
        <ul className="muted grid grid-cols-2 gap-1 text-sm">
          <li>Dinero inicial: ${r.startMoney}</li><li>Salida: ${r.goSalary}</li>
          <li>Subastas: {r.auctions ? 'sí' : 'no'}</li><li>Hipotecas: {r.mortgages ? 'sí' : 'no'}</li>
          <li>Fianza: ${r.jailFine}</li><li>Rondas máx.: {r.maxTurns || 'sin límite'}</li>
        </ul>
        <div className="flex gap-2"><button className="btn btn-brand flex-1" disabled={busy} onClick={create}>Crear sala</button><button className="btn" onClick={() => go({ name: 'creator' })}>Personalizar</button></div>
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

export function Online() {
  const { uid, go } = useApp();
  const [rows, setRows] = useState<{ room_id: string; rooms: { code: string; status: string; created_at: string } | null }[] | null>(null);
  useEffect(() => { supabase.from('room_players').select('room_id, rooms(code,status,created_at)').eq('user_id', uid).then(({ data }) => setRows((data ?? []) as never)); }, [uid]);
  const list = (rows ?? []).filter((r) => r.rooms).sort((a, b) => b.rooms!.created_at.localeCompare(a.rooms!.created_at));
  return (
    <Page title="Jugar online">
      <div className="mb-4 grid grid-cols-2 gap-3"><button className="btn btn-brand" onClick={() => go({ name: 'create' })}>Crear sala</button><button className="btn" onClick={() => go({ name: 'join' })}>Unirme con código</button></div>
      <div className="panel p-4">
        <h2 className="display mb-2 text-lg">Mis partidas</h2>
        {rows === null && <p className="muted text-sm">Cargando…</p>}
        {rows && list.length === 0 && <p className="muted text-sm">Todavía no tienes partidas. Crea una sala o entra con el código de un amigo.</p>}
        <ul className="space-y-2">{list.map((r) => (
          <li key={r.room_id} className="flex items-center gap-3"><span className="display text-lg tracking-widest">{r.rooms!.code}</span><span className="muted flex-1 text-sm">{STATUS[r.rooms!.status]}</span><button className="btn !py-1" onClick={() => go({ name: 'room', roomId: r.room_id })}>{r.rooms!.status === 'playing' ? 'Reconectar' : 'Entrar'}</button></li>
        ))}</ul>
      </div>
    </Page>
  );
}
