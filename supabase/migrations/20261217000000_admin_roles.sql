-- TOÑOPOLY · roles visuales (admin). Idempotente.
-- `display_role` y `name_color` son SOLO cosméticos/visuales: no afectan rating, rango, recompensas ni reglas.
-- Solo se pueden cambiar desde el SQL Editor / service_role (nunca desde el cliente).

/* ───────── Columnas (si ya las creaste a mano, esto no hace nada) ───────── */
alter table public.profiles add column if not exists display_role text;
alter table public.profiles add column if not exists name_color text;
update public.profiles set display_role = 'player' where display_role is null;
alter table public.profiles alter column display_role set default 'player';
alter table public.profiles alter column display_role set not null;

do $$ begin
  alter table public.profiles add constraint profiles_display_role_chk check (display_role in ('player', 'admin')) not valid;
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_name_color_chk check (name_color is null or name_color ~ '^#[0-9a-fA-F]{6}$') not valid;
exception when duplicate_object then null; end $$;

/* ───────── Protección: ningún jugador puede escribir en profiles desde el cliente ───────── */
revoke insert, update, delete on public.profiles from anon, authenticated;

-- Defensa extra (por si algún día se concede escritura): el rol y el color solo los cambia el SQL Editor o service_role.
create or replace function public.protect_profile_staff_fields() returns trigger language plpgsql as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.display_role := 'player'; new.name_color := null;
    elsif new.display_role is distinct from old.display_role or new.name_color is distinct from old.name_color then
      raise exception 'display_role y name_color no se pueden modificar' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_profile_staff_fields on public.profiles;
create trigger protect_profile_staff_fields before insert or update on public.profiles
  for each row execute function public.protect_profile_staff_fields();

/* ───────── Funciones de lectura: ahora devuelven display_role y name_color reales ───────── */
drop function if exists public.get_profiles(uuid[]);
create function public.get_profiles(ids uuid[])
returns table (id uuid, username text, avatar text, frame text, title text, rating integer, level_xp integer, streak integer, equipped jsonb, online boolean, display_role text, name_color text)
language sql security definer set search_path = public stable as $$
  select p.id, coalesce(p.username, p.name), p.avatar, p.frame, p.title, p.rating, p.xp, p.streak, p.equipped, p.last_seen > now() - interval '2 minutes', p.display_role, p.name_color
  from public.profiles p where p.id = any(ids) and cardinality(ids) <= 50
$$;

drop function if exists public.search_users(text);
create function public.search_users(q text)
returns table (id uuid, username text, avatar text, frame text, rating integer, online boolean, display_role text, name_color text)
language sql security definer set search_path = public stable as $$
  select p.id, p.username, p.avatar, p.frame, p.rating, p.last_seen > now() - interval '2 minutes', p.display_role, p.name_color
  from public.profiles p
  where length(trim(q)) >= 2 and p.username is not null and p.username ilike replace(replace(trim(q), '%', ''), '_', '\_') || '%'
    and p.id <> auth.uid()
    and not exists (select 1 from public.blocks b where b.user_id = p.id and b.blocked_id = auth.uid())
  order by p.last_seen desc limit 20
$$;

drop function if exists public.public_profile(uuid);
create function public.public_profile(uid uuid)
returns table (id uuid, username text, avatar text, frame text, title text, rating integer, peak_rating integer, xp integer, games integer, wins integer, ranked_games integer, ranked_wins integer, streak integer, best_streak integer, totals jsonb, created_at timestamptz, online boolean, achievements text[], display_role text, name_color text)
language sql security definer set search_path = public stable as $$
  select p.id, p.username, p.avatar, p.frame, p.title, p.rating, p.peak_rating, p.xp, p.games, p.wins, p.ranked_games, p.ranked_wins, p.streak, p.best_streak, p.totals, p.created_at,
         p.last_seen > now() - interval '2 minutes',
         coalesce((select array_agg(a.achievement_id) from public.user_achievements a where a.user_id = p.id), '{}'),
         p.display_role, p.name_color
  from public.profiles p where p.id = uid
$$;

drop function if exists public.list_friends();
create function public.list_friends()
returns table (id uuid, username text, avatar text, frame text, rating integer, online boolean, status text, incoming boolean, room_code text, display_role text, name_color text)
language sql security definer set search_path = public stable as $$
  select p.id, p.username, p.avatar, p.frame, p.rating, p.last_seen > now() - interval '2 minutes', f.status, (f.addressee = auth.uid()),
         (select r.code from public.room_players rp join public.rooms r on r.id = rp.room_id where rp.user_id = p.id and r.status = 'lobby' order by rp.joined_at desc limit 1),
         p.display_role, p.name_color
  from public.friends f join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
  where f.requester = auth.uid() or f.addressee = auth.uid()
$$;

drop function if exists public.recent_players();
create function public.recent_players()
returns table (id uuid, username text, avatar text, frame text, rating integer, last_played timestamptz, display_role text, name_color text)
language sql security definer set search_path = public stable as $$
  select p.id, p.username, p.avatar, p.frame, p.rating, max(m.finished_at), p.display_role, p.name_color
  from public.match_players me
  join public.match_results m on m.room_id = me.room_id
  join public.match_players o on o.room_id = me.room_id and o.user_id <> me.user_id
  join public.profiles p on p.id = o.user_id
  where me.user_id = auth.uid() and p.username is not null
  group by p.id, p.username, p.avatar, p.frame, p.rating, p.display_role, p.name_color order by max(m.finished_at) desc limit 20
$$;

drop function if exists public.leaderboard(text, text, integer);
create function public.leaderboard(kind text, period text default 'all', lim integer default 50)
returns table (pos integer, user_id uuid, username text, avatar text, frame text, title text, rating integer, value numeric, games integer, display_role text, name_color text)
language plpgsql security definer set search_path = public stable as $$
declare since timestamptz;
begin
  if period = 'week' then since := now() - interval '7 days';
  elsif period = 'season' then select starts_at into since from public.seasons order by id desc limit 1;
  else since := 'epoch'; end if;
  return query
  with agg as (
    select mp.user_id as uid, count(*)::int as g, count(*) filter (where mp.place = 1)::int as w, coalesce(sum(mp.rating_delta), 0)::int as d
    from public.match_players mp join public.match_results m on m.room_id = mp.room_id
    where m.valid and m.finished_at >= since group by mp.user_id
  ), base as (
    select p.id, p.username, p.avatar, p.frame, p.title, p.rating, coalesce(a.g, 0) as g, coalesce(a.w, 0) as w, coalesce(a.d, 0) as d, p.streak, p.best_streak, p.display_role, p.name_color
    from public.profiles p left join agg a on a.uid = p.id
    where p.username is not null
      and (kind <> 'friends_rating' or p.id = auth.uid() or exists (select 1 from public.friends f where f.status = 'accepted' and ((f.requester = auth.uid() and f.addressee = p.id) or (f.addressee = auth.uid() and f.requester = p.id))))
  ), scored as (
    select b.*, case kind
      when 'wins' then b.w::numeric
      when 'streak_best' then b.best_streak::numeric
      when 'streak_active' then b.streak::numeric
      when 'winrate' then case when b.g >= 10 then round(100.0 * b.w / b.g, 1) else null end
      when 'rating' then case when period = 'week' then b.d::numeric else b.rating::numeric end
      else b.rating::numeric end as v
    from base b
  )
  -- El rol NO influye en el orden: la clasificación depende solo del rendimiento competitivo.
  select (row_number() over (order by s.v desc, s.rating desc))::int, s.id, s.username, s.avatar, s.frame, s.title, s.rating, s.v, s.g, s.display_role, s.name_color
  from scored s where s.v is not null and (s.v > 0 or kind in ('rating','friends_rating'))
  order by s.v desc, s.rating desc limit least(lim, 100);
end $$;

drop function if exists public.list_public_rooms();
create function public.list_public_rooms()
returns table (id uuid, code text, name text, host_name text, players integer, max_players integer, status text, created_at timestamptz, host_role text, host_color text)
language sql security definer stable set search_path = public as $$
  select r.id, r.code,
         coalesce(r.name, 'Sala de ' || coalesce(hp.name, 'Jugador')),
         coalesce(hp.name, 'Jugador'),
         (select count(*)::int from public.room_players x where x.room_id = r.id) + coalesce(jsonb_array_length(r.bots), 0),
         6, r.status, r.created_at, pr.display_role, pr.name_color
  from public.rooms r
  left join public.room_players hp on hp.room_id = r.id and hp.user_id = r.host
  left join public.profiles pr on pr.id = r.host
  where r.is_public and not r.ranked and r.status = 'lobby' and r.created_at > now() - interval '12 hours'
  order by r.created_at desc limit 50
$$;

revoke all on function public.get_profiles(uuid[]), public.search_users(text), public.public_profile(uuid), public.list_friends(), public.recent_players(), public.leaderboard(text, text, integer), public.list_public_rooms() from public, anon;
grant execute on function public.get_profiles(uuid[]), public.search_users(text), public.public_profile(uuid), public.list_friends(), public.recent_players(), public.leaderboard(text, text, integer), public.list_public_rooms() to authenticated, service_role;

/* ───────── Cómo nombrar a un administrador (SQL Editor, rol postgres) ─────────
   update public.profiles set display_role = 'admin', name_color = '#ff2d2d' where username = 'TuUsuario';
   Para quitarlo:
   update public.profiles set display_role = 'player', name_color = null where username = 'TuUsuario';
*/
