// Fichas 3D disponibles. Compartido por el servidor (validación) y el navegador (lobby, HUD y escena 3D).
// La ficha elegida viaja en el campo `token` que ya existe (`3d:<id>`), así que no hace falta ninguna migración SQL.
// Hay dos familias: las GRATUITAS (modelos .glb, las puede usar cualquiera) y las PREMIUM (modelos procedurales con efecto RGB,
// se compran con diamantes 💎 en la tienda: el objeto de la tienda se llama `pc_<id>`).
export const FREE_PIECES = [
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
export const PREMIUM_PIECES = [
  { id: 'neon_ring', name: 'Anillo neón', rarity: 'rare', desc: 'Un aro de neón que cambia de color mientras gira.' },
  { id: 'crystals', name: 'Cristales', rarity: 'rare', desc: 'Racimo de cristales que brillan con todos los colores.' },
  { id: 'gear', name: 'Engranaje', rarity: 'rare', desc: 'Un engrane metálico que gira con luces RGB.' },
  { id: 'ghost', name: 'Fantasma', rarity: 'rare', desc: 'Fantasma translúcido que flota y cambia de color.' },
  { id: 'heart', name: 'Corazón', rarity: 'rare', desc: 'Corazón brillante que late en colores cambiantes.' },
  { id: 'bolt', name: 'Rayo', rarity: 'rare', desc: 'Un rayo de energía con destellos RGB.' },
  { id: 'diamond', name: 'Diamante', rarity: 'epic', desc: 'Gema tallada que refleja todo el arcoíris.' },
  { id: 'rocket', name: 'Cohete', rarity: 'epic', desc: 'Cohete con llama de propulsión animada.' },
  { id: 'disco', name: 'Bola disco', rarity: 'epic', desc: 'Bola de espejos con destellos de colores.' },
  { id: 'taco', name: 'Taco neón', rarity: 'epic', desc: 'Un taco con contorno de neón. Bien mexicano.' },
  { id: 'ufo', name: 'Ovni', rarity: 'epic', desc: 'Platillo con luces giratorias y rayo tractor.' },
  { id: 'crown', name: 'Corona', rarity: 'legendary', desc: 'Corona dorada con gemas RGB y destellos.' },
  { id: 'tesseract', name: 'Teseracto', rarity: 'legendary', desc: 'Un cubo dentro de otro cubo, girando en cuatro dimensiones.' },
  { id: 'planet', name: 'Planeta', rarity: 'legendary', desc: 'Planeta con anillos y una luna que lo orbita.' },
] as const;
export const PIECES = [...FREE_PIECES, ...PREMIUM_PIECES] as const;
export type FreePieceId = (typeof FREE_PIECES)[number]['id'];
export type PremiumPieceId = (typeof PREMIUM_PIECES)[number]['id'];
export type PieceId = FreePieceId | PremiumPieceId;

export const isPremiumPiece = (id: string): id is PremiumPieceId => PREMIUM_PIECES.some((p) => p.id === id);
/** Id del objeto de la tienda que desbloquea una pieza premium. */
export const pieceItemId = (id: string) => `pc_${id}`;
/** ¿Puede usar esta pieza quien tiene estos objetos? Las gratuitas siempre; las premium solo si las compró. */
export const ownsPiece = (owned: { has(id: string): boolean }, id: string) => !isPremiumPiece(id) || owned.has(pieceItemId(id));

const PREFIX = '3d:';
export const pieceToken = (id: string) => PREFIX + id;
/** Id de la pieza si el token es una ficha 3D válida; si no (emoji, imagen…), null. */
export const pieceOfToken = (token: string): PieceId | null => {
  if (!token.startsWith(PREFIX)) return null;
  const id = token.slice(PREFIX.length);
  return PIECES.some((p) => p.id === id) ? (id as PieceId) : null;
};
export const pieceName = (id: string) => PIECES.find((p) => p.id === id)?.name ?? id;
/** Fichas 3D que cualquier jugador puede usar sin comprar nada (las que se asignan solas al entrar a una sala, a los bots y en matchmaking). */
export const FREE_PIECE_TOKENS: readonly string[] = FREE_PIECES.map((p) => pieceToken(p.id));

/**
 * Pieza de cada jugador. Se respeta la elegida (si es válida y nadie la tiene antes); a quien no eligió ninguna
 * (emoji, imagen o repetida) se le asigna la primera pieza libre. Es determinista: todos los navegadores calculan lo mismo.
 */
export function pieceAssignments(players: { id: string; token: string }[]): Map<string, PieceId> {
  const out = new Map<string, PieceId>(); const used = new Set<PieceId>();
  for (const p of players) { const id = pieceOfToken(p.token); if (id && !used.has(id)) { out.set(p.id, id); used.add(id); } }
  for (const p of players) {
    if (out.has(p.id)) continue;
    const free = FREE_PIECES.find((x) => !used.has(x.id)) ?? FREE_PIECES[players.indexOf(p) % FREE_PIECES.length]; // a quien no eligió se le da una gratuita, nunca una premium
    out.set(p.id, free.id); used.add(free.id);
  }
  return out;
}
