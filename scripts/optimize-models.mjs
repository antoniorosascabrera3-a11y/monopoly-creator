// Prepara los .glb originales para la web: limpia el tablero, convierte materiales antiguos,
// reduce triángulos y texturas, y comprime. Uso:  node scripts/optimize-models.mjs <carpeta-con-los-glb-originales> [filtro]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, textureCompress, metalRough, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const SRC = process.argv[2] ?? 'originals';
const OUT = 'public/models';
const ONLY = process.argv[3] ? new RegExp(process.argv[3]) : null; // opcional: procesar solo los que coincidan, p. ej. "payaso|coupe"
const EXTRAS = /Dollar|^Dice|^House$|^Hotel$|^Iron$|^Thimble$|^Top Hat$|^Wheel Barrow$/i; // piezas sueltas dentro de moñopoly.glb

const JOBS = [
  { in: 'moñopoly.glb', out: 'board.glb', tex: 1024, dropNodes: EXTRAS, texQuality: 92 },
  { in: 'dice.glb', out: 'dice.glb', tex: 512 },
  { in: 'casa.glb', out: 'casa.glb' },
  { in: 'hotel.glb', out: 'hotel.glb' },
  // Habitaciones (escenarios). Comedor: se quitan maceta y planta del propio archivo (pesan 65k triángulos y estorban en la mesa).
  { in: 'modern_dining_room.glb', out: 'room1.glb', tex: 768, texQuality: 80, dropNodes: /^(Pot|Plant)_/i },
  // El apartamento (modern_apartment_interior.glb) es una maqueta de arquitectura con losas y cristales superpuestos y sin mesa: no se usa.
  // Habitaciones adicionales (cada una se limita a ~150 mil triángulos y texturas de 1024 px).
  { in: 'game_room_relax.glb', out: 'room2.glb', tex: 1024, texQuality: 78, maxTris: 150000 },
  { in: 'dormitory.glb', out: 'room3.glb', tex: 1024, texQuality: 78, maxTris: 150000 },
  { in: 'sunset_bedroom.glb', out: 'room4.glb', tex: 1024, texQuality: 78, maxTris: 150000 },
  { in: 'interior_20.glb', out: 'room5.glb', tex: 1024, texQuality: 78, maxTris: 150000 },
  { in: 'interrogation_room.glb', out: 'room6.glb', tex: 1024, texQuality: 78, maxTris: 150000 },
  { in: 'futuristic_room.glb', out: 'room7.glb', tex: 1024, texQuality: 78, maxTris: 150000 },
  // Para otra habitación: añade aquí su trabajo (in → roomN.glb) y su entrada en src/utils/rooms3d.ts y src/utils/roomList.ts.
  ...['payaso', 'clasico', 'deportivo', 'combi', 'coupe', 'futurista'].map((n) => ({ in: `${n}.glb`, out: `${n}.glb`, tex: 512, maxTris: 30000 })),
];

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const countTris = (doc) => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((k, p) => k + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);
const kb = (f) => (fs.statSync(f).size / 1024).toFixed(0).padStart(6) + ' KB';

fs.mkdirSync(OUT, { recursive: true });
for (const job of JOBS) {
  if (ONLY && !ONLY.test(job.out)) continue;
  const inFile = path.join(SRC, job.in); const outFile = path.join(OUT, job.out);
  const doc = await io.read(inFile); const before = countTris(doc);
  if (job.dropNodes) for (const n of doc.getRoot().listNodes()) if (job.dropNodes.test(n.getName())) n.dispose();
  const steps = [];
  try { steps.push(metalRough()); } catch { /* sin spec/gloss */ }
  steps.push(prune(), dedup());
  if (job.maxTris && before > job.maxTris) steps.push(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: job.maxTris / before, error: 0.02 }));
  if (job.tex) steps.push(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [job.tex, job.tex], quality: job.texQuality ?? 82 }));
  steps.push(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await doc.transform(...steps);
  await io.write(outFile, doc);
  console.log(`${job.in.padEnd(14)} → ${job.out.padEnd(13)} ${kb(inFile)} → ${kb(outFile)} | triángulos ${Math.round(before)} → ${Math.round(countTris(doc))}`);
}
