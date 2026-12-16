import { useMemo, useState } from 'react';
import { Coins, Check, Lock } from 'lucide-react';
import { SHOP, type ItemType, type ShopItem } from '@engine/index.ts';
import { useApp } from '../lib/ctx';
import { api } from '../lib/api';
import { sfx } from '../lib/sfx';
import { Page } from '../components/ui';
import { Avatar } from '../components/Rank';
import { Preview3D } from '../components/Preview3D';

const TABS: { id: ItemType; label: string }[] = [
  { id: 'tokenColor', label: 'Color de ficha' }, { id: 'avatar', label: 'Avatares' }, { id: 'frame', label: 'Marcos' }, { id: 'title', label: 'Títulos' },
  { id: 'emote', label: 'Emotes' }, { id: 'winFx', label: 'Victoria' },
];
const RAR = { common: '#9ca3af', rare: '#3b82f6', epic: '#a855f7', legendary: '#f59e0b' };
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Error');

/** Vista previa según el tipo de objeto. */
function Preview({ it }: { it: ShopItem }) {
  const v = it.value ?? '';
  if (it.type === 'tokenColor') return <Preview3D kind="pawn" color={v} />;
  if (it.type === 'avatar') return <div className="flex h-40 items-center justify-center"><Avatar avatar={it.id} size={110} /></div>;
  if (it.type === 'frame') return <div className="flex h-40 items-center justify-center"><Avatar avatar="av_hat" frame={it.id} size={110} /></div>;
  if (it.type === 'winFx') return <div className="relative flex h-40 items-center justify-center overflow-hidden rounded-xl" style={{ background: '#0b1020' }}>{Array.from({ length: 18 }, (_, i) => <span key={i} className="absolute rounded-full" style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%`, width: 4 + (i % 4) * 3, height: 4 + (i % 4) * 3, background: ['#ffd23f', '#38bdf8', '#f43f5e', '#22c55e'][i % 4], animation: `floaty ${2 + (i % 5) * 0.5}s ease-in-out ${i * 0.1}s infinite` }} />)}<b className="relative text-white">{it.name}</b></div>;
  if (it.type === 'emote') return <div className="flex h-40 items-center justify-center text-7xl">{v.length <= 3 && /\p{Emoji}/u.test(v) ? v : <b className="display text-5xl">{v}</b>}</div>;
  if (it.type === 'title') return <div className="flex h-40 items-center justify-center"><span className="display gold-text text-3xl">{v}</span></div>;
  return <div className="flex h-40 items-center justify-center rounded-xl text-sm font-bold" style={{ background: 'linear-gradient(135deg, var(--gold), var(--brand))', color: '#fff' }}>{it.name}</div>;
}

/** Tienda y colección: solo cosméticos, con monedas virtuales del juego (no hay dinero real ni ventajas). */
export function Shop() {
  const { me, refreshMe, toast, sound } = useApp(); const [tab, setTab] = useState<ItemType>('tokenColor'); const [sel, setSel] = useState<ShopItem | null>(null); const [busy, setBusy] = useState(false);
  const owned = useMemo(() => new Set(me?.inventory ?? []), [me]);
  const eq = me?.profile.equipped ?? {}; const isEq = (it: ShopItem) => (it.type === 'avatar' ? me?.profile.avatar : it.type === 'frame' ? me?.profile.frame : it.type === 'title' ? me?.profile.title : eq[it.type]) === it.id;
  const items = SHOP.filter((i) => i.type === tab); const cur = sel && sel.type === tab ? sel : items[0];
  const act = async (op: 'buy' | 'equip', it: ShopItem) => { setBusy(true); try { await api({ op, item: it.id }); await refreshMe(); sfx(op === 'buy' ? 'buy' : 'click', sound); toast(op === 'buy' ? 'Comprado' : 'Equipado', 'ok'); } catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); } };
  return (
    <Page title="Tienda y colección" wide>
      <div className="mb-3 flex items-center gap-2"><span className="money-pill"><Coins size={14} />{me?.profile.coins ?? 0}</span><span className="muted text-xs">Solo cosméticos: no dan ventajas. Las monedas se ganan jugando.</span></div>
      <div className="mb-3 flex gap-1 overflow-x-auto pb-1">{TABS.map((t) => <button key={t.id} className={`btn !py-1 text-sm ${tab === t.id ? 'btn-gold' : ''}`} onClick={() => setTab(t.id)} aria-pressed={tab === t.id}>{t.label}</button>)}</div>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">{items.map((it) => { const have = owned.has(it.id); return (
          <li key={it.id}><button className={`pick flex-col !items-start ${cur?.id === it.id ? 'pick-on' : ''}`} onClick={() => setSel(it)} style={{ borderColor: cur?.id === it.id ? undefined : `${RAR[it.rarity]}88` }}>
            <span className="flex w-full items-center justify-between"><b className="truncate text-sm">{it.name}</b>{isEq(it) && <Check size={14} />}</span>
            <span className="text-[10px] font-extrabold uppercase" style={{ color: RAR[it.rarity] }}>{it.rarity === 'common' ? 'Común' : it.rarity === 'rare' ? 'Raro' : it.rarity === 'epic' ? 'Épico' : 'Legendario'}</span>
            <span className="text-xs font-bold">{have ? 'En tu colección' : <><Coins size={11} className="inline" /> {it.price}</>}</span></button></li>); })}</ul>
        {cur && <div className="panel space-y-3 self-start p-3 lg:sticky lg:top-4">
          <Preview it={cur} />
          <div><div className="display text-lg">{cur.name}</div><div className="muted text-xs">Arrastra la vista previa para rotarla (fichas y dados).</div></div>
          {owned.has(cur.id) ? <button className="btn btn-brand w-full" disabled={busy || isEq(cur)} onClick={() => act('equip', cur)}>{isEq(cur) ? 'Equipado' : 'Equipar'}</button>
            : <button className="btn btn-gold w-full" disabled={busy || (me?.profile.coins ?? 0) < cur.price} onClick={() => act('buy', cur)}>{(me?.profile.coins ?? 0) < cur.price ? <><Lock size={14} />Te faltan {cur.price - (me?.profile.coins ?? 0)}</> : <>Comprar · {cur.price}</>}</button>}
        </div>}
      </div>
    </Page>
  );
}
