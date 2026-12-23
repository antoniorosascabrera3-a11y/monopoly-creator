// Estadística de la «liga» de niveles de bots: patrimonio relativo, victorias y diferencias entre niveles con intervalos de confianza
// por remuestreo (bootstrap) de PARTIDAS completas (los asientos de una misma partida no son independientes entre sí).
import { Rng, hashSeed } from './rng.ts';
import type { SimResult } from './types.ts';

export interface LevelRow {
  level: string; seats: number; wins: number; expectedWins: number;
  /** Patrimonio final de sus asientos dividido entre el patrimonio medio de su partida (1,00 = igual que la media; un eliminado cuenta 0). */
  relWorth: number; relLo: number; relHi: number;
  /** Fracción de sus asientos que terminó eliminada. */
  eliminated: number;
}
export interface PairRow {
  weaker: string; stronger: string;
  /** relWorth(más fuerte) − relWorth(más débil). */
  diff: number; lo: number; hi: number;
  /** Proporción de remuestreos en que el nivel “más fuerte” NO es mejor (≈ valor p unilateral). */
  pNotBetter: number;
  /** Cierto si la diferencia es positiva y pNotBetter ≤ 0,05. */
  ordered: boolean;
}
export interface League { games: number; decisive: number; levels: LevelRow[]; pairs: PairRow[]; extremes: PairRow | null; boot: number; ordered: boolean; }

interface PerGame { seats: Record<string, number>; rel: Record<string, number>; wins: Record<string, number>; exp: Record<string, number>; elim: Record<string, number>; decisive: boolean; }

const pct = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))];

/** `levels` va del más débil al más fuerte: las diferencias se calculan entre niveles contiguos. */
export function buildLeague(results: SimResult[], levels: string[], boot = 2000, seed = 1): League {
  const per: PerGame[] = [];
  for (const r of results) {
    const fw = r.finalWorth; if (!fw || fw.length < 2) continue;
    const mean = fw.reduce((a, x) => a + x.worth, 0) / fw.length;
    const decisive = !!r.winner && r.winner.kind !== 'none';
    const g: PerGame = { seats: {}, rel: {}, wins: {}, exp: {}, elim: {}, decisive };
    for (const x of fw) {
      if (x.kind !== 'bot' || !x.level) continue;
      const l = x.level;
      g.seats[l] = (g.seats[l] ?? 0) + 1; g.rel[l] = (g.rel[l] ?? 0) + (mean > 0 ? x.worth / mean : 1);
      if (x.bankrupt) g.elim[l] = (g.elim[l] ?? 0) + 1;
      if (decisive) { g.exp[l] = (g.exp[l] ?? 0) + 1 / fw.length; if (r.winner!.id === x.id) g.wins[l] = (g.wins[l] ?? 0) + 1; }
    }
    per.push(g);
  }
  const present = levels.filter((l) => per.some((g) => (g.seats[l] ?? 0) > 0));
  const sum = (gs: PerGame[], l: string, f: 'seats' | 'rel' | 'wins' | 'exp' | 'elim') => gs.reduce((a, g) => a + (g[f][l] ?? 0), 0);
  const relOf = (gs: PerGame[], l: string) => { const n = sum(gs, l, 'seats'); return n ? sum(gs, l, 'rel') / n : NaN; };

  const rng = new Rng(hashSeed(seed, 'liga'));
  const dist: Record<string, number[]> = Object.fromEntries(present.map((l) => [l, [] as number[]]));
  const diffs: Array<{ a: string; b: string; d: number[] }> = [];
  for (let i = 0; i + 1 < present.length; i++) diffs.push({ a: present[i], b: present[i + 1], d: [] });
  const ext = present.length > 2 ? { a: present[0], b: present[present.length - 1], d: [] as number[] } : null;
  for (let b = 0; b < boot && per.length; b++) {
    const gs: PerGame[] = Array.from({ length: per.length }, () => per[rng.int(per.length)]);
    const rel: Record<string, number> = {}; for (const l of present) { rel[l] = relOf(gs, l); dist[l].push(rel[l]); }
    for (const p of diffs) p.d.push(rel[p.b] - rel[p.a]);
    if (ext) ext.d.push(rel[ext.b] - rel[ext.a]);
  }
  const rows: LevelRow[] = present.map((l) => {
    const seats = sum(per, l, 'seats'); const d = dist[l].filter(Number.isFinite).sort((x, y) => x - y);
    return { level: l, seats, wins: sum(per, l, 'wins'), expectedWins: sum(per, l, 'exp'), relWorth: relOf(per, l), relLo: d.length ? pct(d, 0.025) : NaN, relHi: d.length ? pct(d, 0.975) : NaN, eliminated: seats ? sum(per, l, 'elim') / seats : 0 };
  });
  const pairRow = (a: string, b: string, d: number[]): PairRow => {
    const s = d.filter(Number.isFinite).sort((x, y) => x - y); const diff = relOf(per, b) - relOf(per, a);
    const pNot = s.length ? s.filter((x) => x <= 0).length / s.length : 1;
    return { weaker: a, stronger: b, diff, lo: s.length ? pct(s, 0.025) : NaN, hi: s.length ? pct(s, 0.975) : NaN, pNotBetter: pNot, ordered: diff > 0 && pNot <= 0.05 };
  };
  const pairs = diffs.map((p) => pairRow(p.a, p.b, p.d));
  return { games: per.length, decisive: per.filter((g) => g.decisive).length, levels: rows, pairs, extremes: ext ? pairRow(ext.a, ext.b, ext.d) : null, boot, ordered: pairs.length > 0 && pairs.every((p) => p.ordered) };
}

const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '–');
const f3 = (x: number) => (Number.isFinite(x) ? (x >= 0 ? '+' : '') + x.toFixed(3) : '–');

export interface LeagueMeta { command: string; date: string; engineHash: string; commit: string; players: string; board: string; maxTurns: number; wallMs: number; errorGames: number; errorCodes: Record<string, number>; levelSource: string }

export function renderLeague(l: League, m: LeagueMeta): string {
  const out: string[] = [];
  out.push('# Liga de niveles de bots (IA contra IA)', '');
  out.push(`> Generado con \`${m.command}\` el ${m.date}. Motor: \`${m.commit}\`, huella \`${m.engineHash}\` (los resultados valen para ESA versión). ${l.games} partidas de IA directa (misma decisión que usan los bots reales, sin temporizadores), jugadores: ${m.players}, mapa: ${m.board}, límite de ${m.maxTurns} turnos por jugador. Tiempo: ${(m.wallMs / 1000).toFixed(0)} s.`, '');
  out.push(`Niveles, del más débil al más fuerte (${m.levelSource}): **${l.levels.map((r) => r.level).join(' < ')}**. ${l.decisive} de ${l.games} partidas tuvieron ganador.`, '');
  out.push('## 1. Fuerza de cada nivel', '');
  out.push('| Nivel | Asientos | Victorias | Esperadas si todos fueran iguales | Patrimonio relativo (IC 95 %) | Eliminados al final |', '|---|---|---|---|---|---|');
  for (const r of l.levels) out.push(`| ${r.level} | ${r.seats} | ${r.wins} | ${r.expectedWins.toFixed(1)} | ${f2(r.relWorth)} (${f2(r.relLo)} – ${f2(r.relHi)}) | ${(r.eliminated * 100).toFixed(1)} % |`);
  out.push('', '“Patrimonio relativo” = patrimonio final del asiento ÷ patrimonio medio de su partida (1,00 = igual que la media; un jugador eliminado cuenta 0). El intervalo sale de remuestrear partidas completas.', '');
  out.push('## 2. ¿La escalera de niveles está ordenada?', '');
  if (!l.pairs.length) out.push('Hace falta más de un nivel para comparar.');
  else {
    out.push('| Más débil → más fuerte | Diferencia de patrimonio relativo | IC 95 % | P(no es mejor) | Veredicto |', '|---|---|---|---|---|');
    for (const p of [...l.pairs, ...(l.extremes ? [l.extremes] : [])]) out.push(`| ${p.weaker} → ${p.stronger}${p === l.extremes ? ' (extremos)' : ''} | ${f3(p.diff)} | ${f3(p.lo)} a ${f3(p.hi)} | ${p.pNotBetter.toFixed(3)} | ${p.ordered ? '**mejor** (significativo)' : p.diff > 0 ? 'mejor, pero NO distinguible del azar con estas partidas' : '**NO es mejor**'} |`);
    out.push('', l.ordered ? '**Escalera ordenada:** cada nivel supera al anterior con significación unilateral del 5 %.' : '**Escalera NO demostrada:** al menos un nivel no supera de forma significativa al anterior (más partidas estrechan los intervalos; si la diferencia es negativa, el nivel “más fuerte” juega peor).');
  }
  out.push('', '## 3. Calidad de la corrida', '');
  out.push(`- Partidas con violaciones de invariantes de gravedad “error”: **${m.errorGames}**${m.errorGames ? ` (${Object.entries(m.errorCodes).map(([k, v]) => `${k}: ${v}`).join(', ')})` : ''}.`);
  out.push(`- Remuestreos: ${l.boot}. Semilla fija: el mismo comando da exactamente el mismo informe.`, '');
  out.push('## 4. Límites', '');
  out.push('- Mide la fuerza **relativa** entre niveles en el motor, no la diversión ni la dificultad que percibe una persona.', '- Los bots no negocian tratos (no hay lógica de respuesta), así que las partidas se deciden por compras, subastas y construcción.', '- Con pocas partidas los intervalos son anchos: un nivel nuevo debe medirse con cientos de partidas antes de afirmar que es más fuerte.', '');
  return out.join('\n');
}
