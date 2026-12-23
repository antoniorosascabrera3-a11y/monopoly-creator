// Tipos públicos del simulador. Todo es serializable a JSON: una partida se describe solo con `SimOptions`
// y se puede repetir exactamente (misma semilla ⇒ misma partida).
import type { Rules } from '../../supabase/functions/_shared/engine/index.ts';

/** Cómo se comporta un humano simulado.
 *  active: juega “como persona” (acciones legales al azar: construir, hipotecar, cartas, tratos…) · passive: solo lo mínimo
 *  (lanza, compra a veces, termina) · afk: nunca actúa (siempre vence el tiempo) · leaves: juega y luego abandona (resign)
 *  · drops: juega y luego se desconecta (pasa a ser afk). */
export type HumanPolicy = 'active' | 'passive' | 'afk' | 'leaves' | 'drops';
export const HUMAN_POLICIES: HumanPolicy[] = ['active', 'passive', 'afk', 'leaves', 'drops'];

export type PlayerSpec =
  | { kind: 'bot'; level: string; personality?: string }
  | { kind: 'human'; policy: HumanPolicy; /** turno (turnCount) a partir del cual abandona o se desconecta */ leaveAt?: number };

export type RuleOverrides = Partial<Rules>;

export type Driver = 'server' | 'direct';

export interface SimOptions {
  seed: number;
  /** 'classic' (40 casillas), 'extended' (48) o el id de un mapa temático (usa, nyc, la, … mexico). */
  boardId: string;
  players: PlayerSpec[];
  rules?: RuleOverrides;
  /** server: los bots solo juegan por el vencimiento del temporizador (`applyTimeout`), igual que el servidor real.
   *  direct: todos deciden con `botStep` y se aplican con `applyAction` (sirve para medir la IA sin la regla “sin humanos”). */
  driver?: Driver;
  /** auto: usa `applyTimeoutSafe` del motor si existe (lo que llamará el servidor); raw: siempre `applyTimeout` sin red de seguridad. */
  timeoutMode?: 'auto' | 'raw';
  maxSteps?: number;
  /** Cuántas jugadas previas se guardan en la traza de cada violación (8 por defecto; sube con --trace en --only). */
  traceSize?: number;
  /** Tope de rondas para partidas sin límite (maxTurns = 0): al llegar se corta y se marca `capped`. */
  maxRounds?: number;
  /** Cada cuántas transiciones se repite la jugada con el mismo estado del azar para comprobar que el motor es puro (0 = nunca). */
  purityEvery?: number;
  /** Comprueba que los bots no usan información oculta (orden de los mazos, cartas de los rivales). */
  hiddenInfo?: boolean;
  /** Frontera con la base de datos: `game_actions.user_id` es uuid. Si es 'uuid', cada acción de un id que no sea uuid (los bots) se cuenta. */
  actorColumn?: 'uuid' | 'text';
  /** Etiqueta libre (familia de la matriz) para los informes. */
  family?: string;
}

export type Severity = 'error' | 'warn' | 'info';
export interface Violation {
  code: string; severity: Severity; step: number; turnCount: number; message: string;
  /** Resumen compacto del estado y de las últimas jugadas, para reproducir y entender el caso. */
  snippet?: string;
}

export type Outcome = 'finished' | 'capped' | 'stalled' | 'crashed' | 'waiting';

export interface SimStats {
  steps: number; rounds: number; turnCount: number; virtualMs: number; maxJumpMs: number; maxActionsInTurn: number;
  botActions: Record<string, number>; humanActions: Record<string, number>; timeoutsHuman: number; timeoutsBot: number;
  auctions: number; trades: { proposed: number; accepted: number; rejected: number; countered: number; cancelled: number; toBots: number; toBotsIgnored: number };
  bankruptcies: number; resigns: number; idleReplaced: number; idleAbandoned: number;
  /** Acciones cuyo actor no es un uuid (los bots) — frontera con game_actions.user_id (uuid). */
  nonUuidActorActions: number;
  specialsUsed: number; eventsStarted: number; purityChecks: number; hiddenInfoChecks: number; safeActionChecks: number;
  /** Espera de un humano activo entre el final de su turno y el inicio del siguiente (tiempo virtual, ms). */
  humanWaitN: number; humanWaitSumMs: number; humanWaitMaxMs: number;
}

export interface SimResult {
  options: SimOptions;
  outcome: Outcome;
  endReason: string;
  winner: { id: string; kind: 'bot' | 'human' | 'none'; level?: string; replaced?: boolean } | null;
  stats: SimStats;
  violations: Violation[];
  /** Violaciones por código, contando también las que no se guardaron como ejemplo. */
  violationCounts: Record<string, number>;
  wallMs: number;
  /** Patrimonio final por jugador (para estadísticas de nivel). */
  finalWorth: { id: string; kind: 'bot' | 'human'; level?: string; worth: number; bankrupt: boolean; seat: number; turnPos: number }[];
}
