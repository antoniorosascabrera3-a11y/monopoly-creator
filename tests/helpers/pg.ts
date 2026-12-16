// Base de datos Postgres REAL (PGlite, en memoria) con las migraciones de supabase/migrations aplicadas en orden.
// Sirve para probar el SQL (funciones, restricciones, idempotencia) sin Supabase. Reemplaza lo que Supabase da por defecto
// (roles, esquema auth, publicación de Realtime) con versiones mínimas.
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const PREAMBLE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text) $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role; -- igual que Supabase: lo que protege es RLS, los revoke y las políticas
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  create publication supabase_realtime;
`;

export async function freshDb() {
  const db = new PGlite();
  await db.exec(PREAMBLE);
  const dir = resolve(__dirname, '../../supabase/migrations');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    try { await db.exec(readFileSync(resolve(dir, f), 'utf8')); } catch (e) { throw new Error(`Falló la migración ${f}: ${(e as Error).message}`); }
  }
  return db;
}
export async function newUser(db: PGlite, name = 'tester') {
  const id = (await db.query<{ id: string }>(`insert into auth.users(email) values ($1) returning id`, [`${name}-${Math.random()}@x.test`])).rows[0].id;
  await db.query(`insert into public.profiles(id, name, username) values ($1, $2, $2)`, [id, `${name}${Math.floor(Math.random() * 1e6)}`]);
  return id;
}
