// Fichas premium 3D hechas por código (sin archivos .glb): cada una usa el material RGB de fx3d.ts (el color recorre el arcoíris o queda en un
// matiz fijo), brilla en los bordes y tiene su propia animación. Se construyen al instante, así que no hay pantallas de carga ni descargas.
import * as THREE from 'three';
import type { PremiumPieceId } from '@engine/index.ts';
import { RgbCtl, rgbMaterial, softDot, starTex, type HueMode, type RgbOpts } from './fx3d';

export interface PremiumPiece {
  root: THREE.Group; ctl: RgbCtl;
  /** `t` en segundos (cualquier origen), `dt` desde el cuadro anterior. */
  update(t: number, dt: number): void;
  setLook(m: HueMode): void;
  /** false = pose quieta (animaciones reducidas). */
  setAnimated(on: boolean): void;
  dispose(): void;
}

const TAU = Math.PI * 2;
interface Ctx { ctl: RgbCtl; M: (o?: RgbOpts) => THREE.MeshStandardMaterial; on: (f: (t: number, dt: number) => void) => void }
const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => new THREE.Mesh(g, m);
const V2 = (pts: number[][]) => pts.map(([x, y]) => new THREE.Vector2(x, y));

/** Resplandor suave que sigue el color de la ficha (siempre mira a la cámara). */
function halo(c: Ctx, size: number, off = 0, opacity = 0.7): THREE.Sprite {
  const m = c.ctl.bind(new THREE.SpriteMaterial({ map: softDot(), transparent: true, depthWrite: false, opacity: opacity * 0.62, toneMapped: false }), off, 0.5); // mezcla normal: se ve igual de bien sobre tableros claros y oscuros
  const s = new THREE.Sprite(m); s.scale.set(size, size, 1); return s;
}
/** Mancha de luz sobre el tablero, debajo de la ficha. */
function groundGlow(c: Ctx, r: number): THREE.Mesh {
  const m = c.ctl.bind(new THREE.MeshBasicMaterial({ map: softDot(), transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }), 0, 0.5);
  const g = mesh(new THREE.CircleGeometry(r, 40), m); g.rotation.x = -Math.PI / 2; g.position.y = 0.7; g.renderOrder = 3; g.userData.ground = true; return g;
}
/** Destellos que titilan alrededor de la ficha. */
function sparkles(c: Ctx, n: number, rad: number, h0: number, h1: number, size = 7): THREE.Points {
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
const basic = (c: Ctx, off: number, light = 0.6, extra: THREE.MeshBasicMaterialParameters = {}) => c.ctl.bind(new THREE.MeshBasicMaterial({ toneMapped: false, ...extra }), off, light);
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

const BUILD: Record<PremiumPieceId, (c: Ctx) => THREE.Object3D> = {
  /** Dos aros de neón que giran como un giroscopio alrededor de un núcleo que late. */
  neon_ring(c) {
    const g = new THREE.Group();
    const a = mesh(new THREE.TorusGeometry(25, 5, 24, 72), c.M({ mix: 0.95, glow: 0.53, rim: 0.88, metalness: 0.2, roughness: 0.35, flow: 0.014 }));
    const b = mesh(new THREE.TorusGeometry(16, 3.4, 20, 56), c.M({ mix: 1, glow: 0.62, rim: 0.8, metalness: 0.1, roughness: 0.4, flow: 0.02 }));
    const core = mesh(new THREE.SphereGeometry(7.5, 24, 16), basic(c, 0.5, 0.7));
    g.add(a, b, core, halo(c, 46, 0.3, 0.7), sparkles(c, 10, 30, 12, 56, 7));
    c.on((t) => { a.rotation.y = t * 1.4; b.rotation.x = t * 1.2; b.rotation.y = t * 0.7; core.scale.setScalar(1 + Math.sin(t * 4) * 0.14); g.position.y = 34 + Math.sin(t * 2) * 2; });
    return g;
  },
  /** Racimo de cristales hexagonales con reflejos de colores. */
  crystals(c) {
    const g = new THREE.Group(); const parts: THREE.Group[] = [];
    const spec: number[][] = [[9, 56, 0, 0, 0], [7, 42, 0.3, 12, 0.22], [6.5, 38, 2.2, 13, 0.25], [6, 32, 3.9, 12, 0.3], [5.5, 28, 5.2, 13, 0.32], [4.5, 22, 1.2, 17, 0.5]];
    for (const [r, h, ang, dist, tilt] of spec) {
      const m = mesh(new THREE.LatheGeometry(V2([[0, 0], [r, 0], [r, h * 0.68], [0, h]]), 6), c.M({ mix: 0.88, glow: 0.22, rim: 1.2, metalness: 0.55, roughness: 0.12, flat: true, flow: 0.02 }));
      const pivot = new THREE.Group(); pivot.position.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist); pivot.rotation.set(Math.sin(ang) * tilt, 0, -Math.cos(ang) * tilt); pivot.add(m); g.add(pivot); parts.push(pivot);
    }
    g.add(halo(c, 52, 0.1, 0.5).translateY(10), sparkles(c, 9, 26, 8, 58, 7));
    c.on((t) => { g.rotation.y = t * 0.45; parts.forEach((p, i) => p.scale.setScalar(1 + Math.sin(t * 2 + i) * 0.025)); });
    return g;
  },
  /** Engranaje metálico inclinado que gira, con el cubo central encendido. */
  gear(c) {
    const g = new THREE.Group(); const teeth = 12, ro = 27, ri = 21.5, st = TAU / teeth; const s = new THREE.Shape();
    for (let i = 0; i < teeth; i++) {
      const a = i * st; const P = (r: number, d: number): [number, number] => [Math.cos(a + d * st) * r, Math.sin(a + d * st) * r];
      [P(ri, 0), P(ro, 0.14), P(ro, 0.4), P(ri, 0.54)].forEach(([x, y], k) => (i === 0 && k === 0 ? s.moveTo(x, y) : s.lineTo(x, y)));
    }
    s.closePath(); const hole = new THREE.Path(); hole.absarc(0, 0, 7, 0, TAU, true); s.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 8, bevelEnabled: true, bevelThickness: 1.6, bevelSize: 1.4, bevelSegments: 2, curveSegments: 24 }); geo.center();
    const gear = mesh(geo, c.M({ color: 0x39404e, mix: 0.6, glow: 0.14, rim: 0.88, metalness: 0.9, roughness: 0.3, flow: 0.03 }));
    const hub = mesh(new THREE.CylinderGeometry(5.5, 5.5, 13, 20).rotateX(Math.PI / 2), c.M({ mix: 1, glow: 0.62, rim: 0.8, metalness: 0.2, roughness: 0.3 }));
    const holder = new THREE.Group(); holder.position.y = 29; holder.rotation.x = -Math.PI / 2 + 0.55; holder.add(gear, hub); g.add(holder, halo(c, 62, 0.2, 0.4).translateY(26), sparkles(c, 8, 30, 10, 50, 6));
    c.on((t) => { gear.rotation.z = t * 1.0; hub.rotation.z = -t * 0.5; g.rotation.y = Math.sin(t * 0.5) * 0.5; });
    return g;
  },
  /** Fantasma translúcido que flota y cambia de color. */
  ghost(c) {
    const g = new THREE.Group();
    const prof = new THREE.SplineCurve(V2([[0, 0], [16, 0], [22, 6], [24, 18], [22, 32], [15, 43], [0, 49]])).getPoints(28);
    const lat = new THREE.LatheGeometry(prof, 40); const p = lat.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { // falda ondulada
      const y = p.getY(i); const a = Math.atan2(p.getZ(i), p.getX(i)); const r = Math.hypot(p.getX(i), p.getZ(i)); const w = y < 9 ? 1 - y / 9 : 0;
      p.setY(i, y + (0.5 + 0.5 * Math.sin(a * 5)) * 5 * w * Math.min(1, r / 16));
    }
    lat.computeVertexNormals();
    const body = mesh(lat, c.M({ color: 0xdfe6ff, mix: 0.34, glow: 0.25, rim: 1.28, metalness: 0, roughness: 0.5, opacity: 0.92, flow: 0.02 }));
    const dark = new THREE.MeshBasicMaterial({ color: 0x0b0b16 });
    const eyes = [-1, 1].map((sd) => { const e = mesh(new THREE.SphereGeometry(3.4, 14, 12), dark); e.scale.set(0.55, 1.35, 0.8); e.position.set(21.4, 32, sd * 7); return e; });
    const mouth = mesh(new THREE.TorusGeometry(3, 1.1, 8, 16), dark); mouth.rotation.y = Math.PI / 2; mouth.position.set(22.2, 23, 0); mouth.scale.set(1, 1.25, 1);
    const inner = new THREE.Group(); inner.add(body, ...eyes, mouth, halo(c, 58, 0.4, 0.45).translateY(26)); g.add(inner, sparkles(c, 8, 30, 8, 56, 6));
    c.on((t) => { inner.position.y = 9 + Math.sin(t * 2.1) * 3; inner.rotation.z = Math.sin(t * 1.4) * 0.07; inner.rotation.x = Math.cos(t * 1.1) * 0.05; });
    return g;
  },
  /** Corazón que late y gira. */
  heart(c) {
    const g = new THREE.Group(); const s = new THREE.Shape();
    s.moveTo(25, 25); s.bezierCurveTo(25, 25, 20, 0, 0, 0); s.bezierCurveTo(-30, 0, -30, 35, -30, 35); s.bezierCurveTo(-30, 55, -10, 77, 25, 95); s.bezierCurveTo(60, 77, 80, 55, 80, 35); s.bezierCurveTo(80, 35, 80, 0, 50, 0); s.bezierCurveTo(35, 0, 25, 25, 25, 25);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 46, bevelEnabled: true, bevelThickness: 14, bevelSize: 11, bevelSegments: 8, curveSegments: 28 }); geo.center(); geo.rotateZ(Math.PI); geo.scale(0.36, 0.36, 0.36);
    const heart = mesh(geo, c.M({ mix: 0.9, glow: 0.5, rim: 0.96, metalness: 0.1, roughness: 0.28, flow: 0.02 }));
    const holder = new THREE.Group(); holder.add(heart, halo(c, 62, 0.15, 0.5)); g.add(holder, sparkles(c, 9, 28, 8, 56, 7));
    c.on((t) => { const ph = (t * 1.15) % 1; const beat = Math.exp(-ph * 9) * 0.15 + Math.exp(-Math.abs(ph - 0.2) * 20) * 0.08; holder.scale.setScalar(1 + beat); holder.position.y = 31 + Math.sin(t * 2) * 2; heart.rotation.y = Math.sin(t * 0.9) * 1.1; });
    return g;
  },
  /** Rayo de energía con arcos eléctricos. */
  bolt(c) {
    const g = new THREE.Group(); const s = new THREE.Shape();
    [[4, 32], [-14, 0], [-2, 0], [-10, -32], [14, 6], [2, 6], [14, 32]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 14, bevelEnabled: true, bevelThickness: 4, bevelSize: 2.6, bevelSegments: 4 }); geo.center(); geo.scale(1, 1, 1);
    const bolt = mesh(geo, c.M({ mix: 0.92, glow: 0.62, rim: 0.8, metalness: 0.1, roughness: 0.3, flow: 0.025 }));
    const holder = new THREE.Group(); holder.position.y = 34; holder.add(bolt, halo(c, 64, 0.3, 0.5));
    const arcs: THREE.Line[] = [];
    for (let k = 0; k < 3; k++) {
      const geoL = new THREE.BufferGeometry(); geoL.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
      const l = new THREE.Line(geoL, c.ctl.bind(new THREE.LineBasicMaterial({ ...additive, opacity: 0.95, toneMapped: false }), 0.5 + k * 0.1, 0.8)); l.frustumCulled = false; arcs.push(l); holder.add(l);
    }
    g.add(holder); let last = -1;
    c.on((t) => {
      bolt.rotation.y = Math.sin(t * 1.1) * 1.05; holder.position.y = 34 + Math.sin(t * 2.4) * 2;
      if (t - last > 0.07 || t < last) { last = t; for (const l of arcs) { const a = (l.geometry.attributes.position as THREE.BufferAttribute); let x = (Math.random() - 0.5) * 30, y = (Math.random() - 0.5) * 50, z = (Math.random() - 0.5) * 30; for (let i = 0; i < 8; i++) { a.setXYZ(i, x, y, z); x += (Math.random() - 0.5) * 14; y += (Math.random() - 0.5) * 14; z += (Math.random() - 0.5) * 14; } a.needsUpdate = true; } }
    });
    return g;
  },
  /** Gema tallada que refleja todo el arcoíris. */
  diamond(c) {
    const g = new THREE.Group();
    const geo = new THREE.LatheGeometry(V2([[0, 0], [24, 27], [24, 30], [13, 41], [0, 41]]), 8); geo.scale(1, 1.15, 1);
    const gem = mesh(geo, c.M({ mix: 0.72, glow: 0.19, rim: 1.36, metalness: 0.95, roughness: 0.05, flat: true, flow: 0.025 }));
    const holder = new THREE.Group(); holder.add(gem, halo(c, 64, 0.2, 0.5).translateY(24)); g.add(holder, sparkles(c, 12, 30, 6, 60, 8));
    c.on((t) => { holder.position.y = 12 + Math.sin(t * 2) * 3; gem.rotation.y = t * 0.9; });
    return g;
  },
  /** Cohete con llama animada. */
  rocket(c) {
    const g = new THREE.Group(); const R = new THREE.Group(); R.scale.setScalar(0.95);
    const body = mesh(new THREE.LatheGeometry(new THREE.SplineCurve(V2([[0, 0], [9, 0], [11, 14], [11, 34], [9, 46], [5, 56], [0, 62]])).getPoints(24), 28), c.M({ color: 0xe8ecf4, mix: 0.1, glow: 0.03, rim: 1.12, metalness: 0.6, roughness: 0.3, flow: 0.02 }));
    const band = (y: number) => { const b = mesh(new THREE.TorusGeometry(11.2, 2, 12, 36), c.M({ mix: 1, glow: 0.62, rim: 0.64, metalness: 0.1, roughness: 0.4 })); b.rotation.x = Math.PI / 2; b.position.y = y; return b; };
    const win = mesh(new THREE.SphereGeometry(4.4, 16, 12), c.M({ color: 0x0a1020, mix: 0.7, glow: 0.56, rim: 0.8, metalness: 0.2, roughness: 0.1 })); win.position.set(9.4, 38, 0); win.scale.set(0.6, 1, 1);
    const finShape = new THREE.Shape(); finShape.moveTo(0, 0); finShape.lineTo(15, -10); finShape.lineTo(0, 22); finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 2.4, bevelEnabled: false }); finGeo.translate(0, 0, -1.2);
    const fins = [0, 1, 2].map((i) => { const f = mesh(finGeo, c.M({ mix: 1, glow: 0.37, rim: 0.64, metalness: 0.3, roughness: 0.4, flow: 0.03 })); const a = (i / 3) * TAU; const pv = new THREE.Group(); pv.rotation.y = a; f.position.set(9.2, 8, 0); pv.add(f); return pv; });
    const nozzle = mesh(new THREE.CylinderGeometry(5.5, 8, 6, 20), c.M({ color: 0x2a2f3a, mix: 0.1, glow: 0, rim: 0.48, metalness: 0.9, roughness: 0.4 })); nozzle.position.y = -1;
    const flame = mesh(new THREE.ConeGeometry(7, 28, 18, 1, true).rotateX(Math.PI), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.88, toneMapped: false, side: THREE.DoubleSide, depthWrite: false })); c.ctl.bind(flame.material as THREE.MeshBasicMaterial, 0.12, 0.55); flame.position.y = -17;
    const flame2 = mesh(new THREE.ConeGeometry(3.6, 20, 14, 1, true).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xfff4c2, transparent: true, opacity: 0.95, toneMapped: false, side: THREE.DoubleSide, depthWrite: false })); flame2.position.y = -13;
    R.add(body, band(18), band(33), win, ...fins, nozzle, flame, flame2, halo(c, 40, 0.1, 0.6).translateY(-14)); R.position.y = 30; g.add(R, sparkles(c, 8, 26, 4, 60, 6));
    c.on((t) => { const f = 1 + Math.sin(t * 37) * 0.14 + Math.sin(t * 23) * 0.1; flame.scale.set(1 + (f - 1) * 0.4, f, 1 + (f - 1) * 0.4); flame2.scale.set(1, f * 1.08, 1); R.position.y = 30 + Math.sin(t * 2.2) * 2.5; R.rotation.z = Math.sin(t * 1.3) * 0.06; R.rotation.y = t * 0.6; });
    return g;
  },
  /** Bola de espejos con luces que dan vueltas. */
  disco(c) {
    const g = new THREE.Group();
    const ball = mesh(new THREE.IcosahedronGeometry(21, 2), c.M({ mix: 0.5, glow: 0.09, rim: 1.12, metalness: 1, roughness: 0.14, flat: true, flow: 0.03 }));
    const cap = mesh(new THREE.CylinderGeometry(2.2, 2.2, 9, 10), c.M({ color: 0x9aa3b5, mix: 0.1, glow: 0, rim: 0.32, metalness: 1, roughness: 0.3 })); cap.position.y = 24;
    const holder = new THREE.Group(); holder.position.y = 30; holder.add(ball, cap);
    const spots = [0, 1, 2, 3, 4].map((i) => { const sp = new THREE.Sprite(c.ctl.bind(new THREE.SpriteMaterial({ map: starTex(), transparent: true, depthWrite: false, toneMapped: false }), i * 0.2, 0.55)); sp.scale.set(15, 15, 1); holder.add(sp); return sp; });
    g.add(holder, sparkles(c, 14, 30, 6, 58, 8));
    c.on((t) => { ball.rotation.y = t * 0.9; holder.position.y = 30 + Math.sin(t * 1.8) * 1.5; spots.forEach((s, i) => { const a = t * (0.9 + i * 0.25) + i * 1.3; s.position.set(Math.cos(a) * 32, Math.sin(t * 1.2 + i) * 14, Math.sin(a) * 32); }); });
    return g;
  },
  /** Taco con contorno de neón. */
  taco(c) {
    const g = new THREE.Group(); const T = new THREE.Group(); T.position.y = 22; T.scale.setScalar(1.12);
    const shell = mesh(new THREE.CylinderGeometry(19, 19, 38, 32, 1, true, Math.PI - 0.6, Math.PI + 1.2).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf0b030, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide, emissive: 0x3a2200 }));
    const neon = c.M({ mix: 1, glow: 0.68, rim: 0.4, metalness: 0, roughness: 0.4, flow: 0.025 });
    for (const x of [-19, 19]) { const pts = Array.from({ length: 21 }, (_, i) => { const a = -0.6 + (i / 20) * (Math.PI + 1.2); return new THREE.Vector3(x, -19 * Math.sin(a), 19 * Math.cos(a)); }); T.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 1.1, 8), neon)); }
    for (const z of [-15.7, 15.7]) { const l = mesh(new THREE.CylinderGeometry(1.1, 1.1, 38, 8).rotateZ(Math.PI / 2), neon); l.position.set(0, 10.7, z); T.add(l); }
    const fill = new THREE.Group(); const mat = (col: number) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.7, flatShading: true });
    const lettuce = mat(0x42b83a), tomato = mat(0xd8321f), meat = mat(0x7a3b1d), cheese = mat(0xffd34a);
    for (let i = 0; i < 8; i++) { const m = mesh(new THREE.IcosahedronGeometry(5, 0), lettuce); m.scale.set(1.2, 0.55, 1.1); m.position.set(-16 + i * 4.6, 2.5 + (i % 2) * 1.2, (i % 3 - 1) * 6); m.rotation.set(i, i * 2, i * 3); fill.add(m); }
    for (let i = 0; i < 5; i++) { const m = mesh(new THREE.SphereGeometry(3.6, 10, 8), meat); m.position.set(-12 + i * 6, 1.5, (i % 2 ? 6 : -6)); fill.add(m); }
    for (let i = 0; i < 4; i++) { const m = mesh(new THREE.SphereGeometry(3, 10, 8), tomato); m.position.set(-9 + i * 6, 4.5, (i % 2 ? -3 : 3)); fill.add(m); }
    for (let i = 0; i < 4; i++) { const m = mesh(new THREE.BoxGeometry(5, 1.4, 5), cheese); m.position.set(-11 + i * 7, 5.5, (i % 2 ? 4 : -4)); m.rotation.y = i; fill.add(m); }
    T.add(shell, fill, halo(c, 70, 0.2, 0.35).translateY(6)); g.add(T, sparkles(c, 8, 30, 8, 44, 6));
    c.on((t) => { T.position.y = 22 + Math.sin(t * 2.2) * 1.5; T.rotation.z = 0.1 + Math.sin(t * 1.6) * 0.05; T.rotation.y = t * 0.8; });
    return g;
  },
  /** Platillo volador con luces giratorias y rayo tractor. */
  ufo(c) {
    const g = new THREE.Group(); const U = new THREE.Group(); U.position.y = 46;
    const saucer = mesh(new THREE.SphereGeometry(28, 36, 14), c.M({ mix: 0.3, glow: 0.06, rim: 0.96, metalness: 0.9, roughness: 0.25, flow: 0.02 })); saucer.scale.y = 0.26;
    const rim = mesh(new THREE.TorusGeometry(27, 2.2, 12, 56), c.M({ mix: 1, glow: 0.56, rim: 0.56, metalness: 0.1, roughness: 0.4 })); rim.rotation.x = Math.PI / 2;
    const dome = mesh(new THREE.SphereGeometry(13, 24, 12, 0, TAU, 0, Math.PI / 2), c.M({ color: 0x9fe8ff, mix: 0.45, glow: 0.19, rim: 1.28, metalness: 0.1, roughness: 0.05, opacity: 0.6, side: THREE.DoubleSide })); dome.position.y = 4;
    const lights = new THREE.Group();
    for (let i = 0; i < 8; i++) { const l = mesh(new THREE.SphereGeometry(2.2, 10, 8), basic(c, i / 8, 0.65)); const a = (i / 8) * TAU; l.position.set(Math.cos(a) * 21, -4.2, Math.sin(a) * 21); lights.add(l); }
    const beamMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.22, toneMapped: false, side: THREE.DoubleSide }); c.ctl.bind(beamMat, 0.3, 0.6);
    const beam = mesh(new THREE.ConeGeometry(22, 43, 28, 1, true), beamMat); beam.position.y = -23;
    U.add(saucer, rim, dome, lights, beam, halo(c, 70, 0.1, 0.35).translateY(-4)); g.add(U, sparkles(c, 8, 30, 4, 44, 6));
    c.on((t) => { U.position.y = 46 + Math.sin(t * 1.9) * 2.5; saucer.rotation.y = rim.rotation.z = t * 0.9; lights.rotation.y = -t * 1.6; beamMat.opacity = 0.2 + Math.sin(t * 6) * 0.05; beam.rotation.y = t; });
    return g;
  },
  /** Corona de oro con gemas RGB. */
  crown(c) {
    const g = new THREE.Group(); const C = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: 0xffcf45, metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide, emissive: 0x5a3a00 });
    const band = mesh(new THREE.CylinderGeometry(19.5, 17, 14, 36, 1, true), gold); band.position.y = 7;
    const r1 = mesh(new THREE.TorusGeometry(17.4, 2.1, 10, 40), gold); r1.rotation.x = Math.PI / 2; r1.position.y = 0.5;
    const r2 = mesh(new THREE.TorusGeometry(19.8, 1.7, 10, 40), gold); r2.rotation.x = Math.PI / 2; r2.position.y = 14;
    C.add(band, r1, r2);
    const gem = (off: number, size: number) => mesh(new THREE.OctahedronGeometry(size, 0), c.M({ mix: 1, glow: 0.68, rim: 0.64, metalness: 0.2, roughness: 0.2, flat: true, flow: 0.02 + off * 0.01 }));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU; const sp = mesh(new THREE.ConeGeometry(6.4, 21, 4), gold); sp.position.set(Math.cos(a) * 18.8, 24, Math.sin(a) * 18.8); sp.rotation.y = a + Math.PI / 4; C.add(sp);
      const t = gem(i, 4.6); t.position.set(Math.cos(a) * 18.8, 37.5, Math.sin(a) * 18.8); C.add(t);
      const small = mesh(new THREE.ConeGeometry(3.4, 11, 4), gold); const b = a + TAU / 10; small.position.set(Math.cos(b) * 19.2, 19.5, Math.sin(b) * 19.2); small.rotation.y = b + Math.PI / 4; C.add(small);
      const j = gem(i + 2, 4.6); j.position.set(Math.cos(b) * 20.4, 7, Math.sin(b) * 20.4); j.scale.set(0.8, 1.2, 0.8); C.add(j);
    }
    C.add(halo(c, 60, 0.1, 0.35).translateY(22)); C.position.y = 8; g.add(C, sparkles(c, 12, 30, 8, 52, 8));
    c.on((t) => { C.position.y = 8 + Math.sin(t * 2) * 2.5; C.rotation.y = t * 0.8; });
    return g;
  },
  /** Cubo dentro de un cubo (teseracto) que respira y gira. */
  tesseract(c) {
    const g = new THREE.Group(); g.position.y = 34; const S = 16;
    const edgeMat = c.M({ mix: 1, glow: 0.68, rim: 0.4, metalness: 0.1, roughness: 0.4, flow: 0.035 });
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
    const corners = (h: number) => [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new THREE.Vector3(x * h, y * h, z * h))));
    const edges = (vs: THREE.Vector3[]) => { const e: [number, number][] = []; for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) { const d = vs[i].clone().sub(vs[j]); const nz = [d.x, d.y, d.z].filter((v) => Math.abs(v) > 1e-6).length; if (nz === 1) e.push([i, j]); } return e; };
    const outerV = corners(S), E = edges(outerV);
    const dummy = new THREE.Object3D(); const up = new THREE.Vector3(0, 1, 0);
    const place = (im: THREE.InstancedMesh, i: number, a: THREE.Vector3, b: THREE.Vector3, th: number) => { const d = b.clone().sub(a); dummy.position.copy(a).add(b).multiplyScalar(0.5); dummy.quaternion.setFromUnitVectors(up, d.clone().normalize()); dummy.scale.set(th, d.length(), th); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); };
    const outer = new THREE.InstancedMesh(cyl, edgeMat, 12), inner = new THREE.InstancedMesh(cyl, edgeMat, 12), links = new THREE.InstancedMesh(cyl, edgeMat, 8);
    E.forEach(([i, j], k) => place(outer, k, outerV[i], outerV[j], 1.15)); outer.instanceMatrix.needsUpdate = true;
    const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(2.3, 10, 8), basic(c, 0.4, 0.8), 16); const core = mesh(new THREE.OctahedronGeometry(4, 0), basic(c, 0.6, 0.8));
    g.add(outer, inner, links, dots, core, halo(c, 56, 0.2, 0.5), sparkles(c, 8, 28, -20, 24, 6));
    c.on((t) => {
      const k = 0.5 + Math.sin(t * 1.3) * 0.13; const innerV = outerV.map((v) => v.clone().multiplyScalar(k));
      E.forEach(([i, j], n) => place(inner, n, innerV[i], innerV[j], 0.95)); inner.instanceMatrix.needsUpdate = true;
      outerV.forEach((v, i) => place(links, i, v, innerV[i], 0.7)); links.instanceMatrix.needsUpdate = true;
      outerV.forEach((v, i) => { dummy.position.copy(v); dummy.quaternion.identity(); dummy.scale.setScalar(1); dummy.updateMatrix(); dots.setMatrixAt(i, dummy.matrix); dummy.position.copy(innerV[i]); dummy.scale.setScalar(0.75); dummy.updateMatrix(); dots.setMatrixAt(8 + i, dummy.matrix); }); dots.instanceMatrix.needsUpdate = true;
      g.rotation.y = t * 0.7; g.rotation.x = 0.55 + Math.sin(t * 0.5) * 0.25; g.position.y = 34 + Math.sin(t * 2) * 2; core.rotation.y = t * 2; core.scale.setScalar(1 + Math.sin(t * 5) * 0.15);
    });
    return g;
  },
  /** Planeta con anillos y una luna que lo orbita. */
  planet(c) {
    const g = new THREE.Group(); const P = new THREE.Group(); P.position.y = 36;
    const globe = mesh(new THREE.SphereGeometry(17, 40, 28), c.M({ mix: 0.92, glow: 0.22, rim: 1.2, metalness: 0.1, roughness: 0.55, flow: 0.07 }));
    const ring = mesh(new THREE.RingGeometry(21.5, 30, 72, 3), c.M({ mix: 1, glow: 0.43, rim: 0.32, metalness: 0.1, roughness: 0.5, opacity: 0.72, side: THREE.DoubleSide, flow: 0.04 })); ring.rotation.x = -Math.PI / 2;
    const ringHolder = new THREE.Group(); ringHolder.rotation.set(0.42, 0, 0.2); ringHolder.add(ring);
    const moon = mesh(new THREE.SphereGeometry(4.3, 18, 14), c.M({ color: 0xcfd6e6, mix: 0.4, glow: 0.12, rim: 0.96, metalness: 0.1, roughness: 0.7 }));
    P.add(globe, ringHolder, moon, halo(c, 70, 0.3, 0.4)); g.add(P, sparkles(c, 10, 34, -10, 40, 6));
    c.on((t) => { globe.rotation.y = t * 0.7; ringHolder.rotation.z = 0.2 + Math.sin(t * 0.8) * 0.08; moon.position.set(Math.cos(t * 1.5) * 36, Math.sin(t * 1.5) * 10, Math.sin(t * 1.5) * 36); P.position.y = 36 + Math.sin(t * 1.7) * 2; });
    return g;
  },
};

/** Fichas premium que sabe construir el motor (las pruebas comprueban que coinciden con el catálogo). */
export const PREMIUM_BUILDERS = Object.keys(BUILD) as PremiumPieceId[];

export function buildPremiumPiece(id: PremiumPieceId, look: HueMode = 'cycle', animated = true, phase = Math.random() * 6): PremiumPiece {
  const root = new THREE.Group(); const ctl = new RgbCtl(); ctl.set(look); ctl.setAnimated(animated);
  const tickers: ((t: number, dt: number) => void)[] = [];
  const c: Ctx = { ctl, M: (o) => rgbMaterial(ctl, o), on: (f) => void tickers.push(f) };
  root.add(groundGlow(c, 34), BUILD[id](c)); root.userData.premium = id;
  // `phase`: desfase para que dos fichas iguales no vayan al unísono (fijo en las pruebas)
  let still = false; // con animaciones reducidas la pose no cambia: se calcula una vez
  const run = (t: number, dt: number) => {
    if (!ctl.animated) { if (still) return; still = true; } else still = false;
    ctl.tick(t + phase); for (const f of tickers) f(ctl.t, dt);
  };
  run(0.4, 0);
  return {
    root, ctl,
    update: run,
    setLook: (m) => { ctl.set(m); still = false; },
    setAnimated: (on) => { ctl.setAnimated(on); still = false; },
    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose();
        (m as THREE.InstancedMesh).isInstancedMesh && (m as THREE.InstancedMesh).dispose();
        const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []; for (const x of mats) { const map = (x as THREE.MeshBasicMaterial).map; if (map && !map.userData.shared) map.dispose(); x.dispose(); }
      });
    },
  };
}
