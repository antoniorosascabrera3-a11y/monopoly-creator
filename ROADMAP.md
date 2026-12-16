# ROADMAP · TOÑOPOLY

Archivo de seguimiento para retomar el trabajo si se agota el contexto. **Leer primero.** Actualizar al terminar cada etapa.
Convención: ✅ hecho y probado · 🟡 hecho parcialmente · ⬜ pendiente. Nada se marca ✅ sin prueba o verificación real.

## Estado real del repositorio (auditoría, etapa 1)
- Stack: React 19 + TS + Vite + Tailwind 4 + Framer Motion; Three.js (lazy); Supabase (Postgres/Realtime/Auth anónima/Edge Function `api`).
- Motor puro compartido: `supabase/functions/_shared/engine/` (`types`, `defaults`, `sanitize`, `reducer`, `pieces`, `specials`). Cliente y servidor usan el mismo código.
- Escritura SOLO por la Edge Function `api` (service_role); el navegador únicamente lee con RLS.
- Ya existían y se conservan: 3D (tablero, dados, casas/hoteles, 10 fichas, 2 escenarios), selector de fichas, YouTube local, subastas, hipotecas, tratos, reconexión, 5 s de polling + Realtime.
- Auth: solo anónima (`ensureUser`). No hay cuentas, perfiles persistentes, ranking, XP ni tienda.

## Etapas
| # | Etapa | Estado |
|---|-------|--------|
| 1 | Auditoría y corrección de problemas | ✅ |
| 2 | Rediseño visual y UX | 🟡 HUD, menú con barra de perfil, resultados, ajustes reales (calidad 3D, partículas, animaciones reducidas). Falta: menú con fondo 3D animado y pantallas de carga con progreso real |
| 3 | Cuentas y perfiles | ✅ `Account.tsx` (registro desde invitado, login, recuperación), perfil propio/público, RLS. Sin probar contra Supabase real |
| 4 | Temporizadores, lobbies y estabilidad | ✅ temporizador (barra verde/amarillo/rojo), salas públicas con estados de error, inactividad (3 turnos → bot o eliminación) |
| 5 | Competitivo, clasificación y rachas | ✅ 9 rangos, Elo multijugador, cola `Compete`, `Ranking`, rachas |
| 6 | XP, misiones, logros y recompensas | ✅ `Missions`, recompensas idempotentes en servidor |
| 7 | Cartas, eventos y modalidades | ✅ 15 especiales, 7 eventos, modalidades (selector en Crear sala) |
| 8 | Personalización, colección, tienda | ✅ solo cosméticos con efecto real: color de ficha (Sala), avatar, marco, título, emotes (chat), efecto de victoria (Resultados). Se quitaron dados/estelas/fondos/diseños de carta hasta implementarlos |
| 9 | Social y bots | ✅ amigos, invitaciones, bloqueos, chat + emotes (Realtime), bots en sala, revancha |
| 10 | Resultados, optimización y pruebas | 🟡 resultados completos y 120 pruebas. Falta: carga 3D con progreso, auto-calidad por FPS, pruebas con Supabase real y dos dispositivos |

## Hecho (con pruebas)
- **Cartas especiales** (`engine/specials.ts` centraliza probabilidades, duraciones y cantidades): Pot of Gold, Death Note, Bazooka, Antidado, Paso Doble. Salen del Cofre de Comunidad (30 % de las veces; Death Note/Bazooka las menos frecuentes), inventario máx. 4 en `Player.specials`. Acción `useSpecial`. Tests: `tests/specials.test.ts`.
- **Temporizadores servidor**: `rules.rollSeconds` (20) / `rules.manageSeconds` (60), 0 = sin límite. `GameState.timer` fijado por `armTimer` en cada acción; `applyTimeout` resuelve el vencimiento (lanzar, no comprar → subasta, retirarse de subasta, terminar turno, saldar deuda por venta/hipoteca o bancarrota). Op `tick` de la Edge Function (cualquier miembro la dispara). Los tiempos de gestión empiezan tras un margen que cubre la animación (máx. 9 s).
- **Salas públicas**: migración `20261215000000_public_lobbies.sql` (`rooms.is_public`, `rooms.name`, función `list_public_rooms()`), `create` acepta `isPublic` y `roomName`.
- Motor extendido sin duplicar lógica: `Move`, `Fx`, `rollKind` en `GameState` para animar 2D/3D.

## Hallazgos de la auditoría
- Las partidas guardadas antes de esta versión no tienen los campos nuevos: `normalize()` en el reducer los completa (probado).
- `ACTIONS` de la Edge Function debe incluir `useSpecial` (hecho): requiere **redeploy**.
- Las simulaciones existentes se fijaron con `specialCards:false` para conservar su semántica; hay otra con especiales.

## Hecho en la UI (verificado en navegador, GL por software)
- `lib/sfx.ts` (19 efectos sintetizados, dedupe 120 ms; eventos derivados de cambios de estado por `seq`, no se repiten al reconectar), `components/CardLayer.tsx` (revelación, activación, Mis cartas + selección de objetivos), `components/specialArt.tsx` (arte original de cada carta), `components/TurnTimer.tsx` (hora del servidor, aviso en ≤5 s), barra espaciadora (una sola vez, no con ventanas/formularios/botón enfocado), `scene3d` (movimiento hacia atrás, un dado, explosión), `Lobbies.tsx` (explorador + crear sala pública/privada + tiempos).

## Pendiente inmediato
1. Ejecutar migraciones `20261215000000_public_lobbies.sql` y `20261216000000_accounts_progression.sql`, redeploy de la Edge Function y probar con 2 dispositivos (nada de cuentas/ranking/chat se ha ejecutado contra un Supabase real).
2. Escuchar y balancear el audio sintetizado; balancear rangos/recompensas con partidas reales.
3. Menú 3D animado, carga con progreso real, auto-calidad por FPS.
4. Implementar (o no) dados de color, estelas de movimiento, fondos y diseños de carta.
5. Aplicar `moveFx`/`dice` en 3D si se reintroducen en la tienda.

## Limitaciones conocidas / decisiones
- El audio es síntesis Web Audio (sin archivos, sin licencias); la calidad subjetiva no se pudo escuchar en el entorno de desarrollo.
- El vencimiento depende de que al menos un jugador conectado dispare `tick` (no hay cron en Edge Functions). Si todos se desconectan, la partida queda en pausa hasta que alguien vuelva.
- Rangos, puntos, recompensas y temporadas son propuestas de diseño: requieren equilibrio con partidas reales.

## Etapa: rangos de staff, moderación y filtro de groserías
- [x] Rangos configurables (`staff_roles`): nombre, colores, icono, estilo, prioridad, permisos, marco y resplandor 3D.
- [x] Panel de staff (Menú → Staff): rangos, jugadores, suspensiones, palabras prohibidas, registro.
- [x] Expulsar de sala y suspender por tiempo (jerarquía por prioridad; moderadores máx. 7 días).
- [x] Filtro de groserías en español (chat, nombres de jugador y de sala) + palabras extra desde el panel.
- [x] Resplandor 3D por color de rango.
- [x] Animaciones más rápidas, cartas sincronizadas con la acción, franja negra del modal de compra corregida.
- [x] Menú de negociar rediseñado (escrituras, sliders de dinero, resumen de valor).

## Etapa: salas de 8
- [x] Máximo 8 jugadores (humanos + bots): servidor, lobby, explorador público (migración 20261219), 8 colores, fichas 3D en rejilla 3x3 y cárcel para 8.

## Etapa: mapas ampliados de 48 casillas
- [x] Motor con tablero de tamaño variable (40 o 48): cárcel en la esquina 1, índices y movimientos por tamaño.
- [x] Dos mapas: Metro de la CDMX (grupos por línea) y Zonas de México; mismas reglas y precios, 4 grupos nuevos.
- [x] Tablero dibujado más oscuro y mate, íconos grandes por casilla, fotos opcionales en public/tiles/.
- [x] Selector de mapa al crear sala; tablero 2D adaptado.

## Etapa: reglas, capacidad e interfaz
- [x] Bancarrota/abandono: el acreedor recibe propiedades, casas e hipotecas; abandono sin deuda devuelve al banco.
- [x] Cárcel: panel grande (tirar/pagar/carta), 3.er intento obliga a pagar la fianza y salir.
- [x] Capacidad de sala elegible al crear (máx. 8; 6 en tableros de 48 casillas) y visible en el selector y el lobby.
- [x] Panel Jugadores (qué tiene cada uno) y panel Construir con cámara a la propiedad; solo grupos completos.
- [x] Dar rangos desde el menú de moderación dentro de la sala.

## Etapa: 6 salas 3D nuevas
- [x] Salas 2–7 (sala de juegos, dormitorio, cuarto al atardecer, interior moderno, interrogatorio, habitación futurista) optimizadas (webp + meshopt) en public/models/.
- [x] Zona del tablero por sala: mesas bajas (juegos), mesita de centro (dormitorio), mesa de nube (atardecer), mesa de comedor (interior), mesa de madera (interrogatorio), OfficeTable (futurista).
- [x] La última elección de sala se recuerda en el navegador. (Ya no se cambia dentro de la partida: ver «Fichas del lobby y mapa 3D previo».)

## Etapa: fichas del lobby y mapa 3D previo (checkpoint 1 de la tienda de diamantes)
- [x] Causa de «a veces no se puede elegir ficha»: (1) la ficha que se asignaba sola al entrar bloqueaba a los demás aunque su dueño nunca la eligió; (2) las fichas de los bots no se contaban (duplicados lobby/partida); (3) si el servidor rechazaba un cambio, el menú no se recargaba y quedaba con datos viejos hasta 5 s.
- [x] Lógica pura compartida `engine/lobby.ts` (`planClaim`, `freeToken`, `dedupePieces`, `holderOfPiece`) + `api/lobby.ts` (tolerante a que falte la columna). `setPlayer`: libre → se toma; asignada sola o de un bot → se toma y la otra persona recibe una libre (intercambio); elegida por otro jugador → rechazo con su nombre. `start` desduplica por seguridad. `join`/`create`/`rematch` usan la ficha favorita (`profiles.equipped.piece`) si está libre.
- [x] Migración `20261221000000_room_piece_flag.sql` (`room_players.token_set`). Opcional: sin ella todo funciona y las fichas cuentan como elegidas.
- [x] Menú de fichas del lobby: libre / tuya / «↔ nombre» (cambiable) / bloqueada; muestra bots; recarga siempre (`finally`).
- [x] Menú «Mapa 3D» con vista previa (`SceneryPicker`, `public/rooms/*.jpg`) en la sala de espera y en Ajustes; precalienta el modelo; avisa de modelos pesados en celular. Se quitó el selector del HUD de la partida (`Game.tsx` solo lee `readScenery()`). Clave `mc.room3d` sin cambios.
- [x] Pruebas: `tests/lobby.test.ts`, `tests/scenery.test.ts` (151 en total).

## Etapa: diamantes, fichas RGB, estelas, efectos de victoria, emoticones y sonidos de tirada (TERMINADA, pendiente de verificar en vivo)
Decisiones de diseño (no repetir la discusión):
- **Sin microtransacciones** (dinero real) hasta que el dueño lo pida. Diamantes 💎 solo se ganan jugando y con staff (`diamondGrant`, registrado en `mod_log`).
- `profiles.diamonds` + `diamond_ledger` (idempotente por `(user_id, reason, ref)`); RPC solo service_role: `grant_diamonds`, `buy_item_diamonds` (atómica). `ShopItem.currency?: 'coins'|'diamonds'`. Precios en 💎: común 100, raro 250, épico 600, legendario 1200. Ganancias en `DIAMOND_CONFIG` (propuesta, hay que balancear con datos reales): partida +2, victoria +5, primera victoria del día +5, misión diaria +3, semanal +15, logro +15, premio de temporada según rango; mismos filtros que las monedas (partida válida, sin abandono, sin tope casual).
- Tipos nuevos de `ItemType`: `piece`, `trail`, `rollSound`, `emotePack`; `equipped.piece|trail|rollSound|winFx`; `setLook` valida `pieceHue` ('cycle' o 0–359).
- Fichas premium **procedurales** (Three.js, sin .glb): neon_ring, diamond, crystals, gear, rocket, crown, ghost, disco, tesseract, taco, ufo, planet… Material RGB con `onBeforeCompile` (tiempo/matiz), halos y chispas; miniaturas PNG renderizadas en `public/pieces/`. `PIECES` gana `premium: true`; el servidor exige tenerla en el inventario (`pc_<id>`); los defaults/bots/matchmaking usan solo las gratuitas (`FREE_PIECE_TOKENS`).
- Estelas con `ParticleField` (shader de puntos); los demás jugadores se ven con `usePublicProfiles(...).equipped`.
- Efectos de victoria: overlay canvas-2D, **todos** ven el efecto equipado del ganador; ids existentes (`wf_conf`, `wf_fire`, `wf_gold`) se conservan.
- Emoticones: paquetes (`emotePack`) de 8 emotes SVG animados (Neón, Pixel, Gelatina, Magnate); `emote` y ChatDock aceptan emote suelto o paquete.
- Sonidos de tirada: canciones **originales y sintetizadas** (WebAudio offline → AudioBuffer; sin material con derechos), géneros phonk, corrido, rap y más; suenan para todos con la canción equipada por quien tira; ajuste todas / solo mías / apagado y volumen. No se puede escuchar desde aquí: verificar a oído.
- [x] Servidor: diamantes, catálogo, ops (`20261222000000_diamonds.sql`, `20261221000000_room_piece_flag.sql`; `buy` por moneda, `equip`, `setLook`, `diamondHistory`, `diamondGrant`, `emote` con paquetes)
- [x] Fichas premium (14) + estelas (8): `src/utils/premiumPieces.ts`, `fx3d.ts` (RGB + `ParticleField`), integradas en `scene3d.ts`; los demás jugadores se ven con su perfil público; con «animaciones reducidas» la ficha queda quieta y sin estela
- [x] Emoticones: 4 paquetes × 8 animados (`EmoteArt.tsx`), pestañas en el chat de la partida
- [x] Efectos de victoria: 13 (`victoryFx.ts`, `WinFxCanvas.tsx`), los ve todo el mundo; lo que no termina solo se desvanece (`fxFade`)
- [x] Sonidos: 14 canciones originales en `src/lib/songs/` (DSP puro, se generan en un Worker, 22,05 kHz mono, ≈8–10 s, mismo volumen RMS); `player.ts` las toca por la salida de `sfx.ts`; ajustes en Ajustes (todos / solo la mía / apagadas + volumen, `songPrefs.ts`); en `Game.tsx` suena la canción de quien tira
- [x] Tienda/colección/billetera + panel staff: `Store.tsx` rehecha (💎/monedas, vistas previas en vivo en `ShopPreview.tsx`, compra con confirmación, equipar, color RGB, historial de 💎), píldora 💎 en el menú, «Regalar 💎» en Admin (con registro)
- [x] Pruebas: `tests/visuals.test.ts` (44), `tests/songs.test.ts` (20), más `sql.test.ts` y `cosmetics.test.ts` (PGlite). Verificación visual en navegador sin GPU (fichas, estelas, efectos, emoticones, tienda, flujo de compra, canción al tirar en las 3 opciones).
- **Sin verificar:** nada se probó contra el Supabase real (el servidor solo con PGlite); el audio **no se pudo escuchar** (solo análisis numérico: duración, volumen, silencios, tempo, huella espectral); rendimiento de fichas/estelas animadas en celulares reales (solo render por software); balance de la economía de 💎 es una propuesta; microtransacciones intencionalmente NO implementadas.
