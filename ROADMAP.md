# ROADMAP · MONOPOLY CREATOR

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
| 1 | Auditoría y corrección de problemas | ✅ (ver "Hallazgos") |
| 2 | Rediseño visual y UX | 🟡 sistema visual nuevo (fuentes, botones, tarjetas), menú, explorador, crear sala, cartas, temporizador, HUD. Faltan: menú con fondo 3D animado, pantallas de carga con progreso, victoria/derrota, perfil, negociaciones, propiedades |
| 3 | Cuentas y perfiles | ⬜ |
| 4 | Temporizadores, lobbies y estabilidad | ✅ temporizadores (servidor+UI), salas públicas (migración+explorador), espacio para lanzar. Pendiente: política de inactividad (sección 23) |
| 5 | Competitivo, clasificación y rachas | ⬜ |
| 6 | XP, misiones, logros y recompensas | ⬜ |
| 7 | Cartas, eventos y modalidades | 🟡 5 cartas especiales listas (motor, UI, 3D, sonido); faltan 11 cartas nuevas, eventos económicos y modalidades |
| 8 | Personalización, colección, tienda | ⬜ |
| 9 | Social y bots | ⬜ |
| 10 | Resultados, optimización y pruebas | ⬜ |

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

## Pendiente inmediato (orden de trabajo)
0. Etapas 3, 5, 6, 8, 9, 10 completas y partes de 2 y 7 (ver tabla). Sugerido siguiente: **etapa 3 (cuentas)** porque casi todo lo demás depende de perfiles persistentes: `profiles` con username único, `link guest→account`, RLS, vistas públicas.
1. UI etapa 4: temporizador visible, barra espaciadora, "Mis cartas", revelación de carta, animaciones de cartas, explorador de salas públicas, opciones de sala (pública/privada, tiempos).
2. Audio sintetizado (`lib/sfx.ts`) con eventos sin duplicar.
3. 3D: movimiento hacia atrás (`state.move`), dado único, explosión.
4. Etapas 2→10 de la lista de arriba.

## Limitaciones conocidas / decisiones
- El audio es síntesis Web Audio (sin archivos, sin licencias); la calidad subjetiva no se pudo escuchar en el entorno de desarrollo.
- El vencimiento depende de que al menos un jugador conectado dispare `tick` (no hay cron en Edge Functions). Si todos se desconectan, la partida queda en pausa hasta que alguien vuelva.
- Rangos, puntos, recompensas y temporadas son propuestas de diseño: requieren equilibrio con partidas reales.
