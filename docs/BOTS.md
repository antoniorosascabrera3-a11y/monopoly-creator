# Bots de TOÑOPOLY: qué estaba roto, por qué, y cómo quedó

Documento técnico de la reparación de bots (Fase 2 de TOÑOPOLY 2.0). Todo lo que aquí se afirma como «medido» sale de ejecuciones reales y está en
`docs/evidence/` (la línea base con el código anterior y el resultado con el código corregido). Lo que no se pudo comprobar está en la sección
**Límites**.

## 1. Resumen

Había dos fallos distintos que se veían como uno solo («los bots no sirven»):

1. **Los bots se quedaban congelados en la partida.** El servidor intentaba anotar la jugada de un bot en el historial con el id del bot
   (`bot-f66c573f`) en una columna de tipo `uuid`. PostgreSQL rechazaba la fila, la función respondía error y la partida no avanzaba **nunca**
   (medido: versión 3 → 3 tras 4 avisos). El navegador ignoraba el error (`.catch(() => {})`), por eso no se veía nada.
2. **«Añado un bot y no pasa nada».** Añadir/quitar bots leía la lista, la modificaba en memoria y la reescribía entera, sin bloqueo y sin revisar
   errores. Dos peticiones a la vez (doble clic, dos pestañas, un reintento) se pisaban: **respondían «ok» y el bot se perdía** (medido: 48 respuestas
   «ok», 12 bots guardados). Si la escritura fallaba, la API también respondía «ok».

Ahora cada cambio de sala y de partida es una **operación atómica dentro de PostgreSQL**, el servidor decide solo los turnos automáticos (con o sin
navegadores abiertos) y cualquier fallo se **devuelve, se registra y se puede reintentar**.

## 2. Causas raíz (con evidencia)

Evidencia completa: [`docs/evidence/baseline-bots.md`](evidence/baseline-bots.md) (PostgreSQL 17.12, PostgREST 12.2.8 y Deno 2.9.10 ejecutando la Edge Function
real del commit anterior) y [`docs/evidence/after-bots.md`](evidence/after-bots.md) (lo mismo con el código corregido).

| # | Causa | Síntoma | Medido antes |
|---|---|---|---|
| 1 | `game_actions.user_id` es `uuid`, el bot tiene id `bot-xxxxxxxx` → PostgreSQL `22P02` | el bot nunca mueve; error HTTP 400 «No se pudo registrar el vencimiento» | la versión de la partida no avanzó (3 → 3) |
| 2 | leer-modificar-escribir `rooms.bots` sin bloqueo | bot añadido que desaparece, bot quitado que reaparece, ficha repetida | 36 de 48 bots perdidos con 4 altas simultáneas |
| 3 | errores de escritura ignorados (`update` sin revisar `error`) | la API dice «ok» y no se guardó nada | 0 bots guardados con respuesta `{ok:true}` |
| 4 | `start` hacía dos escrituras sueltas | si fallaba la segunda, la sala quedaba en «lobby» con una partida creada y «Empezar» daba error para siempre | reintento → HTTP 400 indefinido |
| 5 | el vencimiento borraba el historial «por criterios» | con varios navegadores a la vez el estado avanza pero el historial queda vacío | 10/10 rondas inconsistentes |
| 6 | (hallazgo del simulador, F-01) un postor ausente que abandona una subasta **ajena** | la fase quedaba en «subasta» sin subasta: ninguna acción era legal | reproducido en el motor; ver `docs/evidence/sim-findings.md` |

Otros problemas encontrados leyendo el código y corregidos: `members()`/`getRoom` ignoraban errores de la base (un fallo pasajero podía hacer que
`leave` borrara una sala); `finishRoom` se tragaba los errores; el cliente dejaba de avisar de los turnos cuando la pestaña estaba oculta; la condición
`if (level !== 'easy' || true)` de `bots.ts` era una tautología (no cambia el comportamiento: los tres niveles construyen y el fácil se limita a
2 casas; se dejó escrito sin la trampa); `create` ignoraba el error al insertar al anfitrión.

## 3. Cómo funciona ahora

### 3.1 Identidad de quien actúa
`game_actions` tiene `actor_id text` y `actor_type` (`human` | `bot` | `system`); `user_id` queda **nulo** para bots y sistema. Un bot nunca se atribuye
a una cuenta humana, y un vencimiento de tiempo de una persona se anota como `system` con el jugador afectado en `action->>'for'`. Un `CHECK`
impide mezclar (humano ⇒ `user_id` obligatorio e igual a `actor_id`; no humano ⇒ `user_id` nulo). No se crean usuarios falsos en `auth.users`.
Un disparador (`game_actions_fill_actor`) mantiene compatible a la versión anterior de la función durante el despliegue.

### 3.2 Operaciones atómicas de sala (SQL)
Todas bloquean la fila de la sala (`select … for update`) y se ejecutan solo con `service_role`:
`lobby_add_bot`, `lobby_fill_bots`, `lobby_remove_bot`, `lobby_clear_bots`, `lobby_update_bot` (cambia la dificultad **sin recrear** el bot),
`lobby_set_replace`, `lobby_join`, `lobby_leave`, `lobby_set_player` y `room_start`. Validan en la base: capacidad, anfitrión, estado de la sala,
fichas y colores únicos, nombres únicos. `lobby_version` evita que un plan calculado con datos viejos se aplique (`stale` → se recalcula).
`room_start` guarda el estado inicial y el cambio a «playing» en la misma transacción: ya no pueden quedar a medias.

### 3.3 Jugadas con versión comprobada
`game_apply` guarda estado nuevo + historial + fin de sala en **una** transacción y solo si la versión esperada sigue vigente. Si otro proceso se
adelantó, devuelve `stale` y quien llama vuelve a calcular con el estado vigente. Las jugadas llevan un `actionId` (idempotencia): repetir la
misma no la aplica dos veces. Los pasos automáticos usan un identificador **determinista** (`sala:versión:auto`): ejecutar el mismo paso dos veces
—por ejemplo, dos navegadores y el cron a la vez— lo aplica una sola vez.

### 3.4 Quién hace avanzar a los bots
* **Navegadores** (`tick`): una llamada encadena turnos de bots a su ritmo natural durante hasta 20 s (así una sola petición cubre varias jugadas).
  Solo el jugador conectado «líder» (el de menor id) avisa cuando es turno de un bot; las pestañas ocultas avisan con más espacio.
* **Servidor** (`cronTick`, opcional con `pg_cron`): cada 30 s, **solo si existe** una partida con un turno automático vencido hace más de 8 s,
  una partida abandonada o resultados pendientes. Sin nadie conectado, la partida sigue avanzando. Ver §5.
* **Reaper:** una partida sin ninguna actividad humana durante 45 min se cierra como no válida (`match_results.valid = false`, `summary.reaped`),
  **sin premios ni puntos** y solo una vez.

### 3.5 Red de seguridad
* `applyTimeoutSafe`: si la decisión automática lanza un error inesperado, aplica la acción legal más conservadora; si el estado mismo es incoherente,
  lo **repara** (`repairState`) en lugar de eliminar a nadie. Se anota como aviso en `server_log`. Cura también las partidas que ya estaban atascadas
  en producción (subasta o deuda sin sustento).
* Tope de 120 acciones por turno de bot (`BOT_MAX_ACTIONS_PER_TURN`): un bucle de decisiones nunca bloquea la partida. Las acciones de gestión consecutivas de un mismo turno (construir, hipotecar…) esperan 450 ms (`BOT_FOLLOWUP_MS`) en lugar de la pausa completa de «pensar», para que el turno de un bot rico no dure minutos (el simulador midió un máximo de 78 acciones en un turno).
* `RuleError` distingue «jugada ilegal» (400, normal) de un fallo real (se registra y devuelve error genérico).

### 3.6 Observabilidad
Tabla `server_log` (solo el servidor la lee y escribe): nivel, operación, código, mensaje, contexto. `logServer` nunca lanza y no repite el mismo
error más de una vez por minuto. Consulta rápida:

```sql
select at, level, op, code, message from public.server_log order by at desc limit 50;
```

### 3.7 Cliente
Botones con estado de espera (no se pueden pulsar dos veces), `reqId` por intento, reintentos con espera creciente solo para operaciones
seguras de repetir, aviso visible tras 3 fallos seguidos del avance automático, selector de nivel por bot, «Llenar con bots» y «Quitar todos», y un
latido (`touch_room`) para saber si hay humanos presentes.

## 4. Pruebas

| Nivel | Archivo | Qué comprueba |
|---|---|---|
| SQL (PGlite) | `tests/lobby_sql.test.ts` | cada función de sala y `game_apply`: capacidad, idempotencia, `stale`, todo-o-nada, permisos |
| Motor | `tests/bots_safety.test.ts` | `applyTimeoutSafe`, `repairState`, tope por turno, caso F-01 (subasta con postor ausente) |
| Integración real | `tests/integration/bots_baseline.int.test.ts` | reproduce los fallos con el código **anterior** (línea base) |
| Integración real | `tests/integration/bots.int.test.ts` | los mismos escenarios con el código **corregido** + cron, reaper, 1 humano vs 7 bots |
| Navegador real | `tests/e2e/smoke.mjs` | Chromium contra el stack local |
| Simulación | `scripts/sim/` | partidas completas con bots (ver `docs/evidence/sim-findings.md` y `PRUEBAS.md`) |

Las pruebas de integración se ejecutan aparte (`npm run test:int`, solo Linux): arrancan PostgreSQL 17, PostgREST y Deno de verdad y llaman a la
Edge Function por HTTP como lo hace el navegador (ver `scripts/stack/README.md`).

## 5. Ejecución programada (opcional) y su coste

Sin esta pieza todo funciona mientras haya al menos un navegador abierto en la partida. Con ella, una partida también avanza si **todos** cerraron.

**Instalación** (una sola vez, a mano; no es una migración): `supabase/cron/bot_turns_cron.sql`.
1. Ejecuta la migración `20261226000000_bots_reliability.sql`.
2. Genera un secreto largo (`openssl rand -hex 32`) y guárdalo en **dos** sitios: Supabase → Edge Functions → Secrets como `CRON_SECRET`, y en el Vault
   dentro del SQL. **No lo pegues en ningún chat, repositorio ni archivo `.env` del navegador.**
3. Cambia `TU_PROYECTO` por la referencia de tu proyecto y ejecuta el archivo en el SQL Editor.

**Coste.** La consulta `where exists (select 1 from public.due_rooms(8, 1))` evita invocar la función cuando no hay nada pendiente. En el peor caso
continuo (siempre hay una partida detenida) son 2 880 invocaciones al día, unas 86 400 al mes. Según la documentación de Supabase, el plan gratuito
incluye 500 000 invocaciones mensuales de Edge Functions, el Pro 2 millones, y el exceso cuesta 2 USD por millón
(<https://supabase.com/docs/guides/functions/pricing>). Es decir, el peor caso usa ~17 % de la cuota gratuita.

**Fuentes.**
* Patrón oficial `pg_cron` + `pg_net` + Vault: <https://supabase.com/docs/guides/functions/schedule-functions>
* Supabase Cron: los trabajos «pueden ejecutarse desde cada segundo hasta una vez al año»; recomienda no más de 8 trabajos simultáneos y que cada uno dure
  menos de 10 minutos: <https://supabase.com/docs/guides/cron>
* Facturación por invocación: <https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations>

**Seguridad del secreto.** La función compara el encabezado `x-cron-secret` con `CRON_SECRET` en tiempo constante y responde 401 si falta o no coincide.
Este secreto solo permite avanzar turnos vencidos y cerrar partidas abandonadas (no da acceso a cuentas, saldos ni pagos). Aun así, la documentación de
Supabase advierte que `pg_net` escribe en claro los encabezados de las peticiones pendientes en `net.http_request_queue`, que puede leer cualquier rol con
acceso a la base: trátalo como un secreto de servidor y rótalo si sospechas una fuga (cambia el valor en los dos sitios).

**Si tu proyecto no acepta `'30 seconds'`**, usa `'* * * * *'` (cada minuto): el rescate tarda un poco más, pero el sistema funciona igual.

Comprobación:

```sql
select * from cron.job where jobname = 'tonopoly-turnos-bots';
select status, return_message, start_time from cron.job_run_details order by start_time desc limit 10;
```

## 6. Límites conocidos (honestos)

* **No se probó contra Supabase real** (sin acceso a su red desde el entorno de desarrollo): latencias, arranques en frío, Realtime, `pg_cron`/`pg_net`/Vault.
  Se probó con PostgreSQL, PostgREST y Deno **reales** y GoTrue/Kong emulados. La corrección no depende de tiempos: usa bloqueo de fila y versión
  comprobada en la base.
* La función `api` tiene un límite de ejecución en Supabase; por eso el avance encadenado usa presupuestos (20 s del navegador, 35 s del cron) muy por debajo.
* Si falla el **guardado de premios** de una partida (después de insertar `match_results`) no se reintenta automáticamente: es un límite previo que se dejó
  intacto a propósito porque toca saldos. `cronTick` sí reintenta cerrar partidas terminadas cuyo `match_results` no llegó a existir.
* Algunos bloques `catch` siguen sin acción **a propósito** (comprobaciones de capacidades del navegador: `localStorage`, audio, WebGL, `matchMedia`; la sonda
  booleana `can()` del motor; y la llamada a Stripe para expirar una sesión, que forma parte de pagos y no se tocó).
* Las partidas con bots no premian rango ni puntos: se mantiene la regla existente (los bots no existen en partidas clasificatorias y las partidas con
  menos de 2 humanos no son válidas para premios).
