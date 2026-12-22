import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { RETIRED_ITEMS, SHOP, shopItem } from '@engine/index.ts';
import { freshDb, newUser } from './helpers/pg';

let db: PGlite; const sql = readFileSync(resolve(__dirname, '../supabase/migrations/20261224000000_retire_old_items.sql'), 'utf8');
beforeAll(async () => { db = await freshDb(); }, 120_000);
afterAll(async () => { await db?.close(); });

describe('retiro de objetos viejos', () => {
  it('los objetos retirados ya no están en la tienda y la lista de la migración coincide con la del motor', () => {
    for (const r of RETIRED_ITEMS) { expect(shopItem(r.id), r.id).toBeUndefined(); expect(SHOP.some((i) => i.id === r.id)).toBe(false); }
    expect(SHOP.some((i) => (i.type as string) === 'tokenColor')).toBe(false);
    const inSql = [...sql.matchAll(/\('([a-z_]+)', (\d+)\)/g)].map((m) => ({ id: m[1], coins: Number(m[2]) }));
    expect(inSql).toEqual(RETIRED_ITEMS.map((r) => ({ id: r.id, coins: r.coins })));
  });
  it('devuelve las monedas de lo que cada jugador había comprado, quita los objetos y limpia lo equipado', async () => {
    const a = await newUser(db), b = await newUser(db);
    await db.query('update public.profiles set coins = 100, equipped = $2::jsonb where id = $1', [a, JSON.stringify({ tokenColor: 'tc_gold', emote: 'em_fire', trail: 'tr_smoke', pieceHue: 'cycle' })]);
    await db.query('update public.profiles set coins = 0, equipped = $2::jsonb where id = $1', [b, JSON.stringify({ emote: 'em_gg' })]);
    for (const it of ['tc_gold', 'tc_neon', 'em_fire', 'av_rocket']) await db.query('insert into public.inventory(user_id, item_id) values ($1, $2)', [a, it]);
    await db.exec(sql);
    const pa = (await db.query<{ coins: number; equipped: Record<string, string> }>('select coins, equipped from public.profiles where id = $1', [a])).rows[0];
    expect(pa.coins).toBe(100 + 500 + 220 + 220); // lo retirado se devuelve; el avatar que sigue a la venta no se toca
    expect(pa.equipped).toEqual({ trail: 'tr_smoke', pieceHue: 'cycle' });
    expect((await db.query<{ item_id: string }>('select item_id from public.inventory where user_id = $1 order by 1', [a])).rows.map((r) => r.item_id)).toEqual(['av_rocket']);
    const pb = (await db.query<{ coins: number; equipped: Record<string, string> }>('select coins, equipped from public.profiles where id = $1', [b])).rows[0];
    expect(pb.coins).toBe(0); expect(pb.equipped).toEqual({ emote: 'em_gg' }); // quien no tenía nada no cambia
  });
  it('es idempotente: ejecutarla otra vez no devuelve nada más', async () => {
    const c = await newUser(db); await db.query('update public.profiles set coins = 10 where id = $1', [c]);
    await db.query('insert into public.inventory(user_id, item_id) values ($1, $2)', [c, 'tc_chrome']);
    await db.exec(sql); await db.exec(sql); await db.exec(sql);
    expect((await db.query<{ coins: number }>('select coins from public.profiles where id = $1', [c])).rows[0].coins).toBe(510);
  });
});
