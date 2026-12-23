// Ejecuta la matriz de partidas simuladas y escribe docs/evidence/sim-1000.{json,md}.
//
//   node scripts/sim/run.ts --games 1000 --seed 1 --out docs/evidence/sim-1000
//   node scripts/sim/run.ts --games 1000 --seed 1 --only 137        (repite una sola partida y muestra su traza)
//   node scripts/sim/run.ts --games 1000 --seed 1 --only 760 --trace 80   (con las últimas 80 jugadas de cada violación)
//   node scripts/sim/run.ts --games 1000 --keep-raw --out /tmp/sim   (guarda también los datos crudos .results.json.gz; luego: --from /tmp/sim.results.json.gz --out ... regenera el informe)
//   node scripts/sim/run.ts --games 200 --levels easy,normal,hard,expert --strict
//   SIM_ENGINE_LABEL="motor original 23974b1" node scripts/sim/run.ts ...   (rotula el informe cuando el motor se copió fuera del repositorio)
//
// Requiere Node ≥ 22.18 (ejecuta TypeScript directamente). No toca la red ni la base de datos.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { cpus } from 'node:os';
import { dirname, resolve } from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

function parse(argv: string[]) {
  const o: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (!a.startsWith('--')) continue; const k = a.slice(2); const v = argv[i + 1]; if (v === undefined || v.startsWith('--')) o[k] = true; else { o[k] = v; i++; } }
  return o;
}
const args = parse(process.argv.slice(2));
const games = Number(args.games ?? 1000); const seed = Number(args.seed ?? 1);
const out = String(args.out ?? 'docs/evidence/sim-1000'); const only = args.only !== undefined ? Number(args.only) : null;
const workers = Math.max(1, Number(args.workers ?? Math.min(2, cpus().length)));
if (typeof args.levels === 'string') process.env.SIM_LEVELS = args.levels;

const here = dirname(fileURLToPath(import.meta.url)); const root = resolve(here, '../..');
/** Huella de los archivos del motor: los resultados valen para esa versión exacta (se calcula antes de cargar el motor y otra vez al terminar). */
const hashEngine = () => { const dir = resolve(root, 'supabase/functions/_shared/engine'); const h = createHash('sha256'); for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts')).sort()) { h.update(f); h.update(readFileSync(resolve(dir, f))); } return h.digest('hex').slice(0, 12); };
const engineHashStart = hashEngine();
const { buildMatrix } = await import('./matrix.ts');
const { simulateGame, LEVELS } = await import('./sim.ts');
const { LEVEL_SOURCE } = await import('./levels.ts');
const { renderMarkdown, buildJson } = await import('./report.ts');
const { auditBots } = await import('./audit.ts');
const Engine = await import('../../supabase/functions/_shared/engine/index.ts');
import type { MatrixEntry } from './matrix.ts';
import type { SimResult } from './types.ts';

const fromFile = typeof args.from === 'string' ? resolve(root, args.from) : null;
if (fromFile) { // volver a generar el informe a partir de resultados guardados (sin simular otra vez)
  const saved = JSON.parse(gunzipSync(readFileSync(fromFile)).toString('utf8')) as { meta: Record<string, unknown>; entries: MatrixEntry[]; results: SimResult[] };
  const meta = { ...saved.meta, audit: auditBots(resolve(root, 'supabase/functions/_shared/engine')) } as unknown as Parameters<typeof renderMarkdown>[2];
  const base = resolve(root, out); mkdirSync(dirname(base), { recursive: true });
  writeFileSync(`${base}.json`, JSON.stringify(buildJson(saved.entries, saved.results, meta), null, 1)); writeFileSync(`${base}.md`, renderMarkdown(saved.entries, saved.results, meta));
  console.log(`Informe regenerado desde ${args.from}: ${out}.md`); process.exit(0);
}
let entries: MatrixEntry[] = buildMatrix(games, seed);
const actorColumn = process.env.SIM_ACTOR_COLUMN === 'text' ? 'text' : 'uuid';
for (const e of entries) e.options.actorColumn = actorColumn;
if (args['no-purity']) for (const e of entries) e.options.purityEvery = 0;
if (typeof args.family === 'string') entries = entries.filter((e) => e.family.startsWith(String(args.family)));
if (only !== null) entries = entries.filter((e) => e.index === only);
if (!entries.length) { console.error('La matriz no tiene partidas con ese filtro.'); process.exit(2); }

const git = (cmd: string) => { try { return execSync(`git ${cmd}`, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };

// ── una sola partida: se juega en este hilo y se muestra con detalle
if (only !== null) {
  const e = entries[0]; const r = simulateGame({ ...e.options, purityEvery: 1, traceSize: Number(args.trace ?? 8) });
  console.log(`Partida ${e.index} · ${e.family} · mapa ${r.options.boardId} · semilla ${r.options.seed}`);
  console.log(JSON.stringify(r.options, null, 1));
  console.log(`Resultado: ${r.outcome} (${r.endReason}) · ${r.stats.steps} transiciones · ${r.stats.rounds} rondas · ${r.wallMs.toFixed(0)} ms`);
  console.log('Estadísticas:', JSON.stringify(r.stats));
  for (const v of r.violations) console.log(`\n[${v.severity}] ${v.code} (paso ${v.step}, turno ${v.turnCount})\n  ${v.message}\n  ${v.snippet ?? ''}`);
  if (!r.violations.length) console.log('Sin violaciones.');
  process.exit(r.violations.some((v) => v.severity === 'error') ? 1 : 0);
}

// ── la matriz completa, repartida entre hilos
const t0 = Date.now(); const results: SimResult[] = new Array(entries.length); let done = 0; let next = 0; let errors = 0; let lastLog = Date.now();
const progress = () => {
  const el = (Date.now() - t0) / 1000; const eta = done ? (el / done) * (entries.length - done) : 0;
  const bad = results.filter((r) => r && (r.outcome === 'stalled' || r.outcome === 'crashed')).length;
  const viol = results.reduce((n, r) => n + (r ? Object.entries(r.violationCounts).filter(([k]) => !k.startsWith('B01') && !k.startsWith('G0')).reduce((a, [, v]) => a + v, 0) : 0), 0);
  process.stderr.write(`\r  ${done}/${entries.length} partidas · ${el.toFixed(0)} s · faltan ~${eta.toFixed(0)} s · bloqueadas ${bad} · violaciones ${viol}   `);
};
await new Promise<void>((resolveAll, rejectAll) => {
  const pool: Worker[] = [];
  const finish = () => { if (done + errors >= entries.length) { for (const w of pool) void w.terminate(); resolveAll(); } };
  const feed = (w: Worker) => { if (next < entries.length) { const e = entries[next]; const slot = next++; w.postMessage({ type: 'job', index: slot, options: e.options }); } };
  for (let i = 0; i < workers; i++) {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { env: process.env });
    w.on('message', (m: { type: string; index?: number; result?: SimResult; message?: string }) => {
      if (m.type === 'ready') feed(w);
      else if (m.type === 'result') { results[m.index!] = m.result!; done++; if (Date.now() - lastLog > 2000) { progress(); lastLog = Date.now(); } finish(); }
      else if (m.type === 'error') { errors++; console.error(`\nLa partida ${entries[m.index!].index} lanzó una excepción en el simulador:\n${m.message}`); finish(); }
    });
    w.on('error', (e) => rejectAll(e));
    pool.push(w);
  }
});
progress(); process.stderr.write('\n');
if (errors) { console.error(`${errors} partida(s) fallaron dentro del simulador (no del motor); no se escribe el informe.`); process.exit(2); }

const wallMs = Date.now() - t0;
const filtered = entries.length !== games;
const dirty = git('status --porcelain -- supabase/functions/_shared/engine').length > 0;
const engineHash = engineHashStart; const engineHashEnd = hashEngine();
if (engineHash !== engineHashEnd) console.error(`AVISO: los archivos del motor cambiaron durante la corrida (${engineHash} → ${engineHashEnd}); el informe lo indica.`);
const hiddenInfoApplicable = (Engine.botStep as (...a: unknown[]) => unknown).length <= 4;
const meta = {
  games: entries.length, seed, commit: process.env.SIM_ENGINE_LABEL || git('rev-parse --short HEAD') || 'desconocido', engineDirty: dirty, engineHash, engineHashEnd, safeTimeout: Engine.applyTimeoutSafe !== undefined, node: process.version, cores: cpus().length, workers, wallMs,
  command: `node scripts/sim/run.ts --games ${games} --seed ${seed}${filtered ? ` --family ${String(args.family)}` : ''} --out ${out}`, levels: LEVELS, levelSource: LEVEL_SOURCE.value,
  date: new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Mexico_City' }).format(new Date()),
  audit: auditBots(resolve(root, 'supabase/functions/_shared/engine')), hiddenInfoApplicable,
};
const outBase = resolve(root, out); mkdirSync(dirname(outBase), { recursive: true });
if (args['keep-raw']) writeFileSync(`${outBase}.results.json.gz`, gzipSync(JSON.stringify({ meta, entries, results }))); // datos crudos (≈400 KB por 1.000 partidas) para regenerar el informe con --from sin volver a simular
writeFileSync(`${outBase}.json`, JSON.stringify(buildJson(entries, results, meta), null, 1));
writeFileSync(`${outBase}.md`, renderMarkdown(entries, results, meta));
const bad = results.filter((r) => r.outcome === 'stalled' || r.outcome === 'crashed').length;
const errs = results.filter((r) => r.violations.some((v) => v.severity === 'error' && !v.code.startsWith('B01'))).length;
console.log(`Listo: ${results.length} partidas en ${(wallMs / 1000).toFixed(1)} s. Bloqueadas/caídas: ${bad}. Con violaciones de gravedad error (sin contar la frontera BD): ${errs}.`);
console.log(`Informe: ${out}.md · datos: ${out}.json`);
if (args.strict && (bad > 0 || errs > 0)) process.exit(1);
