# Evidencia de línea base — bots (código del commit 23974b1)

Generado automáticamente por `tests/integration/bots_baseline.int.test.ts` el 2026-12-23T01:08:04.737Z (UTC). Todos los números salen de la ejecución; nada está escrito a mano ni estimado.

**Entorno (reales):** PostgreSQL 17.12 on x86_64-pc-linux-gnu · PostgREST 12.2.8 · deno 2.9.10 (stable, release, x86_64-unknown-linux-gnu) ejecutando la Edge Function `api` del commit 23974b1 tal cual, con `supabase-js@2`, y todas las migraciones SQL del repositorio aplicadas en orden.
**Emulados (no son Supabase):** GoTrue (alta anónima / correo+contraseña, JWT HS256), Kong (enrutado y CORS) y Realtime (no existe; la aplicación usa su sondeo de 5 s). Ver `scripts/stack/README.md`.
**Cómo repetirlo:** `git worktree add /home/claude/work/baseline 23974b1` y `TONOPOLY_INT=1 WRITE_EVIDENCE=1 npx vitest run --config vitest.int.config.ts tests/integration/bots_baseline.int.test.ts`.

## Resumen

| Escenario | Resultado medido |
|---|---|
| a) 7 bots añadidos uno tras otro | 7/7 respuestas 200; guardados 7; el octavo: HTTP 400 «La sala está llena» (el camino secuencial funciona) |
| b) 4 altas de bot simultáneas × 12 rondas | 48/48 respondieron `{ok:true}`, pero solo 12 quedaron guardados: **36 bots perdidos** (12/12 rondas con pérdida) |
| c) quitar un bot mientras se añade otro × 15 | el bot quitado reaparece: 10 · correcto: 5 → **10/15 incorrectas** |
| d) reclamar la ficha de un bot mientras se añade otro × 15 | ficha duplicada (anfitrión y bot con la misma pieza): 9 · el bot nuevo se perdió: 6 → **15/15 incorrectas** |
| g) la escritura de `rooms.bots` falla (error real de PostgreSQL) | HTTP 200 `{"ok":true}`; bots guardados: **0** |
| h) falla `rooms.status = 'playing'` al empezar | HTTP 200 `ok`; la sala sigue en «lobby» con partida creada: true; reintentar «Empezar» → HTTP 400 «No se pudo iniciar la partida» (sala atascada: lobby) |
| e) 1 humano + 1 bot, el servidor debe mover al bot | **la versión de la partida no avanzó** (3 → 3) tras 4 avisos `tick`; todos HTTP 400 «No se pudo registrar el vencimiento» |
| f) 3 jugadores avisan del vencimiento a la vez × 10 | estado +1, filas de historial = 0: 10 → **10/10 con historial inconsistente** |
| i) control: vencimiento de un humano sin concurrencia | HTTP 200, versión 0 → 1, filas de historial: 1 (el camino `tick` funciona cuando el actor es una persona) |

## Causa raíz 1 — los bots nunca se mueven (escenario e)

El servidor juega por un bot desde `tick` → `applyTimeout`. Para registrar la jugada inserta en `public.game_actions` con `user_id = <id del bot>`. Los ids de bot son `bot-xxxxxxxx` y `user_id` es `uuid`: PostgreSQL rechaza la fila y la función responde HTTP 400 «No se pudo registrar el vencimiento». El navegador descarta el error (`.catch(() => {})` en `src/screens/Game.tsx`), así que el temporizador del bot vence una y otra vez sin que nada avance.

Error de PostgreSQL (log real, primeras líneas):
```
2026-12-23 01:07:54.583 UTC [6041] authenticator@postgres ERROR:  invalid input syntax for type uuid: "bot-f66c573f"
2026-12-23 01:07:54.583 UTC [6041] authenticator@postgres CONTEXT:  unnamed portal with parameters: $1 = '{"room_id":"880d8bee-469f-480d-aa69-92efb238d3d6","action_id":"485105af-c42d-49d9-abbe-1e0107170815","user_id":"bot-f66c573f","action":{"type":"bid","amount":20,"timeout":true,"deadline":1797988073259},"version":4}'
2026-12-23 01:07:54.583 UTC [6041] authenticator@postgres STATEMENT:  WITH pgrst_source AS (INSERT INTO "public"."game_actions"("action", "action_id", "room_id", "user_id", "version") SELECT "pgrst_body"."action", "pgrst_body"."action_id", "pgrst_body"."room_id", "pgrst_body"."user_id", "pgrst_body"."version" FROM (SELECT $1 AS json_data) pgrst_payload, LATERAL (SELECT "action", "action_id", "room_id", "user_id", "version" FROM json_to_record(pgrst_payload.json_data) AS _("action" jsonb, "action_id" uuid, "room_id" uuid, "user_id" uuid, "version" integer) ) pgrst_body  RETURNING 1) SELECT '' AS total_result_set, pg_catalog.count(_postgrest_t) AS page_total, array[]::text[] AS header, ''::text AS body, nullif(current_setting('response.headers', true), '') AS response_headers, nullif(current_setting('response.status', true), '') AS response_status, '' AS response_inserted FROM (SELECT * FROM pgrst_source) _postgrest_t
```

Llamadas de la función a PostgREST sobre `game_actions` (log real del gateway):
```json
[
  {
    "t": "2026-12-23T01:07:54.584Z",
    "method": "POST",
    "path": "/rest/v1/game_actions",
    "status": 400
  },
  {
    "t": "2026-12-23T01:07:57.110Z",
    "method": "POST",
    "path": "/rest/v1/game_actions",
    "status": 400
  },
  {
    "t": "2026-12-23T01:07:59.649Z",
    "method": "POST",
    "path": "/rest/v1/game_actions",
    "status": 400
  },
  {
    "t": "2026-12-23T01:08:02.185Z",
    "method": "POST",
    "path": "/rest/v1/game_actions",
    "status": 400
  }
]
```

Observación completa:
```json
{
  "setup": {
    "firstActorIsBot": false,
    "humanMoves": 3,
    "botId": "bot-f66c573f",
    "level": "normal",
    "phase": "auction"
  },
  "driver": "browser",
  "timerDeadlineInMs": 1288,
  "versionBefore": 3,
  "versionAfter": 3,
  "advanced": false,
  "stillBotsTurn": true,
  "observedForMs": 10223,
  "ticks": [
    {
      "n": 1,
      "afterDeadlineMs": 1301,
      "status": 400,
      "body": {
        "error": "No se pudo registrar el vencimiento"
      },
      "version": 3,
      "actorNow": "bot-f66c573f",
      "phase": "auction"
    },
    {
      "n": 2,
      "afterDeadlineMs": 3833,
      "status": 400,
      "body": {
        "error": "No se pudo registrar el vencimiento"
      },
      "version": 3,
      "actorNow": "bot-f66c573f",
      "phase": "auction"
    },
    {
      "n": 3,
      "afterDeadlineMs": 6357,
      "status": 400,
      "body": {
        "error": "No se pudo registrar el vencimiento"
      },
      "version": 3,
      "actorNow": "bot-f66c573f",
      "phase": "auction"
    },
    {
      "n": 4,
      "afterDeadlineMs": 8901,
      "status": 400,
      "body": {
        "error": "No se pudo registrar el vencimiento"
      },
      "version": 3,
      "actorNow": "bot-f66c573f",
      "phase": "auction"
    }
  ],
  "actionRows": [
    {
      "version": 1,
      "actor": "cdc94275-9566-4027-94dd-1467a92e6ef6",
      "timeout": null
    },
    {
      "version": 2,
      "actor": "cdc94275-9566-4027-94dd-1467a92e6ef6",
      "timeout": null
    },
    {
      "version": 3,
      "actor": "cdc94275-9566-4027-94dd-1467a92e6ef6",
      "timeout": null
    }
  ]
}
```

## Causa raíz 2 — «añado un bot y no pasa nada» (escenarios b, c, d, g)

`addBot`, `removeBot` y `setPlayer` leen `rooms.bots`, lo modifican en memoria y lo reescriben entero con `update({bots})`, sin comprobar el error y sin ninguna exclusión entre peticiones. Dos peticiones que se solapan (doble clic, dos pestañas, reintento) leen la misma lista y la última escritura borra el trabajo de la otra, pero las dos responden `ok:true`.

**b)** 4 peticiones simultáneas de `addBot`, 12 salas nuevas:
```json
{
  "requested": 48,
  "okResponses": 48,
  "stored": 12,
  "lost": 36,
  "roundsWithLoss": 12,
  "roundsWithDuplicates": 0
}
```
Por ronda (estados HTTP, respuestas ok, guardados): [200,200,200,200 ok=4 guardados=1] [200,200,200,200 ok=4 guardados=1] [200,200,200,200 ok=4 guardados=1] [200,200,200,200 ok=4 guardados=1] [200,200,200,200 ok=4 guardados=1] [200,200,200,200 ok=4 guardados=1] [200,200,200,200 ok=4 guardados=1] [200,200,200,200 ok=4 guardados=1] [200,200,200,200 ok=4 guardados=1] [200,200,200,200 ok=4 guardados=1] [200,200,200,200 ok=4 guardados=1] [200,200,200,200 ok=4 guardados=1]

**c)** `removeBot` de un bot + `addBot` a la vez, sala con 2 bots (correcto = el quitado no está, el otro sigue y hay uno nuevo):
```json
{
  "histogram": {
    "el bot quitado reaparece": 10,
    "correcto": 5
  },
  "wrong": 10,
  "of": 15
}
```

**d)** `setPlayer` reclamando la ficha de un bot + `addBot` a la vez (correcto = 2 bots, sin fichas repetidas):
```json
{
  "histogram": {
    "ficha duplicada (anfitrión y bot con la misma pieza)": 9,
    "el bot nuevo se perdió": 6
  },
  "wrong": 15,
  "of": 15,
  "ejemplo": [
    {
      "round": 0,
      "claimStatus": 200,
      "claimBody": "ok",
      "addStatus": 200,
      "finalBots": 2,
      "hostToken": "3d:clasico",
      "botTokens": [
        "3d:clasico",
        "3d:deportivo"
      ],
      "duplicateTokens": [
        "3d:clasico"
      ],
      "duplicateColors": [],
      "addLost": false,
      "outcome": "ficha duplicada (anfitrión y bot con la misma pieza)"
    },
    {
      "round": 1,
      "claimStatus": 200,
      "claimBody": "ok",
      "addStatus": 200,
      "finalBots": 2,
      "hostToken": "3d:clasico",
      "botTokens": [
        "3d:clasico",
        "3d:deportivo"
      ],
      "duplicateTokens": [
        "3d:clasico"
      ],
      "duplicateColors": [],
      "addLost": false,
      "outcome": "ficha duplicada (anfitrión y bot con la misma pieza)"
    },
    {
      "round": 2,
      "claimStatus": 200,
      "claimBody": "ok",
      "addStatus": 200,
      "finalBots": 2,
      "hostToken": "3d:clasico",
      "botTokens": [
        "3d:clasico",
        "3d:deportivo"
      ],
      "duplicateTokens": [
        "3d:clasico"
      ],
      "duplicateColors": [],
      "addLost": false,
      "outcome": "ficha duplicada (anfitrión y bot con la misma pieza)"
    }
  ]
}
```

**g)** Fallo de escritura inyectado con un disparador de PostgreSQL que lanza un error real (53300) al añadir un bot. La API responde:
```json
{
  "status": 200,
  "body": {
    "ok": true
  },
  "botsGuardados": 0
}
```
Error real de PostgreSQL:
```
2026-12-23 01:07:51.468 UTC [6031] authenticator@postgres ERROR:  fallo de escritura inyectado en rooms.bots
2026-12-23 01:07:51.468 UTC [6031] authenticator@postgres CONTEXT:  PL/pgSQL function _inject_fail_bots() line 1 at RAISE
```

## Causa raíz 3 — la partida se queda en el lobby (escenario h)

`start` inserta el estado de la partida y después actualiza `rooms.status` sin comprobar el resultado. Con la segunda escritura fallida:
```json
{
  "first": {
    "status": 200,
    "body": {
      "ok": true,
      "now": 1797988071631
    }
  },
  "roomStatus": "lobby",
  "hasGameState": true,
  "retryAfterRepair": {
    "status": 400,
    "body": {
      "error": "No se pudo iniciar la partida",
      "now": 1797988071676
    }
  },
  "roomStatusAfterRetry": "lobby"
}
```

## Causa raíz 4 — historial de jugadas inconsistente (escenario f)

Cuando varios navegadores avisan del vencimiento a la vez, el perdedor de la carrera borra por criterios (sala, versión, actor, `timeout`) y esos criterios también coinciden con la fila del ganador: el estado avanza pero el historial queda sin la jugada.
```json
{
  "histogram": {
    "estado +1, filas de historial = 0": 10
  },
  "inconsistent": 10,
  "of": 10,
  "ejemplo": {
    "round": 0,
    "historyRowsTotal": 0,
    "statuses": [
      200,
      200,
      200
    ],
    "bodies": [
      {
        "expired": false,
        "busy": false,
        "waitMs": true,
        "idle": false,
        "error": null
      },
      {
        "expired": true,
        "busy": false,
        "waitMs": false,
        "idle": false,
        "error": null
      },
      {
        "expired": false,
        "busy": false,
        "waitMs": true,
        "idle": false,
        "error": null
      }
    ],
    "versionBefore": 0,
    "versionAfter": 1,
    "historyRowsForNewVersion": 0,
    "advancedBy": 1,
    "historyMatchesState": false
  }
}
```

## Control (escenario i)
```json
{
  "status": 200,
  "body": {
    "ok": true,
    "expired": true
  },
  "versionBefore": 0,
  "versionAfter": 1,
  "historyRows": 1,
  "actorWasHuman": true
}
```

## Lo que NO se pudo comprobar aquí
- Supabase real (latencias, arranques en frío de las Edge Functions, límites de conexiones, Realtime): no hay acceso a su red; se usan PostgreSQL y PostgREST reales, pero GoTrue, Kong y Realtime están emulados.
- Con latencias de producción (más altas que las de este entorno local) las carreras de los escenarios b, c, d y f son, si acaso, más probables.
