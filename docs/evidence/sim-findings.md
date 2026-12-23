# Hallazgos del simulador del motor

Todo sale de partidas completas jugadas por el **motor real** (`supabase/functions/_shared/engine`, el mismo código que ejecuta la Edge Function `api`) con reloj virtual y semilla fija: cada caso trae semilla, configuración y paso para repetirlo. La simulación **no** cubre PostgreSQL, Edge Functions, red ni navegador (eso va en `baseline-bots.md` / `after-bots.md`, con la pila real). Informes completos: `sim-1000.md` (motor actual), `sim-1000-motor-original.md` (motor original) y `liga-niveles.md` (fuerza de los niveles).

## 0. Resumen: antes y después con la MISMA matriz (1.000 partidas, semilla 1)

| Medida | Motor original `23974b1` (huella `62060a994d54`) | Motor final de este bloque (huella `5dc23566e6e8`) |
|---|---|---|
| Transiciones del motor jugadas | 464.993 | 465.489 |
| Partidas bloqueadas o caídas | **5** (3 con excepción del bot, 2 sin ninguna acción legal) | **0** |
| Partidas con violaciones de gravedad «error» | **5** (índices 37, 77, 383, 427, 640) | **0** |
| Códigos de error | `S07-fase-subasta-sin-subasta` ×5, `T01-excepcion-en-turno-de-bot` ×3, `T03-ningun-jugador-puede-actuar` ×2 | ninguno |
| Avisos | `G01` 35 · `S11` 17 | `G01` 35 (solo este; `S11` 0 y `R02` 0 tras corregir F-02 y F-08) |
| Máximo de acciones en un mismo turno | 61 (el tope de 60 lo cortaba) | 78 (tope ahora 120: no se alcanza) |
| Acciones de bot que no caben en `game_actions.user_id` (uuid) | 335.817 (72,2 %) | 336.014 (72,2 %) — se arregla en la BD, no en el motor (§5) |

El motor final no se bloquea en ninguna de las 1.000 partidas; ni una sola vez hizo falta la «acción segura» de `applyTimeoutSafe` (`R01` = 0), porque la causa del bloqueo (F-01) se corrigió en su origen. La corrida anterior (huella `791bd85ef34a`, antes de corregir F-02 y F-08) daba `S11` 17 y `R02` 2; el informe vigente es `sim-1000.md` (corrida del 22 de diciembre de 2026, 254 s).

## 1. Cómo repetirlo

```bash
node scripts/sim/run.ts --games 1000 --seed 1 --out docs/evidence/sim-1000          # motor actual (≈4 min, 2 hilos)
node scripts/sim/run.ts --games 1000 --seed 1 --only 37 --trace 40                  # una partida con su traza
node scripts/sim/arena.ts --games 1200 --seed 1 --out docs/evidence/liga-niveles    # liga de niveles (≈4 min)
npx vitest run tests/bots_sim.test.ts                                               # versión rápida (≈10 s), entra en `npm test`

# «antes»: el mismo simulador contra el motor del commit 23974b1 copiado a un directorio aparte
D=$(mktemp -d); git archive 23974b1 supabase/functions/_shared/engine | tar -x -C "$D"; mkdir -p "$D/scripts"; cp -r scripts/sim "$D/scripts/sim"
(cd "$D" && SIM_ENGINE_LABEL="motor original 23974b1" node scripts/sim/run.ts --games 1000 --seed 1 --out out/sim-1000-motor-original)
```

La prueba rápida se ejecutó también contra el motor original: falla **exactamente** en las 2 pruebas de regresión de F-01 (las otras 49 pasan). Con el motor actual pasan las 51.

## 2. Hallazgos que BLOQUEABAN partidas (motor)

### F-01 · GRAVE · Un postor ausente que no tiene el turno deja la partida sin salida (CORREGIDO)

- **Qué pasaba:** en `idlePolicy` (`reducer.ts`), al tercer vencimiento de un jugador sin reemplazo por bot (modo competitivo, o casual con `botReplace` apagado) el motor hacía `s.auction = null; s.trade = null; s.debt = null; eliminate(...)` y solo corregía la fase si el expulsado tenía el turno. Si era un **postor sin el turno**, la subasta desaparecía pero `s.phase` seguía en `'auction'`: ninguna acción era legal (`pass`/`bid` → «No hay subasta activa»; `roll`, `buy`, `endTurn` → fase incorrecta).
- **Síntoma para la persona:** si el turno era de un bot, cada `tick` lanzaba y el bot «se congelaba» a mitad de la partida; si era de un humano, nadie podía hacer nada. `safeAction` no la rescataba (su último recurso, `resign`, no es legal durante una subasta).
- **Dónde apareció (5 de 1.000):** índice 37 (`parks`, `H:drops` + 5 bots, paso 271, semilla 3218923642), 77 (`usa`, semilla 803638054, paso 9), 383 (`nyc`, semilla 3247796112), 427 (`chicago`, semilla 3259344711), 640 (`classic` 1 humano + 7 bots, semilla 157738582). En todas, un humano ausente o desconectado llega a su 3.er vencimiento durante una subasta sin que el servidor lo reemplace por un bot (condición necesaria del código: modo competitivo o `botReplace` apagado).
- **Repro mínima (solo motor):** `node scripts/sim/repro/f01-subasta-colgada.ts` (imprime `BLOQUEADA` con el motor original; con el actual, no).
- **Corrección aplicada (en el árbol de trabajo, no mía):** `idlePolicy` llama a `settle(s)` cuando la subasta o la deuda canceladas no eran del jugador en turno, y se añadió `repairState` (cura estados ya guardados con «subasta» o «deuda» sin su subasta/deuda). Verificado: las 5 partidas terminan (índices 37, 77, 383, 427, 640 con `--only`) y la matriz completa da 0 bloqueos.
- **Nota de diseño (no es un fallo):** tras la corrección, la subasta en curso se **cancela entera** (la propiedad queda en el banco) en vez de continuar entre los postores que quedan. Es coherente y no bloquea; si se quiere más fino, quitar al ausente de `auction.active` y llamar a `finishAuction`.
- **Regresión permanente:** `tests/bots_sim.test.ts` («F-01…», 2 pruebas) y `tests/bots_safety.test.ts`.

## 3. Comportamientos de los bots que no bloquean pero afectan la partida

### F-02 · MEDIA · El tope de 60 acciones por turno SÍ se alcanzaba (R02, 2 de 1.000) — CORREGIDO

`BOT_MAX_ACTIONS_PER_TURN = 60` está documentado como «nunca debería activarse», pero un bot con mucho dinero construye **una casa por acción**: índice 760 (`extended`, semilla 2213493675, paso 620) hizo 54 `build` + 4 `unmortgage` + 1 `roll` en un solo turno y el tope lo cortó con `endTurn` cuando aún quería hipotecar/construir (también índice 965, `classic`, bot `hard`, semilla 1432716038, paso 1079). Como cada acción espera `BOT_THINK_MS` (900–1.800 ms), ese turno dura **más de un minuto** para los demás. Recomendación: que las acciones consecutivas de construcción/hipoteca de un mismo turno usen una espera corta (≈300–500 ms) o que un solo vencimiento aplique varias, y subir el tope (≥ 120) para que no recorte decisiones legítimas. Medida (el turno más largo de cada partida; cuenta todas las acciones del turno, también pujas y las de humanos): mediana 16, p90 28, p99 49, máximo 61 acciones.

**Corrección aplicada:** `BOT_MAX_ACTIONS_PER_TURN` sube a 120 y las acciones de gestión consecutivas de un mismo turno de bot (construir, hipotecar…) esperan `BOT_FOLLOWUP_MS = 450` ms en vez de la pausa completa de «pensar» (`armTimer`, `reducer.ts`). Con el motor final el turno más largo tiene 78 acciones, `R02` = 0 y ya no se recorta ninguna decisión legítima (pruebas en `tests/bots_safety.test.ts`: construye y el siguiente vencimiento queda a ≤ 450 ms; el tope es ≥ 120).

### F-03 · MEDIA · Los bots ignoran los tratos que se les proponen

En la simulación se propusieron 5.548 tratos a bots y **4.318 (77,8 %) quedaron sin respuesta**: el bot no tiene lógica para aceptar, rechazar ni contraofertar, y la oferta caduca cuando termina el turno de quien la hizo. Para una persona significa «le propongo un trato al bot y no pasa nada». La IA nueva necesita responder (y el motor, un vencimiento para la respuesta del bot, porque hoy `actorOf` solo devuelve al jugador del turno).

### F-04 · MEDIA · La espera entre turnos de una persona crece con el número de bots

Tiempo de reloj entre el final del turno de una persona y el siguiente (incluye la pausa de «pensar» y la animación de la ficha: `1500 + 380 × casillas` ms, máx. 9.000, solo cuando hubo movimiento):

| Bots en la sala | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|---|
| Media (s) | 20,9 | 20,2 | 28,0 | 30,9 | 36,7 | 44,5 | 50,9 | **54,4** |
| Máxima (s) | 145,6 | 192,4 | 165,5 | 141,7 | 174,6 | 176,2 | 171,7 | 153,8 |

Un turno de bot (tirar, comprar/rechazar, terminar) cuesta ≈ 8 s en promedio. Con 7 bots la persona espera casi un minuto por vuelta. Las esperas máximas (140–190 s) también incluyen turnos de otros humanos simulados que agotan su tiempo (por eso aparecen incluso con 0 bots) y los turnos largos de F-02: no son todas atribuibles a los bots. Estimación de la causa: tres o cuatro pausas de «pensar» (0,9–1,8 s cada una) por turno más la animación del movimiento. Se puede medir el efecto de cualquier cambio de tiempos repitiendo la matriz (§6 del informe). **Re-medido con el motor final: igual** (media con 7 bots 54,4 s; con 0 bots 20,8 s): el ajuste de F-02 solo acorta los turnos largos de gestión, no la pausa normal. Queda como entrada de la Fase 4.

### F-05 · BAJA · Sin límite de turnos, muchas partidas con bots no terminan

Con `maxTurns = 0` y solo bots/humano activo, 20 de 46 partidas de la familia G llegaron al tope de 100 rondas y 15 de IA directa al de 150, con jugadores vivos y mucho efectivo (ej. índice 32, semilla 3168590785: 6 jugadores vivos con 2.900–5.900 de efectivo tras 150 rondas; índice 60: 3 vivos con 1.000–7.200). No es un bloqueo (el estado avanza), pero la partida no tiene final. Hipótesis, no medida: sin tratos (F-03) casi no se forman monopolios y el efectivo acumulado no se reinvierte. Criterio sugerido para la IA nueva: ≥ 95 % de estas partidas terminan antes de 100 rondas.

### F-06 · INFORMATIVA · La escalera de niveles está ordenada, pero comprimida

Liga de 1.200 partidas (4 jugadores, `classic`, IA directa; `liga-niveles.md`): patrimonio relativo easy **0,86** (IC95 0,83–0,88) < normal **1,01** (0,97–1,04) < hard **1,14** (1,10–1,18); victorias por asiento easy 22,1 % · normal 23,5 % · hard 29,4 % (25 % = igualdad). Cada nivel supera al anterior con significación (p < 0,001), pero hard solo gana ≈ 7 puntos porcentuales más que easy: la diferencia que sentirá una persona es pequeña. (La sección 8 de `sim-1000.md`, con solo 101 partidas decididas, parecía mostrar normal ≥ hard, pero esa diferencia no se distingue del azar: IC95 de hard − normal = −0,42 a +0,30; el informe ahora lo advierte.) Los 5 niveles nuevos deberían separarse bastante más; se miden con `node scripts/sim/arena.ts --games 1200 --levels <de menor a mayor> --require-order`.

### F-07 · BAJA · Humano ausente en una sala «sin límite de tiempo» detiene la partida (por diseño)

4 de 1.000 (índices 586, 592, 931, 983; p. ej. `--only 592`, 21 pasos): con `rollSeconds = manageSeconds = 0` y un humano que se desconecta en su turno no hay temporizador que lo expulse ni lo reemplace; los bots esperan indefinidamente. El simulador lo clasifica como espera (`G02`), no como fallo. Para la persona es el mismo síntoma de «partida congelada»; conviene decidir si se expulsa por desconexión prolongada (presencia) aunque no haya límite de tiempo.

## 4. Hallazgos menores

- **F-08 · `S11-log-sin-limite` (17 en 16 partidas) — CORREGIDO:** el registro de la partida llega a 151 líneas porque `warn()` dentro de `applyTimeoutCore` (`reducer.ts`) hace `c.log.push(text)` sin recortar a 150 como hace `log()`. Inofensivo. **Corregido:** `warn()` usa ahora `log()`, que recorta a 150 líneas (`S11` = 0 en la corrida final; prueba en `tests/bots_safety.test.ts`).

## 5. Frontera con la base de datos (confirmada con PostgreSQL real)

336.014 de las 465.489 acciones tienen como actor un id `bot-xxxxxxxx`, que no cabe en `game_actions.user_id uuid`: el `INSERT` falla con `22P02` y `tick` responde «No se pudo registrar el vencimiento». El motor por sí solo juega bien; esta es la **causa raíz nº 1** de «el bot se congela», demostrada con PostgreSQL 17 + PostgREST + Deno reales en `baseline-bots.md`. Tras la migración que acepta ids de texto, ejecutar con `SIM_ACTOR_COLUMN=text` para dejar de contarlo.

## 6. Lo que el simulador comprobó y NO falló (465.489 transiciones)

Tras cada transición, 0 violaciones de: dinero entero y ≥ 0 · eliminados sin bienes · dueños vivos · casas 0–5 solo en grupos completos y sin hipoteca (y totales que cuadran) · coherencia fase ↔ subasta/deuda · deudor = turno y acreedor vivo · temporizador presente y futuro · `seq`/`turnCount` monótonos y orden de jugadores · bots que no cambian de nivel · conservación **exacta** del dinero en compras, pujas, construcción, ventas, hipotecas, multas, cartas y tratos (y acotada en tiradas, fin de turno y vencimientos) · trato aceptado = transferencia exacta · el motor no muta su entrada (T04) · determinismo con la misma entrada y el mismo azar (92.700 repeticiones, T05) · **los bots no dependen de información oculta** (221.360 comprobaciones con mazos barajados y cartas de rivales ocultas, T07) · fin de partida coherente con su causa · `safeAction` siempre legal (34.353 comprobaciones). Auditoría estática de `bots.ts`: sin `decks`, `Math.random`, `Date.now`, `crypto.` ni `rollValue`.

## 7. Criterios de aceptación sugeridos para la IA nueva (Fase 4)

1. `node scripts/sim/run.ts --games 1000 --seed 1` → 0 partidas bloqueadas, 0 violaciones «error», `R01` = 0, `R02` = 0 (**ya se cumple** con el motor de este bloque; debe seguir cumpliéndose con la IA nueva).
2. `node scripts/sim/arena.ts --games 1200 --levels <5 niveles de menor a mayor> --require-order` → escalera ordenada con significación, y con huecos claramente mayores que los de F-06.
3. Partidas sin límite de turnos: ≥ 95 % terminan antes de 100 rondas (hoy 56,5 %).
4. Espera de una persona con 7 bots: media ≤ 30 s (hoy 54 s).
5. Cada bot responde a los tratos que se le proponen (hoy 77,8 % sin respuesta).
6. Al añadir niveles o personalidades, el simulador los detecta solo si el motor exporta `BOT_LEVELS` (lista o mapa, de menor a mayor) y `BOT_PERSONALITIES`; si no, usar `SIM_LEVELS` / `SIM_PERSONALITIES`.

## 8. Límites

- Es una simulación del **motor**: no valida PostgreSQL, concurrencia entre pestañas, Edge Functions, red, Realtime ni la interfaz.
- Los humanos simulados juegan acciones legales al azar: representan conductas (activo, pasivo, ausente, se desconecta, abandona), no estrategias.
- La conservación del dinero es exacta solo en acciones deterministas; en tiradas y vencimientos se comprueban cotas holgadas.
- Los resultados valen para la huella de motor indicada en cada informe; el simulador avisa si los archivos del motor cambian durante una corrida.
- La «prueba de la prueba» (`tests/bots_sim.test.ts`) corrompe a mano ≈ 24 estados y transiciones para comprobar que cada invariante realmente se dispara y que una compra legítima no genera falsos positivos.
