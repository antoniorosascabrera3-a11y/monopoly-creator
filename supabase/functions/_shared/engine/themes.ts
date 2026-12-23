import type { Card, CardEffect, Config, Tile } from './types.ts';
import { classicConfig, extendedBoard, upTile } from './defaults.ts';
import { GROUPS, GROUP_HEX, placeEmoji, placeName, type Group, type ThemeDef, type ThemeInfo } from './themeDefs.ts';
import { US_THEMES, type UsThemeId } from './themesUs.ts';

export type { Group, Region, ThemeInfo, ThemeDef } from './themeDefs.ts';

/* Mapas temáticos de 48 casillas (tablero ampliado). Los dos de México (metro y zonas) están indexados con el tablero clásico
   de 40 casillas; `upTile` los lleva al ampliado, y las 8 casillas nuevas se nombran en EXTRA_*. Los de Estados Unidos usan el formato
   compacto de themeDefs.ts / themesUs.ts (grupos de color, lugares con su emoji y cartas con sabor local). */

/** Máximo de jugadores según el tablero: los de 48 casillas son más pesados y se limitan a 6. */
export const maxPlayersFor = (boardLen: number) => (boardLen > 40 ? 6 : 8);

export type ThemeId = 'metro' | 'mexico' | UsThemeId;
const LEGACY: Record<'metro' | 'mexico', ThemeInfo> = {
  metro: { name: 'Metro de la CDMX', desc: '48 casillas: estaciones agrupadas por línea, con sus colores.', region: 'mx', icon: '🚇' },
  mexico: { name: 'Zonas de México', desc: '48 casillas: ciudades, playas y zonas turísticas del país.', region: 'mx', icon: '🌮' },
};
/** Orden en que se ofrecen los mapas en la pantalla de crear sala. */
export const THEME_ORDER: readonly ThemeId[] = ['usa', 'nyc', 'la', 'chicago', 'miami', 'vegas', 'sf', 'dc', 'nola', 'boston', 'texas', 'parks', 'metro', 'mexico'];
export const THEMES: Record<ThemeId, ThemeInfo> = {
  ...LEGACY,
  ...(Object.fromEntries(Object.entries(US_THEMES).map(([id, d]) => [id, { name: d.name, desc: d.desc, region: d.region, icon: d.icon }])) as Record<UsThemeId, ThemeInfo>),
};
export const isThemeId = (id: string): id is ThemeId => Object.prototype.hasOwnProperty.call(THEMES, id);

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

/* ── Formato compacto (mapas de Estados Unidos) ── */

const HEX_GROUP = new Map<string, Group>(GROUPS.map((g) => [GROUP_HEX[g], g]));

function buildBoard(def: ThemeDef): Tile[] {
  const pal = { ...GROUP_HEX, ...def.palette };
  const used: Partial<Record<Group, number>> = {}; let st = 0, ut = 0, tx = 0;
  return extendedBoard().map((t): Tile => {
    switch (t.type) {
      case 'property': { const g = HEX_GROUP.get(t.color ?? '')!; const k = used[g] ?? 0; used[g] = k + 1; return { ...t, name: placeName(def.groups[g][k]), color: pal[g] }; }
      case 'station': return { ...t, name: placeName(def.stations[st++]) };
      case 'utility': return { ...t, name: placeName(def.utilities[ut++]) };
      case 'tax': return { ...t, name: def.taxes[tx++] };
      case 'go': return def.special?.go ? { ...t, name: def.special.go } : t;
      case 'jail': return def.special?.jail ? { ...t, name: def.special.jail } : t;
      case 'parking': return def.special?.parking ? { ...t, name: def.special.parking } : t;
      case 'gotojail': return def.special?.gotojail ? { ...t, name: def.special.gotojail } : t;
      default: return t;
    }
  });
}

function buildCards(def: ThemeDef, board: Tile[]): Card[] {
  const at = (name: string) => Math.max(0, board.findIndex((t) => t.name === name));
  const [m1, m2, m3] = def.cards.moves; const c = def.cards.chance, h = def.cards.chest;
  const chance: C[] = [
    ['Avanza hasta la Salida y cobra', 'moveTo', undefined, 0],
    [`Avanza hasta ${m1}`, 'moveTo', undefined, at(m1)],
    [`Avanza hasta ${m2}`, 'moveTo', undefined, at(m2)],
    [`${c[0]}: cobra $50`, 'money', 50],
    [`${c[1]}: paga $15`, 'money', -15],
    [`${c[2]}: retrocede 3 casillas`, 'moveBack', 3],
    ['Ve directo a la cárcel', 'goToJail'],
    ['Sal de la cárcel gratis', 'jailFree'],
    [`${c[3]}: paga $50 a cada jugador`, 'payAll', 50],
    [`${c[4]}: cobra $150`, 'money', 150],
    [`Avanza hasta ${m3}`, 'moveTo', undefined, at(m3)],
  ];
  const chest: C[] = [
    [`${h[0]}: cobra $200`, 'money', 200],
    [`${h[1]}: paga $50`, 'money', -50],
    ['Sal de la cárcel gratis', 'jailFree'],
    ['Es tu cumpleaños: cada jugador te da $10', 'collectFromAll', 10],
    [`${h[2]}: cobra $100`, 'money', 100],
    ['Ve directo a la cárcel', 'goToJail'],
    [`${h[3]}: cobra $20`, 'money', 20],
    [`${h[4]}: paga $100`, 'money', -100],
    ['Avanza hasta la Salida', 'moveTo', undefined, 0],
    [`${h[5]}: paga $50`, 'money', -50],
  ];
  return [...mk('chance', chance), ...mk('chest', chest)];
}

/** Todos los lugares «Nombre|emoji» de un mapa en formato compacto (para la ilustración de las casillas). */
const placesOf = (d: ThemeDef): string[] => [...GROUPS.flatMap((g) => d.groups[g]), ...d.stations, ...d.utilities];

let ART: Map<string, string> | null = null;
/** Emoji con el que se dibuja un lugar de los mapas de Estados Unidos (por su nombre exacto), o undefined si no es de ninguno. */
export function themeArt(name: string): string | undefined {
  if (!ART) {
    ART = new Map();
    for (const d of Object.values(US_THEMES) as ThemeDef[]) for (const p of placesOf(d)) { const e = placeEmoji(p); if (e && !ART.has(placeName(p))) ART.set(placeName(p), e); }
  }
  return ART.get(name);
}

/** Colores (grupo → #hex) y lugares de cada grupo de un mapa, para enseñar una vista previa antes de crear la sala. */
export function themePreview(id: ThemeId): { color: string; places: string[] }[] {
  if (id === 'metro' || id === 'mexico') {
    const b = themeConfig(id).board; const out = new Map<string, string[]>();
    for (const t of b) if (t.type === 'property' && t.color) out.set(t.color, [...(out.get(t.color) ?? []), t.name]);
    return [...out].map(([color, places]) => ({ color, places }));
  }
  const d: ThemeDef = US_THEMES[id];
  return GROUPS.map((g) => ({ color: d.palette?.[g] ?? GROUP_HEX[g], places: d.groups[g].map(placeName) }));
}

/** Identifica el mapa temático de un tablero (por los nombres de sus casillas), o null si es el clásico o uno personalizado. */
const SIG_IDX = [1, 3, 6, 8, 9, 13, 21, 30, 45, 47];
let SIGS: Map<string, ThemeId> | null = null;
export function themeIdOfBoard(board: readonly { name: string }[]): ThemeId | null {
  if (board.length !== 48) return null;
  if (!SIGS) { SIGS = new Map(); for (const id of THEME_ORDER) { const b = themeConfig(id).board; SIGS.set(SIG_IDX.map((i) => b[i].name).join('|'), id); } }
  return SIGS.get(SIG_IDX.map((i) => board[i].name).join('|')) ?? null;
}

/** Configuración completa (tablero de 48 casillas + cartas + reglas clásicas) del mapa temático. */
export function themeConfig(id: ThemeId): Config {
  const base = classicConfig();
  if (id !== 'metro' && id !== 'mexico') {
    const def: ThemeDef = US_THEMES[id]; const board = buildBoard(def);
    return { board, cards: buildCards(def, board), rules: base.rules };
  }
  const names = id === 'metro' ? METRO_NAMES : MEXICO_NAMES, colors = id === 'metro' ? METRO_COLORS : MEXICO_COLORS, extra = id === 'metro' ? METRO_EXTRA : MEXICO_EXTRA;
  const byNew = new Map<number, string>(); const byOld = new Map<number, string>();
  EXTRA_IDX.forEach((e, k) => byNew.set(e, extra[k]));
  for (let i = 0; i < 40; i++) if (names[i]) byOld.set(upTile(i), names[i]);
  const board = extendedBoard().map((t, e) => ({ ...t, name: byNew.get(e) ?? byOld.get(e) ?? t.name, color: t.color ? colors[t.color] ?? t.color : undefined }));
  const fix = (list: C[]): C[] => list.map(([tx, ef, am, to]) => [tx, ef, am, to === undefined ? to : upTile(to)]);
  const cards = id === 'metro' ? [...mk('chance', fix(METRO_CHANCE)), ...mk('chest', fix(METRO_CHEST))] : [...mk('chance', fix(MEXICO_CHANCE)), ...mk('chest', fix(MEXICO_CHEST))];
  return { board, cards, rules: base.rules };
}
