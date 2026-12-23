// Compra de diamantes 💎 con dinero real mediante Stripe Checkout.
// Reglas: (1) el importe sale solo del catálogo del servidor; (2) los diamantes se acreditan ÚNICAMENTE cuando Stripe confirma el cobro
// (webhook firmado, o consulta directa a Stripe al volver de la página de pago); (3) las claves de Stripe viven en secretos del servidor, nunca en el navegador.
import { admin, Fail, must } from './lib.ts';
import { assertNotBanned } from './moderation.ts';
import { ensureProfile } from './progress.ts';
import { DIAMOND_PACKS, PAY_CURRENCIES, PAYMENT_LIMITS, diamondPackById, diamondPackTotal, payPrice, isPayCurrency } from '../_shared/engine/index.ts';
import { checkoutParams, isSessionId, type StripePlan } from '../_shared/stripe.ts';

const STRIPE_API = 'https://api.stripe.com/v1';
const STRIPE_VERSION = '2024-06-20';

/** Configuración leída de los secretos del servidor (`supabase secrets set …`). Los pagos solo se activan con las tres. */
export function stripeConfig() {
  const key = (Deno.env.get('STRIPE_SECRET_KEY') ?? '').trim();
  const whsec = (Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '').trim();
  const site = (Deno.env.get('SITE_URL') ?? '').trim().replace(/\/+$/, '');
  const keyOk = /^(sk|rk)_(test|live)_[A-Za-z0-9]{10,}$/.test(key);
  return { key, whsec, site, enabled: keyOk && /^whsec_[A-Za-z0-9]{10,}$/.test(whsec) && /^https?:\/\//.test(site), live: /^(sk|rk)_live_/.test(key) };
}

async function stripe(path: string, init: { method?: 'GET' | 'POST'; body?: URLSearchParams } = {}): Promise<Record<string, unknown>> {
  const res = await fetch(`${STRIPE_API}${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${stripeConfig().key}`, 'Stripe-Version': STRIPE_VERSION, ...(init.body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body: init.body, signal: AbortSignal.timeout(15000),
  }).catch(() => { throw new Fail('No se pudo contactar al proveedor de pagos, inténtalo de nuevo', 502); });
  const j = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok) { console.error('stripe', path, res.status, JSON.stringify((j as { error?: unknown }).error ?? j).slice(0, 400)); throw new Fail('El proveedor de pagos rechazó la operación. Inténtalo de nuevo en un momento.', 502); }
  return j;
}

/** Ejecuta en la base de datos lo que decidió `planStripeEvent`. Lanza si algo falla (el webhook responde 500 y Stripe reintenta). */
export async function applyStripePlan(plan: StripePlan): Promise<string> {
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const r = await admin.rpc(fn, args);
    if (r.error) throw new Error(r.error.code === 'PGRST202' ? 'Falta ejecutar la migración 20261223000000_payments.sql' : r.error.message);
    return r.data;
  };
  switch (plan.kind) {
    case 'credit': return `credit:${await rpc('apply_payment', { p_ref: plan.ref, p_payment_intent: plan.paymentIntent, p_amount: plan.amount, p_currency: plan.currency })}`;
    case 'close': return (await rpc('close_payment', { p_ref: plan.ref, p_status: plan.status })) ? `closed:${plan.status}` : 'close:sin cambios';
    case 'reverse': return `reverse:${await rpc('reverse_payment', { p_payment_intent: plan.paymentIntent, p_refunded: plan.refunded, p_total: plan.total, p_dispute: false })}`;
    case 'dispute': return `dispute:${await rpc('reverse_payment', { p_payment_intent: plan.paymentIntent, p_refunded: 0, p_total: 0, p_dispute: true })}`;
    case 'restore': return `restore:${await rpc('restore_payment', { p_payment_intent: plan.paymentIntent })}`;
    case 'ignore': return `ignored:${plan.reason}`;
  }
}

async function testAllowed(uid: string) {
  const { data, error } = await admin.rpc('stripe_test_allowed', { p_uid: uid });
  return !error && data === true;
}

export interface AuthUser { is_anonymous?: boolean; email?: string | null }

// deno-lint-ignore no-explicit-any
export async function paymentOps(uid: string, b: any, user?: AuthUser): Promise<unknown | undefined> {
  switch (b.op) {
    case 'listPacks': {
      const c = stripeConfig();
      const restricted = c.enabled && !c.live && !(await testAllowed(uid));
      return { restricted, enabled: c.enabled && !restricted, mode: !c.enabled ? null : c.live ? 'live' : 'test', registered: !!user && !user.is_anonymous && !!user.email, packs: DIAMOND_PACKS, currencies: PAY_CURRENCIES };
    }
    case 'createCheckout': {
      const cfg = stripeConfig();
      must(cfg.enabled, 'Las compras con dinero aún no están activadas en este servidor', 503);
      if (!cfg.live) must(await testAllowed(uid), 'Las compras de prueba están reservadas al administrador.', 403);
      const pack = diamondPackById(b.packId); must(pack, 'Paquete desconocido');
      must(isPayCurrency(b.currency), 'Moneda no admitida');
      must(b.terms === true, 'Confirma que eres mayor de edad o que quien paga te autoriza');
      must(user && !user.is_anonymous && user.email, 'Para comprar diamantes primero crea tu cuenta con correo y contraseña (menú Cuenta). Así no pierdes lo que compres si se borran los datos del navegador.', 403);
      await assertNotBanned(uid); await ensureProfile(uid);
      const { count } = await admin.from('payments').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('status', 'pending').gte('created_at', new Date(Date.now() - 3_600_000).toISOString());
      must((count ?? 0) < PAYMENT_LIMITS.pendingPerHour, 'Tienes varios pagos sin terminar. Complétalos o espera unos minutos antes de iniciar otro', 429);
      const params = checkoutParams({ uid, email: user!.email, packId: pack!.id, currency: b.currency, siteUrl: cfg.site, nowSec: Math.floor(Date.now() / 1000), locale: typeof b.locale === 'string' ? b.locale : undefined });
      const session = await stripe('/checkout/sessions', { method: 'POST', body: params });
      const id = session.id, url = session.url;
      must(typeof id === 'string' && isSessionId(id) && typeof url === 'string' && url.startsWith('https://checkout.stripe.com/'), 'Respuesta inesperada del proveedor de pagos', 502);
      const ins = await admin.from('payments').insert({ user_id: uid, provider: 'stripe', provider_ref: id, pack_id: pack!.id, diamonds: diamondPackTotal(pack!), amount: payPrice(pack!, b.currency), currency: b.currency, terms_at: new Date().toISOString() });
      if (ins.error && ins.error.code !== '23505') {
        await stripe(`/checkout/sessions/${id}/expire`, { method: 'POST', body: new URLSearchParams() }).catch(() => undefined);
        throw new Fail(ins.error.code === '42P01' ? 'Falta ejecutar la migración 20261223000000_payments.sql' : 'No se pudo registrar el pago, inténtalo de nuevo', 500);
      }
      return { url, sessionId: id };
    }
    case 'checkPayment': { // al volver de Stripe: si el webhook aún no llegó, se le pregunta directamente a Stripe (la acreditación sigue siendo idempotente)
      const sid = b.sessionId; must(isSessionId(sid), 'Pago inválido');
      const { data: pay } = await admin.from('payments').select('status, diamonds').eq('provider', 'stripe').eq('provider_ref', sid).eq('user_id', uid).maybeSingle();
      must(pay, 'No encontramos ese pago en tu cuenta', 404);
      let status: string = pay!.status;
      if (status === 'pending' && sid.startsWith('cs_test_') && !(await testAllowed(uid))) return { status: 'test_blocked' };
      if (status === 'pending' && stripeConfig().enabled) {
        const s = await stripe(`/checkout/sessions/${sid}`);
        if (s.payment_status === 'paid') {
          const r = await applyStripePlan({ kind: 'credit', ref: sid, paymentIntent: typeof s.payment_intent === 'string' ? s.payment_intent : null, amount: typeof s.amount_total === 'number' ? s.amount_total : null, currency: typeof s.currency === 'string' ? s.currency : null });
          status = r === 'credit:test_no_credit' ? 'test_blocked' : r.endsWith('credited') || r.endsWith('already') ? 'paid' : 'review';
        } else if (s.status === 'expired') { await applyStripePlan({ kind: 'close', ref: sid, status: 'expired' }); status = 'expired'; }
      }
      const { data: prof } = await admin.from('profiles').select('diamonds').eq('id', uid).maybeSingle();
      return { status, diamonds: pay!.diamonds, balance: prof?.diamonds ?? 0 };
    }
    case 'paymentHistory': {
      const { data } = await admin.from('payments').select('id, provider_ref, pack_id, diamonds, amount, currency, status, created_at, paid_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(PAYMENT_LIMITS.historyRows);
      return { rows: data ?? [] };
    }
    default: return undefined;
  }
}
