// Matriz de partidas: describe de forma determinista (semilla base + índice) qué partidas se juegan.
// Cada entrada es un `SimOptions` completo; con el mismo --seed y --games se obtiene SIEMPRE la misma matriz.
import { modeConfig, type Mode } from '../../supabase/functions/_shared/engine/index.ts';
import { BOARD_IDS, playerCap } from './sim.ts';
import { LEVELS } from './levels.ts';
import { Rng, hashSeed } from './rng.ts';
import type { HumanPolicy, PlayerSpec, RuleOverrides, SimOptions } from './types.ts';

export interface MatrixEntry { index: number; family: string; options: SimOptions }

export const FAMILIES = [
  { id: 'A-bots-y-un-humano', weight: 30, text: '1 humano (activo o pasivo) + bots, 2 a 8 jugadores, niveles puros o mezclados' },
  { id: 'B-maximo-de-bots', weight: 8, text: '1 humano + el máximo de bots que admite el mapa (7 en el clásico, 5 en los de 48 casillas)' },
  { id: 'C-varios-humanos', weight: 12, text: '2 o 3 humanos activos (tratos entre ellos y hacia bots) + bots' },
  { id: 'D-ausentes-y-abandonos', weight: 14, text: 'Humanos ausentes (afk), que se desconectan o abandonan; reemplazo por bot y modo competitivo' },
  { id: 'E-deudas-imposibles', weight: 10, text: 'Dinero inicial bajo, multas y sin hipotecas: deudas que no se pueden pagar y bancarrotas en cadena' },
  { id: 'F-IA-directa', weight: 11, text: 'IA contra IA con la misma decisión de los bots (sin temporizadores): mide el nivel de cada bot' },
  { id: 'G-sin-limite', weight: 5, text: 'Sin límite de turnos (maxTurns = 0): comprueba si las partidas con bots terminan' },
  { id: 'H-modos-especiales', weight: 10, text: 'Modos rápido, millonario, supervivencia, caos y competitivo con bots y humanos' },
] as const;

const pickWeighted = (rng: Rng) => {
  const total = FAMILIES.reduce((n, f) => n + f.weight, 0); let r = rng.next() * total;
  for (const f of FAMILIES) { r -= f.weight; if (r < 0) return f.id; }
  return FAMILIES[0].id;
};

/** Cada bloque de 16 partidas consecutivas recorre los 16 mapas una vez, en orden distinto. */
const boardFor = (base: number, i: number) => new Rng(hashSeed(base, 'mapas', Math.floor(i / BOARD_IDS.length))).shuffle(BOARD_IDS)[i % BOARD_IDS.length];

function botSpecs(rng: Rng, n: number, mix: 'pure' | 'mixed', pureLevel: string): PlayerSpec[] {
  return Array.from({ length: n }, () => ({ kind: 'bot' as const, level: mix === 'pure' ? pureLevel : rng.pick(LEVELS) }));
}

function baseRules(rng: Rng, o: { timers?: boolean; limit?: boolean } = {}): RuleOverrides {
  const r: RuleOverrides = {
    startMoney: rng.pick([1500, 1500, 1500, 800, 3000]), auctions: rng.chance(0.8), mortgages: rng.chance(0.85),
    specialCards: rng.chance(0.7), specialLevel: rng.pick(['safe', 'normal', 'normal', 'chaos'] as const),
    events: rng.chance(0.3), eventEvery: rng.pick([2, 3, 5]), botReplace: rng.chance(0.5),
    maxTurns: o.limit === false ? 0 : rng.pick([20, 30, 40, 60]),
    rollSeconds: rng.pick([10, 20, 30]), manageSeconds: rng.pick([30, 60]),
  };
  if (o.timers !== false && rng.chance(0.08)) { r.rollSeconds = 0; r.manageSeconds = 0; } // sin límite de tiempo
  return r;
}

/** Cantidad de jugadores: uniforme de 2 al máximo, con más peso en 6–8 cuando el mapa admite 8 (solo el clásico de 40 casillas). */
const pickN = (rng: Rng, cap: number) => (cap >= 8 && rng.chance(0.5) ? rng.pick([6, 7, 7, 8]) : 2 + rng.int(cap - 1));

const MODES: Mode[] = ['fast', 'millionaire', 'survival', 'chaos', 'competitive'];

export function buildMatrix(total: number, baseSeed: number): MatrixEntry[] {
  const out: MatrixEntry[] = [];
  const push = (family: string, options: Omit<SimOptions, 'seed' | 'family'>) => { const index = out.length; out.push({ index, family, options: { ...options, seed: hashSeed(baseSeed, index), family } }); };

  // 1) cobertura mínima obligatoria (siempre se juega, en este orden)
  const must: Array<() => void> = [];
  for (const level of LEVELS) for (const policy of ['active', 'passive'] as HumanPolicy[]) {
    must.push(() => push('B-maximo-de-bots', { boardId: 'classic', players: [{ kind: 'human', policy }, ...botSpecs(new Rng(0), 7, 'pure', level)], rules: { maxTurns: 40, specialCards: true, auctions: true } }));
  }
  for (const b of BOARD_IDS) {
    const cap = playerCap(b);
    must.push(() => push('B-maximo-de-bots', { boardId: b, players: [{ kind: 'human', policy: 'active' }, ...botSpecs(new Rng(hashSeed(baseSeed, b)), cap - 1, 'mixed', LEVELS[0])], rules: { maxTurns: 30, specialCards: true, events: true, eventEvery: 3, auctions: true } }));
  }
  for (const m of must) if (out.length < total) m();

  // 2) el resto, por familias con pesos
  while (out.length < total) {
    const i = out.length; const rng = new Rng(hashSeed(baseSeed, 'entrada', i)); const family = pickWeighted(rng); const boardId = rng.chance(family === 'B-maximo-de-bots' ? 0.5 : 0.12) ? 'classic' : boardFor(baseSeed, i); const cap = playerCap(boardId);
    const mix = rng.chance(0.5) ? 'pure' : 'mixed'; const pureLevel = LEVELS[i % LEVELS.length];
    switch (family) {
      case 'A-bots-y-un-humano': {
        const n = pickN(rng, cap); const pol: HumanPolicy = rng.pick(['active', 'active', 'passive', 'leaves', 'drops']);
        push(family, { boardId, players: [{ kind: 'human', policy: pol }, ...botSpecs(rng, n - 1, mix, pureLevel)], rules: baseRules(rng) }); break;
      }
      case 'B-maximo-de-bots':
        push(family, { boardId, players: [{ kind: 'human', policy: rng.pick(['active', 'passive']) }, ...botSpecs(rng, cap - 1, mix, pureLevel)], rules: baseRules(rng) }); break;
      case 'C-varios-humanos': {
        const humans = 2 + rng.int(2); const bots = cap >= 8 && rng.chance(0.4) ? cap - humans : rng.int(Math.max(1, cap - humans)); const players: PlayerSpec[] = [...Array.from({ length: humans }, () => ({ kind: 'human' as const, policy: rng.pick<HumanPolicy>(['active', 'active', 'active', 'passive']) })), ...botSpecs(rng, bots, mix, pureLevel)];
        push(family, { boardId, players: rng.shuffle(players), rules: baseRules(rng) }); break;
      }
      case 'D-ausentes-y-abandonos': {
        const humans = 2 + rng.int(2); const pols = Array.from({ length: humans }, (_, k) => (k === 0 ? rng.pick<HumanPolicy>(['afk', 'drops', 'leaves']) : rng.pick<HumanPolicy>(['active', 'afk', 'leaves', 'drops', 'passive'])));
        const bots = rng.int(Math.max(1, cap - humans)); const competitive = rng.chance(0.4);
        const rules: RuleOverrides = { ...baseRules(rng, { timers: false }), rollSeconds: rng.pick([5, 10, 20]), manageSeconds: rng.pick([10, 30, 60]), mode: competitive ? 'competitive' : 'classic', botReplace: competitive ? false : rng.chance(0.6), auctions: rng.chance(0.85) };
        push(family, { boardId, players: rng.shuffle<PlayerSpec>([...pols.map((policy) => ({ kind: 'human' as const, policy })), ...botSpecs(rng, bots, mix, pureLevel)]), rules }); break;
      }
      case 'E-deudas-imposibles': {
        const n = pickN(rng, cap); const humans = rng.chance(0.3) ? 2 : 1;
        const rules: RuleOverrides = { ...baseRules(rng), startMoney: rng.pick([100, 200, 300, 500]), goSalary: rng.pick([0, 25, 50]), jailFine: rng.pick([100, 200, 400]), mortgages: rng.chance(0.4), maxTurns: rng.pick([40, 60]) };
        push(family, { boardId, players: rng.shuffle<PlayerSpec>([...Array.from({ length: humans }, () => ({ kind: 'human' as const, policy: rng.pick<HumanPolicy>(['active', 'passive', 'active']) })), ...botSpecs(rng, Math.max(1, n - humans), mix, pureLevel)]), rules }); break;
      }
      case 'F-IA-directa': {
        const copies = Math.max(1, Math.min(Math.floor(cap / LEVELS.length), rng.pick([1, 1, 2]))); const players: PlayerSpec[] = [];
        for (let c = 0; c < copies; c++) for (const level of LEVELS) players.push({ kind: 'bot', level });
        push(family, { boardId, driver: 'direct', players: rng.shuffle(players), maxRounds: 150, rules: { ...baseRules(rng), maxTurns: rng.pick([0, 60, 120]), botReplace: false } }); break;
      }
      case 'G-sin-limite': {
        const n = 2 + rng.int(Math.min(cap - 1, 4));
        push(family, { boardId, maxRounds: 100, players: [{ kind: 'human', policy: 'active' }, ...botSpecs(rng, n - 1, mix, pureLevel)], rules: { ...baseRules(rng, { limit: false }), maxTurns: 0 } }); break;
      }
      default: { // H-modos-especiales
        const mode = rng.pick(MODES); const n = pickN(rng, cap); const humans = rng.chance(0.3) ? 2 : 1;
        const rules: RuleOverrides = { ...modeConfig(mode).rules, ...(mode === 'millionaire' ? {} : {}) }; if (rules.maxTurns === 0 || rules.maxTurns === undefined) rules.maxTurns = rng.pick([40, 60]);
        push(family, { boardId, players: rng.shuffle<PlayerSpec>([...Array.from({ length: humans }, () => ({ kind: 'human' as const, policy: rng.pick<HumanPolicy>(['active', 'passive']) })), ...botSpecs(rng, Math.max(1, n - humans), mix, pureLevel)]), rules }); break;
      }
    }
  }
  return out;
}

/**
 * Matriz reducida y barata para la prueba automática (`npm test`): reparte `count` partidas entre las familias, sin los
 * mapas más pesados, con partidas de como máximo 12 rondas. Es determinista como la completa.
 */
export function quickMatrix(count: number, baseSeed: number): MatrixEntry[] {
  const pool = buildMatrix(count * 14, baseSeed).filter((e) => e.options.players.length <= 6);
  const byFamily = new Map<string, MatrixEntry[]>();
  for (const e of pool) { const l = byFamily.get(e.family) ?? []; l.push(e); byFamily.set(e.family, l); }
  const picked: MatrixEntry[] = []; let k = 0;
  while (picked.length < count) {
    let added = false;
    for (const list of byFamily.values()) { if (list[k] && picked.length < count) { picked.push(list[k]); added = true; } }
    if (!added) break; k++;
  }
  return picked.map((e, index) => ({
    index, family: e.family,
    options: { ...e.options, maxRounds: 25, rules: { ...e.options.rules, maxTurns: Math.min(e.options.rules?.maxTurns || 12, 12) } },
  }));
}
