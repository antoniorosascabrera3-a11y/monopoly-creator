import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import type { Config, GameState } from '@engine/index.ts';

export interface Room { max_players?: number; id: string; code: string; host: string; name?: string | null; is_public?: boolean; ranked?: boolean; mode?: string; bots?: unknown[]; next_room?: string | null; status: 'lobby' | 'playing' | 'finished'; config: Config }
/** `token_set`: false = la ficha se le asignó sola al entrar; true = la eligió él mismo (undefined: falta la migración, se trata como elegida). */
export interface RP { room_id: string; user_id: string; name: string; token: string; color: string; joined_at: string; token_set?: boolean }

export function useRoom(roomId: string, uid: string) {
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<RP[]>([]);
  const [gs, setGs] = useState<{ state: GameState; version: number } | null>(null);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [connected, setConnected] = useState(true);
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    const [r, p, g] = await Promise.all([
      supabase.from('rooms').select('*').eq('id', roomId).maybeSingle(),
      supabase.from('room_players').select('*').eq('room_id', roomId).order('joined_at'),
      supabase.from('game_states').select('state, version').eq('room_id', roomId).maybeSingle(),
    ]);
    if (r.error || p.error) { setConnected(false); return; }
    setConnected(true);
    if (!r.data) { setMissing(true); return; }
    setRoom(r.data as Room); setPlayers((p.data ?? []) as RP[]);
    if (g.data) setGs((prev) => (prev && prev.version >= g.data!.version ? prev : (g.data as { state: GameState; version: number })));
  }, [roomId]);

  useEffect(() => {
    load();
    const ch = supabase.channel(`room:${roomId}`, { config: { presence: { key: uid } } });
    for (const table of ['rooms', 'room_players', 'game_states']) {
      const filter = table === 'rooms' ? `id=eq.${roomId}` : `room_id=eq.${roomId}`;
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter }, () => load());
    }
    ch.on('presence', { event: 'sync' }, () => setOnline(new Set(Object.keys(ch.presenceState()))));
    ch.subscribe((status) => { if (status === 'SUBSCRIBED') ch.track({ at: Date.now() }); });
    const poll = setInterval(load, 5000);              // red de seguridad si falla el tiempo real
    // Latido: avisa al servidor que alguien sigue en la sala (sirve para cerrar partidas abandonadas y mostrar quién está conectado).
    // Es una llamada directa a la base (no gasta invocaciones de la Edge Function). Si la migración aún no está aplicada, se deja de intentar.
    let beating = true;
    const beat = () => { if (!beating) return; supabase.rpc('touch_room', { p_room: roomId }).then(({ error }) => { if (error) { console.warn('latido de sala:', error.message); if (/PGRST202|42883|schema cache|could not find/i.test(`${error.code} ${error.message}`)) beating = false; } }); };
    beat(); const hb = setInterval(beat, 30000);
    const vis = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('online', load);
    return () => { clearInterval(poll); clearInterval(hb); beating = false; document.removeEventListener('visibilitychange', vis); window.removeEventListener('online', load); supabase.removeChannel(ch); };
  }, [roomId, uid, load]);

  return { room, players, gs, online, connected, missing, reload: load };
}
