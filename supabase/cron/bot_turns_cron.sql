-- TOÑOPOLY · Recuperación de turnos con pg_cron (OPCIONAL, no es una migración: se ejecuta a mano UNA vez en el SQL Editor de Supabase).
--
-- Para qué sirve
--   Los turnos de los bots y los vencimientos de tiempo los avanzan los NAVEGADORES conectados (una llamada `tick` encadena varios turnos).
--   Si no queda ningún navegador visible (todos cerraron la pestaña o la dejaron en segundo plano), la partida se detiene hasta que alguien vuelva.
--   Esta programación llama a la Edge Function `api` cada 30 s para destrabarla. Si no la instalas, todo lo demás funciona igual.
--
-- Coste
--   La consulta `where exists (select 1 from public.due_rooms(...))` hace que SOLO se invoque la Edge Function cuando existe al menos una partida
--   con un turno automático vencido hace más de 8 s. Sin partidas detenidas: 0 invocaciones. En el peor caso continuo (siempre hay una partida
--   atascada) son 2 880 invocaciones al día (≈ 86 400 al mes), muy por debajo de las 500 000 mensuales del plan gratuito (2 millones en Pro).
--
-- Antes de ejecutar este archivo
--   1. Ejecuta la migración 20261226000000_bots_reliability.sql.
--   2. Inventa un secreto largo y aleatorio (por ejemplo con `openssl rand -hex 32`) y guárdalo en DOS sitios, sin pegarlo en ningún chat ni repositorio:
--        · Supabase → Edge Functions → api → Secrets: CRON_SECRET = <tu secreto>   (o `npx supabase secrets set CRON_SECRET=<tu secreto>`)
--        · aquí abajo, en el Vault, sustituyendo PEGA_AQUI_TU_SECRETO.
--   3. Sustituye TU_PROYECTO por la referencia de tu proyecto (la parte de https://TU_PROYECTO.supabase.co).
--   4. Habilita las extensiones `pg_cron` y `pg_net` (Database → Extensions) si aún no lo están.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Guarda el secreto en el Vault (si ya existe uno con ese nombre, bórralo antes con: select vault.delete_secret(id) ...).
select vault.create_secret('PEGA_AQUI_TU_SECRETO', 'tonopoly_cron_secret', 'Secreto para que pg_cron llame a la Edge Function api');

-- Cada 30 segundos (pg_cron ≥ 1.5 admite «N seconds»). Solo llama a la función si hay partidas con turnos vencidos,
-- partidas abandonadas que cerrar o resultados pendientes de guardar.
select cron.schedule(
  'tonopoly-turnos-bots',
  '30 seconds',
  $$
  select net.http_post(
    url := 'https://TU_PROYECTO.supabase.co/functions/v1/api',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'tonopoly_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
  where exists (select 1 from public.due_rooms(8, 1))
     or exists (select 1 from public.stale_playing_rooms(45, 1))
     or exists (select 1 from public.pending_finalize(1));
  $$
);

-- Para comprobar:   select * from cron.job where jobname = 'tonopoly-turnos-bots';
--                   select status, return_message, start_time from cron.job_run_details order by start_time desc limit 10;
-- Para ver errores del servidor:  select at, level, op, code, message from public.server_log order by at desc limit 50;
-- Para desinstalar: select cron.unschedule('tonopoly-turnos-bots');
