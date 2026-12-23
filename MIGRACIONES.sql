-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
-- TOÑOPOLY 2.0 · MIGRACIONES NUEVAS (en orden)
-- Contiene: 20261226000000_bots_reliability.sql
--
-- CÓMO USARLO
--   1. Supabase → SQL Editor → New query → pega TODO este archivo → Run.
--   2. Ejecútalo ANTES de desplegar la Edge Function «api» (npx supabase functions deploy api --no-verify-jwt).
--   3. Es seguro ejecutarlo más de una vez: todo usa «if not exists» / «create or replace».
--
-- QUÉ NO HACE
--   No borra tablas ni datos (sin DROP TABLE, TRUNCATE ni borrados masivos), no reinicia saldos, no toca pagos, perfiles, inventarios ni estadísticas.
--   Si falta algo anterior, se detiene con un mensaje que dice qué migración ejecutar primero.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════

-- ───────── 20261226000000_bots_reliability.sql ─────────
-- TOÑOPOLY 2.0 · Fase 2 · Fiabilidad de salas, bots y turnos
--
-- CAUSA RAÍZ DE LOS BOTS CONGELADOS
--   Cada jugada de un bot pasa por la función `tick`, que la guardaba en `game_actions` con `user_id = 'bot-xxxxxxxx'`.
--   Esa columna es `uuid`: PostgreSQL rechazaba el valor (22P02), la jugada nunca se registraba y el turno del bot no avanzaba.
--   Además, `addBot`/`removeBot` leían la lista de bots, la modificaban y la reescribían sin comprobar el error ni bloquear la sala,
--   así que dos solicitudes simultáneas (doble clic) se pisaban o respondían "ok" sin haber guardado nada.
--
-- QUÉ HACE ESTA MIGRACIÓN (todo aditivo, idempotente y compatible con los datos y con la versión anterior de la Edge Function):
--   1. `game_actions`: `actor_id` (texto), `actor_type` ('human' | 'bot' | 'system') y `user_id` opcional. Solo las acciones de humanos llevan `user_id`.
--      Un disparador rellena `actor_id` cuando la función antigua inserta sin él, así que nada se rompe entre ejecutar esto y redesplegar `api`.
--   2. `rooms.lobby_version`, `game_states.due_at`, `room_players.seen_at`: versiones para evitar sobrescrituras y datos para recuperar turnos.
--   3. Funciones atómicas (bloquean la fila de la sala): lobby_add_bot, lobby_fill_bots, lobby_remove_bot, lobby_update_bot, lobby_clear_bots,
--      lobby_set_replace, lobby_join, lobby_leave, lobby_set_player, room_start y game_apply (jugada + versión + historial en UNA transacción).
--   4. `server_log`: bitácora de errores del servidor para diagnóstico (solo la lee/escribe la Edge Function con service_role).
--   5. due_rooms / stale_playing_rooms / pending_finalize: consultas para la recuperación de turnos con pg_cron (ver supabase/cron/).
--   No borra datos, no reinicia nada y no cambia saldos, compras ni pagos.

-- 0 · Comprobaciones previas ------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.rooms') is null or to_regclass('public.room_players') is null
     or to_regclass('public.game_states') is null or to_regclass('public.game_actions') is null then
    raise exception 'Faltan las tablas base (rooms, room_players, game_states, game_actions): ejecuta primero las migraciones anteriores.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'rooms' and column_name = 'bots') then
    raise exception 'Falta rooms.bots: ejecuta primero 20261216000000_accounts_progression.sql';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'rooms' and column_name = 'max_players') then
    raise exception 'Falta rooms.max_players: ejecuta primero 20261220000000_room_capacity.sql';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'room_players' and column_name = 'token_set') then
    raise exception 'Falta room_players.token_set: ejecuta primero 20261221000000_room_piece_flag.sql';
  end if;
end $$;

-- 1 · Quién ejecutó cada jugada ---------------------------------------------------------------------------------------------
alter table public.game_actions add column if not exists actor_id text;
alter table public.game_actions add column if not exists actor_type text not null default 'human';
alter table public.game_actions alter column user_id drop not null;
-- Hasta hoy el historial solo pudo guardar jugadas de humanos (las de los bots fallaban), así que el relleno es exacto.
update public.game_actions set actor_id = user_id::text where actor_id is null and user_id is not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.game_actions'::regclass and conname = 'game_actions_actor_chk') then
    alter table public.game_actions add constraint game_actions_actor_chk check (
      actor_type in ('human', 'bot', 'system')
      and actor_id is not null and char_length(actor_id) between 1 and 64
      and ((actor_type = 'human' and user_id is not null and actor_id = user_id::text)   -- una acción humana siempre tiene su cuenta
        or (actor_type <> 'human' and user_id is null))                                  -- bots y servidor NUNCA se atribuyen a una cuenta
    );
  end if;
end $$;

create or replace function public.game_actions_fill_actor() returns trigger language plpgsql as $$
begin
  if new.actor_id is null and new.user_id is not null then new.actor_id := new.user_id::text; end if;
  return new;
end $$;
drop trigger if exists game_actions_fill_actor on public.game_actions;
create trigger game_actions_fill_actor before insert on public.game_actions for each row execute function public.game_actions_fill_actor();

create index if not exists game_actions_room_version_idx on public.game_actions (room_id, version);

-- 2 · Versiones y datos para recuperar turnos ---------------------------------------------------------------------------------
alter table public.rooms add column if not exists lobby_version integer not null default 0;           -- sube con cada cambio de la sala de espera
alter table public.game_states add column if not exists due_at timestamptz;                           -- cuándo vence la siguiente acción automática
alter table public.room_players add column if not exists seen_at timestamptz;                         -- último latido de ese jugador (touch_room)
create index if not exists game_states_due_idx on public.game_states (due_at) where due_at is not null;

update public.game_states gs set due_at = to_timestamp(((gs.state -> 'timer' ->> 'deadline')::numeric) / 1000.0)
  from public.rooms r
 where r.id = gs.room_id and r.status = 'playing' and gs.due_at is null
   and (gs.state -> 'timer' ->> 'deadline') ~ '^[0-9]+(\.[0-9]+)?$';

-- 3 · Bitácora de errores del servidor ---------------------------------------------------------------------------------------
create table if not exists public.server_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  level text not null default 'error' check (level in ('info', 'warn', 'error')),
  op text,
  room_id uuid,
  user_id uuid,
  code text,
  message text not null,
  detail jsonb
);
create index if not exists server_log_at_idx on public.server_log (at desc);
alter table public.server_log enable row level security;
revoke all on public.server_log from anon, authenticated;
revoke all on sequence public.server_log_id_seq from anon, authenticated;

-- 4 · Auxiliares -----------------------------------------------------------------------------------------------------------
create or replace function public.room_cap(p_max integer, p_config jsonb) returns integer language sql immutable as $$
  select least(coalesce(p_max, 8), case when jsonb_array_length(coalesce(p_config -> 'board', '[]'::jsonb)) > 40 then 6 else 8 end)
$$;

-- Fichas o colores ya ocupados en la sala (jugadores y bots). `p_except` excluye a un jugador (para cambiar la propia ficha).
create or replace function public._room_taken(p_room uuid, p_bots jsonb, p_field text, p_except uuid default null) returns text[]
language sql stable as $$
  select coalesce(array_agg(v), '{}'::text[]) from (
    select (case when p_field = 'token' then token else color end) as v from public.room_players
     where room_id = p_room and (p_except is null or user_id <> p_except)
    union all
    select b ->> p_field from jsonb_array_elements(coalesce(p_bots, '[]'::jsonb)) b
  ) x where v is not null
$$;

create or replace function public._first_free(p_pool text[], p_taken text[]) returns text language sql immutable as $$
  select coalesce((select x from unnest(p_pool) with ordinality as t(x, i) where not (x = any (p_taken)) order by i limit 1), p_pool[1])
$$;

-- 5 · Sala de espera: todas las escrituras bloquean la fila de la sala (select … for update) ------------------------------------
-- Respuesta uniforme: jsonb {ok:true,…} o {ok:false,error:'código'}; la Edge Function traduce el código a un mensaje claro.

create or replace function public.lobby_add_bot(
  p_room uuid, p_host uuid, p_bot jsonb, p_names text[], p_name_fmt text, p_tokens text[], p_colors text[], p_req text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.rooms%rowtype; v_bots jsonb; players integer; tok text; col text; nm text; bid text; nb jsonb; n integer; taken_names text[]; prefix text;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'room_not_found'); end if;
  if r.host <> p_host then return jsonb_build_object('ok', false, 'error', 'not_host'); end if;
  if r.status <> 'lobby' then return jsonb_build_object('ok', false, 'error', 'not_lobby'); end if;
  if r.ranked then return jsonb_build_object('ok', false, 'error', 'ranked'); end if;
  v_bots := coalesce(r.bots, '[]'::jsonb);

  -- Idempotencia: un reintento de la MISMA solicitud devuelve el bot que ya se creó en lugar de crear otro.
  if p_req is not null and p_req ~ '^[0-9a-fA-F-]{8,}$' then
    bid := 'bot-' || substr(lower(replace(p_req, '-', '')), 1, 8);
    if exists (select 1 from jsonb_array_elements(v_bots) b where b ->> 'id' = bid) then
      return jsonb_build_object('ok', true, 'duplicate', true, 'bots', v_bots, 'lobby_version', r.lobby_version,
        'bot', (select b from jsonb_array_elements(v_bots) b where b ->> 'id' = bid limit 1));
    end if;
  end if;

  select count(*) into players from public.room_players where room_id = p_room;
  if players + jsonb_array_length(v_bots) >= public.room_cap(r.max_players, r.config) then
    return jsonb_build_object('ok', false, 'error', 'full');
  end if;

  if bid is null or exists (select 1 from jsonb_array_elements(v_bots) b where b ->> 'id' = bid) then
    loop
      bid := 'bot-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
      exit when not exists (select 1 from jsonb_array_elements(v_bots) b where b ->> 'id' = bid);
    end loop;
  end if;

  -- Nombre único en la sala: el primero libre de la lista de candidatos o «Bot {n}» con el menor n libre. El número no se repite
  -- aunque el nivel (que va entre paréntesis) sea distinto, así «Bot 2» siempre es un solo bot.
  select coalesce(array_agg(lower(x)), '{}') into taken_names from (
    select name as x from public.room_players where room_id = p_room
    union all select b ->> 'name' from jsonb_array_elements(v_bots) b) q;
  select c into nm from unnest(coalesce(p_names, '{}'::text[])) with ordinality as t(c, i) where not (lower(c) = any (taken_names)) order by i limit 1;
  if nm is null then
    prefix := split_part(coalesce(nullif(p_name_fmt, ''), 'Bot {n}'), '{n}', 1);
    n := 1;
    loop
      nm := replace(coalesce(nullif(p_name_fmt, ''), 'Bot {n}'), '{n}', n::text);
      exit when not exists (select 1 from unnest(taken_names) x where x = lower(nm) or x = lower(prefix || n::text) or x like lower(prefix || n::text || ' %'));
      n := n + 1;
    end loop;
  end if;

  tok := public._first_free(p_tokens, public._room_taken(p_room, v_bots, 'token'));
  col := public._first_free(p_colors, public._room_taken(p_room, v_bots, 'color'));
  nb := coalesce(p_bot, '{}'::jsonb) || jsonb_build_object('id', bid, 'name', nm, 'token', tok, 'color', col);
  v_bots := v_bots || jsonb_build_array(nb);
  update public.rooms set bots = v_bots, lobby_version = lobby_version + 1 where id = p_room;
  return jsonb_build_object('ok', true, 'bot', nb, 'bots', v_bots, 'lobby_version', r.lobby_version + 1);
end $$;

create or replace function public.lobby_fill_bots(
  p_room uuid, p_host uuid, p_count integer, p_bot jsonb, p_names text[], p_name_fmt text, p_tokens text[], p_colors text[]
) returns jsonb language plpgsql security definer set search_path = public as $$
declare res jsonb; added integer := 0; last_ok jsonb;
begin
  loop
    exit when p_count is not null and added >= p_count;
    res := public.lobby_add_bot(p_room, p_host, p_bot, p_names, p_name_fmt, p_tokens, p_colors, null);
    if (res ->> 'ok')::boolean then added := added + 1; last_ok := res;
    elsif res ->> 'error' = 'full' and added > 0 then exit;
    else return res; end if;
  end loop;
  if last_ok is null then return jsonb_build_object('ok', true, 'added', 0, 'bots', (select coalesce(bots, '[]'::jsonb) from public.rooms where id = p_room)); end if;
  return last_ok || jsonb_build_object('added', added);
end $$;

create or replace function public.lobby_remove_bot(p_room uuid, p_host uuid, p_bot_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.rooms%rowtype; v_bots jsonb; nb jsonb;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'room_not_found'); end if;
  if r.host <> p_host then return jsonb_build_object('ok', false, 'error', 'not_host'); end if;
  if r.status <> 'lobby' then return jsonb_build_object('ok', false, 'error', 'not_lobby'); end if;
  v_bots := coalesce(r.bots, '[]'::jsonb);
  select coalesce(jsonb_agg(b order by o), '[]'::jsonb) into nb from jsonb_array_elements(v_bots) with ordinality as t(b, o) where b ->> 'id' <> p_bot_id;
  if jsonb_array_length(nb) = jsonb_array_length(v_bots) then
    return jsonb_build_object('ok', true, 'removed', false, 'bots', v_bots, 'lobby_version', r.lobby_version); -- ya no estaba: quitar dos veces es inofensivo
  end if;
  update public.rooms set bots = nb, lobby_version = lobby_version + 1 where id = p_room;
  return jsonb_build_object('ok', true, 'removed', true, 'bots', nb, 'lobby_version', r.lobby_version + 1);
end $$;

create or replace function public.lobby_clear_bots(p_room uuid, p_host uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.rooms%rowtype;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'room_not_found'); end if;
  if r.host <> p_host then return jsonb_build_object('ok', false, 'error', 'not_host'); end if;
  if r.status <> 'lobby' then return jsonb_build_object('ok', false, 'error', 'not_lobby'); end if;
  if jsonb_array_length(coalesce(r.bots, '[]'::jsonb)) > 0 then
    update public.rooms set bots = '[]'::jsonb, lobby_version = lobby_version + 1 where id = p_room;
  end if;
  return jsonb_build_object('ok', true, 'bots', '[]'::jsonb, 'lobby_version', r.lobby_version + case when jsonb_array_length(coalesce(r.bots, '[]'::jsonb)) > 0 then 1 else 0 end);
end $$;

-- Cambia campos permitidos de un bot (nivel, personalidad) sin recrearlo ni mover su ficha.
create or replace function public.lobby_update_bot(p_room uuid, p_host uuid, p_bot_id text, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.rooms%rowtype; v_bots jsonb; nb jsonb; safe jsonb;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'room_not_found'); end if;
  if r.host <> p_host then return jsonb_build_object('ok', false, 'error', 'not_host'); end if;
  if r.status <> 'lobby' then return jsonb_build_object('ok', false, 'error', 'not_lobby'); end if;
  v_bots := coalesce(r.bots, '[]'::jsonb);
  if not exists (select 1 from jsonb_array_elements(v_bots) b where b ->> 'id' = p_bot_id) then
    return jsonb_build_object('ok', false, 'error', 'bot_not_found');
  end if;
  -- Solo estas claves se pueden cambiar desde fuera; la identidad (id, ficha, color) no. El nombre solo cambia si sigue siendo único en la sala.
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into safe from jsonb_each(coalesce(p_patch, '{}'::jsonb)) as e(k, v) where k in ('level', 'personality', 'name');
  if (safe ->> 'name') is not null and (
       char_length(coalesce(safe ->> 'name', '')) not between 1 and 30
       or exists (select 1 from public.room_players where room_id = p_room and lower(name) = lower(safe ->> 'name'))
       or exists (select 1 from jsonb_array_elements(v_bots) b where b ->> 'id' <> p_bot_id and lower(b ->> 'name') = lower(safe ->> 'name'))) then
    safe := safe - 'name';
  end if;
  select jsonb_agg(case when b ->> 'id' = p_bot_id then b || safe else b end order by o) into nb from jsonb_array_elements(v_bots) with ordinality as t(b, o);
  update public.rooms set bots = nb, lobby_version = lobby_version + 1 where id = p_room;
  return jsonb_build_object('ok', true, 'bots', nb, 'lobby_version', r.lobby_version + 1);
end $$;

-- «Reemplazar por un bot a quien se ausente»: cambia solo esa regla, sin reescribir toda la configuración desde una lectura vieja.
create or replace function public.lobby_set_replace(p_room uuid, p_host uuid, p_value boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.rooms%rowtype;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'room_not_found'); end if;
  if r.host <> p_host then return jsonb_build_object('ok', false, 'error', 'not_host'); end if;
  if r.status <> 'lobby' then return jsonb_build_object('ok', false, 'error', 'not_lobby'); end if;
  if r.ranked then return jsonb_build_object('ok', false, 'error', 'ranked'); end if;
  update public.rooms set config = jsonb_set(config, '{rules,botReplace}', to_jsonb(coalesce(p_value, false)), true), lobby_version = lobby_version + 1 where id = p_room;
  return jsonb_build_object('ok', true, 'lobby_version', r.lobby_version + 1);
end $$;

-- Entrar a la sala. Con la sala bloqueada se vuelve a comprobar el cupo (jugadores + bots), así dos personas o un bot no pasan del máximo.
create or replace function public.lobby_join(
  p_room uuid, p_user uuid, p_name text, p_prefer text, p_tokens text[], p_colors text[]
) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.rooms%rowtype; v_bots jsonb; players integer; tok text; col text; setf boolean;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'room_not_found'); end if;
  if exists (select 1 from public.room_kicks where room_id = p_room and user_id = p_user) then return jsonb_build_object('ok', false, 'error', 'kicked'); end if;
  if exists (select 1 from public.room_players where room_id = p_room and user_id = p_user) then
    return jsonb_build_object('ok', true, 'existing', true, 'room_id', p_room); -- reconexión
  end if;
  if r.status <> 'lobby' then return jsonb_build_object('ok', false, 'error', 'not_lobby'); end if;
  if r.ranked then return jsonb_build_object('ok', false, 'error', 'ranked'); end if;
  v_bots := coalesce(r.bots, '[]'::jsonb);
  select count(*) into players from public.room_players where room_id = p_room;
  if players + jsonb_array_length(v_bots) >= public.room_cap(r.max_players, r.config) then
    return jsonb_build_object('ok', false, 'error', 'full', 'cap', public.room_cap(r.max_players, r.config));
  end if;
  if p_prefer is not null and not (p_prefer = any (public._room_taken(p_room, v_bots, 'token'))) then tok := p_prefer; setf := true;
  else tok := public._first_free(p_tokens, public._room_taken(p_room, v_bots, 'token')); setf := false; end if;
  col := public._first_free(p_colors, public._room_taken(p_room, v_bots, 'color'));
  insert into public.room_players(room_id, user_id, name, token, color, token_set, seen_at) values (p_room, p_user, p_name, tok, col, setf, now());
  update public.rooms set lobby_version = lobby_version + 1 where id = p_room;
  return jsonb_build_object('ok', true, 'room_id', p_room);
end $$;

-- Salir de la sala de espera: si queda vacía se cierra; si se va el anfitrión, el más antiguo pasa a serlo.
create or replace function public.lobby_leave(p_room uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.rooms%rowtype; left_n integer; nh uuid;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return jsonb_build_object('ok', true, 'gone', true); end if;
  if r.status <> 'lobby' then return jsonb_build_object('ok', true, 'status', r.status); end if;
  delete from public.room_players where room_id = p_room and user_id = p_user;
  select count(*) into left_n from public.room_players where room_id = p_room;
  if left_n = 0 then
    delete from public.rooms where id = p_room;
    return jsonb_build_object('ok', true, 'closed', true);
  end if;
  if r.host = p_user then
    select user_id into nh from public.room_players where room_id = p_room order by joined_at, user_id limit 1;
    update public.rooms set host = nh where id = p_room;
  end if;
  update public.rooms set lobby_version = lobby_version + 1 where id = p_room;
  return jsonb_build_object('ok', true);
end $$;

-- Cambios del propio jugador (nombre, ficha, color) más los movimientos de fichas que provoca (a bots y a otros jugadores), todo junto.
-- `p_expected` = lobby_version con la que la Edge Function calculó el plan: si la sala cambió mientras tanto, responde 'stale' y se recalcula.
create or replace function public.lobby_set_player(
  p_room uuid, p_user uuid, p_expected integer, p_patch jsonb, p_bot_moves jsonb, p_human_moves jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.rooms%rowtype; v_bots jsonb; mv jsonb; v_color text; v_token text; nb jsonb;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'room_not_found'); end if;
  if r.status <> 'lobby' then return jsonb_build_object('ok', false, 'error', 'not_lobby'); end if;
  if not exists (select 1 from public.room_players where room_id = p_room and user_id = p_user) then return jsonb_build_object('ok', false, 'error', 'not_member'); end if;
  if p_expected is not null and r.lobby_version <> p_expected then return jsonb_build_object('ok', false, 'error', 'stale', 'lobby_version', r.lobby_version); end if;
  v_bots := coalesce(r.bots, '[]'::jsonb);
  v_color := p_patch ->> 'color'; v_token := p_patch ->> 'token';
  if v_color is not null and v_color = any (public._room_taken(p_room, v_bots, 'color', p_user)) then return jsonb_build_object('ok', false, 'error', 'color_taken'); end if;
  if v_token is not null and v_token not like '3d:%' and v_token = any (select token from public.room_players where room_id = p_room and user_id <> p_user) then
    return jsonb_build_object('ok', false, 'error', 'token_taken');
  end if;
  for mv in select * from jsonb_array_elements(coalesce(p_bot_moves, '[]'::jsonb)) loop
    select jsonb_agg(case when b ->> 'id' = mv ->> 'id' then b || jsonb_build_object('token', mv ->> 'token') else b end order by o) into nb
      from jsonb_array_elements(v_bots) with ordinality as x(b, o);
    v_bots := coalesce(nb, v_bots);
  end loop;
  for mv in select * from jsonb_array_elements(coalesce(p_human_moves, '[]'::jsonb)) loop
    update public.room_players set token = mv ->> 'token', token_set = coalesce((mv ->> 'token_set')::boolean, false)
     where room_id = p_room and user_id = (mv ->> 'id')::uuid;
  end loop;
  update public.room_players set
    name = coalesce(p_patch ->> 'name', name), token = coalesce(v_token, token), color = coalesce(v_color, color),
    token_set = case when (p_patch ->> 'token_set') is not null then (p_patch ->> 'token_set')::boolean else token_set end
   where room_id = p_room and user_id = p_user;
  update public.rooms set bots = v_bots, lobby_version = lobby_version + 1 where id = p_room;
  return jsonb_build_object('ok', true, 'lobby_version', r.lobby_version + 1);
end $$;

-- Iniciar la partida: estado inicial + cambio a «playing» en UNA transacción (antes eran dos escrituras sueltas y, si la segunda fallaba,
-- la sala se quedaba en espera con un estado ya creado y ya no se podía iniciar). `p_expected` evita iniciar con una lista de jugadores vieja.
create or replace function public.room_start(p_room uuid, p_host uuid, p_expected integer, p_state jsonb, p_due_ms bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.rooms%rowtype;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'room_not_found'); end if;
  if r.host <> p_host then return jsonb_build_object('ok', false, 'error', 'not_host'); end if;
  if r.status <> 'lobby' then return jsonb_build_object('ok', false, 'error', 'not_lobby'); end if;
  if p_expected is not null and r.lobby_version <> p_expected then return jsonb_build_object('ok', false, 'error', 'stale', 'lobby_version', r.lobby_version); end if;
  -- Si una versión anterior dejó un estado huérfano (sala en espera con game_states), se reemplaza: no hay partida en curso.
  insert into public.game_states(room_id, state, version, due_at, updated_at)
  values (p_room, p_state, 0, case when p_due_ms is null then null else to_timestamp(p_due_ms / 1000.0) end, now())
  on conflict (room_id) do update set state = excluded.state, version = 0, due_at = excluded.due_at, updated_at = now();
  update public.rooms set status = 'playing', lobby_version = lobby_version + 1 where id = p_room;
  update public.room_players set seen_at = coalesce(seen_at, now()) where room_id = p_room;
  return jsonb_build_object('ok', true);
end $$;

-- 6 · Partida: aplicar una jugada de forma atómica -------------------------------------------------------------------------
-- Estado nuevo + versión + registro en el historial + fin de partida, en UNA transacción y con comparación de versión.
--   · mismo action_id ya aplicado → 'duplicate' (reintento seguro)
--   · la versión cambió (otra jugada o un vencimiento se adelantó) → 'stale' y no se escribe nada
-- Así el historial y el estado no pueden separarse nunca y cada turno válido se ejecuta una sola vez.
create or replace function public.game_apply(
  p_room uuid, p_expected integer, p_action_id uuid, p_actor_id text, p_actor_type text, p_user uuid,
  p_action jsonb, p_state jsonb, p_due_ms bigint, p_over boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare cur integer;
begin
  if exists (select 1 from public.game_actions where room_id = p_room and action_id = p_action_id) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;
  update public.game_states set state = p_state, version = p_expected + 1,
         due_at = case when p_over or p_due_ms is null then null else to_timestamp(p_due_ms / 1000.0) end, updated_at = now()
   where room_id = p_room and version = p_expected;
  if not found then
    select version into cur from public.game_states where room_id = p_room;
    if cur is null then return jsonb_build_object('ok', false, 'error', 'no_state'); end if;
    return jsonb_build_object('ok', false, 'error', 'stale', 'version', cur);
  end if;
  insert into public.game_actions(room_id, action_id, user_id, actor_id, actor_type, action, version)
  values (p_room, p_action_id, p_user, p_actor_id, p_actor_type, p_action, p_expected + 1);
  if p_over then update public.rooms set status = 'finished' where id = p_room and status = 'playing'; end if;
  return jsonb_build_object('ok', true, 'version', p_expected + 1);
end $$;

-- Latido: la pantalla de la sala avisa que alguien sigue ahí (sin gastar invocaciones de Edge Functions: es una llamada RPC de PostgREST).
create or replace function public.touch_room(p_room uuid) returns void language sql security definer set search_path = public as $$
  update public.room_players set seen_at = now()
   where room_id = p_room and user_id = auth.uid() and (seen_at is null or seen_at < now() - interval '20 seconds')
$$;

-- 7 · Recuperación de turnos (la usa la Edge Function `api` cuando la llama pg_cron) ------------------------------------------
create or replace function public.due_rooms(p_grace_seconds numeric default 8, p_limit integer default 25)
returns table (room_id uuid, due_at timestamptz) language sql stable security definer set search_path = public as $$
  select gs.room_id, gs.due_at from public.game_states gs join public.rooms r on r.id = gs.room_id
   where r.status = 'playing' and gs.due_at is not null and gs.due_at < now() - make_interval(secs => p_grace_seconds)
   order by gs.due_at limit greatest(1, least(coalesce(p_limit, 25), 100))
$$;

-- Último momento en que hubo señales de un humano en la partida: latido de la sala, jugada de un humano o creación de la sala.
create or replace function public._room_human_seen(p_room uuid) returns timestamptz language sql stable as $$
  select greatest(
    coalesce((select max(seen_at) from public.room_players p where p.room_id = p_room), '-infinity'::timestamptz),
    coalesce((select max(created_at) from public.game_actions a where a.room_id = p_room and a.actor_type = 'human'), '-infinity'::timestamp with time zone),
    (select created_at from public.rooms where id = p_room))
$$;

-- Partidas en curso en las que no ha habido NINGÚN humano (ni latido ni jugada) en `p_idle_minutes` minutos (mínimo 5).
create or replace function public.stale_playing_rooms(p_idle_minutes integer default 45, p_limit integer default 25)
returns table (room_id uuid) language sql stable security definer set search_path = public as $$
  select r.id from public.rooms r join public.game_states gs on gs.room_id = r.id
   where r.status = 'playing' and public._room_human_seen(r.id) < now() - make_interval(mins => greatest(coalesce(p_idle_minutes, 45), 5))
   order by gs.updated_at limit greatest(1, least(coalesce(p_limit, 25), 100))
$$;

-- Cierra una partida abandonada SIN premios ni cambios de puntuación (resultado inválido). No borra nada: solo marca el final.
create or replace function public.reap_stale_room(p_room uuid, p_idle_minutes integer default 45) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.rooms%rowtype;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found or r.status <> 'playing' then return jsonb_build_object('ok', true, 'skipped', true); end if;
  if public._room_human_seen(p_room) >= now() - make_interval(mins => greatest(coalesce(p_idle_minutes, 45), 5)) then
    return jsonb_build_object('ok', true, 'skipped', true); -- volvió alguien mientras tanto
  end if;
  update public.game_states set state = jsonb_set(jsonb_set(state, '{phase}', '"over"'::jsonb), '{timer}', 'null'::jsonb),
         due_at = null, version = version + 1, updated_at = now() where room_id = p_room;
  insert into public.match_results(room_id, ranked, mode, valid, summary)
  values (p_room, r.ranked, coalesce(r.mode, 'classic'), false, '{"reaped": true, "reason": "inactividad"}'::jsonb)
  on conflict (room_id) do nothing;
  update public.rooms set status = 'finished' where id = p_room;
  return jsonb_build_object('ok', true, 'reaped', true);
end $$;

-- Partidas terminadas cuyos resultados/premios no se guardaron (p. ej. falló la base justo al terminar). `finalizeIfOver` es idempotente.
create or replace function public.pending_finalize(p_limit integer default 10)
returns table (room_id uuid) language sql stable security definer set search_path = public as $$
  select r.id from public.rooms r join public.game_states gs on gs.room_id = r.id
   where r.status = 'finished' and (gs.state ->> 'phase') = 'over'
     and r.created_at > now() - interval '3 days'
     and not exists (select 1 from public.match_results m where m.room_id = r.id)
   order by gs.updated_at desc limit greatest(1, least(coalesce(p_limit, 10), 50))
$$;

-- 8 · Permisos: solo la Edge Function (service_role) ejecuta estas funciones; touch_room la llama el propio jugador --------------
do $$
declare f text;
begin
  foreach f in array array[
    'lobby_add_bot(uuid, uuid, jsonb, text[], text, text[], text[], text)',
    'lobby_fill_bots(uuid, uuid, integer, jsonb, text[], text, text[], text[])',
    'lobby_remove_bot(uuid, uuid, text)', 'lobby_clear_bots(uuid, uuid)', 'lobby_update_bot(uuid, uuid, text, jsonb)',
    'lobby_set_replace(uuid, uuid, boolean)', 'lobby_join(uuid, uuid, text, text, text[], text[])', 'lobby_leave(uuid, uuid)',
    'lobby_set_player(uuid, uuid, integer, jsonb, jsonb, jsonb)', 'room_start(uuid, uuid, integer, jsonb, bigint)',
    'game_apply(uuid, integer, uuid, text, text, uuid, jsonb, jsonb, bigint, boolean)',
    'due_rooms(numeric, integer)', 'stale_playing_rooms(integer, integer)', 'pending_finalize(integer)', 'reap_stale_room(uuid, integer)', '_room_human_seen(uuid)',
    '_room_taken(uuid, jsonb, text, uuid)', '_first_free(text[], text[])'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
revoke all on function public.touch_room(uuid) from public, anon;
grant execute on function public.touch_room(uuid) to authenticated, service_role;

-- Que la API de Supabase (PostgREST) reconozca las funciones nuevas de inmediato.
notify pgrst, 'reload schema';
