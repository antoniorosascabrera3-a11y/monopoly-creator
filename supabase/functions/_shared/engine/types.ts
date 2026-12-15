export type TileType = 'go' | 'property' | 'station' | 'utility' | 'chance' | 'chest' | 'tax' | 'jail' | 'parking' | 'gotojail';
export interface Tile { type: TileType; name: string; color?: string; price?: number; rent?: number[]; houseCost?: number; amount?: number }
export type CardEffect = 'money' | 'moveTo' | 'moveBack' | 'jailFree' | 'goToJail' | 'collectFromAll' | 'payAll';
export interface Card { id: string; deck: 'chance' | 'chest'; text: string; effect: CardEffect; amount?: number; to?: number }
export interface Rules {
  startMoney: number; goSalary: number; goLandBonus: number;
  auctions: boolean; mortgages: boolean;
  jailFine: number; maxJailTurns: number; maxDoubles: number;
  /** Rondas máximas (0 = sin límite). Al terminar gana el jugador con más patrimonio. */
  maxTurns: number;
}
export interface Config { board: Tile[]; cards: Card[]; rules: Rules }
export interface PlayerInit { id: string; name: string; token: string; color: string }
export interface Player extends PlayerInit { money: number; pos: number; inJail: boolean; jailTurns: number; jailCards: number; bankrupt: boolean }
export interface Owned { owner: string; houses: number; mortgaged: boolean }
export type Phase = 'roll' | 'buy' | 'auction' | 'debt' | 'end' | 'over';
export interface Debt { payer: string; amount: number; creditor: string | null; move?: number }
export interface Auction { tile: number; bid: number; leader: string | null; active: string[]; idx: number }
export interface Trade { from: string; to: string; giveMoney: number; getMoney: number; give: number[]; get: number[] }
export interface GameState {
  players: Player[]; turn: number; phase: Phase; dice: [number, number] | null;
  doubles: number; extra: boolean; props: Record<number, Owned>;
  decks: { chance: string[]; chest: string[] };
  debt: Debt | null; auction: Auction | null; log: string[];
  winner: string | null; turnCount: number; seq: number;
  trade?: Trade | null;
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
  | { type: 'acceptTrade' } | { type: 'rejectTrade' } | { type: 'cancelTrade' };
