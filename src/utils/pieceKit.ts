// Herramientas comunes para construir fichas 3D por código: ayudantes de dibujo (halos, destellos, resplandor del suelo), materiales realistas (PBR)
// y texturas dibujadas con canvas (madera, piedra, tela, ladrillo…). Todo es procedural: no hay modelos ni imágenes que descargar.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RgbCtl, softDot, starTex, type RgbOpts } from './fx3d';

export const TAU = Math.PI * 2;
export interface Ctx {
  ctl: RgbCtl; M: (o?: RgbOpts) => THREE.MeshStandardMaterial; on: (f: (t: number, dt: number) => void) => void;
  /** Material realista (PBR) para las piezas normales. */
  P: (o?: PbrOpts) => THREE.MeshPhysicalMaterial;
}
export const mesh = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[]) => new THREE.Mesh(g, m);
export const V2 = (pts: number[][]) => pts.map(([x, y]) => new THREE.Vector2(x, y));

/** Resplandor suave que sigue el color de la ficha (siempre mira a la cámara). */
export function halo(c: Ctx, size: number, off = 0, opacity = 0.7): THREE.Sprite {
  const m = c.ctl.bind(new THREE.SpriteMaterial({ map: softDot(), transparent: true, depthWrite: false, opacity: opacity * 0.62, toneMapped: false }), off, 0.5); // mezcla normal: se ve igual de bien sobre tableros claros y oscuros
  const s = new THREE.Sprite(m); s.scale.set(size, size, 1); return s;
}
/** Mancha de luz sobre el tablero, debajo de la ficha. */
export function groundGlow(c: Ctx, r: number): THREE.Mesh {
  const m = c.ctl.bind(new THREE.MeshBasicMaterial({ map: softDot(), transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }), 0, 0.5);
  const g = mesh(new THREE.CircleGeometry(r, 40), m); g.rotation.x = -Math.PI / 2; g.position.y = 0.7; g.renderOrder = 3; g.userData.ground = true; return g;
}
/** Destellos que titilan alrededor de la ficha. */
export function sparkles(c: Ctx, n: number, rad: number, h0: number, h1: number, size = 7): THREE.Points {
  const geo = new THREE.BufferGeometry(); const pos = new Float32Array(n * 3), col = new Float32Array(n * 4);
  const seed = Array.from({ length: n }, (_, i) => ({ a: (i / n) * TAU + Math.random(), r: rad * (0.6 + Math.random() * 0.5), y: h0 + (h1 - h0) * Math.random(), sp: 0.4 + Math.random() * 0.8, ph: Math.random() * TAU, off: Math.random() }));
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: starTex(), size, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true, toneMapped: false }));
  pts.frustumCulled = false; const tmp = new THREE.Color();
  c.on((t) => {
    for (let i = 0; i < n; i++) {
      const s = seed[i]; const a = s.a + t * s.sp * 0.6; pos[i * 3] = Math.cos(a) * s.r; pos[i * 3 + 1] = s.y + Math.sin(t * s.sp * 1.7 + s.ph) * 4; pos[i * 3 + 2] = Math.sin(a) * s.r;
      const tw = Math.pow(Math.max(0, Math.sin(t * 2.4 * s.sp + s.ph)), 2); tmp.setHSL(c.ctl.hue(s.off), 1, 0.6, THREE.SRGBColorSpace); col[i * 4] = tmp.r; col[i * 4 + 1] = tmp.g; col[i * 4 + 2] = tmp.b; col[i * 4 + 3] = tw;
    }
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true; (geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  });
  return pts;
}
export const basic = (c: Ctx, off: number, light = 0.6, extra: THREE.MeshBasicMaterialParameters = {}) => c.ctl.bind(new THREE.MeshBasicMaterial({ toneMapped: false, ...extra }), off, light);
export const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;


/* ───────── Materiales realistas (PBR) ───────── */
export interface PbrOpts {
  color?: number | string; metalness?: number; roughness?: number; clearcoat?: number; clearcoatRoughness?: number;
  map?: THREE.Texture | null; bumpMap?: THREE.Texture | null; bumpScale?: number; roughnessMap?: THREE.Texture | null;
  emissive?: number; emissiveIntensity?: number; opacity?: number; sheen?: number; sheenColor?: number; side?: THREE.Side; flat?: boolean; vertexColors?: boolean; envMapIntensity?: number; iridescence?: number;
}
export function pbr(o: PbrOpts = {}): THREE.MeshPhysicalMaterial {
  const op = o.opacity ?? 1;
  const m = new THREE.MeshPhysicalMaterial({
    color: o.color ?? 0xffffff, metalness: o.metalness ?? 0, roughness: o.roughness ?? 0.5, clearcoat: o.clearcoat ?? 0, clearcoatRoughness: o.clearcoatRoughness ?? 0.15,
    map: o.map ?? null, bumpMap: o.bumpMap ?? null, bumpScale: o.bumpScale ?? 1, roughnessMap: o.roughnessMap ?? null, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1,
    transparent: op < 1, opacity: op, side: o.side ?? THREE.FrontSide, flatShading: !!o.flat, vertexColors: !!o.vertexColors, envMapIntensity: o.envMapIntensity ?? 1, iridescence: o.iridescence ?? 0,
  });
  if (o.sheen) { m.sheen = o.sheen; m.sheenColor = new THREE.Color(o.sheenColor ?? 0xffffff); m.sheenRoughness = 0.6; }
  if (op < 1) m.depthWrite = op > 0.85;
  return m;
}

/* ───────── Texturas dibujadas con canvas (se crean una sola vez por clave y se comparten) ───────── */
const texCache = new Map<string, THREE.CanvasTexture>();
/** `data` = textura de datos (relieve, rugosidad): sin corrección de color. `repeat` = cuántas veces se repite sobre la superficie. */
export function tex(key: string, draw: (g: CanvasRenderingContext2D, s: number) => void, o: { size?: number; repeat?: [number, number]; data?: boolean } = {}): THREE.CanvasTexture {
  let t = texCache.get(key); if (t) return t;
  const s = o.size ?? 256, c = document.createElement('canvas'); c.width = c.height = s; draw(c.getContext('2d')!, s);
  t = new THREE.CanvasTexture(c); t.colorSpace = o.data ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]); t.userData.shared = true; texCache.set(key, t); return t;
}
/** Generador pseudoaleatorio con semilla: las texturas salen igual en todos los dispositivos. */
export function rnd(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Grano gris para el relieve de telas, piedra, piel… (`amp` = contraste). */
export const grainTex = (key: string, amp = 60, repeat: [number, number] = [2, 2], dots = 5000) => tex(`grain:${key}`, (g, s) => {
  const r = rnd(key.length * 977 + dots); g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < dots; i++) { const v = 128 + (r() - 0.5) * 2 * amp; g.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`; const w = 1 + r() * 3; g.fillRect(r() * s, r() * s, w, w); }
}, { size: 256, repeat, data: true });
/** Franjas verticales (de los husos de un globo, de un toldo…): `n` repeticiones de la lista de colores alrededor. */
export const stripeTex = (key: string, colors: string[], repeat = 1) => tex(`stripe:${key}`, (g, s) => { const w = s / colors.length; colors.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * w, 0, w + 1, s); }); }, { size: 128, repeat: [repeat, 1] });
/** Bandas horizontales de arriba abajo (v = 1 es arriba): cada elemento es [color, fracción de la altura]. */
export const bandsTex = (key: string, bands: [string, number][]) => tex(`bands:${key}`, (g, s) => { let y = 0; for (const [c, f] of bands) { g.fillStyle = c; g.fillRect(0, y * s, s, f * s + 1); y += f; } }, { size: 256 });
/** Tablones de madera (`dark`/`light` = tonos extremos). */
export const woodTex = (key: string, dark = '#6b4423', light = '#a9743f', planks = 6, repeat: [number, number] = [1, 1]) => tex(`wood:${key}`, (g, s) => {
  const r = rnd(planks * 31 + key.length); const h = s / planks;
  for (let p = 0; p < planks; p++) {
    const k = r(); g.fillStyle = `rgb(${Math.round(107 + (169 - 107) * k)},${Math.round(68 + (116 - 68) * k)},${Math.round(35 + (63 - 35) * k)})`; g.fillRect(0, p * h, s, h);
    for (let i = 0; i < 26; i++) { g.strokeStyle = r() < 0.5 ? dark : light; g.globalAlpha = 0.18 + r() * 0.25; g.lineWidth = 0.6 + r() * 1.2; const y = p * h + r() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y + (r() - 0.5) * 5, s * 0.6, y + (r() - 0.5) * 5, s, y + (r() - 0.5) * 3); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = 'rgba(20,10,0,0.55)'; g.fillRect(0, p * h, s, 1.4);
  }
}, { size: 256, repeat });
/** Sillares de piedra en hileras desfasadas (color) o su relieve. */
export const stoneTex = (key: string, base = '#9d9a92', rows = 8, repeat: [number, number] = [1, 1], bump = false) => tex(`stone:${key}:${bump ? 'b' : 'c'}`, (g, s) => {
  const r = rnd(rows * 17 + key.length); const h = s / rows; g.fillStyle = bump ? '#a0a0a0' : base; g.fillRect(0, 0, s, s);
  for (let y = 0; y < rows; y++) {
    const cols = 4, w = s / cols, off = (y % 2) * w * 0.5;
    for (let x = -1; x <= cols; x++) {
      const k = 0.82 + r() * 0.3; const x0 = x * w + off, bw = w * (0.9 + r() * 0.1);
      g.fillStyle = bump ? `rgb(${150 + r() * 70 | 0},${150 + r() * 70 | 0},${150 + r() * 70 | 0})` : `rgb(${Math.round(157 * k)},${Math.round(154 * k)},${Math.round(146 * k)})`; g.fillRect(x0 + 1.5, y * h + 1.5, bw - 3, h - 3);
    }
    g.fillStyle = bump ? 'rgb(20,20,20)' : 'rgba(40,36,30,0.9)'; g.fillRect(0, y * h, s, 2);
    for (let x = -1; x <= cols; x++) g.fillRect(x * w + off, y * h, 2, h);
  }
  for (let i = 0; i < 700; i++) { const v = 100 + r() * 90; g.fillStyle = bump ? `rgba(${v | 0},${v | 0},${v | 0},0.25)` : `rgba(${v | 0},${v | 0},${(v * 0.95) | 0},0.14)`; g.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2); }
}, { size: 256, repeat, data: bump });
/** Tejas escamadas (techos). */
export const tilesTex = (key: string, color = '#b4452f', repeat: [number, number] = [4, 3], bump = false) => tex(`tiles:${key}:${bump ? 'b' : 'c'}`, (g, s) => {
  const n = 6, w = s / n; g.fillStyle = bump ? '#707070' : '#3a1a12'; g.fillRect(0, 0, s, s);
  for (let row = n; row >= -1; row--) for (let i = -1; i <= n; i++) {
    const x = i * w + (row % 2) * w * 0.5, y = row * w * 0.7; const k = 0.85 + ((i * 7 + row * 13) % 5) * 0.045;
    g.fillStyle = bump ? `rgb(${170 + ((i + row) % 3) * 12},${170 + ((i + row) % 3) * 12},${170 + ((i + row) % 3) * 12})` : color; if (!bump) { g.globalAlpha = k; } g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w, y + w * 0.5); g.quadraticCurveTo(x + w / 2, y + w * 1.15, x, y + w * 0.5); g.closePath(); g.fill(); g.globalAlpha = 1;
    g.strokeStyle = bump ? 'rgb(30,30,30)' : 'rgba(30,10,5,0.7)'; g.lineWidth = 1.5; g.stroke();
  }
}, { size: 256, repeat, data: bump });
/** Trama de mimbre / cestería (color o relieve). */
export const weaveTex = (key: string, color = '#b7863f', repeat: [number, number] = [4, 2], bump = false) => tex(`weave:${key}:${bump ? 'b' : 'c'}`, (g, s) => {
  g.fillStyle = bump ? '#505050' : '#5a3b17'; g.fillRect(0, 0, s, s); const n = 8, w = s / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const over = (x + y) % 2 === 0; g.fillStyle = bump ? (over ? '#e0e0e0' : '#b0b0b0') : over ? color : '#8f6a2e'; if (over) g.fillRect(x * w + 1, y * w + 2, w - 2, w - 4); else g.fillRect(x * w + 2, y * w + 1, w - 4, w - 2); }
}, { size: 256, repeat, data: bump });
/** Cuadrícula de ventanas encendidas / apagadas (rascacielos). */
export const windowsTex = (key: string, cols: number, rows: number, wall = '#2b3446', lit = '#ffd98a', repeat: [number, number] = [1, 1]) => tex(`win:${key}`, (g, s) => {
  const r = rnd(cols * 91 + rows); g.fillStyle = wall; g.fillRect(0, 0, s, s); const cw = s / cols, ch = s / rows;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { g.fillStyle = r() < 0.55 ? lit : '#1a2030'; g.fillRect(x * cw + cw * 0.2, y * ch + ch * 0.2, cw * 0.6, ch * 0.6); }
}, { size: 256, repeat });
/** Mancha de sombra suave bajo una ficha normal (no brilla: las fichas normales no tienen luz propia). */
export function contactShadow(r = 30, strength = 0.55): THREE.Mesh {
  const m = new THREE.MeshBasicMaterial({ map: tex('shadow', (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.38)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); }, { size: 128 }), transparent: true, opacity: strength, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const sh = new THREE.Mesh(new THREE.CircleGeometry(r, 40), m); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.7; sh.renderOrder = 3; sh.userData.ground = true; return sh;
}

/* ───────── Geometría ───────── */
/** Sólido de revolución a partir de un perfil [radio, altura], suavizado con una curva (`n` puntos). */
export function lathe(profile: number[][], segs = 56, smoothN = 0): THREE.LatheGeometry {
  const pts = smoothN ? new THREE.SplineCurve(V2(profile)).getPoints(smoothN) : V2(profile); return new THREE.LatheGeometry(pts, segs);
}
/** Tubo que sigue una curva que pasa por los puntos dados. */
export function tube(points: number[][], radius: number, tubular = 64, radial = 10, closed = false): THREE.TubeGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)), closed), tubular, radius, radial, closed);
}
export const roundedBox = (w: number, h: number, d: number, r = 1.2, segs = 3) => new RoundedBoxGeometry(w, h, d, segs, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01));
/** Muchas copias de una misma geometría (cada una con su posición/giro/escala). */
export function instances(geo: THREE.BufferGeometry, mat: THREE.Material, list: { p: [number, number, number]; r?: [number, number, number]; s?: number | [number, number, number] }[]): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, list.length); const o = new THREE.Object3D();
  list.forEach((it, i) => { o.position.set(...it.p); o.rotation.set(...(it.r ?? [0, 0, 0])); if (Array.isArray(it.s)) o.scale.set(...it.s); else o.scale.setScalar(it.s ?? 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
  im.instanceMatrix.needsUpdate = true; return im;
}
/** Bandera / tela que ondea: plano subdividido cuyos vértices se mueven con `wave(t)`. */
export function cloth(w: number, h: number, nx = 14, ny = 8): { geo: THREE.PlaneGeometry; wave: (t: number, amp?: number, speed?: number) => void } {
  const geo = new THREE.PlaneGeometry(w, h, nx, ny); const base = (geo.attributes.position as THREE.BufferAttribute).array.slice() as Float32Array;
  return { geo, wave(t, amp = 1.6, speed = 4) { const a = geo.attributes.position as THREE.BufferAttribute; for (let i = 0; i < a.count; i++) { const x = base[i * 3], u = (x + w / 2) / w; a.setZ(i, Math.sin(u * 6 - t * speed) * amp * u); } a.needsUpdate = true; geo.computeVertexNormals(); } };
}

/** Contorno de tubos (cilindros + esferas en cada esquina) que sigue una lista de puntos: sirve para letreros de neón. */
export function edgeTubes(pts: THREE.Vector3[], radius: number, mat: THREE.Material, closed = true): THREE.Group {
  const g = new THREE.Group(); const n = closed ? pts.length : pts.length - 1; const up = new THREE.Vector3(0, 1, 0); const o = new THREE.Object3D();
  const cyl = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10), mat, n);
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; const d = b.clone().sub(a); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(up, d.clone().normalize()); o.scale.set(radius, d.length(), radius); o.updateMatrix(); cyl.setMatrixAt(i, o.matrix); }
  const sph = new THREE.InstancedMesh(new THREE.SphereGeometry(radius, 12, 8), mat, pts.length);
  pts.forEach((p, i) => { o.position.copy(p); o.quaternion.identity(); o.scale.setScalar(1); o.updateMatrix(); sph.setMatrixAt(i, o.matrix); });
  cyl.frustumCulled = sph.frustumCulled = false; g.add(cyl, sph); return g;
}
/** Un cilindro que va del punto a al punto b (para varillas, rayos, cables). */
export function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material, seg = 10): THREE.Mesh {
  const d = b.clone().sub(a); const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, d.length(), seg), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); return m;
}

/** Destellos de un color fijo (blanco cálido por defecto) que titilan: para las fichas normales, que no cambian de color. */
export function glints(c: Ctx, n: number, rad: number, h0: number, h1: number, size = 6, color = 0xfff1c0): THREE.Points {
  const geo = new THREE.BufferGeometry(); const pos = new Float32Array(n * 3), col = new Float32Array(n * 4); const tc = new THREE.Color(color);
  const seed = Array.from({ length: n }, (_, i) => ({ a: (i / n) * TAU + i * 0.7, r: rad * (0.7 + ((i * 37) % 10) / 25), y: h0 + (h1 - h0) * (((i * 53) % 100) / 100), sp: 0.35 + ((i * 29) % 10) / 14, ph: i * 1.9 }));
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: starTex(), size, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false })); pts.frustumCulled = false; void c;
  c.on((t) => {
    for (let i = 0; i < n; i++) {
      const s = seed[i]; const a = s.a + t * s.sp * 0.4; pos[i * 3] = Math.cos(a) * s.r; pos[i * 3 + 1] = s.y + Math.sin(t * s.sp * 1.3 + s.ph) * 3; pos[i * 3 + 2] = Math.sin(a) * s.r;
      const tw = Math.pow(Math.max(0, Math.sin(t * 2.1 * s.sp + s.ph)), 3); col[i * 4] = tc.r; col[i * 4 + 1] = tc.g; col[i * 4 + 2] = tc.b; col[i * 4 + 3] = tw;
    }
    (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true; (geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  });
  return pts;
}
/** Cápsula con costillas verticales (cactus, calabazas…): `ribs` pliegues de profundidad `amp` (fracción del radio). */
export function ribbedCapsule(r: number, len: number, ribs = 9, amp = 0.09, radial = 40, capSeg = 10): THREE.CapsuleGeometry {
  const geo = new THREE.CapsuleGeometry(r, len, capSeg, radial); const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const k = 1 + amp * Math.cos(Math.atan2(z, x) * ribs); p.setX(i, x * k); p.setZ(i, z * k); }
  geo.computeVertexNormals(); return geo;
}
/** Triángulo de tela (vela) con ondulación: `luff` = lado pegado al mástil (vertical), la punta queda arriba. */
export function sail(w: number, h: number, nx = 14, ny = 12): { geo: THREE.BufferGeometry; wave: (t: number, amp?: number, speed?: number) => void } {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const v = j / ny, u = i / nx; pos.push(u * w * (1 - v), v * h, 0); uv.push(u, v); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c2 = a + nx + 1, d = c2 + 1; idx.push(a, b, c2, b, d, c2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const a = geo.attributes.position as THREE.BufferAttribute; const base = a.array.slice() as Float32Array;
  return { geo, wave(t, amp = 2, speed = 3) { for (let i = 0; i < a.count; i++) { const u = base[i * 3] / w, y = base[i * 3 + 1] / h; a.setZ(i, (Math.sin(u * 5 - t * speed + y * 2) * 0.35 + 0.65) * amp * Math.sin(Math.min(1, u * 1.3) * Math.PI * 0.9) * (1 - y * 0.4)); } a.needsUpdate = true; geo.computeVertexNormals(); } };
}
/** Mármol oscuro con vetas claras. */
export const marbleTex = (key: string, base = '#17171c', vein = '#e9e9f2') => tex(`marble:${key}`, (g, s) => {
  const r = rnd(key.length * 131 + 7); g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 16; i++) { g.strokeStyle = vein; g.globalAlpha = 0.12 + r() * 0.5; g.lineWidth = 0.5 + r() * 2.2; g.beginPath(); let x = r() * s, y = r() * s; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.35) * s * 0.4; y += (r() - 0.5) * s * 0.4; g.quadraticCurveTo(x - (r() - 0.5) * 40, y - (r() - 0.5) * 40, x, y); } g.stroke(); }
  g.globalAlpha = 1;
}, { size: 256 });
/** Roca irregular: icosaedro deformado con ruido determinista. */
export function rockGeo(radius: number, sx = 1, sy = 1, sz = 1, seed = 5, rough = 0.22): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 3); const p = geo.attributes.position as THREE.BufferAttribute; const r = rnd(seed); const rnds = new Map<string, number>();
  for (let i = 0; i < p.count; i++) { const key = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`; let k = rnds.get(key); if (k === undefined) { k = 1 + (r() - 0.5) * rough; rnds.set(key, k); } p.setXYZ(i, p.getX(i) * k * sx, p.getY(i) * k * sy, p.getZ(i) * k * sz); }
  geo.computeVertexNormals(); return geo;
}
