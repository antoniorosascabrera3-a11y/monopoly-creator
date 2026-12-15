import { supabase, SUPABASE_URL, API_KEY } from './supabase';
import type { Action } from '@engine/index.ts';

export async function api<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}`, apikey: API_KEY },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Sin conexión con el servidor');
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `Error del servidor (${res.status})`);
  return j as T;
}

export const sendAction = (roomId: string, action: Action, actionId = crypto.randomUUID()) =>
  api({ op: 'action', roomId, actionId, action });
