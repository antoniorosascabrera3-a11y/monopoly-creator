// LÍNEA BASE: reproduce con el stack REAL los fallos de bots del código ANTERIOR a las correcciones (commit 23974b1).
// Estas pruebas AFIRMAN que el error existe: demuestran que el entorno lo reproduce. Tras la corrección se ejecuta el mismo
// escenario (tests/integration/scenarios/bots.ts) con la expectativa contraria.
//   TONOPOLY_INT=1 WRITE_EVIDENCE=1 npx vitest run --config vitest.int.config.ts tests/integration/bots_baseline.int.test.ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { BASELINE_DIR, INT_ENABLED, REPO_DIR, bootStack, type StackHandle } from './helpers/stack';
import { fence, lines, versions, writeEvidence } from './helpers/evidence';
import * as S from './scenarios/bots';

const R: Record<string, any> = {};
let stack: StackHandle; let ver: Awaited<ReturnType<typeof versions>>;
const ctx = () => ({ stack });
const pct = (n: number, d: number) => `${n}/${d}`;

function render(): string {
  const { a, b, c, d, e, f, g, h, i } = R;
  const hist = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => `${k}: ${v}`).join(' · ');
  const tick1 = e?.ticks?.[0];
  return `# Evidencia de línea base — bots (código del commit 23974b1)

Generado automáticamente por \`tests/integration/bots_baseline.int.test.ts\` el ${new Date().toISOString()} (UTC). Todos los números salen de la ejecución; nada está escrito a mano ni estimado.

**Entorno (reales):** ${ver.postgres} · ${ver.postgrest} · ${ver.deno} ejecutando la Edge Function \`api\` del commit 23974b1 tal cual, con \`supabase-js@2\`, y todas las migraciones SQL del repositorio aplicadas en orden.
**Emulados (no son Supabase):** GoTrue (alta anónima / correo+contraseña, JWT HS256), Kong (enrutado y CORS) y Realtime (no existe; la aplicación usa su sondeo de 5 s). Ver \`scripts/stack/README.md\`.
**Cómo repetirlo:** \`git worktree add /home/claude/work/baseline 23974b1\` y \`TONOPOLY_INT=1 WRITE_EVIDENCE=1 npx vitest run --config vitest.int.config.ts tests/integration/bots_baseline.int.test.ts\`.

## Resumen

| Escenario | Resultado medido |
|---|---|
| a) 7 bots añadidos uno tras otro | ${a.steps.filter((s: any) => s.status === 200).length}/7 respuestas 200; guardados ${a.bots.length}; el octavo: HTTP ${a.overCapacity.status} «${a.overCapacity.body.error}» (el camino secuencial funciona) |
| b) ${b.parallel} altas de bot simultáneas × ${b.rounds.length} rondas | ${b.totals.okResponses}/${b.totals.requested} respondieron \`{ok:true}\`, pero solo ${b.totals.stored} quedaron guardados: **${b.totals.lost} bots perdidos** (${pct(b.totals.roundsWithLoss, b.rounds.length)} rondas con pérdida) |
| c) quitar un bot mientras se añade otro × ${c.rounds.length} | ${hist(c.histogram)} → **${c.wrong}/${c.rounds.length} incorrectas** |
| d) reclamar la ficha de un bot mientras se añade otro × ${d.rounds.length} | ${hist(d.histogram)} → **${d.wrong}/${d.rounds.length} incorrectas** |
| g) la escritura de \`rooms.bots\` falla (error real de PostgreSQL) | HTTP ${g.status} \`${JSON.stringify({ ok: g.body.ok })}\`; bots guardados: **${g.storedBots}** |
| h) falla \`rooms.status = 'playing'\` al empezar | HTTP ${h.first.status} \`ok\`; la sala sigue en «${h.roomStatus}» con partida creada: ${h.hasGameState}; reintentar «Empezar» → HTTP ${h.retryAfterRepair.status} «${h.retryAfterRepair.body.error}» (sala atascada: ${h.roomStatusAfterRetry}) |
| e) 1 humano + 1 bot, el servidor debe mover al bot | ${e.reached ? `**la versión de la partida no avanzó** (${e.versionBefore} → ${e.versionAfter}) tras ${e.ticks.length} avisos \`tick\`; todos HTTP ${[...new Set(e.ticks.map((t: any) => t.status))].join('/')} «${tick1?.body?.error}»` : `no se llegó al turno del bot: ${JSON.stringify(e.setup)}`} |
| f) ${f.humans} jugadores avisan del vencimiento a la vez × ${f.rounds.length} | ${hist(f.histogram)} → **${f.inconsistent}/${f.rounds.length} con historial inconsistente** |
| i) control: vencimiento de un humano sin concurrencia | HTTP ${i.status}, versión ${i.versionBefore} → ${i.versionAfter}, filas de historial: ${i.historyRows} (el camino \`tick\` funciona cuando el actor es una persona) |

## Causa raíz 1 — los bots nunca se mueven (escenario e)

El servidor juega por un bot desde \`tick\` → \`applyTimeout\`. Para registrar la jugada inserta en \`public.game_actions\` con \`user_id = <id del bot>\`. Los ids de bot son \`bot-xxxxxxxx\` y \`user_id\` es \`uuid\`: PostgreSQL rechaza la fila y la función responde HTTP 400 «No se pudo registrar el vencimiento». El navegador descarta el error (\`.catch(() => {})\` en \`src/screens/Game.tsx\`), así que el temporizador del bot vence una y otra vez sin que nada avance.

Error de PostgreSQL (log real, primeras líneas):
${lines(e.pgErrors?.slice(0, 3) ?? [])}

Llamadas de la función a PostgREST sobre \`game_actions\` (log real del gateway):
${fence(e.gatewayGameActions)}

Observación completa:
${fence({ setup: e.setup, driver: e.driver, timerDeadlineInMs: e.timerDeadlineIn, versionBefore: e.versionBefore, versionAfter: e.versionAfter, advanced: e.advanced, stillBotsTurn: e.stillBotsTurn, observedForMs: e.observedForMs, ticks: e.ticks, actionRows: e.actionRows })}

## Causa raíz 2 — «añado un bot y no pasa nada» (escenarios b, c, d, g)

\`addBot\`, \`removeBot\` y \`setPlayer\` leen \`rooms.bots\`, lo modifican en memoria y lo reescriben entero con \`update({bots})\`, sin comprobar el error y sin ninguna exclusión entre peticiones. Dos peticiones que se solapan (doble clic, dos pestañas, reintento) leen la misma lista y la última escritura borra el trabajo de la otra, pero las dos responden \`ok:true\`.

**b)** ${b.parallel} peticiones simultáneas de \`addBot\`, ${b.rounds.length} salas nuevas:
${fence(b.totals)}
Por ronda (estados HTTP, respuestas ok, guardados): ${b.rounds.map((r: any) => `[${r.statuses.join(',')} ok=${r.okResponses} guardados=${r.stored}]`).join(' ')}

**c)** \`removeBot\` de un bot + \`addBot\` a la vez, sala con 2 bots (correcto = el quitado no está, el otro sigue y hay uno nuevo):
${fence({ histogram: c.histogram, wrong: c.wrong, of: c.rounds.length })}

**d)** \`setPlayer\` reclamando la ficha de un bot + \`addBot\` a la vez (correcto = 2 bots, sin fichas repetidas):
${fence({ histogram: d.histogram, wrong: d.wrong, of: d.rounds.length, ejemplo: d.rounds.slice(0, 3) })}

**g)** Fallo de escritura inyectado con un disparador de PostgreSQL que lanza un error real (53300) al añadir un bot. La API responde:
${fence({ status: g.status, body: { ok: g.body.ok }, botsGuardados: g.storedBots })}
Error real de PostgreSQL:
${lines((g.pgErrors ?? []).slice(0, 2).map((l: string) => l.slice(0, 220)))}

## Causa raíz 3 — la partida se queda en el lobby (escenario h)

\`start\` inserta el estado de la partida y después actualiza \`rooms.status\` sin comprobar el resultado. Con la segunda escritura fallida:
${fence(h)}

## Causa raíz 4 — historial de jugadas inconsistente (escenario f)

Cuando varios navegadores avisan del vencimiento a la vez, el perdedor de la carrera borra por criterios (sala, versión, actor, \`timeout\`) y esos criterios también coinciden con la fila del ganador: el estado avanza pero el historial queda sin la jugada.
${fence({ histogram: f.histogram, inconsistent: f.inconsistent, of: f.rounds.length, ejemplo: f.rounds[0] })}

## Control (escenario i)
${fence(i)}

## Lo que NO se pudo comprobar aquí
- Supabase real (latencias, arranques en frío de las Edge Functions, límites de conexiones, Realtime): no hay acceso a su red; se usan PostgreSQL y PostgREST reales, pero GoTrue, Kong y Realtime están emulados.
- Con latencias de producción (más altas que las de este entorno local) las carreras de los escenarios b, c, d y f son, si acaso, más probables.
`;
}

describe.skipIf(!INT_ENABLED)('BASELINE (errores conocidos) — código del commit 23974b1', () => {
  beforeAll(async () => { stack = await bootStack(BASELINE_DIR, { name: 'baseline' }); ver = await versions(stack); });
  afterAll(async () => {
    if (process.env.RAW_OUT) writeFileSync(process.env.RAW_OUT, JSON.stringify(R, null, 2));
    if (process.env.WRITE_EVIDENCE === '1' && R.a && R.b && R.c && R.d && R.e && R.f && R.g && R.h && R.i) writeEvidence(`${REPO_DIR}/docs/evidence/baseline-bots.md`, render());
    await stack?.stop();
  });

  it('a) añadir 7 bots uno tras otro funciona y el octavo se rechaza', async () => {
    R.a = await S.sequentialAddBots(ctx());
    expect(R.a.steps.every((s: any) => s.status === 200)).toBe(true);
    expect(R.a.bots).toHaveLength(7);
    expect(R.a.overCapacity.status).toBe(400);
  });
  it('b) altas simultáneas de bot: todas dicen ok, pero se pierden', async () => {
    R.b = await S.concurrentAddBots(ctx(), { rounds: 12, parallel: 4 });
    expect(R.b.totals.okResponses).toBe(R.b.totals.requested);
    expect(R.b.totals.lost).toBeGreaterThan(0);
  });
  it('c) quitar y añadir a la vez: el bot quitado puede reaparecer', async () => {
    R.c = await S.removeAddRace(ctx(), { rounds: 15 });
    expect(R.c.wrong).toBeGreaterThan(0);
  });
  it('d) reclamar la ficha de un bot mientras se añade otro: se pierde un bot o se repite la pieza', async () => {
    R.d = await S.pieceClaimVsAddBot(ctx(), { rounds: 15 });
    expect(R.d.wrong).toBeGreaterThan(0);
  });
  it('g) si falla la escritura de rooms.bots la API sigue diciendo ok', async () => {
    R.g = await S.addBotWhileWritesFail(ctx());
    expect(R.g.status).toBe(200); expect(R.g.body.ok).toBe(true); expect(R.g.storedBots).toBe(0);
  });
  it('h) si falla rooms.status al empezar la sala queda atascada en el lobby', async () => {
    R.h = await S.startWhileStatusWriteFails(ctx());
    expect(R.h.first.status).toBe(200); expect(R.h.roomStatus).toBe('lobby'); expect(R.h.hasGameState).toBe(true);
    expect(R.h.retryAfterRepair.status).toBe(400); expect(R.h.roomStatusAfterRetry).toBe('lobby');
  });
  it('e) un humano contra un bot: el bot no mueve nunca (22P02 en game_actions.user_id)', async () => {
    R.e = await S.botTurnFreeze(ctx(), { level: 'normal', driver: 'browser', ticks: 4 });
    expect(R.e.reached).toBe(true);
    expect(R.e.advanced).toBe(false);
    expect(R.e.ticks.every((t: any) => t.status === 400 && t.body.error === 'No se pudo registrar el vencimiento')).toBe(true);
    expect(R.e.pgErrors.join('\n')).toMatch(/invalid input syntax for type uuid: "bot-[0-9a-f]{8}"/);
  }, 120_000);
  it('f) varios jugadores avisan del vencimiento a la vez: el historial pierde la jugada', async () => {
    R.f = await S.concurrentTicks(ctx(), { rounds: 10, humans: 3 });
    expect(R.f.inconsistent).toBeGreaterThan(0);
  });
  it('i) control: el vencimiento de un humano sin concurrencia sí funciona', async () => {
    R.i = await S.controlHumanTimeout(ctx());
    expect(R.i.status).toBe(200); expect(R.i.versionAfter).toBe(R.i.versionBefore + 1); expect(R.i.historyRows).toBe(1);
  });
});
