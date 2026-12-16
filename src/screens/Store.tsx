import { useEffect, useMemo, useRef, useState } from 'react';
import { Coins, Check, Lock } from 'lucide-react';
import { SHOP, DIAMOND_CONFIG, PREMIUM_PIECES, currencyOf, packById, pieceToken, shopItem, songById, trailById, winFxById, type ItemType, type PremiumPieceId, type ShopItem } from '@engine/index.ts';
import { useApp } from '../lib/ctx';
import { api } from '../lib/api';
import { sfx } from '../lib/sfx';
import { Page, TokenIcon } from '../components/ui';
import { Avatar } from '../components/Rank';
import { Preview3D } from '../components/Preview3D';
import { PiecePreview, SongPreview, TrailPreview } from '../components/ShopPreview';
import { WinFxCanvas } from '../components/WinFxCanvas';
import { EmoteArt } from '../components/EmoteArt';
import { parseHue, type HueMode, type TrailShape } from '../utils/fx3d';

/** Pestañas: primero lo nuevo (se compra con 💎), después lo de siempre (se compra con monedas). */
const TABS: { id: ItemType; label: string }[] = [
  { id: 'piece', label: '💎 Fichas RGB' }, { id: 'trail', label: '💎 Estelas' }, { id: 'winFx', label: 'Victoria' }, { id: 'rollSound', label: '💎 Canciones' }, { id: 'emotePack', label: '💎 Emoticones' },
  { id: 'tokenColor', label: 'Color de ficha' }, { id: 'avatar', label: 'Avatares' }, { id: 'frame', label: 'Marcos' }, { id: 'title', label: 'Títulos' }, { id: 'emote', label: 'Emotes sueltos' },
];
const RAR = { common: '#9ca3af', rare: '#3b82f6', epic: '#a855f7', legendary: '#f59e0b' };
const RAR_NAME = { common: 'Común', rare: 'Raro', epic: 'Épico', legendary: 'Legendario' };
const GENRE: Record<string, string> = { Rap: '🎤', Phonk: '🏎️', Corrido: '🤠', Urbano: '🔊', Tropical: '💃', 'Electrónica': '🎛️', Chill: '☕' };
const TRAIL_ICON: Record<string, string> = { smoke: '💨', sparks: '✨', neon: '🟣', stars: '⭐', rainbow: '🌈', fire: '🔥', coins: '🪙', diamonds: '💎', none: '🚫' };
const FX_ICON: Record<string, string> = { confetti: '🎉', fireworks: '🎆', goldrain: '🪙', balloons: '🎈', neon: '🌀', sakura: '🌸', flames: '🔥', money: '💵', diamonds: '💎', lightning: '⚡', meteors: '☄️', aurora: '🌌', rgb: '🌈' };
const REASON: Record<string, string> = { partida: 'Partida', mision: 'Misión', logro: 'Logro', temporada: 'Premio de temporada', compra: 'Compra', staff: 'Regalo del equipo' };
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Error');
const isDia = (it: ShopItem) => currencyOf(it) === 'diamonds';

/** Precio con el símbolo de su moneda. */
const Price = ({ it }: { it: ShopItem }) => (isDia(it) ? <span className="whitespace-nowrap">💎 {it.price}</span> : <span className="whitespace-nowrap"><Coins size={11} className="inline" /> {it.price}</span>);

/** Descripción corta del objeto, tomada del catálogo (la misma que valida el servidor). */
function descOf(it: ShopItem): string {
  if (it.type === 'piece') return PREMIUM_PIECES.find((p) => p.id === it.value)?.desc ?? '';
  if (it.type === 'trail') return trailById(it.id)?.desc ?? 'Tu ficha no deja ningún rastro.';
  if (it.type === 'winFx') return winFxById(it.id).desc;
  if (it.type === 'rollSound') return songById(it.id)?.desc ?? 'Al tirar los dados no suena ninguna canción.';
  if (it.type === 'emotePack') return packById(it.id)?.desc ?? '';
  return '';
}

/** Icono pequeño de cada objeto en la lista. */
function Thumb({ it }: { it: ShopItem }) {
  if (it.type === 'piece') return <TokenIcon token={pieceToken(it.value!)} color="#64748b" size={44} />;
  if (it.type === 'emotePack') { const pk = packById(it.id); return <span className="flex gap-0.5">{pk?.emotes.slice(0, 3).map(([id, n]) => <EmoteArt key={id} id={id} size={24} title={n} />)}</span>; }
  const e = it.type === 'trail' ? TRAIL_ICON[it.value ?? 'none'] : it.type === 'winFx' ? FX_ICON[winFxById(it.id).kind] : it.type === 'rollSound' ? (it.id === 'rs_none' ? '🔇' : GENRE[it.value ?? ''] ?? '🎵') : null;
  return e ? <span className="text-3xl leading-none" aria-hidden>{e}</span> : null;
}

/** Vista previa según el tipo de objeto. */
function Preview({ it, hue, animate, effectsOn, sound }: { it: ShopItem; hue: HueMode; animate: boolean; effectsOn: boolean; sound: boolean }) {
  const v = it.value ?? '';
  const [forceFx, setForceFx] = useState(false); useEffect(() => setForceFx(false), [it.id]);
  if (it.type === 'piece') return <PiecePreview piece={v as PremiumPieceId} hue={hue} animate={animate} />;
  if (it.type === 'trail') return v === 'none' ? <div className="flex h-48 items-center justify-center rounded-xl text-sm muted" style={{ background: 'linear-gradient(180deg, #1c2733, #243b32)' }}>Tu ficha no deja estela</div> : <TrailPreview kind={v as TrailShape} animate={animate} />;
  if (it.type === 'winFx') {
    const show = effectsOn || forceFx;
    return (
      <div className="relative h-48 overflow-hidden rounded-xl" style={{ background: 'linear-gradient(180deg, #0b1020, #131a33)' }}>
        {show ? <WinFxCanvas kind={winFxById(it.id).kind} loop className="absolute inset-0" /> : <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center text-sm text-white"><span>Tienes los efectos o las animaciones reducidas en Ajustes.</span><button className="btn !py-1 text-sm" onClick={() => setForceFx(true)}>Ver la vista previa de todos modos</button></div>}
        <b className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-sm text-white" style={{ textShadow: '0 1px 4px #000' }}>{it.name}</b>
      </div>
    );
  }
  if (it.type === 'rollSound') return it.id === 'rs_none' ? <div className="flex h-24 items-center justify-center rounded-xl text-sm muted" style={{ background: 'color-mix(in srgb, var(--brand) 8%, transparent)' }}>🔇 Sin canción al tirar</div> : <SongPreview id={it.id} sound={sound} label={it.name} />;
  if (it.type === 'emotePack') return <div className="grid grid-cols-4 gap-1.5">{(packById(it.id)?.emotes ?? []).map(([id, name]) => <div key={id} className="flex flex-col items-center gap-1 rounded-lg p-1.5" style={{ background: 'color-mix(in srgb, var(--brand) 8%, transparent)' }}><EmoteArt id={id} size={44} title={name} /><span className="max-w-full truncate text-[10px]">{name}</span></div>)}</div>;
  if (it.type === 'tokenColor') return <Preview3D kind="pawn" color={v} />;
  if (it.type === 'avatar') return <div className="flex h-40 items-center justify-center"><Avatar avatar={it.id} size={110} /></div>;
  if (it.type === 'frame') return <div className="flex h-40 items-center justify-center"><Avatar avatar="av_hat" frame={it.id} size={110} /></div>;
  if (it.type === 'emote') return <div className="flex h-40 items-center justify-center text-7xl">{v.length <= 3 && /\p{Emoji}/u.test(v) ? v : <b className="display text-5xl">{v}</b>}</div>;
  if (it.type === 'title') return <div className="flex h-40 items-center justify-center"><span className="display gold-text text-3xl">{v}</span></div>;
  return <div className="flex h-40 items-center justify-center rounded-xl text-sm font-bold" style={{ background: 'linear-gradient(135deg, var(--gold), var(--brand))', color: '#fff' }}>{it.name}</div>;
}

/** Selector del color de las fichas RGB: arcoíris (cambia sola) o un matiz fijo. Se ve al instante en la vista previa. */
function HuePicker({ hue, setHue, saved, onSave, busy }: { hue: HueMode; setHue: (h: HueMode) => void; saved: boolean; onSave: () => void; busy: boolean }) {
  const stops = Array.from({ length: 13 }, (_, i) => `hsl(${i * 30} 100% 50%)`).join(',');
  return (
    <div className="space-y-1.5 rounded-xl p-2.5" style={{ background: 'color-mix(in srgb, var(--brand) 8%, transparent)' }}>
      <div className="text-xs font-bold">Color de tus fichas RGB <span className="muted font-normal">(se aplica a todas)</span></div>
      <div className="flex items-center gap-2">
        <button className={`btn !py-1 text-sm ${hue === 'cycle' ? 'btn-gold' : ''}`} aria-pressed={hue === 'cycle'} onClick={() => setHue('cycle')}>🌈 Arcoíris</button>
        <input type="range" min={0} max={359} step={1} value={hue === 'cycle' ? 0 : hue} aria-label="Color fijo" className="hue-range min-w-0 flex-1" style={{ background: `linear-gradient(90deg, ${stops})`, opacity: hue === 'cycle' ? 0.55 : 1 }} onChange={(e) => setHue(Number(e.target.value))} />
      </div>
      <button className="btn w-full !py-1.5 text-sm" disabled={saved || busy} onClick={onSave}>{saved ? 'Color guardado' : 'Guardar mi color'}</button>
    </div>
  );
}

interface LedgerRow { delta: number; reason: string; ref: string; balance_after: number | null; created_at: string }
/** Historial de diamantes y cómo se ganan (con los números reales del juego). */
function DiamondPanel() {
  const [rows, setRows] = useState<LedgerRow[] | null>(null); const [err, setErr] = useState('');
  useEffect(() => { api<{ rows: LedgerRow[] }>({ op: 'diamondHistory' }).then((r) => setRows(r.rows)).catch((e) => setErr(msg(e))); }, []);
  const C = DIAMOND_CONFIG;
  const what = (r: LedgerRow) => (r.reason === 'compra' ? `Compra: ${shopItem(r.ref)?.name ?? r.ref}` : REASON[r.reason] ?? r.reason);
  return (
    <div className="panel mb-3 space-y-2 p-3 text-sm">
      <p className="muted text-xs">Cómo se ganan los 💎: {C.game} por partida válida, +{C.win} si ganas, +{C.firstWinOfDay} por la primera victoria del día, {C.daily} por misión diaria, {C.weekly} por misión semanal, {C.achievement} por logro y un premio al cerrar cada temporada. Si abandonas o pasas el tope casual no se suman.</p>
      {err && <p className="text-xs" style={{ color: 'var(--bad, #e11d48)' }}>{err}</p>}
      {!rows && !err && <p className="muted text-xs">Cargando…</p>}
      {rows?.length === 0 && <p className="muted text-xs">Todavía no tienes movimientos. Juega una partida para ganar tus primeros 💎.</p>}
      {!!rows?.length && <ul className="max-h-52 divide-y overflow-y-auto" style={{ borderColor: 'var(--line)' }}>{rows.map((r, i) => (
        <li key={i} className="flex items-center gap-2 py-1.5"><span className="min-w-0 flex-1"><span className="block truncate">{what(r)}</span><span className="muted block text-[11px]">{new Date(r.created_at).toLocaleString()}</span></span><b className="tabular-nums" style={{ color: r.delta >= 0 ? 'var(--good, #16a34a)' : 'var(--bad, #e11d48)' }}>{r.delta >= 0 ? '+' : ''}{r.delta} 💎</b>{r.balance_after !== null && <span className="muted w-14 text-right text-[11px] tabular-nums">{r.balance_after}</span>}</li>))}</ul>}
    </div>
  );
}

/** Tienda y colección: solo cosméticos, con monedas y diamantes virtuales del juego (no hay dinero real ni ventajas). */
export function Shop() {
  const { me, refreshMe, toast, sound, anim, particles } = useApp();
  const [tab, setTab] = useState<ItemType>('piece'); const [sel, setSel] = useState<ShopItem | null>(null); const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null); const [hist, setHist] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const owned = useMemo(() => new Set(me?.inventory ?? []), [me]);
  const eq = me?.profile.equipped ?? {};
  const isEq = (it: ShopItem) => (it.type === 'avatar' ? me?.profile.avatar === it.id : it.type === 'frame' ? me?.profile.frame === it.id : it.type === 'title' ? me?.profile.title === it.id : it.type === 'piece' ? eq.piece === it.value : eq[it.type] === it.id);
  const coins = me?.profile.coins ?? 0, dia = me?.profile.diamonds ?? 0; const bal = (it: ShopItem) => (isDia(it) ? dia : coins);
  const items = SHOP.filter((i) => i.type === tab); const cur = sel && sel.type === tab ? sel : items[0];
  const savedHue = eq.pieceHue; const [hue, setHue] = useState<HueMode>(() => parseHue(savedHue)); useEffect(() => setHue(parseHue(savedHue)), [savedHue]);
  const hueSaved = (hue === 'cycle' ? 'cycle' : String(hue)) === (savedHue ?? 'cycle');
  useEffect(() => { if (!confirm) return; const t = setTimeout(() => setConfirm(null), 5000); return () => clearTimeout(t); }, [confirm]);
  const pick = (it: ShopItem) => { setSel(it); setConfirm(null); if (!window.matchMedia('(min-width: 1024px)').matches) panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const act = async (op: 'buy' | 'equip', it: ShopItem) => {
    setBusy(true);
    try { await api({ op, item: it.id }); await refreshMe(); sfx(op === 'buy' ? 'buy' : 'click', sound); toast(op === 'buy' ? `¡Es tuyo! ${it.name}` : it.type === 'piece' ? `${it.name} será tu ficha al entrar a una sala` : 'Equipado', 'ok'); setConfirm(null); }
    catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); }
  };
  const saveHue = async () => { setBusy(true); try { await api({ op: 'setLook', hue }); await refreshMe(); sfx('click', sound); toast('Color guardado', 'ok'); } catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); } };
  const need = cur ? cur.price - bal(cur) : 0;
  return (
    <Page title="Tienda y colección" wide>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="money-pill" title="Monedas"><Coins size={14} />{coins}</span>
        <span className="money-pill" title="Diamantes">💎 {dia}</span>
        <button className="btn !py-1 text-xs" aria-expanded={hist} onClick={() => setHist((h) => !h)}>{hist ? 'Ocultar' : 'Ver'} historial de 💎</button>
        <span className="muted text-xs">Solo cosméticos: no dan ventajas. Las monedas y los 💎 se ganan jugando.</span>
      </div>
      {hist && <DiamondPanel />}
      <div className="mb-3 flex gap-1 overflow-x-auto pb-1" role="tablist">{TABS.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={`btn shrink-0 !py-1 text-sm ${tab === t.id ? 'btn-gold' : ''}`} onClick={() => { setTab(t.id); setConfirm(null); }}>{t.label}</button>)}</div>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <ul className="order-2 grid grid-cols-2 content-start gap-2 sm:grid-cols-3 lg:order-1">{items.map((it) => { const have = owned.has(it.id); return (
          <li key={it.id}><button className={`pick flex-col !items-start ${cur?.id === it.id ? 'pick-on' : ''}`} onClick={() => pick(it)} style={{ borderColor: cur?.id === it.id ? undefined : `${RAR[it.rarity]}88` }}>
            <span className="flex w-full items-center justify-between gap-1"><b className="truncate text-sm">{it.name}</b>{isEq(it) && <Check size={14} aria-label="Equipado" />}</span>
            <span className="flex h-11 items-center"><Thumb it={it} /></span>
            <span className="text-[10px] font-extrabold uppercase" style={{ color: RAR[it.rarity] }}>{RAR_NAME[it.rarity]}</span>
            <span className="text-xs font-bold">{have ? 'En tu colección' : <Price it={it} />}</span></button></li>); })}</ul>
        {cur && <div ref={panel} className="panel order-1 scroll-mt-3 space-y-3 self-start p-3 lg:sticky lg:top-4 lg:order-2">
          <Preview it={cur} hue={hue} animate={anim !== 0} effectsOn={particles && anim !== 0} sound={sound} />
          {cur.type === 'piece' && <HuePicker hue={hue} setHue={setHue} saved={hueSaved} onSave={saveHue} busy={busy} />}
          <div>
            <div className="flex items-center justify-between gap-2"><div className="display text-lg">{cur.name}</div><span className="text-[10px] font-extrabold uppercase" style={{ color: RAR[cur.rarity] }}>{RAR_NAME[cur.rarity]}</span></div>
            {descOf(cur) && <p className="muted text-sm">{descOf(cur)}</p>}
            {cur.type === 'rollSound' && songById(cur.id) && <p className="muted text-xs">{songById(cur.id)!.genre} · {songById(cur.id)!.bpm} BPM · canción original creada con sintetizadores (sin música con derechos de autor).</p>}
            {cur.type === 'piece' && <p className="muted text-xs">Arrastra la ficha para girarla. Si la equipas, se te asigna sola al entrar a una sala.</p>}
            {cur.type === 'emotePack' && <p className="muted text-xs">Los 8 emotes se usan desde el chat de la partida.</p>}
            {cur.type === 'tokenColor' && <p className="muted text-xs">Arrastra la vista previa para rotarla.</p>}
          </div>
          {owned.has(cur.id)
            ? cur.type === 'emotePack' ? <div className="btn w-full cursor-default" aria-live="polite"><Check size={14} />En tu colección</div>
              : <button className="btn btn-brand w-full" disabled={busy || isEq(cur)} onClick={() => act('equip', cur)}>{isEq(cur) ? 'Equipado' : cur.type === 'piece' ? 'Usar como mi ficha' : 'Equipar'}</button>
            : need > 0 ? <button className="btn btn-gold w-full" disabled><Lock size={14} />Te faltan {need} {isDia(cur) ? '💎' : 'monedas'}</button>
              : confirm === cur.id ? <button className="btn btn-gold w-full" disabled={busy} onClick={() => act('buy', cur)}>Confirmar compra · <Price it={cur} /></button>
                : <button className="btn btn-gold w-full" disabled={busy || !me} onClick={() => setConfirm(cur.id)}>Comprar · <Price it={cur} /></button>}
        </div>}
      </div>
    </Page>
  );
}
