#!/usr/bin/env node
// Arranca el stack local y lo deja en marcha (PostgreSQL + PostgREST + Edge Functions + gateway).
//   node scripts/stack/up.mjs [--functions-dir DIR] [--migrations-dir DIR] [--port 54321] [--name default] [--keep-db]
// Variables de entorno extra para las funciones: cualquier STACK_FN_ENV_<NOMBRE>=valor llega a las funciones como <NOMBRE>.
import { startStack } from './stack.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const flag = (name) => args.includes(`--${name}`);

const env = {};
for (const [k, v] of Object.entries(process.env)) if (k.startsWith('STACK_FN_ENV_') && v !== undefined) env[k.slice('STACK_FN_ENV_'.length)] = v;

const stack = await startStack({
  name: opt('name', 'default'),
  functionsDir: opt('functions-dir'),
  migrationsDir: opt('migrations-dir'),
  port: opt('port') ? Number(opt('port')) : undefined,
  keepDb: flag('keep-db'),
  detach: true,
  env,
});
await stack.release();
console.log(JSON.stringify({ url: stack.url, anonKey: stack.anonKey, pgUrl: stack.pgUrl, ports: stack.ports, runDir: stack.runDir, notes: stack.notes }, null, 2));
console.log(`\nStack «${stack.name}» en marcha. Para pararlo: node scripts/stack/down.mjs --name ${stack.name}`);
process.exit(0);
