# Simulación de partidas completas del motor — resultados

> **Corrida «antes» (línea base).** Es la misma matriz (1.000 partidas, semilla 1) jugada contra el motor ORIGINAL del commit `23974b1`, sin ninguna de las correcciones de la Fase 2. Sirve para comparar con `sim-1000.md` (motor corregido). Cómo repetirla: ver «Cómo repetir» en `sim-findings.md`.


> Generado con `node scripts/sim/run.ts --games 1000 --seed 1 --out out/sim-1000-motor-original` el 22 de diciembre de 2026 a las 7:23 p.m.. Motor: commit `motor original 23974b1 (antes de las correcciones)`, huella de los archivos del motor `62060a994d54` (los resultados valen para ESA versión del motor; los vencimientos se resuelven con `applyTimeout`). Node v22.23.5, 2 núcleos, 2 hilo(s). Tiempo total: 3.0 min.

## 1. Resultado en pocas líneas

- **1,000 partidas completas** (464,993 transiciones del motor) jugadas con reloj virtual y semilla fija 1.
- **Terminaron:** capped 35 · crashed 3 · finished 956 · stalled 2 · waiting 4.
- **Partidas con algún bloqueo o caída** (estancadas o con excepción): **5**. Partidas con alguna violación de invariantes de gravedad “error”: **5**.
- **Códigos de violación distintos:** 3 de gravedad error, 2 avisos, 2 informativos.
- **Frontera con la base de datos:** 335,817 acciones (72.2 % del total) tienen como actor un id que no es uuid (todas son de bots) y no caben en `game_actions.user_id uuid` (ver §5).

## 2. Qué se simuló y qué NO

**Se simuló:** el motor real (`supabase/functions/_shared/engine`, el mismo código que ejecuta la Edge Function `api`) con las reglas de tiempo del servidor. Los bots solo mueven cuando vence su temporizador (`applyTimeout`, igual que `tick`); los humanos simulados actúan con retardo, dejan vencer el tiempo, se desconectan o abandonan. El reloj es virtual: salta al próximo vencimiento, de modo que una partida de horas se juega en milisegundos. Tras **cada** transición se comprueban los invariantes de §4.

**No se simuló** (se prueba aparte, con PostgreSQL y las Edge Functions reales): la base de datos, las transacciones, la concurrencia entre pestañas, la red, Realtime ni el navegador. Un resultado “0 bloqueos” aquí significa solo que **la lógica del motor** no bloquea; no demuestra que el servidor completo no lo haga.

Niveles de bot probados: **easy, normal, hard** (origen: motor (en tiempo de ejecución)).

## 3. Resultados globales

| Medida | Valor |
|---|---|
| Partidas | 1,000 |
| Transiciones del motor | 464,993 |
| Rondas jugadas (suma) | 37,294 |
| Tiempo virtual jugado | 364.0 h |
| Tiempo real (suma de partidas) | 6.0 min |
| Tiempo real de la ejecución | 3.0 min |
| Vencimientos resueltos por bots | 237,852 |
| Vencimientos de humanos | 3,788 |
| Salto de reloj máximo de un bot | 69,000 ms |
| Máx. acciones en un mismo turno | 78 |
| Subastas | 7,721 |
| Bancarrotas | 845 |
| Abandonos (resign) | 135 |
| Humanos reemplazados por bot | 101 |
| Humanos expulsados por ausencia | 125 |
| Cartas especiales usadas | 347 |
| Eventos económicos | 4,787 |
| Comprobaciones de pureza (misma entrada + mismo azar) | 92,602 |
| Comprobaciones de información oculta en bots | 221,264 |
| Comprobaciones de la acción segura (safeAction siempre legal) | 0 |

## 4. Invariantes comprobados y violaciones encontradas

Tras cada transición: dinero entero y ≥ 0; eliminados sin dinero ni propiedades; propiedades con dueño vivo; casas ≤ 5 y solo en grupos completos y sin hipotecas; coherencia fase ↔ subasta/deuda (`fase=subasta` sin subasta, etc.); deudor = quien tiene el turno y acreedor vivo; temporizador presente, finito y posterior al reloj para quien debe actuar; `seq` y `turnCount` monótonos; mismos jugadores y orden; bots que no cambian de nivel; conservación del dinero **exacta** en acciones deterministas (comprar, pujar, construir, vender, hipotecar, multas, tratos, cartas) y **acotada** en tiradas, fin de turno y vencimientos; casas totales que cuadran; el trato aceptado transfiere exactamente lo ofrecido; el motor no muta su entrada y es determinista (misma entrada + mismo azar ⇒ mismo resultado); los bots no ven mazos ni cartas ajenas; el fin de partida es coherente con su causa.

| Código | Gravedad | Veces | Partidas | Primer ejemplo (reproducir con --only) |
|---|---|---|---|---|
| `S07-fase-subasta-sin-subasta` | error | 5 | 5 | índice 37, semilla 3218923642, paso 271: La fase es “subasta” pero no hay subasta: ningún jugador puede actuar (partida bloqueada) |
| `T01-excepcion-en-turno-de-bot` | error | 3 | 3 | índice 37, semilla 3218923642, paso 271: El turno del bot bot-abc81199 (normal) lanzó «No hay subasta activa» con la acción propuesta null: el servidor no podría avanzar la partida [err reducer.ts:10 ← need redu |
| `T03-ningun-jugador-puede-actuar` | error | 2 | 2 | índice 77, semilla 803638054, paso 9: No hay ninguna acción legal para bc9a3b86-2076-4e21-a826-5f546465add7 en fase auction (partida bloqueada) |
| `G01-partida-sin-fin` | warn | 35 | 35 | índice 32, semilla 3168590785, paso 2193: Sin límite de turnos la partida llevaba 150 rondas sin ganador |
| `S11-log-sin-limite` | warn | 17 | 16 | índice 82, semilla 3135874190, paso 267: El registro tiene 151 líneas |

### `S07-fase-subasta-sin-subasta` (error) — 5 veces en 5 partidas

- Partida 37 · A-bots-y-un-humano · mapa parks · H:drops B:easy B:easy B:easy B:normal B:easy · semilla 3218923642 · paso 271
  - La fase es “subasta” pero no hay subasta: ningún jugador puede actuar (partida bloqueada)
  - Estado: `fase=auction turno=2 ronda=8 tc=50 seq=272 dados=4,6 | bot-5960[easy] $132@12J f0a25eff✗ $0@30 >bot-abc8[normal] $262@34 bot-25fc[easy] $224@14 bot-dbba[easy] $168@12J bot-9f7a[easy] $400@12J | timer{auction vence 1000000759031} || jugadas previas: t:bot-abc8:roll ; t:bot-abc8:decline ; t:bot-abc8:bid ; t:bot-25fc:bid ; t:bot-dbba:bid ; t:bot-9f7a:bid ; t:bot-5960:bid ; t:f0a25eff:pass*`
  - Repetir: `node scripts/sim/run.ts --games 1000 --seed 1 --only 37`
- Partida 77 · D-ausentes-y-abandonos · mapa usa · H:afk B:hard H:drops · semilla 803638054 · paso 9
  - La fase es “subasta” pero no hay subasta: ningún jugador puede actuar (partida bloqueada)
  - Estado: `fase=auction turno=2 ronda=0 tc=2 seq=10 dados=6,3 | 02be078e✗ $0@4 bot-8640[hard] $2870@10 >bc9a3b86 $3000@9 | timer{auction vence 1000000130298} || jugadas previas: t:02be078e:endTurn* ; t:bot-8640:roll ; t:bot-8640:buy ; t:bot-8640:endTurn ; a:bc9a3b86:roll ; a:bc9a3b86:decline ; a:bc9a3b86:pass ; t:02be078e:pass*`
  - Repetir: `node scripts/sim/run.ts --games 1000 --seed 1 --only 77`

### `T01-excepcion-en-turno-de-bot` (error) — 3 veces en 3 partidas

- Partida 37 · A-bots-y-un-humano · mapa parks · H:drops B:easy B:easy B:easy B:normal B:easy · semilla 3218923642 · paso 271
  - El turno del bot bot-abc81199 (normal) lanzó «No hay subasta activa» con la acción propuesta null: el servidor no podría avanzar la partida [err reducer.ts:10 ← need reducer.ts:11 ← applyCore reducer.ts:384 ← applyAction reducer.ts:286 ← applyTimeoutCore reducer.ts:792 ← applyTimeout reducer.ts:766 ← transition sim.ts:130 ← simulateGame sim.ts:260 ← MessagePort.<anonymous> worker.ts:10 ← [nodejs.internal.kHybridDispatch] (node:internal/event_target:843:20)]
  - Estado: `fase=auction turno=2 ronda=8 tc=50 seq=272 dados=4,6 | bot-5960[easy] $132@12J f0a25eff✗ $0@30 >bot-abc8[normal] $262@34 bot-25fc[easy] $224@14 bot-dbba[easy] $168@12J bot-9f7a[easy] $400@12J | timer{auction vence 1000000759031} || jugadas previas: t:bot-abc8:roll ; t:bot-abc8:decline ; t:bot-abc8:bid ; t:bot-25fc:bid ; t:bot-dbba:bid ; t:bot-9f7a:bid ; t:bot-5960:bid ; t:f0a25eff:pass*`
  - Repetir: `node scripts/sim/run.ts --games 1000 --seed 1 --only 37`
- Partida 383 · A-bots-y-un-humano · mapa nyc · H:drops B:hard B:hard B:hard · semilla 3247796112 · paso 147
  - El turno del bot bot-f38f922c (hard) lanzó «No hay subasta activa» con la acción propuesta null: el servidor no podría avanzar la partida [err reducer.ts:10 ← need reducer.ts:11 ← applyCore reducer.ts:384 ← applyAction reducer.ts:286 ← applyTimeoutCore reducer.ts:792 ← applyTimeout reducer.ts:766 ← transition sim.ts:130 ← simulateGame sim.ts:260 ← MessagePort.<anonymous> worker.ts:10 ← [nodejs.internal.kHybridDispatch] (node:internal/event_target:843:20)]
  - Estado: `fase=auction turno=0 ronda=6 tc=24 seq=148 dados=5,5 | >bot-f38f[hard] $342@22 bot-e33e[hard] $230@44 bot-7125[hard] $220@47 58534ea3✗ $0@31 | timer{auction vence 1000000422850} || jugadas previas: t:58534ea3:roll* ; t:58534ea3:endTurn* ; t:bot-f38f:roll ; t:bot-f38f:decline ; t:bot-f38f:bid ; t:bot-e33e:bid ; t:bot-7125:bid ; t:58534ea3:pass*`
  - Repetir: `node scripts/sim/run.ts --games 1000 --seed 1 --only 383`

### `T03-ningun-jugador-puede-actuar` (error) — 2 veces en 2 partidas

- Partida 77 · D-ausentes-y-abandonos · mapa usa · H:afk B:hard H:drops · semilla 803638054 · paso 9
  - No hay ninguna acción legal para bc9a3b86-2076-4e21-a826-5f546465add7 en fase auction (partida bloqueada)
  - Estado: `fase=auction turno=2 ronda=0 tc=2 seq=10 dados=6,3 | 02be078e✗ $0@4 bot-8640[hard] $2870@10 >bc9a3b86 $3000@9 | timer{auction vence 1000000130298} || jugadas previas: t:02be078e:endTurn* ; t:bot-8640:roll ; t:bot-8640:buy ; t:bot-8640:endTurn ; a:bc9a3b86:roll ; a:bc9a3b86:decline ; a:bc9a3b86:pass ; t:02be078e:pass*`
  - Repetir: `node scripts/sim/run.ts --games 1000 --seed 1 --only 77`
- Partida 427 · D-ausentes-y-abandonos · mapa chicago · B:hard H:passive H:drops H:passive · semilla 3259344711 · paso 63
  - No hay ninguna acción legal para 7a716ad2-1f30-4512-9e25-f6fe3dfeb86d en fase auction (partida bloqueada)
  - Estado: `fase=auction turno=0 ronda=4 tc=16 seq=64 dados=6,5 | >7a716ad2 $1690@33 952385ab $1202@25 8359fe5b✗ $0@0 bot-616a[hard] $838@32 | timer{auction vence 1000000343793} || jugadas previas: t:bot-616a:roll ; t:bot-616a:buy ; t:bot-616a:endTurn ; a:7a716ad2:roll ; a:7a716ad2:decline ; a:7a716ad2:bid ; a:952385ab:pass ; t:8359fe5b:pass*`
  - Repetir: `node scripts/sim/run.ts --games 1000 --seed 1 --only 427`

### `G01-partida-sin-fin` (warn) — 35 veces en 35 partidas

- Partida 32 · F-IA-directa · mapa classic · B:easy B:hard B:easy B:hard B:normal B:normal · semilla 3168590785 · paso 2193
  - Sin límite de turnos la partida llevaba 150 rondas sin ganador
  - Estado: `fase=roll turno=0 ronda=150 tc=900 seq=2193 dados=- | >bot-5b02 $2902@0 bot-aa69 $4530@7 bot-96cc $5552@34 bot-87a9 $5895@27 bot-7f0f $4961@17 bot-08f3 $5165@28 | timer{roll vence 1000002203000} || jugadas previas: a:bot-96cc:endTurn ; a:bot-87a9:roll ; a:bot-87a9:endTurn ; a:bot-7f0f:roll ; a:bot-7f0f:endTurn ; a:bot-08f3:roll ; a:bot-08f3:roll ; a:bot-08f3:endTurn`
  - Repetir: `node scripts/sim/run.ts --games 1000 --seed 1 --only 32`
- Partida 60 · F-IA-directa · mapa extended · B:hard B:easy B:normal · semilla 753158102 · paso 1030
  - Sin límite de turnos la partida llevaba 150 rondas sin ganador
  - Estado: `fase=roll turno=0 ronda=150 tc=450 seq=1030 dados=- | >bot-8754 $4315@40 bot-9203 $1051@32 bot-3232 $7215@12J | timer{nulo} || jugadas previas: a:bot-8754:roll ; a:bot-8754:roll ; a:bot-8754:endTurn ; a:bot-9203:roll ; a:bot-9203:endTurn ; a:bot-3232:roll ; a:bot-3232:roll ; a:bot-3232:endTurn`
  - Repetir: `node scripts/sim/run.ts --games 1000 --seed 1 --only 60`

### `S11-log-sin-limite` (warn) — 17 veces en 16 partidas

- Partida 82 · D-ausentes-y-abandonos · mapa mexico · H:afk H:active H:afk · semilla 3135874190 · paso 267
  - El registro tiene 151 líneas
  - Estado: `fase=end turno=0 ronda=31 tc=93 seq=267 dados=6,4 | >ff73adf2 $1468@16 554cafa0[normal] $899@2 203aad00[normal] $1803@7 | timer{manage vence 1000000909150} || jugadas previas: a:ff73adf2:endTurn ; t:554cafa0:roll ; t:554cafa0:roll ; t:554cafa0:endTurn ; t:203aad00:roll ; t:203aad00:endTurn ; a:ff73adf2:roll ; t:ff73adf2:decline*`
  - Repetir: `node scripts/sim/run.ts --games 1000 --seed 1 --only 82`
- Partida 141 · G-sin-limite · mapa vegas · H:active B:easy B:easy · semilla 1854157036 · paso 724
  - El registro tiene 151 líneas
  - Estado: `fase=end turno=2 ronda=81 tc=235 seq=724 dados=5,2 | bot-5fa5[easy] $395@2 bot-eb20[easy]✗ $0@23 >a07f3c41 $1860@14 | timer{manage vence 1000002568019} || jugadas previas: t:bot-5fa5:roll ; t:bot-5fa5:endTurn ; a:a07f3c41:roll ; a:a07f3c41:endTurn ; t:bot-5fa5:roll ; t:bot-5fa5:endTurn ; a:a07f3c41:roll ; t:a07f3c41:decline*`
  - Repetir: `node scripts/sim/run.ts --games 1000 --seed 1 --only 141`

## 5. Frontera con la base de datos (causa raíz del bloqueo de bots)

Cada vencimiento de un bot se guarda en `game_actions` con `user_id = actor`, y `user_id` es de tipo **uuid**. Los bots tienen ids `bot-xxxxxxxx`. En esta simulación **335,817** acciones de bot (935 partidas) tienen un actor que no es uuid; con el esquema actual, el `INSERT` falla con `22P02 invalid input syntax for type uuid` y `tick` responde “No se pudo registrar el vencimiento”, por lo que el estado nunca avanza. Es un resultado de la frontera motor ↔ base de datos: el motor, por sí solo, juega bien (§3); la corrección está en el esquema/servidor (ver BOTS.md). Si se cambia la columna a texto, ejecuta con `SIM_ACTOR_COLUMN=text` para dejar de contarlo.

## 6. Finales y duración de las partidas

| Causa del fin | Partidas |
|---|---|
| eliminacion | 192 |
| esperando a un humano ausente | 4 |
| limite-de-turnos | 529 |
| patrimonio-objetivo | 21 |
| sin terminar | 5 |
| sin-fin (tope de rondas) | 35 |
| sin-humanos | 214 |

| Partidas terminadas | mín | mediana | p90 | máx |
|---|---|---|---|---|
| Rondas | 0 | 30 | 60 | 130 |
| Turnos | 0 | 120 | 320 | 720 |
| Transiciones | 2 | 405 | 837 | 1783 |
| Minutos virtuales | 0 | 18 | 42 | 79 |
| Milisegundos reales | 1 | 222 | 785 | 2425 |

**Espera de una persona entre sus turnos** (tiempo del reloj del servidor mientras juegan los bots; incluye la pausa de “pensar” y la animación de cada ficha):

| Bots en la sala | Partidas | Esperas medidas | Media (s) | p90 de las medias por partida (s) | Máxima (s) |
|---|---|---|---|---|---|
| 0 | 58 | 3390 | 20.9 | 29.3 | 145.6 |
| 1 | 196 | 8484 | 20.2 | 34.5 | 192.4 |
| 2 | 161 | 7212 | 28.0 | 41.7 | 165.5 |
| 3 | 118 | 4306 | 30.9 | 41.1 | 141.7 |
| 4 | 116 | 4143 | 36.7 | 55.2 | 174.6 |
| 5 | 129 | 4286 | 44.5 | 58.4 | 176.2 |
| 6 | 27 | 1274 | 50.9 | 58.5 | 171.7 |
| 7 | 62 | 2116 | 54.4 | 62.1 | 153.8 |

**Partidas sin límite de turnos (familia G):** 26 de 46 terminaron antes de 100 rondas (56.5 %); el resto quedó “sin fin”: sin trato entre bots ni límite de turnos, la economía se estanca. No es un bloqueo del servidor (la partida avanza), pero un jugador no vería final.
En total **35** partidas llegaron al tope de rondas sin ganador (F-IA-directa: 15, G-sin-limite: 20).

## 7. Qué hicieron los jugadores

Acciones de bots: roll 142,750 · endTurn 121,386 · bid 27,191 · buy 15,483 · pass 13,987 · build 7,025 · decline 5,824 · mortgage 2,463 · unmortgage 1,287 · payDebt 951 · useCard 716 · sell 546 · bankrupt 381.

Acciones de humanos simulados: roll 43,097 · endTurn 36,264 · pass 8,306 · propose 7,396 · mortgage 5,906 · buy 5,642 · decline 4,674 · bid 4,441 · unmortgage 4,099 · cancelTrade 1,408 · payFine 740 · acceptTrade 569 · payDebt 402 · rejectTrade 397 · counterTrade 314 · build 267 · sell 234 · bankrupt 205 · useCard 160 · resign 135 · useSpecial:potOfGold 46 · useSpecial:antidado 43 · useSpecial:pasoDoble 35 · useSpecial:audit 29 · useSpecial:smartInvest 28 · useSpecial:freeze 27 · useSpecial:mirror 25 · useSpecial:emergencyBank 25 · useSpecial:precisionDie 23 · useSpecial:swap 20 · useSpecial:deathNote 19 · useSpecial:bazooka 14 · useSpecial:luckSteal 13.

Tratos: 7,396 propuestos, 569 aceptados, 397 rechazados, 314 contraofertas, 1,408 cancelados. **5,536 se propusieron a un bot y 4,309 quedaron sin respuesta** (el bot no tiene lógica para aceptar o rechazar: la oferta caduca al terminar el turno de quien la hizo).

## 8. Nivel de los bots (IA contra IA, sin humanos)

Partidas de IA directa: 116 (101 con ganador, 15 sin fin dentro del tope de rondas). “Victorias esperadas” es lo que ganaría cada nivel si todos fueran iguales.

| Nivel | Asientos | Victorias | Victorias esperadas | Patrimonio final relativo (1,00 = media) | Eliminados al final |
|---|---|---|---|---|---|
| easy | 158 | 26 | 33.7 | 0.74 | 38.0 % |
| hard | 158 | 36 | 33.7 | 1.10 | 31.0 % |
| normal | 158 | 39 | 33.7 | 1.16 | 25.9 % |

Ventaja del orden de salida: puesto 1: 25 victorias (esperadas 27.8) · puesto 2: 32 victorias (esperadas 27.8) · puesto 3: 32 victorias (esperadas 27.8) · puesto 4: 2 victorias (esperadas 5.8) · puesto 5: 5 victorias (esperadas 5.8) · puesto 6: 5 victorias (esperadas 5.8).

## 9. Cobertura de la matriz

**Familia**

| Valor | Partidas |
|---|---|
| A-bots-y-un-humano | 278 |
| B-maximo-de-bots | 94 |
| C-varios-humanos | 108 |
| D-ausentes-y-abandonos | 147 |
| E-deudas-imposibles | 100 |
| F-IA-directa | 116 |
| G-sin-limite | 46 |
| H-modos-especiales | 111 |

**Mapa**

| Valor | Partidas |
|---|---|
| boston | 56 |
| chicago | 56 |
| classic | 202 |
| dc | 51 |
| extended | 55 |
| la | 49 |
| metro | 50 |
| mexico | 50 |
| miami | 53 |
| nola | 55 |
| nyc | 52 |
| parks | 54 |
| sf | 56 |
| texas | 52 |
| usa | 56 |
| vegas | 53 |

**Número de jugadores**

| Valor | Partidas |
|---|---|
| 2 | 125 |
| 3 | 260 |
| 4 | 160 |
| 5 | 165 |
| 6 | 181 |
| 7 | 36 |
| 8 | 73 |

**Humanos / bots**

| Valor | Partidas |
|---|---|
| 0 humanos + 3 bots | 74 |
| 0 humanos + 6 bots | 42 |
| 1 humanos + 1 bots | 99 |
| 1 humanos + 2 bots | 94 |
| 1 humanos + 3 bots | 82 |
| 1 humanos + 4 bots | 89 |
| 1 humanos + 5 bots | 117 |
| 1 humanos + 6 bots | 20 |
| 1 humanos + 7 bots | 62 |
| 2 humanos + 0 bots | 26 |
| 2 humanos + 1 bots | 54 |
| 2 humanos + 2 bots | 31 |
| 2 humanos + 3 bots | 38 |
| 2 humanos + 4 bots | 21 |
| 2 humanos + 5 bots | 10 |
| 2 humanos + 6 bots | 7 |
| 3 humanos + 0 bots | 38 |
| 3 humanos + 1 bots | 47 |
| 3 humanos + 2 bots | 38 |
| 3 humanos + 3 bots | 1 |
| 3 humanos + 4 bots | 6 |
| 3 humanos + 5 bots | 4 |

**Conductas humanas presentes**

| Valor | Partidas |
|---|---|
| active | 384 |
| active+afk | 4 |
| active+afk+drops | 1 |
| active+afk+leaves | 4 |
| active+afk+passive | 2 |
| active+drops | 9 |
| active+drops+leaves | 2 |
| active+drops+passive | 2 |
| active+leaves | 8 |
| active+leaves+passive | 2 |
| active+passive | 77 |
| afk | 4 |
| afk+drops | 13 |
| afk+drops+leaves | 5 |
| afk+drops+passive | 3 |
| afk+leaves | 15 |
| afk+leaves+passive | 5 |
| afk+passive | 16 |
| drops | 65 |
| drops+leaves | 14 |
| drops+leaves+passive | 1 |
| drops+passive | 10 |
| leaves | 54 |
| leaves+passive | 9 |
| ninguna | 116 |
| passive | 175 |

**Niveles de bot presentes**

| Valor | Partidas |
|---|---|
| easy | 176 |
| easy+hard | 51 |
| easy+hard+normal | 233 |
| easy+normal | 64 |
| hard | 174 |
| hard+normal | 57 |
| ninguno | 64 |
| normal | 181 |

**Subastas**

| Valor | Partidas |
|---|---|
| activadas | 832 |
| desactivadas | 168 |

**Hipotecas**

| Valor | Partidas |
|---|---|
| activadas | 819 |
| desactivadas | 181 |

**Cartas especiales**

| Valor | Partidas |
|---|---|
| nivel chaos | 167 |
| nivel normal | 406 |
| nivel safe | 166 |
| sin cartas | 261 |

**Eventos económicos**

| Valor | Partidas |
|---|---|
| activados | 344 |
| desactivados | 656 |

**Reemplazo por bot (botReplace)**

| Valor | Partidas |
|---|---|
| no | 636 |
| sí | 364 |

**Dinero inicial**

| Valor | Partidas |
|---|---|
| 100 | 30 |
| 200 | 23 |
| 300 | 19 |
| 500 | 28 |
| 800 | 146 |
| 1000 | 20 |
| 1500 | 558 |
| 3000 | 176 |

**Límite de turnos (maxTurns)**

| Valor | Partidas |
|---|---|
| 0 | 86 |
| 20 | 171 |
| 30 | 169 |
| 40 | 230 |
| 45 | 19 |
| 60 | 290 |
| 120 | 35 |

**Temporizadores**

| Valor | Partidas |
|---|---|
| con límite | 943 |
| sin límite de tiempo | 57 |

**Conductor**

| Valor | Partidas |
|---|---|
| directo (IA contra IA) | 116 |
| servidor (vencimientos) | 884 |

## 10. Auditoría estática del código de los bots

Archivos revisados: `bots.ts`. Se buscan accesos a información que un jugador no tiene o fuentes de azar/tiempo no controladas (prohibido: `decks`, `Math.random`, `Date.now`, `crypto.`, `rollValue`; a revisar: `.specials`, `.audit`, `frozen`).

**Sin hallazgos.**

Además, en tiempo de ejecución cada decisión de bot se repitió con los mazos mezclados y las cartas de los rivales ocultas: la decisión no cambió en ninguna comprobación (salvo las violaciones listadas en §4).

## 11. Cómo repetir

```powershell
node scripts/sim/run.ts --games 1000 --seed 1 --out docs/evidence/sim-1000
node scripts/sim/run.ts --games 1000 --seed 1 --only <índice>   # repite una partida y escribe su traza
```

## 12. Límites de esta evidencia

- Es una simulación del **motor**: no sustituye las pruebas con PostgreSQL, PostgREST/Edge Functions y navegador reales.
- Los humanos simulados eligen entre acciones legales con un criterio aleatorio; no representan estrategias reales.
- La conservación del dinero es exacta solo en acciones deterministas; en tiradas, fin de turno y vencimientos se comprueban cotas holgadas (detectan creación o pérdida enorme, no errores de unos pocos pesos).
- Las partidas de “IA directa” no pasan por el temporizador ni por la regla “sin humanos vivos ⇒ fin”, que en el motor real termina cualquier partida sin humanos tras su primera jugada.
