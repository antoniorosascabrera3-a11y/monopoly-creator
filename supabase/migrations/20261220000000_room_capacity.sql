-- Capacidad de sala elegida por quien la crea (2–8). El servidor además limita a 6 los tableros de 48 casillas.
alter table public.rooms add column if not exists max_players integer not null default 8 check (max_players between 2 and 8);

drop function if exists public.list_public_rooms();
create function public.list_public_rooms()
returns table (id uuid, code text, name text, host_name text, players integer, max_players integer, status text, created_at timestamptz, host_role text, host_color text)
language sql security definer stable set search_path = public as $$
  select r.id, r.code,
         coalesce(r.name, 'Sala de ' || coalesce(hp.name, 'Jugador')),
         coalesce(hp.name, 'Jugador'),
         (select count(*)::int from public.room_players x where x.room_id = r.id) + coalesce(jsonb_array_length(r.bots), 0),
         least(r.max_players, case when jsonb_array_length(r.config->'board') > 40 then 6 else 8 end),
         r.status, r.created_at, pr.display_role, pr.name_color
  from public.rooms r
  left join public.room_players hp on hp.room_id = r.id and hp.user_id = r.host
  left join public.profiles pr on pr.id = r.host
  where r.is_public and not r.ranked and r.status = 'lobby' and r.created_at > now() - interval '12 hours'
  order by r.created_at desc limit 50
$$;
revoke all on function public.list_public_rooms() from public, anon;
grant execute on function public.list_public_rooms() to authenticated, service_role;
