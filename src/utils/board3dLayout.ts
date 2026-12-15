/* Geometría del tablero 3D (unidades del modelo board.glb, ya centrado en el origen).
   Medidas sacadas de la textura de 1024 px: casilla de esquina = 130 px, casilla normal = 81.11 px. */

const K = 1500 / 1024;                       // unidades por píxel de textura
export const HALF = 495 * K;                 // 725.1  · semilado de la zona jugable
export const CORNER = 130 * K;               // 190.4  · lado de una esquina
export const TILE = ((990 - 260) / 9) * K;   // 118.8  · ancho de una casilla normal
export const RING = HALF - CORNER / 2;       // 629.9  · distancia del centro de las casillas al centro del tablero
export const INNER = HALF - CORNER;          // 534.7  · borde interior del anillo de casillas
export const BAND_CENTER = INNER + 20.5;     // 555.2  · centro de la franja de color (donde van las casas)
export const BOARD_TOP_Y = 1.247;            // superficie del tablero
/** Desplazamiento que hay que aplicar al modelo para que el centro de la zona jugable quede en (0,0). */
export const BOARD_SHIFT = { x: 16.925, z: -1.4648 };

export interface V2 { x: number; z: number }
export interface TileFrame { i: number; c: V2; t: V2; n: V2; corner: boolean }

/** Dirección de avance sobre el lado al que pertenece la casilla. */
export function dirOut(i: number): V2 {
  const side = Math.floor((i % 40) / 10);
  return [{ x: -1, z: 0 }, { x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }][side];
}
/** Normal que apunta hacia el centro del tablero. */
function inward(i: number): V2 {
  const side = Math.floor((i % 40) / 10);
  return [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }][side];
}

/** Centro de la casilla i (0 = Salida, avanza en sentido horario visto desde arriba). */
export function tileCenter(i: number): V2 {
  i = ((i % 40) + 40) % 40;
  const edge = (k: number) => INNER - TILE / 2 - TILE * (k - 1); // k = 1..9
  if (i === 0) return { x: RING, z: RING };
  if (i < 10) return { x: edge(i), z: RING };
  if (i === 10) return { x: -RING, z: RING };
  if (i < 20) return { x: -RING, z: edge(i - 10) };
  if (i === 20) return { x: -RING, z: -RING };
  if (i < 30) return { x: -edge(i - 20), z: -RING };
  if (i === 30) return { x: RING, z: -RING };
  return { x: RING, z: -edge(i - 30) };
}

export function tileFrame(i: number): TileFrame {
  i = ((i % 40) + 40) % 40;
  return { i, c: tileCenter(i), t: dirOut(i), n: inward(i), corner: i % 10 === 0 };
}

/** ¿Qué casilla está bajo el punto (x,z) del plano del tablero? −1 si es el centro o fuera. */
export function tileAt(x: number, z: number): number {
  const ax = Math.abs(x), az = Math.abs(z);
  if (Math.max(ax, az) > HALF || Math.max(ax, az) < INNER) return -1;
  if (ax >= INNER && az >= INNER) return z > 0 ? (x > 0 ? 0 : 10) : x < 0 ? 20 : 30;
  const k = (v: number) => Math.min(8, Math.max(0, Math.floor(v / TILE)));
  if (az >= INNER) return z > 0 ? 1 + k(INNER - x) : 21 + k(x + INNER);
  return x < 0 ? 11 + k(INNER - z) : 31 + k(z + INNER);
}

/** Posición de un elemento de la casilla en ejes locales: `t` a lo largo del borde, `d` hacia el centro (+) o el exterior (−). */
export function localToWorld(f: TileFrame, t: number, d: number): V2 {
  return { x: f.c.x + f.t.x * t + f.n.x * d, z: f.c.z + f.t.z * t + f.n.z * d };
}

/** Casillas de ocupación compartida: máximo 6 fichas sin encimarse. */
const GRID: [number, number][] = [[-28, -62], [28, -62], [-28, -20], [28, -20], [-28, 22], [28, 22]];
const GRID_CORNER: [number, number][] = [[-30, -40], [30, -40], [-30, 0], [30, 0], [-30, 40], [30, 40]];

export interface Slot { pos: V2; heading: V2; scale: number }

/** Reparte `count` fichas en una casilla y devuelve el hueco número `idx`. */
export function slotFor(tile: number, idx: number, count: number, opts: { jail?: boolean } = {}): Slot {
  const f = tileFrame(tile);
  if (tile === 10) return jailSlot(idx, opts.jail === true);
  if (count <= 1) return { pos: localToWorld(f, 0, f.corner ? 0 : -20), heading: f.t, scale: 1 };
  const g = (f.corner ? GRID_CORNER : GRID)[idx % 6];
  return { pos: localToWorld(f, g[0], g[1]), heading: f.t, scale: 0.74 };
}

/* Cárcel: el cuadro naranja (presos) y la "L" exterior (de visita). Medidas tomadas de la textura. */
const JAIL_IN: [number, number, 'x' | 'z'][] = [[-638, 564, 'x'], [-578, 564, 'x'], [-638, 602, 'x'], [-578, 602, 'x'], [-638, 640, 'x'], [-578, 640, 'x']];
const JAIL_VISIT: [number, number, 'x' | 'z'][] = [[-655, 697, 'x'], [-600, 697, 'x'], [-550, 697, 'x'], [-698, 640, 'z'], [-698, 590, 'z'], [-698, 545, 'z']];
function jailSlot(idx: number, inJail: boolean): Slot {
  const s = (inJail ? JAIL_IN : JAIL_VISIT)[idx % 6];
  return { pos: { x: s[0], z: s[1] }, heading: s[2] === 'x' ? { x: -1, z: 0 } : { x: 0, z: -1 }, scale: 0.74 };
}

/** Posiciones de las casas (0..3) y el hotel sobre la franja de color de una propiedad. */
export function houseSlot(tile: number, k: number | 'hotel'): V2 {
  const f = tileFrame(tile);
  return localToWorld(f, k === 'hotel' ? 0 : (k - 1.5) * 28.5, RING - BAND_CENTER);
}

/** Yaw (giro sobre Y) para que el frente (+X local) mire hacia el vector (dx,dz). */
export const yawOf = (dx: number, dz: number) => Math.atan2(-dz, dx);
