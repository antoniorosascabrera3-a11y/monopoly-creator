import type { Card, CardEffect, Config, Tile } from './types.ts';
import { TIMER_CONFIG } from './specials.ts';

export const JAIL = 10;
const K = { brown: '#955436', sky: '#aae0fa', pink: '#d93a96', orange: '#f7941d', red: '#ed1b24', yellow: '#f6d800', green: '#1fb25a', blue: '#0072bb' };
const P = (name: string, color: string, price: number, rent: number[], houseCost: number): Tile => ({ type: 'property', name, color, price, rent, houseCost });
const S = (name: string): Tile => ({ type: 'station', name, price: 200, rent: [25, 50, 100, 200] });
const U = (name: string): Tile => ({ type: 'utility', name, price: 150, rent: [4, 10] });
const T = (type: Tile['type'], name: string, amount?: number): Tile => ({ type, name, amount });

export function classicBoard(): Tile[] {
  return [
    T('go', 'Salida'),
    P('Avenida Mediterráneo', K.brown, 60, [2, 10, 30, 90, 160, 250], 50),
    T('chest', 'Caja de comunidad'),
    P('Avenida Báltica', K.brown, 60, [4, 20, 60, 180, 320, 450], 50),
    T('tax', 'Impuesto sobre la renta', 200),
    S('Estación Reading'),
    P('Avenida Oriental', K.sky, 100, [6, 30, 90, 270, 400, 550], 50),
    T('chance', 'Suerte'),
    P('Avenida Vermont', K.sky, 100, [6, 30, 90, 270, 400, 550], 50),
    P('Avenida Connecticut', K.sky, 120, [8, 40, 100, 300, 450, 600], 50),
    T('jail', 'Cárcel / Visita'),
    P('Plaza St. Charles', K.pink, 140, [10, 50, 150, 450, 625, 750], 100),
    U('Compañía eléctrica'),
    P('Avenida States', K.pink, 140, [10, 50, 150, 450, 625, 750], 100),
    P('Avenida Virginia', K.pink, 160, [12, 60, 180, 500, 700, 900], 100),
    S('Estación Pennsylvania'),
    P('Plaza St. James', K.orange, 180, [14, 70, 200, 550, 750, 950], 100),
    T('chest', 'Caja de comunidad'),
    P('Avenida Tennessee', K.orange, 180, [14, 70, 200, 550, 750, 950], 100),
    P('Avenida Nueva York', K.orange, 200, [16, 80, 220, 600, 800, 1000], 100),
    T('parking', 'Estacionamiento gratuito'),
    P('Avenida Kentucky', K.red, 220, [18, 90, 250, 700, 875, 1050], 150),
    T('chance', 'Suerte'),
    P('Avenida Indiana', K.red, 220, [18, 90, 250, 700, 875, 1050], 150),
    P('Avenida Illinois', K.red, 240, [20, 100, 300, 750, 925, 1100], 150),
    S('Estación B&O'),
    P('Avenida Atlantic', K.yellow, 260, [22, 110, 330, 800, 975, 1150], 150),
    P('Avenida Ventnor', K.yellow, 260, [22, 110, 330, 800, 975, 1150], 150),
    U('Compañía de aguas'),
    P('Jardines Marvin', K.yellow, 280, [24, 120, 360, 850, 1025, 1200], 150),
    T('gotojail', 'Ve a la cárcel'),
    P('Avenida Pacific', K.green, 300, [26, 130, 390, 900, 1100, 1275], 200),
    P('Avenida Carolina del Norte', K.green, 300, [26, 130, 390, 900, 1100, 1275], 200),
    T('chest', 'Caja de comunidad'),
    P('Avenida Pensilvania', K.green, 320, [28, 150, 450, 1000, 1200, 1400], 200),
    S('Estación Vía Rápida'),
    T('chance', 'Suerte'),
    P('Plaza del Parque', K.blue, 350, [35, 175, 500, 1100, 1300, 1500], 200),
    T('tax', 'Impuesto de lujo', 100),
    P('El Paseo', K.blue, 400, [50, 200, 600, 1400, 1700, 2000], 200),
  ];
}

const rentFor = (p: number) => [0.08, 0.4, 1.1, 3.2, 4.6, 5.8].map((k) => Math.max(1, Math.round((p * k) / 5) * 5 || Math.round(p * k)));
const houseFor = (p: number) => (p <= 120 ? 50 : p <= 200 ? 100 : p <= 280 ? 150 : 200);
const X = (name: string, color: string, price: number): Tile => P(name, color, price, rentFor(price), houseFor(price));
const NEW = { purple: '#7b3fbf', teal: '#00a99d', lime: '#a4c639', rose: '#ff6f61' };

/** Tablero ampliado de 48 casillas (11 por lado): el clásico + 4 grupos nuevos de 2 propiedades. La cárcel está en la 12. */
export function extendedBoard(): Tile[] {
  const c = classicBoard();
  return [
    ...c.slice(0, 10), X('Ampliación Violeta 1', NEW.purple, 130), X('Ampliación Violeta 2', NEW.purple, 130),
    { ...c[10] },
    ...c.slice(11, 20), X('Ampliación Turquesa 1', NEW.teal, 210), X('Ampliación Turquesa 2', NEW.teal, 210),
    { ...c[20] },
    ...c.slice(21, 30), X('Ampliación Lima 1', NEW.lime, 290), X('Ampliación Lima 2', NEW.lime, 290),
    { ...c[30] },
    ...c.slice(31, 36), X('Ampliación Coral 1', NEW.rose, 330), X('Ampliación Coral 2', NEW.rose, 330), ...c.slice(36, 40),
  ];
}

type C = [string, CardEffect, number?, number?];
const CHANCE: C[] = [
  ['Avanza hasta la Salida y cobra', 'moveTo', undefined, 0],
  ['Avanza hasta la Avenida Illinois', 'moveTo', undefined, 24],
  ['Avanza hasta El Paseo', 'moveTo', undefined, 39],
  ['El banco te paga un dividendo de $50', 'money', 50],
  ['Multa por exceso de velocidad: paga $15', 'money', -15],
  ['Retrocede 3 casillas', 'moveBack', 3],
  ['Ve directo a la cárcel', 'goToJail'],
  ['Sal de la cárcel gratis', 'jailFree'],
  ['Paga $50 a cada jugador', 'payAll', 50],
  ['Tu préstamo de construcción vence: cobra $150', 'money', 150],
  ['Avanza hasta la Plaza St. Charles', 'moveTo', undefined, 11],
];
const CHEST: C[] = [
  ['Error del banco a tu favor: cobra $200', 'money', 200],
  ['Honorarios del médico: paga $50', 'money', -50],
  ['Sal de la cárcel gratis', 'jailFree'],
  ['Es tu cumpleaños: cada jugador te da $10', 'collectFromAll', 10],
  ['Herencia: cobra $100', 'money', 100],
  ['Ve directo a la cárcel', 'goToJail'],
  ['Devolución de impuestos: cobra $20', 'money', 20],
  ['Gastos de hospital: paga $100', 'money', -100],
  ['Avanza hasta la Salida', 'moveTo', undefined, 0],
  ['Cuota escolar: paga $50', 'money', -50],
];
const mk = (deck: Card['deck'], list: C[]): Card[] =>
  list.map(([text, effect, amount, to], i) => ({ id: `${deck}-${i}`, deck, text, effect, amount, to }));

export const classicCards = (): Card[] => [...mk('chance', CHANCE), ...mk('chest', CHEST)];

export const classicRules = () => ({
  startMoney: 1500, goSalary: 200, goLandBonus: 0, auctions: true, mortgages: true,
  jailFine: 50, maxJailTurns: 3, maxDoubles: 3, maxTurns: 0,
  rollSeconds: TIMER_CONFIG.defaultRollSeconds, manageSeconds: TIMER_CONFIG.defaultManageSeconds, specialCards: true,
  specialLevel: 'normal' as const, events: false, eventEvery: 5, targetWealth: 0, survival: false, botReplace: false, mode: 'classic',
});

/** Cartas del clásico con los destinos reubicados al tablero de 48 casillas. */
/** Índice del tablero clásico (40) → índice equivalente en el ampliado (48). */
export const upTile = (i: number) => (i < 10 ? i : i <= 19 ? i + 2 : i <= 29 ? i + 4 : i <= 35 ? i + 6 : i + 8);
export const extendedCards = (): Card[] => classicCards().map((c) => (c.effect === 'moveTo' && c.to !== undefined ? { ...c, to: upTile(c.to) } : c));
export const extendedConfig = (): Config => ({ board: extendedBoard(), cards: extendedCards(), rules: classicRules() });
export const classicConfig = (): Config => ({ board: classicBoard(), cards: classicCards(), rules: classicRules() });
