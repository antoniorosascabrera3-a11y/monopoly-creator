# Configurar Supabase (una sola vez)

Proyecto: `https://tzzojggnxfbyewjfthci.supabase.co` (ref: `tzzojggnxfbyewjfthci`)

## 1. Activar el acceso anónimo  (obligatorio)
Panel de Supabase → **Authentication → Sign In / Providers** → activa **“Allow anonymous sign-ins”**.
Sin esto la app muestra “No se pudo iniciar sesión anónima”.

## 2. Crear tablas, seguridad (RLS) y tiempo real
Opción A (panel): **SQL Editor** → pega el contenido de `supabase/migrations/20261213000000_init.sql` → *Run*.
Opción B (CLI, ver paso 3): `npx supabase db push`.

Comprueba en **Database → Replication** que `rooms`, `room_players` y `game_states` estén en la publicación `supabase_realtime`.

## 3. Publicar la Edge Function `api`  (obligatorio)
Requiere Node 20+. Desde la carpeta del proyecto:
```
npm install
npx supabase login
npx supabase link --project-ref tzzojggnxfbyewjfthci
npx supabase functions deploy api --no-verify-jwt
```
(`--no-verify-jwt` es intencional: la función verifica el token del usuario por su cuenta con `auth.getUser`.)
`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase automáticamente en la función; **no los pongas en el frontend ni en ningún archivo.**

## 4. Variables de entorno del frontend
Archivo `.env` (ya incluido con tu URL y clave publishable):
```
VITE_SUPABASE_URL=https://tzzojggnxfbyewjfthci.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```
La clave *publishable* (antes “anon”) es pública por diseño; la seguridad la da RLS. **Nunca** uses la `secret` / `service_role` aquí.

## 5. Recomendado
- Authentication → **Rate Limits**: deja activado el límite de inicios de sesión anónimos por IP.
- Si abres el juego al público, activa CAPTCHA para sesiones anónimas.
