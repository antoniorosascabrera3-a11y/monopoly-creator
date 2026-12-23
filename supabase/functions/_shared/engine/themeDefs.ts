/* Tipos del formato compacto de los mapas temáticos de 48 casillas.
   Cada lugar se escribe «Nombre|emoji»: el nombre va a la casilla y el emoji es la ilustración con la que se dibuja
   en el tablero (ver `themeArt` en themes.ts). Los grupos de color se escriben en el orden en que aparecen en el tablero. */

export type Group = 'brown' | 'sky' | 'violet' | 'pink' | 'orange' | 'teal' | 'red' | 'yellow' | 'lime' | 'green' | 'coral' | 'blue';

/** Grupos de color en el orden en que aparecen en el tablero ampliado (de la Salida hacia la derecha, en sentido horario). */
export const GROUPS: readonly Group[] = ['brown', 'sky', 'violet', 'pink', 'orange', 'teal', 'red', 'yellow', 'lime', 'green', 'coral', 'blue'];
/** Cuántas propiedades tiene cada grupo en el tablero de 48 casillas. */
export const GROUP_SIZE: Record<Group, number> = { brown: 2, sky: 3, violet: 2, pink: 3, orange: 3, teal: 2, red: 3, yellow: 3, lime: 2, green: 3, coral: 2, blue: 2 };
/** Colores base del tablero (los mismos de `extendedBoard`). */
export const GROUP_HEX: Record<Group, string> = {
  brown: '#955436', sky: '#aae0fa', violet: '#7b3fbf', pink: '#d93a96', orange: '#f7941d', teal: '#00a99d',
  red: '#ed1b24', yellow: '#f6d800', lime: '#a4c639', green: '#1fb25a', coral: '#ff6f61', blue: '#0072bb',
};

export type Region = 'mx' | 'us';

export interface ThemeInfo { name: string; desc: string; region: Region; icon: string }

/** Textos de las cartas: solo cambian el sabor y los destinos; los importes y efectos son los del clásico. */
export interface ThemeCards {
  /** 3 casillas a las que mandan las cartas de «Avanza hasta…» (nombre exacto de la casilla). */
  moves: [string, string, string];
  /** Suerte: [cobras $50, multa $15, retrocedes 3 casillas, pagas $50 a cada jugador, cobras $150]. Sin el importe: se añade solo. */
  chance: [string, string, string, string, string];
  /** Caja de comunidad: [cobras $200, pagas $50, cobras $100, cobras $20, pagas $100, pagas $50]. */
  chest: [string, string, string, string, string, string];
}

export interface ThemeDef extends ThemeInfo {
  /** Cambia algunos colores del grupo (si no, se usan los del tablero base). */
  palette?: Partial<Record<Group, string>>;
  /** Nombres opcionales de las casillas especiales (por defecto, los del clásico). */
  special?: { go?: string; jail?: string; parking?: string; gotojail?: string };
  taxes: [string, string];
  stations: [string, string, string, string];
  utilities: [string, string];
  groups: Record<Group, string[]>;
  cards: ThemeCards;
}

/** «Nombre|emoji» → nombre. */
export const placeName = (p: string) => p.split('|')[0].trim();
/** «Nombre|emoji» → emoji (o undefined). */
export const placeEmoji = (p: string) => p.split('|')[1]?.trim() || undefined;
