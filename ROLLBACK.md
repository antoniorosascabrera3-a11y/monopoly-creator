# ROLLBACK — cómo volver atrás (Bloque 1: bots)

Todo el bloque está pensado para poder revertirse **sin perder datos**. Nada de lo que hace toca pagos, saldos, perfiles, inventarios, estadísticas ni roles.

## 1. Sitio (Vercel)
Vercel → tu proyecto → *Deployments* → elige el despliegue anterior → **Promote to Production** (inmediato, no necesita `git`).
O por `git`: `git revert <commit del bloque>` y `git push`.

## 2. Edge Function `api`
Vuelve a desplegar la versión anterior del código (la carpeta `supabase/functions` del commit previo) con:

```powershell
git checkout <commit-anterior> -- supabase/functions
npx supabase functions deploy api --no-verify-jwt
```

La versión anterior **sigue funcionando con la base ya migrada**: la migración solo añade columnas, tablas y funciones, y un disparador (`game_actions_fill_actor`) rellena `actor_id`
cuando la función antigua inserta sin él. (Con la versión anterior los bots vuelven a tener los fallos originales; el rollback devuelve el comportamiento previo, no lo arregla.)

## 3. Base de datos
**No es necesario deshacer la migración** y no se recomienda: es aditiva (columnas nuevas con valores por defecto, funciones nuevas, una tabla de bitácora) y no cambia el significado de nada existente.
Lo único que cambia de forma visible es que `game_actions.user_id` admite valores nulos; todo el código anterior lo escribía siempre.

Si de verdad quieres retirar las funciones nuevas, ejecuta esto en el SQL Editor (solo quita funciones; **no borra** columnas, tablas ni datos de partidas):

```sql
-- Quita SOLO las funciones de la sala y de la partida que añadió la migración (la Edge Function antigua no usa ninguna). No toca tablas ni datos.
-- NO quita el disparador `game_actions_fill_actor` (ni su función): la versión antigua de `api` lo necesita para insertar en `game_actions` con la restricción nueva.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('lobby_add_bot', 'lobby_fill_bots', 'lobby_remove_bot', 'lobby_clear_bots', 'lobby_update_bot', 'lobby_set_replace',
       'lobby_join', 'lobby_leave', 'lobby_set_player', 'room_start', 'game_apply', 'touch_room', 'due_rooms', 'stale_playing_rooms', 'reap_stale_room', 'pending_finalize',
       '_first_free', '_room_human_seen', '_room_taken', 'room_cap')
  loop execute 'drop function if exists ' || f.sig; end loop;
end $$;
notify pgrst, 'reload schema';
```

Las columnas `actor_id`, `actor_type`, `lobby_version`, `due_at`, `seen_at` y la tabla `server_log` pueden quedarse: no estorban y conservan el historial.

## 4. Ejecución programada (si la instalaste)

```sql
select cron.unschedule('tonopoly-turnos-bots');
-- y, si quieres, el secreto del Vault:
select vault.delete_secret(id) from vault.secrets where name = 'tonopoly_cron_secret';
```
Después borra `CRON_SECRET` de Supabase → Edge Functions → Secrets.

## 5. Qué NO hay que revertir
Nada de pagos (Stripe, webhooks, diamantes), saldos, perfiles ni inventarios cambió en este bloque, así que no hay nada que restaurar ahí.
