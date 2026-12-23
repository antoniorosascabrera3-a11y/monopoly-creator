#!/usr/bin/env node
// Arma MIGRACIONES.sql: las migraciones NUEVAS (posteriores a la última que ya está en tu base), en orden, cada una tal cual está en supabase/migrations.
//   node scripts/build-migrations.mjs                      → escribe MIGRACIONES.sql
//   node scripts/build-migrations.mjs --after 20261225000000
// Cada migración es aditiva e idempotente (se puede ejecutar más de una vez) y empieza con comprobaciones previas que se detienen con un mensaje claro.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const after = arg('after', '20261225000000'); // última migración que ya está aplicada en producción (entregas anteriores)
const out = path.resolve(root, arg('out', 'MIGRACIONES.sql'));
const dir = path.join(root, 'supabase', 'migrations');
const files = readdirSync(dir).filter((f) => /^\d{14}_.+\.sql$/.test(f) && f.slice(0, 14) > after).sort();

const header = `-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
-- TOÑOPOLY 2.0 · MIGRACIONES NUEVAS (en orden)
-- Contiene: ${files.length ? files.join(', ') : '(ninguna)'}
--
-- CÓMO USARLO
--   1. Supabase → SQL Editor → New query → pega TODO este archivo → Run.
--   2. Ejecútalo ANTES de desplegar la Edge Function «api» (npx supabase functions deploy api --no-verify-jwt).
--   3. Es seguro ejecutarlo más de una vez: todo usa «if not exists» / «create or replace».
--
-- QUÉ NO HACE
--   No borra tablas ni datos (sin DROP TABLE, TRUNCATE ni borrados masivos), no reinicia saldos, no toca pagos, perfiles, inventarios ni estadísticas.
--   Si falta algo anterior, se detiene con un mensaje que dice qué migración ejecutar primero.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
`;
const body = files.map((f) => `\n-- ───────── ${f} ─────────\n${readFileSync(path.join(dir, f), 'utf8').trimEnd()}\n`).join('');
writeFileSync(out, header + body);
console.log(`${path.relative(root, out)}: ${files.length} migración(es) → ${files.join(', ') || '—'}`);
