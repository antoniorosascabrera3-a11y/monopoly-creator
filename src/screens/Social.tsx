import { useCallback, useEffect, useState } from 'react';
import { Search, UserPlus, Check, X, Ban, Mail, Eye } from 'lucide-react';
import { useApp } from '../lib/ctx';
import { supabase } from '../lib/supabase';
import { api } from '../lib/api';
import { Page } from '../components/ui';
import { PlayerName, isAdmin, staffOf } from '../components/AdminName';
import { Avatar, RankEmblem } from '../components/Rank';
import { t, errText } from '../lib/i18n';

const msg = errText;
interface F { id: string; username: string; avatar: string; frame: string; rating: number; online: boolean; status?: string; incoming?: boolean; room_code?: string | null; last_played?: string; display_role?: string | null; name_color?: string | null }
const Person = ({ f, children }: { f: F; children?: React.ReactNode }) => {
  const { go } = useApp();
  return <li className="panel flex items-center gap-2 p-2"><button onClick={() => go({ name: 'profile', userId: f.id })} className="flex min-w-0 flex-1 items-center gap-2 text-left"><span className="relative"><Avatar avatar={f.avatar} frame={f.frame} size={34} admin={isAdmin(staffOf(f))} /><span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white" style={{ background: f.online ? 'var(--ok)' : '#9ca3af' }} title={f.online ? t('En línea') : t('Desconectado')} /></span><span className="min-w-0"><b className="block truncate"><PlayerName name={f.username} staff={staffOf(f)} /></b><span className="muted text-xs">{f.online ? t('En línea') : t('Desconectado')}</span></span></button><RankEmblem points={f.rating} size={24} />{children}</li>;
};

/** Amigos: buscar jugadores, solicitudes, estado en línea, invitar a tu sala, jugadores recientes y bloqueos. */
export function Social() {
  const { toast, go } = useApp(); const [friends, setFriends] = useState<F[]>([]); const [recent, setRecent] = useState<F[]>([]); const [found, setFound] = useState<F[]>([]); const [q, setQ] = useState('');
  const [invites, setInvites] = useState<{ id: string; from: string; code: string; room: string; role?: string; color?: string | null }[]>([]); const [myRoom, setMyRoom] = useState<{ id: string; code: string } | null>(null);
  const load = useCallback(async () => {
    const [f, r, inv, rp] = await Promise.all([supabase.rpc('list_friends'), supabase.rpc('recent_players'), api<{ invites: typeof invites }>({ op: 'invites' }).catch(() => ({ invites: [] })), supabase.from('room_players').select('room_id, rooms(id, code, status, ranked)').order('joined_at', { ascending: false }).limit(5)]);
    setFriends((f.data ?? []) as F[]); setRecent((r.data ?? []) as F[]); setInvites(inv.invites);
    const lobby = ((rp.data ?? []) as unknown as { rooms: { id: string; code: string; status: string; ranked: boolean } | null }[]).find((x) => x.rooms?.status === 'lobby' && !x.rooms.ranked)?.rooms; setMyRoom(lobby ? { id: lobby.id, code: lobby.code } : null);
  }, []);
  useEffect(() => { load(); supabase.rpc('touch_presence'); const iv = setInterval(() => { if (!document.hidden) load(); }, 10000); return () => clearInterval(iv); }, [load]);
  const op = async (body: Record<string, unknown>, ok: string) => { try { await api(body); toast(ok, 'ok'); load(); } catch (e) { toast(msg(e), 'err'); } };
  const search = async () => { const { data, error } = await supabase.rpc('search_users', { q }); if (error) toast(error.message, 'err'); else setFound((data ?? []) as F[]); };
  const accepted = friends.filter((f) => f.status === 'accepted'); const pending = friends.filter((f) => f.status === 'pending' && f.incoming); const sent = friends.filter((f) => f.status === 'pending' && !f.incoming);
  return (
    <Page title={t('Amigos')} wide>
      {invites.length > 0 && <section className="panel mb-3 space-y-2 p-3" style={{ boxShadow: '0 0 0 2px var(--gold)' }}><h2 className="display text-lg"><Mail size={16} className="mr-1 inline" />{t('Invitaciones')}</h2>{invites.map((i) => <div key={i.id} className="flex items-center gap-2 text-sm"><span className="flex-1"><b><PlayerName name={i.from} staff={{ role: i.role, color: i.color }} /></b>{' '}{t('te invita a “{room}”', { room: i.room })}</span><button className="btn btn-gold !py-1" onClick={async () => { try { const r = await api<{ roomId: string }>({ op: 'join', code: i.code, name: 'Jugador' }); await api({ op: 'inviteDismiss', id: i.id }); go({ name: 'room', roomId: r.roomId }); } catch (e) { toast(msg(e), 'err'); } }}>{t('Unirme')}</button><button className="btn !py-1" onClick={() => op({ op: 'inviteDismiss', id: i.id }, t('Invitación descartada'))}><X size={14} /></button></div>)}</section>}
      <div className="mb-4 flex gap-2"><div className="relative flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-60" /><input className="field !pl-9" placeholder={t('Buscar jugador por nombre')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} /></div><button className="btn btn-brand" onClick={search}>{t('Buscar')}</button></div>
      {found.length > 0 && <ul className="mb-4 space-y-2">{found.map((f) => <Person key={f.id} f={f}><button className="btn !py-1 text-sm" onClick={() => op({ op: 'friendRequest', userId: f.id }, t('Solicitud enviada'))}><UserPlus size={14} />{t('Añadir')}</button></Person>)}</ul>}
      <div className="grid gap-4 lg:grid-cols-2">
        <section><h2 className="display mb-2 text-lg">{t('Amigos ({n})', { n: accepted.length })}</h2>{accepted.length === 0 && <p className="muted text-sm">{t('Aún no tienes amigos. Búscalos arriba.')}</p>}
          <ul className="space-y-2">{accepted.sort((a, b) => Number(b.online) - Number(a.online)).map((f) => <Person key={f.id} f={f}>
            {myRoom && <button className="btn !py-1 text-sm" title={t('Invitar a tu sala')} onClick={() => op({ op: 'invite', userId: f.id, roomId: myRoom.id }, t('Invitación enviada'))}>{t('Invitar')}</button>}
            {f.room_code && <button className="btn !py-1 text-sm" title={t('Está en una sala en espera')} onClick={async () => { try { const r = await api<{ roomId: string }>({ op: 'join', code: f.room_code, name: 'Jugador' }); go({ name: 'room', roomId: r.roomId }); } catch (e) { toast(msg(e), 'err'); } }}><Eye size={14} />{t('Unirme')}</button>}
            <button className="btn !p-1.5" aria-label={t('Eliminar amigo')} onClick={() => confirm(t('¿Eliminar a {username}?', { username: f.username })) && op({ op: 'friendRemove', userId: f.id }, t('Amigo eliminado'))}><X size={14} /></button>
            <button className="btn !p-1.5" aria-label={t('Bloquear')} onClick={() => confirm(t('¿Bloquear a {username}?', { username: f.username })) && op({ op: 'block', userId: f.id }, t('Jugador bloqueado'))}><Ban size={14} /></button></Person>)}</ul></section>
        <section className="space-y-4">
          {(pending.length > 0 || sent.length > 0) && <div><h2 className="display mb-2 text-lg">{t('Solicitudes')}</h2><ul className="space-y-2">{pending.map((f) => <Person key={f.id} f={f}><button className="btn btn-gold !py-1" onClick={() => op({ op: 'friendAccept', userId: f.id }, t('Ahora son amigos'))}><Check size={14} /></button><button className="btn !py-1" onClick={() => op({ op: 'friendRemove', userId: f.id }, t('Rechazada'))}><X size={14} /></button></Person>)}{sent.map((f) => <Person key={f.id} f={f}><span className="muted text-xs">{t('Enviada')}</span></Person>)}</ul></div>}
          <div><h2 className="display mb-2 text-lg">{t('Jugadores recientes')}</h2>{recent.length === 0 && <p className="muted text-sm">{t('Aparecerán aquí quienes jueguen contigo.')}</p>}<ul className="space-y-2">{recent.slice(0, 8).map((f) => <Person key={f.id} f={f}><button className="btn !py-1 text-sm" onClick={() => op({ op: 'friendRequest', userId: f.id }, t('Solicitud enviada'))}><UserPlus size={14} /></button><button className="btn !p-1.5" aria-label={t('Bloquear')} onClick={() => confirm(t('¿Bloquear a {username}?', { username: f.username })) && op({ op: 'block', userId: f.id }, t('Jugador bloqueado'))}><Ban size={14} /></button></Person>)}</ul></div>
        </section>
      </div>
    </Page>
  );
}
