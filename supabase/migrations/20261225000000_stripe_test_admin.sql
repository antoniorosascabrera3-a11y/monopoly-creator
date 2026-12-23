-- El único usuario de pruebas se configura por UUID desde la base de datos.
-- Sin configuración no se admiten compras simuladas.
create schema if not exists private;
create table if not exists private.stripe_test_admin (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references auth.users(id) on delete cascade
);
alter table private.stripe_test_admin enable row level security;
revoke all on private.stripe_test_admin from public, anon, authenticated, service_role;
create or replace function public.stripe_test_allowed(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.stripe_test_admin a
    join public.profiles p on p.id=a.user_id
    join public.staff_roles r on r.id=p.display_role
    where a.user_id=p_uid and r.id='admin' and r.can_manage
  )
$$;
revoke all on function public.stripe_test_allowed(uuid) from public, anon, authenticated;
grant execute on function public.stripe_test_allowed(uuid) to service_role;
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
  if p_ref ~ '^cs_test_[A-Za-z0-9]+$' then
    if not public.stripe_test_allowed(pay.user_id) then return 'test_no_credit'; end if;
    if p_amount is null or p_currency is null then return 'mismatch'; end if;
  elsif p_ref !~ '^cs_live_[A-Za-z0-9]+$' then
    return 'mismatch';
  end if;
  ok := public.grant_diamonds(pay.user_id, pay.diamonds, 'compra_dinero', p_ref);
  if not ok and not exists (select 1 from public.diamond_ledger where user_id = pay.user_id and reason = 'compra_dinero' and ref = p_ref) then
    raise exception 'no se pudo acreditar el pago % (¿falta el perfil?)', p_ref; -- se deshace todo: el pago sigue pendiente y Stripe reintenta el aviso
  end if;
  update public.payments set status = 'paid', note = case when p_ref ~ '^cs_test_' then 'Prueba autorizada sin dinero real' else note end, paid_at = coalesce(paid_at, now()), payment_intent = coalesce(p_payment_intent, payment_intent), updated_at = now() where id = pay.id;
  return 'credited';
end $$;

revoke all on function public.apply_payment(text,text,integer,text) from public, anon, authenticated;
grant execute on function public.apply_payment(text,text,integer,text) to service_role;
