# CHANGELOG — TOÑOPOLY 2.0 «El Imperio»

Todos los cambios respecto a la última versión que ya tienes publicada (GitHub `1c1bc08` + las entregas de diamantes/tienda, 48 piezas/estelas/sonidos/efectos y mapas/idiomas).
Orden: lo más reciente primero. Cada bloque se puede aplicar encima del anterior.

## Bloque 1 — Reparación de bots (22-dic-2026)

### Corregido
* **Bots congelados en la partida.** El servidor anotaba la jugada del bot con su id (`bot-xxxxxxxx`) en una columna `uuid`; PostgreSQL la rechazaba y la partida nunca
  avanzaba. Ahora el historial guarda quién actuó en `actor_id` (texto) y `actor_type` (`human` | `bot` | `system`), y `user_id` queda vacío para bots y sistema (no se crean
  cuentas falsas ni se atribuyen jugadas de bots a personas).
* **«Añado un bot y no pasa nada», bots que desaparecen o reaparecen, fichas repetidas.** Todas las operaciones de la sala son atómicas en PostgreSQL (bloqueo de la fila de la sala).
  La capacidad, las fichas, los colores y los nombres únicos se validan en la base. Los reintentos con el mismo `reqId` no duplican.
* **Errores silenciosos.** La API ya no responde «ok» cuando la base falló: devuelve un mensaje en español y registra el fallo en `server_log`. Se quitaron los `catch` vacíos
  de la lógica de la aplicación (los que quedan son comprobaciones de capacidades del navegador y están justificados en `docs/BOTS.md`).
* **Sala atascada al iniciar.** El estado inicial y el cambio a «playing» se guardan en una sola transacción.
* **Historial incoherente con varios navegadores.** `game_apply` guarda estado, historial y fin de partida juntos y solo si la versión esperada sigue vigente.
* **Subasta colgada (F-01).** Un postor ausente que abandona una subasta ajena dejaba la partida sin ninguna acción legal. Corregido, con reparación automática de partidas ya atascadas (`repairState`).
* `bots.ts`: se quitó la condición tautológica `level !== 'easy' || true` (el comportamiento no cambia).
* **Turnos larguísimos de un bot rico (F-02).** Un bot con mucho dinero construye una casa por acción y el tope de 60 acciones por turno lo cortaba con una pausa de «pensar» completa entre cada una (más de un minuto
  para los demás). Ahora el tope es 120 y las acciones de gestión consecutivas del mismo turno esperan 450 ms (`BOT_FOLLOWUP_MS`).
* **Registro de la partida sin límite (F-08):** `warn()` ya recorta a 150 líneas como el resto.

### Añadido
* Avance de turnos **decidido por el servidor**: una llamada `tick` encadena los turnos de los bots a su ritmo natural (hasta 20 s); la Edge Function acepta además la ejecución programada
  (`pg_cron`, opcional, cada 30 s, solo si hay algo pendiente) con el secreto `CRON_SECRET`, de modo que la partida avanza aunque no quede ningún navegador abierto.
* Cierre automático, sin premios ni puntos, de partidas sin ninguna actividad humana durante 45 minutos.
* Selector de dificultad por bot **sin recrear el bot** (conserva identidad, ficha y color), «Llenar con bots» y «Quitar todos» en la sala.
* Botones con estado de espera, reintentos seguros del cliente (red/502/503/504) y aviso tras 3 fallos seguidos del avance automático; latido de sala (`touch_room`).
* Entorno de pruebas reales (`scripts/stack`) y simulador del motor (`scripts/sim`), con sus pruebas y la evidencia generada (`docs/evidence/`).
* Documentación: `docs/BOTS.md`, `PROGRESO.md`, `PRUEBAS.md`, `DESPLIEGUE.md`, `ROLLBACK.md`, `MIGRACIONES.sql` (se genera con `npm run migrations:build`).
* Pruebas nuevas: 20 de integración real (incluye permisos de las funciones internas por la API), 2 de compatibilidad de despliegue (función vieja + base migrada y función nueva + base sin migrar),
  41 SQL de la sala, 18 de seguridad del motor, 51 de simulación rápida, 3 que vigilan que `MIGRACIONES.sql` sea fiel, solo aditivo y sin secretos.

### Base de datos (migración `20261226000000_bots_reliability.sql`, solo aditiva)
* `game_actions`: columnas `actor_id`, `actor_type`; `user_id` pasa a admitir nulo; restricción `game_actions_actor_chk`; disparador de compatibilidad `game_actions_fill_actor`; índice `(room_id, version)`.
* `rooms.lobby_version`, `game_states.due_at`, `room_players.seen_at`; tabla `server_log` (sin acceso desde el navegador).
* Funciones SQL (solo `service_role`, salvo `touch_room`): `lobby_add_bot`, `lobby_fill_bots`, `lobby_remove_bot`, `lobby_clear_bots`, `lobby_update_bot`, `lobby_set_replace`, `lobby_join`,
  `lobby_leave`, `lobby_set_player`, `room_start`, `game_apply`, `touch_room`, `due_rooms`, `stale_playing_rooms`, `reap_stale_room`, `pending_finalize`.
* No borra tablas ni datos, no reinicia saldos, no toca pagos, perfiles, inventarios ni estadísticas.

### Archivos
**Nuevos:** `supabase/migrations/20261226000000_bots_reliability.sql`, `supabase/functions/api/{game,rooms}.ts`, `supabase/cron/bot_turns_cron.sql`, `tests/{lobby_sql,bots_safety,bots_sim}.test.ts`,
`tests/integration/**`, `tests/e2e/**`, `vitest.int.config.ts`, `scripts/stack/**`, `scripts/sim/**`, `docs/{BOTS.md,evidence/**}`, `PROGRESO.md`, `CHANGELOG.md`, `PRUEBAS.md`, `DESPLIEGUE.md`, `ROLLBACK.md`, `MIGRACIONES.sql`.
**Modificados:** `supabase/functions/_shared/engine/{reducer,bots,types}.ts`, `supabase/functions/api/{index,lib,lobby,moderation,social}.ts`, `src/lib/{api,useRoom}.ts`,
`src/screens/{Room,Game,Ranking}.tsx`, `src/i18n/*.ts` (≈31 textos nuevos × 6 idiomas), `package.json` (scripts de prueba), `vite.config.ts` (las pruebas de integración y el navegador se ejecutan aparte).

### Sin cambios (a propósito)
Pagos de Stripe, webhooks, acreditación de diamantes, saldos, perfiles, inventarios, estadísticas, roles de administrador (incluida la cuenta «tonito»), moderación, AdSense y `public/ads.txt`, SEO, mapas, idiomas, piezas 3D, estelas, canciones, efectos de victoria y reglas personalizadas.
