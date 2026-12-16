import type { RollMod, SpecialId } from './specials.ts';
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
}
export interface Config { board: Tile[]; cards: Card[]; rules: Rules }
export interface PlayerInit { id: string; name: string; token: string; color: string }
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
}
export interface Owned { owner: string; houses: number; mortgaged: boolean }
export type Phase = 'roll' | 'buy' | 'auction' | 'debt' | 'end' | 'over';
export interface Debt { payer: string; amount: number; creditor: string | null; move?: number; rent?: boolean }
export interface Auction { tile: number; bid: number; leader: string | null; active: string[]; idx: number }
export interface Trade { from: string; to: string; giveMoney: number; getMoney: number; give: number[]; get: number[] }
export type TimerKind = 'roll' | 'manage' | 'auction';
/** Cuenta atrás oficial del servidor (marcas de tiempo en ms desde 1970, hora del servidor). */
export interface Timer { kind: TimerKind; turn: number; at: number; startsAt: number; deadline: number }
/** Último movimiento de una ficha: la vista 3D lo usa para animar casilla por casilla (también hacia atrás). */
export interface Move { n: number; pl: string; from: number; to: number; dir: 1 | -1; steps: number }
/** Último acontecimiento visible (revelar carta, usar carta especial). `id` crece: el cliente no repite animaciones. */
export type Fx =
  | { id: number; kind: 'draw'; player: string; special?: SpecialId; text?: string }
  | { id: number; kind: 'use'; player: string; special: SpecialId; targets: string[]; choice?: 'rent' | 'jail' | 'money'; tiles?: number[]; lost?: number };
export interface GameState {
  players: Player[]; turn: number; phase: Phase; dice: [number, number] | null;
  doubles: number; extra: boolean; props: Record<number, Owned>;
  decks: { chance: string[]; chest: string[] };
  debt: Debt | null; auction: Auction | null; log: string[];
  winner: string | null; turnCount: number; seq: number;
  trade?: Trade | null;
  timer?: Timer | null; move?: Move | null; fx?: Fx | null;
  /** Cómo se lanzaron los últimos dados (Antidado = un solo dado hacia atrás; Paso Doble = recorrido ×2). */
  rollKind?: RollMod | null;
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
  | { type: 'useSpecial'; card: SpecialId; targets?: string[]; choice?: 'rent' | 'jail' | 'money' }
  | { type: 'acceptTrade' } | { type: 'rejectTrade' } | { type: 'cancelTrade' };
