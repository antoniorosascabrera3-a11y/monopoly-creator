// Hilo de trabajo: pide partidas al hilo principal de una en una, las juega y devuelve el resultado.
import { parentPort } from 'node:worker_threads';
import { simulateGame } from './sim.ts';
import type { SimOptions, SimResult } from './types.ts';

type Job = { type: 'job'; index: number; options: SimOptions } | { type: 'stop' };
parentPort!.on('message', (m: Job) => {
  if (m.type === 'stop') { process.exit(0); }
  let result: SimResult;
  try { result = simulateGame(m.options); }
  catch (e) { parentPort!.postMessage({ type: 'error', index: m.index, message: (e as Error).stack ?? String(e) }); parentPort!.postMessage({ type: 'ready' }); return; }
  parentPort!.postMessage({ type: 'result', index: m.index, result });
  parentPort!.postMessage({ type: 'ready' });
});
parentPort!.postMessage({ type: 'ready' });
