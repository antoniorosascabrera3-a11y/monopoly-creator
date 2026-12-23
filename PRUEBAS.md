# PRUEBAS — qué se probó, cómo repetirlo y qué NO se pudo probar

Regla: nada se da por terminado sin una comprobación real. Cada resultado importante está respaldado por evidencia generada automáticamente en `docs/evidence/`
(los números salen de la ejecución, no están escritos a mano).

## Cómo ejecutar cada nivel

| Nivel | Comando | Dónde | Qué prueba |
|---|---|---|---|
| Tipos | `npm run typecheck` · `npm run typecheck:edge` | cualquier sistema | la web y las Edge Functions compilan |
| Unitarias + SQL en memoria + simulación del motor | `npm test` | cualquier sistema | motor de reglas, bots, 41 pruebas SQL de la sala (PGlite), traducciones, tienda, pagos (SQL), simulación del motor |
| Compilación | `npm run build` | cualquier sistema | `tsc` + `vite build` |
| **Integración real** | `bash scripts/stack/install.sh` (una vez) y `npm run test:int` | **solo Linux** | PostgreSQL 17 + PostgREST + Edge Functions (Deno) reales, llamadas HTTP como las del navegador |
| Navegador real | `npm run test:e2e` | solo Linux | Chromium (Playwright) → app → función real → base real |
| Simulación de 1 000 partidas | `node scripts/sim/run.ts --games 1000 --seed 1 --out docs/evidence/sim-1000` | cualquier sistema con Node ≥ 22 | partidas completas del motor con invariantes tras cada jugada |

`npm test` **no** arranca PostgreSQL ni navegadores (las carpetas `tests/integration` y `tests/e2e` están excluidas); por eso funciona igual en Windows.

## Bloque 1 — resultados

Ver `docs/evidence/after-bots.md` (antes → después, con los números de cada escenario) y `docs/evidence/baseline-bots.md` (los fallos reproducidos con el código anterior).

* **Integración real (`tests/integration/bots.int.test.ts`, 20 pruebas):** altas simultáneas sin pérdidas, capacidad validada en el servidor, quitar+añadir y reclamar ficha+añadir correctos,
  idempotencia por `reqId`, rellenar/cambiar nivel/quitar todos, errores de la base devueltos y registrados (no «ok»), inicio atómico, el bot juega con un aviso, avisos simultáneos de varios
  navegadores coherentes, una persona contra 7 bots, ejecución programada sin navegador (y secreto obligatorio), reparación de una partida ya atascada, cierre de partidas abandonadas sin premios,
  partida válida con bots que termina sin tocar saldos de bots, intrusos rechazados y **permisos de la base**: las 16 funciones internas (`lobby_*`, `room_start`, `game_apply`, `due_rooms`, `reap_stale_room`, …) no
  las puede ejecutar nadie desde el navegador —ni con la sesión de otra persona, ni con la del propio anfitrión, ni sin sesión (HTTP 403/401, 0 bots añadidos)— mientras que con la clave de servicio la misma llamada funciona;
  el latido `touch_room` solo marca la fila de quien lo envía; `server_log` no se puede leer desde el navegador.
* **Compatibilidad de despliegue (`tests/integration/migration_compat.int.test.ts`):** función anterior + base migrada funciona; función nueva + base sin migrar responde con un mensaje claro.
* **SQL en memoria (`tests/lobby_sql.test.ts`, 41 pruebas)** y **motor (`tests/bots_safety.test.ts`)**, con pruebas de mutación manuales (se rompió a propósito cada protección y la prueba falló).
* **1 000 partidas simuladas del motor** (`docs/evidence/sim-1000.md`, motor final, huella `5dc23566e6e8`): 465 489 transiciones, **0 partidas bloqueadas, 0 violaciones de gravedad «error»**, `R01` = 0 y `R02` = 0 (ya no se recorta ningún turno).
  El mismo simulador contra el motor original (`sim-1000-motor-original.md`) encontró **5 partidas bloqueadas** (F-01, subasta colgada), ya corregidas. Hallazgos y pendientes de la IA nueva: `docs/evidence/sim-findings.md`.
* **Liga de niveles** (`docs/evidence/liga-niveles.md`, 1 200 partidas IA contra IA): los tres niveles actuales están ordenados con significación (fácil < normal < difícil) pero comprimidos; es la línea base que debe superar la IA nueva (Fase 4).
* **Comportamiento de los botones (navegador real, `docs/evidence/e2e/corregido-e2e.md`):** un clic = un bot. Un doble o triple clic rápido añade **uno** (la interfaz ignora los clics mientras la petición anterior sigue en curso);
  lo que ve la pantalla coincide siempre con lo guardado en la base. Para añadir varios de golpe están «Llenar con bots» y la capacidad validada en el servidor (10 altas simultáneas con 7 lugares → 7 aceptadas y 3 rechazadas, 0 repetidos).
* **Resumen de pruebas automáticas:** `npm test` (sin PostgreSQL ni navegador) y `npm run test:int` (entorno real) deben pasar completos antes de cada entrega; los totales de esta entrega están en `PROGRESO.md`.

## Qué NO se pudo comprobar (y por qué)

* **Supabase real:** el entorno de desarrollo no llega a `supabase.co`. PostgreSQL, PostgREST y Deno son reales; GoTrue (autenticación), Kong (puerta de enlace) y Realtime están emulados o no existen.
  Un fallo que dependa de latencias reales, de arranques en frío o de Realtime no aparecería aquí.
* **`pg_cron`, `pg_net` y Vault:** no existen en el entorno. Se prueba lo que ocurre CUANDO se invoca la función con el secreto (lo mismo que hace `pg_net`); la planificación en sí hay que
  comprobarla en tu proyecto con las consultas de `docs/BOTS.md`.
* **Dos dispositivos reales, GPU y móviles:** no hay hardware. La prueba con navegador usa render por software.
* **Pagos reales (Stripe):** no se tocan ni se prueban en este bloque.
* **Pruebas de carga reales:** se probaron ráfagas simultáneas (hasta 10 peticiones a la vez a la misma sala), no miles de jugadores.
