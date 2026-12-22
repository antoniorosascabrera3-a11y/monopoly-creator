import { supabase } from './supabase';
export interface SavedToken { name: string; token: string; color: string }
export const PRESET_TOKENS = ['🎩', '🚗', '🐶', '🚢', '👢', '🎲', '🐱', '🚀', '👑', '🍕', '⚽', '🦄'];
export const MAX_PLAYERS = 8;
export const PRESET_COLORS = ['#e11d48', '#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#0891b2', '#db2777', '#475569', '#ea580c', '#65a30d', '#f2b705', '#cfd6df', '#39ff88'];

export async function loadTokens(uid: string): Promise<SavedToken[]> {
  const { data } = await supabase.from('token_sets').select('tokens').eq('owner', uid).maybeSingle();
  return Array.isArray(data?.tokens) ? (data!.tokens as SavedToken[]) : [];
}
export async function saveTokens(uid: string, tokens: SavedToken[]) {
  const { error } = await supabase.from('token_sets').upsert({ owner: uid, tokens, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}
