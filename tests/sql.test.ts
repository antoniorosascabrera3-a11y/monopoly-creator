import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDb, newUser } from './helpers/pg';

let db: PGlite;
beforeAll(async () => { db = await freshDb(); }, 120_000);
afterAll(async () => { await db?.close(); });

const bal = async (id: string) => (await db.query<{ diamonds: number; coins: number }>('select diamonds, coins from public.profiles where id = $1', [id])).rows[0];
const grant = async (id: string, n: number, reason: string, ref = '') => (await db.query<{ g: boolean }>('select public.grant_diamonds($1, $2, $3, $4) as g', [id, n, reason, ref])).rows[0].g;
const buyD = async (id: string, item: string, price: number) => (await db.query<{ b: boolean }>('select public.buy_item_diamonds($1, $2, $3) as b', [id, item, price])).rows[0].b;
const buyC = async (id: string, item: string, price: number) => (await db.query<{ b: boolean }>('select public.buy_item($1, $2, $3) as b', [id, item, price])).rows[0].b;
const owns = async (id: string, item: string) => (await db.query('select 1 from public.inventory where user_id = $1 and item_id = $2', [id, item])).rows.length === 1;

describe('migraciones', () => {
  it('todas las migraciones se aplican en orden sobre una base vacía y existe la columna de diamantes', async () => {
    const c = await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name in ('diamonds', 'coins')");
    expect(c.rows.map((r) => (r as { column_name: string }).column_name).sort()).toEqual(['coins', 'diamonds']);
    const t = await db.query("select to_regclass('public.diamond_ledger') as t"); expect((t.rows[0] as { t: string | null }).t).not.toBeNull();
    const f = await db.query("select 1 from information_schema.columns where table_name = 'room_players' and column_name = 'token_set'"); expect(f.rows).toHaveLength(1);
  });
  it('se pueden volver a ejecutar sin errores (idempotentes)', async () => {
    const { readdirSync, readFileSync } = await import('node:fs'); const { resolve } = await import('node:path');
    const dir = resolve(__dirname, '../supabase/migrations');
    for (const f of readdirSync(dir).filter((x) => /(diamonds|room_piece_flag)\.sql$/.test(x))) await db.exec(readFileSync(resolve(dir, f), 'utf8'));
  });
});

describe('diamantes: ganar', () => {
  it('otorga una sola vez por (jugador, motivo, referencia) y deja el movimiento en el libro', async () => {
    const u = await newUser(db);
    expect(await grant(u, 7, 'partida', 'sala-1')).toBe(true);
    expect(await grant(u, 7, 'partida', 'sala-1')).toBe(false); // misma partida: no paga dos veces
    expect((await bal(u)).diamonds).toBe(7);
    expect(await grant(u, 3, 'partida', 'sala-2')).toBe(true); expect((await bal(u)).diamonds).toBe(10);
    const led = (await db.query<{ delta: number; balance_after: number; reason: string }>('select delta, balance_after, reason from public.diamond_ledger where user_id = $1 order by id', [u])).rows;
    expect(led.map((r) => [r.delta, r.balance_after])).toEqual([[7, 7], [3, 10]]);
  });
  it('rechaza cantidades inválidas y perfiles inexistentes sin dejar basura', async () => {
    const u = await newUser(db);
    expect(await grant(u, 0, 'x', 'a')).toBe(false); expect(await grant(u, -5, 'x', 'a')).toBe(false);
    const ghost = (await db.query<{ id: string }>('insert into auth.users(email) values ($1) returning id', ['fantasma@x.test'])).rows[0].id; // usuario sin perfil
    expect(await grant(ghost, 5, 'x', 'a')).toBe(false);
    expect((await db.query('select 1 from public.diamond_ledger where user_id = $1', [ghost])).rows).toHaveLength(0);
    expect((await bal(u)).diamonds).toBe(0);
  });
  it('los regalos del staff con referencias distintas se suman', async () => {
    const u = await newUser(db);
    expect(await grant(u, 100, 'staff', 'uuid-1')).toBe(true); expect(await grant(u, 100, 'staff', 'uuid-2')).toBe(true);
    expect((await bal(u)).diamonds).toBe(200);
  });
  it('el saldo nunca puede quedar negativo (restricción de la tabla)', async () => {
    const u = await newUser(db);
    await expect(db.query('update public.profiles set diamonds = -1 where id = $1', [u])).rejects.toThrow();
  });
});

describe('diamantes: comprar', () => {
  it('cobra el precio, entrega el objeto y deja el movimiento negativo', async () => {
    const u = await newUser(db); await grant(u, 700, 'staff', 'a');
    expect(await buyD(u, 'pc_crown', 600)).toBe(true);
    expect((await bal(u)).diamonds).toBe(100); expect(await owns(u, 'pc_crown')).toBe(true);
    const led = (await db.query<{ delta: number; balance_after: number; reason: string; ref: string }>("select delta, balance_after, reason, ref from public.diamond_ledger where user_id = $1 and reason = 'compra'", [u])).rows;
    expect(led).toEqual([{ delta: -600, balance_after: 100, reason: 'compra', ref: 'pc_crown' }]);
  });
  it('sin saldo suficiente no cobra ni entrega nada', async () => {
    const u = await newUser(db); await grant(u, 99, 'staff', 'a');
    expect(await buyD(u, 'tr_smoke', 100)).toBe(false);
    expect((await bal(u)).diamonds).toBe(99); expect(await owns(u, 'tr_smoke')).toBe(false);
  });
  it('no se puede comprar dos veces lo mismo: la segunda no cobra', async () => {
    const u = await newUser(db); await grant(u, 1000, 'staff', 'a');
    expect(await buyD(u, 'tr_fire', 600)).toBe(true); expect(await buyD(u, 'tr_fire', 600)).toBe(false);
    expect((await bal(u)).diamonds).toBe(400);
  });
  it('dos compras simultáneas del mismo objeto cobran una sola vez', async () => {
    const u = await newUser(db); await grant(u, 2000, 'staff', 'a');
    const r = await Promise.all([buyD(u, 'rs_trap', 600), buyD(u, 'rs_trap', 600), buyD(u, 'rs_trap', 600)]);
    expect(r.filter(Boolean)).toHaveLength(1); expect((await bal(u)).diamonds).toBe(1400);
  });
  it('precio 0 o negativo se rechaza (nada es gratis por esta vía)', async () => {
    const u = await newUser(db); await grant(u, 50, 'staff', 'a');
    expect(await buyD(u, 'pc_ufo', 0)).toBe(false); expect(await buyD(u, 'pc_ufo', -10)).toBe(false); expect(await owns(u, 'pc_ufo')).toBe(false);
  });
});

describe('monedas: compra endurecida', () => {
  it('cobra una vez y no cobra de nuevo por el mismo objeto', async () => {
    const u = await newUser(db); await db.query('update public.profiles set coins = 1000 where id = $1', [u]);
    expect(await buyC(u, 'fr_gold', 220)).toBe(true); expect(await buyC(u, 'fr_gold', 220)).toBe(false);
    expect((await bal(u)).coins).toBe(780);
  });
  it('sin monedas suficientes no entrega el objeto', async () => {
    const u = await newUser(db); await db.query('update public.profiles set coins = 10 where id = $1', [u]);
    expect(await buyC(u, 'fr_gold', 220)).toBe(false); expect(await owns(u, 'fr_gold')).toBe(false); expect((await bal(u)).coins).toBe(10);
  });
  it('dos compras simultáneas con monedas para dos objetos y saldo de uno solo: gana una', async () => {
    const u = await newUser(db); await db.query('update public.profiles set coins = 250 where id = $1', [u]);
    const r = await Promise.all([buyC(u, 'fr_blue', 220), buyC(u, 'fr_violet', 220)]);
    expect(r.filter(Boolean)).toHaveLength(1); expect((await bal(u)).coins).toBe(30);
  });
});

describe('seguridad de las funciones', () => {
  it('los jugadores (rol authenticated) no pueden llamar a las funciones de diamantes ni de compra', async () => {
    const u = await newUser(db);
    for (const q of [`select public.grant_diamonds('${u}', 999, 'hack', '')`, `select public.buy_item_diamonds('${u}', 'pc_crown', 1)`, `select public.buy_item('${u}', 'fr_gold', 1)`]) {
      await db.exec('set role authenticated'); let err: unknown = null;
      try { await db.query(q); } catch (e) { err = e; } finally { await db.exec('reset role'); }
      expect(err, q).not.toBeNull();
    }
    expect((await bal(u)).diamonds).toBe(0);
  });
  it('un jugador no puede escribir su saldo, su inventario ni el libro desde el cliente (RLS y permisos)', async () => {
    const u = await newUser(db); await db.query("select set_config('request.jwt.claim.sub', $1, false)", [u]);
    const attempts = [`update public.profiles set diamonds = 99999, coins = 99999 where id = '${u}'`, `insert into public.inventory(user_id, item_id) values ('${u}', 'pc_crown')`,
      `insert into public.diamond_ledger(user_id, delta, reason, ref) values ('${u}', 500, 'hack', '1')`, `delete from public.inventory where user_id = '${u}'`];
    for (const q of attempts) {
      await db.exec('set role authenticated'); let denied = false;
      try { const r = await db.query(q); denied = (r.affectedRows ?? 0) === 0; } catch { denied = true; } finally { await db.exec('reset role'); }
      expect(denied, q).toBe(true);
    }
    const b = await bal(u); expect(b.diamonds).toBe(0); expect(b.coins).toBe(0); expect(await owns(u, 'pc_crown')).toBe(false);
  });
  it('cada jugador solo ve su propio libro de diamantes', async () => {
    const a = await newUser(db), b = await newUser(db); await grant(a, 5, 'staff', 'x'); await grant(b, 9, 'staff', 'y');
    await db.exec('grant select on public.diamond_ledger to authenticated'); // Supabase ya lo concede; aquí aseguramos el permiso base para probar la política
    await db.exec('set role authenticated'); await db.query("select set_config('request.jwt.claim.sub', $1, false)", [a]);
    const rows = (await db.query<{ user_id: string }>('select user_id from public.diamond_ledger')).rows; await db.exec('reset role');
    expect(rows.length).toBeGreaterThan(0); expect(rows.every((r) => r.user_id === a)).toBe(true);
  });
});
