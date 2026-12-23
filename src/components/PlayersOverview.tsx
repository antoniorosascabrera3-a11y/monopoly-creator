import { useState } from 'react';
import { Coins, Lock } from 'lucide-react';
import { netWorth, type Config, type GameState } from '@engine/index.ts';
import { Modal, TokenIcon } from './ui';
import { t, tServer } from '../lib/i18n';

/** Qué tiene cada jugador: dinero, patrimonio, propiedades por color (con casas e hipotecas) y cartas de cárcel. */
export function PlayersOverview({ open, onClose, state, cfg, uid, onTile }: { open: boolean; onClose: () => void; state: GameState; cfg: Config; uid: string; onTile: (i: number) => void }) {
  const [sel, setSel] = useState(uid);
  const p = state.players.find((x) => x.id === sel) ?? state.players[0];
  const owned = Object.entries(state.props).filter(([, o]) => o.owner === p.id).map(([k, o]) => ({ i: +k, o, t: cfg.board[+k] })).sort((a, b) => a.i - b.i);
  const groups = new Map<string, typeof owned>();
  for (const x of owned) { const key = x.t.type === 'property' ? x.t.color ?? 'x' : x.t.type; groups.set(key, [...(groups.get(key) ?? []), x]); }
  const houses = owned.reduce((n, x) => n + (x.o.houses < 5 ? x.o.houses : 0), 0), hotels = owned.filter((x) => x.o.houses === 5).length;
  const label = (k: string, first: (typeof owned)[number]) => (k === 'station' ? t('Estaciones') : k === 'utility' ? t('Servicios') : first.t.type === 'property' ? '' : k);
  return (
    <Modal open={open} onClose={onClose} title={t('Jugadores')} wide>
      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1" role="tablist">
        {state.players.map((x) => (
          <button key={x.id} role="tab" aria-selected={x.id === p.id} className={`pick !w-auto shrink-0 !py-1.5 ${x.id === p.id ? 'pick-on' : ''}`} onClick={() => setSel(x.id)} style={{ opacity: x.bankrupt ? 0.5 : 1 }}>
            <TokenIcon token={x.token} color={x.color} size={22} /><span className="text-sm font-bold">{x.name}{x.id === uid ? t(' (tú)') : ''}</span>
          </button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="money-pill"><Coins size={13} />${p.money}</span>
        <span className="chip">{t('Patrimonio ${netWorth}', { netWorth: netWorth(state, cfg, p) })}</span>
        <span className="chip">{t('{n} propiedades', { n: owned.length })}</span>
        {houses > 0 && <span className="chip">{houses} 🏠</span>}{hotels > 0 && <span className="chip">{t('{hotels} hoteles', { hotels })}</span>}
        {p.inJail && <span className="chip chip-bad"><Lock size={11} />{t('En la cárcel · turno {v}/{maxJailTurns}', { v: p.jailTurns + 1, maxJailTurns: cfg.rules.maxJailTurns })}</span>}
        {p.jailCards > 0 && <span className="chip chip-gold">{p.jailCards > 1 ? t('{jailCards} cartas de salida', { jailCards: p.jailCards }) : t('{jailCards} carta de salida', { jailCards: p.jailCards })}</span>}
        {p.bankrupt && <span className="chip chip-bad">{t('Eliminado')}</span>}
      </div>
      {owned.length === 0 ? <p className="muted py-6 text-center text-sm">{p.bankrupt ? t('Entregó todo al abandonar o quebrar.') : t('Todavía no tiene propiedades.')}</p> : (
        <div className="grid gap-2 sm:grid-cols-2">
          {[...groups.entries()].map(([k, list]) => (
            <div key={k} className="overflow-hidden rounded-lg border-2" style={{ borderColor: list[0].t.color ?? 'var(--line)' }}>
              <div className="flex items-center justify-between px-2 py-1 text-[11px] font-extrabold uppercase tracking-wide" style={{ background: list[0].t.color ?? 'color-mix(in srgb, var(--ink) 10%, transparent)', color: list[0].t.color ? '#fff' : undefined, textShadow: list[0].t.color ? '0 1px 2px rgba(0,0,0,.5)' : undefined }}>
                <span>{label(k, list[0]) || t('Grupo')}</span>
                {list[0].t.type === 'property' && <span>{list.length}/{cfg.board.filter((tl) => tl.color === list[0].t.color).length}</span>}
              </div>
              <ul className="divide-y text-sm" style={{ borderColor: 'var(--line)' }}>
                {list.map(({ i, o, t: tl }) => (
                  <li key={i}><button className="flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-black/5" onClick={() => { onClose(); onTile(i); }}>
                    <span className="min-w-0 flex-1 truncate font-semibold" style={{ textDecoration: o.mortgaged ? 'line-through' : undefined }}>{tServer(tl.name)}</span>
                    <span className="muted text-xs">{o.mortgaged ? 'hipotecada' : o.houses === 5 ? 'hotel' : o.houses ? `${o.houses}🏠` : ''}</span>
                  </button></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <p className="muted mt-3 text-[11px]">{t('Las cartas especiales de cada jugador son secretas y no se muestran.')}</p>
    </Modal>
  );
}
