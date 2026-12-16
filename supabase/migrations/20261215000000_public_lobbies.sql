-- MONOPOLY CREATOR · salas públicas + temporizadores (sin tablas nuevas para los temporizadores: viven en game_states.state)
-- Ejecutar una vez en Supabase → SQL Editor, o con `npx supabase db push`.

alter table public.rooms add column if not exists is_public boolean not null default false;
alter table public.rooms add column if not exists name text check (name is null or char_length(name) between 1 and 40);
create index if not exists rooms_public_idx on public.rooms (created_at desc) where is_public;

-- El navegador NO lee la tabla de otras salas (RLS sigue cerrada): solo esta función devuelve columnas seguras de salas públicas.
create or replace function public.list_public_rooms()
returns table (id uuid, code text, name text, host_name text, players integer, max_players integer, status text, created_at timestamptz)
language sql security definer stable set search_path = public as $$
  select r.id, r.code,
         coalesce(r.name, 'Sala de ' || coalesce(hp.name, 'Jugador')),
         coalesce(hp.name, 'Jugador'),
         (select count(*)::int from public.room_players x where x.room_id = r.id),
         6,
         r.status, r.created_at
  from public.rooms r
  left join public.room_players hp on hp.room_id = r.id and hp.user_id = r.host
  where r.is_public and r.status in ('lobby', 'playing') and r.created_at > now() - interval '12 hours'
  order by (r.status = 'lobby') desc, r.created_at desc
  limit 50
$$;
revoke all on function public.list_public_rooms() from public, anon;
grant execute on function public.list_public_rooms() to authenticated;
