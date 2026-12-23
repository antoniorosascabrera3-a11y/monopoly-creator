// Piezas comunes de la tienda: colores de rareza, iconos, miniaturas y vistas previas según el tipo de objeto.
import { useEffect, useState } from 'react';
import { PREMIUM_PIECES, packById, pieceToken, songById, trailById, winFxById, type PremiumPieceId, type ShopItem } from '@engine/index.ts';
import { Avatar } from '../../components/Rank';
import { Preview3D } from '../../components/Preview3D';
import { PiecePreview, SongPreview, TrailPreview } from '../../components/ShopPreview';
import { WinFxCanvas } from '../../components/WinFxCanvas';
import { EmoteArt } from '../../components/EmoteArt';
import { TokenIcon } from '../../components/ui';
import { t } from '../../lib/i18n';
import { iconOf } from './icons';
import type { HueMode, TrailShape } from '../../utils/fx3d';

export const RAR = { common: '#9ca3af', rare: '#3b82f6', epic: '#a855f7', legendary: '#f59e0b' } as const;
export const RAR_ORDER = { common: 0, rare: 1, epic: 2, legendary: 3 } as const;
export const rarName = (r: ShopItem['rarity']) => ({ common: t('Común'), rare: t('Raro'), epic: t('Épico'), legendary: t('Legendario') })[r];

export { GENRE, TRAIL_ICON, FX_ICON, iconOf } from './icons';

/** Descripción corta del objeto, tomada del catálogo (la misma que valida el servidor). */
export function descOf(it: ShopItem): string {
  if (it.type === 'piece') return t(PREMIUM_PIECES.find((p) => p.id === it.value)?.desc ?? '');
  if (it.type === 'trail') return t(trailById(it.id)?.desc ?? 'Tu ficha no deja ningún rastro.');
  if (it.type === 'winFx') return t(winFxById(it.id).desc);
  if (it.type === 'rollSound') return t(songById(it.id)?.desc ?? 'Al tirar los dados no suena ninguna canción.');
  if (it.type === 'emotePack') return t(packById(it.id)?.desc ?? '');
  if (it.type === 'avatar') return t('Aparece en tu perfil, el ranking y las salas.');
  if (it.type === 'frame') return t('Rodea tu avatar en el perfil y en el ranking.');
  if (it.type === 'title') return t('Se muestra debajo de tu nombre en el perfil.');
  return '';
}

/** Miniatura de cada objeto en la lista (todos los tipos tienen una: nada queda en blanco). */
export function Thumb({ it }: { it: ShopItem }) {
  if (it.type === 'piece') return <TokenIcon token={pieceToken(it.value!)} color="#64748b" size={44} />;
  if (it.type === 'emotePack') { const pk = packById(it.id); return <span className="flex gap-0.5">{pk?.emotes.slice(0, 3).map(([id, n]) => <EmoteArt key={id} id={id} size={24} title={n} />)}</span>; }
  if (it.type === 'avatar') return <Avatar avatar={it.id} size={42} />;
  if (it.type === 'frame') return <Avatar avatar="av_hat" frame={it.id} size={42} />;
  if (it.type === 'title') return <span className="display gold-text text-sm leading-tight">{t(it.value ?? '')}</span>;
  return <span className="text-3xl leading-none" aria-hidden>{iconOf(it)}</span>;
}

/** Vista previa según el tipo. Para una estela, la ficha que la recorre es la que tienes equipada (o la ficha RGB de muestra). */
export function Preview({ it, hue, animate, effectsOn, sound, piece }: { it: ShopItem; hue: HueMode; animate: boolean; effectsOn: boolean; sound: boolean; piece?: PremiumPieceId }) {
  const v = it.value ?? '';
  const [forceFx, setForceFx] = useState(false); useEffect(() => setForceFx(false), [it.id]);
  if (it.type === 'piece') return <PiecePreview piece={v as PremiumPieceId} hue={hue} animate={animate} />;
  if (it.type === 'trail') return v === 'none' ? <div className="flex h-48 items-center justify-center rounded-xl text-sm muted" style={{ background: 'linear-gradient(180deg, #1c2733, #243b32)' }}>{t('Tu ficha no deja estela')}</div> : <TrailPreview kind={v as TrailShape} animate={animate} piece={piece} hue={hue} />;
  if (it.type === 'winFx') {
    const show = effectsOn || forceFx;
    return (
      <div className="relative h-48 overflow-hidden rounded-xl" style={{ background: 'linear-gradient(180deg, #0b1020, #131a33)' }}>
        {show ? <WinFxCanvas kind={winFxById(it.id).kind} loop className="absolute inset-0" /> : <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center text-sm text-white"><span>{t('Tienes los efectos o las animaciones reducidas en Ajustes.')}</span><button className="btn !py-1 text-sm" onClick={() => setForceFx(true)}>{t('Ver la vista previa de todos modos')}</button></div>}
        <b className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-sm text-white" style={{ textShadow: '0 1px 4px #000' }}>{t(it.name)}</b>
      </div>
    );
  }
  if (it.type === 'rollSound') return it.id === 'rs_none' ? <div className="flex h-24 items-center justify-center rounded-xl text-sm muted" style={{ background: 'color-mix(in srgb, var(--brand) 8%, transparent)' }}>🔇 {t('Sin canción al tirar')}</div> : <SongPreview id={it.id} sound={sound} label={t(it.name)} />;
  if (it.type === 'emotePack') return <div className="grid grid-cols-4 gap-1.5">{(packById(it.id)?.emotes ?? []).map(([id, name]) => <div key={id} className="flex flex-col items-center gap-1 rounded-lg p-1.5" style={{ background: 'color-mix(in srgb, var(--brand) 8%, transparent)' }}><EmoteArt id={id} size={44} title={name} /><span className="max-w-full truncate text-[10px]">{name}</span></div>)}</div>;
  if (it.type === 'avatar') return <div className="flex h-40 items-center justify-center"><Avatar avatar={it.id} size={110} /></div>;
  if (it.type === 'frame') return <div className="flex h-40 items-center justify-center"><Avatar avatar="av_hat" frame={it.id} size={110} /></div>;
  if (it.type === 'title') return <div className="flex h-40 items-center justify-center"><span className="display gold-text text-3xl">{v}</span></div>;
  return <div className="flex h-40 items-center justify-center rounded-xl text-sm font-bold" style={{ background: 'linear-gradient(135deg, var(--gold), var(--brand))', color: '#fff' }}>{t(it.name)}</div>;
}

/** Selector del color de las fichas RGB: arcoíris (cambia sola) o un matiz fijo. Se ve al instante en la vista previa. */
export function HuePicker({ hue, setHue, saved, onSave, busy }: { hue: HueMode; setHue: (h: HueMode) => void; saved: boolean; onSave: () => void; busy: boolean }) {
  const stops = Array.from({ length: 13 }, (_, i) => `hsl(${i * 30} 100% 50%)`).join(',');
  return (
    <div className="space-y-1.5 rounded-xl p-2.5" style={{ background: 'color-mix(in srgb, var(--brand) 8%, transparent)' }}>
      <div className="text-xs font-bold">{t('Color de tus fichas RGB')} <span className="muted font-normal">({t('se aplica a todas')})</span></div>
      <div className="flex items-center gap-2">
        <button className={`btn !py-1 text-sm ${hue === 'cycle' ? 'btn-gold' : ''}`} aria-pressed={hue === 'cycle'} onClick={() => setHue('cycle')}>🌈 {t('Arcoíris')}</button>
        <input type="range" min={0} max={359} step={1} value={hue === 'cycle' ? 0 : hue} aria-label={t('Color fijo')} className="hue-range min-w-0 flex-1" style={{ background: `linear-gradient(90deg, ${stops})`, opacity: hue === 'cycle' ? 0.55 : 1 }} onChange={(e) => setHue(Number(e.target.value))} />
      </div>
      <button className="btn w-full !py-1.5 text-sm" disabled={saved || busy} onClick={onSave}>{saved ? t('Color guardado') : t('Guardar mi color')}</button>
    </div>
  );
}
