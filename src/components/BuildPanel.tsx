import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Hammer, Home, X } from 'lucide-react';
import type { Config, GameState } from '@engine/index.ts';
import { t, tServer } from '../lib/i18n';

/** Grupos de color que el jugador tiene completos (y sin hipotecas): solo en esos se puede construir. */
export function buildableGroups(state: GameState, cfg: Config, uid: string): number[][] {
  const by = new Map<string, number[]>();
  cfg.board.forEach((tl, i) => { if (tl.type === 'property' && tl.color) by.set(tl.color, [...(by.get(tl.color) ?? []), i]); });
  return [...by.values()].filter((g) => g.every((i) => state.props[i]?.owner === uid && !state.props[i]?.mortgaged));
}

/** Panel inferior para construir: la cámara 3D se acerca a la propiedad elegida y se ven las casas crecer en el tablero. */
export function BuildPanel({ state, cfg, uid, startTile, canBuild, canSell, onBuild, onSell, onFocus, onClose }: {
  state: GameState; cfg: Config; uid: string; startTile?: number | null;
  canBuild: (i: number) => boolean; canSell: (i: number) => boolean;
  onBuild: (i: number) => void; onSell: (i: number) => void; onFocus: (i: number | null) => void; onClose: () => void;
}) {
  const groups = useMemo(() => buildableGroups(state, cfg, uid), [state, cfg, uid]);
  const [gi, setGi] = useState(() => Math.max(0, groups.findIndex((g) => startTile != null && g.includes(startTile))));
  const g = groups[Math.min(gi, groups.length - 1)] ?? [];
  const [sel, setSel] = useState<number>(() => (startTile != null && g.includes(startTile) ? startTile : g[0]));
  const cur = g.includes(sel) ? sel : g[0];
  useEffect(() => { if (cur !== undefined) onFocus(cur); }, [cur]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onFocus(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!groups.length || cur === undefined) return (
    <div className="hud-bar pointer-events-auto w-full max-w-xl p-3 text-sm" role="dialog" aria-label={t('Construir')}>
      <div className="mb-1 flex items-center"><b className="flex-1">{t('Construir')}</b><button className="hud-btn" onClick={onClose} aria-label={t('Cerrar')}><X size={14} /></button></div>
      <p className="muted">{t('Para construir necesitas todas las propiedades de un mismo color, sin hipotecas.')}</p>
    </div>
  );
  const tl = cfg.board[cur], o = state.props[cur]; const houses = o?.houses ?? 0; const cost = tl.houseCost ?? 0;
  const idx = g.indexOf(cur); const step = (d: number) => setSel(g[(idx + d + g.length) % g.length]);
  const me = state.players.find((p) => p.id === uid);
  return (
    <div className="hud-bar pointer-events-auto w-full max-w-xl space-y-2 p-3" role="dialog" aria-label={t('Construir casas')}>
      <div className="flex items-center gap-2">
        <Hammer size={16} /><b className="flex-1">{t('Construir')}</b>
        <span className="muted text-xs">{t('Tu dinero: ${v}', { v: me?.money ?? 0 })}</span>
        <button className="hud-btn" onClick={onClose} aria-label={t('Cerrar')}><X size={14} /></button>
      </div>
      {groups.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t('Grupos de color')}>
          {groups.map((grp, k) => <button key={k} role="tab" aria-selected={k === gi} className={`h-6 w-9 rounded-md border-2 ${k === gi ? 'ring-2 ring-offset-1' : 'opacity-70'}`} style={{ background: cfg.board[grp[0]].color, borderColor: 'var(--ink)' }} onClick={() => { setGi(k); setSel(grp[0]); }} aria-label={t('Grupo {name}', { name: tServer(cfg.board[grp[0]].name) })} />)}
        </div>
      )}
      <div className="flex items-center gap-2">
        <button className="btn !p-2" onClick={() => step(-1)} aria-label={t('Propiedad anterior')}><ChevronLeft size={18} /></button>
        <div className="min-w-0 flex-1 overflow-hidden rounded-lg border-2 text-center" style={{ borderColor: tl.color }}>
          <div className="h-2" style={{ background: tl.color }} />
          <div className="truncate px-2 pt-1 text-base font-extrabold">{tServer(tl.name)}</div>
          <div className="flex h-9 items-end justify-center gap-1 pb-1" aria-label={houses === 5 ? t('Hotel') : houses === 1 ? t('1 casa') : t('{houses} casas', { houses })}>
            {houses === 5 ? <Home size={30} className="text-red-600" strokeWidth={2.5} />
              : [0, 1, 2, 3].map((k) => <Home key={k} size={22} className={k < houses ? 'text-green-600' : 'opacity-20'} strokeWidth={k < houses ? 2.6 : 1.8} />)}
          </div>
        </div>
        <button className="btn !p-2" onClick={() => step(1)} aria-label={t('Propiedad siguiente')}><ChevronRight size={18} /></button>
      </div>
      <div className="grid grid-cols-6 gap-1 text-center text-[11px]" aria-label={t('Renta según construcciones')}>
        {(tl.rent ?? []).map((r, k) => <div key={k} className="rounded-md px-1 py-0.5" style={{ background: k === houses ? 'var(--gold)' : 'color-mix(in srgb, var(--ink) 7%, transparent)', color: k === houses ? '#2b1d00' : undefined, fontWeight: k === houses ? 800 : 500 }}><div className="opacity-70">{k === 0 ? t('Solo') : k === 5 ? t('Hotel') : `${k} 🏠`}</div>${r}</div>)}
      </div>
      <div className="flex gap-2">
        <button className="btn flex-1" disabled={!canSell(cur)} onClick={() => onSell(cur)}>{t('Vender · +${v}', { v: Math.floor(cost / 2) })}</button>
        <button className="btn btn-gold flex-1" disabled={!canBuild(cur)} onClick={() => onBuild(cur)}><Hammer size={16} />{houses === 4 ? t('Hotel') : t('Casa')} · ${cost}</button>
      </div>
      <p className="muted text-[11px]">{t('Se construye de forma pareja: primero una casa en cada propiedad del grupo.')}</p>
    </div>
  );
}
