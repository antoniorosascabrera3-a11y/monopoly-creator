# Stack local para pruebas de integración reales

Reproduce, en esta máquina, el camino **navegador → Supabase → PostgreSQL → Edge Functions** con el código del repositorio sin cambiarlo.
Solo Linux x64. No toca nada de producción ni usa claves reales: las claves `anon` y `service_role` que genera son JWT de demostración firmados con un secreto local.

## Qué es real y qué está emulado

| Pieza | Estado | Detalle |
|---|---|---|
| PostgreSQL 17 | **real** | binarios de `embedded-postgres`; se ejecuta como usuario `nobody` si el proceso es root; todas las migraciones de `supabase/migrations` se aplican tal cual, por orden de nombre |
| PostgREST 12.2.8 | **real** | esquema `public`, rol anónimo `anon`, mismo secreto JWT que el emulador de auth; RLS y permisos funcionan igual que en Supabase |
| Edge Functions | **reales** | el `index.ts` de cada carpeta de `supabase/functions` se ejecuta en Deno 2 (`--no-check`) con `npm:@supabase/supabase-js@2` de verdad; `SUPABASE_URL` apunta al gateway local |
| GoTrue (auth) | **emulado** (`gotrue.mjs`) | alta anónima y con correo+contraseña, `token` (contraseña y refresco), `user`, `logout`, `recover`; JWT HS256 con `role: authenticated` |
| Kong (API gateway) | **emulado** (`gateway.mjs`) | `/rest/v1` → PostgREST (exige `apikey` firmada), `/auth/v1` → emulador, `/functions/v1/<nombre>` → Deno, CORS |
| Realtime | **no existe** | `/realtime/v1` responde 404: la aplicación usa su sondeo de 5 s; cualquier comportamiento que dependa de Realtime **no se prueba aquí** |
| `pg_cron`, `pg_net`, Vault | **no existen** | si una migración los usa se crean esquemas sustitutos que no ejecutan nada (se avisa en `notes`); su comportamiento real hay que probarlo en un proyecto de Supabase |
| Almacenamiento, Stripe, AdSense | **no existen** | las pruebas de pagos reales no se ejecutan aquí |

## Instalación (una vez)

```bash
bash scripts/stack/install.sh          # crea STACK_HOME (por defecto /home/claude/work/stack) con PostgreSQL, Deno, pg y PostgREST
```

Variables: `STACK_HOME` (herramientas y carpetas de ejecución `run/<nombre>/`), `POSTGREST_VERSION`.

## Uso manual

```bash
node scripts/stack/up.mjs [--functions-dir DIR] [--migrations-dir DIR] [--port 54321] [--name default] [--keep-db]
node scripts/stack/down.mjs [--name default]      # solo para los procesos registrados en run/<nombre>/state.json
```

`up.mjs` imprime la URL (equivale a `SUPABASE_URL`), la clave `anon` (equivale a `VITE_SUPABASE_PUBLISHABLE_KEY`), el puerto de PostgreSQL y las rutas de los logs. Cada ejecución usa puertos libres salvo `--port`.
Variables extra para las funciones: `STACK_FN_ENV_<NOMBRE>=valor` llega a las funciones como `<NOMBRE>` (por ejemplo `STACK_FN_ENV_SITE_URL`).
`--functions-dir` y `--migrations-dir` permiten arrancar **otro árbol** (por ejemplo el worktree del commit anterior para la línea base): `git worktree add /home/claude/work/baseline 23974b1`.

Logs en `STACK_HOME/run/<nombre>/logs/`: `postgres.log` (con los parámetros de las consultas que fallan), `postgrest.log`, `gateway.log` (una línea JSON por petición), `fn-<función>.log`.

## Uso desde código

```ts
import { bootStack, createUser, api } from './tests/integration/helpers/stack';
const stack = await bootStack('/ruta/al/arbol');        // functions + migrations de ese árbol
const host = await createUser(stack, 'Ana');            // alta REAL contra el emulador de GoTrue
const { roomId } = await api(stack, host, { op: 'create', name: 'Ana' });
await stack.sql('select * from public.rooms where id = $1', [roomId]);   // rol postgres: lo realmente guardado
await stack.stop();
```

## Pruebas

```bash
TONOPOLY_INT=1 npx vitest run --config vitest.int.config.ts                      # integración (no forma parte de `npm test`)
TONOPOLY_INT=1 WRITE_EVIDENCE=1 npx vitest run --config vitest.int.config.ts tests/integration/bots_baseline.int.test.ts   # regenera docs/evidence/baseline-bots.md
E2E_TREE=/ruta/al/arbol E2E_LABEL=nombre node tests/e2e/smoke.mjs                # navegador real (Playwright); capturas y JSON en docs/evidence/e2e/
```

`tests/e2e/smoke.mjs` necesita Playwright con Chromium (`PLAYWRIGHT_MODULE`, `PLAYWRIGHT_BROWSERS_PATH`) y `node_modules` en el árbol que se prueba (si falta, enlaza el del proyecto).

## Límites

- Latencias y arranques en frío de Supabase real no se reproducen; una carrera que aquí aparece con baja probabilidad será, en general, más probable con latencias de producción.
- GoTrue, Kong y Realtime son emulaciones propias: sirven para ejercitar el código de la aplicación, no para validar esos servicios.
- La base se crea con `fsync=off` (más rápida); no sirve para medir rendimiento de escritura.
