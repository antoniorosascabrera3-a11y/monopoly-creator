#!/usr/bin/env node
// Prueba de humo de extremo a extremo con NAVEGADOR REAL (Chromium/Playwright):
//   navegador → aplicación (Vite) → «Supabase» local (gateway + GoTrue emulado) → Edge Function real (Deno) → PostgREST real → PostgreSQL real.
// Crea una sala por la interfaz, añade bots con clics reales (uno, doble clic y triple clic), inicia la partida y observa si el bot mueve.
//   E2E_TREE=/home/claude/work/baseline node tests/e2e/smoke.mjs        (por defecto: el árbol del commit 23974b1)
//   E2E_TREE=/home/claude/work/imperio E2E_LABEL=corregido node tests/e2e/smoke.mjs
// Sale con código 0 siempre que logre ejecutar el recorrido; el veredicto (bots guardados, versión avanzó…) va en el JSON de evidencia.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startStack, waitFor, REPO } from '../../scripts/stack/stack.mjs';

const tree = path.resolve(process.env.E2E_TREE ?? '/home/claude/work/baseline');
const label = process.env.E2E_LABEL ?? 'baseline';
const outDir = path.resolve(process.env.E2E_OUT ?? path.join(REPO, 'docs/evidence/e2e'));
const shotsDir = path.join(outDir, label); fs.mkdirSync(shotsDir, { recursive: true });
const PW = process.env.PLAYWRIGHT_MODULE ?? '/home/claude/.npm-global/lib/node_modules/playwright';
process.env.PLAYWRIGHT_BROWSERS_PATH ??= '/opt/pw-browsers';
const { chromium } = createRequire(import.meta.url)(PW);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

const report = { label, tree, startedAt: new Date().toISOString(), steps: {}, notes: [] };
let stack; let vite; let browser; let page; const consoleErrors = [];
const stopAll = async () => {
  try { await browser?.close(); } catch { /* ya cerrado */ }
  if (vite?.pid) { try { process.kill(-vite.pid, 'SIGTERM'); } catch { try { process.kill(vite.pid, 'SIGTERM'); } catch { /* ya terminó */ } } }
  await stack?.stop();
};

try {
  // el árbol «baseline» es un worktree sin node_modules: se reutiliza el del proyecto (enlace simbólico ignorado por git)
  if (!fs.existsSync(path.join(tree, 'node_modules'))) {
    const donor = process.env.NODE_MODULES_FROM ?? '/home/claude/work/monopoly-creator/node_modules';
    fs.symlinkSync(donor, path.join(tree, 'node_modules')); report.notes.push(`node_modules enlazado desde ${donor}`);
  }
  stack = await startStack({ name: `e2e-${label}`, functionsDir: path.join(tree, 'supabase/functions'), migrationsDir: path.join(tree, 'supabase/migrations'), env: { SITE_URL: 'https://example.test' } });
  const vitePort = await freePort(); const appUrl = `http://127.0.0.1:${vitePort}`;
  const viteLog = fs.openSync(path.join(stack.runDir, 'logs', 'vite.log'), 'a');
  vite = spawn(process.execPath, [path.join(tree, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], {
    cwd: tree, detached: true, stdio: ['ignore', viteLog, viteLog],
    env: { PATH: process.env.PATH, HOME: process.env.HOME, VITE_SUPABASE_URL: stack.url, VITE_SUPABASE_PUBLISHABLE_KEY: stack.anonKey },
  });
  await waitFor(async () => (await fetch(appUrl)).ok, { timeout: 60000, message: 'el servidor de desarrollo de Vite' });

  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'es-MX', timezoneId: 'America/Mexico_City' });
  // el navegador de la prueba NO sale a Internet (AdSense, YouTube…): solo habla con la aplicación y con el «Supabase» local
  await ctx.route('**/*', (route) => { const h = new URL(route.request().url()).hostname; return h === '127.0.0.1' || h === 'localhost' ? route.continue() : route.abort(); });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
  const apiCalls = []; // todas las llamadas de la aplicación a la Edge Function
  page.on('response', async (res) => {
    const req = res.request(); if (!res.url().endsWith('/functions/v1/api') || req.method() !== 'POST') return;
    let op; try { op = req.postDataJSON()?.op; } catch { op = undefined; }
    let error = null; try { error = (await res.json()).error ?? null; } catch { /* sin cuerpo JSON */ }
    apiCalls.push({ t: Date.now(), op, status: res.status(), error });
  });

  await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^Crear sala/ }).first().click({ timeout: 45000 });
  await page.locator('#n').fill('Anfitrión E2E');
  await page.getByRole('button', { name: 'Crear sala', exact: true }).click();
  await page.getByText('Añadir bot:').waitFor({ timeout: 30000 });
  const code = (await page.locator('.display.text-5xl').first().innerText()).trim();
  const room = (await stack.sql('select id, status from public.rooms where code = $1', [code])).rows[0];
  const botsInDb = async () => (await stack.sql('select bots from public.rooms where id = $1', [room.id])).rows[0].bots;
  const botsInUi = () => page.locator('li', { hasText: 'bot controlado por el servidor' }).count();
  report.steps.createRoom = { code, roomId: room.id };

  // 1) un clic en «Normal»
  await page.getByRole('button', { name: 'Normal', exact: true }).click();
  await waitFor(async () => (await botsInDb()).length >= 1, { timeout: 10000, message: 'el primer bot en la base' }).catch(() => {});
  await sleep(1500);
  report.steps.oneClick = { clicks: 1, botsInDb: (await botsInDb()).length, botsInUi: await botsInUi() };
  await page.screenshot({ path: path.join(shotsDir, '01-sala-con-1-bot.jpg'), type: 'jpeg', quality: 70 });

  // 2) doble clic humano (80 ms entre clics) sobre «Fácil»
  const before2 = (await botsInDb()).length;
  await page.evaluate(async () => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === 'Fácil'); b?.click(); await new Promise((r) => setTimeout(r, 80)); b?.click(); });
  await sleep(4000);
  report.steps.doubleClick = { clicks: 2, botsBefore: before2, botsInDb: (await botsInDb()).length, botsInUi: await botsInUi(), addedByTwoClicks: (await botsInDb()).length - before2 };

  // 3) triple clic simultáneo (Fácil + Normal + Difícil en el mismo instante)
  const before3 = (await botsInDb()).length;
  await page.evaluate(() => { for (const n of ['Fácil', 'Normal', 'Difícil']) [...document.querySelectorAll('button')].find((x) => x.textContent?.trim() === n)?.click(); });
  await sleep(4000);
  const after3 = await botsInDb();
  report.steps.tripleClick = { clicks: 3, botsBefore: before3, botsInDb: after3.length, botsInUi: await botsInUi(), addedByThreeClicks: after3.length - before3, names: after3.map((b) => b.name) };
  await page.screenshot({ path: path.join(shotsDir, '02-sala-tras-triple-clic.jpg'), type: 'jpeg', quality: 70 });
  report.steps.addBotApiCalls = apiCalls.filter((c) => c.op === 'addBot').map((c) => ({ status: c.status, error: c.error }));

  // 4) iniciar la partida desde la interfaz
  const startIdx = apiCalls.length;
  await page.getByRole('button', { name: 'Iniciar partida' }).click();
  await waitFor(async () => (await stack.sql('select status from public.rooms where id = $1', [room.id])).rows[0].status === 'playing', { timeout: 15000, message: 'sala en juego' });
  await page.waitForSelector('text=/Terminar turno|Lanzar dados|turno de|Turno de/i', { timeout: 60000 }).catch(() => report.notes.push('no apareció el texto de turno en 60 s (¿carga lenta del tablero 3D?)'));
  const token = await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.endsWith('-auth-token')) return JSON.parse(localStorage.getItem(k)).access_token; return null; });
  const uid = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub;
  const call = async (body) => { const r = await fetch(`${stack.url}/functions/v1/api`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: stack.anonKey, authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const actorOf = (s) => (s.phase === 'auction' && s.auction ? s.auction.active[s.auction.idx] : s.phase === 'debt' && s.debt ? s.debt.payer : s.players[s.turn]?.id);
  const humanMoves = [];
  let botTurn = null;
  for (let i = 0; i < 40 && !botTurn; i++) { // las jugadas del humano usan la MISMA sesión que el navegador; el aviso de vencimiento lo da el propio navegador
    const gs = (await stack.sql('select state, version from public.game_states where room_id = $1', [room.id])).rows[0]; const s = gs.state; const actor = actorOf(s);
    if (s.phase === 'over') break;
    if (s.players.find((p) => p.id === actor)?.bot) { botTurn = { botId: actor, phase: s.phase, version: gs.version, deadline: s.timer?.deadline ?? null }; break; }
    if (actor !== uid) { await sleep(500); continue; }
    const type = s.phase === 'roll' ? 'roll' : s.phase === 'buy' ? 'decline' : s.phase === 'auction' ? 'pass' : s.phase === 'debt' ? 'payDebt' : 'endTurn';
    const r = await call({ op: 'action', roomId: room.id, actionId: crypto.randomUUID(), action: { type } }); humanMoves.push({ type, status: r.status });
    if (r.status !== 200) break;
  }
  report.steps.humanMoves = humanMoves;
  report.steps.gameStart = { firstTurnIsBot: humanMoves.length === 0 && !!botTurn, botTurn };
  if (botTurn) {
    const t0 = Date.now(); const tickFrom = apiCalls.length;
    await sleep(3000);
    await page.screenshot({ path: path.join(shotsDir, '03-partida-turno-del-bot.jpg'), type: 'jpeg', quality: 70 }); // vista 3D tal como la ve la persona
    await page.getByRole('button', { name: '2D', exact: true }).click({ timeout: 3000 }).catch(() => report.notes.push('no se encontró el botón 2D (el render por software del tablero 3D retrasa los temporizadores del navegador)'));
    const versionNow = async () => (await stack.sql('select version from public.game_states where room_id = $1', [room.id])).rows[0].version;
    // se espera a que el NAVEGADOR avise del vencimiento y el servidor responda (error o avance); como máximo 40 s
    await waitFor(async () => (await versionNow()) > botTurn.version || apiCalls.slice(startIdx).some((c) => c.op === 'tick' && c.status >= 400), { timeout: 40000, interval: 250, message: 'un aviso fallido o un avance' }).catch(() => report.notes.push('en 40 s el navegador no avisó del vencimiento ni la partida avanzó'));
    await sleep(6000); // margen para ver reintentos del navegador
    const gs = (await stack.sql('select version, state from public.game_states where room_id = $1', [room.id])).rows[0];
    const ticks = apiCalls.slice(tickFrom).filter((c) => c.op === 'tick');
    report.steps.botTurnObservation = { observedMs: Date.now() - t0, versionBefore: botTurn.version, versionAfter: gs.version, advanced: gs.version > botTurn.version, stillBotsTurn: actorOf(gs.state) === botTurn.botId, browserTicksInWindow: ticks.length, browserTicksSinceStart: apiCalls.slice(startIdx).filter((c) => c.op === 'tick').map((c) => `${c.status}${c.error ? ' ' + c.error : ''}`) };
  }

  // 5) vista móvil de la sala (diseño): se abre la misma sala con otra sesión de solo lectura no hace falta; basta la captura de la pantalla actual
  await ctx.setOffline(false);
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'es-MX', timezoneId: 'America/Mexico_City' });
  await mobile.route('**/*', (route) => { const h = new URL(route.request().url()).hostname; return h === '127.0.0.1' || h === 'localhost' ? route.continue() : route.abort(); });
  const mp = await mobile.newPage(); await mp.goto(appUrl, { waitUntil: 'domcontentloaded' });
  await mp.getByRole('button', { name: /^Crear sala/ }).first().click({ timeout: 90000 });
  await mp.screenshot({ path: path.join(shotsDir, '04-movil-crear-sala.jpg'), type: 'jpeg', quality: 70 });
  await mobile.close();

  report.consoleErrors = [...new Set(consoleErrors)].map((e) => e.replace(/apikey=[^&\s']*/g, 'apikey=…')).slice(0, 12);
  report.apiCallSummary = apiCalls.reduce((a, c) => { const k = `${c.op} → ${c.status}${c.error ? ' (' + c.error + ')' : ''}`; a[k] = (a[k] ?? 0) + 1; return a; }, {});
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(outDir, `${label}-e2e.json`), JSON.stringify(report, null, 2));
  const st = report.steps; const bo = st.botTurnObservation;
  fs.writeFileSync(path.join(outDir, `${label}-e2e.md`), `# Prueba de humo con navegador real (${label})

Generado por \`tests/e2e/smoke.mjs\` el ${report.finishedAt} sobre el árbol \`${tree}\`. Chromium (Playwright) → aplicación (Vite) → gateway/GoTrue emulados → Edge Function real (Deno) → PostgREST real → PostgreSQL real. El navegador no sale a Internet.

| Paso | Medido |
|---|---|
| Sala creada por la interfaz | código ${st.createRoom.code} |
| 1 clic en «Normal» | bots en la base: ${st.oneClick.botsInDb}; en pantalla: ${st.oneClick.botsInUi} |
| doble clic en «Fácil» (80 ms) | añadidos: ${st.doubleClick.addedByTwoClicks} de 2; base ${st.doubleClick.botsInDb}, pantalla ${st.doubleClick.botsInUi} |
| triple clic simultáneo | añadidos: ${st.tripleClick.addedByThreeClicks} de 3; base ${st.tripleClick.botsInDb}, pantalla ${st.tripleClick.botsInUi} |
| Respuestas de \`addBot\` al navegador | ${st.addBotApiCalls.map((c) => c.status + (c.error ? ' ' + c.error : '')).join(', ')} |
| Partida | primer turno de un bot: ${st.gameStart.firstTurnIsBot}; jugadas del humano antes del turno del bot: ${st.humanMoves.length} |
| Turno del bot (${bo ? bo.observedMs : '–'} ms observados) | ${bo ? `versión ${bo.versionBefore} → ${bo.versionAfter}; avanzó: ${bo.advanced}; sigue siendo su turno: ${bo.stillBotsTurn}; avisos \`tick\` del navegador desde que empezó la partida: ${bo.browserTicksSinceStart.join(', ') || 'ninguno'}` : 'no se llegó al turno del bot'} |

Resumen de llamadas del navegador a la Edge Function: ${Object.entries(report.apiCallSummary).map(([k, v]) => k + ' ×' + v).join(' · ')}

Errores de consola del navegador (únicos): ${report.consoleErrors.map((e) => '\`' + e.replace(/apikey=[^&\s']*/g, 'apikey=…').slice(0, 110) + '\`').join(' · ') || 'ninguno'} (los de WebSocket son Realtime, que este entorno no emula: la aplicación usa su sondeo).

Capturas: \`${label}/\` (sala con 1 bot, sala tras el triple clic, partida en el turno del bot, creación de sala en móvil).
`);
  console.log(JSON.stringify(report, null, 2));
} catch (e) {
  report.error = String(e?.stack ?? e); report.finishedAt = new Date().toISOString();
  try { await page?.screenshot({ path: path.join(shotsDir, 'error.jpg'), type: 'jpeg', quality: 60 }); report.pageText = (await page?.locator('body').innerText({ timeout: 3000 }))?.slice(0, 600); } catch { /* sin página */ }
  report.consoleErrors = [...new Set(consoleErrors)].slice(0, 12);
  try { fs.writeFileSync(path.join(outDir, `${label}-e2e.json`), JSON.stringify(report, null, 2)); } catch { /* sin disco */ }
  console.error(report.error); process.exitCode = 1;
} finally { await stopAll(); }
