import { describe, expect, it } from 'vitest';
import {
  DIAMOND_PACKS, PAY_CURRENCIES, STRIPE_MIN, diamondPackById, diamondPackTotal, formatMoney, payPrice, suggestCurrency, isPayCurrency, DIAMOND_PRICE,
} from '@engine/index.ts';
import {
  checkoutParams, isSessionId, parseStripeEvent, planStripeEvent, safeEqual, stripeHeader, stripeSignature, verifyStripeSignature, type StripeEvent,
} from '../supabase/functions/_shared/stripe';

const SECRET = 'whsec_pruebaSoloParaTests1234567890';
const SID = 'cs_test_a1B2c3D4e5F6g7H8i9J0kLmNoPqRsT';

describe('paquetes de diamantes', () => {
  it('ids únicos, cantidades enteras y precios por encima del mínimo de Stripe en cada moneda', () => {
    expect(new Set(DIAMOND_PACKS.map((p) => p.id)).size).toBe(DIAMOND_PACKS.length);
    for (const p of DIAMOND_PACKS) {
      expect(Number.isInteger(p.diamonds) && p.diamonds > 0, p.id).toBe(true);
      expect(Number.isInteger(p.bonus) && p.bonus >= 0, p.id).toBe(true);
      expect(diamondPackTotal(p)).toBe(p.diamonds + p.bonus);
      for (const c of PAY_CURRENCIES) { expect(Number.isInteger(payPrice(p, c)), `${p.id} ${c}`).toBe(true); expect(payPrice(p, c), `${p.id} ${c}`).toBeGreaterThanOrEqual(STRIPE_MIN[c]); }
    }
  });
  it('cuanto más grande el paquete, más barato sale cada diamante (y nunca se vende un paquete peor que uno menor)', () => {
    for (const c of PAY_CURRENCIES) {
      const per = DIAMOND_PACKS.map((p) => payPrice(p, c) / diamondPackTotal(p));
      for (let i = 1; i < per.length; i++) expect(per[i], `${c} #${i}`).toBeLessThan(per[i - 1]);
      const totals = DIAMOND_PACKS.map(diamondPackTotal); expect([...totals].sort((a, b) => a - b)).toEqual(totals);
    }
  });
  it('con el paquete mayor alcanza para un objeto legendario y el menor cubre uno común', () => {
    expect(diamondPackTotal(DIAMOND_PACKS[0])).toBeGreaterThanOrEqual(DIAMOND_PRICE.common);
    expect(diamondPackTotal(DIAMOND_PACKS[DIAMOND_PACKS.length - 1])).toBeGreaterThanOrEqual(DIAMOND_PRICE.legendary * 3);
  });
  it('búsqueda y moneda sugerida', () => {
    expect(diamondPackById('dp_700')?.name).toBe('Cofre'); expect(diamondPackById('nope')).toBeUndefined(); expect(diamondPackById(undefined)).toBeUndefined();
    expect(suggestCurrency('es-MX')).toBe('mxn'); expect(suggestCurrency('es')).toBe('mxn'); expect(suggestCurrency('es-419')).toBe('mxn'); expect(suggestCurrency('es-ES')).toBe('usd'); expect(suggestCurrency('en-US')).toBe('usd'); expect(suggestCurrency(undefined)).toBe('usd');
    expect(isPayCurrency('mxn') && isPayCurrency('usd')).toBe(true); expect(isPayCurrency('eur')).toBe(false);
    expect(formatMoney(12900, 'mxn', 'es-MX')).toMatch(/129/); expect(formatMoney(12900, 'mxn', 'es-MX')).toMatch(/MXN$/);
  });
});

describe('firma del webhook de Stripe', () => {
  const body = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { id: SID } } });
  const now = 1_800_000_000_000; const t = now / 1000;

  it('acepta una firma correcta', async () => { expect(await verifyStripeSignature(body, await stripeHeader(body, SECRET, t), SECRET, now)).toBe(true); });
  it('rechaza otro secreto, un cuerpo alterado y encabezados vacíos o mal formados', async () => {
    const h = await stripeHeader(body, SECRET, t);
    expect(await verifyStripeSignature(body, h, 'whsec_otroSecretoDistinto000000', now)).toBe(false);
    expect(await verifyStripeSignature(body.replace('evt_1', 'evt_2'), h, SECRET, now)).toBe(false);
    for (const bad of [null, undefined, '', 'basura', 't=abc,v1=00', `t=${t}`, `v1=${'0'.repeat(64)}`, `t=${t},v1=`]) expect(await verifyStripeSignature(body, bad as string, SECRET, now), String(bad)).toBe(false);
    expect(await verifyStripeSignature(body, h, '', now)).toBe(false);
  });
  it('rechaza avisos viejos o del futuro (anti-repetición) y acepta dentro de la tolerancia', async () => {
    const old = await stripeHeader(body, SECRET, t - 301), fut = await stripeHeader(body, SECRET, t + 301), ok = await stripeHeader(body, SECRET, t - 299);
    expect(await verifyStripeSignature(body, old, SECRET, now)).toBe(false);
    expect(await verifyStripeSignature(body, fut, SECRET, now)).toBe(false);
    expect(await verifyStripeSignature(body, ok, SECRET, now)).toBe(true);
  });
  it('si el encabezado trae varias firmas v1 basta con que una sea válida (rotación de secretos)', async () => {
    const good = await stripeSignature(body, SECRET, t);
    expect(await verifyStripeSignature(body, `t=${t},v1=${'a'.repeat(64)},v1=${good}`, SECRET, now)).toBe(true);
    expect(await verifyStripeSignature(body, `t=${t},v1=${'a'.repeat(64)},v1=${'b'.repeat(64)}`, SECRET, now)).toBe(false);
  });
  it('el firmador produce el mismo HMAC-SHA256 que node:crypto (formato oficial `${t}.${cuerpo}`)', async () => {
    const { createHmac } = await import('node:crypto');
    expect(await stripeSignature(body, SECRET, t)).toBe(createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex'));
  });
  it('safeEqual compara por contenido y longitud', () => { expect(safeEqual('abc', 'abc')).toBe(true); expect(safeEqual('abc', 'abd')).toBe(false); expect(safeEqual('abc', 'abcd')).toBe(false); });
});

describe('sesión de pago (Checkout)', () => {
  const base = { uid: '11111111-1111-4111-8111-111111111111', email: 'ana@example.com', packId: 'dp_700', currency: 'mxn' as const, siteUrl: 'https://xn--toopoly-vza.online/', nowSec: 1_800_000_000 };
  it('el importe, la moneda y los diamantes salen del catálogo del servidor', () => {
    const p = checkoutParams(base);
    expect(p.get('mode')).toBe('payment');
    expect(p.get('line_items[0][price_data][unit_amount]')).toBe('12900');
    expect(p.get('line_items[0][price_data][currency]')).toBe('mxn');
    expect(p.get('line_items[0][quantity]')).toBe('1');
    expect(p.get('metadata[diamonds]')).toBe('800'); expect(p.get('metadata[pack_id]')).toBe('dp_700'); expect(p.get('metadata[user_id]')).toBe(base.uid);
    expect(p.get('payment_intent_data[metadata][user_id]')).toBe(base.uid); expect(p.get('client_reference_id')).toBe(base.uid);
    expect(p.get('line_items[0][price_data][product_data][name]')).toContain('800');
    const usd = checkoutParams({ ...base, currency: 'usd' }); expect(usd.get('line_items[0][price_data][unit_amount]')).toBe('699');
  });
  it('las URL de regreso salen del sitio configurado, con el marcador de sesión que Stripe sustituye', () => {
    const p = checkoutParams(base); const form = new URLSearchParams(p.toString()); // ida y vuelta por el formato de formulario, como lo recibe Stripe
    expect(form.get('success_url')).toBe('https://xn--toopoly-vza.online/?pago=ok&session_id={CHECKOUT_SESSION_ID}');
    expect(form.get('cancel_url')).toBe('https://xn--toopoly-vza.online/?pago=cancelado');
  });
  it('vence en 31 minutos, usa el correo solo si es válido y limita el idioma a una lista', () => {
    expect(checkoutParams(base).get('expires_at')).toBe(String(base.nowSec + 31 * 60));
    expect(checkoutParams({ ...base, email: 'no es correo' }).has('customer_email')).toBe(false);
    expect(checkoutParams(base).get('customer_email')).toBe('ana@example.com');
    expect(checkoutParams({ ...base, locale: 'pt-BR' }).get('locale')).toBe('pt-BR');
    expect(checkoutParams({ ...base, locale: '<script>' }).get('locale')).toBe('auto');
  });
  it('rechaza paquetes, monedas y sitios inválidos', () => {
    expect(() => checkoutParams({ ...base, packId: 'dp_gratis' })).toThrow(/Paquete/);
    expect(() => checkoutParams({ ...base, currency: 'eur' as never })).toThrow(/Moneda/);
    for (const siteUrl of ['', 'javascript:alert(1)', 'http://evil.example', 'https://a.com/ruta', 'ftp://x.y']) expect(() => checkoutParams({ ...base, siteUrl }), siteUrl).toThrow(/SITE_URL/);
    expect(() => checkoutParams({ ...base, siteUrl: 'http://localhost:5173' })).not.toThrow();
  });
  it('reconoce ids de sesión de Stripe', () => {
    expect(isSessionId(SID)).toBe(true); expect(isSessionId('cs_live_abcdefghijkl')).toBe(true);
    for (const bad of ['', 'cs_', 'pi_test_abcdefghijkl', 'cs_test_', "cs_test_abc'; drop table", 'cs_test_ab', 123, null]) expect(isSessionId(bad), String(bad)).toBe(false);
  });
});

describe('qué hacer con cada evento de Stripe', () => {
  const ev = (type: string, object: Record<string, unknown>): StripeEvent => ({ id: 'evt_x', type, data: { object } });
  const paid = { id: SID, mode: 'payment', payment_status: 'paid', payment_intent: 'pi_123', amount_total: 12900, currency: 'mxn' };

  it('pago cobrado → acreditar, con importe y moneda para compararlos con lo registrado', () => {
    expect(planStripeEvent(ev('checkout.session.completed', paid))).toEqual({ kind: 'credit', ref: SID, paymentIntent: 'pi_123', amount: 12900, currency: 'mxn' });
    expect(planStripeEvent(ev('checkout.session.async_payment_succeeded', paid)).kind).toBe('credit');
  });
  it('pago diferido aún sin cobrar o sesión de otro tipo → no se acredita', () => {
    expect(planStripeEvent(ev('checkout.session.completed', { ...paid, payment_status: 'unpaid' })).kind).toBe('ignore');
    expect(planStripeEvent(ev('checkout.session.completed', { ...paid, mode: 'subscription' })).kind).toBe('ignore');
    expect(planStripeEvent(ev('checkout.session.completed', { ...paid, id: 'cs_basura' })).kind).toBe('ignore');
  });
  it('pago diferido fallido o sesión vencida → cerrar', () => {
    expect(planStripeEvent(ev('checkout.session.async_payment_failed', paid))).toEqual({ kind: 'close', ref: SID, status: 'failed' });
    expect(planStripeEvent(ev('checkout.session.expired', paid))).toEqual({ kind: 'close', ref: SID, status: 'expired' });
  });
  it('reembolso total y parcial', () => {
    expect(planStripeEvent(ev('charge.refunded', { payment_intent: 'pi_123', amount: 12900, amount_refunded: 12900, refunded: true }))).toEqual({ kind: 'reverse', paymentIntent: 'pi_123', refunded: 12900, total: 12900 });
    expect(planStripeEvent(ev('charge.refunded', { payment_intent: 'pi_123', amount: 12900, amount_refunded: 3000, refunded: false }))).toEqual({ kind: 'reverse', paymentIntent: 'pi_123', refunded: 3000, total: 12900 });
    expect(planStripeEvent(ev('charge.refunded', { amount: 100 })).kind).toBe('ignore');
  });
  it('disputas: abrir quita los diamantes; ganarla los devuelve; perderla no cambia nada', () => {
    expect(planStripeEvent(ev('charge.dispute.created', { payment_intent: 'pi_123' }))).toEqual({ kind: 'dispute', paymentIntent: 'pi_123' });
    expect(planStripeEvent(ev('charge.dispute.closed', { payment_intent: 'pi_123', status: 'won' }))).toEqual({ kind: 'restore', paymentIntent: 'pi_123' });
    expect(planStripeEvent(ev('charge.dispute.closed', { payment_intent: 'pi_123', status: 'lost' })).kind).toBe('ignore');
    expect(planStripeEvent(ev('charge.dispute.created', {})).kind).toBe('ignore');
  });
  it('eventos desconocidos se ignoran y los cuerpos mal formados se rechazan', () => {
    expect(planStripeEvent(ev('customer.created', {})).kind).toBe('ignore');
    expect(() => parseStripeEvent('no es json')).toThrow(); expect(() => parseStripeEvent('{"id":1}')).toThrow(); expect(() => parseStripeEvent('{"id":"e","type":"t","data":{}}')).toThrow();
    expect(parseStripeEvent(JSON.stringify(ev('x.y', { a: 1 }))).type).toBe('x.y');
  });
});
