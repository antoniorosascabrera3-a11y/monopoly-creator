# Prueba de humo con navegador real (baseline)

Generado por `tests/e2e/smoke.mjs` el 2026-12-23T01:10:06.245Z sobre el árbol `/home/claude/work/baseline`. Chromium (Playwright) → aplicación (Vite) → gateway/GoTrue emulados → Edge Function real (Deno) → PostgREST real → PostgreSQL real. El navegador no sale a Internet.

| Paso | Medido |
|---|---|
| Sala creada por la interfaz | código 66N7K |
| 1 clic en «Normal» | bots en la base: 1; en pantalla: 1 |
| doble clic en «Fácil» (80 ms) | añadidos: 2 de 2; base 3, pantalla 3 |
| triple clic simultáneo | añadidos: 1 de 3; base 4, pantalla 4 |
| Respuestas de `addBot` al navegador | 200, 200, 200, 200, 200, 200 |
| Partida | primer turno de un bot: true; jugadas del humano antes del turno del bot: 0 |
| Turno del bot (16874 ms observados) | versión 0 → 0; avanzó: false; sigue siendo su turno: true; avisos `tick` del navegador desde que empezó la partida: 200, 200, 400 No se pudo registrar el vencimiento, 400 No se pudo registrar el vencimiento, 400 No se pudo registrar el vencimiento |

Resumen de llamadas del navegador a la Edge Function: me → 200 ×2 · create → 200 ×1 · addBot → 200 ×6 · start → 200 ×1 · tick → 200 ×2 · tick → 400 (No se pudo registrar el vencimiento) ×4

Errores de consola del navegador (únicos): `Failed to load resource: net::ERR_FAILED` · `WebSocket connection to 'ws://127.0.0.1:38849/realtime/v1/websocket?apikey=…&vsn=2.0.0' failed: Error during W` · `Failed to load resource: the server responded with a status of 400 (Bad Request)` (los de WebSocket son Realtime, que este entorno no emula: la aplicación usa su sondeo).

Capturas: `baseline/` (sala con 1 bot, sala tras el triple clic, partida en el turno del bot, creación de sala en móvil).
