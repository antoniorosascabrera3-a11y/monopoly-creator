import { supabase, SUPABASE_URL, API_KEY } from './supabase';
import type { Action } from '@engine/index.ts';
import { setServerNow } from './clock';

export async function api<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  let res: Response; const t0 = Date.now();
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
  if (typeof j.now === 'number') setServerNow(j.now, t0, Date.now());
  if (!res.ok) throw new Error(j.error || `Error del servidor (${res.status})`);
  return j as T;
}

export const sendAction = (roomId: string, action: Action, actionId = crypto.randomUUID()) =>
  api({ op: 'action', roomId, actionId, action });
