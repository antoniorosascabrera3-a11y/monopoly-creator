// Agrega los resultados de la matriz y genera los informes (JSON y Markdown en español).
// Código puro: no lee ni escribe archivos (eso lo hace run.ts), para poder usarlo también desde los tests.
import { LEVELS } from './levels.ts';
import type { MatrixEntry } from './matrix.ts';
import type { SimResult, Violation } from './types.ts';

export interface AuditFinding { file: string; line: number; token: string; text: string; kind: 'prohibido' | 'revisar' }
export interface AuditReport { files: string[]; findings: AuditFinding[]; forbidden: string[]; review: string[] }
export interface RunMeta {
  games: number; seed: number; commit: string; engineDirty: boolean; engineHash: string; engineHashEnd: string; safeTimeout: boolean; node: string; cores: number; workers: number; wallMs: number;
  command: string; levels: string[]; levelSource: string; date: string; audit?: AuditReport; hiddenInfoApplicable: boolean;
}
export interface GameRow {
  index: number; family: string; seed: number; board: string; driver: string; players: string; n: number; outcome: string; endReason: string;
  steps: number; rounds: number; turnCount: number; virtualMin: number; virtualMs: number; wallMs: number; bots: number; humans: number; codes: string[];
}
export interface CodeSummary { code: string; severity: string; count: number; games: number; examples: { index: number; seed: number; family: string; board: string; players: string; step: number; message: string; snippet?: string }[] }

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)} %` : '—');
const q = (xs: number[], p: number) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
const fmt = (n: number) => n.toLocaleString('es-MX');
const dur = (ms: number) => { const s = ms / 1000; return s < 90 ? `${s.toFixed(1)} s` : s < 5400 ? `${(s / 60).toFixed(1)} min` : `${(s / 3600).toFixed(1)} h`; };
const tbl = (head: string[], rows: (string | number)[][]) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const label = (r: SimResult) => r.options.players.map((p) => (p.kind === 'bot' ? `B:${p.level}` : `H:${p.policy}`)).join(' ');

export function aggregate(entries: MatrixEntry[], results: SimResult[]) {
  const byIndex = new Map(entries.map((e) => [e.index, e]));
  const rows: GameRow[] = results.map((r, k) => {
    const e = entries[k] ?? byIndex.get(k)!;
    return {
      index: e.index, family: e.family, seed: r.options.seed, board: r.options.boardId, driver: r.options.driver ?? 'server', players: label(r), n: r.options.players.length,
      outcome: r.outcome, endReason: r.endReason, steps: r.stats.steps, rounds: r.stats.rounds, turnCount: r.stats.turnCount, virtualMin: Math.round(r.stats.virtualMs / 60000), virtualMs: r.stats.virtualMs, wallMs: Math.round(r.wallMs), bots: r.options.players.filter((p) => p.kind === 'bot').length, humans: r.options.players.filter((p) => p.kind === 'human').length,
      codes: Object.keys(r.violationCounts),
    };
  });
  const codes = new Map<string, CodeSummary>();
  results.forEach((r, k) => {
    const e = entries[k]; const seen = new Set<string>();
    for (const v of r.violations) {
      let c = codes.get(v.code); if (!c) { c = { code: v.code, severity: v.severity, count: 0, games: 0, examples: [] }; codes.set(v.code, c); }
      if (c.examples.length < 4 && !seen.has(v.code)) c.examples.push({ index: e.index, seed: r.options.seed, family: e.family, board: r.options.boardId, players: label(r), step: v.step, message: v.message, snippet: v.snippet });
      seen.add(v.code);
    }
    for (const [code, n] of Object.entries(r.violationCounts)) {
      let c = codes.get(code); if (!c) { c = { code, severity: 'error', count: 0, games: 0, examples: [] }; codes.set(code, c); }
      c.count += n; c.games++;
    }
  });
  return { rows, codes: [...codes.values()].sort((a, b) => (a.severity === b.severity ? b.count - a.count : a.severity === 'error' ? -1 : b.severity === 'error' ? 1 : a.severity === 'warn' ? -1 : 1)) };
}

function countBy<T>(list: T[], key: (x: T) => string | number): [string, number][] {
  const m = new Map<string, number>(); for (const x of list) { const k = String(key(x)); m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true }));
}

export function renderMarkdown(entries: MatrixEntry[], results: SimResult[], meta: RunMeta): string {
  const { rows, codes } = aggregate(entries, results); const N = results.length;
  const sum = (f: (r: SimResult) => number) => results.reduce((n, r) => n + f(r), 0);
  const outcomes = countBy(results, (r) => r.outcome);
  const errors = codes.filter((c) => c.severity === 'error'); const warns = codes.filter((c) => c.severity === 'warn'); const infos = codes.filter((c) => c.severity === 'info');
  const stalled = results.filter((r) => r.outcome === 'stalled' || r.outcome === 'crashed');
  const withErrors = results.filter((r) => Object.keys(r.violationCounts).some((k) => codes.find((c) => c.code === k)?.severity === 'error'));
  const L: string[] = [];
  L.push('# Simulación de partidas completas del motor — resultados');
  L.push('');
  L.push(`> Generado con \`${meta.command}\` el ${meta.date}. Motor: commit \`${meta.commit}\`${meta.engineDirty ? ' + cambios sin confirmar' : ''}, huella de los archivos del motor \`${meta.engineHash}\`${meta.engineHashEnd !== meta.engineHash ? ` ⚠ **el motor cambió durante la corrida (huella final \`${meta.engineHashEnd}\`): los resultados no son atribuibles a una sola versión; repite la corrida**` : ''} (los resultados valen para ESA versión del motor; ${meta.safeTimeout ? 'los vencimientos se resuelven con `applyTimeoutSafe`' : 'los vencimientos se resuelven con `applyTimeout`'}). Node ${meta.node}, ${meta.cores} núcleos, ${meta.workers} hilo(s). Tiempo total: ${dur(meta.wallMs)}.`);
  L.push(''); L.push('## 1. Resultado en pocas líneas'); L.push('');
  L.push(`- **${fmt(N)} partidas completas** (${fmt(sum((r) => r.stats.steps))} transiciones del motor) jugadas con reloj virtual y semilla fija ${meta.seed}.`);
  L.push(`- **Terminaron:** ${outcomes.map(([k, v]) => `${k} ${v}`).join(' · ')}.`);
  L.push(`- **Partidas con algún bloqueo o caída** (estancadas o con excepción): **${stalled.length}**. Partidas con alguna violación de invariantes de gravedad “error”: **${withErrors.length}**.`);
  L.push(`- **Códigos de violación distintos:** ${errors.length} de gravedad error, ${warns.length} avisos, ${infos.length} informativos.`);
  L.push(`- **Frontera con la base de datos:** ${fmt(sum((r) => r.stats.nonUuidActorActions))} acciones (${pct(sum((r) => r.stats.nonUuidActorActions), sum((r) => r.stats.steps))} del total) tienen como actor un id que no es uuid (todas son de bots) y no caben en \`game_actions.user_id uuid\` (ver §5).`);
  L.push(''); L.push('## 2. Qué se simuló y qué NO'); L.push('');
  L.push('**Se simuló:** el motor real (`supabase/functions/_shared/engine`, el mismo código que ejecuta la Edge Function `api`) con las reglas de tiempo del servidor. Los bots solo mueven cuando vence su temporizador (`applyTimeout`, igual que `tick`); los humanos simulados actúan con retardo, dejan vencer el tiempo, se desconectan o abandonan. El reloj es virtual: salta al próximo vencimiento, de modo que una partida de horas se juega en milisegundos. Tras **cada** transición se comprueban los invariantes de §4.');
  L.push('');
  L.push('**No se simuló** (se prueba aparte, con PostgreSQL y las Edge Functions reales): la base de datos, las transacciones, la concurrencia entre pestañas, la red, Realtime ni el navegador. Un resultado “0 bloqueos” aquí significa solo que **la lógica del motor** no bloquea; no demuestra que el servidor completo no lo haga.');
  L.push('');
  L.push(`Niveles de bot probados: **${meta.levels.join(', ')}** (origen: ${meta.levelSource}).`);

  // 3. globales
  L.push(''); L.push('## 3. Resultados globales'); L.push('');
  L.push(tbl(['Medida', 'Valor'], [
    ['Partidas', fmt(N)], ['Transiciones del motor', fmt(sum((r) => r.stats.steps))], ['Rondas jugadas (suma)', fmt(sum((r) => r.stats.rounds))],
    ['Tiempo virtual jugado', dur(sum((r) => r.stats.virtualMs))], ['Tiempo real (suma de partidas)', dur(sum((r) => r.wallMs))], ['Tiempo real de la ejecución', dur(meta.wallMs)],
    ['Vencimientos resueltos por bots', fmt(sum((r) => r.stats.timeoutsBot))], ['Vencimientos de humanos', fmt(sum((r) => r.stats.timeoutsHuman))],
    ['Salto de reloj máximo de un bot', `${fmt(Math.max(0, ...results.map((r) => r.stats.maxJumpMs)))} ms`], ['Máx. acciones en un mismo turno', fmt(Math.max(0, ...results.map((r) => r.stats.maxActionsInTurn)))],
    ['Subastas', fmt(sum((r) => r.stats.auctions))], ['Bancarrotas', fmt(sum((r) => r.stats.bankruptcies))], ['Abandonos (resign)', fmt(sum((r) => r.stats.resigns))],
    ['Humanos reemplazados por bot', fmt(sum((r) => r.stats.idleReplaced))], ['Humanos expulsados por ausencia', fmt(sum((r) => r.stats.idleAbandoned))],
    ['Cartas especiales usadas', fmt(sum((r) => r.stats.specialsUsed))], ['Eventos económicos', fmt(sum((r) => r.stats.eventsStarted))],
    ['Comprobaciones de pureza (misma entrada + mismo azar)', fmt(sum((r) => r.stats.purityChecks))], ['Comprobaciones de información oculta en bots', fmt(sum((r) => r.stats.hiddenInfoChecks))], ['Comprobaciones de la acción segura (safeAction siempre legal)', fmt(sum((r) => r.stats.safeActionChecks ?? 0))],
  ]));

  // 4. violaciones
  L.push(''); L.push('## 4. Invariantes comprobados y violaciones encontradas'); L.push('');
  L.push('Tras cada transición: dinero entero y ≥ 0; eliminados sin dinero ni propiedades; propiedades con dueño vivo; casas ≤ 5 y solo en grupos completos y sin hipotecas; coherencia fase ↔ subasta/deuda (`fase=subasta` sin subasta, etc.); deudor = quien tiene el turno y acreedor vivo; temporizador presente, finito y posterior al reloj para quien debe actuar; `seq` y `turnCount` monótonos; mismos jugadores y orden; bots que no cambian de nivel; conservación del dinero **exacta** en acciones deterministas (comprar, pujar, construir, vender, hipotecar, multas, tratos, cartas) y **acotada** en tiradas, fin de turno y vencimientos; casas totales que cuadran; el trato aceptado transfiere exactamente lo ofrecido; el motor no muta su entrada y es determinista (misma entrada + mismo azar ⇒ mismo resultado); los bots no ven mazos ni cartas ajenas; el fin de partida es coherente con su causa.');
  L.push('');
  if (!codes.filter((c) => c.severity !== 'info').length) L.push('**No se detectó ninguna violación de gravedad error ni aviso.**');
  else {
    L.push(tbl(['Código', 'Gravedad', 'Veces', 'Partidas', 'Primer ejemplo (reproducir con --only)'], codes.filter((c) => c.severity !== 'info').map((c) => [`\`${c.code}\``, c.severity, fmt(c.count), c.games, c.examples[0] ? `índice ${c.examples[0].index}, semilla ${c.examples[0].seed}, paso ${c.examples[0].step}: ${c.examples[0].message.replace(/\|/g, '\\|').slice(0, 170)}` : '—'])));
    L.push('');
    for (const c of codes.filter((x) => x.severity !== 'info').slice(0, 12)) {
      L.push(`### \`${c.code}\` (${c.severity}) — ${fmt(c.count)} veces en ${c.games} partidas`); L.push('');
      for (const ex of c.examples.slice(0, 2)) {
        L.push(`- Partida ${ex.index} · ${ex.family} · mapa ${ex.board} · ${ex.players} · semilla ${ex.seed} · paso ${ex.step}`);
        L.push(`  - ${ex.message}`); if (ex.snippet) L.push(`  - Estado: \`${ex.snippet.replace(/`/g, "'").slice(0, 600)}\``);
        L.push(`  - Repetir: \`node scripts/sim/run.ts --games ${meta.games} --seed ${meta.seed} --only ${ex.index}\``);
      }
      L.push('');
    }
  }

  // 5. frontera BD
  const b01 = codes.find((c) => c.code === 'B01-actor-no-uuid-en-game_actions');
  L.push('## 5. Frontera con la base de datos (causa raíz del bloqueo de bots)'); L.push('');
  L.push(`Cada vencimiento de un bot se guarda en \`game_actions\` con \`user_id = actor\`, y \`user_id\` es de tipo **uuid**. Los bots tienen ids \`bot-xxxxxxxx\`. En esta simulación **${b01 ? fmt(b01.count) : '0'}** acciones de bot (${b01 ? b01.games : 0} partidas) tienen un actor que no es uuid; con el esquema actual, el \`INSERT\` falla con \`22P02 invalid input syntax for type uuid\` y \`tick\` responde “No se pudo registrar el vencimiento”, por lo que el estado nunca avanza. Es un resultado de la frontera motor ↔ base de datos: el motor, por sí solo, juega bien (§3); la corrección está en el esquema/servidor (ver BOTS.md). Si se cambia la columna a texto, ejecuta con \`SIM_ACTOR_COLUMN=text\` para dejar de contarlo.`);

  // 6. finales y duración
  L.push(''); L.push('## 6. Finales y duración de las partidas'); L.push('');
  const fin = rows.filter((r) => r.outcome === 'finished');
  L.push(tbl(['Causa del fin', 'Partidas'], countBy(results, (r) => r.endReason).map(([k, v]) => [k, v])));
  L.push('');
  const stat = (name: string, xs: number[]) => [name, xs.length ? Math.min(...xs) : 0, q(xs, 0.5), q(xs, 0.9), Math.max(0, ...xs)];
  L.push(tbl(['Partidas terminadas', 'mín', 'mediana', 'p90', 'máx'], [stat('Rondas', fin.map((r) => r.rounds)), stat('Turnos', fin.map((r) => r.turnCount)), stat('Transiciones', fin.map((r) => r.steps)), stat('Minutos virtuales', fin.map((r) => r.virtualMin)), stat('Milisegundos reales', fin.map((r) => r.wallMs))]));
  L.push('');
  // cuánto espera una persona a que jueguen los bots (reloj virtual = el del servidor real)
  const srv = results.filter((r) => (r.options.driver ?? 'server') === 'server' && r.stats.humanWaitN > 0);
  const waitRows = [...new Set(srv.map((r) => r.options.players.filter((p) => p.kind === 'bot').length))].sort((a, b) => a - b).map((nb) => {
    const g2 = srv.filter((r) => r.options.players.filter((p) => p.kind === 'bot').length === nb); const n = g2.reduce((a, r) => a + r.stats.humanWaitN, 0); const sm = g2.reduce((a, r) => a + r.stats.humanWaitSumMs, 0);
    const perGame = g2.map((r) => r.stats.humanWaitSumMs / r.stats.humanWaitN / 1000);
    return [nb, g2.length, n, (sm / Math.max(1, n) / 1000).toFixed(1), q(perGame, 0.9).toFixed(1), (Math.max(...g2.map((r) => r.stats.humanWaitMaxMs)) / 1000).toFixed(1)];
  });
  if (waitRows.length) { L.push('**Espera de una persona entre sus turnos** (tiempo del reloj del servidor mientras juegan los bots; incluye la pausa de “pensar” y la animación de cada ficha):'); L.push(''); L.push(tbl(['Bots en la sala', 'Partidas', 'Esperas medidas', 'Media (s)', 'p90 de las medias por partida (s)', 'Máxima (s)'], waitRows)); L.push(''); }
  const g = results.filter((r) => r.options.family === 'G-sin-limite'); const gEnded = g.filter((r) => r.outcome === 'finished');
  if (g.length) L.push(`**Partidas sin límite de turnos (familia G):** ${gEnded.length} de ${g.length} terminaron antes de ${g[0].options.maxRounds ?? 100} rondas (${pct(gEnded.length, g.length)}); el resto quedó “sin fin”: sin trato entre bots ni límite de turnos, la economía se estanca. No es un bloqueo del servidor (la partida avanza), pero un jugador no vería final.`);
  const capped = results.filter((r) => r.outcome === 'capped'); if (capped.length) L.push(`En total **${capped.length}** partidas llegaron al tope de rondas sin ganador (${countBy(capped, (r) => r.options.family ?? '?').map(([k, v]) => `${k}: ${v}`).join(', ')}).`);

  // 7. acciones
  L.push(''); L.push('## 7. Qué hicieron los jugadores'); L.push('');
  const hist = (pick: (r: SimResult) => Record<string, number>) => { const m: Record<string, number> = {}; for (const r of results) for (const [k, v] of Object.entries(pick(r))) m[k] = (m[k] ?? 0) + v; return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const hb = hist((r) => r.stats.botActions), hh = hist((r) => r.stats.humanActions);
  L.push(`Acciones de bots: ${hb.map(([k, v]) => `${k} ${fmt(v)}`).join(' · ') || '—'}.`); L.push('');
  L.push(`Acciones de humanos simulados: ${hh.map(([k, v]) => `${k} ${fmt(v)}`).join(' · ') || '—'}.`); L.push('');
  const tr = (f: (t: SimResult['stats']['trades']) => number) => sum((r) => f(r.stats.trades));
  L.push(`Tratos: ${fmt(tr((t) => t.proposed))} propuestos, ${fmt(tr((t) => t.accepted))} aceptados, ${fmt(tr((t) => t.rejected))} rechazados, ${fmt(tr((t) => t.countered))} contraofertas, ${fmt(tr((t) => t.cancelled))} cancelados. **${fmt(tr((t) => t.toBots))} se propusieron a un bot y ${fmt(tr((t) => t.toBotsIgnored))} quedaron sin respuesta** (el bot no tiene lógica para aceptar o rechazar: la oferta caduca al terminar el turno de quien la hizo).`);

  // 8. nivel de los bots
  const direct = results.filter((r) => r.options.driver === 'direct' && r.outcome === 'finished' && r.winner?.kind === 'bot');
  L.push(''); L.push('## 8. Nivel de los bots (IA contra IA, sin humanos)'); L.push('');
  const allDirect = results.filter((r) => r.options.driver === 'direct');
  if (!allDirect.length) L.push('No hubo partidas de IA directa en esta ejecución.');
  else {
    const seats: Record<string, number> = {}; const wins: Record<string, number> = {}; const rel: Record<string, number[]> = {}; const bank: Record<string, number> = {};
    for (const r of allDirect) {
      const tot = r.finalWorth.reduce((n, p) => n + p.worth, 0) || 1;
      for (const p of r.finalWorth) { const l = p.level ?? '?'; seats[l] = (seats[l] ?? 0) + 1; (rel[l] ??= []).push((p.worth / tot) * r.finalWorth.length); if (p.bankrupt) bank[l] = (bank[l] ?? 0) + 1; }
    }
    for (const r of direct) { const l = r.winner!.level ?? '?'; wins[l] = (wins[l] ?? 0) + 1; }
    const expected: Record<string, number> = {}; for (const r of direct) for (const p of r.finalWorth) expected[p.level ?? '?'] = (expected[p.level ?? '?'] ?? 0) + 1 / r.finalWorth.length;
    L.push(`Partidas de IA directa: ${allDirect.length} (${direct.length} con ganador, ${allDirect.filter((r) => r.outcome === 'capped').length} sin fin dentro del tope de rondas). “Victorias esperadas” es lo que ganaría cada nivel si todos fueran iguales.`); L.push('');
    L.push(tbl(['Nivel', 'Asientos', 'Victorias', 'Victorias esperadas', 'Patrimonio final relativo (1,00 = media)', 'Eliminados al final'], Object.keys(seats).sort((a, b) => LEVELS.indexOf(a) - LEVELS.indexOf(b)).map((l) => [l, seats[l], wins[l] ?? 0, (expected[l] ?? 0).toFixed(1), (rel[l].reduce((a, b) => a + b, 0) / rel[l].length).toFixed(2), pct(bank[l] ?? 0, seats[l])])));
    L.push(''); L.push(`Con ${direct.length} partidas con ganador, la diferencia entre niveles contiguos suele quedar dentro del ruido estadístico (esta sección no trae intervalos de confianza). Para comparar niveles con significación: \`node scripts/sim/arena.ts --games 1200\` (informe de referencia: docs/evidence/liga-niveles.md).`);
    const posWins: Record<number, number> = {}; const posExp: Record<number, number> = {};
    for (const r of direct) { const w = r.finalWorth.find((p) => p.id === r.winner!.id); if (w) posWins[w.turnPos] = (posWins[w.turnPos] ?? 0) + 1; r.finalWorth.forEach((p) => { posExp[p.turnPos] = (posExp[p.turnPos] ?? 0) + 1 / r.finalWorth.length; }); }
    L.push(''); L.push(`Ventaja del orden de salida: ${Object.keys(posExp).map((k) => `puesto ${+k + 1}: ${posWins[+k] ?? 0} victorias (esperadas ${posExp[+k].toFixed(1)})`).join(' · ')}.`);
  }

  // 9. cobertura
  L.push(''); L.push('## 9. Cobertura de la matriz'); L.push('');
  const cov = (title: string, key: (r: SimResult) => string | number) => { L.push(`**${title}**`); L.push(''); L.push(tbl(['Valor', 'Partidas'], countBy(results, key).map(([k, v]) => [k, v]))); L.push(''); };
  cov('Familia', (r) => r.options.family ?? '?'); cov('Mapa', (r) => r.options.boardId); cov('Número de jugadores', (r) => r.options.players.length);
  cov('Humanos / bots', (r) => `${r.options.players.filter((p) => p.kind === 'human').length} humanos + ${r.options.players.filter((p) => p.kind === 'bot').length} bots`);
  cov('Conductas humanas presentes', (r) => [...new Set(r.options.players.flatMap((p) => (p.kind === 'human' ? [p.policy] : [])))].sort().join('+') || 'ninguna');
  cov('Niveles de bot presentes', (r) => [...new Set(r.options.players.flatMap((p) => (p.kind === 'bot' ? [p.level] : [])))].sort().join('+') || 'ninguno');
  cov('Subastas', (r) => (r.options.rules?.auctions === false ? 'desactivadas' : 'activadas')); cov('Hipotecas', (r) => (r.options.rules?.mortgages === false ? 'desactivadas' : 'activadas'));
  cov('Cartas especiales', (r) => (r.options.rules?.specialCards === false ? 'sin cartas' : `nivel ${r.options.rules?.specialLevel ?? 'normal'}`)); cov('Eventos económicos', (r) => (r.options.rules?.events ? 'activados' : 'desactivados'));
  cov('Reemplazo por bot (botReplace)', (r) => (r.options.rules?.botReplace ? 'sí' : 'no')); cov('Dinero inicial', (r) => r.options.rules?.startMoney ?? 1500);
  cov('Límite de turnos (maxTurns)', (r) => r.options.rules?.maxTurns ?? 0); cov('Temporizadores', (r) => (r.options.rules?.rollSeconds === 0 && r.options.rules?.manageSeconds === 0 ? 'sin límite de tiempo' : 'con límite'));
  cov('Conductor', (r) => (r.options.driver === 'direct' ? 'directo (IA contra IA)' : 'servidor (vencimientos)'));

  // 10. auditoría estática
  L.push('## 10. Auditoría estática del código de los bots'); L.push('');
  if (!meta.audit) L.push('No se ejecutó la auditoría estática en esta corrida.');
  else {
    L.push(`Archivos revisados: ${meta.audit.files.map((f) => `\`${f}\``).join(', ') || '—'}. Se buscan accesos a información que un jugador no tiene o fuentes de azar/tiempo no controladas (prohibido: ${meta.audit.forbidden.map((t) => `\`${t}\``).join(', ')}; a revisar: ${meta.audit.review.map((t) => `\`${t}\``).join(', ')}).`); L.push('');
    L.push(meta.audit.findings.length ? tbl(['Archivo', 'Línea', 'Tipo', 'Patrón', 'Texto'], meta.audit.findings.map((f) => [f.file, f.line, f.kind, `\`${f.token}\``, `\`${f.text.replace(/\|/g, '\\|').slice(0, 120)}\``])) : '**Sin hallazgos.**');
    L.push(''); L.push(meta.hiddenInfoApplicable ? 'Además, en tiempo de ejecución cada decisión de bot se repitió con los mazos mezclados y las cartas de los rivales ocultas: la decisión no cambió en ninguna comprobación (salvo las violaciones listadas en §4).' : '`botStep` ya no tiene la firma de cuatro argumentos: la comprobación de información oculta en tiempo de ejecución no es aplicable y hay que adaptarla en `sim.ts`.');
  }

  // 11-12
  L.push(''); L.push('## 11. Cómo repetir'); L.push('');
  L.push('```powershell'); L.push(`node scripts/sim/run.ts --games ${meta.games} --seed ${meta.seed} --out docs/evidence/sim-1000`); L.push(`node scripts/sim/run.ts --games ${meta.games} --seed ${meta.seed} --only <índice>   # repite una partida y escribe su traza`); L.push('```');
  L.push(''); L.push('## 12. Límites de esta evidencia'); L.push('');
  L.push('- Es una simulación del **motor**: no sustituye las pruebas con PostgreSQL, PostgREST/Edge Functions y navegador reales.');
  L.push('- Los humanos simulados eligen entre acciones legales con un criterio aleatorio; no representan estrategias reales.');
  L.push('- La conservación del dinero es exacta solo en acciones deterministas; en tiradas, fin de turno y vencimientos se comprueban cotas holgadas (detectan creación o pérdida enorme, no errores de unos pocos pesos).');
  L.push('- Las partidas de “IA directa” no pasan por el temporizador ni por la regla “sin humanos vivos ⇒ fin”, que en el motor real termina cualquier partida sin humanos tras su primera jugada.');
  return L.join('\n') + '\n';
}

export function buildJson(entries: MatrixEntry[], results: SimResult[], meta: RunMeta) {
  const { rows, codes } = aggregate(entries, results);
  return { meta, totals: { games: results.length, outcomes: Object.fromEntries(countBy(results, (r) => r.outcome)), steps: results.reduce((n, r) => n + r.stats.steps, 0), violationCodes: codes.map((c) => ({ code: c.code, severity: c.severity, count: c.count, games: c.games })) }, violations: codes, games: rows };
}
export type { Violation };
