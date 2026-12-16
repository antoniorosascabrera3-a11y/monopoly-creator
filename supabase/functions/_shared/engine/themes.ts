import type { Card, CardEffect, Config } from './types.ts';
import { classicConfig, extendedBoard, upTile } from './defaults.ts';

/* Mapas temáticos de 48 casillas (tablero ampliado). Los nombres de abajo están indexados con el tablero clásico
   de 40 casillas; `upTile` los lleva al ampliado, y las 8 casillas nuevas se nombran en EXTRA_*. */

/** Máximo de jugadores según el tablero: los de 48 casillas son más pesados y se limitan a 6. */
export const maxPlayersFor = (boardLen: number) => (boardLen > 40 ? 6 : 8);

export type ThemeId = 'metro' | 'mexico';
export const THEMES: Record<ThemeId, { name: string; desc: string }> = {
  metro: { name: 'Metro de la CDMX', desc: '48 casillas: estaciones agrupadas por línea, con sus colores.' },
  mexico: { name: 'Zonas de México', desc: '48 casillas: ciudades, playas y zonas turísticas del país.' },
};

const NEW_COLORS = { purple: '#7b3fbf', teal: '#00a99d', lime: '#a4c639', rose: '#ff6f61' };
const METRO_COLORS: Record<string, string> = {
  [NEW_COLORS.purple]: '#8e44ad', [NEW_COLORS.teal]: '#b8962e', [NEW_COLORS.lime]: '#a3a82b', [NEW_COLORS.rose]: '#7f8c8d', // A, 12, 3, B
  '#955436': '#8b5a2b', // L9 café
  '#aae0fa': '#3fb7c9', // L4 turquesa
  '#d93a96': '#e0509a', // L1 rosa
  '#f7941d': '#ee7d1a', // L7 naranja
  '#ed1b24': '#d3272d', // L6 rojo
  '#f6d800': '#f2c200', // L5 amarillo
  '#1fb25a': '#2e9e4f', // L8 verde
  '#0072bb': '#1664b0', // L2 azul
};
const MEXICO_COLORS: Record<string, string> = {
  [NEW_COLORS.purple]: '#6a1b9a', [NEW_COLORS.teal]: '#00897b', [NEW_COLORS.lime]: '#7cb342', [NEW_COLORS.rose]: '#e64a5b',
  '#955436': '#a0522d', '#aae0fa': '#38b6e0', '#d93a96': '#c2185b', '#f7941d': '#e8710a',
  '#ed1b24': '#c62828', '#f6d800': '#e6b800', '#1fb25a': '#1b9e5a', '#0072bb': '#0d47a1',
};

const METRO_NAMES: Record<number, string> = {
  0: 'Salida', 1: 'Velódromo', 2: 'Caja de comunidad', 3: 'Puebla', 4: 'Multa por colarte', 5: 'Metrobús Insurgentes',
  6: 'Consulado', 7: 'Suerte', 8: 'Candelaria', 9: 'Fray Servando', 10: 'Cárcel / Visita',
  11: 'Chapultepec', 12: 'CFE Luz', 13: 'Insurgentes', 14: 'Balderas', 15: 'Tren Ligero',
  16: 'Constituyentes', 17: 'Caja de comunidad', 18: 'Auditorio', 19: 'Polanco', 20: 'Hora pico',
  21: 'Lindavista', 22: 'Suerte', 23: 'La Villa-Basílica', 24: 'Martín Carrera', 25: 'Tren Suburbano',
  26: 'Terminal Aérea', 27: 'Oceanía', 28: 'SACMEX Agua', 29: 'La Raza', 30: 'Ve a la cárcel',
  31: 'Garibaldi', 32: 'Bellas Artes', 33: 'Caja de comunidad', 34: 'Chabacano', 35: 'Cablebús',
  36: 'Suerte', 37: 'Zócalo/Tenochtitlan', 38: 'Tarjeta de lujo', 39: 'Cuatro Caminos',
};
const MEXICO_NAMES: Record<number, string> = {
  0: 'Salida', 1: 'Tlaxcala', 2: 'Caja de comunidad', 3: 'Zacatecas', 4: 'Impuesto SAT', 5: 'Aeropuerto AICM',
  6: 'Mazatlán', 7: 'Suerte', 8: 'Veracruz', 9: 'Tampico', 10: 'Cárcel / Visita',
  11: 'Mérida', 12: 'CFE', 13: 'Campeche', 14: 'Valladolid', 15: 'Tren Maya',
  16: 'Oaxaca', 17: 'Caja de comunidad', 18: 'Puebla', 19: 'Guanajuato', 20: 'Descanso en la playa',
  21: 'Guadalajara', 22: 'Suerte', 23: 'Tequila', 24: 'Puerto Vallarta', 25: 'Central de Autobuses',
  26: 'Saltillo', 27: 'Chihuahua', 28: 'Conagua', 29: 'Monterrey', 30: 'Ve a la cárcel',
  31: 'Tulum', 32: 'Playa del Carmen', 33: 'Caja de comunidad', 34: 'Cancún', 35: 'Puerto de Manzanillo',
  36: 'Suerte', 37: 'Polanco, CDMX', 38: 'IVA de lujo', 39: 'Los Cabos',
};

/** Nombres de las 8 casillas nuevas, en el orden en que aparecen en el tablero ampliado (10, 11, 22, 23, 34, 35, 42, 43). */
const EXTRA_IDX = [10, 11, 22, 23, 34, 35, 42, 43];
const METRO_EXTRA = ['Peñón Viejo', 'Guelatao', 'Ermita', 'Mixcoac', 'Coyoacán', 'Universidad', 'Buenavista', 'Ciudad Azteca'];
const MEXICO_EXTRA = ['Taxco', 'Cuernavaca', 'San Miguel de Allende', 'Querétaro', 'Acapulco', 'Huatulco', 'Cozumel', 'Holbox'];

type C = [string, CardEffect, number?, number?];
const mk = (deck: Card['deck'], list: C[]): Card[] => list.map(([text, effect, amount, to], i) => ({ id: `${deck}-${i}`, deck, text, effect, amount, to }));

const METRO_CHANCE: C[] = [
  ['Avanza hasta la Salida y cobra', 'moveTo', undefined, 0],
  ['Avanza hasta Martín Carrera', 'moveTo', undefined, 24],
  ['Avanza hasta Cuatro Caminos', 'moveTo', undefined, 39],
  ['Te devuelven el saldo de tu tarjeta: cobra $50', 'money', 50],
  ['Te cacharon sin boleto: paga $15', 'money', -15],
  ['Te pasaste de estación: retrocede 3 casillas', 'moveBack', 3],
  ['Ve directo a la cárcel', 'goToJail'],
  ['Sal de la cárcel gratis', 'jailFree'],
  ['Invitas el viaje: paga $50 a cada jugador', 'payAll', 50],
  ['Vendiste dulces en el vagón: cobra $150', 'money', 150],
  ['Avanza hasta Chapultepec', 'moveTo', undefined, 11],
];
const METRO_CHEST: C[] = [
  ['Error en la taquilla a tu favor: cobra $200', 'money', 200],
  ['Reparas tu tarjeta del metro: paga $50', 'money', -50],
  ['Sal de la cárcel gratis', 'jailFree'],
  ['Es tu cumpleaños: cada jugador te da $10', 'collectFromAll', 10],
  ['Herencia de la abuela: cobra $100', 'money', 100],
  ['Ve directo a la cárcel', 'goToJail'],
  ['Te devuelven un pago de más: cobra $20', 'money', 20],
  ['Hora pico: te roban la cartera, paga $100', 'money', -100],
  ['Avanza hasta la Salida', 'moveTo', undefined, 0],
  ['Pagas tu recarga anual: $50', 'money', -50],
];
const MEXICO_CHANCE: C[] = [
  ['Avanza hasta la Salida y cobra', 'moveTo', undefined, 0],
  ['Viaje a Puerto Vallarta: avanza hasta allí', 'moveTo', undefined, 24],
  ['Escapada a Los Cabos: avanza hasta allí', 'moveTo', undefined, 39],
  ['Vendiste artesanías en el tianguis: cobra $50', 'money', 50],
  ['Multa en la caseta: paga $15', 'money', -15],
  ['Bloqueo en la carretera: retrocede 3 casillas', 'moveBack', 3],
  ['Ve directo a la cárcel', 'goToJail'],
  ['Sal de la cárcel gratis', 'jailFree'],
  ['Invitas la comida: paga $50 a cada jugador', 'payAll', 50],
  ['Tu cosecha de agave rindió: cobra $150', 'money', 150],
  ['Paseo por Mérida: avanza hasta allí', 'moveTo', undefined, 11],
];
const MEXICO_CHEST: C[] = [
  ['Aguinaldo extra: cobra $200', 'money', 200],
  ['Gastos del mecánico: paga $50', 'money', -50],
  ['Sal de la cárcel gratis', 'jailFree'],
  ['Es tu cumpleaños: cada jugador te da $10', 'collectFromAll', 10],
  ['Herencia de la tía: cobra $100', 'money', 100],
  ['Ve directo a la cárcel', 'goToJail'],
  ['Devolución del SAT: cobra $20', 'money', 20],
  ['Reparas el techo tras la lluvia: paga $100', 'money', -100],
  ['Avanza hasta la Salida', 'moveTo', undefined, 0],
  ['Colegiatura: paga $50', 'money', -50],
];

/** Configuración completa (tablero de 48 casillas + cartas + reglas clásicas) del mapa temático. */
export function themeConfig(id: ThemeId): Config {
  const base = classicConfig();
  const names = id === 'metro' ? METRO_NAMES : MEXICO_NAMES, colors = id === 'metro' ? METRO_COLORS : MEXICO_COLORS, extra = id === 'metro' ? METRO_EXTRA : MEXICO_EXTRA;
  const byNew = new Map<number, string>(); const byOld = new Map<number, string>();
  EXTRA_IDX.forEach((e, k) => byNew.set(e, extra[k]));
  for (let i = 0; i < 40; i++) if (names[i]) byOld.set(upTile(i), names[i]);
  const board = extendedBoard().map((t, e) => ({ ...t, name: byNew.get(e) ?? byOld.get(e) ?? t.name, color: t.color ? colors[t.color] ?? t.color : undefined }));
  const fix = (list: C[]): C[] => list.map(([tx, ef, am, to]) => [tx, ef, am, to === undefined ? to : upTile(to)]);
  const cards = id === 'metro' ? [...mk('chance', fix(METRO_CHANCE)), ...mk('chest', fix(METRO_CHEST))] : [...mk('chance', fix(MEXICO_CHANCE)), ...mk('chest', fix(MEXICO_CHEST))];
  return { board, cards, rules: base.rules };
}
