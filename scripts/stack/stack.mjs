// Stack local "tipo Supabase" para pruebas de integración (solo Linux x64).
//
//  REAL      · PostgreSQL 17 (binarios de `embedded-postgres`), PostgREST 12, Deno 2 ejecutando las Edge Functions de verdad,
//              supabase-js (el que importan las funciones), las migraciones SQL tal cual (orden del nombre de archivo).
//  EMULADO   · GoTrue (gotrue.mjs), Kong (gateway.mjs) y Realtime (NO existe: la app usa su sondeo de 5 s).
//
// Las herramientas se instalan aparte, en STACK_HOME (por defecto /home/claude/work/stack): embedded-postgres, deno, pg y el binario de PostgREST.
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { signJwt } from './gotrue.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '../..');
export const STACK_HOME = process.env.STACK_HOME || '/home/claude/work/stack';
// `pg` vive en STACK_HOME (no en el proyecto): se carga solo cuando de verdad se arranca el stack.
let PgPool; const getPgPool = () => (PgPool ??= createRequire(path.join(STACK_HOME, 'package.json'))('pg').Pool);
const PG_BIN = path.join(STACK_HOME, 'node_modules/@embedded-postgres/linux-x64/native/bin');
const POSTGREST = path.join(STACK_HOME, 'bin/postgrest');
const DENO = path.join(STACK_HOME, 'node_modules/deno/deno');
export const JWT_SECRET = process.env.STACK_JWT_SECRET || 'super-secret-jwt-token-with-at-least-32-characters-long';
const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
const NOBODY = 65534;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function waitFor(fn, { timeout = 30000, interval = 100, message = 'la condición', fatalOnError = false } = {}) {
  const t0 = Date.now(); let last;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch (e) { if (fatalOnError && e?.fatal) throw e; last = e; }
    if (Date.now() - t0 > timeout) throw new Error(`Tiempo agotado esperando ${message}${last ? ` (último error: ${last.message ?? last})` : ''}`);
    await sleep(interval);
  }
}
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
const portOpen = (port) => new Promise((resolve) => { const s = net.connect(port, '127.0.0.1'); s.once('connect', () => { s.destroy(); resolve(true); }); s.once('error', () => resolve(false)); });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const cmdline = (pid) => { try { return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' '); } catch { return ''; } };

/** Reclamaciones iguales a las de las claves de demostración de Supabase (rol anon / service_role). */
export const makeKeys = (secret = JWT_SECRET) => ({
  anon: signJwt({ iss: 'supabase-local', role: 'anon', iat: 1700000000, exp: 2000000000 }, secret),
  service: signJwt({ iss: 'supabase-local', role: 'service_role', iat: 1700000000, exp: 2000000000 }, secret),
});

const runDirOf = (name) => path.join(STACK_HOME, 'run', name);
const tail = (file, n = 40) => { try { return fs.readFileSync(file, 'utf8').split('\n').slice(-n).join('\n'); } catch { return '(sin log)'; } };

function spawnLogged(cmd, args, { env, cwd, logFile, asDb = false }) {
  const fd = fs.openSync(logFile, 'a');
  const [c, a] = asDb && isRoot ? ['setpriv', [`--reuid=${NOBODY}`, `--regid=${NOBODY}`, '--clear-groups', cmd, ...args]] : [cmd, args];
  const child = spawn(c, a, { env, cwd, stdio: ['ignore', fd, fd], detached: true });
  child.unref(); fs.closeSync(fd);
  return child;
}
async function killPid(pid, expect, signal = 'SIGTERM', grace = 8000) {
  if (!pid || !alive(pid)) return;
  if (expect && !cmdline(pid).includes(expect)) return; // el PID ya no es nuestro: no se toca
  try { process.kill(pid, signal); } catch { return; }
  const t0 = Date.now();
  while (alive(pid) && Date.now() - t0 < grace) await sleep(50);
  if (alive(pid)) { try { process.kill(pid, 'SIGKILL'); } catch { /* ya terminó */ } }
}

const STUBS = {
  cron: `create schema if not exists cron;
    create table if not exists cron.job (jobid bigserial primary key, schedule text, command text, jobname text unique, active boolean default true);
    create or replace function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$ insert into cron.job(jobname, schedule, command) values (job_name, schedule, command) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
    create or replace function cron.unschedule(job_name text) returns boolean language sql as $$ with d as (delete from cron.job where jobname = job_name returning 1) select exists (select 1 from d) $$;`,
  net: `create schema if not exists net;
    create or replace function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds integer default 5000) returns bigint language sql as $$ select 0::bigint $$;`,
  vault: `create schema if not exists vault;
    create table if not exists vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, description text default '', secret text, created_at timestamptz default now());
    create or replace function vault.create_secret(new_secret text, new_name text default null, new_description text default '') returns uuid language sql as $$ insert into vault.secrets(name, secret, description) values (new_name, new_secret, new_description) returning id $$;
    create or replace view vault.decrypted_secrets as select id, name, description, secret, secret as decrypted_secret, created_at from vault.secrets;`,
};

/** Migraciones tal como las aplica la CLI de Supabase: archivos `<versión>_<nombre>.sql` por orden de versión. */
function listMigrations(dir) {
  return fs.readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort().map((f) => ({ file: f, sql: fs.readFileSync(path.join(dir, f), 'utf8') }));
}

async function applyDatabase(pool, migrationsDir, notes) {
  await pool.query(fs.readFileSync(path.join(HERE, 'setup.sql'), 'utf8'));
  const stubbed = new Set();
  for (const m of listMigrations(migrationsDir)) {
    let sql = m.sql;
    // pg_cron / pg_net / Vault no existen en este PostgreSQL: si una migración los usa se crean sustitutos que NO ejecutan nada.
    const ext = /create\s+extension\s+(if\s+not\s+exists\s+)?"?(pg_cron|pg_net|supabase_vault|vault)"?[^;]*;/gi;
    if (ext.test(sql)) { sql = sql.replace(ext, 'select 1;'); notes.push(`${m.file}: «create extension» de pg_cron/pg_net/vault omitido (sustituto sin efecto)`); }
    for (const [k, stub] of Object.entries(STUBS)) if (new RegExp(`\\b${k}\\.[a-z_]+`, 'i').test(sql) && !stubbed.has(k)) { await pool.query(stub); stubbed.add(k); notes.push(`${m.file}: esquema «${k}» sustituido por un stub mínimo`); }
    try { await pool.query(sql); } catch (e) { throw new Error(`Falló la migración ${m.file}: ${e.message}`); }
  }
  await pool.query(`create schema if not exists _stack; create table if not exists _stack.meta (key text primary key, value text); alter table _stack.meta disable row level security;`);
}
const migrationsHash = (dir) => crypto.createHash('sha1').update(listMigrations(dir).map((m) => m.file + m.sql).join('\n')).digest('hex');

export async function stopStackByName(name = 'default') {
  const f = path.join(runDirOf(name), 'state.json'); if (!fs.existsSync(f)) return;
  let st; try { st = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return; }
  const p = st.pids ?? {};
  await killPid(p.gateway, 'gateway.mjs'); for (const pid of Object.values(p.functions ?? {})) await killPid(pid, 'fn_runner');
  await killPid(p.postgrest, 'postgrest'); await killPid(p.postgres, 'postgres', 'SIGINT', 15000);
  fs.rmSync(f, { force: true });
}

export async function startStack(opts = {}) {
  const name = opts.name ?? 'default';
  const functionsDir = path.resolve(opts.functionsDir ?? process.env.FUNCTIONS_DIR ?? path.join(REPO, 'supabase/functions'));
  const migrationsDir = path.resolve(opts.migrationsDir ?? process.env.MIGRATIONS_DIR ?? path.join(REPO, 'supabase/migrations'));
  const detach = !!opts.detach; const keepDb = !!opts.keepDb;
  for (const [what, p] of [['functionsDir', functionsDir], ['migrationsDir', migrationsDir]]) if (!fs.existsSync(p)) throw new Error(`No existe ${what}: ${p}`);
  for (const [what, p] of [['PostgreSQL', path.join(PG_BIN, 'postgres')], ['PostgREST', POSTGREST], ['Deno', DENO]]) if (!fs.existsSync(p)) throw new Error(`Falta ${what} (${p}). Instala las herramientas en STACK_HOME=${STACK_HOME} (ver scripts/stack/README.md).`);

  await stopStackByName(name);
  const runDir = runDirOf(name); fs.mkdirSync(runDir, { recursive: true });
  const dataDir = path.join(runDir, 'pg'); const sockDir = path.join(runDir, 'sock'); const logsDir = path.join(runDir, 'logs'); fs.mkdirSync(logsDir, { recursive: true });
  const logs = { postgres: path.join(logsDir, 'postgres.log'), postgrest: path.join(logsDir, 'postgrest.log'), gateway: path.join(logsDir, 'gateway.log'), functions: {} };
  const notes = [];
  const [pgPort, restPort] = [await freePort(), await freePort()]; const port = opts.port || await freePort();
  const url = `http://127.0.0.1:${port}`; const keys = makeKeys(); const pgUrl = `postgres://postgres@127.0.0.1:${pgPort}/postgres`;
  const hash = migrationsHash(migrationsDir);
  const pids = { functions: {} }; const state = { name, startedAt: new Date().toISOString(), url, ports: { gateway: port, postgres: pgPort, postgrest: restPort, functions: {} }, pids, functionsDir, migrationsDir, logs, pgUrl, anonKey: keys.anon, serviceKey: keys.service, notes };
  const saveState = () => fs.writeFileSync(path.join(runDir, 'state.json'), JSON.stringify(state, null, 2));
  let pool; const getPool = () => (pool ??= new (getPgPool())({ connectionString: pgUrl, max: 8 }));
  let stopped = false;
  let fnNames = []; let fnEnv = {}; let startFunction; let waitFunction;

  const emergency = () => { for (const pid of [pids.gateway, ...Object.values(pids.functions), pids.postgrest, pids.postgres]) { if (pid) { try { process.kill(pid, 'SIGKILL'); } catch { /* ya no existe */ } } } };
  if (!detach) process.once('exit', emergency);
  const fail = async (msg) => { await stopStackByName(name).catch(() => {}); throw new Error(`${msg}\n--- postgres.log ---\n${tail(logs.postgres, 15)}\n--- postgrest.log ---\n${tail(logs.postgrest, 15)}`); };

  try {
    // 1) PostgreSQL real
    const reuse = keepDb && fs.existsSync(path.join(dataDir, 'PG_VERSION'));
    if (!reuse) { fs.rmSync(dataDir, { recursive: true, force: true }); fs.rmSync(logs.postgres, { force: true }); }
    fs.mkdirSync(sockDir, { recursive: true });
    if (isRoot) for (const d of [runDir, sockDir, ...(reuse ? [] : [dataDir])]) { fs.mkdirSync(d, { recursive: true }); fs.chownSync(d, NOBODY, NOBODY); }
    if (!reuse) {
      fs.writeFileSync(logs.postgres, ''); if (isRoot) fs.chownSync(logs.postgres, NOBODY, NOBODY);
      const [c, a] = isRoot ? ['setpriv', [`--reuid=${NOBODY}`, `--regid=${NOBODY}`, '--clear-groups', path.join(PG_BIN, 'initdb'), '-D', dataDir, '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--locale=C.UTF-8']] : [path.join(PG_BIN, 'initdb'), ['-D', dataDir, '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--locale=C.UTF-8']];
      const r = spawnSync(c, a, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`initdb falló: ${r.stderr || r.stdout}`);
    }
    if (isRoot) fs.chownSync(logs.postgres, NOBODY, NOBODY);
    const pgArgs = ['-D', dataDir, '-p', String(pgPort), '-c', 'listen_addresses=127.0.0.1', '-c', `unix_socket_directories=${sockDir}`, '-c', 'max_connections=150', '-c', 'shared_buffers=64MB',
      '-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off', '-c', 'log_min_messages=warning', '-c', 'log_min_error_statement=error',
      '-c', 'log_line_prefix=%m [%p] %q%u@%d ', '-c', 'log_parameter_max_length_on_error=2048', '-c', 'log_timezone=UTC', '-c', 'timezone=UTC', '-c', 'lc_messages=C', ...(opts.postgresArgs ?? [])];
    pids.postgres = spawnLogged(path.join(PG_BIN, 'postgres'), pgArgs, { env: { ...process.env, LANG: 'C.UTF-8' }, cwd: runDir, logFile: logs.postgres, asDb: true }).pid; saveState();
    await waitFor(async () => { const p = new (getPgPool())({ connectionString: pgUrl, max: 1 }); try { await p.query('select 1'); return true; } finally { await p.end().catch(() => {}); } }, { timeout: 30000, message: 'PostgreSQL' });

    const have = reuse ? (await getPool().query(`select to_regclass('_stack.meta') is not null as ok`)).rows[0].ok && (await getPool().query(`select value from _stack.meta where key = 'migrations_hash'`)).rows[0]?.value : null;
    if (reuse && have !== hash) throw new Error('keepDb: las migraciones cambiaron desde que se creó esta base; arranca sin --keep-db para recrearla.');
    if (!reuse) { await applyDatabase(getPool(), migrationsDir, notes); await getPool().query(`insert into _stack.meta values ('migrations_hash', $1) on conflict (key) do update set value = excluded.value`, [hash]); }

    // 2) PostgREST real (como Supabase: esquema public, rol anónimo anon, mismo secreto JWT que el emulador de auth)
    pids.postgrest = spawnLogged(POSTGREST, [], { cwd: runDir, logFile: logs.postgrest, env: {
      PATH: process.env.PATH, PGRST_DB_URI: `postgres://authenticator:postgres@127.0.0.1:${pgPort}/postgres`, PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon',
      PGRST_JWT_SECRET: JWT_SECRET, PGRST_SERVER_HOST: '127.0.0.1', PGRST_SERVER_PORT: String(restPort), PGRST_DB_MAX_ROWS: '1000',
      PGRST_DB_EXTRA_SEARCH_PATH: 'public,extensions', PGRST_LOG_LEVEL: 'info', PGRST_DB_POOL: '12' } }).pid; saveState();
    await waitFor(async () => (await fetch(`http://127.0.0.1:${restPort}/`)).ok, { timeout: 30000, message: 'PostgREST' });

    // 3) Edge Functions reales en Deno
    const runnerDir = `/tmp/stack-${name}`; fs.mkdirSync(runnerDir, { recursive: true }); fs.copyFileSync(path.join(HERE, 'fn_runner.ts'), path.join(runnerDir, 'fn_runner.ts'));
    fnNames = fs.readdirSync(functionsDir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_') && fs.existsSync(path.join(functionsDir, d.name, 'index.ts'))).map((d) => d.name);
    // Solo se pasa a las funciones lo imprescindible: proxy y certificados de la red (para que Deno descargue supabase-js de npm), nunca claves reales.
    const netEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(DENO_(CERT|TLS_CA_STORE)|NODE_EXTRA_CA_CERTS|SSL_CERT_(FILE|DIR)|CURL_CA_BUNDLE|REQUESTS_CA_BUNDLE|https?_proxy|no_proxy)$/i.test(k)));
    fnEnv = { PATH: process.env.PATH, HOME: process.env.HOME ?? '/root', ...netEnv, DENO_DIR: path.join(STACK_HOME, 'deno_cache'), NO_COLOR: '1', DENO_NO_UPDATE_CHECK: '1', SUPABASE_URL: url, SUPABASE_ANON_KEY: keys.anon, SUPABASE_SERVICE_ROLE_KEY: keys.service, ...(opts.env ?? {}) };
    startFunction = async (fn) => {
      const p = state.ports.functions[fn] ?? await freePort(); state.ports.functions[fn] = p; logs.functions[fn] = path.join(logsDir, `fn-${fn}.log`);
      pids.functions[fn] = spawnLogged(DENO, ['run', '-A', '--no-check', '--no-lock', '--no-config', path.join(runnerDir, 'fn_runner.ts'), path.join(functionsDir, fn, 'index.ts'), String(p)], { cwd: runnerDir, logFile: logs.functions[fn], env: fnEnv }).pid; saveState();
    };
    waitFunction = (fn, timeout) => waitFor(async () => {
      if (await portOpen(state.ports.functions[fn])) return true;
      if (!alive(pids.functions[fn])) throw Object.assign(new Error(`el proceso de «${fn}» terminó antes de escuchar:\n${tail(logs.functions[fn], 25)}`), { fatal: true });
      return false;
    }, { timeout, interval: 250, message: `la función «${fn}» (Deno; la primera vez descarga supabase-js de npm)`, fatalOnError: true });
    for (const fn of fnNames) await startFunction(fn);
    for (const fn of fnNames) await waitFunction(fn, 180000);

    // 4) Gateway (Kong emulado) + emulador de GoTrue
    pids.gateway = spawnLogged(process.execPath, [path.join(HERE, 'gateway.mjs')], { cwd: runDir, logFile: path.join(logsDir, 'gateway.stdout.log'), env: { PATH: process.env.PATH, STACK_GATEWAY_CONFIG: JSON.stringify({ stackHome: STACK_HOME, port, postgrestPort: restPort, functions: state.ports.functions, jwtSecret: JWT_SECRET, pgUrl, logFile: logs.gateway }) } }).pid; saveState();
    await waitFor(async () => (await fetch(`${url}/_stack/health`)).ok, { timeout: 15000, message: 'el gateway' });
  } catch (e) { await fail(`No arrancó el stack «${name}»: ${e.message}`); }

  const handle = {
    name, url, anonKey: keys.anon, serviceKey: keys.service, jwtSecret: JWT_SECRET, pgUrl, pgPort, runDir, logs, functionsDir, migrationsDir, pids, ports: state.ports, notes,
    async sql(q, params = []) { const r = await getPool().query(q, params); return { rows: r.rows, rowCount: r.rowCount ?? 0 }; },
    async reloadSchema() { await getPool().query(`notify pgrst, 'reload schema'`); await sleep(400); },
    logOffset(which) { const f = which.startsWith('fn:') ? logs.functions[which.slice(3)] : logs[which]; try { return fs.statSync(f).size; } catch { return 0; } },
    readLog(which, from = 0) { const f = which.startsWith('fn:') ? logs.functions[which.slice(3)] : logs[which]; try { return fs.readFileSync(f).subarray(from).toString('utf8'); } catch { return ''; } },
    async restartFunctions(extraEnv = {}) {
      for (const [fn, pid] of Object.entries(pids.functions)) await killPid(pid, 'fn_runner');
      Object.assign(fnEnv, extraEnv); for (const fn of fnNames) await startFunction(fn);
      for (const fn of fnNames) await waitFunction(fn, 120000);
    },
    async stop() {
      if (stopped) return; stopped = true; await pool?.end().catch(() => {}); pool = undefined;
      await stopStackByName(name); process.removeListener('exit', emergency);
    },
    /** Suelta la conexión SQL de este proceso y deja todo en marcha (lo usa `up.mjs`). */
    async release() { await pool?.end().catch(() => {}); pool = undefined; process.removeListener('exit', emergency); },
  };
  return handle;
}
