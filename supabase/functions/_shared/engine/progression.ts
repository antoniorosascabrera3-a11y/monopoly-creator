// Progresión: rangos, Elo multijugador, XP, rachas, misiones, logros y catálogo de la tienda.
// Todo son PROPUESTAS de diseño con números en una sola tabla (hay que balancearlas con partidas reales).
import type { Config, GameState, Stats } from './types.ts';
import { netWorth } from './reducer.ts';
import { COSMETIC_ITEMS } from './cosmetics.ts';

/* ───────── Rangos ───────── */
export const RANKS = [
  { id: 'iron', name: 'Hierro', min: 0, color: '#8a8f98' },
  { id: 'bronze', name: 'Bronce', min: 500, color: '#b9772f' },
  { id: 'silver', name: 'Plata', min: 1000, color: '#c3cad3' },
  { id: 'gold', name: 'Oro', min: 1500, color: '#f2b705' },
  { id: 'platinum', name: 'Platino', min: 2000, color: '#3fd0c9' },
  { id: 'diamond', name: 'Diamante', min: 2500, color: '#5aa9ff' },
  { id: 'master', name: 'Maestro', min: 3000, color: '#b15cff' },
  { id: 'grandmaster', name: 'Gran Maestro', min: 3500, color: '#ff4d6d' },
  { id: 'tycoon', name: 'Magnate', min: 4000, color: '#ffd23f' },
] as const;
export type RankId = (typeof RANKS)[number]['id'];
export const RANK_CONFIG = { startRating: 1000, k: 70, abandonPenalty: 15, floor: 0, minTurnsPerPlayer: 4, placementGames: 5 } as const;
const ROMAN = ['', 'I', 'II', 'III'];

export interface RankInfo { index: number; id: RankId; name: string; division: 1 | 2 | 3 | null; label: string; color: string; floor: number; next: number | null; progress: number }
/** Rango, división (III→I) y progreso hacia la siguiente división. Magnate no tiene divisiones. */
export function rankOf(points: number): RankInfo {
  const pts = Math.max(0, Math.floor(points)); let index = 0;
  for (let i = 0; i < RANKS.length; i++) if (pts >= RANKS[i].min) index = i;
  const r = RANKS[index]; const nxt = RANKS[index + 1];
  if (!nxt) return { index, id: r.id, name: r.name, division: null, label: r.name, color: r.color, floor: r.min, next: null, progress: 1 };
  const size = (nxt.min - r.min) / 3; const step = Math.min(2, Math.floor((pts - r.min) / size));
  const lo = r.min + step * size, hi = lo + size;
  const division = (3 - step) as 1 | 2 | 3;
  return { index, id: r.id, name: r.name, division, label: `${r.name} ${ROMAN[division]}`, color: r.color, floor: Math.round(lo), next: Math.round(hi), progress: (pts - lo) / size };
}

export interface Placed { id: string; place: number; rating: number; abandoned?: boolean }
/** Elo multijugador por parejas: cada jugador se compara con cada rival. Con 4 de igual nivel: +35/+12/−12/−35. */
export function ratingChanges(list: Placed[], floorAt = RANK_CONFIG.floor): Record<string, number> {
  const out: Record<string, number> = {}; const n = list.length; if (n < 2) return out;
  for (const a of list) {
    let sum = 0;
    for (const b of list) {
      if (a === b) continue;
      const e = 1 / (1 + Math.pow(10, (b.rating - a.rating) / 400));
      const sc = a.place < b.place ? 1 : a.place === b.place ? 0.5 : 0;
      sum += sc - e;
    }
    let d = (RANK_CONFIG.k * sum) / (n - 1);
    if (a.abandoned) d = Math.min(d, 0) - RANK_CONFIG.abandonPenalty;
    d = Math.round(d); out[a.id] = Math.max(d, floorAt - a.rating);
  }
  return out;
}

/* ───────── XP y nivel ───────── */
export const XP_CONFIG = { game: 100, win: 150, firstWinOfDay: 100, daily: 75, weekly: 300 } as const;
export const xpToNext = (level: number) => 200 + 50 * (level - 1);
export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1, left = Math.max(0, Math.floor(xp));
  while (left >= xpToNext(level) && level < 200) { left -= xpToNext(level); level++; }
  return { level, into: left, need: xpToNext(level) };
}
export const COIN_CONFIG = { game: 30, win: 50, place2: 20, place3: 10, daily: 40, weekly: 150, firstWinOfDay: 40 } as const;

/* ───────── Rachas ───────── */
export const STREAK_TIERS = [
  { at: 2, flame: 'small', color: '#ff9d3d', title: 'En llamas' },
  { at: 3, flame: 'orange', color: '#ff7a1a', title: 'Imparable' },
  { at: 5, flame: 'blue', color: '#4aa8ff', title: 'Dueño de la ciudad' },
  { at: 7, flame: 'violet', color: '#a15cff', title: 'Pesadilla financiera' },
  { at: 10, flame: 'crown', color: '#ffd23f', title: 'Rey del mercado' },
  { at: 15, flame: 'aura', color: '#ffe27a', title: 'Emperador inmobiliario' },
  { at: 20, flame: 'legend', color: '#ff4dd2', title: 'Leyenda viviente' },
  { at: 30, flame: 'legend', color: '#ff4dd2', title: 'El intocable' },
  { at: 50, flame: 'legend', color: '#ff4dd2', title: 'Dios del capitalismo' },
] as const;
export const streakTier = (n: number) => [...STREAK_TIERS].reverse().find((t) => n >= t.at) ?? null;

/* ───────── Resultado de una partida ───────── */
export interface MatchPlayer {
  id: string; place: number; name: string; bot: boolean; abandoned: boolean; worth: number; stats: Stats;
}
export interface MatchSummary { winner: string | null; turns: number; rounds: number; players: MatchPlayer[]; hist: { r: number; w: Record<string, number> }[]; valid: boolean; humans: number }

/** Puestos: el ganador primero; luego los supervivientes por patrimonio; luego los eliminados del último al primero. */
export function summarize(s: GameState, cfg: Config, abandoned: string[] = []): MatchSummary {
  const alive = s.players.filter((p) => !p.bankrupt);
  const order = [...alive].sort((a, b) => (b.id === s.winner ? 1e9 : netWorth(s, cfg, b)) - (a.id === s.winner ? 1e9 : netWorth(s, cfg, a)));
  const out = [...(s.elim ?? [])].reverse().map((id) => s.players.find((p) => p.id === id)!).filter(Boolean);
  const missing = s.players.filter((p) => p.bankrupt && !out.includes(p)); // por robustez: eliminados sin registro de orden
  const ranked = [...order, ...out.filter((p) => !order.includes(p)), ...missing];
  const players: MatchPlayer[] = ranked.map((p, i) => ({ id: p.id, place: i + 1, name: p.name, bot: !!p.bot, abandoned: abandoned.includes(p.id) || !!p.replaced || !!s.left?.includes(p.id), worth: p.bankrupt ? 0 : netWorth(s, cfg, p), stats: p.st! }));
  const humans = players.filter((p) => !p.bot).length;
  const valid = humans >= 2 && s.turnCount >= s.players.length * RANK_CONFIG.minTurnsPerPlayer;
  return { winner: s.winner ?? players[0]?.id ?? null, turns: s.turnCount, rounds: s.round ?? 0, players, hist: s.hist ?? [], valid, humans };
}

/** Premios divertidos calculados solo con estadísticas reales. */
export function awards(m: MatchSummary): { key: string; title: string; player: string; value: string }[] {
  const out: { key: string; title: string; player: string; value: string }[] = [];
  const best = (f: (p: MatchPlayer) => number, min = 1) => { const p = [...m.players].sort((a, b) => f(b) - f(a))[0]; return p && f(p) >= min ? p : null; };
  const add = (key: string, title: string, p: MatchPlayer | null, v: string) => { if (p) out.push({ key, title, player: p.id, value: v }); };
  const r = best((p) => p.stats.rent); add('rent', 'Rey del alquiler', r, `$${r?.stats.rent ?? 0} cobrados`);
  const pay = best((p) => p.stats.paid); add('paid', 'El que más pagó', pay, `$${pay?.stats.paid ?? 0}`);
  const tr = best((p) => p.stats.trades); add('trader', 'El negociador', tr, tr?.stats.trades === 1 ? '1 trato' : `${tr?.stats.trades ?? 0} tratos`);
  const ho = best((p) => p.stats.hotels + p.stats.houses); add('builder', 'El constructor', ho, (ho?.stats.hotels ?? 0) + (ho?.stats.houses ?? 0) === 1 ? '1 obra' : `${(ho?.stats.hotels ?? 0) + (ho?.stats.houses ?? 0)} obras`);
  const ca = best((p) => p.stats.cards); add('cards', 'Maestro de cartas', ca, ca?.stats.cards === 1 ? '1 carta' : `${ca?.stats.cards ?? 0} cartas`);
  const ja = best((p) => p.stats.jail); add('jail', 'El prisionero', ja, ja?.stats.jail === 1 ? '1 vez en la cárcel' : `${ja?.stats.jail ?? 0} veces en la cárcel`);
  const bg = best((p) => p.stats.biggest); add('big', 'La mayor transacción', bg, `$${bg?.stats.biggest ?? 0}`);
  return out;
}

/* ───────── Misiones ───────── */
export type Metric = 'games' | 'wins' | 'bought' | 'rent' | 'houses' | 'trades' | 'cards' | 'top2' | 'groups' | 'hotels';
export interface MissionDef { id: string; kind: 'daily' | 'weekly'; metric: Metric; target: number; text: string }
export const DAILY_POOL: MissionDef[] = [
  { id: 'd_play2', kind: 'daily', metric: 'games', target: 2, text: 'Juega 2 partidas' },
  { id: 'd_win1', kind: 'daily', metric: 'wins', target: 1, text: 'Gana 1 partida' },
  { id: 'd_buy5', kind: 'daily', metric: 'bought', target: 5, text: 'Compra 5 propiedades' },
  { id: 'd_rent500', kind: 'daily', metric: 'rent', target: 500, text: 'Cobra $500 en alquileres' },
  { id: 'd_build3', kind: 'daily', metric: 'houses', target: 3, text: 'Construye 3 casas u hoteles' },
  { id: 'd_trade1', kind: 'daily', metric: 'trades', target: 1, text: 'Completa 1 intercambio' },
  { id: 'd_card2', kind: 'daily', metric: 'cards', target: 2, text: 'Usa 2 cartas especiales' },
  { id: 'd_top2', kind: 'daily', metric: 'top2', target: 1, text: 'Termina entre los 2 primeros' },
  { id: 'd_group1', kind: 'daily', metric: 'groups', target: 1, text: 'Completa un grupo de color' },
];
export const WEEKLY_POOL: MissionDef[] = [
  { id: 'w_play10', kind: 'weekly', metric: 'games', target: 10, text: 'Juega 10 partidas' },
  { id: 'w_win3', kind: 'weekly', metric: 'wins', target: 3, text: 'Gana 3 partidas' },
  { id: 'w_buy30', kind: 'weekly', metric: 'bought', target: 30, text: 'Compra 30 propiedades' },
  { id: 'w_rent5000', kind: 'weekly', metric: 'rent', target: 5000, text: 'Cobra $5.000 en alquileres' },
  { id: 'w_build20', kind: 'weekly', metric: 'houses', target: 20, text: 'Construye 20 casas u hoteles' },
  { id: 'w_trade5', kind: 'weekly', metric: 'trades', target: 5, text: 'Completa 5 intercambios' },
  { id: 'w_card10', kind: 'weekly', metric: 'cards', target: 10, text: 'Usa 10 cartas especiales' },
  { id: 'w_hotel3', kind: 'weekly', metric: 'hotels', target: 3, text: 'Construye 3 hoteles' },
];
const hash = (str: string) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
/** Elige misiones de forma determinista por periodo y usuario (todos ven lo mismo en el mismo día/semana si seed = ''). */
export function pickMissions(kind: 'daily' | 'weekly', periodKey: string, seed = ''): MissionDef[] {
  const pool = kind === 'daily' ? DAILY_POOL : WEEKLY_POOL; const n = kind === 'daily' ? 3 : 5;
  return [...pool].map((m) => ({ m, k: hash(`${periodKey}|${seed}|${m.id}`) })).sort((a, b) => a.k - b.k).slice(0, n).map((x) => x.m);
}
export const dayKey = (d: Date) => d.toISOString().slice(0, 10);
export const weekKey = (d: Date) => { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day); return 'W' + t.toISOString().slice(0, 10); };
/** Aporte de una partida a cada métrica de misión. */
export function missionDelta(p: MatchPlayer, n: number): Record<Metric, number> {
  return { games: 1, wins: p.place === 1 ? 1 : 0, bought: p.stats.bought, rent: p.stats.rent, houses: p.stats.houses + p.stats.hotels, trades: p.stats.trades, cards: p.stats.cards, top2: p.place <= 2 && n >= 3 ? 1 : 0, groups: p.stats.groups > 0 ? 1 : 0, hotels: p.stats.hotels };
}

/* ───────── Logros ───────── */
export interface AchievementDef { id: string; name: string; text: string; coins: number }
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'million', name: 'Primer millón', text: 'Alcanza $1.000.000 de patrimonio en una partida con reglas personalizadas.', coins: 100 },
  { id: 'tycoon', name: 'Magnate inmobiliario', text: 'Posee 10 propiedades a la vez.', coins: 60 },
  { id: 'negotiator', name: 'El negociador', text: 'Completa 5 intercambios en una partida.', coins: 60 },
  { id: 'builder', name: 'Constructor', text: 'Construye 10 casas u hoteles en una partida.', coins: 60 },
  { id: 'hotels', name: 'Imperio hotelero', text: 'Ten 3 hoteles a la vez.', coins: 80 },
  { id: 'survivor', name: 'Sobreviviente', text: 'Gana tras haber bajado a menos de $50.', coins: 80 },
  { id: 'untouchable', name: 'Intocable', text: 'Gana sin haber estado nunca en la cárcel.', coins: 80 },
  { id: 'legend', name: 'Leyenda', text: 'Consigue una racha de 10 victorias.', coins: 200 },
  { id: 'prisoner', name: 'El prisionero', text: 'Ve a la cárcel 5 veces en una partida.', coins: 30 },
  { id: 'comeback', name: 'Remontada histórica', text: 'Gana tras ir en último lugar en patrimonio.', coins: 120 },
  { id: 'collector', name: 'Coleccionista', text: 'Posee 10 objetos de la tienda.', coins: 100 },
];
export function achievementsFor(p: MatchPlayer, win: boolean, streak: number, owned = 0): string[] {
  const s = p.stats; const out: string[] = [];
  if (s.maxProps >= 10) out.push('tycoon'); if (s.trades >= 5) out.push('negotiator'); if (s.houses + s.hotels >= 10) out.push('builder');
  if (s.maxHotels >= 3) out.push('hotels'); if (win && s.minMoney < 50) out.push('survivor'); if (win && s.jail === 0) out.push('untouchable');
  if (streak >= 10) out.push('legend'); if (s.jail >= 5) out.push('prisoner'); if (win && s.wasLast) out.push('comeback'); if (owned >= 10) out.push('collector');
  return out;
}

/* ───────── Tienda (solo cosméticos; moneda virtual del juego, sin dinero real) ───────── */
/** Solo se listan cosméticos que tienen un efecto real en la app (los dados, estelas, fondos y diseños de carta se quitaron hasta implementarlos). */
export type ItemType = 'winFx' | 'frame' | 'avatar' | 'title' | 'emote' | 'piece' | 'trail' | 'rollSound' | 'emotePack';
/** Moneda con la que se paga un objeto: monedas 🪙 (básicos) o diamantes 💎 (premium). Ninguna se compra con dinero real. */
export type Currency = 'coins' | 'diamonds';
export interface ShopItem { id: string; type: ItemType; name: string; price: number; rarity: 'common' | 'rare' | 'epic' | 'legendary'; value?: string; free?: boolean; currency?: Currency }
export const currencyOf = (it: ShopItem): Currency => it.currency ?? 'coins';
const R = { common: 80, rare: 220, epic: 500, legendary: 1200 } as const;
const it = (id: string, type: ItemType, name: string, rarity: ShopItem['rarity'], value?: string, free = false): ShopItem => ({ id, type, name, rarity, value, price: free ? 0 : R[rarity], free });
const BASIC: ShopItem[] = [
  it('av_hat', 'avatar', 'Sombrero', 'common', '🎩', true), it('av_dog', 'avatar', 'Perro', 'common', '🐶', true), it('av_car', 'avatar', 'Auto', 'common', '🚗', true),
  it('av_ship', 'avatar', 'Barco', 'common', '⛵', true), it('av_cat', 'avatar', 'Gato', 'common', '🐱', true), it('av_rocket', 'avatar', 'Cohete', 'rare', '🚀'),
  it('av_crown', 'avatar', 'Corona', 'rare', '👑'), it('av_diamond', 'avatar', 'Diamante', 'epic', '💎'), it('av_dragon', 'avatar', 'Dragón', 'epic', '🐉'), it('av_alien', 'avatar', 'Alienígena', 'legendary', '👽'),
  it('fr_none', 'frame', 'Sin marco', 'common', '#00000000', true), it('fr_gold', 'frame', 'Marco dorado', 'rare', '#f2b705'), it('fr_blue', 'frame', 'Marco azul', 'rare', '#4aa8ff'),
  it('fr_violet', 'frame', 'Marco violeta', 'epic', '#a15cff'), it('fr_fire', 'frame', 'Marco de fuego', 'epic', '#ff7a1a'), it('fr_rainbow', 'frame', 'Marco arcoíris', 'legendary', 'rainbow'),
  it('ti_rookie', 'title', 'Novato', 'common', 'Novato', true), it('ti_boss', 'title', 'El jefe', 'rare', 'El jefe'), it('ti_shark', 'title', 'Tiburón', 'rare', 'Tiburón'),
  it('ti_baron', 'title', 'Barón del ladrillo', 'epic', 'Barón del ladrillo'), it('ti_lord', 'title', 'Señor de la ciudad', 'legendary', 'Señor de la ciudad'),
  it('wf_conf', 'winFx', 'Confeti', 'common', 'confetti', true), it('wf_fire', 'winFx', 'Fuegos artificiales', 'epic', 'fireworks'), it('wf_gold', 'winFx', 'Lluvia de oro', 'legendary', 'goldrain'),
  it('em_gg', 'emote', 'GG', 'common', 'GG', true), it('em_wow', 'emote', '¡Wow!', 'common', '😮', true), it('em_laugh', 'emote', 'Risa', 'common', '😂', true), it('em_cry', 'emote', 'Llanto', 'common', '😢', true),
];
/** Objetos retirados de la tienda porque ya no tienen vista previa propia o ya no hacen nada que no se pueda hacer gratis:
 *  los colores de ficha (el color del jugador se elige gratis en la sala) y los emotes sueltos de pago (los paquetes de emoticones los reemplazan).
 *  A quien los compró se le devolvió lo gastado (migración 20261224000000_retire_old_items.sql). Los ids no se reutilizan. */
export const RETIRED_ITEMS: readonly { id: string; coins: number }[] = [
  { id: 'tc_gold', coins: 500 }, { id: 'tc_chrome', coins: 500 }, { id: 'tc_neon', coins: 220 },
  { id: 'em_fire', coins: 220 }, { id: 'em_money', coins: 220 }, { id: 'em_crown', coins: 500 },
];
/** Catálogo completo: básicos (monedas) + premium (diamantes, en cosmetics.ts). */
export const SHOP: ShopItem[] = [...BASIC, ...COSMETIC_ITEMS];
export const shopItem = (id: string) => SHOP.find((x) => x.id === id);
export const FREE_ITEMS = SHOP.filter((x) => x.free).map((x) => x.id);
export const DEFAULT_EQUIP: Record<string, string> = { avatar: 'av_hat', frame: 'fr_none', title: 'ti_rookie', winFx: 'wf_conf', emote: 'em_gg', trail: 'tr_none', rollSound: 'rs_none' };

/* ───────── Diamantes 💎 ───────── */
/** Cuánto se gana jugando. PROPUESTA de balance (con ~4 partidas al día y 2 victorias salen ≈25 💎/día: un objeto común en ~4 días, uno raro en ~10,
 *  uno épico en ~24 y uno legendario en ~48). Se aplican los mismos filtros que a las monedas: partida válida (≥2 humanos y duración mínima), sin abandonar y sin pasar el tope casual. */
export const DIAMOND_CONFIG = { game: 2, win: 5, firstWinOfDay: 5, daily: 3, weekly: 15, achievement: 15,
  season: { iron: 10, bronze: 20, silver: 40, gold: 70, platinum: 110, diamond: 160, master: 230, grandmaster: 320, tycoon: 450 } as Record<string, number>,
  /** Máximo que el staff puede regalar de una sola vez. */
  staffMax: 5000 } as const;
/** Diamantes de una partida para un jugador (0 si abandonó o ya pasó el tope casual). */
export function diamondsForMatch(o: { abandoned: boolean; capped: boolean; win: boolean; firstWin: boolean }): number {
  if (o.abandoned || o.capped) return 0;
  return DIAMOND_CONFIG.game + (o.win ? DIAMOND_CONFIG.win : 0) + (o.firstWin ? DIAMOND_CONFIG.firstWinOfDay : 0);
}

/* ───────── Temporadas ───────── */
export const SEASON_CONFIG = { days: 60, resetKeep: 0.6, resetBase: 1000, rewards: { iron: 100, bronze: 150, silver: 250, gold: 400, platinum: 600, diamond: 800, master: 1100, grandmaster: 1500, tycoon: 2000 } as Record<RankId, number> };
/** Reinicio parcial: se conserva parte de la distancia al punto base. */
export const seasonReset = (pts: number) => Math.round(SEASON_CONFIG.resetBase + (pts - SEASON_CONFIG.resetBase) * SEASON_CONFIG.resetKeep);
