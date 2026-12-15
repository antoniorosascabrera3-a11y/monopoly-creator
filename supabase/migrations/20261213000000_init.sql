-- MONOPOLY CREATOR · esquema inicial
-- El cliente SOLO puede leer el estado de las salas donde participa.
-- Todas las escrituras de partida pasan por la Edge Function "api" (service_role).

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'Jugador' check (char_length(name) between 1 and 20),
  created_at timestamptz not null default now()
);

create table public.rule_configs (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  config jsonb not null,
  created_at timestamptz not null default now()
);
create index on public.rule_configs(owner);

create table public.token_sets (
  owner uuid primary key references auth.users(id) on delete cascade,
  tokens jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host uuid not null references auth.users(id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby','playing','finished')),
  config jsonb not null,
  created_at timestamptz not null default now()
);

create table public.room_players (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  token text not null,
  color text not null,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index on public.room_players(user_id);

create table public.game_states (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  state jsonb not null,
  version integer not null default 0,
  updated_at timestamptz not null default now()
);

create table public.game_actions (
  id bigserial primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  action_id uuid not null,
  user_id uuid not null,
  action jsonb not null,
  version integer not null,
  created_at timestamptz not null default now(),
  unique (room_id, action_id)          -- evita duplicar una jugada reenviada
);

-- ── Seguridad ────────────────────────────────────────────────
create or replace function public.is_room_member(r uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.room_players where room_id = r and user_id = auth.uid())
$$;

alter table public.profiles enable row level security;
alter table public.rule_configs enable row level security;
alter table public.token_sets enable row level security;
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.game_states enable row level security;
alter table public.game_actions enable row level security;

create policy "perfil propio" on public.profiles for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy "configuraciones propias" on public.rule_configs for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());
create policy "fichas propias" on public.token_sets for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

-- Solo lectura para miembros. Sin políticas de INSERT/UPDATE/DELETE: el cliente no puede escribir.
create policy "salas visibles a miembros" on public.rooms for select to authenticated
  using (host = auth.uid() or public.is_room_member(id));
create policy "jugadores visibles a miembros" on public.room_players for select to authenticated
  using (public.is_room_member(room_id));
create policy "estado visible a miembros" on public.game_states for select to authenticated
  using (public.is_room_member(room_id));
create policy "historial visible a miembros" on public.game_actions for select to authenticated
  using (public.is_room_member(room_id));

revoke all on public.rooms, public.room_players, public.game_states, public.game_actions from anon, authenticated;
grant select on public.rooms, public.room_players, public.game_states, public.game_actions to authenticated;
grant select, insert, update, delete on public.profiles, public.rule_configs, public.token_sets to authenticated;

-- ── Tiempo real ──────────────────────────────────────────────
do $$ begin
  alter publication supabase_realtime add table public.rooms, public.room_players, public.game_states;
exception when duplicate_object then null; end $$;
