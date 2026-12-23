# Prueba de humo con navegador real (corregido)

Generado por `tests/e2e/smoke.mjs` el 2026-12-23T01:40:03.771Z sobre el árbol `/home/claude/work/imperio`. Chromium (Playwright) → aplicación (Vite) → gateway/GoTrue emulados → Edge Function real (Deno) → PostgREST real → PostgreSQL real. El navegador no sale a Internet.

| Paso | Medido |
|---|---|
| Sala creada por la interfaz | código EWSGY |
| 1 clic en «Normal» | bots en la base: 1; en pantalla: 1 |
| doble clic en «Fácil» (80 ms) | añadidos: 1 de 2; base 2, pantalla 2 |
| triple clic simultáneo | añadidos: 1 de 3; base 3, pantalla 3 |
| Respuestas de `addBot` al navegador | 200, 200, 200 |
| Partida | primer turno de un bot: false; jugadas del humano antes del turno del bot: 3 |
| Turno del bot (25635 ms observados) | versión 3 → 7; avanzó: true; sigue siendo su turno: false; avisos `tick` del navegador desde que empezó la partida: 200 |

Resumen de llamadas del navegador a la Edge Function: me → 200 ×1 · create → 200 ×1 · addBot → 200 ×3 · start → 200 ×1 · tick → 200 ×1

Errores de consola del navegador (únicos): `Failed to load resource: net::ERR_FAILED` · `WebSocket connection to 'ws://127.0.0.1:35103/realtime/v1/websocket?apikey=…&vsn=2.0.0' failed: Error during W` (los de WebSocket son Realtime, que este entorno no emula: la aplicación usa su sondeo).

Capturas: `corregido/` (sala con 1 bot, sala tras el triple clic, partida en el turno del bot, creación de sala en móvil).
