import { supabase, SUPABASE_URL, API_KEY } from './supabase';
import type { Action } from '@engine/index.ts';
import { setServerNow } from './clock';
import { t } from '../lib/i18n';

/**
 * Operaciones que se pueden repetir sin riesgo si la red falla a medias: o bien no cambian nada (`tick`), o llevan un identificador
 * (`actionId`, `reqId`) con el que el servidor reconoce el reintento, o dejan el mismo resultado al repetirse.
 */
const SAFE_TO_RETRY = new Set(['action', 'tick', 'addBot', 'removeBot', 'clearBots', 'setBot', 'setBotReplace', 'setPlayer']);
const RETRY_STATUS = new Set([502, 503, 504, 546]); // el servidor no llegó a procesar la petición (arranque en frío, saturación)
const RETRY_WAIT_MS = [450, 1300];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function api<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const retry = SAFE_TO_RETRY.has(String(body.op));
  // El identificador de la solicitud permite que un reintento no cree un segundo bot.
  const payload = body.op === 'addBot' && !body.reqId ? { ...body, reqId: crypto.randomUUID() } : body;
  for (let attempt = 0; ; attempt++) {
    const { data } = await supabase.auth.getSession();
    let res: Response | null = null; const t0 = Date.now();
    try {
      res = await fetch(`${SUPABASE_URL}/functions/v1/api`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}`, apikey: API_KEY },
        body: JSON.stringify(payload),
      });
    } catch (e) {
      if (retry && attempt < RETRY_WAIT_MS.length) { await wait(RETRY_WAIT_MS[attempt]); continue; }
      console.warn('api: sin conexión con el servidor', payload.op, (e as Error).message);
      throw new Error(t('Sin conexión con el servidor'));
    }
    if (retry && RETRY_STATUS.has(res.status) && attempt < RETRY_WAIT_MS.length) { await wait(RETRY_WAIT_MS[attempt]); continue; }
    const j = await res.json().catch(() => ({}));
    if (typeof j.now === 'number') setServerNow(j.now, t0, Date.now());
    if (!res.ok) throw new Error(j.error || t('Error del servidor ({status})', { status: res.status }));
    return j as T;
  }
}

export const sendAction = (roomId: string, action: Action, actionId = crypto.randomUUID()) =>
  api({ op: 'action', roomId, actionId, action });
