// Sala de espera: lecturas y escrituras de fichas con tolerancia a la columna `room_players.token_set`
// (si todavía no se ejecutó la migración, todo sigue funcionando y las fichas se tratan como elegidas por su dueño).
import { admin, Fail, logServer } from './lib.ts';
import { FREE_PIECE_TOKENS, isPremiumPiece, ownsPiece, pieceOfToken, pieceToken, type Holder } from '../_shared/engine/index.ts';

export type RPRow = { user_id: string; name: string; token: string; color: string; token_set?: boolean | null; joined_at?: string };
export type BotRow = { id: string; name: string; token: string; color: string; level: string };

/** Participantes (humanos y bots) con la ficha que tienen. Si falta la columna `token_set`, se asume que la eligieron ellos. */
export const holdersOf = (list: RPRow[], bots: BotRow[]): Holder[] => [
  ...list.map((m) => ({ id: m.user_id, name: m.name, token: m.token, bot: false, set: m.token_set !== false })),
  ...bots.map((b) => ({ id: b.id, name: b.name, token: b.token, bot: true, set: false })),
];
export const usedTokens = (list: RPRow[], bots: BotRow[], except?: string) => new Set([...list.filter((m) => m.user_id !== except).map((m) => m.token), ...bots.map((b) => b.token)]);
export const usedColors = (list: RPRow[], bots: BotRow[], except?: string) => new Set([...list.filter((m) => m.user_id !== except).map((m) => m.color), ...bots.map((b) => b.color)]);

const missingColumn = (e: { message?: string } | null) => !!e && /token_set|schema cache|column/i.test(e.message ?? '');

export async function insertPlayer(row: Record<string, unknown> & { token_set?: boolean }) {
  let r = await admin.from('room_players').insert(row);
  if (r.error && missingColumn(r.error) && 'token_set' in row) { const { token_set: _ignored, ...rest } = row; r = await admin.from('room_players').insert(rest); }
  return r;
}
export async function updatePlayer(roomId: string, userId: string, patch: Record<string, unknown>) {
  let r = await admin.from('room_players').update(patch).eq('room_id', roomId).eq('user_id', userId);
  if (r.error && missingColumn(r.error) && 'token_set' in patch) { const { token_set: _ignored, ...rest } = patch; r = await admin.from('room_players').update(rest).eq('room_id', roomId).eq('user_id', userId); }
  if (r.error) throw new Fail('No se pudo guardar el cambio');
}

/** Objetos que el jugador compró (los gratuitos no aparecen aquí: no hacen falta para usarlos). */
export async function boughtItems(uid: string): Promise<Set<string>> {
  const { data } = await admin.from('inventory').select('item_id').eq('user_id', uid);
  return new Set((data ?? []).map((r) => r.item_id as string));
}
/** Falla si la ficha es premium y el jugador no la ha comprado. Las gratuitas siempre se pueden usar. */
export async function assertCanUsePiece(uid: string, token: string) {
  const id = pieceOfToken(token); if (!id || !isPremiumPiece(id)) return;
  if (!ownsPiece(await boughtItems(uid), id)) throw new Fail('Esa ficha es premium: cómprala en la tienda con diamantes', 403);
}
/** Ficha 3D favorita del jugador (la última que eligió o la que equipó en la tienda), si es una pieza válida y puede usarla. */
export async function favoriteToken(uid: string): Promise<string | null> {
  try {
    const { data } = await admin.from('profiles').select('equipped').eq('id', uid).maybeSingle();
    const id = (data?.equipped as Record<string, string> | null | undefined)?.piece;
    const t = id ? pieceToken(id) : null; if (!t || !pieceOfToken(t)) return null;
    if (isPremiumPiece(id!) && !ownsPiece(await boughtItems(uid), id!)) return null;
    return t;
  } catch (e) { await logServer('warn', 'favoriteToken', (e as Error).message, { userId: uid }); return null; } // la ficha favorita es opcional: si falla se usa una libre
}
/** Recuerda la última pieza elegida para asignársela al entrar a otra sala. Si falla, no importa. */
export async function rememberPiece(uid: string, token: string) {
  const id = pieceOfToken(token); if (!id) return;
  try {
    const { data } = await admin.from('profiles').select('equipped').eq('id', uid).maybeSingle(); if (!data) return;
    const eq = (data.equipped ?? {}) as Record<string, string>; if (eq.piece === id) return;
    await admin.from('profiles').update({ equipped: { ...eq, piece: id } }).eq('id', uid);
  } catch (e) { await logServer('warn', 'rememberPiece', (e as Error).message, { userId: uid }); } // recordar la pieza es opcional: no debe impedir el cambio
}
export { FREE_PIECE_TOKENS };
