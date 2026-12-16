-- TOÑOPOLY · rangos de staff configurables + moderación (expulsar, banear por tiempo, palabras prohibidas). Idempotente.
-- Los rangos son VISUALES y de permisos de moderación: no afectan el rango competitivo.
-- Toda escritura la hace la Edge Function (service_role) tras comprobar los permisos; los clientes solo pueden LEER la tabla de rangos.

/* ───────── Catálogo de rangos de staff ───────── */
create table if not exists public.staff_roles (
  id text primary key check (id ~ '^[a-z0-9_]{2,20}$'),
  label text not null check (char_length(label) between 2 and 20),
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  color2 text check (color2 is null or color2 ~ '^#[0-9a-fA-F]{6}$'),
  icon text not null default 'none' check (icon in ('none','crown','shield','star','heart','bolt','flame','diamond','wrench')),
  style text not null default 'gradient' check (style in ('plain','gradient','gold','ice','neon')),
  priority integer not null default 0 check (priority between 0 and 100),
  can_moderate boolean not null default false,
  can_manage boolean not null default false,
  frame boolean not null default false,
  glow boolean not null default false,
  builtin boolean not null default false,
  created_at timestamptz not null default now()
);
insert into public.staff_roles (id, label, color, color2, icon, style, priority, can_moderate, can_manage, frame, glow, builtin) values
  ('player',    'Jugador',    '#98a0b0', null,      'none',    'plain',    0,   false, false, false, false, true),
  ('admin',     'Admin',      '#ff2d2d', '#ff8a3d', 'crown',   'gradient', 100, true,  true,  true,  true,  true),
  ('founder',   'Fundador',   '#ff7a1a', '#ffd23f', 'flame',   'gradient', 90,  true,  false, true,  true,  false),
  ('moderator', 'Moderador',  '#38bdf8', '#7dd3fc', 'shield',  'ice',      80,  true,  false, false, true,  false),
  ('helper',    'Ayudante',   '#22c55e', '#86efac', 'heart',   'gradient', 40,  false, false, false, false, false),
  ('streamer',  'Streamer',   '#a855f7', '#f0abfc', 'bolt',    'neon',     30,  false, false, false, true,  false),
  ('vip',       'VIP',        '#f5b800', '#fff2a8', 'star',    'gold',     20,  false, false, false, false, false)
on conflict (id) do nothing;
alter table public.staff_roles enable row level security;
drop policy if exists "rangos visibles" on public.staff_roles;
create policy "rangos visibles" on public.staff_roles for select to authenticated using (true);
revoke insert, update, delete on public.staff_roles from anon, authenticated;

/* profiles.display_role ahora referencia al catálogo (sustituye al CHECK ('player','admin')) */
alter table public.profiles drop constraint if exists profiles_display_role_chk;
do $$ begin
  alter table public.profiles add constraint profiles_display_role_fk foreign key (display_role) references public.staff_roles(id) on update cascade on delete set default not valid;
exception when duplicate_object then null; end $$;

/* ───────── Moderación ───────── */
create table if not exists public.user_bans (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  banned_by uuid references auth.users(id) on delete set null,
  reason text,
  until timestamptz not null,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists user_bans_active_idx on public.user_bans (user_id, until desc) where not revoked;
create table if not exists public.room_kicks (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create table if not exists public.banned_words (
  word text primary key check (char_length(word) between 2 and 30),
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.mod_log (
  id bigserial primary key,
  actor uuid references auth.users(id) on delete set null,
  action text not null,
  target uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.user_bans enable row level security;
alter table public.room_kicks enable row level security;
alter table public.banned_words enable row level security;
alter table public.mod_log enable row level security;
-- Sin políticas: ningún cliente lee ni escribe estas tablas; solo la Edge Function (service_role).

/* ───────── Cómo crear el primer admin (SQL Editor) ─────────
   update public.profiles set display_role = 'admin', name_color = '#ff2d2d' where username = 'TuUsuario';
   Después, los rangos y el resto de la moderación se manejan desde el panel "Staff" dentro del juego. */
