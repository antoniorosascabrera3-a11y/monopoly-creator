// Repro mínima (solo motor, sin base de datos): un postor AUSENTE que no tiene el turno deja la partida sin salida.
//   node scripts/sim/repro/f01-subasta-colgada.ts
// Resultado esperado tras corregir el motor: «OK». Hoy imprime «BLOQUEADA» y termina con código 1.
import { reproF01 } from './f01.ts';
const r = reproF01();
console.log({ fase: r.phase, subasta: r.hasAuction, eliminado: r.eliminated });
if (r.stuck) { console.log(`BLOQUEADA: ${r.detail}`); process.exitCode = 1; } else console.log('OK');
