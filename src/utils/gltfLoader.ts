import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneDeep } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { t } from '../lib/i18n';

/* ───────── Carga con caché ─────────
   Un solo GLTFLoader para toda la app. Cada .glb se descarga y analiza una vez; el resultado
   ("plantilla") se reutiliza y cada pieza del juego es un clon barato (comparte geometría y texturas). */

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder as unknown as Parameters<GLTFLoader['setMeshoptDecoder']>[0]);

const cache = new Map<string, Promise<THREE.Group>>();
export const modelUrl = (name: string) => `${import.meta.env.BASE_URL}models/${name}.glb`;

export function loadModel(name: string, opts: { timeoutMs?: number } = {}): Promise<THREE.Group> {
  const hit = cache.get(name);
  if (hit) return hit;
  const p = new Promise<THREE.Group>((resolve, reject) => {
    const timer = opts.timeoutMs ? setTimeout(() => reject(new Error(t('Tiempo agotado cargando {name}.glb', { name }))), opts.timeoutMs) : 0;
    loader.load(
      modelUrl(name),
      (gltf) => { clearTimeout(timer); tuneMaterials(gltf.scene); resolve(gltf.scene); },
      undefined,
      (err) => { clearTimeout(timer); reject(err instanceof Error ? err : new Error(t('No se pudo cargar {name}.glb', { name }))); },
    );
  });
  cache.set(name, p);
  p.catch(() => cache.delete(name)); // permite reintentar después de un fallo
  return p;
}

/** Ajustes de materiales para que corra bien también en celulares. */
function tuneMaterials(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats as THREE.MeshPhysicalMaterial[]) {
      // La transmisión (cristal "real") obliga a dibujar la escena dos veces: se cambia por transparencia simple.
      if (m.transmission && m.transmission > 0) {
        m.transmission = 0; m.transparent = true; m.opacity = Math.min(m.opacity, 0.45); m.depthWrite = false;
      }
      m.envMapIntensity = 1;
    }
  });
}

/* ───────── Normalización ─────────
   Los modelos llegan con escalas, ejes y orígenes arbitrarios (Blender / Sketchfab). Aquí se calcula su
   caja real (Box3), se orienta, se escala a un tamaño objetivo y se asienta con la base en y = 0. */

export interface NormSpec {
  /** Rotación previa (radianes, orden XYZ) para dejar el modelo "de pie" (Y arriba). */
  rotate?: [number, number, number];
  /** Giro adicional sobre Y, para que el frente del modelo apunte a +X. */
  yaw?: number;
  /** Qué medida se iguala al tamaño objetivo. */
  fit: { axis: 'x' | 'y' | 'z' | 'max' | 'horizontal'; size: number };
  /** Fracción de vértices extremos que se ignora al medir (descarta piezas sueltas lejanas). */
  trim?: number;
  /** Multiplicador final de escala. */
  scale?: number;
}

const _v = new THREE.Vector3();
/** Caja delimitadora precisa (por vértices), opcionalmente ignorando valores atípicos. */
export function measure(obj: THREE.Object3D, trim = 0): THREE.Box3 {
  obj.updateMatrixWorld(true);
  if (trim <= 0) return new THREE.Box3().setFromObject(obj, true);
  const xs: number[] = [], ys: number[] = [], zs: number[] = [];
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    const pos = m.isMesh ? m.geometry.getAttribute('position') : null;
    if (!pos) return;
    const step = Math.max(1, Math.floor(pos.count / 20000));
    for (let i = 0; i < pos.count; i += step) {
      _v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld);
      xs.push(_v.x); ys.push(_v.y); zs.push(_v.z);
    }
  });
  if (!xs.length) return new THREE.Box3();
  const q = (a: number[], f: number) => { const s = Float32Array.from(a).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.floor(f * (s.length - 1))))]; };
  return new THREE.Box3(new THREE.Vector3(q(xs, trim), q(ys, trim), q(zs, trim)), new THREE.Vector3(q(xs, 1 - trim), q(ys, 1 - trim), q(zs, 1 - trim)));
}

/** Clon independiente (mallas y esqueletos) ya normalizado: centrado en X/Z, base en y = 0. */
export function normalize(template: THREE.Object3D, spec: NormSpec): THREE.Group {
  const holder = new THREE.Group();
  const inner = cloneDeep(template) as THREE.Object3D;
  holder.add(inner);
  const rot = spec.rotate ?? [0, 0, 0];
  inner.rotation.set(rot[0], rot[1] + (spec.yaw ?? 0), rot[2]);
  let box = measure(holder, spec.trim);
  const size = box.getSize(new THREE.Vector3());
  const dim = spec.fit.axis === 'horizontal' ? Math.max(size.x, size.z) : spec.fit.axis === 'max' ? Math.max(size.x, size.y, size.z) : size[spec.fit.axis];
  inner.scale.setScalar((dim > 0 ? spec.fit.size / dim : 1) * (spec.scale ?? 1));
  box = measure(holder, spec.trim);
  const c = box.getCenter(new THREE.Vector3());
  inner.position.set(-c.x, -box.min.y, -c.z);
  holder.updateMatrixWorld(true);
  holder.userData.size = measure(holder, spec.trim).getSize(new THREE.Vector3());
  return holder;
}

/** Libera memoria de GPU de todo lo que cuelga de `root` (geometrías, materiales y texturas). */
export function disposeTree(root: THREE.Object3D) {
  const seen = new Set<unknown>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !seen.has(m.geometry)) { seen.add(m.geometry); m.geometry.dispose(); }
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      if (seen.has(mat)) continue; seen.add(mat);
      for (const v of Object.values(mat)) if (v && (v as THREE.Texture).isTexture && !seen.has(v)) { seen.add(v); (v as THREE.Texture).dispose(); }
      mat.dispose();
    }
  });
}

/** Quita un modelo de la caché (por ejemplo, una habitación que ya no se usa) para poder liberar su memoria. */
export function unloadModel(name: string) { cache.delete(name); }
