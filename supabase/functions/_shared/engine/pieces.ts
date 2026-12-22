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
  { id: 'neon_ring', name: 'Anillo neón', style: 'rgb', rarity: 'rare', desc: 'Un aro de neón que cambia de color mientras gira.' },
  { id: 'crystals', name: 'Cristales', style: 'rgb', rarity: 'rare', desc: 'Racimo de cristales que brillan con todos los colores.' },
  { id: 'gear', name: 'Engranaje', style: 'rgb', rarity: 'rare', desc: 'Un engrane metálico que gira con luces RGB.' },
  { id: 'ghost', name: 'Fantasma', style: 'rgb', rarity: 'rare', desc: 'Fantasma translúcido que flota y cambia de color.' },
  { id: 'heart', name: 'Corazón', style: 'rgb', rarity: 'rare', desc: 'Corazón brillante que late en colores cambiantes.' },
  { id: 'bolt', name: 'Rayo', style: 'rgb', rarity: 'rare', desc: 'Un rayo de energía con destellos RGB.' },
  { id: 'diamond', name: 'Diamante', style: 'rgb', rarity: 'epic', desc: 'Gema tallada que refleja todo el arcoíris.' },
  { id: 'rocket', name: 'Cohete', style: 'rgb', rarity: 'epic', desc: 'Cohete con llama de propulsión animada.' },
  { id: 'disco', name: 'Bola disco', style: 'rgb', rarity: 'epic', desc: 'Bola de espejos con destellos de colores.' },
  { id: 'taco', name: 'Taco neón', style: 'rgb', rarity: 'epic', desc: 'Un taco con contorno de neón. Bien mexicano.' },
  { id: 'ufo', name: 'Ovni', style: 'rgb', rarity: 'epic', desc: 'Platillo con luces giratorias y rayo tractor.' },
  { id: 'crown', name: 'Corona', style: 'rgb', rarity: 'legendary', desc: 'Corona dorada con gemas RGB y destellos.' },
  { id: 'tesseract', name: 'Teseracto', style: 'rgb', rarity: 'legendary', desc: 'Un cubo dentro de otro cubo, girando en cuatro dimensiones.' },
  { id: 'planet', name: 'Planeta', style: 'rgb', rarity: 'legendary', desc: 'Planeta con anillos y una luna que lo orbita.' },
  // ── Ampliación: más fichas RGB (luz propia que cambia de color) ──
  { id: 'neon_star', name: 'Estrella neón', style: 'rgb', rarity: 'rare', desc: 'Una estrella de neón que gira y cambia de color.' },
  { id: 'dna', name: 'ADN', style: 'rgb', rarity: 'rare', desc: 'Doble hélice luminosa que gira sin parar.' },
  { id: 'vinyl', name: 'Vinilo', style: 'rgb', rarity: 'rare', desc: 'Disco de vinilo que gira con la etiqueta en RGB.' },
  { id: 'headphones', name: 'Audífonos gamer', style: 'rgb', rarity: 'rare', desc: 'Audífonos con aros de luz RGB y ondas de sonido.' },
  { id: 'infinity', name: 'Infinito', style: 'rgb', rarity: 'rare', desc: 'Un lazo infinito con una luz que lo recorre.' },
  { id: 'energy_sword', name: 'Espada de energía', style: 'rgb', rarity: 'rare', desc: 'Empuñadura metálica con una hoja de luz que zumba.' },
  { id: 'gamepad', name: 'Control gamer', style: 'rgb', rarity: 'epic', desc: 'Control de videojuegos con botones y palancas RGB.' },
  { id: 'lava_lamp', name: 'Lámpara de lava', style: 'rgb', rarity: 'epic', desc: 'Burbujas de color que suben y bajan dentro de la lámpara.' },
  { id: 'crystal_ball', name: 'Bola de cristal', style: 'rgb', rarity: 'epic', desc: 'Una esfera de cristal con energía de colores en su interior.' },
  { id: 'skull', name: 'Calavera neón', style: 'rgb', rarity: 'epic', desc: 'Calavera brillante con ojos de fuego RGB.' },
  { id: 'atom', name: 'Átomo', style: 'rgb', rarity: 'legendary', desc: 'Núcleo brillante con electrones que orbitan a toda velocidad.' },
  { id: 'hologram_globe', name: 'Globo holográfico', style: 'rgb', rarity: 'legendary', desc: 'Un mundo de hologramas con satélite y anillo de escaneo.' },
  // ── Ampliación: fichas normales (materiales realistas, sin luz propia) ──
  { id: 'top_hat', name: 'Sombrero de copa', style: 'normal', rarity: 'rare', desc: 'Elegante sombrero de fieltro con cinta roja y hebilla dorada.' },
  { id: 'chess_king', name: 'Rey de ajedrez', style: 'normal', rarity: 'rare', desc: 'Pieza de ajedrez de madera pulida con corona y cruz.' },
  { id: 'coin_stack', name: 'Monedas de oro', style: 'normal', rarity: 'rare', desc: 'Pila de monedas de oro con bordes grabados.' },
  { id: 'piggy_bank', name: 'Alcancía', style: 'normal', rarity: 'rare', desc: 'Un cochinito de cerámica brillante para ahorrar.' },
  { id: 'cactus', name: 'Cactus', style: 'normal', rarity: 'rare', desc: 'Un cactus con flor y espinas, muy del desierto.' },
  { id: 'sailboat', name: 'Velero', style: 'normal', rarity: 'epic', desc: 'Velero de madera con velas de tela que ondean.' },
  { id: 'lighthouse', name: 'Faro', style: 'normal', rarity: 'epic', desc: 'Faro rayado con una luz que gira sobre el mar.' },
  { id: 'trophy', name: 'Trofeo', style: 'normal', rarity: 'epic', desc: 'Copa de campeón de oro sobre una base de mármol.' },
  { id: 'locomotive', name: 'Locomotora', style: 'normal', rarity: 'epic', desc: 'Tren de vapor con chimenea que echa humo.' },
  { id: 'burger', name: 'Hamburguesa', style: 'normal', rarity: 'epic', desc: 'Pan con ajonjolí, carne, queso, jitomate y lechuga.' },
  { id: 'castle', name: 'Castillo', style: 'normal', rarity: 'legendary', desc: 'Castillo de piedra con torres, almenas y banderas al viento.' },
  { id: 'hot_air_balloon', name: 'Globo aerostático', style: 'normal', rarity: 'legendary', desc: 'Globo de colores con canasta de mimbre y llama de quemador.' },
] as const;
export const PIECES = [...FREE_PIECES, ...PREMIUM_PIECES] as const;
export type FreePieceId = (typeof FREE_PIECES)[number]['id'];
export type PremiumPieceId = (typeof PREMIUM_PIECES)[number]['id'];
export type PieceId = FreePieceId | PremiumPieceId;

export const isPremiumPiece = (id: string): id is PremiumPieceId => PREMIUM_PIECES.some((p) => p.id === id);
/** `rgb` = luz propia que cambia de color (se puede elegir el matiz); `normal` = materiales realistas, sin luz propia ni selector de color. Las gratuitas (.glb) son normales. */
export const pieceStyle = (id: string): 'rgb' | 'normal' => PREMIUM_PIECES.find((p) => p.id === id)?.style ?? 'normal';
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
