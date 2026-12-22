-- TOÑOPOLY · compra de diamantes 💎 con dinero real (Stripe Checkout)
-- El navegador NUNCA cobra ni acredita: solo el servidor (service_role) crea pagos y acredita diamantes, y solo cuando Stripe confirma el cobro.
-- La tarjeta la escribe el usuario en la página de Stripe; ni el juego ni esta base de datos la ven ni la guardan.
-- Es idempotente: se puede correr dos veces. Requiere haber corrido antes 20261222000000_diamonds.sql.

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,          -- si se borra la cuenta, el registro contable se conserva
  provider text not null default 'stripe',
  provider_ref text not null,                                           -- id de la sesión de Checkout (cs_…)
  pack_id text not null,
  diamonds integer not null check (diamonds > 0),                       -- total que se acredita (incluye el bono)
  amount integer not null check (amount > 0),                           -- unidad menor de la moneda (centavos)
  currency text not null check (currency = lower(currency)),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'expired', 'refunded', 'disputed')),
  payment_intent text,
  reversed_diamonds integer not null default 0 check (reversed_diamonds >= 0),  -- diamantes que se quitaron (o se debían quitar) por reembolso/disputa
  shortfall integer not null default 0 check (shortfall >= 0),                  -- parte de lo anterior que no se pudo quitar porque el jugador ya los había gastado
  terms_at timestamptz,                                                         -- cuándo marcó la confirmación de mayoría de edad / permiso
  note text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (provider, provider_ref)
);
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);
create index if not exists payments_pi_idx on public.payments (payment_intent) where payment_intent is not null;

-- Eventos de Stripe ya recibidos: Stripe puede repetir un aviso; con esto cada evento se procesa una sola vez.
create table if not exists public.payment_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  note text
);

-- Sin políticas de lectura: ni el propio comprador toca estas tablas desde el navegador (el historial lo entrega el servidor).
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
revoke all on public.payments, public.payment_events from anon, authenticated;

-- Acredita un pago confirmado por Stripe. Devuelve: 'credited' | 'already' | 'unknown' | 'mismatch' | 'nouser'.
-- Se bloquea la fila del pago, así que el webhook y la verificación al volver de Stripe no pueden acreditar dos veces.
create or replace function public.apply_payment(p_ref text, p_payment_intent text default null, p_amount integer default null, p_currency text default null)
returns text language plpgsql security definer set search_path = public as $$
declare pay public.payments%rowtype; ok boolean;
begin
  select * into pay from public.payments where provider = 'stripe' and provider_ref = p_ref for update;
  if not found then return 'unknown'; end if;
  if pay.status in ('paid', 'refunded', 'disputed') then return 'already'; end if;
  -- Si Stripe cobró un importe distinto del que registramos, NO se acredita (queda anotado para revisarlo a mano).
  if (p_amount is not null and p_amount <> pay.amount) or (p_currency is not null and lower(p_currency) <> pay.currency) then
    update public.payments set note = left(coalesce(note || ' | ', '') || 'importe distinto al esperado: ' || coalesce(p_amount::text, '?') || ' ' || coalesce(p_currency, '?'), 500), updated_at = now() where id = pay.id;
    return 'mismatch';
  end if;
  if pay.user_id is null then return 'nouser'; end if;
  ok := public.grant_diamonds(pay.user_id, pay.diamonds, 'compra_dinero', p_ref);
  if not ok and not exists (select 1 from public.diamond_ledger where user_id = pay.user_id and reason = 'compra_dinero' and ref = p_ref) then
    raise exception 'no se pudo acreditar el pago % (¿falta el perfil?)', p_ref; -- se deshace todo: el pago sigue pendiente y Stripe reintenta el aviso
  end if;
  update public.payments set status = 'paid', paid_at = coalesce(paid_at, now()), payment_intent = coalesce(p_payment_intent, payment_intent), updated_at = now() where id = pay.id;
  return 'credited';
end $$;

-- Cierra una sesión sin cobro (pago diferido fallido o sesión vencida). Solo afecta a pagos que seguían pendientes.
create or replace function public.close_payment(p_ref text, p_status text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('failed', 'expired') then return false; end if;
  update public.payments set status = p_status, updated_at = now() where provider = 'stripe' and provider_ref = p_ref and status = 'pending';
  return found;
end $$;

-- Reembolso o contracargo: quita los diamantes que correspondan, hasta donde alcance el saldo (el saldo nunca queda negativo).
-- Lo que ya se gastó queda anotado en `shortfall` para que el staff lo revise. Devuelve los diamantes quitados, o -1 si el pago no existe.
create or replace function public.reverse_payment(p_payment_intent text, p_refunded integer, p_total integer, p_dispute boolean default false)
returns integer language plpgsql security definer set search_path = public as $$
declare pay public.payments%rowtype; target integer; want integer; take integer := 0; bal integer;
begin
  select * into pay from public.payments where payment_intent = p_payment_intent and status in ('paid', 'refunded', 'disputed') order by created_at desc limit 1 for update;
  if not found then return -1; end if;
  if p_dispute or p_total is null or p_total <= 0 then target := pay.diamonds;
  else target := least(pay.diamonds, floor(pay.diamonds::numeric * greatest(coalesce(p_refunded, 0), 0) / p_total)::integer);
  end if;
  want := greatest(target - pay.reversed_diamonds, 0);
  if want > 0 and pay.user_id is not null then
    select diamonds into bal from public.profiles where id = pay.user_id for update;
    if bal is not null then take := least(bal, want); end if;
    if take > 0 then
      update public.profiles set diamonds = diamonds - take where id = pay.user_id returning diamonds into bal;
      insert into public.diamond_ledger(user_id, delta, reason, ref, balance_after)
        values (pay.user_id, -take, case when p_dispute then 'contracargo' else 'reembolso' end, pay.provider_ref || ':' || (pay.reversed_diamonds + want), bal) on conflict do nothing;
    end if;
  end if;
  update public.payments set
    reversed_diamonds = pay.reversed_diamonds + want,
    shortfall = pay.shortfall + (want - take),
    status = case when p_dispute then 'disputed' when target >= pay.diamonds and pay.status <> 'disputed' then 'refunded' else pay.status end,
    updated_at = now()
  where id = pay.id;
  return take;
end $$;

-- Disputa ganada: se devuelven los diamantes que se habían quitado (solo los que de verdad se quitaron). Devuelve cuántos, o -1 si no hay disputa abierta.
create or replace function public.restore_payment(p_payment_intent text) returns integer
language plpgsql security definer set search_path = public as $$
declare pay public.payments%rowtype; give integer;
begin
  select * into pay from public.payments where payment_intent = p_payment_intent and status = 'disputed' order by created_at desc limit 1 for update;
  if not found then return -1; end if;
  give := greatest(pay.reversed_diamonds - pay.shortfall, 0);
  if give > 0 and pay.user_id is not null then perform public.grant_diamonds(pay.user_id, give, 'disputa_ganada', pay.provider_ref); end if;
  update public.payments set status = 'paid', reversed_diamonds = 0, shortfall = 0, updated_at = now() where id = pay.id;
  return give;
end $$;

revoke all on function public.apply_payment(text, text, integer, text), public.close_payment(text, text), public.reverse_payment(text, integer, integer, boolean), public.restore_payment(text) from public, anon, authenticated;
grant execute on function public.apply_payment(text, text, integer, text), public.close_payment(text, text), public.reverse_payment(text, integer, integer, boolean), public.restore_payment(text) to service_role;
