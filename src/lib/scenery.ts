// Escenario 3D (habitación donde se juega). Es una preferencia personal de cada jugador, no una regla de la partida:
// se elige en la sala de espera (o en Ajustes) y se recuerda en este navegador. Dentro de la partida ya no se cambia.
import { ROOM_OPTIONS } from '../utils/roomList';

export const SCENERY_KEY = 'mc.room3d';

const read = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento: la elección vale hasta cerrar la página */ } };

export const isScenery = (v: unknown): v is string => typeof v === 'string' && ROOM_OPTIONS.some((r) => r.id === v);

/** En celulares y tabletas el estudio minimalista es el más ligero; en computadora, el comedor moderno. */
export function defaultScenery(): string {
  try { return matchMedia('(pointer: coarse)').matches ? 'studio' : 'room1'; } catch { return 'room1'; }
}

/** El escenario elegido (o el recomendado si todavía no eligió ninguno o el guardado ya no existe). */
export function readScenery(): string {
  const v = read(SCENERY_KEY); return isScenery(v) ? v : defaultScenery();
}

export function writeScenery(id: string) { if (isScenery(id)) write(SCENERY_KEY, id); }

/** ¿El jugador ya eligió un escenario alguna vez? (para mostrar "recomendado" solo mientras no haya elegido) */
export const hasChosenScenery = () => isScenery(read(SCENERY_KEY));

const warmed = new Set<string>();
/** Descarga el modelo en segundo plano para que la partida cargue al instante. No hace nada con "ahorro de datos". */
export function warmScenery(id: string) {
  const r = ROOM_OPTIONS.find((x) => x.id === id); if (!r || !r.file || warmed.has(id)) return;
  try { if ((navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData) return; } catch { /* ignorar */ }
  warmed.add(id);
  fetch(`${import.meta.env.BASE_URL}models/${r.file}.glb`, { priority: 'low' } as RequestInit).catch(() => warmed.delete(id));
}
