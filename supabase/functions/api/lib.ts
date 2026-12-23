import { createClient } from 'npm:@supabase/supabase-js@2';

export const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
export class Fail extends Error { constructor(m: string, public status = 400) { super(m); } }
export const must = (c: unknown, m: string, status = 400) => { if (!c) throw new Fail(m, status); };
/** Lanza un error esperado con un mensaje para la persona (el nombre `fail` lo reconoce la prueba de traducciones). */
export const fail = (m: string, status = 400): never => { throw new Fail(m, status); };
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));

type Ctx = { roomId?: string; userId?: string };
const recent = new Map<string, number>();

/**
 * Anota un evento del servidor en `server_log` (solo lo lee quien administra la base) y en la consola de la función.
 * Nunca lanza ni retrasa la respuesta. El mismo error repetido se anota como mucho una vez por minuto en cada instancia.
 */
export async function logServer(level: 'info' | 'warn' | 'error', op: string, message: string, ctx: Ctx = {}, detail?: unknown, code?: string) {
  (level === 'error' ? console.error : console.warn)(`[${op}]${code ? ` (${code})` : ''} ${message}`, ctx.roomId ?? '', detail ? JSON.stringify(detail).slice(0, 400) : '');
  const key = `${op}|${code ?? ''}|${message.slice(0, 80)}|${ctx.roomId ?? ''}`; const now = Date.now();
  if ((recent.get(key) ?? 0) > now - 60_000) return;
  recent.set(key, now); if (recent.size > 500) recent.clear();
  try {
    const { error } = await admin.from('server_log').insert({ level, op, room_id: ctx.roomId ?? null, user_id: ctx.userId ?? null, code: code ?? null, message: message.slice(0, 500), detail: detail ?? null });
    if (error) console.error('[server_log] no se pudo anotar:', error.message);
  } catch (e) { console.error('[server_log] no disponible:', (e as Error).message); }
}

type DbErr = { message?: string; code?: string; details?: string; hint?: string };
const MISSING_FN = (e: DbErr) => e.code === 'PGRST202' || e.code === '42883' || /could not find the function|schema cache/i.test(e.message ?? '');

/** Un fallo de base de datos: se anota con todo su detalle y a la persona le llega un mensaje claro (nunca datos internos). */
export async function dbError(op: string, error: DbErr, friendly: string, ctx: Ctx = {}, status = 503): Promise<Fail> {
  await logServer('error', op, error.message ?? 'Error de base de datos', ctx, { details: error.details, hint: error.hint }, error.code);
  if (MISSING_FN(error)) return new Fail('Falta actualizar la base de datos del servidor (migración 20261226). Avisa al administrador.', 503);
  return new Fail(friendly, status);
}

/** Llama a una función SQL (RPC) como administrador. Si la base responde con error, lo anota y lanza uno claro. */
export async function rpc<T = Record<string, unknown>>(fn: string, args: Record<string, unknown>, op: string, friendly: string, ctx: Ctx = {}): Promise<T> {
  const { data, error } = await admin.rpc(fn, args);
  if (error) throw await dbError(op, error, friendly, ctx);
  return data as T;
}

/** UUID determinista a partir de un texto (así dos ejecuciones del mismo paso producen el mismo identificador y una de ellas se descarta). */
export async function uuidFrom(seed: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed)));
  h[6] = (h[6] & 0x0f) | 0x50; h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}
