// Ayudantes de las pruebas de integración REALES: PostgreSQL + PostgREST + Edge Functions (Deno) + gateway/auth de scripts/stack.
// Se cargan de forma perezosa: con `npm test` (sin TONOPOLY_INT=1) estos archivos nunca arrancan nada ni tocan el stack.
import { randomUUID } from 'node:crypto';
import type { StackHandle, StartStackOptions } from '../../../scripts/stack/stack.mjs';

export type { StackHandle, StartStackOptions };
export const INT_ENABLED = process.env.TONOPOLY_INT === '1';
/** Árbol de código «antes» (commit 23974b1, sin correcciones). Se crea con `git worktree add /home/claude/work/baseline 23974b1`. */
export const BASELINE_DIR = process.env.BASELINE_DIR ?? '/home/claude/work/baseline';
export const REPO_DIR = process.env.IMPERIO_DIR ?? process.cwd();

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Arranca un stack aislado con las funciones y migraciones de `tree` (carpeta raíz de un árbol del proyecto). */
export async function bootStack(tree: string, opts: StartStackOptions = {}): Promise<StackHandle> {
  const { startStack } = await import('../../../scripts/stack/stack.mjs');
  return startStack({ functionsDir: `${tree}/supabase/functions`, migrationsDir: `${tree}/supabase/migrations`, env: { SITE_URL: 'https://example.test' }, ...opts });
}

export async function waitFor<T>(fn: () => T | Promise<T>, opts?: { timeout?: number; interval?: number; message?: string }): Promise<NonNullable<T>> {
  const { waitFor: wf } = await import('../../../scripts/stack/stack.mjs');
  return wf(fn, opts);
}

export interface TestUser { id: string; token: string; refresh: string; name: string; email?: string }
export interface ApiResult { status: number; ok: boolean; body: Record<string, any>; ms: number; at: number }

/** Alta REAL contra el emulador de GoTrue: usuario anónimo (sin email) o con correo y contraseña, igual que usa la aplicación. */
export async function createUser(stack: StackHandle, name: string, creds?: { email: string; password: string }): Promise<TestUser> {
  const res = await fetch(`${stack.url}/auth/v1/signup`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: stack.anonKey }, body: JSON.stringify(creds ?? {}) });
  const body = (await res.json()) as Record<string, any>;
  if (!res.ok) throw new Error(`signup ${res.status}: ${JSON.stringify(body)}`);
  return { id: body.user.id, token: body.access_token, refresh: body.refresh_token, name, email: creds?.email };
}

/** POST a la Edge Function `api` por el gateway, como hace `src/lib/api.ts`. No lanza: devuelve estado HTTP y cuerpo tal cual. */
export async function callApi(stack: StackHandle, user: TestUser | { token: string }, body: Record<string, unknown>): Promise<ApiResult> {
  const at = Date.now();
  const res = await fetch(`${stack.url}/functions/v1/api`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: stack.anonKey, authorization: `Bearer ${user.token}` }, body: JSON.stringify(body) });
  const text = await res.text();
  let parsed: Record<string, any>;
  try { parsed = JSON.parse(text) as Record<string, any>; } catch { parsed = { raw: text }; }
  return { status: res.status, ok: res.ok, body: parsed, ms: Date.now() - at, at };
}

/** Igual que callApi pero lanza si la respuesta no es 2xx (para pasos de preparación que deben funcionar). */
export async function api(stack: StackHandle, user: TestUser, body: Record<string, unknown>): Promise<Record<string, any>> {
  const r = await callApi(stack, user, body);
  if (!r.ok) throw new Error(`api ${String(body.op)} → HTTP ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
}

export const uuid = () => randomUUID();

// ───────── Lectura directa de la base (rol postgres): comprobamos lo que de verdad quedó guardado, no lo que dice la API ─────────
export interface BotRow { id: string; name: string; token: string; color: string; level: string }
export interface RoomRow { id: string; code: string; host: string; status: string; bots: BotRow[]; config: Record<string, any>; max_players: number; [k: string]: unknown }
export async function roomRow(stack: StackHandle, roomId: string): Promise<RoomRow | undefined> {
  return (await stack.sql<RoomRow>('select * from public.rooms where id = $1', [roomId])).rows[0];
}
export async function gameRow(stack: StackHandle, roomId: string): Promise<{ state: Record<string, any>; version: number } | undefined> {
  return (await stack.sql<{ state: Record<string, any>; version: number }>('select state, version from public.game_states where room_id = $1', [roomId])).rows[0];
}
/** Quién debe actuar ahora (misma regla que `actorOf` del motor). */
export function actorOf(s: Record<string, any>): string | undefined {
  if (s.phase === 'auction' && s.auction) return s.auction.active[s.auction.idx];
  if (s.phase === 'debt' && s.debt) return s.debt.payer;
  return s.players?.[s.turn]?.id;
}
/** Fragmentos del log de PostgreSQL desde `from`: solo ERROR / STATEMENT / DETAIL / CONTEXT / HINT (lo demás es ruido de arranque). */
export function pgErrors(stack: StackHandle, from: number): string[] {
  return stack.readLog('postgres', from).split('\n').filter((l) => /\b(ERROR|STATEMENT|DETAIL|CONTEXT|HINT|FATAL|PANIC):/.test(l)).map((l) => l.trim());
}
