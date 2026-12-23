// Genera documentos de evidencia (Markdown en español) SOLO con lo medido en la ejecución: nada se escribe a mano ni se estima.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { StackHandle } from './stack';

export const fence = (v: unknown) => '```json\n' + JSON.stringify(v, null, 2) + '\n```';
export const lines = (xs: string[]) => '```\n' + (xs.length ? xs.join('\n') : '(sin líneas)') + '\n```';

export async function versions(stack: StackHandle) {
  const pg = (await stack.sql<{ v: string }>('select version() as v')).rows[0].v.split(',')[0];
  const home = process.env.STACK_HOME ?? '/home/claude/work/stack';
  const run = (cmd: string, args: string[]) => { try { return execFileSync(cmd, args, { encoding: 'utf8' }).trim().split('\n')[0]; } catch { return 'desconocida'; } };
  return { postgres: pg, postgrest: run(`${home}/bin/postgrest`, ['--version']), deno: run(`${home}/node_modules/deno/deno`, ['--version']) };
}

export function writeEvidence(file: string, markdown: string) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, markdown.endsWith('\n') ? markdown : markdown + '\n');
}
