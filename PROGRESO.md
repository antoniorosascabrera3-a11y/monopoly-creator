# PROGRESO — TOÑOPOLY 2.0 «El Imperio»

Registro vivo del avance. Se actualiza al cerrar cada bloque de entrega. Última actualización: 22 de diciembre de 2026.

Regla de trabajo acordada: no se avanza a una fase mientras la anterior tenga errores críticos sin resolver, y nada se declara terminado sin una
comprobación real (con su evidencia en `docs/evidence/`). Nada de esto se ha publicado en producción: todo está en este árbol local para que lo revises.

## Estado por fase

| Fase | Contenido | Estado |
|---|---|---|
| F1 | Auditoría del código y de la base | **Hecha** (hallazgos en `docs/BOTS.md` y `docs/evidence/`) |
| F2 | Reparación total de los bots | **Hecha y comprobada** con el entorno real (ver «Bloque 1») |
| F3 | Pruebas obligatorias de bots | **Hecha** (integración real + navegador real + 1 000 partidas simuladas del motor, 0 bloqueos); la corrida con tu proyecto real de Supabase la haces tú tras desplegar (ver `DESPLIEGUE.md`) |
| F4 | IA estratégica (5 niveles, 8 personalidades) y Campaña del Magnate | Pendiente |
| F5 | Sala rediseñada, tablero 3D renovado, optimización | Pendiente |
| F6 | Tienda 2.0, cosméticos, recompensas, Pase del Magnate | Pendiente |
| F7 | Competitivo 2.0, clubes/social, «Mi Imperio», panel admin | Pendiente |
| F8 | PWA, móvil, accesibilidad | Pendiente |
| F9 | Integración y regresión total | Pendiente |
| F10 | Entrega final (`TONOPOLY-2.0-IMPERIO.zip`, `TONOPOLY-2.0-PARCHE.zip`, `MIGRACIONES.sql`, …) | Pendiente |

## Bloque 1 — Bots (F1–F3)

**Lo que reportaste:** «a veces al agregar bots no sucede nada» y «cuando consigo agregarlos pueden quedarse congelados durante la partida».

**Reproducido y medido** con PostgreSQL 17 + PostgREST + Deno ejecutando la Edge Function real del código anterior (`docs/evidence/baseline-bots.md`):

| Síntoma | Causa raíz | Antes |
|---|---|---|
| Bots congelados | `game_actions.user_id` es `uuid` y el bot tiene id `bot-xxxxxxxx` → PostgreSQL rechaza la fila (`22P02`) y la partida no avanza | versión 3 → 3, 4 avisos, todos HTTP 400 |
| «No pasa nada» al añadir | lectura-modificación-escritura sin bloqueo + errores de escritura ignorados | 48 respuestas «ok», 12 bots guardados |
| Sala atascada en el lobby | `start` en dos escrituras sueltas | reintentar «Empezar» da error siempre |
| Historial incoherente | borrado «por criterios» con varios navegadores | 10/10 rondas sin la jugada |

**Corregido y comprobado** con el mismo entorno real (`docs/evidence/after-bots.md`, 20 pruebas de integración real): ver `docs/BOTS.md` para el diseño.
Resumen de los resultados medidos: 0 bots perdidos con 4 y con 10 altas simultáneas (la capacidad se respeta en el servidor), 0 operaciones
incorrectas en las carreras quitar+añadir y reclamar-ficha+añadir, el bot juega con un único aviso `tick` (versión 0→N con la jugada atribuida
a `bot`, sin cuenta humana), una persona contra 7 bots avanza sola con historial consecutivo y cero errores del servidor, la ejecución programada
mueve a los bots **sin ningún navegador**, y una partida atascada de antes se repara sola.

**Hallazgo adicional del simulador (F-01):** un postor ausente que abandonaba una subasta ajena dejaba la fase en «subasta» sin subasta y la partida
nunca avanzaba. Corregido en el motor, con reparación automática de partidas que ya estuvieran así.

**Entradas que deja el Bloque 1 para la Fase 4 (IA nueva), medidas con el simulador (`docs/evidence/sim-findings.md`):**
F-03 los bots no responden a tratos (77,8 % sin respuesta) · F-04 con 7 bots una persona espera 54 s entre turnos · F-05 sin límite de turnos solo el 56,5 % de las partidas termina antes de 100 rondas ·
F-06 los niveles actuales están ordenados pero comprimidos · F-07 un humano ausente en una sala «sin límite de tiempo» detiene la partida (por diseño; conviene decidirlo). F-01 (grave), F-02 y F-08 ya están corregidos.

### Archivos nuevos y modificados del Bloque 1
Ver `CHANGELOG.md` (lista completa) y `TONOPOLY-2.0-BLOQUE1-PARCHE.zip` (solo lo nuevo o modificado, con sus rutas originales) o `TONOPOLY-2.0-BLOQUE1-COMPLETO.zip` (proyecto entero).

### Verificación final de este bloque (22-dic-2026, motor definitivo)

| Comprobación | Resultado |
|---|---|
| `npm ci` + `npm run typecheck` + `npm run typecheck:edge` + `npm run build` en una carpeta nueva a partir del zip completo | sin errores |
| `npm test` (zip instalado en limpio y árbol de trabajo) | 28 archivos, **641 pruebas, todas pasan** |
| Integración real (PostgreSQL 17 + PostgREST + Edge Function en Deno): `bots.int.test.ts` + `migration_compat.int.test.ts` | **22 pruebas, todas pasan** (`docs/evidence/after-bots.md`) |
| Navegador real (Chromium): 1 clic = 1 bot, bot que juega con un solo aviso | pasa (`docs/evidence/e2e/corregido-e2e.md`) |
| 1 000 partidas completas del motor (`docs/evidence/sim-1000.md`) | 465 489 transiciones · **0 bloqueos · 0 violaciones** |
| Liga de niveles, 1 200 partidas (`docs/evidence/liga-niveles.md`) | escalera ordenada con significación: fácil 0,86 < normal 1,01 < difícil 1,14 |
| El parche aplicado sobre la versión de GitHub `1c1bc08` | reproduce exactamente el proyecto completo (solo sobra el respaldo viejo `index.ts.bak`, ver `DESPLIEGUE.md`) |

Todo se ejecutó en Linux. **No** se ejecutó en Windows ni contra tu proyecto real de Supabase (ver límites).

### Límites del Bloque 1 (honestos)
* No hay acceso a tu proyecto de Supabase desde el entorno de desarrollo: PostgreSQL, PostgREST y Deno son reales; GoTrue, Kong y Realtime están emulados.
  `pg_cron`/`pg_net`/Vault no existen en ese entorno: se probó lo que ocurre cuando la función es invocada con el secreto (lo mismo que hace `pg_net`).
* Los premios de una partida cuyo guardado falle justo después de insertar el resultado no se reintentan (límite previo; toca saldos y no se modificó).
* Pagos reales, saldos y claves: **sin cambios**.
