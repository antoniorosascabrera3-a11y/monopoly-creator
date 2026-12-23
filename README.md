# TOÑOPOLY

Juego web multijugador (2–8 jugadores, 14 mapas, 6 idiomas) inspirado en el Toñopoly clásico, con reglas, tablero, cartas y fichas personalizables.

- **Frontend:** React 19 + TypeScript + Vite + Tailwind 4 + Framer Motion
- **Backend:** Supabase (PostgreSQL + Realtime + Auth anónima + 1 Edge Function)
- **Motor de reglas:** TypeScript puro en `supabase/functions/_shared/engine/` (lo usan el servidor y la interfaz)

## Arquitectura en una línea
El navegador envía *intenciones* ("quiero comprar") a la Edge Function `api`; el servidor valida con el motor, tira los dados, guarda el estado oficial en `game_states` (con control de versión) y Supabase Realtime lo difunde a todos. El cliente **no puede escribir** en las tablas de partida (RLS solo permite leer a los miembros de la sala).

## Estructura
```
src/                      interfaz (pantallas, tablero, dados, editor)
supabase/migrations/      esquema + RLS + Realtime
supabase/functions/api/   único punto de escritura de salas y partidas
supabase/functions/_shared/engine/   reglas del juego (compartidas)
tests/                    pruebas de reglas económicas, turnos y simulación de partidas
docs/                     SETUP_SUPABASE.md · DEPLOY.md · PAGOS.md · IDIOMAS.md · STATUS.md
```

## Comandos
```
npm install
npm run dev        # desarrollo
npm test           # pruebas del motor (pruebas + simulación de partidas)
npm run build      # compilación de producción en dist/
```
Variables de entorno: copia `.env.example` a `.env` (ver `docs/SETUP_SUPABASE.md`).
