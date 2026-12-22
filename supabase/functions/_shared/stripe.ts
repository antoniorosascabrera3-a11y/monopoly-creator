// Utilidades de Stripe SIN dependencias (solo WebCrypto, que existe en Deno y en Node): firma de webhooks, cuerpo de la sesión de pago
// y traducción de eventos a acciones. Todo es puro para poder probarlo; el acceso a la base de datos y a la red vive en los Edge Functions.
import { diamondPackById, diamondPackTotal, payPrice, isPayCurrency, type PayCurrency } from './engine/payments.ts';

const te = new TextEncoder();
const toHex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Comparación en tiempo constante (evita adivinar la firma midiendo cuánto tarda en fallar). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** HMAC-SHA256 en hexadecimal de `${t}.${payload}`, que es lo que firma Stripe. */
export async function stripeSignature(payload: string, secret: string, t: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', te.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, te.encode(`${t}.${payload}`)));
}

/** Encabezado `Stripe-Signature` completo (para pruebas y para simular eventos en local). */
export async function stripeHeader(payload: string, secret: string, t = Math.floor(Date.now() / 1000)): Promise<string> {
  return `t=${t},v1=${await stripeSignature(payload, secret, t)}`;
}

/**
 * Verifica el encabezado `Stripe-Signature` (`t=…,v1=…[,v1=…]`) sobre el cuerpo CRUDO de la petición.
 * Rechaza firmas incorrectas, cuerpos alterados y eventos demasiado viejos o del futuro (anti-repetición).
 */
export async function verifyStripeSignature(payload: string, header: string | null | undefined, secret: string, nowMs = Date.now(), toleranceSec = 300): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = header.split(',').map((s) => s.trim());
  const t = parts.find((p) => p.startsWith('t='))?.slice(2);
  const sigs = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!t || !/^\d{9,12}$/.test(t) || !sigs.length) return false;
  if (Math.abs(nowMs / 1000 - Number(t)) > toleranceSec) return false;
  const expected = await stripeSignature(payload, secret, Number(t));
  return sigs.some((s) => safeEqual(s, expected));
}

/** Idiomas que acepta la página de pago de Stripe; cualquier otro valor se manda como `auto`. */
export const STRIPE_LOCALES = ['es-419', 'en', 'pt-BR', 'fr', 'de', 'it'] as const;

export interface CheckoutInput {
  uid: string; email?: string | null; packId: string; currency: PayCurrency;
  /** Dirección pública del sitio (secreto SITE_URL), sin barra final. De aquí salen las URL de regreso: nunca de lo que mande el navegador. */
  siteUrl: string; nowSec: number; locale?: string;
}

/** Cuerpo (application/x-www-form-urlencoded) de POST /v1/checkout/sessions. El importe sale SOLO del catálogo del servidor. */
export function checkoutParams(i: CheckoutInput): URLSearchParams {
  const pack = diamondPackById(i.packId); if (!pack) throw new Error('Paquete desconocido');
  if (!isPayCurrency(i.currency)) throw new Error('Moneda no admitida');
  const site = i.siteUrl.replace(/\/+$/, '');
  if (!/^https:\/\/[^/\s]+$/.test(site) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(site)) throw new Error('SITE_URL no es una dirección válida');
  const total = diamondPackTotal(pack);
  const p = new URLSearchParams();
  p.set('mode', 'payment');
  p.set('submit_type', 'pay');
  p.set('success_url', `${site}/?pago=ok&session_id={CHECKOUT_SESSION_ID}`);
  p.set('cancel_url', `${site}/?pago=cancelado`);
  p.set('client_reference_id', i.uid);
  if (i.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.email)) p.set('customer_email', i.email);
  p.set('locale', (STRIPE_LOCALES as readonly string[]).includes(i.locale ?? '') ? (i.locale as string) : 'auto');
  p.set('expires_at', String(i.nowSec + 31 * 60));
  p.set('line_items[0][quantity]', '1');
  p.set('line_items[0][price_data][currency]', i.currency);
  p.set('line_items[0][price_data][unit_amount]', String(payPrice(pack, i.currency)));
  p.set('line_items[0][price_data][product_data][name]', `TOÑOPOLY · ${total} diamantes (${pack.name})`);
  p.set('line_items[0][price_data][product_data][description]', 'Diamantes virtuales para usar solo dentro de TOÑOPOLY. No se canjean por dinero ni se transfieren.');
  for (const [k, v] of [['user_id', i.uid], ['pack_id', pack.id], ['diamonds', String(total)]] as const) { p.set(`metadata[${k}]`, v); p.set(`payment_intent_data[metadata][${k}]`, v); }
  p.set('payment_intent_data[description]', `TOÑOPOLY ${pack.id}`);
  return p;
}

/** Acción que el servidor debe hacer ante un evento de Stripe. */
export type StripePlan =
  | { kind: 'credit'; ref: string; paymentIntent: string | null; amount: number | null; currency: string | null }
  | { kind: 'close'; ref: string; status: 'failed' | 'expired' }
  | { kind: 'reverse'; paymentIntent: string; refunded: number; total: number }
  | { kind: 'dispute'; paymentIntent: string }
  | { kind: 'restore'; paymentIntent: string }
  | { kind: 'ignore'; reason: string };

export interface StripeEvent { id: string; type: string; data: { object: Record<string, unknown> } }
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{8,250}$/;
export const isSessionId = (v: unknown): v is string => typeof v === 'string' && SESSION_ID.test(v);

export function parseStripeEvent(raw: string): StripeEvent {
  const e = JSON.parse(raw) as StripeEvent;
  if (!e || typeof e.id !== 'string' || typeof e.type !== 'string' || !e.data || typeof e.data.object !== 'object' || !e.data.object) throw new Error('Evento de Stripe inválido');
  return e;
}

/** Decide qué hacer con cada tipo de evento. Lo desconocido se ignora (Stripe recibe 200 y no reintenta). */
export function planStripeEvent(ev: StripeEvent): StripePlan {
  const o = ev.data.object;
  switch (ev.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const ref = str(o.id); if (!ref || !isSessionId(ref)) return { kind: 'ignore', reason: 'sesión sin id válido' };
      if (o.mode !== undefined && o.mode !== 'payment') return { kind: 'ignore', reason: 'no es un pago único' };
      // Con métodos de pago diferidos (p. ej. efectivo en tienda) `completed` llega con el pago aún sin cobrar: se espera a `async_payment_succeeded`.
      if (o.payment_status !== 'paid') return { kind: 'ignore', reason: `pago aún no cobrado (${String(o.payment_status)})` };
      return { kind: 'credit', ref, paymentIntent: str(o.payment_intent), amount: int(o.amount_total), currency: str(o.currency) };
    }
    case 'checkout.session.async_payment_failed': case 'checkout.session.expired': {
      const ref = str(o.id); if (!ref || !isSessionId(ref)) return { kind: 'ignore', reason: 'sesión sin id válido' };
      return { kind: 'close', ref, status: ev.type.endsWith('failed') ? 'failed' : 'expired' };
    }
    case 'charge.refunded': {
      const pi = str(o.payment_intent); if (!pi) return { kind: 'ignore', reason: 'cargo sin payment_intent' };
      const total = int(o.amount) ?? 0; const refunded = o.refunded === true ? total : (int(o.amount_refunded) ?? 0);
      return { kind: 'reverse', paymentIntent: pi, refunded, total };
    }
    case 'charge.dispute.created': {
      const pi = str(o.payment_intent); if (!pi) return { kind: 'ignore', reason: 'disputa sin payment_intent' };
      return { kind: 'dispute', paymentIntent: pi };
    }
    case 'charge.dispute.closed': {
      const pi = str(o.payment_intent);
      if (!pi || o.status !== 'won') return { kind: 'ignore', reason: 'disputa cerrada sin recuperar el cobro' };
      return { kind: 'restore', paymentIntent: pi };
    }
    default: return { kind: 'ignore', reason: 'evento que no usamos' };
  }
}
