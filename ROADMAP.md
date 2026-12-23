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

## TOÑOPOLY 2.0 «El Imperio» (seguimiento detallado en `PROGRESO.md`)
| Fase | Estado |
|---|---|
| F1 Auditoría · F2 Reparación de bots · F3 Pruebas de bots | ✅ Bloque 1: causas raíz medidas con PostgreSQL/PostgREST/Deno reales, corregidas y comprobadas (`docs/BOTS.md`, `docs/evidence/`) |
| F4 IA estratégica y Campaña · F5 Sala/tablero/optimización · F6 Tienda/cosméticos/pase · F7 Competitivo/social/admin · F8 PWA/accesibilidad · F9 Regresión · F10 Entrega | ⬜ pendientes, en ese orden |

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
- **Microtransacciones:** desde la etapa de pagos (2026-12-22) los 💎 también se compran con dinero real (Stripe, ver abajo). Además se ganan jugando y con staff (`diamondGrant`, registrado en `mod_log`).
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

## Etapa: ajustes de la partida (carta de Suerte sincronizada, sin textos flotantes) · 2026-12-16
- [x] **Carta de Suerte/Cofre** (`src/lib/reveal.ts`, lógica pura + `tests/reveal.test.ts`): causa del fallo = la carta esperaba a que la ficha aterrizara y, si el jugador terminaba su turno antes, aparecía justo cuando el siguiente tiraba. Ahora: plazo fijo desde que llega el estado (3D: aterrizaje o tope; 2D: tras los dados); **mientras la carta está pendiente o a pantalla completa no se aceptan jugadas** (`ok()`), así nadie se adelanta a ella; si aun así otro jugador/bot ya tiró (o la carta llegó tarde por una actualización perdida/reconexión) sale como **aviso breve** con el nombre de quien la sacó (`CardNotice`), nunca encima de la tirada; cartas de hace varios turnos no se enseñan (quedan en el historial). Si el turno pasa a quien está viendo la carta de otro, esta baja a aviso breve.
- [x] **Dinero y carta en sincronía:** el dinero de la carta (números de los paneles, flotantes, sonido de cobro/pago y sacudida) se retiene hasta que la carta se revela.
- [x] **Sin textos flotantes de turno:** se quitaron «Lanza los dados», «Tu turno / Turno de …» (barra de abajo en 3D, panel 2D y centro del tablero), los textos del temporizador («LANZAR DADOS», «Es tu momento»; queda el aro con segundos y la barra) y el aviso «¡Es tu turno!» (el sonido de turno se conserva). El texto sigue disponible para lectores de pantalla (`sr-only`).
- [x] Ajustes muestra «Versión del sitio: fecha y hora de compilación» (`src/lib/build.ts`) para comprobar qué versión está cargada tras un despliegue.
- [x] Detalle: el contador de dinero podía bajar 2–3 unidades un instante al empezar a subir (`CountUp`).
- **Sin verificar:** dos dispositivos reales con Supabase real (el sandbox no llega a él). Se probó en el simulador local con el motor real: 2D y 3D, tema oscuro, jugador que saca la carta / jugador que mira / otro jugador que termina y tira muy rápido.

## Etapa: pagos de diamantes, tienda única y limpieza · 2026-12-22
- [x] **Pagos 💎 con Stripe Checkout** (`docs/PAGOS.md` explica la configuración paso a paso). Importes SOLO del catálogo del servidor (`engine/payments.ts`, 5 paquetes, MXN y USD); el navegador manda `packId`+moneda. Ops en `api/payments.ts`: `listPacks`, `createCheckout`, `checkPayment`, `paymentHistory`. Nueva Edge Function **`stripe-webhook`** (sin JWT; firma HMAC-SHA256 con tolerancia de 5 min, idempotente por id de evento). Migración `20261223000000_payments.sql`: tablas `payments` y `payment_events` (sin acceso desde el navegador) y funciones `apply_payment` (acredita una sola vez, rechaza importe distinto), `close_payment`, `reverse_payment` (reembolso parcial/total y disputa, saldo nunca negativo, faltante en `shortfall`), `restore_payment` (disputa ganada).
- [x] **Reglas de compra:** solo cuentas con correo (no invitados), no suspendidas, casilla de mayoría de edad/permiso (`terms_at`), máximo 5 sesiones pendientes por hora. Con los pagos sin configurar los botones lo dicen y no simulan nada; con `sk_test_` la tienda avisa «Modo de prueba».
- [x] **Menú único de la tienda** (`Store.tsx` + `store/meta.tsx` + `store/DiamondShop.tsx`): Piezas · Estelas · Sonidos · Victorias · Perfil · Emoticones · Diamantes, búsqueda, filtros Todo/Tengo/Por comprar, rareza, orden, panel «Tu equipo» y vista previa de estelas con tu ficha equipada.
- [x] **Limpieza de la tienda vieja** (`RETIRED_ITEMS`, migración `20261224000000_retire_old_items.sql`): se retiran los colores de ficha (el color se elige gratis en la sala, ahora con selector libre) y los emotes sueltos de pago; se devuelven las monedas a quien los compró y se limpia lo equipado. Avatares, marcos y títulos ahora tienen miniatura.
- [x] Base de idiomas (`src/lib/i18n.ts`: `t()`, `T()`, `useLang`), usada ya por las pantallas nuevas; diccionarios y selector en la etapa de idiomas (abajo).
- **Sin verificar:** ningún cobro real ni de prueba contra Stripe (el sandbox no llega a Stripe ni a Supabase): la firma, el cuerpo de la sesión y las funciones SQL se probaron con pruebas automáticas (`tests/payments*.test.ts`) y la pantalla con un servidor simulado. Hay que hacer una compra de prueba con `sk_test_` antes de abrirlo al público.

## Etapa: contenido cosmético masivo — estelas, sonidos, victorias y 48 fichas · 2026-12-22
- [x] **Estelas: 36** (antes 8). 28 nuevas hechas por receta (`trailRecipes.ts`: campo de partículas con textura, color, velocidad, gravedad, mezcla aditiva, giro) — fuego, humo, relámpagos, burbujas, mariposas, corazones, notas musicales, nieve, hojas, galaxia, cometa, pixel, fantasma, dólares, etc. — sin dejar de usar la ficha equipada en la vista previa.
- [x] **Sonidos de tirada: 30** (antes 14). 16 canciones nuevas de síntesis propia (`src/lib/songs/kit.ts`, `instruments2.ts`, `songs2.ts`): sin música con derechos de autor; filtro por género en la tienda.
- [x] **Efectos de victoria: 25** (antes 13). 12 nuevos en Canvas2D (`fxKit.ts`, `victoryFx2.ts`). **Emoticones: no se añadieron** (pedido expreso).
- [x] **Fichas: 48 en total** (10 gratis + 38 de tienda) con dos estilos: **RGB** (26: cambian de color, aro luminoso en el suelo, selector de color) y **Normal** (12 nuevas: materiales físicos con texturas generadas — madera, piedra, tejas, mármol, tela — sin RGB, sin selector de color). Cada ficha tiene su miniatura PNG pregenerada (`public/pieces/<id>.png`) y la tienda filtra por estilo.
- [x] Pruebas: `pieces.test.ts` (48 fichas, ≥20 RGB y ≥10 normales, nombres únicos, miniaturas existentes), `visuals.test.ts` (el suelo de las normales no cambia con el matiz), `cosmetics.test.ts`, `store.test.ts`. 384 pruebas en total.
- **Sin verificar:** los sonidos nunca se escucharon (solo se comprobó que se generan y que no dan error); las estelas y las fichas se vieron en capturas con GL por software, no en un teléfono real; las fuentes de emoji de Windows difieren de las de aquí; el rendimiento en móviles de gama baja está sin medir.

## Etapa: 12 mapas de ciudades y lugares de Estados Unidos · 2026-12-22
- [x] **Mapas nuevos (48 casillas, mismas reglas y precios que el clásico, hasta 6 jugadores):** Estados Unidos (ciudades de costa a costa), Nueva York, Los Ángeles, Chicago, Miami, Las Vegas, San Francisco, Washington D.C., Nueva Orleans, Boston, Texas y Parques nacionales. Con los 2 de México ya hay **14 mapas**. Cada uno trae 30 propiedades reales agrupadas por color, 4 estaciones, 2 servicios, impuestos con nombre propio y **21 cartas con sabor local** (destinos «Avanza hasta…» que apuntan a casillas del propio mapa). San Francisco y «Estados Unidos» llaman Alcatraz a la cárcel. Las Vegas y Parques nacionales tienen paleta de colores propia. Sin marcas registradas (hoteles, estudios, equipos) en los nombres.
- [x] **Formato compacto** (`engine/themeDefs.ts` + `themesUs.ts`): cada lugar es «Nombre|emoji»; el constructor (`themes.ts`) coloca los nombres en el tablero ampliado por grupo de color, reparte las cartas y valida destinos por nombre. Nuevas funciones: `THEME_ORDER`, `isThemeId`, `themeArt` (emoji de cada lugar), `themePreview` y `themeIdOfBoard` (reconoce el mapa de una sala por sus casillas). El servidor no necesita saber de mapas: recibe el tablero y lo valida con `sanitizeConfig` como siempre.
- [x] **Pantalla Crear sala:** selector agrupado (Clásico · Estados Unidos · México · Mis configuraciones) con **vista previa del mapa** (los lugares de cada color). **Sala de espera:** chip con el nombre del mapa, y el listado de fichas premium con filtro Todas / RGB / Normales y las tuyas primero.
- [x] **Tablero dibujado (3D y 2D):** cada lugar se dibuja con su emoji; se corrigió que en las casillas de los lados el nombre de dos renglones se encimaba con el precio (pasaba también en los mapas de México).
- [x] Pruebas: `themes.test.ts` (101: estructura, cartas, colores distinguibles, emoji de Unicode antiguo y sin banderas, mismo emoji por lugar, reconocimiento de mapa), `tileart.test.ts`, y `simulation.test.ts` juega una partida completa de bots en cada uno de los 14 mapas.
- **Sin verificar:** partidas reales con dos dispositivos en cada mapa; el aspecto de los emoji en Windows/Android (aquí se vieron con la fuente Noto); la exactitud de los datos geográficos fue revisada por mí, no por una persona de cada ciudad.

## Etapa: 5 idiomas nuevos y revisión de todo el texto · 2026-12-22
- [x] **Idiomas:** English, Português (Brasil), Français, Deutsch e Italiano además del español (`docs/IDIOMAS.md`). Selector en Ajustes (se guarda en el navegador; la primera vez se usa el del navegador). Diccionarios de ~2.150 textos cada uno, descargados solo al elegir ese idioma. Cada jugador ve la partida en su idioma.
- [x] **Cobertura:** todos los textos de las pantallas (más de 900 llamadas `t()`/`T()`), el catálogo (piezas, estelas, sonidos, victorias, rangos, logros, misiones, modos, eventos, cartas especiales, paquetes de diamantes), los 14 mapas (nombres, descripciones, ~150 nombres de casillas con palabras en español) y las **213 cartas** de Suerte/Cofre; fechas, horas y números con el formato del idioma; Stripe Checkout en el idioma elegido.
- [x] **Texto del servidor:** el servidor sigue escribiendo el registro de la partida y los errores en español; el cliente los traduce con plantillas (`{0}`, `{1}`…), sin tocar nombres de jugadores. El motor se ajustó para que cada línea sea una oración completa (p. ej. el Bazooka).
- [x] **Pruebas (`tests/i18n.test.ts`, 41):** mismas claves y marcadores en los 5 diccionarios; todo `t()` del código y todo el catálogo traducido; mensajes del servidor con plantilla; **partidas simuladas en los 16 tableros** (cartas especiales, eventos, tratos, subastas, tiempos agotados, abandonos y órdenes inválidas) donde cada una de las más de 5.000 líneas de registro y los errores se traducen en los 5 idiomas sin dejar español suelto. 527 pruebas en total en 24 archivos; `tsc`, `typecheck:edge` y `npm run build` sin errores.
- [x] Revisión visual: capturas del menú, ajustes, sala de espera, crear sala, partida y tienda en alemán y francés (móvil) sin textos cortados; barrido de las 14 pantallas de prueba en los 5 idiomas sin español suelto salvo nombres propios, marcas y palabras que se escriben igual.
- **Sin verificar / límites:** **ninguna persona nativa revisó las traducciones** (las redacté yo); las pruebas comprueban que todo está traducido y que los marcadores coinciden, no la calidad; los términos de juego pueden diferir de las ediciones oficiales de cada país. No se probó en un teléfono real ni una partida real con jugadores en idiomas distintos. Hay que **redesplegar la Edge Function `api`** (el motor cambió) y desplegar el sitio; no hay migraciones nuevas.
