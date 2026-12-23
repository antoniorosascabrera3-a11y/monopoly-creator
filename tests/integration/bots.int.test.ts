// BOTS — código CORREGIDO contra el stack REAL (PostgreSQL 17 + PostgREST + Edge Function `api` en Deno).
// Son los mismos escenarios que reproducen los fallos en la línea base (bots_baseline.int.test.ts, commit 23974b1), con la expectativa contraria,
// más lo nuevo: idempotencia, relleno/limpieza de bots, cambio de nivel sin recrear, ejecución programada sin navegador, recuperación de
// estados atascados, cierre de partidas abandonadas y una persona contra 7 bots.
//   TONOPOLY_INT=1 WRITE_EVIDENCE=1 npx vitest run --config vitest.int.config.ts tests/integration/bots.int.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { INT_ENABLED, REPO_DIR, bootStack, type StackHandle } from './helpers/stack';
import { fence, lines, versions, writeEvidence } from './helpers/evidence';
import * as S from './scenarios/bots';
import * as A from './scenarios/bots_after';

const R: Record<string, any> = {};
let stack: StackHandle; let ver: Awaited<ReturnType<typeof versions>>;
const CRON_SECRET = `prueba-${randomUUID()}`; // secreto de PRUEBA, generado en cada ejecución; nunca se escribe en la evidencia
const ctx = () => ({ stack });
const KEYS = ['a', 'b', 'b2', 'c', 'd', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'q0', 'q1', 'r', 's'];

/** Las filas del resumen de la línea base (tal como las generó su propia ejecución). */
function baselineRows(): Record<string, string> {
  try {
    const out: Record<string, string> = {};
    for (const l of readFileSync(`${REPO_DIR}/docs/evidence/baseline-bots.md`, 'utf8').split('\n')) { const m = /^\| ([a-i])\) [^|]*\| (.*) \|$/.exec(l); if (m) out[m[1]] = m[2]; }
    return out;
  } catch { return {}; }
}

function render(): string {
  const { a, b, b2, c, d, g, h, i, j, k, l, m, n, o, p, q, r, s: perm } = R; const base = baselineRows();
  const hist = (x: Record<string, number>) => Object.entries(x).map(([kk, v]) => `${kk}: ${v}`).join(' · ');
  const cell = (s?: string) => (s ?? 'ver baseline-bots.md').replace(/\*\*/g, '');
  return `# Evidencia «después» — bots (código corregido)

Generado automáticamente por \`tests/integration/bots.int.test.ts\` el ${new Date().toISOString()} (UTC). Todos los números salen de la ejecución; nada está escrito a mano ni estimado. La columna «Antes» se copia del resumen que generó la línea base (\`baseline-bots.md\`).

**Entorno (reales):** ${ver.postgres} · ${ver.postgrest} · ${ver.deno} ejecutando la Edge Function \`api\` de este árbol, con \`supabase-js@2\`, y TODAS las migraciones SQL del repositorio (incluida \`20261226000000_bots_reliability.sql\`) aplicadas en orden.
**Emulados (no son Supabase):** GoTrue, Kong y Realtime; \`pg_cron\`/\`pg_net\`/Vault no existen en este entorno: la ejecución programada se prueba llamando a la Edge Function con el secreto, exactamente como lo haría \`pg_net\`. Ver \`scripts/stack/README.md\`.
**Cómo repetirlo:** \`bash scripts/stack/install.sh\` y \`TONOPOLY_INT=1 WRITE_EVIDENCE=1 npx vitest run --config vitest.int.config.ts tests/integration/bots.int.test.ts\`.

## Resumen: antes → después

| Escenario | Antes (línea base, commit 23974b1) | Después (este código) |
|---|---|---|
| a) 7 bots uno tras otro | ${cell(base.a)} | ${a.steps.filter((s: any) => s.status === 200).length}/7 respuestas 200; guardados ${a.bots.length}; el octavo: HTTP ${a.overCapacity.status} «${a.overCapacity.body.error}»; fichas/colores/nombres repetidos: ${a.duplicates.tokens.length + a.duplicates.colors.length + a.duplicates.names.length} |
| b) ${b.parallel} altas simultáneas × ${b.rounds.length} rondas | ${cell(base.b)} | ${b.totals.okResponses}/${b.totals.requested} ok y **${b.totals.stored} guardados (${b.totals.lost} perdidos)**; rondas con repetidos: ${b.totals.roundsWithDuplicates} |
| b2) ${b2.parallel} altas simultáneas con solo ${b2.accepted} lugares | (no medido antes: la capacidad no se validaba en el servidor) | aceptadas ${b2.accepted}, rechazadas ${b2.rejected.length} (${[...new Set(b2.rejected.map((r: any) => `HTTP ${r.status} «${r.error}»`))].join(', ')}); guardados ${b2.stored}; repetidos: ${b2.duplicates.tokens.length + b2.duplicates.colors.length + b2.duplicates.names.length} |
| c) quitar + añadir a la vez × ${c.rounds.length} | ${cell(base.c)} | ${hist(c.histogram)} → **${c.wrong}/${c.rounds.length} incorrectas** |
| d) reclamar ficha de un bot + añadir a la vez × ${d.rounds.length} | ${cell(base.d)} | ${hist(d.histogram)} → **${d.wrong}/${d.rounds.length} incorrectas** |
| g) falla la escritura de \`rooms.bots\` | ${cell(base.g)} | HTTP ${g.status} «${g.body.error}»; bots guardados: **${g.storedBots}**; registrado en \`server_log\`: ${g.logged} |
| h) falla \`rooms.status = 'playing'\` al empezar | ${cell(base.h)} | HTTP ${h.first.status} «${h.first.body.error}»; sala en «${h.roomStatus}», partida a medias creada: **${h.hasGameState}**; reintentar → HTTP ${h.retryAfterRepair.status}, sala «${h.roomStatusAfterRetry}» |
| e) 1 humano + 1 bot: el servidor mueve al bot | ${cell(base.e)} | **la versión avanzó ${i.versionBefore} → ${i.versionAfter}** con un solo aviso \`tick\` (HTTP ${i.ticks[0]?.status}, ${i.newRows.length} jugadas registradas) |
| f) ${j.humans} avisos de vencimiento a la vez × ${j.rounds.length} | ${cell(base.f)} | ${hist(j.histogram)} → **${j.inconsistent}/${j.rounds.length} inconsistentes**, errores HTTP: ${j.errors} |
| i) control: vencimiento de una persona | ${cell(base.i)} | HTTP ${k.status}, versión ${k.versionBefore} → ${k.versionAfter}, historial: ${k.rows.length} fila (${k.rows[0]?.actor_type}, sin cuenta atribuida: ${k.rows[0]?.user_id === null}) |

## Pruebas nuevas

| Escenario | Resultado medido |
|---|---|
| idempotencia: 3 altas simultáneas + 1 reintento con el mismo \`reqId\` | ${m_(R.q0)} |
| rellenar / cambiar nivel / quitar todos | ${m_(R.q1)} |
| **una persona contra 7 bots** durante ${Math.round(l.elapsedMs / 1000)} s | versión ${l.version}, ${l.historyRows} jugadas registradas (${hist(l.byActorType)}); avisos \`tick\`: ${l.tickCalls}, fallidos ${l.tickFailures}; **jugaron ${l.botsThatPlayed}/7 bots**; historial consecutivo: ${l.contiguous.ok}; errores en \`server_log\`: ${l.serverLog.filter((x: any) => x.level === 'error').length}; turnos de rescate: ${l.serverLog.filter((x: any) => /acción segura|reparó|corrigió/.test(x.message)).length} |
| **ejecución programada sin ningún navegador** | dentro de los 8 s de margen: versión ${m.versionBefore} → ${m.versionDuringGrace} (no interviene); pasado el margen: **${m.versionBefore} → ${m.versionAfter}** en ${m.cron.ms} ms (${m.newRows.length} jugadas: ${[...new Set(m.newRows.map((r: any) => r.actor_type))].join(', ')}); secreto equivocado → HTTP ${m.wrongSecret.status}; sin secreto → HTTP ${m.noHeader.status} |
| estado ya atascado («subasta» sin subasta) | fase ${n.stuckPhase} sin subasta → un \`tick\` (HTTP ${n.tick.status}) → versión ${n.versionBefore} → ${n.versionAfter}, fase **${n.phaseAfter}**; segundo \`tick\` HTTP ${n.secondTick.status} |
| partida terminada con bots | salir de la partida: HTTP ${o.leave.status}; sala «${o.roomStatus}», fase «${o.phase}»; resultados: ${JSON.stringify(o.matchResults)}; saldos del jugador sin cambios: ${JSON.stringify(o.profileBefore) === JSON.stringify(o.profileAfter)} |
| las funciones internas NO se llaman desde el navegador | ${perm.privileges.length} funciones revisadas (anon: ${perm.privileges.filter((x: any) => x.anon).length} con permiso, sesión de persona: ${perm.privileges.filter((x: any) => x.authenticated).map((x: any) => x.name).join(', ')}); llamar a \`lobby_add_bot\` por la API con la sesión de otra persona → HTTP ${perm.deniedCalls.otherUser.status}, con la del propio anfitrión → HTTP ${perm.deniedCalls.host.status}, sin sesión → HTTP ${perm.deniedCalls.anon.status}; bots tras los intentos: ${perm.botsAfterDenied}; con la clave de servicio la misma llamada → HTTP ${perm.serviceCall.status} (bots: ${perm.botsAfterService}); \`server_log\` leído por una persona → HTTP ${perm.serverLogStatus} |
| partida **válida** de 2 personas + 2 bots que termina | sala «${r.roomStatus}», fase «${r.phase}»; resultado ${JSON.stringify(r.matchResults)}; jugadores del resumen: ${r.summaryPlayers.length} (${r.summaryPlayers.filter((x: any) => x.bot).length} bots, sin ningún id de bot en columnas de cuenta); partidas jugadas +${r.gamesDelta.host} y +${r.gamesDelta.guest} (solo personas); errores en \`server_log\`: ${r.serverLog.filter((x: any) => x.level === 'error').length} |
| partida abandonada (45 min sin humanos) | con actividad: se mantiene «${p.stillPlayingWithActivity}»; abandonada: cerradas ${p.cron.reaped} → sala «${p.roomStatus}», resultado ${JSON.stringify(p.matchResults)}; sin premios (saldos iguales): ${JSON.stringify(p.profileBefore) === JSON.stringify(p.profileAfter)}; segunda ejecución: ${p.secondCron.reaped} |
| un intruso no puede mover ni añadir bots | tick HTTP ${q.tick.status} «${q.tick.error}» · addBot HTTP ${q.addBot.status} «${q.addBot.error}» · action HTTP ${q.action.status} «${q.action.error}» |

## Detalle por escenario

**e) bot que juega gracias a \`tick\`** (la versión pasa de ${i.versionBefore} a ${i.versionAfter}; filas nuevas del historial, sin cuenta humana atribuida):
${fence(i.newRows.map((r: any) => ({ version: r.version, actor_type: r.actor_type, actor_id: r.actor_id, user_id: r.user_id, tipo: r.type })))}
Avisos:
${fence(i.ticks)}
Errores de PostgreSQL durante el escenario (debe estar vacío):
${lines(i.pgErrors)}

**f) varios navegadores avisan a la vez:** ${hist(j.histogram)}

**g) fallo real de PostgreSQL al añadir un bot:**
${lines((g.pgErrors ?? []).slice(0, 2).map((x: string) => x.slice(0, 220)))}
\`server_log\`: ${fence(g.serverLog)}

**h) fallo al cambiar el estado de la sala:**
${fence(h)}

**l) una persona contra 7 bots:**
${fence({ roster: l.roster, version: l.version, phase: l.phase, round: l.round, humanMoves: l.humanMoves, humanRejected: l.humanRejected, tickCalls: l.tickCalls, tickSteps: l.tickSteps, maxTickMs: l.maxTickMs, historyRows: l.historyRows, byActorType: l.byActorType, perBot: l.perBot, contiguous: l.contiguous, serverLog: l.serverLog, pgErrors: l.pgErrors })}

**m) ejecución programada:**
${fence(m)}

**n) estado atascado:**
${fence(n)}

**o) partida terminada:**
${fence(o)}

**p) partida abandonada:**
${fence(p)}

## Lo que NO se pudo comprobar aquí
- Supabase real (latencias, arranques en frío, límites de conexiones, Realtime): no hay acceso a su red. PostgreSQL, PostgREST y Deno son reales; GoTrue, Kong y Realtime están emulados.
- \`pg_cron\`, \`pg_net\` y Vault: la planificación de 30 s se documenta en \`docs/BOTS.md\` con las fuentes de Supabase; aquí se probó lo que ocurre CUANDO se invoca (el mismo código que ejecuta \`pg_net\`).
- Con latencias de producción las carreras de los escenarios b, c, d y f son más probables, no menos; la corrección no depende del tiempo: usa bloqueo de fila y versión comprobada en la base.
`;
}
function m_(x: any) { return x ? x : '—'; }

describe.skipIf(!INT_ENABLED)('BOTS corregidos — stack real (PostgreSQL + PostgREST + Edge Functions)', () => {
  beforeAll(async () => { stack = await bootStack(REPO_DIR, { name: 'after', env: { SITE_URL: 'https://example.test', CRON_SECRET } }); ver = await versions(stack); });
  afterAll(async () => {
    if (process.env.RAW_OUT) writeFileSync(process.env.RAW_OUT, JSON.stringify(R, null, 2));
    if (process.env.WRITE_EVIDENCE === '1' && KEYS.every((k) => R[k])) writeEvidence(`${REPO_DIR}/docs/evidence/after-bots.md`, render());
    await stack?.stop();
  });

  it('a) añadir 7 bots uno tras otro; el octavo se rechaza; ninguna ficha, color ni nombre repetido', async () => {
    R.a = await S.sequentialAddBots(ctx());
    expect(R.a.steps.every((s: any) => s.status === 200 && s.body.ok === true)).toBe(true);
    expect(R.a.steps.map((s: any) => s.storedBots)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(R.a.bots).toHaveLength(7);
    expect(R.a.overCapacity.status).toBe(400); expect(R.a.overCapacity.body.error).toMatch(/llena/i);
    expect(R.a.duplicates).toEqual({ tokens: [], colors: [], names: [] });
  });

  it('b) 4 altas simultáneas × 12 rondas: NO se pierde ningún bot ni se repite nada', async () => {
    R.b = await S.concurrentAddBots(ctx(), { rounds: 12, parallel: 4 });
    expect(R.b.totals.okResponses).toBe(R.b.totals.requested);
    expect(R.b.totals.stored).toBe(R.b.totals.requested); expect(R.b.totals.lost).toBe(0);
    expect(R.b.totals.roundsWithDuplicates).toBe(0);
  });

  it('b2) la capacidad se valida en el servidor: 10 altas simultáneas con 7 lugares → 7 aceptadas, 3 rechazadas', async () => {
    R.b2 = await A.capacityStorm(ctx(), { parallel: 10 });
    expect(R.b2.accepted).toBe(7); expect(R.b2.stored).toBe(7);
    expect(R.b2.rejected).toHaveLength(3); expect(R.b2.rejected.every((r: any) => r.status === 400 && /llena/i.test(r.error))).toBe(true);
    expect(R.b2.duplicates).toEqual({ tokens: [], colors: [], names: [] });
  });

  it('c) quitar un bot y añadir otro a la vez: siempre el resultado correcto', async () => {
    R.c = await S.removeAddRace(ctx(), { rounds: 15 });
    expect(R.c.wrong).toBe(0); expect(R.c.histogram).toEqual({ correcto: 15 });
  });

  it('d) reclamar la ficha de un bot mientras se añade otro: 2 bots y ninguna pieza repetida', async () => {
    R.d = await S.pieceClaimVsAddBot(ctx(), { rounds: 15 });
    expect(R.d.wrong).toBe(0); expect(R.d.histogram).toEqual({ correcto: 15 });
  });

  it('q0) idempotencia: el mismo reqId (reintento del navegador) no crea otro bot', async () => {
    const x = await A.reqIdempotency(ctx());
    expect(x.statuses).toEqual([200, 200, 200, 200]); expect(new Set(x.botIds).size).toBe(1);
    expect(x.storedSameReq).toBe(1); expect(x.otherStatus).toBe(200); expect(x.storedAfterOther).toBe(2); // otro reqId = otra alta real
    R.q0 = `4 llamadas con el mismo \`reqId\` → ${x.storedSameReq} bot (mismo id: ${new Set(x.botIds).size === 1}); otro \`reqId\` → un segundo bot (HTTP ${x.otherStatus}, ${x.storedAfterOther} en total)`;
  });

  it('q1) rellenar con bots, cambiar el nivel sin recrear el bot, quitar todos; solo el anfitrión', async () => {
    const x = await A.fillSetClear(ctx());
    expect(x.fill.status).toBe(200); expect(x.fill.added).toBe(6); expect(x.fill.stored).toBe(6); expect(x.fill.maxPlayers).toBe(8);
    expect(x.noRoomLeft.status).toBe(400);
    expect(x.setBot.status).toBe(200); expect(x.setBot.after.level).toBe('easy'); expect(x.setBot.before.level).toBe('hard');
    expect(x.setBot.after).toMatchObject({ id: x.setBot.before.id, token: x.setBot.before.token, color: x.setBot.before.color }); expect(x.setBot.after.name).toMatch(/\(fácil\)$/); expect(x.setBot.sameCount).toBe(true);
    expect(x.onlyHostCanAdd.status).toBe(403);
    expect(x.clear.status).toBe(200); expect(x.clear.stored).toBe(0); expect(x.clear.humansKept).toBe(2);
    expect(x.fillThree.status).toBe(200); expect(x.fillThree.added).toBe(3); expect(x.fillThree.stored).toBe(3);
    expect(x.duplicates).toEqual({ tokens: [], colors: [], names: [] });
    R.q1 = `rellenar con nivel «difícil»: +${x.fill.added} (sala de ${x.fill.maxPlayers}); lugar libre → HTTP ${x.noRoomLeft.status}; \`setBot\` difícil → fácil conservando id, ficha y color; solo el anfitrión (HTTP ${x.onlyHostCanAdd.status} a otra persona); quitar todos → ${x.clear.stored} bots y ${x.clear.humansKept} personas siguen; rellenar 3 → ${x.fillThree.stored}`;
  });

  it('g) si PostgreSQL falla al añadir un bot, la API lo dice (no «ok»), no guarda nada y lo registra', async () => {
    R.g = await S.addBotWhileWritesFail(ctx());
    expect(R.g.status).toBe(503); expect(R.g.body.ok).toBeUndefined(); expect(R.g.body.error).toMatch(/No se pudo añadir el bot/); expect(R.g.storedBots).toBe(0);
    expect(R.g.pgErrors.join('\n')).toMatch(/fallo de escritura inyectado/);
    const log = (await stack.sql<{ level: string; op: string; message: string }>(`select level, op, message from public.server_log where op = 'addBot' order by at desc limit 3`)).rows;
    R.g.serverLog = log; R.g.logged = log.length > 0 && log[0].level === 'error';
    expect(R.g.logged).toBe(true);
  });

  it('h) si falla el cambio de estado al empezar, NO queda una partida a medias y se puede reintentar', async () => {
    R.h = await S.startWhileStatusWriteFails(ctx());
    expect(R.h.first.status).toBe(503); expect(R.h.first.body.error).toMatch(/No se pudo iniciar/);
    expect(R.h.roomStatus).toBe('lobby'); expect(R.h.hasGameState).toBe(false);
    expect(R.h.retryAfterRepair.status).toBe(200); expect(R.h.roomStatusAfterRetry).toBe('playing');
  });

  it('e) un humano contra un bot: UN solo aviso `tick` hace jugar al bot, se registra como «bot» y no hay errores de PostgreSQL', async () => {
    R.i = await A.botTurnAfter(ctx(), { level: 'normal', ticks: 3 });
    expect(R.i.reached).toBe(true); expect(R.i.advanced).toBe(true); expect(R.i.versionAfter).toBeGreaterThan(R.i.versionBefore);
    expect(R.i.ticks.every((t: any) => t.status === 200)).toBe(true);
    expect(R.i.newRows.length).toBe(R.i.versionAfter - R.i.versionBefore); expect(R.i.rowsContiguous.ok).toBe(true);
    const botRows = R.i.newRows.filter((r: any) => r.actor_type === 'bot');
    expect(botRows.length).toBeGreaterThan(0);
    expect(botRows.every((r: any) => r.user_id === null && r.actor_id === R.i.botId)).toBe(true);
    expect(R.i.newRows.every((r: any) => r.actor_type === 'bot' || r.actor_type === 'system')).toBe(true);
    expect(R.i.pgErrors.join('\n')).not.toMatch(/invalid input syntax/);
  }, 120_000);

  it('f) varios navegadores avisan del vencimiento a la vez: el estado avanza UNA vez y el historial coincide', async () => {
    R.j = await A.concurrentTicksAfter(ctx(), { rounds: 10, humans: 3 });
    expect(R.j.errors).toBe(0); expect(R.j.inconsistent).toBe(0); expect(R.j.histogram).toEqual({ 'estado +1, filas de historial = 1': 10 });
  });

  it('i) control: el vencimiento de una persona se registra como «system» sin atribuirlo a su cuenta', async () => {
    R.k = await A.humanTimeoutAfter(ctx());
    expect(R.k.status).toBe(200); expect(R.k.versionAfter).toBe(R.k.versionBefore + 1); expect(R.k.rows).toHaveLength(1);
    expect(R.k.rows[0]).toMatchObject({ actor_type: 'system', user_id: null, for: R.k.idleId, timeout: 'true' }); expect(R.k.idleCountNow).toBe(1);
  });

  it('l) UNA persona contra 7 bots: la partida avanza sola, jugaron los 7 bots, historial consecutivo y sin errores', async () => {
    R.l = await A.humanVsSevenBots(ctx(), { ms: 80_000 });
    expect(R.l.tickFailures).toBe(0); expect(R.l.version).toBeGreaterThanOrEqual(20); expect(R.l.tickSteps).toBeGreaterThanOrEqual(15); // ritmo natural de los bots: ~1 jugada cada 3 s
    expect(R.l.botsThatPlayed).toBe(7); expect(R.l.allBotIdsKnown).toBe(true); expect(R.l.botRowsWithAccount).toBe(0);
    expect(R.l.contiguous.ok).toBe(true); expect(R.l.contiguous.min).toBe(1); expect(R.l.historyRows).toBe(R.l.version); // una fila de historial por cada versión de la partida
    expect(R.l.serverLog.filter((x: any) => x.level === 'error')).toEqual([]);
    expect(R.l.serverLog.filter((x: any) => /acción segura|reparó|corrigió/.test(x.message))).toEqual([]); // ningún turno necesitó el rescate
    expect(R.l.pgErrors.join('\n')).not.toMatch(/invalid input syntax/);
    expect(R.l.humanRejected).toBe(0);
  }, 180_000);

  it('m) sin ningún navegador: la ejecución programada (pg_cron → Edge Function) mueve a los bots; el secreto es obligatorio', async () => {
    R.m = await A.cronWithoutBrowser(ctx(), CRON_SECRET);
    expect(R.m.reached).toBe(true);
    expect(R.m.versionDuringGrace).toBe(R.m.versionBefore); // dentro de los 8 s de margen deja que lo haga el navegador
    expect(R.m.early.status).toBe(200);
    expect(R.m.cron.status).toBe(200); expect(R.m.cron.body.rooms).toBeGreaterThanOrEqual(1); expect(R.m.cron.body.steps).toBeGreaterThanOrEqual(1);
    expect(R.m.advanced).toBe(true); expect(R.m.versionAfter).toBeGreaterThan(R.m.versionBefore);
    expect(R.m.newRows.length).toBeGreaterThan(0); expect(R.m.newRows.every((r: any) => (r.actor_type === 'bot' || r.actor_type === 'system') && r.user_id === null)).toBe(true);
    expect(R.m.contiguous.ok).toBe(true);
    expect(R.m.wrongSecret.status).toBe(401); expect(R.m.noHeader.status).toBe(401);
    expect(R.m.cron.ms).toBeLessThan(45_000);
  }, 180_000);

  it('n) una partida que ya quedó atascada («subasta» sin subasta) se repara sola con el siguiente aviso', async () => {
    R.n = await A.stuckAuctionRepair(ctx());
    expect(R.n.stuckPhase).toBe('auction'); expect(R.n.stuckHasAuction).toBe(false);
    expect(R.n.tick.status).toBe(200); expect(R.n.versionAfter).toBe(R.n.versionBefore + 1); expect(R.n.phaseAfter).not.toBe('auction');
    expect(R.n.serverLog.some((x: any) => x.level === 'warn' && /acción segura|estado reparado|inconsistente/.test(x.message))).toBe(true);
    expect(R.n.secondTick.status).toBe(200);
  });

  it('o) una partida contra bots que termina no rompe resultados ni saldos (los bots no son cuentas)', async () => {
    R.o = await A.resignEndsVsBots(ctx());
    expect(R.o.leave.status).toBe(200); expect(R.o.roomStatus).toBe('finished'); expect(R.o.phase).toBe('over');
    expect(R.o.matchResults).toEqual([{ valid: false, winner: null, ranked: false }]);
    expect(R.o.profileBefore).not.toBeNull(); expect(JSON.stringify(R.o.profileAfter)).toBe(JSON.stringify(R.o.profileBefore)); // el perfil existe y no cambió ni un campo (monedas, XP, rating, diamantes…)
    expect(R.o.serverLog.filter((x: any) => x.level === 'error')).toEqual([]);
    expect(R.o.tickAfterOver.status).toBe(200);
  });

  it('r) una partida VÁLIDA con 2 personas y 2 bots que termina guarda estadísticas solo de las personas y no rompe nada', async () => {
    R.r = await A.validMatchWithBots(ctx());
    expect(R.r.leaves).toEqual([200, 200]); expect(R.r.roomStatus).toBe('finished'); expect(R.r.phase).toBe('over');
    expect(R.r.matchResults).toEqual([{ valid: true, winner: null, ranked: false }]); expect(R.r.humansInSummary).toBe(2);
    expect(R.r.summaryPlayers).toHaveLength(4); expect(R.r.summaryPlayers.filter((x: any) => x.bot)).toHaveLength(2);
    expect(R.r.gamesDelta).toEqual({ host: 1, guest: 1 }); // `apply_match_result` solo se llama para las personas
    expect(R.r.balances.after.host.diamonds).toBe(R.r.balances.before.host.diamonds); expect(R.r.balances.after.guest.rating).toBe(R.r.balances.before.guest.rating); // abandonaron: sin premios ni cambio de rango
    expect(R.r.serverLog.filter((x: any) => x.level === 'error')).toEqual([]);
  });

  it('p) una partida abandonada (sin humanos 45 min) la cierra el servidor, sin premios, y solo una vez', async () => {
    R.p = await A.reaper(ctx(), CRON_SECRET);
    expect(R.p.stillPlayingWithActivity).toBe('playing'); expect(R.p.freshCron.reaped).toBe(0);
    expect(R.p.cron.status).toBe(200); expect(R.p.cron.reaped).toBeGreaterThanOrEqual(1); expect(R.p.roomStatus).toBe('finished'); expect(R.p.phase).toBe('over');
    expect(R.p.matchResults).toEqual([{ valid: false, winner: null, reaped: true }]);
    expect(R.p.profileBefore).not.toBeNull(); expect(JSON.stringify(R.p.profileAfter)).toBe(JSON.stringify(R.p.profileBefore));
    expect(R.p.secondCron.reaped).toBe(0);
  });

  it('s) las funciones internas de la base solo las ejecuta el servidor: una persona no puede añadir bots, guardar jugadas ni leer la bitácora por la API', async () => {
    R.s = await A.rpcPermissions(ctx());
    expect(R.s.privileges.map((x: any) => x.name)).toEqual([...new Set(R.s.privileges.map((x: any) => x.name))].sort()); expect(R.s.privileges.length).toBeGreaterThanOrEqual(16);
    for (const f of R.s.privileges) { expect(f.anon, f.name).toBe(false); expect(f.service_role, f.name).toBe(true); expect(f.authenticated, f.name).toBe(f.name === 'touch_room'); }
    for (const c of Object.values(R.s.deniedCalls) as any[]) expect([401, 403, 404]).toContain(c.status);
    expect(R.s.botsAfterDenied).toBe(0); expect(R.s.serviceCall.status).toBe(200); expect(R.s.botsAfterService).toBe(1); // los mismos argumentos con la clave de servicio sí funcionan: la diferencia es el permiso
    expect(R.s.heartbeat.outsiderStatus).toBeLessThan(300); expect(R.s.heartbeat.seenAfterOutsider).toBe(R.s.heartbeat.seenBefore); // el latido de alguien que no está en la sala no marca a nadie
    expect(R.s.heartbeat.hostStatus).toBeLessThan(300); expect(R.s.heartbeat.seenAfterHost).toBe(R.s.heartbeat.seenBefore + 1); // el del anfitrión marca solo su propia fila
    expect(R.s.serverLogStatus).not.toBe(200);
  });

  it('q) alguien que no está en la sala no puede avanzar la partida, añadir bots ni jugar', async () => {
    R.q = await A.outsiderCannotDrive(ctx());
    expect(R.q.tick.status).toBe(403); expect(R.q.addBot.status).toBe(403); expect(R.q.action.status).toBe(403);
  });
});
