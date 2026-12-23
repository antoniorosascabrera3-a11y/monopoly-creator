import type { RollMod, SpecialId, SpecialLevel } from './specials.ts';
import type { ActiveEvent, EventKind } from './events.ts';
export type TileType = 'go' | 'property' | 'station' | 'utility' | 'chance' | 'chest' | 'tax' | 'jail' | 'parking' | 'gotojail';
export interface Tile { type: TileType; name: string; color?: string; price?: number; rent?: number[]; houseCost?: number; amount?: number }
export type { RollMod, SpecialId };
export type CardEffect = 'money' | 'moveTo' | 'moveBack' | 'jailFree' | 'goToJail' | 'collectFromAll' | 'payAll';
export interface Card { id: string; deck: 'chance' | 'chest'; text: string; effect: CardEffect; amount?: number; to?: number }
export interface Rules {
  startMoney: number; goSalary: number; goLandBonus: number;
  auctions: boolean; mortgages: boolean;
  jailFine: number; maxJailTurns: number; maxDoubles: number;
  /** Rondas máximas (0 = sin límite). Al terminar gana el jugador con más patrimonio. */
  maxTurns: number;
  /** Segundos para lanzar los dados al empezar el turno (0 = sin límite). */
  rollSeconds: number;
  /** Segundos para gestionar el turno después de resolver la casilla (0 = sin límite). */
  manageSeconds: number;
  /** Cartas especiales (Pot of Gold, Death Note, Bazooka, Antidado, Paso Doble) en el Cofre de Comunidad. */
  specialCards: boolean;
  /** seguro (sin ofensivas) · normal · caos. */
  specialLevel: SpecialLevel;
  /** Eventos económicos globales cada `eventEvery` rondas. */
  events: boolean; eventEvery: number;
  /** Millonario: gana quien alcance este patrimonio (0 = desactivado). */
  targetWealth: number;
  /** Supervivencia: los impuestos del evento crecen con cada ciclo. */
  survival: boolean;
  /** Un jugador ausente 3 turnos es reemplazado por un bot (solo casual). */
  botReplace: boolean;
  mode: string;
}
export interface Config { board: Tile[]; cards: Card[]; rules: Rules }
export type BotLevel = 'easy' | 'normal' | 'hard';
export interface PlayerInit { id: string; name: string; token: string; color: string; bot?: BotLevel }
/** Estadísticas de la partida, calculadas por el motor (el servidor las usa para recompensas y logros). */
export interface Stats { rent: number; paid: number; spent: number; bought: number; trades: number; cards: number; biggest: number; jail: number; houses: number; hotels: number; minMoney: number; maxProps: number; maxHotels: number; groups: number; wasLast: boolean }
export interface Player extends PlayerInit {
  money: number; pos: number; inJail: boolean; jailTurns: number; jailCards: number; bankrupt: boolean;
  /** Cartas especiales guardadas. */
  specials: SpecialId[];
  /** Turnos que le quedan a Pot of Gold (0 = inactivo). */
  potLeft: number;
  /** Death Note: el próximo alquiler que deba pagar se multiplica. */
  doubleRent: boolean;
  /** Antidado / Paso Doble armados para el próximo lanzamiento. */
  rollMod: RollMod | null;
  /** Valor elegido con Dado de precisión. */
  rollValue?: number;
  bot?: BotLevel;
  idle?: number; replaced?: boolean;
  frozen?: false | 'pending' | 'active';
  audit?: string | null; investLeft?: number; mirror?: boolean;
  loan?: { amount: number; left: number } | null;
  st?: Stats;
}
export interface Owned { owner: string; houses: number; mortgaged: boolean }
export type Phase = 'roll' | 'buy' | 'auction' | 'debt' | 'end' | 'over';
export interface Debt { payer: string; amount: number; creditor: string | null; move?: number; rent?: boolean; turnStart?: boolean }
export interface Auction { tile: number; bid: number; leader: string | null; active: string[]; idx: number }
export interface Trade { from: string; to: string; giveMoney: number; getMoney: number; give: number[]; get: number[] }
export type TimerKind = 'roll' | 'manage' | 'auction';
/** Cuenta atrás oficial del servidor (marcas de tiempo en ms desde 1970, hora del servidor). */
export interface Timer { kind: TimerKind; turn: number; at: number; startsAt: number; deadline: number }
/** Último movimiento de una ficha: la vista 3D lo usa para animar casilla por casilla (también hacia atrás). */
export interface Move { n: number; pl: string; from: number; to: number; dir: 1 | -1; steps: number }
/** Último acontecimiento visible (revelar carta, usar carta especial). `id` crece: el cliente no repite animaciones. */
export type Fx =
  | { id: number; kind: 'draw'; player: string; deck: 'chance' | 'chest'; special?: SpecialId; text?: string }
  | { id: number; kind: 'use'; player: string; special: SpecialId; targets: string[]; choice?: 'rent' | 'jail' | 'money'; tiles?: number[]; lost?: number; reflected?: boolean }
  | { id: number; kind: 'event'; event: EventKind };
export interface GameState {
  /** Número de casillas (40 si no existe). */
  size?: number;
  players: Player[]; turn: number; phase: Phase; dice: [number, number] | null;
  doubles: number; extra: boolean; props: Record<number, Owned>;
  decks: { chance: string[]; chest: string[] };
  debt: Debt | null; auction: Auction | null; log: string[];
  winner: string | null; turnCount: number; seq: number;
  trade?: Trade | null;
  timer?: Timer | null; move?: Move | null; fx?: Fx | null;
  /** Acciones que ha jugado un bot en el turno `turn` (límite de seguridad; ver BOT_MAX_ACTIONS_PER_TURN). */
  botActs?: { turn: number; n: number };
  /** Cómo se lanzaron los últimos dados (Antidado = un solo dado hacia atrás; Paso Doble = recorrido ×2). */
  rollKind?: RollMod | null;
  left?: string[];
  round?: number; hist?: { r: number; w: Record<string, number> }[]; elim?: string[]; income?: Record<number, number>;
  event?: ActiveEvent | null; destroyed?: Record<string, number[]>;
}
export type Action =
  | { type: 'roll' } | { type: 'buy' } | { type: 'decline' }
  | { type: 'bid'; amount: number } | { type: 'pass' }
  | { type: 'build'; tile: number } | { type: 'sell'; tile: number }
  | { type: 'mortgage'; tile: number } | { type: 'unmortgage'; tile: number }
  | { type: 'payFine' } | { type: 'useCard' }
  | { type: 'payDebt' } | { type: 'bankrupt' }
  | { type: 'endTurn' } | { type: 'resign' }
  | { type: 'propose'; to: string; giveMoney: number; getMoney: number; give: number[]; get: number[] }
  | { type: 'useSpecial'; card: SpecialId; targets?: string[]; choice?: 'rent' | 'jail' | 'money'; value?: number; tile?: number }
  | { type: 'counterTrade'; giveMoney: number; getMoney: number; give: number[]; get: number[] }
  | { type: 'acceptTrade' } | { type: 'rejectTrade' } | { type: 'cancelTrade' };
