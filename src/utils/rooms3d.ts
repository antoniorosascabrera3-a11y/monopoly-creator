import * as THREE from 'three';

/* ───────── Habitaciones 3D ─────────
   Cada habitación es un .glb en public/models/. Al cargarla se inspecciona su jerarquía (traverse), se localiza la mesa
   principal, se calcula la caja de su superficie superior y se escala/posiciona TODA la habitación para que el tablero
   (que siempre mide 1500 unidades y tiene su base en y = 0) quede centrado y apoyado justo sobre la mesa.
   Lo que estorba sobre la mesa (macetas, floreros…) se oculta con reglas por habitación. */

export interface RoomDef {
  id: string;
  label: string;
  /** Nombre del .glb en public/models/ (sin extensión). */
  file: string;
  /** Unidades del modelo por metro real (1 = metros, 1000 = milímetros). Se usa para dimensionar el tablero. */
  unitsPerMeter: number;
  /** Nombres de la mesa principal (se prefieren sus superficies al buscar). */
  tableNames?: RegExp;
  /** Mallas que se ocultan siempre: por nombre exacto/expresión o por número (#n = orden de recorrido de las mallas). */
  hideNames?: RegExp[];
  hideIndexes?: number[];
  /** Nombres que nunca se ocultan automáticamente. */
  keepNames?: RegExp[];
  /** Ocultar automáticamente adornos pequeños que estén sobre la mesa dentro de la zona del tablero (macetas, floreros…). */
  autoClean?: boolean;
  /** Si se conoce la mesa, se evita la detección: y de la superficie y centro/tamaño, en unidades del modelo. */
  tableOverride?: { topY: number; cx: number; cz: number; w: number; d: number };
  /** Largo (m) que tendrá el lado del tablero. Por defecto, 88 % del lado corto de la mesa (entre 0,45 y 1,2 m). */
  boardMeters?: number;
  /** Giro (rad) de la habitación sobre el eje vertical. */
  yaw?: number;
  /** Límite de la cámara: ángulo polar máximo (grados) para no meterse entre los muebles. */
  maxPolarDeg?: number;
  /** Límites de la cámara en metros reales respecto del centro de la mesa. */
  maxCamHeightM?: number;
  maxCamRadiusM?: number;
  /** Caja interior (unidades del modelo) para impedir que la cámara atraviese paredes; por defecto se deduce de suelo/paredes/techo. */
  interior?: { minX: number; maxX: number; minZ: number; maxZ: number; floorY: number; ceilY: number };
  /** Luz: intensidades para este escenario. */
  env?: number; hemi?: number; sun?: number; exposure?: number;
  /** Color de fondo (fuera de las ventanas). */
  background?: string;
  experimental?: boolean;
}

export const STUDIO_ID = 'studio';

/** Mapa de ajustes por habitación. Para ocultar cualquier malla extra: añade su nombre a `hideNames` o su número a `hideIndexes`.
 *  Para añadir otra habitación: copia su .glb a public/models/, pásalo por scripts/optimize-models.mjs y añade una entrada aquí. */
export const ROOMS: RoomDef[] = [
  {
    id: 'room1', label: 'Comedor moderno', file: 'room1', unitsPerMeter: 1,
    tableNames: /table|mesa/i,
    // maceta y planta (ya vienen retiradas del .glb optimizado; por si usas el original) y la lámpara colgante, que tapa la vista cenital
    hideNames: [/^(Pot|Plant)_/i, /^Light(Chrome|Glass)_/i, /^Roof_/i], // sin lámpara ni techo, la cámara cenital queda libre
    autoClean: true, maxPolarDeg: 70, maxCamHeightM: 3.4, maxCamRadiusM: 2.7,
    env: 0.9, hemi: 0.9, sun: 0.9, background: '#d8dde0',
  },
  // ── Habitaciones adicionales. `tableOverride` fija la zona donde va el tablero (y de la superficie, centro y tamaño, en metros del modelo). ──
  { id: 'room2', label: 'Sala de juegos', file: 'room2', unitsPerMeter: 1, autoClean: true, boardMeters: 1.0, maxPolarDeg: 72, maxCamHeightM: 3.2, maxCamRadiusM: 3.2,
    tableOverride: { topY: 0.35, cx: -1.98, cz: -3.115, w: 1.91, d: 1.15 }, env: 0.9, hemi: 0.9, sun: 0.9, background: '#d8d4cc' },
  { id: 'room3', label: 'Dormitorio', file: 'room3', unitsPerMeter: 1, autoClean: true, boardMeters: 0.6, maxPolarDeg: 72, maxCamHeightM: 2.2, maxCamRadiusM: 2.0,
    tableOverride: { topY: 0.43, cx: -0.725, cz: 0.715, w: 0.47, d: 1.19 }, interior: { minX: -2.4, maxX: 1.8, minZ: -3.3, maxZ: 4.1, floorY: 0, ceilY: 2.9 }, env: 0.9, hemi: 0.9, sun: 0.9, background: '#d8dde0' },
  { id: 'room4', label: 'Cuarto al atardecer', file: 'room4', unitsPerMeter: 1, autoClean: true, boardMeters: 0.56, maxPolarDeg: 72, maxCamHeightM: 2.4, maxCamRadiusM: 2.4,
    tableOverride: { topY: 0.46, cx: 0.08, cz: 0.415, w: 0.96, d: 0.73 }, env: 0.9, hemi: 0.9, sun: 0.9, background: '#e4cdb5' },
  { id: 'room5', label: 'Interior moderno', file: 'room5', unitsPerMeter: 2, autoClean: true, boardMeters: 0.8, maxPolarDeg: 72, maxCamHeightM: 3.4, maxCamRadiusM: 3.0,
    tableOverride: { topY: 1.62, cx: 3.64, cz: 0.11, w: 1.7, d: 3.8 }, env: 0.9, hemi: 0.9, sun: 0.9, background: '#d8dde0' },
  { id: 'room6', label: 'Sala de interrogatorio', file: 'room6', unitsPerMeter: 100, tableNames: /table/i, autoClean: true, maxPolarDeg: 72, maxCamHeightM: 2.4, maxCamRadiusM: 2.4,
    env: 0.9, hemi: 0.9, sun: 0.9, background: '#1c1c1e' },
  { id: 'room7', label: 'Habitación futurista', file: 'room7', unitsPerMeter: 1, autoClean: true, boardMeters: 0.7, maxPolarDeg: 72, maxCamHeightM: 2.5, maxCamRadiusM: 2.4,
    tableOverride: { topY: 0.85, cx: 0.09, cz: -0.29, w: 0.8, d: 1.34 }, env: 0.9, hemi: 0.9, sun: 0.9, background: '#101820' },
];
export const roomById = (id: string) => ROOMS.find((r) => r.id === id) ?? null;

/** Regla genérica para decoración que suele estorbar sobre una mesa. */
const CLUTTER = /(^|[^a-z])(pot|plant|maceta|planta|vase|vaso|florero|flower|flor|jarr[oó]n|decor|candle|vela|bowl|fruit)/i;
const STRUCTURE = /wall|floor|roof|ceil|suelo|piso|pared|techo|backdrop|window|ventana|door|puerta|curtain|cortina|carpet|alfombra/i;

export interface PreparedRoom {
  /** Grupo listo para añadir a la escena: ya escalado y colocado con el centro de la mesa en el origen y la cara superior en y = 0. */
  group: THREE.Group;
  scale: number;
  table: { topY: number; cx: number; cz: number; w: number; d: number; source: string };
  boardMeters: number;
  hidden: string[];
  /** Caja que contiene la cámara (coordenadas del mundo, ya escaladas). */
  camBox: THREE.Box3;
  report: string[];
}

interface Tri { y: number; x0: number; x1: number; z0: number; z1: number; cx: number; cz: number; area: number; mesh: THREE.Mesh }

/** Triángulos que miran hacia arriba (en el sistema del modelo, ya con las transformaciones de los nodos aplicadas). */
function upwardTriangles(meshes: THREE.Mesh[]): Tri[] {
  const out: Tri[] = []; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute('position'); if (!pos) continue; const idx = mesh.geometry.getIndex(); const m = mesh.matrixWorld;
    const count = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(m); b.fromBufferAttribute(pos, i1).applyMatrix4(m); c.fromBufferAttribute(pos, i2).applyMatrix4(m);
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)); const len = n.length(); if (len < 1e-12) continue;
      const ny = n.y / len; if (ny < 0.92) continue;
      out.push({ y: (a.y + b.y + c.y) / 3, x0: Math.min(a.x, b.x, c.x), x1: Math.max(a.x, b.x, c.x), z0: Math.min(a.z, b.z, c.z), z1: Math.max(a.z, b.z, c.z), cx: (a.x + b.x + c.x) / 3, cz: (a.z + b.z + c.z) / 3, area: len / 2, mesh });
    }
  }
  return out;
}

/** Busca la superficie horizontal de mesa más adecuada (a 55–100 cm del suelo, la mayor y más cercana al centro). */
function detectTable(meshes: THREE.Mesh[], def: RoomDef, bounds: THREE.Box3): { table: PreparedRoom['table']; floorY: number } | null {
  const upm = def.unitsPerMeter; const tris = upwardTriangles(meshes); if (!tris.length) return null;
  // suelo: el nivel más bajo que acumula área apreciable
  const bin = 0.02 * upm; const hist = new Map<number, number>();
  for (const t of tris) { const k = Math.round(t.y / bin); hist.set(k, (hist.get(k) ?? 0) + t.area); }
  const maxA = Math.max(...hist.values()); let floorK = Infinity;
  for (const [k, a] of hist) if (a >= maxA * 0.1 && k < floorK) floorK = k;
  const floorY = def.interior?.floorY ?? floorK * bin;
  const lo = floorY + 0.55 * upm, hi = floorY + 1.0 * upm;
  const cand = tris.filter((t) => t.y >= lo && t.y <= hi);
  if (!cand.length) return null;
  // agrupar por altura (3 cm) y, dentro de cada altura, por contigüidad en una rejilla de 5 cm
  const cell = 0.05 * upm; const groups = new Map<number, Tri[]>();
  for (const t of cand) { const k = Math.round(t.y / (0.03 * upm)); const g = groups.get(k); if (g) g.push(t); else groups.set(k, [t]); }
  const cx0 = (bounds.min.x + bounds.max.x) / 2, cz0 = (bounds.min.z + bounds.max.z) / 2; const span = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
  let best: { score: number; list: Tri[] } | null = null;
  for (const list of groups.values()) {
    const cells = new Map<string, Tri[]>();
    for (const t of list) { const key = `${Math.floor(t.cx / cell)},${Math.floor(t.cz / cell)}`; const l = cells.get(key); if (l) l.push(t); else cells.set(key, [t]); }
    const seen = new Set<string>();
    for (const start of cells.keys()) {
      if (seen.has(start)) continue; const comp: Tri[] = []; const stack = [start]; seen.add(start);
      while (stack.length) {
        const k = stack.pop()!; comp.push(...cells.get(k)!); const [ix, iz] = k.split(',').map(Number);
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { const nk = `${ix + dx},${iz + dz}`; if (cells.has(nk) && !seen.has(nk)) { seen.add(nk); stack.push(nk); } }
      }
      const area = comp.reduce((s, t) => s + t.area, 0) / (upm * upm); // m²
      if (area < 0.25) continue; // menos de 0,25 m²: no es una mesa
      const x0 = Math.min(...comp.map((t) => t.x0)), x1 = Math.max(...comp.map((t) => t.x1)), z0 = Math.min(...comp.map((t) => t.z0)), z1 = Math.max(...comp.map((t) => t.z1));
      const named = def.tableNames && comp.some((t) => def.tableNames!.test(t.mesh.name) || def.tableNames!.test(t.mesh.parent?.name ?? '')) ? 4 : 1;
      const dist = Math.hypot((x0 + x1) / 2 - cx0, (z0 + z1) / 2 - cz0) / span;
      const score = area * named / (1 + 3 * dist);
      if (!best || score > best.score) best = { score, list: comp };
    }
  }
  if (!best) return null;
  const L = best.list; const w8 = L.reduce((s, t) => s + t.area, 0);
  const topY = L.reduce((s, t) => s + t.y * t.area, 0) / w8;
  const x0 = Math.min(...L.map((t) => t.x0)), x1 = Math.max(...L.map((t) => t.x1)), z0 = Math.min(...L.map((t) => t.z0)), z1 = Math.max(...L.map((t) => t.z1));
  return { floorY, table: { topY, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, source: L[0].mesh.name || 'superficie horizontal' } };
}

const meshesOf = (root: THREE.Object3D) => { const l: THREE.Mesh[] = []; root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry) l.push(m); }); return l; };

/**
 * Prepara una habitación recién clonada: limpia, localiza la mesa, escala y coloca.
 * `template` debe ser un clon propio (se modifica su visibilidad y materiales).
 */
export function prepareRoom(room: THREE.Object3D, def: RoomDef, boardSize: number): PreparedRoom {
  const report: string[] = []; const hidden: string[] = [];
  room.updateMatrixWorld(true);
  const meshes = meshesOf(room);

  // materiales: los PNG con transparencia (cristales) se recortan con borde suave; ambos lados visibles
  for (const mesh of meshes) for (const mat of [mesh.material].flat() as THREE.MeshStandardMaterial[]) {
    if (mat.map && !mat.userData.roomTuned) { mat.alphaTest = 0.4; mat.alphaToCoverage = true; mat.needsUpdate = true; }
    mat.userData.roomTuned = true;
  }

  // 1) ocultar lo configurado
  meshes.forEach((m, i) => {
    if (def.hideIndexes?.includes(i) || def.hideNames?.some((re) => re.test(m.name) || re.test(m.parent?.name ?? ''))) { m.visible = false; hidden.push(m.name || `#${i}`); }
  });
  const visible = () => meshes.filter((m) => m.visible);

  // 2) caja total y mesa
  const total = new THREE.Box3(); for (const m of visible()) total.union(new THREE.Box3().setFromObject(m));
  const upm = def.unitsPerMeter;
  let det = def.tableOverride ? { floorY: def.interior?.floorY ?? total.min.y, table: { ...def.tableOverride, source: 'configurada' } } : detectTable(visible(), def, total);
  if (!det) { // sin superficie reconocible: se usa el centro de la habitación a 75 cm del suelo
    const cx = (total.min.x + total.max.x) / 2, cz = (total.min.z + total.max.z) / 2;
    det = { floorY: total.min.y, table: { topY: total.min.y + 0.75 * upm, cx, cz, w: 1.2 * upm, d: 1.2 * upm, source: 'sin mesa detectada (centro de la habitación)' } };
    report.push('No se encontró una mesa: se usa el centro de la habitación.');
  }
  const t = det.table; const floorY = det.floorY;
  const shortM = Math.min(t.w, t.d) / upm; const boardM = def.boardMeters ?? THREE.MathUtils.clamp(shortM * 0.88, 0.45, 1.2);
  const footprint = new THREE.Box3(
    new THREE.Vector3(t.cx - (boardM * upm) / 2, t.topY, t.cz - (boardM * upm) / 2),
    new THREE.Vector3(t.cx + (boardM * upm) / 2, t.topY + 2 * upm, t.cz + (boardM * upm) / 2));

  // 3) limpieza automática: adornos pequeños sobre la mesa, dentro de la zona del tablero
  if (def.autoClean) {
    for (const m of visible()) {
      if (def.keepNames?.some((re) => re.test(m.name))) continue;
      const bb = new THREE.Box3().setFromObject(m); if (bb.isEmpty()) continue;
      const overlapsXZ = bb.min.x < footprint.max.x && bb.max.x > footprint.min.x && bb.min.z < footprint.max.z && bb.max.z > footprint.min.z;
      if (!overlapsXZ) continue;
      const sitsOnTable = bb.min.y >= t.topY - 0.03 * upm && bb.min.y <= t.topY + 0.45 * upm; // apoyado sobre la mesa
      if (!sitsOnTable) continue;
      const sz = bb.getSize(new THREE.Vector3()); const big = Math.max(sz.x, sz.z) > boardM * upm * 1.6;
      const named = CLUTTER.test(m.name) || CLUTTER.test(m.parent?.name ?? '');
      if ((named || !STRUCTURE.test(m.name)) && !big) { m.visible = false; hidden.push(m.name || 'malla'); }
    }
  }
  if (hidden.length) report.push(`Ocultado: ${[...new Set(hidden)].join(', ')}`);

  // 4) escala y posición: el tablero (1500) mide boardM metros ⇒ 1 m del modelo = 1500 / boardM unidades
  const s = boardSize / (boardM * upm);
  const holder = new THREE.Group(); holder.rotation.y = def.yaw ?? 0;
  room.scale.setScalar(s); room.position.set(-s * t.cx, -s * t.topY, -s * t.cz); holder.add(room);
  holder.updateMatrixWorld(true);

  // 5) caja de la cámara (en el mundo)
  const inter = def.interior; const structural = new THREE.Box3(); let found = false;
  if (!inter) for (const m of meshes) if (/wall|floor|roof|ceil|suelo|piso|pared|techo/i.test(m.name) && !/backdrop/i.test(m.name)) { structural.union(new THREE.Box3().setFromObject(m)); found = true; }
  const box = new THREE.Box3();
  if (inter) box.set(new THREE.Vector3(inter.minX, floorY, inter.minZ), new THREE.Vector3(inter.maxX, inter.ceilY, inter.maxZ));
  else if (found) box.copy(structural); else box.copy(total);
  const world = box.clone().applyMatrix4(room.matrixWorld);
  // límites adicionales por radio/altura respecto de la mesa (en metros reales)
  const mUnits = boardSize / boardM; // unidades del mundo por metro real
  const camBox = new THREE.Box3(world.min.clone(), world.max.clone());
  if (def.maxCamRadiusM) { const r = def.maxCamRadiusM * mUnits; camBox.min.x = Math.max(camBox.min.x, -r); camBox.max.x = Math.min(camBox.max.x, r); camBox.min.z = Math.max(camBox.min.z, -r); camBox.max.z = Math.min(camBox.max.z, r); }
  camBox.min.y = Math.max(camBox.min.y, 0.04 * mUnits);
  const hMax = def.maxCamHeightM ? def.maxCamHeightM * mUnits : camBox.max.y - 0.2 * mUnits; // sin techo (o configurado) se permite subir más
  camBox.max.y = hMax;
  report.push(`Mesa: ${t.source} · superficie ${(t.w / upm).toFixed(2)}×${(t.d / upm).toFixed(2)} m a ${((t.topY - floorY) / upm).toFixed(2)} m del suelo · tablero ${boardM.toFixed(2)} m · escala ${s.toFixed(1)}`);
  return { group: holder, scale: s, table: t, boardMeters: boardM, hidden, camBox, report };
}

/** Libera geometrías, materiales y texturas de un grupo (habitaciones al cambiar o al desmontar). */
export function disposeTree(root: THREE.Object3D) {
  const seen = new Set<unknown>();
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    if (m.geometry && !seen.has(m.geometry)) { seen.add(m.geometry); m.geometry.dispose(); }
    for (const mat of [m.material].flat() as THREE.MeshStandardMaterial[]) {
      if (!mat || seen.has(mat)) continue; seen.add(mat);
      for (const v of Object.values(mat)) if (v && (v as THREE.Texture).isTexture && !seen.has(v)) { seen.add(v); (v as THREE.Texture).dispose(); }
      mat.dispose();
    }
  });
}
