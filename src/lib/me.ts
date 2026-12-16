import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { api } from './api';
import { shopItem } from '@engine/index.ts';

export interface Profile {
  id: string; username: string | null; avatar: string; frame: string; title: string; equipped: Record<string, string>;
  xp: number; coins: number; diamonds?: number; rating: number; peak_rating: number; games: number; wins: number; ranked_games: number; ranked_wins: number;
  streak: number; best_streak: number; totals: Record<string, number>; created_at: string;
  /** Rol visual (solo lectura; lo define Supabase). No afecta al rango competitivo. */
  display_role?: 'player' | 'admin' | null; name_color?: string | null;
}
export interface MissionRow { mission_id: string; period_key: string; progress: number; target: number; claimed: boolean }
export interface MeData {
  profile: Profile; missions: MissionRow[]; achievements: { achievement_id: string; unlocked_at: string }[]; inventory: string[];
  season: { id: number; starts_at?: string; ends_at?: string }; seasonHistory: { season: number; final_rating: number; rank_id: string; wins: number; games: number }[];
  seasonRewards: { season: number; rank: string; coins: number; diamonds?: number }[];
}
export const loadMe = () => api<MeData>({ op: 'me' });

/** Datos públicos de otros jugadores (nombre, avatar, marco, rango…) a través de la función segura get_profiles. */
export interface PubProfile { id: string; username: string; avatar: string; frame: string; title: string; rating: number; level_xp: number; streak: number; equipped: Record<string, string>; online: boolean; display_role?: 'player' | 'admin' | null; name_color?: string | null }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cache = new Map<string, { at: number; p: PubProfile }>();
export function usePublicProfiles(ids: string[]) {
  const [map, setMap] = useState<Record<string, PubProfile>>({});
  const key = [...new Set(ids)].sort().join(',');
  useEffect(() => {
    const want = (key ? key.split(',') : []).filter((id) => UUID.test(id)); if (!want.length) return;
    const fresh = want.filter((id) => !cache.has(id) || Date.now() - cache.get(id)!.at > 60000);
    const apply = () => setMap(Object.fromEntries(want.flatMap((id) => (cache.has(id) ? [[id, cache.get(id)!.p]] : []))));
    apply();
    if (!fresh.length) return;
    let live = true;
    supabase.rpc('get_profiles', { ids: fresh }).then(({ data }) => { for (const p of (data ?? []) as PubProfile[]) cache.set(p.id, { at: Date.now(), p }); if (live) apply(); });
    return () => { live = false; };
  }, [key]);
  return map;
}
export const itemValue = (id: string | undefined, def = '') => shopItem(id ?? '')?.value ?? def;
