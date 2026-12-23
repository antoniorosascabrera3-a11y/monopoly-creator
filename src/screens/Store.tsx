// Tienda y colección en UN solo menú: piezas, estelas, sonidos, efectos de victoria, objetos de perfil, emoticones y compra de diamantes.
// Todo es cosmético (no da ventajas). Se paga con monedas 🪙 o diamantes 💎; los diamantes se ganan jugando o se compran con dinero (DiamondShop).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Coins, Check, Lock, Search } from 'lucide-react';
import { SHOP, PREMIUM_PIECES, currencyOf, pieceStyle, shopItem, songById, type ItemType, type PremiumPieceId, type ShopItem } from '@engine/index.ts';
import { useApp } from '../lib/ctx';
import { api } from '../lib/api';
import { sfx } from '../lib/sfx';
import { T, t, errText, langInfo } from '../lib/i18n';
import { Page } from '../components/ui';
import { parseHue, type HueMode } from '../utils/fx3d';
import { DiamondShop, PaymentReturn } from './store/DiamondShop';
import { GENRE, HuePicker, Preview, RAR, RAR_ORDER, Thumb, descOf, iconOf, rarName } from './store/meta';

export type ShopCat = 'piece' | 'trail' | 'sound' | 'win' | 'profile' | 'emotes' | 'gems';
const CATS: { id: ShopCat; icon: string; label: string; types: ItemType[] }[] = [
  { id: 'piece', icon: '♟️', label: T('Piezas'), types: ['piece'] },
  { id: 'trail', icon: '✨', label: T('Estelas'), types: ['trail'] },
  { id: 'sound', icon: '🎵', label: T('Sonidos'), types: ['rollSound'] },
  { id: 'win', icon: '🏆', label: T('Victorias'), types: ['winFx'] },
  { id: 'profile', icon: '🪪', label: T('Perfil'), types: ['avatar', 'frame', 'title'] },
  { id: 'emotes', icon: '😀', label: T('Emoticones'), types: ['emotePack'] },
  { id: 'gems', icon: '💎', label: T('Diamantes'), types: [] },
];
const PTYPES: { id: ItemType; label: string }[] = [{ id: 'avatar', label: T('Avatares') }, { id: 'frame', label: T('Marcos') }, { id: 'title', label: T('Títulos') }];
type Own = 'all' | 'have' | 'buy'; type Sort = 'catalog' | 'priceUp' | 'priceDown' | 'rarity' | 'name';
const msg = errText;
const isDia = (it: ShopItem) => currencyOf(it) === 'diamonds';

/** Precio con el símbolo de su moneda. */
const Price = ({ it }: { it: ShopItem }) => (isDia(it) ? <span className="whitespace-nowrap">💎 {it.price}</span> : <span className="whitespace-nowrap"><Coins size={11} className="inline" /> {it.price}</span>);

export function Shop({ tab, payment }: { tab?: ShopCat; payment?: { result: 'ok' | 'cancelado'; sessionId?: string } }) {
  const { me, refreshMe, toast, sound, anim, particles } = useApp();
  const [cat, setCat] = useState<ShopCat>(tab ?? (payment ? 'gems' : 'piece')); const [ptype, setPtype] = useState<ItemType>('avatar');
  const [sel, setSel] = useState<ShopItem | null>(null); const [busy, setBusy] = useState(false); const [confirm, setConfirm] = useState<string | null>(null);
  const [q, setQ] = useState(''); const [own, setOwn] = useState<Own>('all'); const [rar, setRar] = useState<ShopItem['rarity'] | 'all'>('all'); const [sort, setSort] = useState<Sort>('catalog');
  const [ret, setRet] = useState(!!payment); const [genre, setGenre] = useState('all'); const [pstyle, setPstyle] = useState<'all' | 'rgb' | 'normal'>('all');
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (payment && location.search) history.replaceState(null, '', location.pathname); }, [payment]);

  const owned = useMemo(() => new Set(me?.inventory ?? []), [me]);
  const eq = me?.profile.equipped ?? {};
  const isEq = (it: ShopItem) => (it.type === 'avatar' ? me?.profile.avatar === it.id : it.type === 'frame' ? me?.profile.frame === it.id : it.type === 'title' ? me?.profile.title === it.id : it.type === 'piece' ? eq.piece === it.value : (eq[it.type] ?? '') === it.id);
  const coins = me?.profile.coins ?? 0, dia = me?.profile.diamonds ?? 0; const bal = (it: ShopItem) => (isDia(it) ? dia : coins);

  const C = CATS.find((c) => c.id === cat)!;
  const all = useMemo(() => SHOP.filter((i) => C.types.includes(i.type) && (cat !== 'profile' || i.type === ptype)), [C, cat, ptype]);
  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = all.filter((i) => (!needle || t(i.name).toLowerCase().includes(needle)) && (rar === 'all' || i.rarity === rar) && (own === 'all' || (own === 'have') === owned.has(i.id)) && (cat !== 'sound' || genre === 'all' || i.value === genre) && (cat !== 'piece' || pstyle === 'all' || pieceStyle(i.value ?? '') === pstyle));
    const by: Record<Sort, ((a: ShopItem, b: ShopItem) => number) | null> = { catalog: null, priceUp: (a, b) => a.price - b.price, priceDown: (a, b) => b.price - a.price, rarity: (a, b) => RAR_ORDER[b.rarity] - RAR_ORDER[a.rarity], name: (a, b) => t(a.name).localeCompare(t(b.name), langInfo().locale) };
    const f = by[sort]; return f ? [...list].sort(f) : list;
  }, [all, q, rar, own, sort, owned, cat, genre, pstyle]);
  const genres = useMemo(() => [...new Set(all.filter((i) => i.type === 'rollSound' && i.value && i.value !== 'none').map((i) => i.value as string))], [all]);
  const cur = sel && items.some((i) => i.id === sel.id) ? sel : items[0];

  const savedHue = eq.pieceHue; const [hue, setHue] = useState<HueMode>(() => parseHue(savedHue)); useEffect(() => setHue(parseHue(savedHue)), [savedHue]);
  const hueSaved = (hue === 'cycle' ? 'cycle' : String(hue)) === (savedHue ?? 'cycle');
  useEffect(() => { if (!confirm) return; const x = setTimeout(() => setConfirm(null), 5000); return () => clearTimeout(x); }, [confirm]);
  const pick = (it: ShopItem) => { setSel(it); setConfirm(null); if (!window.matchMedia('(min-width: 1024px)').matches) panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const act = async (op: 'buy' | 'equip', it: ShopItem) => {
    setBusy(true);
    try { await api({ op, item: it.id }); await refreshMe(); sfx(op === 'buy' ? 'buy' : 'click', sound); toast(op === 'buy' ? t('¡Es tuyo! {name}', { name: it.name }) : it.type === 'piece' ? t('{name} será tu ficha al entrar a una sala', { name: it.name }) : t('Equipado'), 'ok'); setConfirm(null); }
    catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); }
  };
  const saveHue = async () => { setBusy(true); try { await api({ op: 'setLook', hue }); await refreshMe(); sfx('click', sound); toast(t('Color guardado'), 'ok'); } catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); } };
  const need = cur ? cur.price - bal(cur) : 0;

  // "Tu equipo": lo que llevas puesto en cada ranura; al tocarlo te lleva a esa categoría con el objeto seleccionado
  const eqPiece = PREMIUM_PIECES.find((p) => p.id === eq.piece);
  const slots: { cat: ShopCat; label: string; icon: string; name: string; item?: ShopItem }[] = [
    { cat: 'piece', label: T('Pieza'), icon: '♟️', name: eqPiece ? t(eqPiece.name) : t('Ficha libre'), item: shopItem(eqPiece ? `pc_${eqPiece.id}` : '') },
    { cat: 'trail', label: T('Estela'), icon: '✨', name: t(shopItem(eq.trail ?? 'tr_none')?.name ?? 'Sin estela'), item: shopItem(eq.trail ?? 'tr_none') },
    { cat: 'sound', label: T('Sonido'), icon: '🎵', name: t(shopItem(eq.rollSound ?? 'rs_none')?.name ?? 'Sin canción'), item: shopItem(eq.rollSound ?? 'rs_none') },
    { cat: 'win', label: T('Victoria'), icon: '🏆', name: t(shopItem(eq.winFx ?? 'wf_conf')?.name ?? 'Confeti'), item: shopItem(eq.winFx ?? 'wf_conf') },
  ];
  const goSlot = (s: (typeof slots)[number]) => { setCat(s.cat); setQ(''); setOwn('all'); setRar('all'); if (s.item) setSel(s.item); setConfirm(null); };
  const trailPiece: PremiumPieceId | undefined = eqPiece?.id;

  return (
    <Page title={t('Tienda y colección')} wide>
      {ret && payment && <PaymentReturn result={payment.result} sessionId={payment.sessionId} onDone={() => setRet(false)} />}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="money-pill" title={t('Monedas')}><Coins size={14} />{coins}</span>
        <span className="money-pill" title={t('Diamantes')}>💎 {dia}</span>
        <button className={`btn !py-1 text-xs ${cat === 'gems' ? 'btn-gold' : ''}`} onClick={() => setCat('gems')}>💎 {t('Comprar diamantes')}</button>
        <span className="muted text-xs">{t('Todo es cosmético: no da ventajas en la partida.')}</span>
      </div>

      <div className="mb-3 flex gap-1 overflow-x-auto pb-1" role="tablist" aria-label={t('Categorías')}>
        {CATS.map((c) => <button key={c.id} role="tab" aria-selected={cat === c.id} className={`btn shrink-0 !py-1 text-sm ${cat === c.id ? 'btn-gold' : ''}`} onClick={() => { setCat(c.id); setConfirm(null); }}><span aria-hidden>{c.icon}</span> {t(c.label)}</button>)}
      </div>

      {cat === 'gems' ? <div className="mx-auto max-w-2xl"><DiamondShop /></div> : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label className="relative min-w-40 flex-1"><Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 opacity-60" /><input className="field !py-1.5 !pl-8 text-sm" placeholder={t('Buscar por nombre')} aria-label={t('Buscar por nombre')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
            <div className="flex gap-1" role="group" aria-label={t('Mostrar')}>{([['all', T('Todo')], ['have', T('Tengo')], ['buy', T('Por comprar')]] as const).map(([id, l]) => <button key={id} className={`btn !px-2.5 !py-1 text-xs ${own === id ? 'btn-gold' : ''}`} aria-pressed={own === id} onClick={() => setOwn(id)}>{t(l)}</button>)}</div>
            {cat === 'piece' && <select className="field !w-auto !py-1.5 text-sm" value={pstyle} onChange={(e) => setPstyle(e.target.value as typeof pstyle)} aria-label={t('Estilo')}><option value="all">{t('Todo estilo')}</option><option value="rgb">{t('RGB (cambian de color)')}</option><option value="normal">{t('Normales (realistas)')}</option></select>}
            {cat === 'sound' && <select className="field !w-auto !py-1.5 text-sm" value={genre} onChange={(e) => setGenre(e.target.value)} aria-label={t('Género')}><option value="all">{t('Todo género')}</option>{genres.map((g) => <option key={g} value={g}>{`${GENRE[g] ?? '🎵'} ${t(g)}`}</option>)}</select>}
            <select className="field !w-auto !py-1.5 text-sm" value={rar} onChange={(e) => setRar(e.target.value as typeof rar)} aria-label={t('Rareza')}><option value="all">{t('Toda rareza')}</option>{(['common', 'rare', 'epic', 'legendary'] as const).map((r) => <option key={r} value={r}>{rarName(r)}</option>)}</select>
            <select className="field !w-auto !py-1.5 text-sm" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t('Ordenar')}>
              <option value="catalog">{t('Orden del catálogo')}</option><option value="priceUp">{t('Precio: menor a mayor')}</option><option value="priceDown">{t('Precio: mayor a menor')}</option><option value="rarity">{t('Rareza')}</option><option value="name">{t('Nombre')}</option>
            </select>
          </div>
          {cat === 'profile' && <div className="mb-3 flex gap-1" role="group">{PTYPES.map((p) => <button key={p.id} className={`btn !py-1 text-xs ${ptype === p.id ? 'btn-gold' : ''}`} aria-pressed={ptype === p.id} onClick={() => { setPtype(p.id); setConfirm(null); }}>{t(p.label)}</button>)}</div>}

          <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
            <div className="order-2 lg:order-1">
              <p className="muted mb-2 text-xs" aria-live="polite">{items.length === all.length ? t('{n} objetos', { n: all.length }) : t('{n} de {m} objetos', { n: items.length, m: all.length })}</p>
              {items.length === 0 && <div className="panel p-4 text-sm muted">{t('Ningún objeto coincide con tus filtros.')} <button className="btn !py-0.5 text-xs" onClick={() => { setQ(''); setOwn('all'); setRar('all'); }}>{t('Quitar filtros')}</button></div>}
              <ul className="grid grid-cols-2 content-start gap-2 sm:grid-cols-3">{items.map((it) => { const have = owned.has(it.id); return (
                <li key={it.id}><button className={`pick h-full w-full flex-col !items-start ${cur?.id === it.id ? 'pick-on' : ''}`} onClick={() => pick(it)} style={{ borderColor: cur?.id === it.id ? undefined : `${RAR[it.rarity]}88` }}>
                  <span className="flex w-full items-center justify-between gap-1"><b className="truncate text-sm">{t(it.name)}</b>{isEq(it) && <Check size={14} aria-label={t('Equipado')} />}</span>
                  <span className="flex h-11 items-center"><Thumb it={it} /></span>
                  <span className="text-[10px] font-extrabold uppercase" style={{ color: RAR[it.rarity] }}>{rarName(it.rarity)}{it.type === 'piece' && <span className="muted"> · {pieceStyle(it.value ?? '') === 'rgb' ? 'RGB' : t('Normal')}</span>}</span>
                  <span className="text-xs font-bold">{have ? t('En tu colección') : <Price it={it} />}</span></button></li>); })}</ul>
            </div>

            {cur && <div ref={panel} className="order-1 scroll-mt-3 space-y-3 self-start lg:sticky lg:top-4 lg:order-2">
              <div className="panel space-y-3 p-3">
                <Preview it={cur} hue={hue} animate={anim !== 0} effectsOn={particles && anim !== 0} sound={sound} piece={trailPiece} />
                {cur.type === 'piece' && pieceStyle(cur.value ?? '') === 'rgb' && <HuePicker hue={hue} setHue={setHue} saved={hueSaved} onSave={saveHue} busy={busy} />}
                <div>
                  <div className="flex items-center justify-between gap-2"><div className="display text-lg">{t(cur.name)}</div><span className="text-[10px] font-extrabold uppercase" style={{ color: RAR[cur.rarity] }}>{rarName(cur.rarity)}</span></div>
                  {descOf(cur) && <p className="muted text-sm">{t(descOf(cur))}</p>}
                  {cur.type === 'rollSound' && songById(cur.id) && <p className="muted text-xs">{t('{genre} · {bpm} BPM · {note}', { genre: t(songById(cur.id)!.genre), bpm: songById(cur.id)!.bpm, note: t('canción original creada con sintetizadores (sin música con derechos de autor).') })}</p>}
                  {cur.type === 'piece' && <p className="muted text-xs">{t('Arrastra la ficha para girarla. Si la equipas, se te asigna sola al entrar a una sala.')}</p>}
                  {cur.type === 'trail' && <p className="muted text-xs">{trailPiece ? t('La estela se ve con tu ficha equipada.') : t('La estela se ve con una ficha de muestra; equipa una pieza para verla con la tuya.')}</p>}
                  {cur.type === 'emotePack' && <p className="muted text-xs">{t('Los 8 emotes se usan desde el chat de la partida.')}</p>}
                </div>
                {owned.has(cur.id)
                  ? cur.type === 'emotePack' ? <div className="btn w-full cursor-default" aria-live="polite"><Check size={14} />{t('En tu colección')}</div>
                    : <button className="btn btn-brand w-full" disabled={busy || isEq(cur)} onClick={() => act('equip', cur)}>{isEq(cur) ? t('Equipado') : cur.type === 'piece' ? t('Usar como mi ficha') : t('Equipar')}</button>
                  : need > 0 ? <div className="space-y-1.5"><button className="btn btn-gold w-full" disabled><Lock size={14} />{t('Te faltan {n} {what}', { n: need, what: isDia(cur) ? '💎' : t('monedas') })}</button>{isDia(cur) && <button className="btn w-full !py-1 text-xs" onClick={() => setCat('gems')}>💎 {t('Comprar diamantes')}</button>}</div>
                    : confirm === cur.id ? <button className="btn btn-gold w-full" disabled={busy} onClick={() => act('buy', cur)}>{t('Confirmar compra')} · <Price it={cur} /></button>
                      : <button className="btn btn-gold w-full" disabled={busy || !me} onClick={() => setConfirm(cur.id)}>{t('Comprar')} · <Price it={cur} /></button>}
              </div>
              <div className="panel p-3" aria-label={t('Tu equipo')}>
                <div className="mb-1.5 text-xs font-extrabold uppercase tracking-wider">{t('Tu equipo')}</div>
                <ul className="grid grid-cols-2 gap-1.5">{slots.map((s) => (
                  <li key={s.cat}><button className="pick !items-start w-full flex-col !p-2 text-left" onClick={() => goSlot(s)} aria-label={`${t(s.label)}: ${s.name}`}>
                    <span className="muted text-[10px] font-bold uppercase">{s.icon} {t(s.label)}</span><span className="w-full truncate text-sm font-bold">{s.name}</span></button></li>))}</ul>
              </div>
            </div>}
          </div>
        </>
      )}
    </Page>
  );
}
