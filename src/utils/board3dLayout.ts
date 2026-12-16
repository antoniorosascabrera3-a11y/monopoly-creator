/* Geometría del tablero 3D (unidades del modelo board.glb, ya centrado en el origen).
   Medidas sacadas de la textura de 1024 px: casilla de esquina = 130 px, casilla normal = 81.11 px. */

const K = 1500 / 1024;                       // unidades por píxel de textura
export const CORNER = 130 * K;               // 190.4  · lado de una esquina
export const TILE = ((990 - 260) / 9) * K;   // 118.8  · ancho de una casilla normal
export const BOARD_TOP_Y = 1.247;            // superficie del tablero
/** Desplazamiento que hay que aplicar al modelo para que el centro de la zona jugable quede en (0,0). */
export const BOARD_SHIFT = { x: 16.925, z: -1.4648 };

/* El tablero clásico tiene 10 casillas por lado (40 en total). Los mapas ampliados tienen 12 (48): las casillas y las fichas
   conservan su tamaño y el tablero crece. Estas medidas se recalculan con setBoardSide() al cargar la partida. */
export let SIDE = 10;                        // casillas por lado, contando una esquina
export let HALF = 0;                         // semilado de la zona jugable (725.1 en el clásico)
export let RING = 0;                         // distancia del centro de las casillas al centro del tablero
export let INNER = 0;                        // borde interior del anillo de casillas
export let BAND_CENTER = 0;                  // centro de la franja de color (donde van las casas)
export const HALF_CLASSIC = 495 * K;
export function setBoardSide(side: number) {
  SIDE = side; INNER = ((side - 1) * TILE) / 2; HALF = INNER + CORNER; RING = HALF - CORNER / 2; BAND_CENTER = INNER + 20.5;
}
setBoardSide(10);
/** Casilla de la cárcel (esquina del lado 1). */
export const jailTile = () => SIDE;

export interface V2 { x: number; z: number }
export interface TileFrame { i: number; c: V2; t: V2; n: V2; corner: boolean }

/** Dirección de avance sobre el lado al que pertenece la casilla. */
export function dirOut(i: number): V2 {
  const side = Math.floor((i % (4 * SIDE)) / SIDE);
  return [{ x: -1, z: 0 }, { x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }][side];
}
/** Normal que apunta hacia el centro del tablero. */
function inward(i: number): V2 {
  const side = Math.floor((i % (4 * SIDE)) / SIDE);
  return [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }][side];
}

/** Centro de la casilla i (0 = Salida, avanza en sentido horario visto desde arriba). */
export function tileCenter(i: number): V2 {
  const N = 4 * SIDE; i = ((i % N) + N) % N;
  const edge = (k: number) => INNER - TILE / 2 - TILE * (k - 1); // k = 1..SIDE-1
  if (i === 0) return { x: RING, z: RING };
  if (i < SIDE) return { x: edge(i), z: RING };
  if (i === SIDE) return { x: -RING, z: RING };
  if (i < 2 * SIDE) return { x: -RING, z: edge(i - SIDE) };
  if (i === 2 * SIDE) return { x: -RING, z: -RING };
  if (i < 3 * SIDE) return { x: -edge(i - 2 * SIDE), z: -RING };
  if (i === 3 * SIDE) return { x: RING, z: -RING };
  return { x: RING, z: -edge(i - 3 * SIDE) };
}

export function tileFrame(i: number): TileFrame {
  const N = 4 * SIDE; i = ((i % N) + N) % N;
  return { i, c: tileCenter(i), t: dirOut(i), n: inward(i), corner: i % SIDE === 0 };
}

/** ¿Qué casilla está bajo el punto (x,z) del plano del tablero? −1 si es el centro o fuera. */
export function tileAt(x: number, z: number): number {
  const ax = Math.abs(x), az = Math.abs(z);
  if (Math.max(ax, az) > HALF || Math.max(ax, az) < INNER) return -1;
  if (ax >= INNER && az >= INNER) return z > 0 ? (x > 0 ? 0 : SIDE) : x < 0 ? 2 * SIDE : 3 * SIDE;
  const m = SIDE - 2; const k = (v: number) => Math.min(m, Math.max(0, Math.floor(v / TILE)));
  if (az >= INNER) return z > 0 ? 1 + k(INNER - x) : 2 * SIDE + 1 + k(x + INNER);
  return x < 0 ? SIDE + 1 + k(INNER - z) : 3 * SIDE + 1 + k(z + INNER);
}

/** Posición de un elemento de la casilla en ejes locales: `t` a lo largo del borde, `d` hacia el centro (+) o el exterior (−). */
export function localToWorld(f: TileFrame, t: number, d: number): V2 {
  return { x: f.c.x + f.t.x * t + f.n.x * d, z: f.c.z + f.t.z * t + f.n.z * d };
}

/** Casillas de ocupación compartida: hasta 6 fichas en 2 columnas, y hasta 9 en 3 columnas (salas de 7–8). */
const GRID: [number, number][] = [[-28, -62], [28, -62], [-28, -20], [28, -20], [-28, 22], [28, 22]];
const GRID_CORNER: [number, number][] = [[-30, -40], [30, -40], [-30, 0], [30, 0], [-30, 40], [30, 40]];

const GRID9: [number, number][] = [[-39, -62], [0, -62], [39, -62], [-39, -20], [0, -20], [39, -20], [-39, 22], [0, 22], [39, 22]];
const GRID9_CORNER: [number, number][] = [[-42, -42], [0, -42], [42, -42], [-42, 0], [0, 0], [42, 0], [-42, 42], [0, 42], [42, 42]];

export interface Slot { pos: V2; heading: V2; scale: number }

/** Reparte `count` fichas en una casilla y devuelve el hueco número `idx`. */
export function slotFor(tile: number, idx: number, count: number, opts: { jail?: boolean } = {}): Slot {
  const f = tileFrame(tile);
  if (tile === SIDE) return jailSlot(idx, opts.jail === true);
  if (count <= 1) return { pos: localToWorld(f, 0, f.corner ? 0 : -20), heading: f.t, scale: 1 };
  if (count > 6) { const g9 = (f.corner ? GRID9_CORNER : GRID9)[idx % 9]; return { pos: localToWorld(f, g9[0], g9[1]), heading: f.t, scale: 0.62 }; }
  const g = (f.corner ? GRID_CORNER : GRID)[idx % 6];
  return { pos: localToWorld(f, g[0], g[1]), heading: f.t, scale: 0.74 };
}

/* Cárcel: el cuadro naranja (presos) y la "L" exterior (de visita). Medidas tomadas de la textura. */
const JAIL_IN: [number, number, 'x' | 'z'][] = [[-638, 564, 'x'], [-578, 564, 'x'], [-638, 602, 'x'], [-578, 602, 'x'], [-638, 640, 'x'], [-578, 640, 'x']];
const JAIL_VISIT: [number, number, 'x' | 'z'][] = [[-655, 697, 'x'], [-600, 697, 'x'], [-550, 697, 'x'], [-698, 640, 'z'], [-698, 590, 'z'], [-698, 545, 'z']];
const RING_CLASSIC = HALF_CLASSIC - CORNER / 2;
function jailSlot(idx: number, inJail: boolean): Slot {
  const s = (inJail ? JAIL_IN : JAIL_VISIT)[idx % 6]; const o = idx >= 6 ? 14 : 0; // 7.º y 8.º: junto al primero y segundo hueco
  // medidas tomadas en el tablero clásico; se desplazan junto con la esquina cuando el tablero es más grande
  return { pos: { x: s[0] + o - (RING - RING_CLASSIC), z: s[1] - o + (RING - RING_CLASSIC) }, heading: s[2] === 'x' ? { x: -1, z: 0 } : { x: 0, z: -1 }, scale: idx >= 6 ? 0.62 : 0.74 };
}

/** Posiciones de las casas (0..3) y el hotel sobre la franja de color de una propiedad. */
export function houseSlot(tile: number, k: number | 'hotel'): V2 {
  const f = tileFrame(tile);
  return localToWorld(f, k === 'hotel' ? 0 : (k - 1.5) * 28.5, RING - BAND_CENTER);
}

/** Yaw (giro sobre Y) para que el frente (+X local) mire hacia el vector (dx,dz). */
export const yawOf = (dx: number, dz: number) => Math.atan2(-dz, dx);
