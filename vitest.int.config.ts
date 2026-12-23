// Pruebas de integración REALES (PostgreSQL + PostgREST + Edge Functions en Deno). No forman parte de `npm test`.
//   TONOPOLY_INT=1 npx vitest run --config vitest.int.config.ts
// Necesitan las herramientas de scripts/stack (ver scripts/stack/README.md) y solo funcionan en Linux x64.
import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: { alias: { '@engine': path.resolve(import.meta.dirname, 'supabase/functions/_shared/engine') } },
  test: {
    include: ['tests/integration/**/*.int.test.ts'],
    testTimeout: 300_000,
    hookTimeout: 600_000,
    fileParallelism: false, // cada archivo arranca su propio stack: uno a uno para no competir por CPU ni puertos
    pool: 'forks',
    env: { TONOPOLY_INT: '1' },
  },
});
