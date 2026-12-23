// Humanos simulados. Eligen SIEMPRE entre acciones que el motor declara legales (`can`), igual que la interfaz, y a veces
// hacen cosas “raras pero legales” (hipotecar sin necesidad, proponer tratos a un bot, usar cartas…) para ejercitar el motor.
import { can, type Action, type Config, type GameState, type Player } from '../../supabase/functions/_shared/engine/index.ts';
import type { HumanPolicy } from './types.ts';
import type { Rng } from './rng.ts';

export interface PolicyMemo { key: string; n: number }
export const newMemo = (): PolicyMemo => ({ key: '', n: 0 });

const ownedTiles = (s: GameState, pid: string) => Object.entries(s.props).filter(([, o]) => o.owner === pid).map(([k]) => +k);
const groupOf = (cfg: Config, i: number) => { const c = cfg.board[i].color; return cfg.board.flatMap((t, k) => (t.type === 'property' && c && t.color === c ? [k] : [])); };
/** Terrenos que se pueden ofrecer en un trato: sin construcciones en todo su grupo. */
const tradeable = (s: GameState, cfg: Config, pid: string) => ownedTiles(s, pid).filter((i) => cfg.board[i].type !== 'property' || groupOf(cfg, i).every((k) => (s.props[k]?.houses ?? 0) === 0));

function specialAction(s: GameState, cfg: Config, me: Player, rng: Rng): Action | null {
  const rivals = s.players.filter((p) => !p.bankrupt && p.id !== me.id);
  for (const card of rng.shuffle(me.specials)) {
    let a: Action = { type: 'useSpecial', card };
    if (card === 'deathNote') a = { type: 'useSpecial', card, targets: rivals.length ? [rng.pick(rivals).id] : [], choice: rng.pick(['rent', 'jail', 'money'] as const) };
    else if (card === 'bazooka') a = { type: 'useSpecial', card, targets: rng.shuffle(rivals).slice(0, 1 + rng.int(2)).map((p) => p.id) };
    else if (card === 'swap' || card === 'freeze' || card === 'audit' || card === 'luckSteal') a = { type: 'useSpecial', card, targets: rivals.length ? [rng.pick(rivals).id] : [] };
    else if (card === 'precisionDie') a = { type: 'useSpecial', card, value: 1 + rng.int(6) };
    else if (card === 'repair') { const l = s.destroyed?.[me.id] ?? []; if (!l.length) continue; a = { type: 'useSpecial', card, tile: rng.pick(l) }; }
    if (can(s, a, me.id, cfg)) return a;
  }
  return null;
}

function tradeOffer(s: GameState, cfg: Config, me: Player, rng: Rng): Action | null {
  const others = s.players.filter((p) => !p.bankrupt && p.id !== me.id); if (!others.length) return null;
  const to = rng.pick(others); const mine = tradeable(s, cfg, me.id), theirs = tradeable(s, cfg, to.id);
  const give = rng.shuffle(mine).slice(0, rng.int(3)); const get = rng.shuffle(theirs).slice(0, rng.int(3));
  let giveMoney = 10 * rng.int(1 + Math.floor(Math.min(me.money, 400) / 10)); const getMoney = rng.chance(0.4) ? 10 * rng.int(1 + Math.floor(Math.min(to.money, 400) / 10)) : 0;
  if (!give.length && !get.length && !giveMoney && !getMoney) giveMoney = Math.min(me.money, 50);
  const a: Action = { type: 'propose', to: to.id, giveMoney, getMoney, give, get };
  return can(s, a, me.id, cfg) ? a : null;
}

/** Respuesta de un humano activo a un trato que le proponen: acepta, rechaza o contraoferta (siempre legal). */
export function respondToTrade(s: GameState, cfg: Config, pid: string, rng: Rng): Action | null {
  const t = s.trade; if (!t || t.to !== pid) return null;
  const r = rng.next();
  if (r < 0.45) { const a: Action = { type: 'acceptTrade' }; if (can(s, a, pid, cfg)) return a; }
  if (r < 0.7) {
    const a: Action = { type: 'counterTrade', giveMoney: t.getMoney + 10 * rng.int(10), getMoney: Math.max(0, t.giveMoney - 10 * rng.int(10)), give: [...t.get], get: [...t.give] };
    if (can(s, a, pid, cfg)) return a;
  }
  return { type: 'rejectTrade' };
}

function randomOptional(s: GameState, cfg: Config, me: Player, rng: Rng, kinds: readonly string[]): Action | null {
  const mine = ownedTiles(s, me.id);
  for (let k = 0; k < 6; k++) {
    const kind = rng.pick(kinds); let a: Action | null = null;
    switch (kind) {
      case 'build': if (mine.length) a = { type: 'build', tile: rng.pick(mine) }; break;
      case 'sell': { const h = mine.filter((i) => s.props[i].houses > 0); if (h.length) a = { type: 'sell', tile: rng.pick(h) }; break; }
      case 'mortgage': if (mine.length) a = { type: 'mortgage', tile: rng.pick(mine) }; break;
      case 'unmortgage': { const m = mine.filter((i) => s.props[i].mortgaged); if (m.length) a = { type: 'unmortgage', tile: rng.pick(m) }; break; }
      case 'special': if (me.specials.length) a = specialAction(s, cfg, me, rng); break;
      case 'propose': if (!s.trade) a = tradeOffer(s, cfg, me, rng); break;
      case 'cancel': if (s.trade?.from === me.id) a = { type: 'cancelTrade' }; break;
      case 'fine': if (me.inJail) a = { type: 'payFine' }; break;
      case 'jailCard': if (me.inJail && me.jailCards > 0) a = { type: 'useCard' }; break;
    }
    if (a && can(s, a, me.id, cfg)) return a;
  }
  return null;
}

/**
 * Decisión de un humano simulado cuando le toca actuar (compra, subasta, deuda, lanzar o terminar).
 * `behaving` indica si se comporta como activo (los que abandonan o se desconectan lo hacen hasta su momento).
 */
export function chooseHuman(s: GameState, cfg: Config, pid: string, policy: HumanPolicy, rng: Rng, memo: PolicyMemo): Action {
  const me = s.players.find((p) => p.id === pid)!; const ok = (a: Action) => can(s, a, pid, cfg);
  const active = policy !== 'passive';
  const key = `${s.turnCount}:${s.phase}`; if (memo.key !== key) { memo.key = key; memo.n = 0; }
  const optional = (kinds: readonly string[], p: number): Action | null => {
    if (!active || memo.n >= 4 || !rng.chance(p)) return null;
    const a = randomOptional(s, cfg, me, rng, kinds); if (a) memo.n++; return a;
  };

  if (s.phase === 'auction' && s.auction) {
    const au = s.auction; const amount = au.bid + 10 * (1 + rng.int(8));
    if (rng.chance(active ? 0.5 : 0.2) && amount <= me.money && ok({ type: 'bid', amount })) return { type: 'bid', amount };
    return { type: 'pass' };
  }
  if (s.phase === 'debt' && s.debt) {
    if (me.money >= s.debt.amount) return active && rng.chance(0.03) && ok({ type: 'bankrupt' }) ? { type: 'bankrupt' } : { type: 'payDebt' };
    const mine = rng.shuffle(ownedTiles(s, pid));
    for (const type of ['sell', 'mortgage'] as const) for (const i of mine) { const a: Action = { type, tile: i }; if (ok(a)) return a; }
    return { type: 'bankrupt' };
  }
  if (s.phase === 'buy') return rng.chance(active ? 0.75 : 0.5) && ok({ type: 'buy' }) ? { type: 'buy' } : { type: 'decline' };
  if (s.phase === 'roll') {
    if (me.inJail) {
      if (me.jailCards > 0 && rng.chance(0.5) && ok({ type: 'useCard' })) return { type: 'useCard' };
      if (rng.chance(0.3) && ok({ type: 'payFine' })) return { type: 'payFine' };
    }
    const o = optional(['build', 'special', 'special', 'propose', 'cancel', 'mortgage', 'unmortgage', 'sell'], 0.25); if (o) return o;
    return { type: 'roll' };
  }
  // fase 'end'
  const o = optional(['build', 'build', 'special', 'propose', 'cancel', 'sell', 'mortgage', 'unmortgage'], 0.4); if (o) return o;
  return { type: 'endTurn' };
}
