-- TOÑOPOLY · diamantes 💎 (moneda premium del juego)
-- Se ganan jugando o los regala el staff. NO hay compras con dinero real: ninguna función de aquí cobra ni recibe pagos.
-- Todas las escrituras pasan por funciones que solo puede ejecutar el servidor (service_role). Es idempotente: se puede correr dos veces.

alter table public.profiles add column if not exists diamonds integer not null default 0 check (diamonds >= 0);

-- Libro de movimientos: cada ganancia o compra deja una fila. `unique (user_id, reason, ref)` hace que una misma recompensa
-- (p. ej. la partida X o el logro Y) no se pueda pagar dos veces aunque la petición se repita.
create table if not exists public.diamond_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  delta integer not null check (delta <> 0),
  reason text not null,
  ref text not null default '',
  balance_after integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, reason, ref)
);
create index if not exists diamond_ledger_user_idx on public.diamond_ledger (user_id, id desc);
alter table public.diamond_ledger enable row level security;
drop policy if exists "mis diamantes" on public.diamond_ledger;
create policy "mis diamantes" on public.diamond_ledger for select to authenticated using (user_id = auth.uid());

-- Otorga diamantes UNA sola vez por (usuario, motivo, referencia). Devuelve true si los otorgó, false si ya estaban pagados.
create or replace function public.grant_diamonds(p_user uuid, p_amount integer, p_reason text, p_ref text default '')
returns boolean language plpgsql security definer set search_path = public as $$
declare bal integer; r text := coalesce(p_ref, '');
begin
  if p_amount is null or p_amount <= 0 then return false; end if;
  insert into public.diamond_ledger(user_id, delta, reason, ref) values (p_user, p_amount, p_reason, r) on conflict (user_id, reason, ref) do nothing;
  if not found then return false; end if;
  update public.profiles set diamonds = diamonds + p_amount where id = p_user returning diamonds into bal;
  if bal is null then -- el perfil no existe: se deshace el movimiento
    delete from public.diamond_ledger where user_id = p_user and reason = p_reason and ref = r;
    return false;
  end if;
  update public.diamond_ledger set balance_after = bal where user_id = p_user and reason = p_reason and ref = r;
  return true;
end $$;

-- Compra atómica con diamantes. Primero se reserva el objeto (la llave primaria impide comprarlo dos veces aunque lleguen dos peticiones
-- a la vez) y luego se cobra; si no alcanza, se deshace la reserva. Devuelve true si se compró.
create or replace function public.buy_item_diamonds(p_user uuid, p_item text, p_price integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare bal integer;
begin
  if p_price is null or p_price <= 0 then return false; end if;
  insert into public.inventory(user_id, item_id) values (p_user, p_item) on conflict do nothing;
  if not found then return false; end if;
  update public.profiles set diamonds = diamonds - p_price where id = p_user and diamonds >= p_price returning diamonds into bal;
  if bal is null then
    delete from public.inventory where user_id = p_user and item_id = p_item;
    return false;
  end if;
  insert into public.diamond_ledger(user_id, delta, reason, ref, balance_after) values (p_user, -p_price, 'compra', p_item, bal) on conflict do nothing;
  return true;
end $$;

-- Misma protección contra doble cobro para la compra con monedas (antes dos peticiones simultáneas podían cobrar dos veces el mismo objeto).
create or replace function public.buy_item(p_user uuid, p_item text, p_price integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare ok integer;
begin
  insert into public.inventory(user_id, item_id) values (p_user, p_item) on conflict do nothing;
  if not found then return false; end if;
  update public.profiles set coins = coins - p_price where id = p_user and coins >= p_price returning 1 into ok;
  if ok is null then
    delete from public.inventory where user_id = p_user and item_id = p_item;
    return false;
  end if;
  return true;
end $$;

revoke all on function public.grant_diamonds(uuid, integer, text, text), public.buy_item_diamonds(uuid, text, integer), public.buy_item(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.grant_diamonds(uuid, integer, text, text), public.buy_item_diamonds(uuid, text, integer), public.buy_item(uuid, text, integer) to service_role;
