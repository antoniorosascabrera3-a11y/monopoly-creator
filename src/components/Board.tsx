import { motion } from 'framer-motion';
import { useEffect, useState, type ReactNode } from 'react';
import type { Config, GameState, Player } from '@engine/index.ts';
import { TokenIcon } from './ui';
import { tileArt } from '../utils/tileArt';
import { tServer } from '../lib/i18n';

/** Posición en la cuadrícula de la casilla i, para un tablero de `side` casillas por lado (10 = clásico, 12 = ampliado). */
export function cell(i: number, side = 10) {
  const S = side;
  if (i <= S) return { col: S + 1 - i, row: S + 1 };
  if (i < 2 * S) return { col: 1, row: 2 * S + 1 - i };
  if (i <= 3 * S) return { col: 1 + (i - 2 * S), row: 1 };
  return { col: S + 1, row: i - 3 * S + 1 };
}
const ICON: Record<string, string> = { go: '⬅', jail: '🔒', parking: '🅿️', gotojail: '👮', chance: '❓', chest: '🎁', tax: '💸', station: '🚂', utility: '💡' };

/** Las fichas avanzan casilla por casilla (salto directo si el movimiento no es hacia adelante, p. ej. cárcel). */
function useStepped(players: Player[], n: number) {
  const [disp, setDisp] = useState<Record<string, number>>(() => Object.fromEntries(players.map((p) => [p.id, p.pos])));
  useEffect(() => {
    const t = setTimeout(() => {
      setDisp((d) => {
        let changed = false; const nx = { ...d };
        for (const p of players) {
          const c = d[p.id] ?? p.pos;
          if (c !== p.pos) { const fwd = (p.pos - c + n) % n; nx[p.id] = fwd <= 12 ? (c + 1) % n : p.pos; changed = true; }
        }
        return changed ? nx : d;
      });
    }, 130);
    return () => clearTimeout(t);
  });
  return disp;
}

export function Board({ state, cfg, onTile, center }: { state: GameState; cfg: Config; onTile: (i: number) => void; center: ReactNode }) {
  const S = cfg.board.length / 4; const disp = useStepped(state.players, cfg.board.length);
  const colorOf = (id: string) => state.players.find((p) => p.id === id)?.color ?? '#999';
  const track = `1.6fr repeat(${S - 1}, 1fr) 1.6fr`;
  return (
    <div className="aspect-square w-full" style={{ containerType: 'inline-size' }}>
      <div className="grid h-full w-full" style={{ gridTemplateColumns: track, gridTemplateRows: track, background: 'var(--board)', border: '3px solid var(--ink)', borderRadius: 8 }}>
        {cfg.board.map((t, i) => {
          const { col, row } = cell(i, S); const o = state.props[i]; const here = state.players.filter((p) => !p.bankrupt && (disp[p.id] ?? p.pos) === i);
          const corner = i % S === 0;
          return (
            <button key={i} onClick={() => onTile(i)} aria-label={tServer(t.name)} className="relative flex flex-col overflow-hidden border text-center" style={{ gridColumn: col, gridRow: row, borderColor: 'var(--line)', background: 'var(--tile)', opacity: o?.mortgaged ? 0.55 : 1 }}>
              {t.type === 'property' && (
                <div className="relative flex h-[24%] w-full items-center justify-center gap-[2%]" style={{ background: t.color }}>
                  {o && o.houses > 0 && o.houses < 5 && Array.from({ length: o.houses }, (_, k) => <span key={k} className="h-[60%] w-[16%] rounded-[1px] bg-green-600 ring-1 ring-black/50" />)}
                  {o?.houses === 5 && <span className="h-[60%] w-[40%] rounded-[1px] bg-red-600 ring-1 ring-black/50" />}
                </div>
              )}
              <div className="flex flex-1 flex-col items-center justify-center px-[3%] leading-[1.1]" style={{ fontSize: corner ? '1.5cqw' : S === 10 ? '1.25cqw' : '1.05cqw', fontWeight: 600 }}>
                {(ICON[t.type] || t.type === 'property') && <span style={{ fontSize: corner ? '4cqw' : `${(S === 10 ? 2.2 : 1.9)}cqw` }}>{ICON[t.type] ?? tileArt(t.name, t.type)}</span>}
                <span className="tname">{tServer(t.name)}</span>
                {t.price ? <span className="muted tname">${t.price}</span> : t.amount ? <span className="muted tname">${t.amount}</span> : null}
              </div>
              {o && <div className="w-full" style={{ height: '0.9cqw', background: colorOf(o.owner) }} />}
              {o?.mortgaged && <span className="absolute right-0 top-0 rounded-bl bg-black px-[2%] text-white" style={{ fontSize: '1.1cqw' }}>H</span>}
              <div className="pointer-events-none absolute inset-x-0 bottom-[8%] flex flex-wrap justify-center gap-[1%]">
                {here.map((p) => (
                  <motion.span key={p.id} layoutId={`tok-${p.id}`} transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className={p.id === state.players[state.turn].id ? 'drop-shadow-[0_0_6px_#f0b429]' : ''}>
                    <TokenIcon token={p.token} color={p.color} size="3.6cqw" fs="2.2cqw" />
                  </motion.span>
                ))}
              </div>
            </button>
          );
        })}
        <div className="flex flex-col items-center justify-center gap-[1.5cqw] p-[2cqw] text-center" style={{ gridColumn: '2 / 11', gridRow: '2 / 11' }}>{center}</div>
      </div>
    </div>
  );
}
