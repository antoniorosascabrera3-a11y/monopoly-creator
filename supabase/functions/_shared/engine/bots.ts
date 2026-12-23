// Bots: usan exactamente las mismas acciones que un humano (se validan con `can()` del mismo motor), sin ver dados futuros.
import type { Action, BotLevel, Config, GameState, Player } from './types.ts';
import { can, netWorth, priceFor } from './reducer.ts';

/** Segundos que “piensa” el bot antes de actuar (el temporizador de la partida usa este valor para los bots). */
export const BOT_THINK_MS = { easy: 1800, normal: 1300, hard: 900 } as const;

const groupOf = (cfg: Config, color?: string) => cfg.board.flatMap((t, i) => (t.type === 'property' && t.color === color ? [i] : []));

/** Decide la siguiente acción del bot en turno (o null si no le toca / no hay nada útil que hacer). */
export function botStep(s: GameState, cfg: Config, level: BotLevel, pid: string): Action | null {
  if (s.phase === 'over') return null;
  const me = s.players.find((p) => p.id === pid); if (!me || me.bankrupt) return null;
  const ok = (a: Action) => can(s, a, pid, cfg);
  if (s.phase === 'auction' && s.auction) {
    if (s.auction.active[s.auction.idx] !== pid) return null;
    const t = cfg.board[s.auction.tile]; const val = (t.price ?? 0) * (level === 'hard' ? 0.95 : level === 'normal' ? 0.8 : 0.6);
    const bid = s.auction.bid + (level === 'easy' ? 10 : 20);
    if (bid <= val && bid <= me.money - (level === 'easy' ? 50 : 150)) { const a: Action = { type: 'bid', amount: bid }; if (ok(a)) return a; }
    return { type: 'pass' };
  }
  if (s.players[s.turn].id !== pid) return null;
  const reserve = level === 'easy' ? 50 : level === 'normal' ? 150 : 250;
  switch (s.phase) {
    case 'roll': {
      if (me.inJail && me.jailCards > 0 && ok({ type: 'useCard' } as Action)) return { type: 'useCard' } as Action;
      return { type: 'roll' };
    }
    case 'buy': {
      const price = priceFor(s, cfg, me.pos); const t = cfg.board[me.pos];
      const buy = me.money - price >= (level === 'easy' ? 0 : reserve) || (t.type === 'station' && me.money >= price);
      return buy && ok({ type: 'buy' }) ? { type: 'buy' } : { type: 'decline' };
    }
    case 'debt': {
      const d = s.debt!;
      if (me.money >= d.amount) return { type: 'payDebt' };
      const mine = Object.entries(s.props).filter(([, o]) => o.owner === pid).map(([k, o]) => ({ i: +k, o, t: cfg.board[+k] }));
      for (const x of mine.filter((m) => m.o.houses > 0)) { const a: Action = { type: 'sell', tile: x.i }; if (ok(a)) return a; }
      for (const x of mine.filter((m) => !m.o.mortgaged && m.o.houses === 0)) { const a: Action = { type: 'mortgage', tile: x.i }; if (ok(a)) return a; }
      return { type: 'bankrupt' };
    }
    case 'end': {
      // construir en grupos completos, de forma pareja, mientras quede reserva (todos los niveles construyen; el nivel fácil se limita a 2 casas por propiedad)
      const mine = Object.entries(s.props).filter(([, o]) => o.owner === pid).map(([k]) => +k);
      const cand = mine.filter((i) => cfg.board[i].type === 'property').sort((a, b) => (cfg.board[b].houseCost ?? 0) - (cfg.board[a].houseCost ?? 0));
      for (const i of cand) {
        const c = cfg.board[i].houseCost ?? 0;
        if (me.money - c < reserve) continue;
        if (level === 'easy' && s.props[i].houses >= 2) continue;
        const a: Action = { type: 'build', tile: i }; if (ok(a)) return a;
      }
      // deshipotecar si sobra dinero
      for (const i of mine) { if (s.props[i].mortgaged && me.money > reserve * 3) { const a: Action = { type: 'unmortgage', tile: i }; if (ok(a)) return a; } }
      void groupOf; void netWorth;
      return { type: 'endTurn' };
    }
    default: return null;
  }
}

export const isBot = (p: Player | undefined) => !!p?.bot;
