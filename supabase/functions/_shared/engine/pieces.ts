// Fichas 3D disponibles. Compartido por el servidor (validación) y el navegador (lobby, HUD y escena 3D).
// La ficha elegida viaja en el campo `token` que ya existe (`3d:<id>`), así que no hace falta ninguna migración SQL.
export const PIECES = [
  { id: 'payaso', name: 'Payaso' },
  { id: 'clasico', name: 'Clásico' },
  { id: 'deportivo', name: 'Deportivo' },
  { id: 'combi', name: 'Combi' },
  { id: 'coupe', name: 'Coupé' },
  { id: 'futurista', name: 'Futurista' },
  { id: 'cadena', name: 'Cadena' },
  { id: 'rubik', name: 'Rubik' },
  { id: 'chuyin', name: 'Chuyín' },
  { id: 'caballo', name: 'Caballo' },
] as const;
export type PieceId = (typeof PIECES)[number]['id'];

const PREFIX = '3d:';
export const pieceToken = (id: string) => PREFIX + id;
/** Id de la pieza si el token es una ficha 3D válida; si no (emoji, imagen…), null. */
export const pieceOfToken = (token: string): PieceId | null => {
  if (!token.startsWith(PREFIX)) return null;
  const id = token.slice(PREFIX.length);
  return PIECES.some((p) => p.id === id) ? (id as PieceId) : null;
};
export const pieceName = (id: string) => PIECES.find((p) => p.id === id)?.name ?? id;

/**
 * Pieza de cada jugador. Se respeta la elegida (si es válida y nadie la tiene antes); a quien no eligió ninguna
 * (emoji, imagen o repetida) se le asigna la primera pieza libre. Es determinista: todos los navegadores calculan lo mismo.
 */
export function pieceAssignments(players: { id: string; token: string }[]): Map<string, PieceId> {
  const out = new Map<string, PieceId>(); const used = new Set<PieceId>();
  for (const p of players) { const id = pieceOfToken(p.token); if (id && !used.has(id)) { out.set(p.id, id); used.add(id); } }
  for (const p of players) {
    if (out.has(p.id)) continue;
    const free = PIECES.find((x) => !used.has(x.id)) ?? PIECES[players.indexOf(p) % PIECES.length];
    out.set(p.id, free.id); used.add(free.id);
  }
  return out;
}
