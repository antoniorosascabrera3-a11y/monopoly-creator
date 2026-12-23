import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDb, newUser } from './helpers/pg';

let db: PGlite;
beforeAll(async () => { db = await freshDb(); }, 120_000);
afterAll(async () => { await db?.close(); });

let n = 0;
/** Crea un pago pendiente como lo haría el servidor al abrir la sesión de Checkout. */
async function pending(user: string, diamonds = 800, amount = 12900, currency = 'mxn') {
  const ref = `cs_live_${(++n).toString().padStart(12, '0')}`;
  await db.query('insert into public.payments(user_id, provider_ref, pack_id, diamonds, amount, currency) values ($1, $2, $3, $4, $5, $6)', [user, ref, 'dp_700', diamonds, amount, currency]);
  return ref;
}
const apply = async (ref: string, pi: string | null = 'pi_' + ref, amount: number | null = 12900, cur: string | null = 'mxn') => (await db.query<{ r: string }>('select public.apply_payment($1, $2, $3, $4) as r', [ref, pi, amount, cur])).rows[0].r;
const close = async (ref: string, st: string) => (await db.query<{ r: boolean }>('select public.close_payment($1, $2) as r', [ref, st])).rows[0].r;
const reverse = async (pi: string, refunded: number, total: number, dispute = false) => (await db.query<{ r: number }>('select public.reverse_payment($1, $2, $3, $4) as r', [pi, refunded, total, dispute])).rows[0].r;
const restore = async (pi: string) => (await db.query<{ r: number }>('select public.restore_payment($1) as r', [pi])).rows[0].r;
const diamonds = async (u: string) => (await db.query<{ diamonds: number }>('select diamonds from public.profiles where id = $1', [u])).rows[0].diamonds;
const pay = async (ref: string) => (await db.query<{ status: string; reversed_diamonds: number; shortfall: number; payment_intent: string | null; note: string | null }>('select status, reversed_diamonds, shortfall, payment_intent, note from public.payments where provider_ref = $1', [ref])).rows[0];
const ledger = async (u: string) => (await db.query<{ delta: number; reason: string; balance_after: number }>('select delta, reason, balance_after from public.diamond_ledger where user_id = $1 order by id', [u])).rows;

describe('pagos: acreditar', () => {
  it('acredita los diamantes una sola vez aunque el aviso llegue repetido o por dos caminos', async () => {
    const u = await newUser(db); const ref = await pending(u);
    expect(await apply(ref)).toBe('credited'); expect(await diamonds(u)).toBe(800);
    expect(await apply(ref)).toBe('already'); expect(await apply(ref)).toBe('already'); expect(await diamonds(u)).toBe(800);
    expect(await ledger(u)).toEqual([{ delta: 800, reason: 'compra_dinero', balance_after: 800 }]);
    const p = await pay(ref); expect(p.status).toBe('paid'); expect(p.payment_intent).toBe('pi_' + ref);
  });
  it('dos acreditaciones simultáneas (webhook + verificación al volver) no duplican', async () => {
    const u = await newUser(db); const ref = await pending(u, 300, 5900);
    const rs = await Promise.all([apply(ref, 'pi_a', 5900), apply(ref, 'pi_a', 5900), apply(ref, 'pi_a', 5900)]);
    expect(rs.filter((x) => x === 'credited')).toHaveLength(1); expect(await diamonds(u)).toBe(300);
  });
  it('una sesión desconocida no acredita nada', async () => { expect(await apply('cs_test_inexistente0000')).toBe('unknown'); });
  it('si Stripe cobró un importe o moneda distintos, NO acredita y lo deja anotado', async () => {
    const u = await newUser(db);
    const a = await pending(u); expect(await apply(a, 'pi_x', 100, 'mxn')).toBe('mismatch');
    const b = await pending(u); expect(await apply(b, 'pi_y', 12900, 'usd')).toBe('mismatch');
    expect(await diamonds(u)).toBe(0); const p = await pay(a); expect(p.status).toBe('pending'); expect(p.note).toMatch(/importe distinto/);
  });
  it('un pago diferido: queda pendiente, se puede cerrar como fallido y un pago cobrado después sí se acredita', async () => {
    const u = await newUser(db);
    const a = await pending(u); expect(await close(a, 'failed')).toBe(true); expect((await pay(a)).status).toBe('failed');
    expect(await apply(a)).toBe('credited'); expect((await pay(a)).status).toBe('paid'); expect(await diamonds(u)).toBe(800);
  });
  it('close_payment solo cierra pagos pendientes y solo con estados válidos', async () => {
    const u = await newUser(db); const a = await pending(u); await apply(a);
    expect(await close(a, 'expired')).toBe(false); expect((await pay(a)).status).toBe('paid');
    const b = await pending(u); expect(await close(b, 'paid')).toBe(false); expect(await close(b, 'expired')).toBe(true); expect(await close(b, 'expired')).toBe(false);
  });
  it('si el perfil no existe no se acredita ni se marca como pagado (Stripe reintentará)', async () => {
    const ghost = (await db.query<{ id: string }>('insert into auth.users(email) values ($1) returning id', ['fantasma-pago@x.test'])).rows[0].id;
    const ref = await pending(ghost);
    await expect(apply(ref)).rejects.toThrow(/no se pudo acreditar/); expect((await pay(ref)).status).toBe('pending');
  });
  it('una cuenta borrada conserva el registro contable y ya no se le acredita', async () => {
    const u = await newUser(db); const ref = await pending(u);
    await db.query('delete from public.profiles where id = $1', [u]); await db.query('delete from auth.users where id = $1', [u]);
    expect(await apply(ref)).toBe('nouser'); expect((await pay(ref)).status).toBe('pending');
  });
  it('rechaza importes o diamantes inválidos y monedas en mayúsculas desde la tabla', async () => {
    const u = await newUser(db);
    await expect(db.query("insert into public.payments(user_id, provider_ref, pack_id, diamonds, amount, currency) values ($1, 'cs_test_malo0000001', 'x', 0, 100, 'mxn')", [u])).rejects.toThrow();
    await expect(db.query("insert into public.payments(user_id, provider_ref, pack_id, diamonds, amount, currency) values ($1, 'cs_test_malo0000002', 'x', 10, 0, 'mxn')", [u])).rejects.toThrow();
    await expect(db.query("insert into public.payments(user_id, provider_ref, pack_id, diamonds, amount, currency) values ($1, 'cs_test_malo0000003', 'x', 10, 100, 'MXN')", [u])).rejects.toThrow();
    await expect(db.query("insert into public.payments(user_id, provider_ref, pack_id, diamonds, amount, currency) select $1, provider_ref, 'x', 10, 100, 'mxn' from public.payments limit 1", [u])).rejects.toThrow(); // misma sesión dos veces
  });
});

describe('pagos: reembolsos y disputas', () => {
  it('un reembolso total quita los diamantes y no se repite', async () => {
    const u = await newUser(db); const ref = await pending(u); await apply(ref);
    expect(await reverse('pi_' + ref, 12900, 12900)).toBe(800); expect(await diamonds(u)).toBe(0);
    expect(await reverse('pi_' + ref, 12900, 12900)).toBe(0); expect(await diamonds(u)).toBe(0); // el mismo aviso de nuevo
    const p = await pay(ref); expect(p.status).toBe('refunded'); expect(p.reversed_diamonds).toBe(800); expect(p.shortfall).toBe(0);
    expect((await ledger(u)).map((r) => [r.delta, r.reason])).toEqual([[800, 'compra_dinero'], [-800, 'reembolso']]);
  });
  it('un reembolso parcial quita lo proporcional y un segundo reembolso solo lo que falta', async () => {
    const u = await newUser(db); const ref = await pending(u, 1000, 10000); await apply(ref, 'pi_' + ref, 10000);
    expect(await reverse('pi_' + ref, 2500, 10000)).toBe(250); expect(await diamonds(u)).toBe(750); expect((await pay(ref)).status).toBe('paid');
    expect(await reverse('pi_' + ref, 2500, 10000)).toBe(0); // mismo total reembolsado: nada nuevo
    expect(await reverse('pi_' + ref, 10000, 10000)).toBe(750); expect(await diamonds(u)).toBe(0); expect((await pay(ref)).status).toBe('refunded');
  });
  it('si ya gastó los diamantes quita solo lo que tiene (nunca saldo negativo) y anota lo que faltó', async () => {
    const u = await newUser(db); const ref = await pending(u); await apply(ref);
    await db.query('update public.profiles set diamonds = 300 where id = $1', [u]); // gastó 500
    expect(await reverse('pi_' + ref, 12900, 12900)).toBe(300); expect(await diamonds(u)).toBe(0);
    const p = await pay(ref); expect(p.reversed_diamonds).toBe(800); expect(p.shortfall).toBe(500);
  });
  it('un reembolso de un pago desconocido no hace nada', async () => { expect(await reverse('pi_no_existe', 100, 100)).toBe(-1); });
  it('una disputa quita todo; si se gana se devuelve lo que se quitó; si hay faltante, solo lo realmente quitado', async () => {
    const u = await newUser(db); const ref = await pending(u); await apply(ref);
    expect(await reverse('pi_' + ref, 0, 0, true)).toBe(800); expect((await pay(ref)).status).toBe('disputed'); expect(await diamonds(u)).toBe(0);
    expect(await restore('pi_' + ref)).toBe(800); expect(await diamonds(u)).toBe(800); expect((await pay(ref)).status).toBe('paid');
    expect(await restore('pi_' + ref)).toBe(-1); expect(await diamonds(u)).toBe(800); // ya no hay disputa abierta

    const v = await newUser(db); const r2 = await pending(v); await apply(r2);
    await db.query('update public.profiles set diamonds = 100 where id = $1', [v]);
    expect(await reverse('pi_' + r2, 0, 0, true)).toBe(100); expect((await pay(r2)).shortfall).toBe(700);
    expect(await restore('pi_' + r2)).toBe(100); expect(await diamonds(v)).toBe(100);
  });
  it('una disputa sobre un pago ya reembolsado no quita dos veces', async () => {
    const u = await newUser(db); const ref = await pending(u); await apply(ref);
    await reverse('pi_' + ref, 12900, 12900); expect(await reverse('pi_' + ref, 0, 0, true)).toBe(0); expect(await diamonds(u)).toBe(0); expect((await pay(ref)).status).toBe('disputed');
  });
});

describe('pagos: seguridad de la base de datos', () => {
  const fns = ["select public.apply_payment('cs_test_x', null, null, null)", "select public.close_payment('cs_test_x', 'expired')", "select public.reverse_payment('pi_x', 1, 1, false)", "select public.restore_payment('pi_x')"];
  it('ni un usuario autenticado ni uno anónimo pueden ejecutar las funciones de pagos', async () => {
    for (const role of ['authenticated', 'anon']) for (const q of fns) {
      await db.exec(`set role ${role}`); let denied = false;
      try { await db.query(q); } catch { denied = true; } finally { await db.exec('reset role'); }
      expect(denied, `${role}: ${q}`).toBe(true);
    }
  });
  it('desde el navegador no se pueden leer ni escribir las tablas de pagos', async () => {
    const u = await newUser(db); await pending(u); await db.query("select set_config('request.jwt.claim.sub', $1, false)", [u]);
    for (const q of ['select * from public.payments', 'select * from public.payment_events', "update public.payments set status = 'paid'", "insert into public.payment_events(id, type) values ('evt_h', 't')", 'delete from public.payments']) {
      await db.exec('set role authenticated'); let blocked = false;
      try { const r = await db.query(q); blocked = ('rows' in r && r.rows.length === 0 && /^select/.test(q)) || (r.affectedRows ?? 1) === 0; } catch { blocked = true; } finally { await db.exec('reset role'); }
      expect(blocked, q).toBe(true);
    }
  });
  it('payment_events impide procesar dos veces el mismo evento (clave primaria)', async () => {
    await db.query("insert into public.payment_events(id, type) values ('evt_dup', 'charge.refunded')");
    await expect(db.query("insert into public.payment_events(id, type) values ('evt_dup', 'charge.refunded')")).rejects.toThrow();
  });
  it('la migración de pagos se puede volver a ejecutar sin errores', async () => {
    const { readFileSync } = await import('node:fs'); const { resolve } = await import('node:path');
    await db.exec(readFileSync(resolve(__dirname, '../supabase/migrations/20261223000000_payments.sql'), 'utf8'));
    await db.exec(readFileSync(resolve(__dirname, '../supabase/migrations/20261225000000_stripe_test_admin.sql'), 'utf8'));
  });
});

it('las pruebas solo acreditan al administrador autorizado y una sola vez', async () => {
  const u = await newUser(db), v = await newUser(db);
  await db.query('insert into private.stripe_test_admin(user_id) values ($1)', [u]);
  const make = async (id: string) => {
    const ref = await pending(id);
    await db.query('update payments set provider_ref=$1 where provider_ref=$2', [ref.replace('cs_live_', 'cs_test_'),ref]);
    return ref.replace('cs_live_', 'cs_test_');
  };
  const a = await make(u), b = await make(v);
  expect(await apply(a)).toBe('test_no_credit');
  await db.query("update profiles set display_role='admin' where id in ($1,$2)", [u,v]);
  expect(await apply(b)).toBe('test_no_credit');
  expect(await diamonds(v)).toBe(0);
  expect(await apply(a)).toBe('credited');
  expect(await apply(a)).toBe('already');
  expect(await diamonds(u)).toBe(800);
  expect(await reverse('pi_'+a,12900,12900)).toBe(800);
  expect(await diamonds(u)).toBe(0);
});
