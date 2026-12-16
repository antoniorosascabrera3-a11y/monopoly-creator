// Reparto de fichas 3D en la sala de espera. Lógica pura (sin base de datos) compartida por el servidor, que decide,
// y el navegador, que solo la usa para mostrar el menú. Así se puede probar sin Supabase.
import { FREE_PIECE_TOKENS, pieceOfToken } from './pieces.ts';

/** Quién tiene cada ficha (jugadores y bots). `set`: la eligió él mismo; si es false, se le asignó sola al entrar. */
export interface Holder { id: string; name: string; token: string; bot: boolean; set: boolean }
export interface PieceMove { id: string; bot: boolean; token: string }
export type ClaimPlan = { ok: true; moves: PieceMove[] } | { ok: false; error: string };

/** La ficha preferida si está libre; si no, la primera libre de `pool`. */
export function freeToken(used: ReadonlySet<string>, pool: readonly string[] = FREE_PIECE_TOKENS, prefer?: string | null): string {
  if (prefer && pieceOfToken(prefer) && !used.has(prefer)) return prefer;
  return pool.find((t) => !used.has(t)) ?? pool[0];
}

/**
 * Qué hay que hacer para que `me` se quede con la ficha `wanted`.
 * - Libre: nada más.
 * - La tiene un jugador que la eligió él mismo: se rechaza.
 * - La tiene un bot, o un jugador al que se le asignó sola al entrar: esa persona recibe otra ficha libre y `me` se queda con la pedida.
 */
export function planClaim(holders: readonly Holder[], me: string, wanted: string, pool: readonly string[] = FREE_PIECE_TOKENS): ClaimPlan {
  const other = holders.find((h) => h.id !== me && h.token === wanted);
  if (!other) return { ok: true, moves: [] };
  if (!other.bot && other.set) return { ok: false, error: `Esa ficha ya la eligió ${other.name}` };
  const used = new Set(holders.filter((h) => h.id !== me).map((h) => h.token)); used.add(wanted); // la ficha que `me` deja libre sí puede recibirla la otra persona (intercambio)
  const next = pool.find((t) => !used.has(t));
  if (!next) return { ok: false, error: 'No quedan piezas libres para reasignar la de otro jugador' };
  return { ok: true, moves: [{ id: other.id, bot: other.bot, token: next }] };
}

/** Red de seguridad al iniciar: si por una carrera dos participantes quedaron con la misma pieza 3D, la segunda se cambia por una libre. */
export function dedupePieces<T extends { token: string }>(list: readonly T[], pool: readonly string[] = FREE_PIECE_TOKENS): T[] {
  const all = new Set(list.map((x) => x.token)); const seen = new Set<string>();
  return list.map((x) => {
    if (!pieceOfToken(x.token)) return x;
    if (!seen.has(x.token)) { seen.add(x.token); return x; }
    const t = pool.find((q) => !all.has(q) && !seen.has(q)) ?? pool.find((q) => !seen.has(q));
    if (!t) return x;
    seen.add(t); return { ...x, token: t };
  });
}

/** Quién tiene la pieza `pieceId` en la sala (para pintar el menú). */
export const holderOfPiece = (holders: readonly Holder[], pieceId: string) => holders.find((h) => pieceOfToken(h.token) === pieceId) ?? null;
