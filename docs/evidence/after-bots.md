# Evidencia «después» — bots (código corregido)

Generado automáticamente por `tests/integration/bots.int.test.ts` el 2026-12-23T01:54:41.836Z (UTC). Todos los números salen de la ejecución; nada está escrito a mano ni estimado. La columna «Antes» se copia del resumen que generó la línea base (`baseline-bots.md`).

**Entorno (reales):** PostgreSQL 17.12 on x86_64-pc-linux-gnu · PostgREST 12.2.8 · deno 2.9.10 (stable, release, x86_64-unknown-linux-gnu) ejecutando la Edge Function `api` de este árbol, con `supabase-js@2`, y TODAS las migraciones SQL del repositorio (incluida `20261226000000_bots_reliability.sql`) aplicadas en orden.
**Emulados (no son Supabase):** GoTrue, Kong y Realtime; `pg_cron`/`pg_net`/Vault no existen en este entorno: la ejecución programada se prueba llamando a la Edge Function con el secreto, exactamente como lo haría `pg_net`. Ver `scripts/stack/README.md`.
**Cómo repetirlo:** `bash scripts/stack/install.sh` y `TONOPOLY_INT=1 WRITE_EVIDENCE=1 npx vitest run --config vitest.int.config.ts tests/integration/bots.int.test.ts`.

## Resumen: antes → después

| Escenario | Antes (línea base, commit 23974b1) | Después (este código) |
|---|---|---|
| a) 7 bots uno tras otro | 7/7 respuestas 200; guardados 7; el octavo: HTTP 400 «La sala está llena» (el camino secuencial funciona) | 7/7 respuestas 200; guardados 7; el octavo: HTTP 400 «La sala está llena»; fichas/colores/nombres repetidos: 0 |
| b) 4 altas simultáneas × 12 rondas | 48/48 respondieron `{ok:true}`, pero solo 12 quedaron guardados: 36 bots perdidos (12/12 rondas con pérdida) | 48/48 ok y **48 guardados (0 perdidos)**; rondas con repetidos: 0 |
| b2) 10 altas simultáneas con solo 7 lugares | (no medido antes: la capacidad no se validaba en el servidor) | aceptadas 7, rechazadas 3 (HTTP 400 «La sala está llena»); guardados 7; repetidos: 0 |
| c) quitar + añadir a la vez × 15 | el bot quitado reaparece: 10 · correcto: 5 → 10/15 incorrectas | correcto: 15 → **0/15 incorrectas** |
| d) reclamar ficha de un bot + añadir a la vez × 15 | ficha duplicada (anfitrión y bot con la misma pieza): 9 · el bot nuevo se perdió: 6 → 15/15 incorrectas | correcto: 15 → **0/15 incorrectas** |
| g) falla la escritura de `rooms.bots` | HTTP 200 `{"ok":true}`; bots guardados: 0 | HTTP 503 «No se pudo añadir el bot, inténtalo otra vez»; bots guardados: **0**; registrado en `server_log`: true |
| h) falla `rooms.status = 'playing'` al empezar | HTTP 200 `ok`; la sala sigue en «lobby» con partida creada: true; reintentar «Empezar» → HTTP 400 «No se pudo iniciar la partida» (sala atascada: lobby) | HTTP 503 «No se pudo iniciar la partida»; sala en «lobby», partida a medias creada: **false**; reintentar → HTTP 200, sala «playing» |
| e) 1 humano + 1 bot: el servidor mueve al bot | la versión de la partida no avanzó (3 → 3) tras 4 avisos `tick`; todos HTTP 400 «No se pudo registrar el vencimiento» | **la versión avanzó 0 → 3** con un solo aviso `tick` (HTTP 200, 3 jugadas registradas) |
| f) 3 avisos de vencimiento a la vez × 10 | estado +1, filas de historial = 0: 10 → 10/10 con historial inconsistente | estado +1, filas de historial = 1: 10 → **0/10 inconsistentes**, errores HTTP: 0 |
| i) control: vencimiento de una persona | HTTP 200, versión 0 → 1, filas de historial: 1 (el camino `tick` funciona cuando el actor es una persona) | HTTP 200, versión 0 → 1, historial: 1 fila (system, sin cuenta atribuida: true) |

## Pruebas nuevas

| Escenario | Resultado medido |
|---|---|
| idempotencia: 3 altas simultáneas + 1 reintento con el mismo `reqId` | 4 llamadas con el mismo `reqId` → 1 bot (mismo id: true); otro `reqId` → un segundo bot (HTTP 200, 2 en total) |
| rellenar / cambiar nivel / quitar todos | rellenar con nivel «difícil»: +6 (sala de 8); lugar libre → HTTP 400; `setBot` difícil → fácil conservando id, ficha y color; solo el anfitrión (HTTP 403 a otra persona); quitar todos → 0 bots y 2 personas siguen; rellenar 3 → 3 |
| **una persona contra 7 bots** durante 91 s | versión 46, 46 jugadas registradas (bot: 40 · human: 6); avisos `tick`: 6, fallidos 0; **jugaron 7/7 bots**; historial consecutivo: true; errores en `server_log`: 0; turnos de rescate: 0 |
| **ejecución programada sin ningún navegador** | dentro de los 8 s de margen: versión 0 → 0 (no interviene); pasado el margen: **0 → 8** en 20581 ms (8 jugadas: bot); secreto equivocado → HTTP 401; sin secreto → HTTP 401 |
| estado ya atascado («subasta» sin subasta) | fase auction sin subasta → un `tick` (HTTP 200) → versión 0 → 1, fase **end**; segundo `tick` HTTP 200 |
| partida terminada con bots | salir de la partida: HTTP 200; sala «finished», fase «over»; resultados: [{"valid":false,"winner":null,"ranked":false}]; saldos del jugador sin cambios: true |
| las funciones internas NO se llaman desde el navegador | 16 funciones revisadas (anon: 0 con permiso, sesión de persona: touch_room); llamar a `lobby_add_bot` por la API con la sesión de otra persona → HTTP 403, con la del propio anfitrión → HTTP 403, sin sesión → HTTP 401; bots tras los intentos: 0; con la clave de servicio la misma llamada → HTTP 200 (bots: 1); `server_log` leído por una persona → HTTP 403 |
| partida **válida** de 2 personas + 2 bots que termina | sala «finished», fase «over»; resultado [{"valid":true,"winner":null,"ranked":false}]; jugadores del resumen: 4 (2 bots, sin ningún id de bot en columnas de cuenta); partidas jugadas +1 y +1 (solo personas); errores en `server_log`: 0 |
| partida abandonada (45 min sin humanos) | con actividad: se mantiene «playing»; abandonada: cerradas 1 → sala «finished», resultado [{"valid":false,"winner":null,"reaped":true}]; sin premios (saldos iguales): true; segunda ejecución: 0 |
| un intruso no puede mover ni añadir bots | tick HTTP 403 «No participas en esta partida» · addBot HTTP 403 «Solo el anfitrión» · action HTTP 403 «No participas en esta partida» |

## Detalle por escenario

**e) bot que juega gracias a `tick`** (la versión pasa de 0 a 3; filas nuevas del historial, sin cuenta humana atribuida):
```json
[
  {
    "version": 1,
    "actor_type": "bot",
    "actor_id": "bot-41a60e59",
    "user_id": null,
    "tipo": "roll"
  },
  {
    "version": 2,
    "actor_type": "bot",
    "actor_id": "bot-41a60e59",
    "user_id": null,
    "tipo": "buy"
  },
  {
    "version": 3,
    "actor_type": "bot",
    "actor_id": "bot-41a60e59",
    "user_id": null,
    "tipo": "endTurn"
  }
]
```
Avisos:
```json
[
  {
    "n": 1,
    "status": 200,
    "ms": 7212,
    "body": {
      "ok": true,
      "expired": true,
      "steps": 3
    },
    "version": 3,
    "actorNow": "f967f6ff-826a-4772-a0ea-0606e35d3ad9",
    "phase": "roll"
  }
]
```
Errores de PostgreSQL durante el escenario (debe estar vacío):
```
(sin líneas)
```

**f) varios navegadores avisan a la vez:** estado +1, filas de historial = 1: 10

**g) fallo real de PostgreSQL al añadir un bot:**
```
2026-12-23 01:52:27.603 UTC [4679] authenticator@postgres ERROR:  fallo de escritura inyectado en rooms.bots
2026-12-23 01:52:27.603 UTC [4679] authenticator@postgres CONTEXT:  PL/pgSQL function _inject_fail_bots() line 1 at RAISE
```
`server_log`: ```json
[
  {
    "level": "error",
    "op": "addBot",
    "message": "fallo de escritura inyectado en rooms.bots"
  }
]
```

**h) fallo al cambiar el estado de la sala:**
```json
{
  "first": {
    "status": 503,
    "body": {
      "error": "No se pudo iniciar la partida",
      "now": 1797990747703
    }
  },
  "roomStatus": "lobby",
  "hasGameState": false,
  "retryAfterRepair": {
    "status": 200,
    "body": {
      "ok": true,
      "now": 1797990747738
    }
  },
  "roomStatusAfterRetry": "playing"
}
```

**l) una persona contra 7 bots:**
```json
{
  "roster": [
    {
      "id": "bot-34accc95",
      "level": "easy",
      "name": "Bot 1 (fácil)"
    },
    {
      "id": "bot-24893334",
      "level": "normal",
      "name": "Bot 2 (normal)"
    },
    {
      "id": "bot-bf807451",
      "level": "hard",
      "name": "Bot 3 (difícil)"
    },
    {
      "id": "bot-a9daf25f",
      "level": "normal",
      "name": "Bot 4 (normal)"
    },
    {
      "id": "bot-68d7298a",
      "level": "hard",
      "name": "Bot 5 (difícil)"
    },
    {
      "id": "bot-5c1d1b39",
      "level": "easy",
      "name": "Bot 6 (fácil)"
    },
    {
      "id": "bot-e100f9a6",
      "level": "hard",
      "name": "Bot 7 (difícil)"
    }
  ],
  "version": 46,
  "phase": "buy",
  "round": 1,
  "humanMoves": 6,
  "humanRejected": 0,
  "tickCalls": 6,
  "tickSteps": 40,
  "maxTickMs": 18094,
  "historyRows": 46,
  "byActorType": {
    "bot": 40,
    "human": 6
  },
  "perBot": {
    "bot-e100f9a6": 8,
    "bot-24893334": 8,
    "bot-5c1d1b39": 6,
    "bot-34accc95": 5,
    "bot-a9daf25f": 4,
    "bot-bf807451": 4,
    "bot-68d7298a": 5
  },
  "contiguous": {
    "rows": 46,
    "distinct": 46,
    "min": 1,
    "max": 46,
    "ok": true
  },
  "serverLog": [],
  "pgErrors": []
}
```

**m) ejecución programada:**
```json
{
  "reached": true,
  "botId": "bot-81231d2a",
  "versionBefore": 0,
  "versionDuringGrace": 0,
  "versionAfter": 8,
  "advanced": true,
  "early": {
    "status": 200,
    "body": {
      "ok": true,
      "rooms": 0,
      "steps": 0,
      "reaped": 0,
      "finalized": 0,
      "errors": 0,
      "ms": 13
    }
  },
  "cron": {
    "status": 200,
    "ms": 20581,
    "body": {
      "ok": true,
      "rooms": 1,
      "steps": 8,
      "reaped": 0,
      "finalized": 0,
      "errors": 0,
      "ms": 20578
    }
  },
  "wrongSecret": {
    "status": 401,
    "error": "No autorizado"
  },
  "noHeader": {
    "status": 401,
    "error": "Sesión no válida"
  },
  "newRows": [
    {
      "version": 1,
      "actor_type": "bot",
      "actor_id": "bot-81231d2a",
      "user_id": null
    },
    {
      "version": 2,
      "actor_type": "bot",
      "actor_id": "bot-81231d2a",
      "user_id": null
    },
    {
      "version": 3,
      "actor_type": "bot",
      "actor_id": "bot-81231d2a",
      "user_id": null
    },
    {
      "version": 4,
      "actor_type": "bot",
      "actor_id": "bot-6787c7b9",
      "user_id": null
    },
    {
      "version": 5,
      "actor_type": "bot",
      "actor_id": "bot-6787c7b9",
      "user_id": null
    },
    {
      "version": 6,
      "actor_type": "bot",
      "actor_id": "bot-6787c7b9",
      "user_id": null
    },
    {
      "version": 7,
      "actor_type": "bot",
      "actor_id": "bot-22dd7c8c",
      "user_id": null
    },
    {
      "version": 8,
      "actor_type": "bot",
      "actor_id": "bot-22dd7c8c",
      "user_id": null
    }
  ],
  "contiguous": {
    "rows": 8,
    "distinct": 8,
    "min": 1,
    "max": 8,
    "ok": true
  }
}
```

**n) estado atascado:**
```json
{
  "stuckPhase": "auction",
  "stuckHasAuction": false,
  "versionBefore": 0,
  "tick": {
    "status": 200,
    "body": {
      "ok": true,
      "expired": true,
      "steps": 1
    }
  },
  "versionAfter": 1,
  "phaseAfter": "end",
  "hasAuctionAfter": false,
  "logTail": [
    "Empieza la partida. Turno de Anfitrión.",
    "El servidor corrigió un estado inconsistente de la partida."
  ],
  "serverLog": [
    {
      "level": "warn",
      "op": "advance",
      "code": null,
      "message": "Un turno automático falló y se aplicó una acción segura: No puedes terminar el turno ahora · estado reparado"
    }
  ],
  "secondTick": {
    "status": 200
  }
}
```

**o) partida terminada:**
```json
{
  "leave": {
    "status": 200,
    "body": {
      "ok": true
    }
  },
  "roomStatus": "finished",
  "phase": "over",
  "matchResults": [
    {
      "valid": false,
      "winner": null,
      "ranked": false
    }
  ],
  "humanRows": [
    {
      "type": "resign",
      "hasAccount": true
    }
  ],
  "profileBefore": {
    "id": "1afd3e39-0e18-4109-9099-c4278ae2d0f1",
    "xp": 0,
    "name": "Jugador8995",
    "wins": 0,
    "coins": 0,
    "frame": "fr_none",
    "games": 0,
    "title": "ti_rookie",
    "avatar": "av_hat",
    "rating": 1000,
    "streak": 0,
    "totals": {},
    "diamonds": 0,
    "equipped": {},
    "username": "Jugador8995",
    "last_seen": "2026-12-23T01:54:41.239+00:00",
    "created_at": "2026-12-23T01:54:41.231289+00:00",
    "name_color": null,
    "best_streak": 0,
    "peak_rating": 1000,
    "ranked_wins": 0,
    "display_role": "player",
    "last_win_day": null,
    "ranked_games": 0,
    "rewarded_day": null,
    "rewarded_today": 0,
    "last_name_change": null
  },
  "profileAfter": {
    "id": "1afd3e39-0e18-4109-9099-c4278ae2d0f1",
    "xp": 0,
    "name": "Jugador8995",
    "wins": 0,
    "coins": 0,
    "frame": "fr_none",
    "games": 0,
    "title": "ti_rookie",
    "avatar": "av_hat",
    "rating": 1000,
    "streak": 0,
    "totals": {},
    "diamonds": 0,
    "equipped": {},
    "username": "Jugador8995",
    "last_seen": "2026-12-23T01:54:41.239+00:00",
    "created_at": "2026-12-23T01:54:41.231289+00:00",
    "name_color": null,
    "best_streak": 0,
    "peak_rating": 1000,
    "ranked_wins": 0,
    "display_role": "player",
    "last_win_day": null,
    "ranked_games": 0,
    "rewarded_day": null,
    "rewarded_today": 0,
    "last_name_change": null
  },
  "serverLog": [],
  "tickAfterOver": {
    "status": 200,
    "body": {
      "ok": true,
      "idle": true
    }
  }
}
```

**p) partida abandonada:**
```json
{
  "stillPlayingWithActivity": "playing",
  "freshCron": {
    "status": 200,
    "reaped": 0
  },
  "cron": {
    "status": 200,
    "reaped": 1,
    "errors": 0
  },
  "roomStatus": "finished",
  "phase": "over",
  "matchResults": [
    {
      "valid": false,
      "winner": null,
      "reaped": true
    }
  ],
  "profileBefore": {
    "id": "287bc6b7-f3e9-43ba-a6e8-3cf3a09e6fb5",
    "xp": 0,
    "name": "Jugador9584",
    "wins": 0,
    "coins": 0,
    "frame": "fr_none",
    "games": 0,
    "title": "ti_rookie",
    "avatar": "av_hat",
    "rating": 1000,
    "streak": 0,
    "totals": {},
    "diamonds": 0,
    "equipped": {},
    "username": "Jugador9584",
    "last_seen": "2026-12-23T01:54:41.628+00:00",
    "created_at": "2026-12-23T01:54:41.622801+00:00",
    "name_color": null,
    "best_streak": 0,
    "peak_rating": 1000,
    "ranked_wins": 0,
    "display_role": "player",
    "last_win_day": null,
    "ranked_games": 0,
    "rewarded_day": null,
    "rewarded_today": 0,
    "last_name_change": null
  },
  "profileAfter": {
    "id": "287bc6b7-f3e9-43ba-a6e8-3cf3a09e6fb5",
    "xp": 0,
    "name": "Jugador9584",
    "wins": 0,
    "coins": 0,
    "frame": "fr_none",
    "games": 0,
    "title": "ti_rookie",
    "avatar": "av_hat",
    "rating": 1000,
    "streak": 0,
    "totals": {},
    "diamonds": 0,
    "equipped": {},
    "username": "Jugador9584",
    "last_seen": "2026-12-23T01:54:41.628+00:00",
    "created_at": "2026-12-23T01:54:41.622801+00:00",
    "name_color": null,
    "best_streak": 0,
    "peak_rating": 1000,
    "ranked_wins": 0,
    "display_role": "player",
    "last_win_day": null,
    "ranked_games": 0,
    "rewarded_day": null,
    "rewarded_today": 0,
    "last_name_change": null
  },
  "secondCron": {
    "status": 200,
    "reaped": 0
  }
}
```

## Lo que NO se pudo comprobar aquí
- Supabase real (latencias, arranques en frío, límites de conexiones, Realtime): no hay acceso a su red. PostgreSQL, PostgREST y Deno son reales; GoTrue, Kong y Realtime están emulados.
- `pg_cron`, `pg_net` y Vault: la planificación de 30 s se documenta en `docs/BOTS.md` con las fuentes de Supabase; aquí se probó lo que ocurre CUANDO se invoca (el mismo código que ejecuta `pg_net`).
- Con latencias de producción las carreras de los escenarios b, c, d y f son más probables, no menos; la corrección no depende del tiempo: usa bloqueo de fila y versión comprobada en la base.
