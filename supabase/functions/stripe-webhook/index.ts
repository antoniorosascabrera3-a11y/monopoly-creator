// Edge Function "stripe-webhook": recibe los avisos de Stripe (pago completado, vencido, reembolso, disputa) y acredita o revierte diamantes.
// Se despliega SIN verificación JWT (Stripe no tiene sesión): la autenticidad se comprueba con la firma HMAC del encabezado Stripe-Signature.
//   npx supabase functions deploy stripe-webhook --no-verify-jwt
import { admin } from '../api/lib.ts';
import { applyStripePlan, stripeConfig } from '../api/payments.ts';
import { parseStripeEvent, planStripeEvent, verifyStripeSignature, type StripeEvent } from '../_shared/stripe.ts';

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'Método no permitido' }, 405);
  const { whsec } = stripeConfig();
  if (!whsec) return reply({ error: 'El webhook no está configurado (falta STRIPE_WEBHOOK_SECRET)' }, 503);
  const raw = await req.text(); // el cuerpo CRUDO: la firma se calcula sobre estos mismos bytes, no sobre un JSON reserializado
  if (!(await verifyStripeSignature(raw, req.headers.get('stripe-signature'), whsec))) return reply({ error: 'Firma inválida' }, 400);
  let ev: StripeEvent;
  try { ev = parseStripeEvent(raw); } catch { return reply({ error: 'Evento inválido' }, 400); }

  // Cada evento se procesa una sola vez (Stripe puede repetir avisos). Si existe pero no se terminó de procesar, se reintenta.
  const ins = await admin.from('payment_events').insert({ id: ev.id, type: ev.type });
  if (ins.error) {
    if (ins.error.code !== '23505') { console.error('payment_events', ins.error.message); return reply({ error: 'Error de base de datos' }, 500); }
    const { data } = await admin.from('payment_events').select('processed_at').eq('id', ev.id).maybeSingle();
    if (data?.processed_at) return reply({ ok: true, duplicate: true });
  }
  try {
    const result = await applyStripePlan(planStripeEvent(ev));
    await admin.from('payment_events').update({ processed_at: new Date().toISOString(), note: result.slice(0, 300) }).eq('id', ev.id);
    return reply({ ok: true, result });
  } catch (e) {
    const msg = (e as Error).message ?? 'error';
    console.error('stripe-webhook', ev.id, ev.type, msg);
    await admin.from('payment_events').update({ note: `error: ${msg}`.slice(0, 300) }).eq('id', ev.id);
    return reply({ error: 'No se pudo procesar el evento' }, 500); // Stripe lo reintenta durante varios días
  }
});
