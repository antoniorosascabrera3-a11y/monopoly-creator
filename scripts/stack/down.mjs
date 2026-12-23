#!/usr/bin/env node
// Para el stack local que arrancó up.mjs (solo los procesos registrados en run/<nombre>/state.json).
//   node scripts/stack/down.mjs [--name default]
import { stopStackByName } from './stack.mjs';
const args = process.argv.slice(2);
const i = args.indexOf('--name');
const name = i >= 0 ? args[i + 1] : 'default';
await stopStackByName(name);
console.log(`Stack «${name}» parado.`);
process.exit(0);
