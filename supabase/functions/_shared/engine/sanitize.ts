import type { Card, CardEffect, Config, Rules, Tile } from './types.ts';
import { classicConfig, extendedConfig } from './defaults.ts';
import { TIMER_CONFIG } from './specials.ts';

const EFFECTS: CardEffect[] = ['money', 'moveTo', 'moveBack', 'jailFree', 'goToJail', 'collectFromAll', 'payAll'];
const num = (v: unknown, min: number, max: number, def: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
};
/** Segundos de un temporizador: 0 = desactivado; si no, entre el mínimo y el máximo. */
const secs = (v: unknown, def: number) => { const n = Number(v); if (!Number.isFinite(n)) return def; const r = Math.round(n); return r <= 0 ? 0 : Math.min(TIMER_CONFIG.maxSeconds, Math.max(TIMER_CONFIG.minSeconds, r)); };
const str = (v: unknown, max: number, def: string) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : def);

/** Valida y normaliza una configuración recibida del cliente. Nunca confía en ella. */
// deno-lint-ignore no-explicit-any
export function sanitizeConfig(raw: any): Config {
  const r = raw && typeof raw === 'object' ? raw : {};
  const base = Array.isArray(r.board) && r.board.length === 48 ? extendedConfig() : classicConfig(); // 40 (clásico) o 48 (mapas ampliados)
  const maxTile = base.board.length - 1;

  const board: Tile[] = base.board.map((t, i) => {
    const e = r.board?.[i];
    if (!e || typeof e !== 'object') return t;
    const o: Tile = { ...t, name: str(e.name, 30, t.name) };
    if (t.type === 'property' || t.type === 'station' || t.type === 'utility') {
      o.price = num(e.price, 0, 100000, t.price!);
      o.rent = t.rent!.map((d, k) => num(e.rent?.[k], 0, 1_000_000, d));
    }
    if (t.type === 'property') {
      o.houseCost = num(e.houseCost, 0, 100000, t.houseCost!);
      o.color = typeof e.color === 'string' && /^#[0-9a-f]{6}$/i.test(e.color) ? e.color : t.color;
    }
    if (t.type === 'tax') o.amount = num(e.amount, 0, 100000, t.amount!);
    return o;
  });

  const rr = r.rules && typeof r.rules === 'object' ? r.rules : {};
  const d = base.rules;
  const rules: Rules = {
    startMoney: num(rr.startMoney, 0, 1_000_000, d.startMoney),
    goSalary: num(rr.goSalary, 0, 100000, d.goSalary),
    goLandBonus: num(rr.goLandBonus, 0, 100000, d.goLandBonus),
    auctions: typeof rr.auctions === 'boolean' ? rr.auctions : d.auctions,
    mortgages: typeof rr.mortgages === 'boolean' ? rr.mortgages : d.mortgages,
    jailFine: num(rr.jailFine, 0, 100000, d.jailFine),
    maxJailTurns: num(rr.maxJailTurns, 1, 10, d.maxJailTurns),
    maxDoubles: num(rr.maxDoubles, 2, 10, d.maxDoubles),
    maxTurns: num(rr.maxTurns, 0, 1000, d.maxTurns),
    rollSeconds: secs(rr.rollSeconds, d.rollSeconds),
    manageSeconds: secs(rr.manageSeconds, d.manageSeconds),
    specialCards: typeof rr.specialCards === 'boolean' ? rr.specialCards : d.specialCards,
    specialLevel: rr.specialLevel === 'safe' || rr.specialLevel === 'chaos' ? rr.specialLevel : 'normal',
    events: typeof rr.events === 'boolean' ? rr.events : d.events,
    eventEvery: num(rr.eventEvery, 2, 20, d.eventEvery),
    targetWealth: num(rr.targetWealth, 0, 1_000_000, d.targetWealth),
    survival: typeof rr.survival === 'boolean' ? rr.survival : d.survival,
    botReplace: typeof rr.botReplace === 'boolean' ? rr.botReplace : d.botReplace,
    mode: typeof rr.mode === 'string' && /^[a-z]{3,12}$/.test(rr.mode) ? rr.mode : d.mode,
  };

  const cards: Card[] = [];
  for (const deck of ['chance', 'chest'] as const) {
    const given = Array.isArray(r.cards) ? r.cards.filter((c: { deck?: string }) => c?.deck === deck).slice(0, 60) : [];
    const list: Card[] = given
      // deno-lint-ignore no-explicit-any
      .filter((c: any) => EFFECTS.includes(c.effect))
      // deno-lint-ignore no-explicit-any
      .map((c: any, i: number): Card => ({
        id: `${deck}-${i}`, deck, text: str(c.text, 120, 'Carta'), effect: c.effect,
        amount: num(c.amount, -100000, 100000, 0), to: num(c.to, 0, maxTile, 0),
      }));
    cards.push(...(list.length ? list : base.cards.filter((c) => c.deck === deck)));
  }
  return { board, cards, rules };
}
