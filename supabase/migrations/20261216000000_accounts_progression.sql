-- MONOPOLY CREATOR · cuentas, perfiles, competitivo, temporadas, misiones, tienda, social
-- Ejecutar UNA vez en Supabase → SQL Editor (después de 20261213… y 20261215…). Es idempotente (se puede repetir).
-- Regla de oro: el navegador solo LEE (y solo lo permitido por RLS / funciones). Toda escritura de progreso pasa por la Edge Function (service_role).

/* ───────── Perfiles ───────── */
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists avatar text not null default 'av_hat';
alter table public.profiles add column if not exists frame text not null default 'fr_none';
alter table public.profiles add column if not exists title text not null default 'ti_rookie';
alter table public.profiles add column if not exists equipped jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists xp integer not null default 0 check (xp >= 0);
alter table public.profiles add column if not exists coins integer not null default 0 check (coins >= 0);
alter table public.profiles add column if not exists rating integer not null default 1000 check (rating >= 0);
alter table public.profiles add column if not exists peak_rating integer not null default 1000;
alter table public.profiles add column if not exists ranked_games integer not null default 0;
alter table public.profiles add column if not exists ranked_wins integer not null default 0;
alter table public.profiles add column if not exists games integer not null default 0;
alter table public.profiles add column if not exists wins integer not null default 0;
alter table public.profiles add column if not exists streak integer not null default 0;
alter table public.profiles add column if not exists best_streak integer not null default 0;
alter table public.profiles add column if not exists last_win_day date;
alter table public.profiles add column if not exists rewarded_today integer not null default 0;
alter table public.profiles add column if not exists rewarded_day date;
alter table public.profiles add column if not exists totals jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists last_seen timestamptz not null default now();
alter table public.profiles add column if not exists last_name_change timestamptz;
create unique index if not exists profiles_username_uq on public.profiles (lower(username)) where username is not null;
create index if not exists profiles_rating_idx on public.profiles (rating desc);

-- Antes el perfil era editable por su dueño: ahora solo se lee (si no, cualquiera se daría monedas).
drop policy if exists "perfil propio" on public.profiles;
drop policy if exists "perfil propio lectura" on public.profiles;
create policy "perfil propio lectura" on public.profiles for select to authenticated using (id = auth.uid());

/* ───────── Temporadas ───────── */
create table if not exists public.seasons (
  id integer primary key,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null
);
create table if not exists public.season_history (
  season integer not null references public.seasons(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  final_rating integer not null,
  rank_id text not null,
  games integer not null default 0,
  wins integer not null default 0,
  rewarded boolean not null default false,
  primary key (season, user_id)
);
create table if not exists public.season_stats (
  season integer not null references public.seasons(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  games integer not null default 0,
  wins integer not null default 0,
  primary key (season, user_id)
);

-- Rango por puntos (misma tabla que supabase/functions/_shared/engine/progression.ts → RANKS; mantener sincronizadas).
create or replace function public.rank_id_of(pts integer) returns text language sql immutable as $$
  select case when pts >= 4000 then 'tycoon' when pts >= 3500 then 'grandmaster' when pts >= 3000 then 'master'
    when pts >= 2500 then 'diamond' when pts >= 2000 then 'platinum' when pts >= 1500 then 'gold'
    when pts >= 1000 then 'silver' when pts >= 500 then 'bronze' else 'iron' end
$$;

-- Devuelve la temporada vigente; si venció, la cierra (historial + reinicio parcial ×0,6 hacia 1000) y abre otra de 60 días.
create or replace function public.ensure_season() returns integer language plpgsql security definer set search_path = public as $$
declare cur record; nid integer;
begin
  select * into cur from public.seasons order by id desc limit 1;
  if cur is null then
    insert into public.seasons(id, starts_at, ends_at) values (1, now(), now() + interval '60 days') returning id into nid; return nid;
  end if;
  if now() < cur.ends_at then return cur.id; end if;
  perform pg_advisory_xact_lock(7771);
  select * into cur from public.seasons order by id desc limit 1;
  if now() < cur.ends_at then return cur.id; end if;
  insert into public.season_history(season, user_id, final_rating, rank_id, games, wins)
    select cur.id, p.id, p.rating, public.rank_id_of(p.rating), coalesce(s.games, 0), coalesce(s.wins, 0)
    from public.profiles p left join public.season_stats s on s.user_id = p.id and s.season = cur.id
    where p.ranked_games > 0 on conflict do nothing;
  update public.profiles set rating = round(1000 + (rating - 1000) * 0.6)::int where ranked_games > 0;
  insert into public.seasons(id, starts_at, ends_at) values (cur.id + 1, now(), now() + interval '60 days');
  return cur.id + 1;
end $$;
revoke all on function public.ensure_season() from public, anon;
grant execute on function public.ensure_season() to authenticated, service_role;

/* ───────── Partidas terminadas (idempotente: una fila por sala) ───────── */
create table if not exists public.match_results (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  finished_at timestamptz not null default now(),
  ranked boolean not null default false,
  mode text not null default 'classic',
  season integer,
  turns integer not null default 0,
  rounds integer not null default 0,
  valid boolean not null default false,
  winner uuid,
  summary jsonb not null default '{}'::jsonb
);
create table if not exists public.match_players (
  room_id uuid not null references public.match_results(room_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  place integer not null,
  rating_before integer,
  rating_delta integer not null default 0,
  xp integer not null default 0,
  coins integer not null default 0,
  abandoned boolean not null default false,
  stats jsonb not null default '{}'::jsonb,
  primary key (room_id, user_id)
);
create index if not exists match_players_user_idx on public.match_players (user_id);

/* ───────── Misiones, logros, inventario ───────── */
create table if not exists public.user_missions (
  user_id uuid not null references auth.users(id) on delete cascade,
  mission_id text not null,
  period_key text not null,
  progress integer not null default 0,
  target integer not null,
  claimed boolean not null default false,
  primary key (user_id, mission_id, period_key)
);
create table if not exists public.user_achievements (
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);
create table if not exists public.inventory (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null,
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

/* ───────── Social ───────── */
create table if not exists public.friends (
  requester uuid not null references auth.users(id) on delete cascade,
  addressee uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
create index if not exists friends_addr_idx on public.friends (addressee);
create table if not exists public.blocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  primary key (user_id, blocked_id)
);
create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists invites_to_idx on public.invites (to_user, created_at desc);
create table if not exists public.room_messages (
  id bigserial primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  kind text not null default 'chat' check (kind in ('chat','emote')),
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists room_messages_room_idx on public.room_messages (room_id, id desc);

/* ───────── Matchmaking ───────── */
create table if not exists public.mm_queue (
  user_id uuid primary key references auth.users(id) on delete cascade,
  rating integer not null,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  matched_room uuid references public.rooms(id) on delete set null
);

/* ───────── Columnas nuevas en salas ───────── */
alter table public.rooms add column if not exists ranked boolean not null default false;
alter table public.rooms add column if not exists bots jsonb not null default '[]'::jsonb;
alter table public.rooms add column if not exists next_room uuid references public.rooms(id) on delete set null;
alter table public.rooms add column if not exists mode text not null default 'classic';

/* ───────── RLS ───────── */
alter table public.seasons enable row level security;
alter table public.season_history enable row level security;
alter table public.season_stats enable row level security;
alter table public.match_results enable row level security;
alter table public.match_players enable row level security;
alter table public.user_missions enable row level security;
alter table public.user_achievements enable row level security;
alter table public.inventory enable row level security;
alter table public.friends enable row level security;
alter table public.blocks enable row level security;
alter table public.invites enable row level security;
alter table public.room_messages enable row level security;
alter table public.mm_queue enable row level security;

drop policy if exists "temporadas públicas" on public.seasons;
create policy "temporadas públicas" on public.seasons for select to authenticated using (true);
drop policy if exists "mi historial" on public.season_history;
create policy "mi historial" on public.season_history for select to authenticated using (user_id = auth.uid());
drop policy if exists "mis stats de temporada" on public.season_stats;
create policy "mis stats de temporada" on public.season_stats for select to authenticated using (user_id = auth.uid());
drop policy if exists "mis partidas" on public.match_players;
create policy "mis partidas" on public.match_players for select to authenticated using (user_id = auth.uid());
drop policy if exists "resultados de mis salas" on public.match_results;
create policy "resultados de mis salas" on public.match_results for select to authenticated using (public.is_room_member(room_id));
drop policy if exists "mis misiones" on public.user_missions;
create policy "mis misiones" on public.user_missions for select to authenticated using (user_id = auth.uid());
drop policy if exists "mis logros" on public.user_achievements;
create policy "mis logros" on public.user_achievements for select to authenticated using (user_id = auth.uid());
drop policy if exists "mi inventario" on public.inventory;
create policy "mi inventario" on public.inventory for select to authenticated using (user_id = auth.uid());
drop policy if exists "mis amistades" on public.friends;
create policy "mis amistades" on public.friends for select to authenticated using (requester = auth.uid() or addressee = auth.uid());
drop policy if exists "mis bloqueos" on public.blocks;
create policy "mis bloqueos" on public.blocks for select to authenticated using (user_id = auth.uid());
drop policy if exists "mis invitaciones" on public.invites;
create policy "mis invitaciones" on public.invites for select to authenticated using (to_user = auth.uid() or from_user = auth.uid());
drop policy if exists "chat de mi sala" on public.room_messages;
create policy "chat de mi sala" on public.room_messages for select to authenticated using (public.is_room_member(room_id));
drop policy if exists "mi cola" on public.mm_queue;
create policy "mi cola" on public.mm_queue for select to authenticated using (user_id = auth.uid());
-- Ningún cliente tiene políticas de INSERT/UPDATE/DELETE en estas tablas: solo la Edge Function (service_role) escribe.

-- Tiempo real para el chat/emotes (respeta RLS: solo los miembros de la sala reciben los mensajes).
do $$ begin
  alter publication supabase_realtime add table public.room_messages;
exception when duplicate_object then null; when undefined_object then null; end $$;

/* ───────── Funciones de lectura segura (datos públicos de otros jugadores) ───────── */
create or replace function public.get_profiles(ids uuid[])
returns table (id uuid, username text, avatar text, frame text, title text, rating integer, level_xp integer, streak integer, equipped jsonb, online boolean)
language sql security definer set search_path = public stable as $$
  select p.id, coalesce(p.username, p.name), p.avatar, p.frame, p.title, p.rating, p.xp, p.streak, p.equipped, p.last_seen > now() - interval '2 minutes'
  from public.profiles p where p.id = any(ids) and cardinality(ids) <= 50
$$;
create or replace function public.search_users(q text)
returns table (id uuid, username text, avatar text, frame text, rating integer, online boolean)
language sql security definer set search_path = public stable as $$
  select p.id, p.username, p.avatar, p.frame, p.rating, p.last_seen > now() - interval '2 minutes'
  from public.profiles p
  where length(trim(q)) >= 2 and p.username is not null and p.username ilike replace(replace(trim(q), '%', ''), '_', '\_') || '%'
    and p.id <> auth.uid()
    and not exists (select 1 from public.blocks b where b.user_id = p.id and b.blocked_id = auth.uid())
  order by p.last_seen desc limit 20
$$;
create or replace function public.public_profile(uid uuid)
returns table (id uuid, username text, avatar text, frame text, title text, rating integer, peak_rating integer, xp integer, games integer, wins integer, ranked_games integer, ranked_wins integer, streak integer, best_streak integer, totals jsonb, created_at timestamptz, online boolean, achievements text[])
language sql security definer set search_path = public stable as $$
  select p.id, p.username, p.avatar, p.frame, p.title, p.rating, p.peak_rating, p.xp, p.games, p.wins, p.ranked_games, p.ranked_wins, p.streak, p.best_streak, p.totals, p.created_at,
         p.last_seen > now() - interval '2 minutes',
         coalesce((select array_agg(a.achievement_id) from public.user_achievements a where a.user_id = p.id), '{}')
  from public.profiles p where p.id = uid
$$;
create or replace function public.touch_presence() returns void language sql security definer set search_path = public as $$
  update public.profiles set last_seen = now() where id = auth.uid()
$$;
create or replace function public.list_friends()
returns table (id uuid, username text, avatar text, frame text, rating integer, online boolean, status text, incoming boolean, room_code text)
language sql security definer set search_path = public stable as $$
  select p.id, p.username, p.avatar, p.frame, p.rating, p.last_seen > now() - interval '2 minutes', f.status, (f.addressee = auth.uid()),
         (select r.code from public.room_players rp join public.rooms r on r.id = rp.room_id where rp.user_id = p.id and r.status = 'lobby' order by rp.joined_at desc limit 1)
  from public.friends f join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
  where f.requester = auth.uid() or f.addressee = auth.uid()
$$;
create or replace function public.recent_players()
returns table (id uuid, username text, avatar text, frame text, rating integer, last_played timestamptz)
language sql security definer set search_path = public stable as $$
  select p.id, p.username, p.avatar, p.frame, p.rating, max(m.finished_at)
  from public.match_players me
  join public.match_results m on m.room_id = me.room_id
  join public.match_players o on o.room_id = me.room_id and o.user_id <> me.user_id
  join public.profiles p on p.id = o.user_id
  where me.user_id = auth.uid() and p.username is not null
  group by p.id, p.username, p.avatar, p.frame, p.rating order by max(m.finished_at) desc limit 20
$$;
create or replace function public.my_history(lim integer default 20)
returns table (room_id uuid, finished_at timestamptz, mode text, ranked boolean, place integer, players integer, rating_delta integer, xp integer, coins integer)
language sql security definer set search_path = public stable as $$
  select m.room_id, m.finished_at, m.mode, m.ranked, mp.place, (select count(*)::int from public.match_players x where x.room_id = m.room_id), mp.rating_delta, mp.xp, mp.coins
  from public.match_players mp join public.match_results m on m.room_id = mp.room_id
  where mp.user_id = auth.uid() order by m.finished_at desc limit least(lim, 50)
$$;

-- Clasificaciones. kind: rating | wins | streak_best | streak_active | winrate | friends_rating. period: week | season | all
create or replace function public.leaderboard(kind text, period text default 'all', lim integer default 50)
returns table (pos integer, user_id uuid, username text, avatar text, frame text, title text, rating integer, value numeric, games integer)
language plpgsql security definer set search_path = public stable as $$
declare since timestamptz; sid integer;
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
    select p.id, p.username, p.avatar, p.frame, p.title, p.rating, coalesce(a.g, 0) as g, coalesce(a.w, 0) as w, coalesce(a.d, 0) as d, p.streak, p.best_streak
    from public.profiles p left join agg a on a.uid = p.id
    where p.username is not null
      and (kind <> 'friends_rating' or p.id = auth.uid() or exists (select 1 from public.friends f where f.status = 'accepted' and ((f.requester = auth.uid() and f.addressee = p.id) or (f.addressee = auth.uid() and f.requester = p.id))))
  ), scored as (
    select b.*, case kind
      when 'wins' then b.w::numeric
      when 'streak_best' then b.best_streak::numeric
      when 'streak_active' then b.streak::numeric
      when 'winrate' then case when b.g >= 10 then round(100.0 * b.w / b.g, 1) else null end   -- mínimo 10 partidas para el % de victorias
      when 'rating' then case when period = 'week' then b.d::numeric else b.rating::numeric end
      else b.rating::numeric end as v
    from base b
  )
  select (row_number() over (order by s.v desc, s.rating desc))::int, s.id, s.username, s.avatar, s.frame, s.title, s.rating, s.v, s.g
  from scored s where s.v is not null and (s.v > 0 or kind in ('rating','friends_rating'))
  order by s.v desc, s.rating desc limit least(lim, 100);
end $$;

/* ───────── Aplicación atómica de recompensas de UNA partida a UN jugador ───────── */
create or replace function public.apply_match_result(
  p_user uuid, p_room uuid, p_place integer, p_rating_before integer, p_delta integer, p_xp integer, p_coins integer,
  p_win boolean, p_ranked boolean, p_abandoned boolean, p_stats jsonb, p_season integer, p_count_streak boolean
) returns void language plpgsql security definer set search_path = public as $$
declare t jsonb; k text;
begin
  insert into public.match_players(room_id, user_id, place, rating_before, rating_delta, xp, coins, abandoned, stats)
    values (p_room, p_user, p_place, p_rating_before, p_delta, p_xp, p_coins, p_abandoned, p_stats) on conflict do nothing;
  if not found then return; end if; -- ya aplicado (idempotente)
  update public.profiles set
    xp = xp + p_xp, coins = coins + p_coins, games = games + 1, wins = wins + (case when p_win then 1 else 0 end),
    rating = case when p_ranked then greatest(0, rating + p_delta) else rating end,
    peak_rating = case when p_ranked then greatest(peak_rating, greatest(0, rating + p_delta)) else peak_rating end,
    ranked_games = ranked_games + (case when p_ranked then 1 else 0 end),
    ranked_wins = ranked_wins + (case when p_ranked and p_win then 1 else 0 end),
    streak = case when p_count_streak then (case when p_win then streak + 1 else 0 end) else streak end,
    best_streak = case when p_count_streak and p_win then greatest(best_streak, streak + 1) else best_streak end,
    last_win_day = case when p_win then current_date else last_win_day end,
    rewarded_day = current_date,
    rewarded_today = case when rewarded_day = current_date then rewarded_today + 1 else 1 end,
    totals = (select coalesce(jsonb_object_agg(key, coalesce((totals ->> key)::numeric, 0) + coalesce((p_stats ->> key)::numeric, 0)), '{}'::jsonb)
              from (select unnest(array['rent','paid','spent','bought','trades','cards','jail','houses','hotels']) as key) ks)
      || (select coalesce(jsonb_object_agg(key, greatest(coalesce((totals ->> key)::numeric, 0), coalesce((p_stats ->> key)::numeric, 0))), '{}'::jsonb)
          from (select unnest(array['biggest']) as key) ks2)
  where id = p_user;
  if p_ranked and p_season is not null then
    insert into public.season_stats(season, user_id, games, wins) values (p_season, p_user, 1, case when p_win then 1 else 0 end)
    on conflict (season, user_id) do update set games = season_stats.games + 1, wins = season_stats.wins + (case when p_win then 1 else 0 end);
  end if;
end $$;
revoke all on function public.apply_match_result(uuid, uuid, integer, integer, integer, integer, integer, boolean, boolean, boolean, jsonb, integer, boolean) from public, anon, authenticated;
grant execute on function public.apply_match_result(uuid, uuid, integer, integer, integer, integer, integer, boolean, boolean, boolean, jsonb, integer, boolean) to service_role;

create or replace function public.bump_mission(p_user uuid, p_id text, p_period text, p_amount integer, p_target integer) returns void
language sql security definer set search_path = public as $$
  insert into public.user_missions(user_id, mission_id, period_key, progress, target) values (p_user, p_id, p_period, least(p_target, p_amount), p_target)
  on conflict (user_id, mission_id, period_key) do update set progress = least(user_missions.target, user_missions.progress + p_amount) where not user_missions.claimed
$$;
revoke all on function public.bump_mission(uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.bump_mission(uuid, text, text, integer, integer) to service_role;

-- Funciones de lectura: solo usuarios autenticados.
revoke all on function public.get_profiles(uuid[]), public.search_users(text), public.public_profile(uuid), public.touch_presence(),
  public.list_friends(), public.recent_players(), public.my_history(integer), public.leaderboard(text, text, integer) from public, anon;
grant execute on function public.get_profiles(uuid[]), public.search_users(text), public.public_profile(uuid), public.touch_presence(),
  public.list_friends(), public.recent_players(), public.my_history(integer), public.leaderboard(text, text, integer) to authenticated;

/* ───────── Recompensas y compras (atómicas, solo service_role) ───────── */
create or replace function public.grant_reward(p_user uuid, p_xp integer, p_coins integer) returns void
language sql security definer set search_path = public as $$
  update public.profiles set xp = xp + greatest(p_xp, 0), coins = coins + greatest(p_coins, 0) where id = p_user
$$;
create or replace function public.buy_item(p_user uuid, p_item text, p_price integer) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.inventory where user_id = p_user and item_id = p_item) then return false; end if;
  update public.profiles set coins = coins - p_price where id = p_user and coins >= p_price;
  if not found then return false; end if;
  insert into public.inventory(user_id, item_id) values (p_user, p_item) on conflict do nothing;
  return true;
end $$;
revoke all on function public.grant_reward(uuid, integer, integer), public.buy_item(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.grant_reward(uuid, integer, integer), public.buy_item(uuid, text, integer) to service_role;

/* ───────── Explorador de salas: solo salas en espera (al empezar la partida dejan de aparecer) y cuenta los bots ───────── */
create or replace function public.list_public_rooms()
returns table (id uuid, code text, name text, host_name text, players integer, max_players integer, status text, created_at timestamptz)
language sql security definer stable set search_path = public as $$
  select r.id, r.code,
         coalesce(r.name, 'Sala de ' || coalesce(hp.name, 'Jugador')),
         coalesce(hp.name, 'Jugador'),
         (select count(*)::int from public.room_players x where x.room_id = r.id) + coalesce(jsonb_array_length(r.bots), 0),
         6, r.status, r.created_at
  from public.rooms r
  left join public.room_players hp on hp.room_id = r.id and hp.user_id = r.host
  where r.is_public and not r.ranked and r.status = 'lobby' and r.created_at > now() - interval '12 hours'
  order by r.created_at desc limit 50
$$;
revoke all on function public.list_public_rooms() from public, anon;
grant execute on function public.list_public_rooms() to authenticated;
