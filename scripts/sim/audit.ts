// Auditoría estática del código de decisión de los bots (solo Node: lee archivos).
// Un bot debe jugar con la misma información que un humano y de forma reproducible: no puede mirar el orden de los mazos,
// ni usar azar o reloj propios. Esta búsqueda de texto es una red de seguridad barata para los cambios futuros de la IA.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { AuditReport } from './report.ts';

export const FORBIDDEN = ['decks', 'Math.random', 'Date.now', 'crypto.', 'rollValue'];
export const REVIEW = ['.specials', '.audit', 'frozen'];
const BOT_FILE = /^(bots?|ai|strategy|personalit|magnate|campaign)\w*\.ts$/i;

export function auditBots(engineDir: string): AuditReport {
  const dir = resolve(engineDir); const files = readdirSync(dir).filter((f) => BOT_FILE.test(f)).sort();
  const findings: AuditReport['findings'] = [];
  for (const f of files) {
    const lines = readFileSync(join(dir, f), 'utf8').split('\n');
    lines.forEach((text, i) => {
      const code = text.replace(/\/\/.*$/, ''); // los comentarios no cuentan
      for (const token of FORBIDDEN) if (code.includes(token)) findings.push({ file: f, line: i + 1, token, text: text.trim(), kind: 'prohibido' });
      for (const token of REVIEW) if (code.includes(token)) findings.push({ file: f, line: i + 1, token, text: text.trim(), kind: 'revisar' });
    });
  }
  return { files, findings, forbidden: FORBIDDEN, review: REVIEW };
}
