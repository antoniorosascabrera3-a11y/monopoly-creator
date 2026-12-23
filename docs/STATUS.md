# Estado del proyecto (sin maquillar)

## Bloque 1 de 2.0 — bots (22-dic-2026)
- Reparados los dos fallos reportados («al añadir bots a veces no pasa nada» y «los bots se congelan»), con causa raíz **medida** en un entorno real (PostgreSQL 17 + PostgREST + Edge Function en Deno) y corrección comprobada en el mismo entorno: ver `docs/BOTS.md`, `docs/evidence/baseline-bots.md` y `docs/evidence/after-bots.md`.
- Sigue **sin probarse contra tu Supabase real** (no hay acceso desde el entorno de desarrollo): ver «Qué NO se pudo comprobar» en `PRUEBAS.md`.

## Terminado y probado aquí
- **Motor de reglas** (`supabase/functions/_shared/engine`): dados, movimiento, Salida, compra, alquileres (doble con grupo, casas, hotel, estaciones, servicios), construcción pareja, venta de casas, hipotecas/deshipoteca (+10 %), subastas, cárcel (dobles, fianza, carta, 3er intento), 11+10 cartas con efectos automáticos, impuestos, deudas, bancarrota, abandono, victoria por último jugador o por límite de rondas, validación de configuración.
- **Negociación**: intercambio de propiedades, dinero o ambos; el otro jugador acepta o rechaza; se valida de nuevo al aceptar; no se pueden intercambiar propiedades de grupos con casas.
- **35 pruebas automáticas** de economía, turnos, cárcel, cartas, subastas, negociación y bancarrota, más una **simulación de 24 partidas completas con 2–6 bots** (sin violaciones de invariantes; 13 terminaron con ganador dentro del límite de pasos, 35 bancarrotas). Esto detectó y corrigió un error real de redondeo al deshipotecar.
- La **Edge Function compila** con Deno (`deno check`) y la **web compila** (`tsc` + `vite build`).

## Escrito pero NO verificado contra un Supabase real
No tengo acceso a tu proyecto de Supabase desde aquí, así que esto está sin probar en vivo:
- Migración SQL/RLS (no la he ejecutado).
- Edge Function desplegada y su comunicación con la web.
- Tiempo real (Realtime + Presence) entre dos navegadores. La app además consulta el estado cada 5 s como red de seguridad.
- Inicio de sesión anónimo (hay que activarlo, ver SETUP).
- **La interfaz no se ha visto en un navegador** (no hay navegador en mi entorno): el diseño responsive, el tamaño del tablero en celulares y las animaciones pueden necesitar ajustes. Dime qué ves y lo corrijo.

## Falta / limitaciones conocidas
1. (Resuelto) La negociación ya está implementada: ver arriba.
2. El editor permite cambiar nombres, precios, alquileres, impuestos, colores y cartas, pero **no** cambiar el tipo ni el orden de las 40 casillas.
3. Un jugador desconectado **bloquea su turno**: solo él puede abandonar; el anfitrión no puede saltar turnos (a propósito, para que no pueda alterar la partida). Falta un “saltar turno tras X minutos”.
4. Carta “paga a cada jugador” sin fondos: la deuda se paga al banco; “cobra a cada jugador”: cada uno paga lo que tenga hasta el monto.
5. No hay límite de casas/hoteles del banco (32/12) ni vender hoteles por partes especiales.
6. Fichas con imagen se guardan como imagen de 64×64 dentro de la base de datos (no en Storage).
7. No hay vinculación de correo (la identidad es anónima y vive en el navegador).
8. Sin límite de peticiones propio en la Edge Function (usa los límites de Supabase).
9. El historial visible sale del estado de la partida (últimas 150 líneas); la tabla `game_actions` guarda el registro completo pero no hay pantalla para verlo.
10. Las partidas con límite de rondas cuentan turnos, no rondas exactas, cuando hay jugadores eliminados.

## Vista 3D (Three.js)
- Solo vista: no toca servidor, reglas ni Supabase. Botón **2D/3D** en la cabecera de la partida (se guarda en localStorage `mc.view3d`); la vista 2D sigue intacta y se usa sola si WebGL falla.
- Modelos en `public/models/`: board, dice, casa, hotel, payaso, clasico, deportivo, combi, coupe, futurista (.glb optimizados, ≈5 MB). Originales: `node scripts/optimize-models.mjs <carpeta-originales>`.
- Vehículo por jugador según su orden en la partida (payaso, clásico, deportivo, combi, coupé, futurista). No es elegible en el lobby (requeriría cambio de esquema).
- Tablero GLB solo si la configuración es la clásica; con tablero personalizado se usa un tablero generado (canvas).
- Casa y hotel comparten forma (hotel rojo y más grande).
- Sin verificar: GPU y móviles reales, partida real con Supabase, animación de dados en hardware real.

## Habitaciones 3D, HUD y cámara (actualización)
- **Escenarios**: `Estudio minimalista` (ligero, respaldo) y `Comedor moderno` (`public/models/room1.glb`, ≈0,6 MB). El mapa se elige antes de iniciar (sala de espera o Ajustes, `SceneryPicker`) y se guarda en `localStorage` (`mc.room3d`); dentro de la partida ya no se cambia. En celulares el valor inicial es el estudio.
- **Mesa automática** (`src/utils/rooms3d.ts`): recorre la jerarquía, busca superficies horizontales a 55–100 cm del suelo, elige la mayor/más central (prefiere nombres `table|mesa`), calcula su caja y escala/posiciona TODA la habitación para que el tablero (1500 u) quede centrado con su base en `y = 0 = cara superior de la mesa`. El tablero mide 88 % del lado corto de la mesa (0,45–1,2 m).
- **Limpieza por habitación**: mapa `ROOMS` (`hideNames`, `hideIndexes`, `keepNames`) + regla automática para adornos sobre la mesa (`pot|plant|maceta|vase|flower…`).
- **Cámara**: límites de OrbitControls y caja de la habitación (no atraviesa paredes); botones Cenital / Angular / Seguir ficha; la cámara acompaña a la ficha casilla a casilla y vuelve a la vista general; arrastrar toma el control manual.
- **Compra**: el modal de compra (y los botones Comprar/Subastar) solo aparecen cuando la escena avisa que dados y ficha terminaron (`onSettled`); si el 3D no avisa en 9 s se muestra igual.
- **Apartamento (`modern_apartment_interior.glb`)**: descartado. Es una maqueta de arquitectura con losas y cristales superpuestos, texturas con transparencia y sin mesa reconocible; no se ve bien aunque se limpie.
- Sin verificar: GPU y celulares reales (las pruebas fueron con renderizado por software), partida real con Supabase y dos dispositivos.

## Fichas 3D personalizadas y selector en el lobby
- 10 piezas (`supabase/functions/_shared/engine/pieces.ts`): payaso, clásico, deportivo, combi, coupé, futurista + **cadena, rubik, chuyín, caballo** (generadas con `scripts/generate_custom_tokens.py`, diseños originales inspirados en las referencias; 120–180 KB cada una).
- La pieza elegida viaja en el campo `token` ya existente como `3d:<id>` → **no hay migración SQL**. El servidor (Edge Function `api`) valida el id y evita repetidos (`setPlayer`); al crear/entrar a una sala se asigna la primera pieza libre.
- Quien use emoji/imagen propia (o una pieza repetida) recibe en 3D la primera pieza libre, calculada igual en todos los navegadores (`pieceAssignments`).
- Lobby: cuadrícula con miniaturas (`public/pieces/*.png`), "libre / tuya / nombre de quien la tiene". HUD 3D y lista 2D muestran el nombre de la pieza.
- Orientación/tamaño de cada pieza: `src/utils/vehicles3d.ts`.
- Sin verificar: Edge Function desplegada con los cambios y un lobby real con 2+ dispositivos; GPU real.

## Música de YouTube (solo local)
- Botón "🎵 YouTube" en el HUD (y en el encabezado 2D). Ventana cerrada por defecto, con minimizar, silenciar, detener y cerrar.
- `src/utils/youtube.ts` valida el enlace (solo youtube.com / youtu.be / m. / music.), extrae id de video o lista y construye `https://www.youtube.com/embed/...`. El enlace se guarda en `localStorage` (`mc.yt`).
- El `<iframe>` solo existe tras pulsar "▶ Escuchar aquí" y se desmonta al detener o cerrar; nunca hay autoplay al cargar.
- No se comparte en la sala: no toca el estado de la partida ni Supabase (compartir una pista requeriría un cambio de servidor/esquema).


## Actualización: cartas especiales, temporizadores, salas públicas, audio
Ver ROADMAP.md (estado detallado). Despliegue: ejecutar la migración `20261215000000_public_lobbies.sql` y redesplegar la Edge Function `api`.

## Actualización (2026-12-15, noche)
Cuentas, perfil, tienda, misiones, ranking/competitivo, amigos, chat/emotes, bots en sala, modalidades, resultados con recompensas, contraoferta de tratos, insignias de estados nuevos, indicador de evento y modo espectador. Ajustes reales: calidad 3D, partículas, animaciones reducidas. `tsc`, `typecheck:edge`, 120 pruebas y `vite build` pasan. Sin ejecutar contra Supabase real.

## Roles visuales (admin) · 2026-12-16
Migración `20261217000000_admin_roles.sql`: `display_role`/`name_color` protegidos (sin escritura desde el cliente + trigger), funciones de lectura actualizadas (get_profiles, search_users, public_profile, list_friends, recent_players, leaderboard, list_public_rooms). UI: `components/AdminName.tsx` (nombre degradado, corona, insignia, marco, aviso de entrada), resplandor rojo 3D en `scene3d.ts`. El rango competitivo no depende del rol.

## Diamantes, fichas RGB, estelas, victoria, emoticones y canciones · 2026-12-16
- **Terminado y probado aquí:** catálogo y servidor (PGlite), 14 fichas premium procedurales con color RGB (arcoíris o fijo), 8 estelas, 13 efectos de victoria (los ve todo el mundo), 4 paquetes de 8 emoticones animados, 14 canciones originales sintetizadas que suenan al tirar los dados, Tienda nueva con vistas previas en vivo, billetera 💎, historial y regalo de 💎 para el staff. 64 pruebas nuevas (`visuals`, `songs`) y verificación visual en navegador de pruebas.
- **Despliegue:** migraciones `20261221000000_room_piece_flag.sql` y `20261222000000_diamonds.sql` (en ese orden); redesplegar la Edge Function `api` (`npx supabase functions deploy api --no-verify-jwt`); `npm install` (nueva devDependency `@electric-sql/pglite` para las pruebas SQL).
- **Sin verificar:** Supabase real (el sandbox no llega a él) y dos dispositivos reales; **el audio no se pudo escuchar** (solo se midió: duración, volumen, silencios, tempo coincide con el BPM anunciado, huellas espectrales distintas); rendimiento en celulares (solo render por software); el balance de ganancias de 💎 es una propuesta.
- **Fuera de alcance a propósito:** compras con dinero real (se pedirán más adelante).

## Ajustes de la partida · 2026-12-16 (tarde)
- Carta de Suerte sincronizada (no aparece encima de la tirada de otro, nadie se adelanta a ella), dinero retenido hasta revelarla, sin textos flotantes de turno/instrucciones, y «Versión del sitio» en Ajustes. Detalle en ROADMAP.md. No requiere migraciones ni redesplegar la Edge Function.

## Pagos de diamantes, tienda única y limpieza · 2026-12-22
**Hecho y probado aquí (automático):** firma del webhook (válida, alterada, vieja, rotación de secretos), cuerpo de la sesión de pago, traducción de eventos de Stripe, y las funciones SQL de pagos con una base Postgres real en memoria (acreditar una sola vez aunque lleguen avisos simultáneos, importe distinto, reembolsos totales y parciales, saldo ya gastado, disputas y disputa ganada, permisos: ni `anon` ni `authenticated` pueden ejecutarlas ni leer las tablas). 301 pruebas en total.
**Hecho y visto en pantalla (servidor simulado):** menú único de la tienda, compra de 💎 en los 3 estados (pagos sin configurar / modo de prueba / cuenta invitada) y regreso de Stripe.
**NO verificado:** un cobro real o de prueba contra Stripe, el webhook real recibiendo un evento de Stripe, ni nada contra el Supabase real. Antes de abrirlo al público: seguir `docs/PAGOS.md` y hacer una compra con `sk_test_` y otra pequeña real (reembolsándola para comprobar que los diamantes se quitan).
**Límites:** sin Stripe configurado no se puede comprar (los botones lo dicen); un contracargo no retira objetos ya comprados (solo diamantes que sigan en el saldo; el faltante queda en `payments.shortfall`); impuestos, términos y política de reembolsos los debe definir el dueño con un profesional.

## Contenido cosmético masivo · 2026-12-22
**Hecho y visto aquí:** 36 estelas, 30 sonidos, 25 efectos de victoria y 48 fichas (10 gratis + 26 RGB + 12 normales; ver `PREMIUM_PIECES`), cada ficha revisada en hoja de contacto y en el tablero real (anillo del jugador, entorno del tablero) y en la tienda (filtro RGB/Normal, selector de color solo en las RGB). 384 pruebas, `tsc`, `typecheck:edge` y `npm run build` sin errores.
**NO verificado:** el audio (nadie lo escuchó), rendimiento en móviles, emoji de Windows en estelas con emoji, ni nada contra el Supabase real. No requiere migraciones: los objetos nuevos de la tienda salen del catálogo; hay que **redesplegar la Edge Function `api`** porque el catálogo (precios/rareza) se valida en el servidor.

## Mapas de Estados Unidos · 2026-12-22
**Hecho y visto aquí:** 12 mapas nuevos (14 en total) en el tablero 3D y en el 2D, selector con vista previa, chip del mapa en la sala. 101 pruebas del formato y de las cartas, y una partida simulada completa en cada mapa. No requieren migraciones ni cambios en la Edge Function (el servidor valida el tablero con `sanitizeConfig`); sí hay que desplegar el sitio.
**Límites:** los datos de lugares y cartas son de elaboración propia sin revisión local; el aspecto de los emoji depende del sistema del jugador; no se probó una partida real en línea con dos dispositivos en cada mapa.

## Idiomas · 2026-12-22
**Hecho y probado aquí (automático):** 6 idiomas (es, en, pt-BR, fr, de, it); 41 pruebas de idiomas, entre ellas partidas simuladas en los 16 tableros que comprueban que cada línea del registro y cada error se traducen en los 5 idiomas. 527 pruebas en total, `tsc`, `typecheck:edge` y `npm run build` sin errores. **Visto en pantalla:** menú, ajustes, sala de espera, crear sala, partida y tienda en alemán y francés, y un barrido de texto de las 14 pantallas de prueba en los 5 idiomas.
**NO verificado:** la calidad de las traducciones (las redacté yo; ninguna persona nativa las revisó), una partida real con jugadores en idiomas distintos, el aspecto en un teléfono real, la página de pago de Stripe en cada idioma, ni nada contra el Supabase real.
**Despliegue:** redesplegar la Edge Function `api` (el motor cambió) y desplegar el sitio; sin migraciones. Ver `docs/IDIOMAS.md`.
**Límites:** los nombres de jugadores, salas y configuraciones guardadas no se traducen; el registro de la partida se guarda en español y cada navegador lo traduce al mostrarlo; los términos legales de las compras los debe redactar el dueño en cada idioma que ofrezca.
