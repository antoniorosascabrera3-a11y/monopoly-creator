import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { MessageCircle, Smile, Send, BellOff, Bell } from 'lucide-react';
import { SHOP, FREE_ITEMS, EMOTE_PACKS, packOfEmote } from '@engine/index.ts';
import { EmoteArt } from './EmoteArt';
import { useApp } from '../lib/ctx';
import { PlayerName, useStaff } from './AdminName';
import { supabase } from '../lib/supabase';
import { api } from '../lib/api';
import { t, errText } from '../lib/i18n';

interface Msg { id: number; user_id: string; name: string; kind: 'chat' | 'emote'; body: string; created_at: string }
const msg = errText;
const muteKey = 'mc.muted';
const readMuted = (): string[] => { try { return JSON.parse(localStorage.getItem(muteKey) ?? '[]'); } catch { return []; } };

/** Chat de sala y emotes (Realtime). Mensajes limitados a 200 caracteres y con límite de ritmo en el servidor; se puede silenciar a cada jugador localmente. */
export function ChatDock({ roomId, uid, bottom = 12 }: { roomId: string; uid: string; bottom?: number }) {
  const { me, toast, go } = useApp();
  const [tab, setTab] = useState<string>('basic');
  const [open, setOpen] = useState(false); const [emo, setEmo] = useState(false); const [msgs, setMsgs] = useState<Msg[]>([]); const [txt, setTxt] = useState('');
  const [muted, setMuted] = useState<string[]>(readMuted); const [blocked, setBlocked] = useState<string[]>([]); const [unread, setUnread] = useState(0); const [pops, setPops] = useState<Msg[]>([]);
  const openRef = useRef(open); openRef.current = open; const mutedRef = useRef(muted); mutedRef.current = muted; const blockedRef = useRef(blocked); blockedRef.current = blocked;
  const end = useRef<HTMLDivElement>(null);
  const staff = useStaff(msgs.map((m) => m.user_id));
  const push = useCallback((m: Msg) => {
    setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m].slice(-80)));
    if (m.kind === 'emote' && m.user_id === uid) { setPops((p) => [...p, m]); setTimeout(() => setPops((p) => p.filter((x) => x.id !== m.id)), 2600); return; } // también ves tu propio emote
    if (m.user_id === uid || mutedRef.current.includes(m.user_id) || blockedRef.current.includes(m.user_id)) return;
    if (m.kind === 'emote') { setPops((p) => [...p, m]); setTimeout(() => setPops((p) => p.filter((x) => x.id !== m.id)), 2600); }
    else if (!openRef.current) setUnread((n) => n + 1);
  }, [uid]);
  useEffect(() => {
    let alive = true;
    supabase.from('blocks').select('blocked_id').then(({ data }) => alive && setBlocked((data ?? []).map((r: { blocked_id: string }) => r.blocked_id)));
    supabase.from('room_messages').select('*').eq('room_id', roomId).order('id', { ascending: false }).limit(30).then(({ data }) => alive && setMsgs(((data ?? []) as Msg[]).reverse().filter((m) => m.kind === 'chat')));
    const ch = supabase.channel(`chat:${roomId}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${roomId}` }, (p) => push(p.new as Msg)).subscribe();
    return () => { alive = false; supabase.removeChannel(ch); };
  }, [roomId, push]);
  useEffect(() => { if (open) { setUnread(0); end.current?.scrollIntoView({ block: 'end' }); } }, [open, msgs.length]);
  const send = async () => { const b = txt.trim(); if (!b) return; setTxt(''); try { await api({ op: 'chat', roomId, body: b }); } catch (e) { toast(msg(e), 'err'); setTxt(b); } };
  const toggleMute = (id: string) => { const n = muted.includes(id) ? muted.filter((x) => x !== id) : [...muted, id]; setMuted(n); localStorage.setItem(muteKey, JSON.stringify(n)); };
  const emotes = SHOP.filter((i) => i.type === 'emote' && (FREE_ITEMS.includes(i.id) || (me?.inventory ?? []).includes(i.id)));
  const ownedPacks = EMOTE_PACKS.filter((pk) => (me?.inventory ?? []).includes(pk.id));
  const curPack = ownedPacks.find((pk) => pk.id === tab);
  const sendEmote = async (id: string) => { setEmo(false); try { await api({ op: 'emote', roomId, item: id }); } catch (er) { toast(msg(er), 'err'); } };
  const visible = msgs.filter((m) => m.kind === 'chat' && !blocked.includes(m.user_id));
  const others = [...new Map(visible.filter((m) => m.user_id !== uid).map((m) => [m.user_id, m.name])).entries()];
  return (
    <>
      <div className="pointer-events-none fixed left-3 z-[70] flex flex-col gap-1" style={{ bottom: bottom + 56 }} aria-live="polite">
        <AnimatePresence>{pops.map((p) => { const it = SHOP.find((s) => s.id === p.body); const pk = packOfEmote(p.body); return <motion.div key={p.id} initial={{ x: -30, opacity: 0, scale: 0.6 }} animate={{ x: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, y: -10 }} className="hud-bar flex items-center gap-2 px-3 py-1.5 text-sm font-bold">{pk ? <EmoteArt id={p.body} size={52} /> : <span className="text-2xl">{it?.value}</span>}<PlayerName name={p.name} staff={staff(p.user_id)} /></motion.div>; })}</AnimatePresence>
      </div>
      <div className="fixed left-3 z-[70] flex items-end gap-2" style={{ bottom }}>
        <button className="btn relative !p-2.5" onClick={() => { setOpen((o) => !o); setEmo(false); }} aria-label={t('Chat')} aria-expanded={open}><MessageCircle size={20} />{unread > 0 && <span className="absolute -right-1 -top-1 rounded-full px-1.5 text-[10px] font-black text-white" style={{ background: 'var(--bad)' }}>{unread}</span>}</button>
        <button className="btn !p-2.5" onClick={() => { setEmo((o) => !o); setOpen(false); }} aria-label={t('Emotes')} aria-expanded={emo}><Smile size={20} /></button>
      </div>
      <AnimatePresence>
        {emo && <motion.div initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.7, opacity: 0 }} className="panel fixed left-3 z-[71] w-[min(92vw,300px)] p-2" style={{ bottom: bottom + 52, transformOrigin: 'bottom left' }}>
          <div className="mb-1.5 flex gap-1 overflow-x-auto pb-0.5" role="tablist" aria-label={t('Paquetes de emoticones')}>
            <button role="tab" aria-selected={!curPack} className="chip shrink-0 text-[11px]" style={!curPack ? { background: 'var(--gold)', color: '#3a2800' } : undefined} onClick={() => setTab('basic')}>{t('Básicos')}</button>
            {ownedPacks.map((pk) => <button key={pk.id} role="tab" aria-selected={curPack?.id === pk.id} className="chip shrink-0 text-[11px]" style={curPack?.id === pk.id ? { background: 'var(--gold)', color: '#3a2800' } : undefined} onClick={() => setTab(pk.id)}>{t(pk.name)}</button>)}
          </div>
          <div className="grid grid-cols-4 gap-1">
            {curPack ? curPack.emotes.map(([id, name]) => <button key={id} className="btn !p-1.5" title={name} aria-label={name} onClick={() => sendEmote(id)}><EmoteArt id={id} size={42} title={name} /></button>)
              : emotes.map((e) => <button key={e.id} className="btn !p-2 text-2xl" title={t(e.name)} onClick={() => sendEmote(e.id)}>{/\p{Emoji}/u.test(e.value ?? '') && (e.value ?? '').length <= 4 ? e.value : <b className="text-base">{e.value}</b>}</button>)}
          </div>
          <button className="muted mt-1.5 w-full text-center text-[11px] underline" onClick={() => { setEmo(false); go({ name: 'shop' }); }}>{t('Conseguir más paquetes 💎')}</button>
        </motion.div>}
        {open && <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }} className="panel fixed left-3 z-[71] flex w-[min(92vw,320px)] flex-col" style={{ bottom: bottom + 52, height: 300 }}>
          <div className="flex-1 space-y-1 overflow-y-auto p-2 text-sm">
            {visible.length === 0 && <p className="muted text-xs">{t('Aún no hay mensajes.')}</p>}
            {visible.map((m) => <div key={m.id} className={mutedRef.current.includes(m.user_id) ? 'hidden' : ''}><b style={{ color: m.user_id === uid && staff(m.user_id).role !== 'admin' ? 'var(--gold)' : undefined }}><PlayerName name={m.name} staff={staff(m.user_id)} crown badge={false} />:</b> <span className="break-words">{m.body}</span></div>)}
            <div ref={end} />
          </div>
          {others.length > 0 && <div className="flex flex-wrap gap-1 border-t px-2 py-1" style={{ borderColor: 'var(--line)' }}>{others.map(([id, n]) => <button key={id} className="chip text-[10px]" onClick={() => toggleMute(id)} title={muted.includes(id) ? t('Quitar silencio') : t('Silenciar')}>{muted.includes(id) ? <BellOff size={10} /> : <Bell size={10} />}{n}</button>)}</div>}
          <form className="flex gap-1 border-t p-2" style={{ borderColor: 'var(--line)' }} onSubmit={(e) => { e.preventDefault(); send(); }}>
            <input className="field !py-1" maxLength={200} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={t('Escribe un mensaje')} aria-label={t('Mensaje')} /><button className="btn btn-brand !px-2.5" aria-label={t('Enviar')}><Send size={16} /></button>
          </form>
        </motion.div>}
      </AnimatePresence>
    </>
  );
}
