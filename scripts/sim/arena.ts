// Liga de niveles de bots: IA contra IA (misma decisión que los bots reales), niveles mezclados de forma equilibrada,
// con intervalos de confianza y un veredicto sobre si la escalera de dificultad está ordenada.
//
//   node scripts/sim/arena.ts --games 600 --seed 1
//   node scripts/sim/arena.ts --games 1000 --players 3-6 --board mixed --levels principiante,normal,dificil,experto,magnate --require-order
//   node scripts/sim/arena.ts --games 300 --max-turns 40 --out docs/evidence/liga
//
// Opciones: --games N (400) · --seed N (1) · --players 4 | 3-6 (4) · --board classic | mixed | <id> (classic) · --max-turns N por jugador (60)
//           --levels a,b,c  (DE MENOR A MAYOR fuerza; si no, el motor: BOT_LEVELS / claves de BOT_THINK_MS) · --workers N (2)
//           --out ruta sin extensión (docs/evidence/liga) · --require-order (código de salida 1 si algún nivel no supera al anterior)
// Requiere Node ≥ 22.18. No toca la red ni la base de datos.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

function parse(argv: string[]) {
  const o: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (!a.startsWith('--')) continue; const k = a.slice(2); const v = argv[i + 1]; if (v === undefined || v.startsWith('--')) o[k] = true; else { o[k] = v; i++; } }
  return o;
}
const args = parse(process.argv.slice(2));
if (typeof args.levels === 'string') process.env.SIM_LEVELS = args.levels; // antes de cargar el simulador (lee la variable al importarse)

const here = dirname(fileURLToPath(import.meta.url)); const root = resolve(here, '../..');
const hashEngine = () => { const dir = resolve(root, 'supabase/functions/_shared/engine'); const h = createHash('sha256'); for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts')).sort()) { h.update(f); h.update(readFileSync(resolve(dir, f))); } return h.digest('hex').slice(0, 12); };
const git = (cmd: string) => { try { return execSync(`git ${cmd}`, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const engineHashStart = hashEngine();

const { LEVELS, BOARD_IDS, playerCap } = await import('./sim.ts');
const { LEVEL_SOURCE } = await import('./levels.ts');
const { Rng, hashSeed } = await import('./rng.ts');
const { buildLeague, renderLeague } = await import('./league.ts');
import type { PlayerSpec, SimOptions, SimResult } from './types.ts';

const games = Number(args.games ?? 400); const seed = Number(args.seed ?? 1);
const maxTurns = Number(args['max-turns'] ?? 60); const workers = Math.max(1, Number(args.workers ?? Math.min(2, cpus().length)));
const pr = String(args.players ?? '4').split('-').map(Number); const pLo = pr[0]; const pHi = pr.length > 1 ? pr[1] : pr[0];
const boardArg = String(args.board ?? 'classic'); const out = String(args.out ?? 'docs/evidence/liga');
if (!Number.isInteger(games) || games < 1 || !Number.isInteger(pLo) || pLo < 2 || pHi < pLo) { console.error('Argumentos no válidos: --games ≥ 1 y --players entre 2 y el máximo del mapa (ej. 4 o 3-6).'); process.exit(2); }
if (boardArg !== 'mixed' && !BOARD_IDS.includes(boardArg)) { console.error(`Mapa desconocido: ${boardArg}. Usa classic, mixed o uno de: ${BOARD_IDS.join(', ')}`); process.exit(2); }

// ── las partidas: niveles repartidos de forma equilibrada (todos los niveles aparecen por igual a la larga) y orden de salida al azar
const entries: Array<{ index: number; options: SimOptions }> = [];
for (let i = 0; i < games; i++) {
  const rng = new Rng(hashSeed(seed, 'liga-entrada', i));
  const boardId = boardArg === 'mixed' ? BOARD_IDS[i % BOARD_IDS.length] : boardArg;
  const n = Math.min(playerCap(boardId), pLo + rng.int(pHi - pLo + 1));
  const seats: string[] = rng.shuffle(LEVELS).slice(0, n);
  while (seats.length < n) seats.push(rng.pick(LEVELS));
  const players: PlayerSpec[] = rng.shuffle(seats).map((level) => ({ kind: 'bot' as const, level }));
  entries.push({ index: i, options: { seed: hashSeed(seed, i), boardId, driver: 'direct', players, maxRounds: 250, purityEvery: 0, hiddenInfo: false, rules: { maxTurns, botReplace: false }, family: 'liga' } });
}

// ── repartir entre hilos
const t0 = Date.now(); const results: SimResult[] = new Array(entries.length); let done = 0; let next = 0; let failed = 0; let lastLog = Date.now();
const progress = () => { const el = (Date.now() - t0) / 1000; process.stderr.write(`\r  ${done}/${entries.length} partidas · ${el.toFixed(0)} s · faltan ~${(done ? (el / done) * (entries.length - done) : 0).toFixed(0)} s   `); };
await new Promise<void>((resolveAll, rejectAll) => {
  const pool: Worker[] = [];
  const finish = () => { if (done + failed >= entries.length) { for (const w of pool) void w.terminate(); resolveAll(); } };
  const feed = (w: Worker) => { if (next < entries.length) { const slot = next++; w.postMessage({ type: 'job', index: slot, options: entries[slot].options }); } };
  for (let i = 0; i < workers; i++) {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { env: process.env });
    w.on('message', (m: { type: string; index?: number; result?: SimResult; message?: string }) => {
      if (m.type === 'ready') feed(w);
      else if (m.type === 'result') { results[m.index!] = m.result!; done++; if (Date.now() - lastLog > 2000) { progress(); lastLog = Date.now(); } finish(); }
      else if (m.type === 'error') { failed++; console.error(`\nLa partida ${m.index} lanzó una excepción en el simulador:\n${m.message}`); finish(); }
    });
    w.on('error', (e) => rejectAll(e));
    pool.push(w);
  }
});
progress(); process.stderr.write('\n');
if (failed) { console.error(`${failed} partida(s) fallaron dentro del simulador; no se escribe el informe.`); process.exit(2); }

const wallMs = Date.now() - t0; const engineHashEnd = hashEngine();
if (engineHashStart !== engineHashEnd) console.error(`AVISO: los archivos del motor cambiaron durante la corrida (${engineHashStart} → ${engineHashEnd}).`);
const league = buildLeague(results, LEVELS, 2000, seed);
const errorCodes: Record<string, number> = {}; let errorGames = 0;
for (const r of results) { const e = r.violations.filter((v) => v.severity === 'error'); if (e.length) { errorGames++; for (const v of e) errorCodes[v.code] = (errorCodes[v.code] ?? 0) + 1; } }
const dirty = git('status --porcelain -- supabase/functions/_shared/engine').length > 0;
const command = `node scripts/sim/arena.ts --games ${games} --seed ${seed} --players ${pLo === pHi ? pLo : `${pLo}-${pHi}`} --board ${boardArg} --max-turns ${maxTurns}${typeof args.levels === 'string' ? ` --levels ${String(args.levels)}` : ''}`;
const meta = {
  command, date: new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Mexico_City' }).format(new Date()), engineHash: engineHashStart,
  commit: `${process.env.SIM_ENGINE_LABEL || git('rev-parse --short HEAD') || 'desconocido'}${dirty ? ' + cambios sin confirmar' : ''}`, players: pLo === pHi ? String(pLo) : `${pLo} a ${pHi}`, board: boardArg, maxTurns, wallMs, errorGames, errorCodes, levelSource: LEVEL_SOURCE.value,
};
const base = resolve(root, out); mkdirSync(dirname(base), { recursive: true });
writeFileSync(`${base}.json`, JSON.stringify({ meta, league }, null, 1)); writeFileSync(`${base}.md`, renderLeague(league, meta));
console.log(`Liga lista: ${league.games} partidas en ${(wallMs / 1000).toFixed(0)} s · partidas con violaciones error: ${errorGames} · escalera ordenada: ${league.ordered ? 'sí' : 'NO'}`);
for (const r of league.levels) console.log(`  ${r.level.padEnd(12)} patrimonio relativo ${r.relWorth.toFixed(2)} (${r.relLo.toFixed(2)}–${r.relHi.toFixed(2)}) · victorias ${r.wins}/${r.expectedWins.toFixed(1)} esperadas · eliminados ${(r.eliminated * 100).toFixed(0)} %`);
console.log(`Informe: ${out}.md`);
if (errorGames > 0 || (args['require-order'] && !league.ordered)) process.exit(1);
