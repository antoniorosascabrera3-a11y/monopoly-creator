// Niveles (y personalidades) de bot que prueba el simulador. UNA sola fuente:
//   1) variable de entorno SIM_LEVELS="easy,normal,hard" (o el argumento --levels de run.ts),
//   2) si no, se leen en tiempo de ejecución del propio motor (claves de BOT_THINK_MS u otra lista exportada),
//   3) si no, easy/normal/hard.
// Así, cuando la Fase 4 amplíe los niveles del motor, el simulador los prueba solo, sin tocar este archivo.
import * as Engine from '../../supabase/functions/_shared/engine/index.ts';

const FALLBACK = ['easy', 'normal', 'hard'];

function listFrom(v: unknown): string[] | null {
  if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string')) return v as string[];
  if (v && typeof v === 'object' && !Array.isArray(v)) { const k = Object.keys(v as object); if (k.length) return k; }
  return null;
}

function fromEngine(names: string[]): string[] | null {
  const E = Engine as unknown as Record<string, unknown>;
  for (const n of names) { const l = listFrom(E[n]); if (l) return l; }
  return null;
}

function fromEnv(name: string): string[] | null {
  const raw = typeof process !== 'undefined' ? process.env?.[name] : undefined;
  const l = raw ? raw.split(',').map((x) => x.trim()).filter(Boolean) : [];
  return l.length ? l : null;
}

export const LEVEL_SOURCE = { value: '' };
function resolveLevels(): string[] {
  const e = fromEnv('SIM_LEVELS'); if (e) { LEVEL_SOURCE.value = 'SIM_LEVELS'; return e; }
  const m = fromEngine(['BOT_LEVELS', 'BOT_LEVEL_IDS', 'BOT_THINK_MS']); if (m) { LEVEL_SOURCE.value = 'motor (en tiempo de ejecución)'; return m; }
  LEVEL_SOURCE.value = 'valores por defecto'; return FALLBACK;
}
/** Niveles de bot que se simulan. */
export const LEVELS: string[] = resolveLevels();

/** Personalidades (solo existen cuando el motor las exporta; hoy no hay ninguna). */
export const PERSONALITIES: string[] = fromEnv('SIM_PERSONALITIES') ?? fromEngine(['BOT_PERSONALITIES', 'BOT_PERSONALITY_IDS']) ?? [];
