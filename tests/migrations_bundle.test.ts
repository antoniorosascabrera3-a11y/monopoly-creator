// MIGRACIONES.sql es lo que se pega en el SQL Editor: debe contener, tal cual y en orden, TODAS las migraciones posteriores a la última ya aplicada en producción.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const LAST_DEPLOYED = '20261225000000';
const dir = 'supabase/migrations';
const lf = (t: string) => t.replace(/\r\n/g, '\n'); // en Windows, git puede entregar los archivos con CRLF: la comparación no debe depender de eso
const files = readdirSync(dir).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort();
const fresh = files.filter((f) => f.slice(0, 14) > LAST_DEPLOYED);

describe('MIGRACIONES.sql', () => {
  const bundle = lf(readFileSync('MIGRACIONES.sql', 'utf8'));
  it('incluye cada migración nueva, completa y en orden (si no, vuelve a ejecutar `node scripts/build-migrations.mjs`)', () => {
    let at = -1;
    for (const f of fresh) {
      const sql = lf(readFileSync(`${dir}/${f}`, 'utf8')).trimEnd();
      const i = bundle.indexOf(sql); expect(i, `falta ${f} en MIGRACIONES.sql`).toBeGreaterThan(at); at = i;
    }
  });
  it('no contiene nada destructivo: sin DROP TABLE, DROP COLUMN, TRUNCATE ni borrados masivos', () => {
    const noComments = bundle.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    const bodies = [...noComments.matchAll(/\$\$[\s\S]*?\$\$/g)].map((m) => m[0]);          // cuerpos de funciones (se ejecutan en operaciones concretas, no al migrar)
    const top = noComments.replace(/\$\$[\s\S]*?\$\$/g, '');                                // lo que se ejecuta AL MIGRAR
    for (const re of [/\bdrop\s+table\b/i, /\btruncate\b/i, /\bdrop\s+column\b/i, /\bdelete\s+from\b/i, /\bdrop\s+schema\b/i]) expect(top, String(re)).not.toMatch(re);
    // dentro de las funciones, todo borrado está acotado a UNA fila/sala concreta por parámetro (p_room, p_user…), nunca a tablas enteras
    for (const b of bodies) for (const m of b.matchAll(/delete\s+from\s+[\w.]+[^;]*;/gi)) expect(m[0], m[0]).toMatch(/where[^;]*\bp_\w+/i);
  });
  it('no lleva secretos ni claves', () => {
    expect(bundle).not.toMatch(/sk_(live|test)_[A-Za-z0-9]{10,}|whsec_[A-Za-z0-9]{10,}|eyJ[A-Za-z0-9_-]{20,}\./);
  });
});
