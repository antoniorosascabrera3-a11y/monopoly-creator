import { createClient } from 'npm:@supabase/supabase-js@2';

export const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
export class Fail extends Error { constructor(m: string, public status = 400) { super(m); } }
export const must = (c: unknown, m: string, status = 400) => { if (!c) throw new Fail(m, status); };
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
