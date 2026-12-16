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
- [x] Selector de sala en la partida; la última elección se recuerda en el navegador.
