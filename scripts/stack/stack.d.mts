// Tipos del stack de integración (stack.mjs). No importa `pg`: sql() devuelve filas planas.
export interface SqlResult<T = Record<string, unknown>> { rows: T[]; rowCount: number }

export interface StartStackOptions {
  /** Nombre de la instancia (carpeta run/<name>). Por defecto «default». */
  name?: string;
  /** Carpeta con las funciones (<dir>/<función>/index.ts). Por defecto supabase/functions del repo. */
  functionsDir?: string;
  /** Carpeta con las migraciones SQL. Por defecto supabase/migrations del repo. */
  migrationsDir?: string;
  /** Puerto del gateway (URL pública del «proyecto»). Por defecto uno libre. */
  port?: number;
  /** Reutiliza la base de datos de una ejecución anterior (solo si las migraciones no cambiaron). */
  keepDb?: boolean;
  /** true: los procesos no se matan al salir de este proceso (lo usa up.mjs). */
  detach?: boolean;
  /** Variables de entorno extra para las Edge Functions (STRIPE_SECRET_KEY, SITE_URL, …). */
  env?: Record<string, string>;
  /** Argumentos extra de `postgres -c` (por ejemplo para forzar fallos de escritura). */
  postgresArgs?: string[];
}

export interface StackHandle {
  name: string;
  /** Equivale a SUPABASE_URL del proyecto (gateway). */
  url: string;
  anonKey: string;
  serviceKey: string;
  jwtSecret: string;
  pgUrl: string;
  pgPort: number;
  runDir: string;
  logs: { postgres: string; postgrest: string; gateway: string; functions: Record<string, string> };
  functionsDir: string;
  migrationsDir: string;
  pids: { postgres?: number; postgrest?: number; gateway?: number; functions: Record<string, number> };
  ports: { gateway: number; postgres: number; postgrest: number; functions: Record<string, number> };
  /** Avisos del arranque (extensiones sustituidas, etc.). */
  notes: string[];
  sql<T = Record<string, unknown>>(query: string, params?: unknown[]): Promise<SqlResult<T>>;
  reloadSchema(): Promise<void>;
  /** Tamaño actual de un log («postgres», «postgrest», «gateway» o «fn:api»): sirve de punto de partida para readLog. */
  logOffset(which: string): number;
  readLog(which: string, from?: number): string;
  restartFunctions(extraEnv?: Record<string, string>): Promise<void>;
  stop(): Promise<void>;
  release(): Promise<void>;
}

export const REPO: string;
export const STACK_HOME: string;
export const JWT_SECRET: string;
export function startStack(opts?: StartStackOptions): Promise<StackHandle>;
export function stopStackByName(name?: string): Promise<void>;
export function makeKeys(secret?: string): { anon: string; service: string };
export function waitFor<T>(fn: () => T | Promise<T>, opts?: { timeout?: number; interval?: number; message?: string }): Promise<NonNullable<T>>;
