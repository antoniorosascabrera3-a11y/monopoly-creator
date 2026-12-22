// Fichas RGB (ampliación, lote 1): modelos hechos por código con luz propia que cambia de color. Cada constructor recibe un `Ctx` (ver pieceKit.ts)
// y devuelve un grupo de unos 35–60 unidades de alto; `c.on(...)` registra la animación.
import * as THREE from 'three';
import { TAU, additive, basic, edgeTubes, halo, lathe, mesh, roundedBox, rod, sparkles, tex, type Ctx } from './pieceKit';
import { softDot } from './fxTex';

type Builder = (c: Ctx) => THREE.Object3D;
const DARK = 0x161a29;
/** Metal oscuro con un toque del color RGB en los bordes (carcasas, bases). */
const shell = (c: Ctx, extra: Partial<Parameters<Ctx['M']>[0]> = {}) => c.M({ color: DARK, mix: 0, glow: 0, rim: 0.5, metalness: 0.6, roughness: 0.32, ...extra });
/** Material que brilla con el color RGB (neón, luces). */
const neon = (c: Ctx, flow = 0.03, glow = 0.75) => c.M({ mix: 1, glow, rim: 0.5, metalness: 0.1, roughness: 0.4, flow });

export const RGB_NEW_A = {
  /** Estrella de neón: cuerpo oscuro con contorno luminoso por delante y por detrás. */
  neon_star(c) {
    const g = new THREE.Group(); const S = new THREE.Group(); S.position.y = 37;
    const R = 26, r = 11.6, depth = 5;
    const pts: THREE.Vector2[] = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r : R; pts.push(new THREE.Vector2(Math.cos(a) * rr, Math.sin(a) * rr)); }
    const shape = new THREE.Shape(pts); const body = mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 1.2, bevelSize: -0.6, bevelOffset: 0, bevelSegments: 2 }), shell(c, { metalness: 0.85, roughness: 0.26, rim: 0.7 }));
    body.position.z = -depth / 2; S.add(body);
    const m = neon(c, 0.03, 0.8); const z = depth / 2 + 1.6;
    for (const sz of [z, -z]) S.add(edgeTubes(pts.map((p) => new THREE.Vector3(p.x, p.y, sz)), 1.35, m));
    // estrella pequeña luminosa en el centro (dos caras) y cinco puntos de luz en las puntas
    const inner: THREE.Vector3[] = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? 3.6 : 8.4; inner.push(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, 0)); }
    const core = new THREE.Group(); for (const sz of [z - 0.4, -z + 0.4]) { const e = edgeTubes(inner.map((p) => p.clone().setZ(sz)), 0.75, basic(c, 0.5, 0.72)); core.add(e); }
    S.add(core);
    for (let i = 0; i < 5; i++) { const a = Math.PI / 2 + (i * 2 * Math.PI) / 5; const t = mesh(new THREE.SphereGeometry(2.1, 12, 10), basic(c, i * 0.2, 0.75)); t.position.set(Math.cos(a) * (R + 1.2), Math.sin(a) * (R + 1.2), 0); S.add(t); }
    S.add(halo(c, 76, 0.15, 0.45)); g.add(S, sparkles(c, 12, 32, 8, 66, 7));
    c.on((t) => { S.rotation.y = t * 1.1; S.rotation.z = Math.sin(t * 0.9) * 0.14; S.position.y = 37 + Math.sin(t * 2) * 2.2; const k = 1 + Math.sin(t * 4) * 0.06; core.scale.set(k, k, 1); });
    return g;
  },

  /** Doble hélice de ADN: dos hebras de colores contrarios unidas por peldaños (cada mitad del peldaño lleva el color de su hebra). */
  dna(c) {
    const g = new THREE.Group(); const D = new THREE.Group(); D.position.y = 36;
    const H = 58, R = 14.5, turns = 2, N = 26;
    class Helix extends THREE.Curve<THREE.Vector3> { constructor(private ph: number) { super(); } getPoint(t: number, o = new THREE.Vector3()) { const a = t * turns * TAU + this.ph; return o.set(Math.cos(a) * R, (t - 0.5) * H, Math.sin(a) * R); } }
    const mA = c.M({ mix: 1, glow: 0.7, rim: 0.5, metalness: 0.15, roughness: 0.35, flow: 0.02 }); const mB = basic(c, 0.5, 0.62);
    const strandA = mesh(new THREE.TubeGeometry(new Helix(0), 170, 2.1, 12), mA);
    const strandB = mesh(new THREE.TubeGeometry(new Helix(Math.PI), 170, 2.1, 12), mB);
    const half = new THREE.CylinderGeometry(1, 1, 1, 8);
    const rungsA = new THREE.InstancedMesh(half, mA, N), rungsB = new THREE.InstancedMesh(half, mB, N);
    const nodesA = new THREE.InstancedMesh(new THREE.SphereGeometry(3, 14, 10), mA, N), nodesB = new THREE.InstancedMesh(new THREE.SphereGeometry(3, 14, 10), mB, N);
    const o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
    const seg = (im: THREE.InstancedMesh, i: number, a: THREE.Vector3, b: THREE.Vector3, r: number) => { const d = b.clone().sub(a); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(up, d.clone().normalize()); o.scale.set(r, d.length(), r); o.updateMatrix(); im.setMatrixAt(i, o.matrix); };
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N; const a = t * turns * TAU; const y = (t - 0.5) * H;
      const p1 = new THREE.Vector3(Math.cos(a) * R, y, Math.sin(a) * R), p2 = new THREE.Vector3(-Math.cos(a) * R, y, -Math.sin(a) * R), mid = new THREE.Vector3(0, y, 0);
      seg(rungsA, i, p1, mid, 1.05); seg(rungsB, i, mid, p2, 1.05);
      o.quaternion.identity(); o.scale.setScalar(0.85); o.position.copy(p1); o.updateMatrix(); nodesA.setMatrixAt(i, o.matrix); o.position.copy(p2); o.updateMatrix(); nodesB.setMatrixAt(i, o.matrix);
    }
    for (const im of [rungsA, rungsB, nodesA, nodesB]) { im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; }
    D.add(strandA, strandB, rungsA, rungsB, nodesA, nodesB, halo(c, 76, 0.3, 0.3)); g.add(D, sparkles(c, 10, 24, 6, 70, 6));
    c.on((t) => { D.rotation.y = t * 1.0; D.rotation.z = 0.16 + Math.sin(t * 0.7) * 0.05; D.position.y = 36 + Math.sin(t * 1.8) * 2; });
    return g;
  },

  /** Átomo: núcleo de esferas y tres órbitas inclinadas con un electrón cada una. */
  atom(c) {
    const g = new THREE.Group(); const A = new THREE.Group(); A.position.y = 37;
    const nucleus = new THREE.Group(); const mA = c.M({ mix: 1, glow: 0.72, rim: 0.6, metalness: 0.1, roughness: 0.3, flow: 0.04 });
    const mB = basic(c, 0.5, 0.65);
    const ball = new THREE.SphereGeometry(4.3, 20, 14);
    const spots: [number, number, number][] = [[3.4, 3.4, 3.4], [-3.4, -3.4, 3.4], [-3.4, 3.4, -3.4], [3.4, -3.4, -3.4], [0, 0, 0], [0, 6, 0], [0, -6, 0], [6, 0, 0], [-6, 0, 0]];
    spots.forEach((p, i) => { const b = mesh(ball, i % 2 ? mB : mA); b.position.set(...p); b.scale.setScalar(1.0); nucleus.add(b); });
    const core = halo(c, 44, 0.1, 0.8); nucleus.add(core);
    A.add(nucleus);
    const orbits: { grp: THREE.Group; e: THREE.Object3D; sp: number; ph: number }[] = [];
    for (let k = 0; k < 3; k++) {
      const grp = new THREE.Group(); grp.rotation.set(1.05, (k * Math.PI) / 3 * 2, 0); const ring = mesh(new THREE.TorusGeometry(26, 0.65, 8, 84), neon(c, 0.02, 0.6)); grp.add(ring);
      const e = new THREE.Group(); e.add(mesh(new THREE.SphereGeometry(3.1, 16, 12), basic(c, k * 0.33, 0.75)), halo(c, 18, k * 0.33, 0.9)); grp.add(e); A.add(grp); orbits.push({ grp, e, sp: 2.1 + k * 0.5, ph: k * 2.1 });
    }
    g.add(A, sparkles(c, 10, 34, 6, 68, 6));
    c.on((t) => {
      A.rotation.y = t * 0.45; A.rotation.x = Math.sin(t * 0.6) * 0.18; A.position.y = 37 + Math.sin(t * 1.7) * 2; const k = 1 + Math.sin(t * 5) * 0.08; nucleus.scale.setScalar(k); nucleus.rotation.y = t * 1.4;
      for (const o of orbits) { const a = t * o.sp + o.ph; o.e.position.set(Math.cos(a) * 26, Math.sin(a) * 26, 0); }
    });
    return g;
  },

  /** Disco de vinilo con surcos, etiqueta RGB y aro de neón; gira sobre su eje. */
  vinyl(c) {
    const g = new THREE.Group(); const V = new THREE.Group(); V.position.y = 36;
    const R = 25;
    const grooves = tex('vinyl-grooves', (x, s) => {
      x.fillStyle = '#07070b'; x.fillRect(0, 0, s, s); const cx = s / 2;
      for (let r = s * 0.17; r < s * 0.485; r += 1.35) { x.strokeStyle = `rgba(255,255,255,${0.09 + ((r * 7) % 5) * 0.03})`; x.lineWidth = 0.7; x.beginPath(); x.arc(cx, cx, r, 0, TAU); x.stroke(); }
      for (const r of [0.26, 0.33, 0.39, 0.45]) { x.strokeStyle = 'rgba(0,0,0,0.9)'; x.lineWidth = 2.2; x.beginPath(); x.arc(cx, cx, r * s, 0, TAU); x.stroke(); }
      for (const [a0, w] of [[0.15, 0.5], [0.15 + Math.PI, 0.5]] as const) { x.fillStyle = 'rgba(255,255,255,0.09)'; x.beginPath(); x.moveTo(cx, cx); x.arc(cx, cx, s * 0.49, a0 - w / 2, a0 + w / 2); x.closePath(); x.fill(); }
    }, { size: 512 });
    const disc = new THREE.Group(); const dMat = c.M({ color: 0xffffff, map: grooves, mix: 0, glow: 0, rim: 0.1, metalness: 0.25, roughness: 0.3 });
    const cyl = mesh(new THREE.CylinderGeometry(R, R, 1.6, 72), [c.M({ color: 0x0a0a10, mix: 0.05, rim: 0.7, metalness: 0.4, roughness: 0.3 }), dMat, dMat]); cyl.rotation.x = Math.PI / 2; disc.add(cyl);
    const label = mesh(new THREE.CylinderGeometry(8.2, 8.2, 1.9, 40), [c.M({ mix: 1, glow: 0.2, rim: 0.2 }), basic(c, 0.0, 0.58), basic(c, 0.0, 0.58)]); label.rotation.x = Math.PI / 2; disc.add(label);
    const labelRing = mesh(new THREE.TorusGeometry(5.6, 0.28, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 })); for (const sz of [1.02, -1.02]) { const l2 = labelRing.clone(); l2.position.z = sz; disc.add(l2); }
        const hub = mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.8, 14), new THREE.MeshStandardMaterial({ color: 0xd8dbe6, metalness: 1, roughness: 0.25 })); hub.rotation.x = Math.PI / 2; disc.add(hub);
    const edge = mesh(new THREE.TorusGeometry(R + 0.2, 0.95, 10, 90), neon(c, 0.025, 0.85));
    V.add(disc, edge, halo(c, 74, 0.2, 0.35));
    // soporte: base redonda + pie que sujeta el disco por abajo
    const base = mesh(new THREE.CylinderGeometry(15, 17, 3.4, 40), shell(c)); base.position.y = 1.7;
    const ring = mesh(new THREE.TorusGeometry(15.6, 0.7, 8, 50), neon(c, 0.02, 0.8)); ring.rotation.x = Math.PI / 2; ring.position.y = 3.2;
    const neck = mesh(new THREE.CylinderGeometry(2.1, 3.2, 8, 14), shell(c, { metalness: 0.9 })); neck.position.y = 7.2;
    g.add(base, ring, neck, V, sparkles(c, 8, 30, 8, 66, 6));
    c.on((t) => { disc.rotation.z = -t * 2.4; V.rotation.y = t * 0.7; V.position.y = 36 + Math.sin(t * 1.6) * 1.2; });
    return g;
  },

  /** Control de videojuegos: carcasa oscura, tira RGB en el borde, botones de colores y palancas. */
  gamepad(c) {
    const g = new THREE.Group(); const G = new THREE.Group(); G.position.y = 33; G.rotation.order = 'YXZ'; // primero se inclina hacia arriba y después gira, para que la cara de botones siga mirando al frente (+X)
    const sh = new THREE.Shape(); sh.moveTo(0, 10.5);
    sh.bezierCurveTo(8, 11.5, 17, 12, 23, 9); sh.bezierCurveTo(30, 5, 33, -8, 30, -16); sh.bezierCurveTo(28.5, -20.5, 21, -21, 18.5, -14); sh.bezierCurveTo(17, -9, 12, -6.5, 6, -6.5);
    sh.lineTo(-6, -6.5); sh.bezierCurveTo(-12, -6.5, -17, -9, -18.5, -14); sh.bezierCurveTo(-21, -21, -28.5, -20.5, -30, -16); sh.bezierCurveTo(-33, -8, -30, 5, -23, 9); sh.bezierCurveTo(-17, 12, -8, 11.5, 0, 10.5);
    const depth = 7; const body = mesh(new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 2.4, bevelSize: 1.1, bevelSegments: 5, curveSegments: 18 }), shell(c, { color: 0x232840, metalness: 0.4, roughness: 0.4, rim: 0.3 }));
    body.position.z = -depth / 2; G.add(body);
    const pts = sh.getSpacedPoints(110).map((p) => new THREE.Vector3(p.x, p.y, 0)); const strip = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 220, 1.15, 8, true), neon(c, 0.025, 0.9)); strip.scale.set(1.035, 1.035, 1); G.add(strip);
    const zt = depth / 2 + 2.4;
    const stick = (x: number, y: number, hue: number) => {
      const b = mesh(new THREE.TorusGeometry(5.5, 0.95, 8, 28), neon(c, 0.04, 0.7)); b.position.set(x, y, zt - 0.2);
      const st = mesh(new THREE.CylinderGeometry(2.1, 2.4, 3.6, 16), shell(c, { color: 0x0e1018, metalness: 0.2, roughness: 0.6 })); st.rotation.x = Math.PI / 2; st.position.set(x, y, zt + 1.2);
      const cap = mesh(new THREE.SphereGeometry(3.6, 18, 10, 0, TAU, 0, Math.PI / 2), shell(c, { color: 0x232738, metalness: 0.25, roughness: 0.55 })); cap.rotation.x = Math.PI / 2; cap.scale.y = 0.55; cap.position.set(x, y, zt + 2.6);
      const dot = mesh(new THREE.CircleGeometry(1.1, 12), basic(c, hue, 0.7)); dot.position.set(x, y, zt + 4.45); G.add(b, st, cap, dot);
    };
    stick(-17, 2.5, 0.1); stick(9.5, -4.2, 0.55);
    // cruceta
    const dpad = new THREE.Group(); const dm = shell(c, { color: 0x252a3d, metalness: 0.3, roughness: 0.5 });
    const ha = mesh(new THREE.BoxGeometry(9.4, 3.2, 2.2), dm), va = mesh(new THREE.BoxGeometry(3.2, 9.4, 2.2), dm); dpad.add(ha, va, mesh(new THREE.TorusGeometry(5.4, 0.4, 6, 24), neon(c, 0.04, 0.55)).translateZ(-0.8)); dpad.position.set(-8.3, -4.4, zt + 0.2); G.add(dpad);
    // botones A B X Y
    const bGeo = new THREE.CylinderGeometry(2.1, 2.1, 1.8, 18); const bPos: [number, number][] = [[0, -4.2], [4.2, 0], [-4.2, 0], [0, 4.2]];
    bPos.forEach(([dx, dy], i) => { const b = mesh(bGeo, basic(c, i * 0.25, 0.6)); b.rotation.x = Math.PI / 2; b.position.set(17 + dx, 2.5 + dy, zt + 0.5); G.add(b, mesh(new THREE.TorusGeometry(2.3, 0.35, 6, 18), shell(c, { color: 0x0e1018 })).translateX(17 + dx).translateY(2.5 + dy).translateZ(zt + 0.3)); });
    const logo = mesh(new THREE.CylinderGeometry(2.4, 2.4, 1.2, 20), basic(c, 0.15, 0.7)); logo.rotation.x = Math.PI / 2; logo.position.set(0, 5.5, zt + 0.4); G.add(logo, halo(c, 14, 0.15, 0.5).translateZ(zt + 1).translateY(5.5));
    for (const x of [-4.6, 4.6]) { const sm = mesh(new THREE.CapsuleGeometry(0.7, 2, 4, 8), shell(c, { color: 0x252a3d })); sm.rotation.z = Math.PI / 2; sm.position.set(x, 1.5, zt + 0.2); G.add(sm); }
    // gatillos y bumpers
    for (const sx of [-1, 1]) {
      const bump = mesh(new THREE.CapsuleGeometry(2.1, 12, 4, 10), shell(c, { color: 0x20253a, metalness: 0.5, roughness: 0.35 })); bump.rotation.z = Math.PI / 2 + sx * 0.18; bump.position.set(sx * 17.5, 11.2, 0.4); G.add(bump);
      const trig = mesh(new THREE.BoxGeometry(9, 3.4, 4), shell(c, { color: 0x15182a })); trig.position.set(sx * 17.5, 13.2, -2.6); trig.rotation.z = sx * -0.2; G.add(trig);
    }
    g.add(G, sparkles(c, 10, 34, 6, 62, 6));
    c.on((t) => { G.rotation.set(-0.72, Math.PI / 2 + Math.sin(t * 0.8) * 0.85, Math.sin(t * 1.3) * 0.04); G.position.y = 33 + Math.sin(t * 1.9) * 2; });
    return g;
  },

  /** Audífonos gamer con aros de luz, micrófono y ondas de sonido que salen de cada lado. */
  headphones(c) {
    const g = new THREE.Group(); const H = new THREE.Group(); H.position.y = 24;
    const dark = shell(c, { color: 0x1a1e2e, metalness: 0.5, roughness: 0.38 }); const soft = shell(c, { color: 0x0f1118, metalness: 0.05, roughness: 0.85, rim: 0.4 });
    const band = mesh(new THREE.TorusGeometry(21, 2.4, 14, 64, Math.PI), dark); band.position.y = 4; H.add(band);
    const pad = mesh(new THREE.TorusGeometry(20.6, 3.1, 12, 64, Math.PI * 0.62), soft); pad.rotation.z = Math.PI * 0.19; pad.position.set(0, 3.2, 0); pad.scale.set(1, 1, 0.9); H.add(pad);
    const stripe = mesh(new THREE.TorusGeometry(21, 0.75, 8, 64, Math.PI * 0.9), neon(c, 0.03, 0.9)); stripe.rotation.z = Math.PI * 0.05; stripe.position.set(0, 4, 2.2); H.add(stripe);
    const waves: { m: THREE.Mesh; ph: number; sx: number }[] = [];
    for (const sx of [-1, 1]) {
      const cup = new THREE.Group(); cup.position.set(sx * 21, 4, 0);
      const yoke = mesh(new THREE.CylinderGeometry(1.8, 1.8, 8, 10), dark); yoke.position.y = 3; yoke.rotation.z = 0; cup.add(yoke);
      const shellM = mesh(new THREE.CylinderGeometry(11.5, 11.5, 8.5, 40), dark); shellM.rotation.z = Math.PI / 2; shellM.position.set(sx * 3.6, -9, 0); cup.add(shellM);
      const cush = mesh(new THREE.TorusGeometry(9, 3.1, 14, 40), soft); cush.rotation.y = Math.PI / 2; cush.position.set(-sx * 1.9, -9, 0); cush.scale.set(1.0, 1.1, 1); cup.add(cush);
      const face = mesh(new THREE.CircleGeometry(8.2, 36), neon(c, 0.03, 0.7)); face.rotation.y = sx * Math.PI / 2; face.position.set(sx * 8.0, -9, 0); cup.add(face);
      const ring = mesh(new THREE.TorusGeometry(9.2, 0.95, 8, 40), neon(c, 0.03, 0.9)); ring.rotation.y = Math.PI / 2; ring.position.set(sx * 7.9, -9, 0); cup.add(ring);
      const logo = mesh(new THREE.CircleGeometry(3.2, 24), shell(c, { color: 0x0b0d16 })); logo.rotation.y = sx * Math.PI / 2; logo.position.set(sx * 8.15, -9, 0); cup.add(logo);
      for (let k = 0; k < 3; k++) { const w = mesh(new THREE.TorusGeometry(8, 0.5, 6, 36), new THREE.MeshBasicMaterial({ ...additive, toneMapped: false })); c.ctl.bind(w.material as THREE.MeshBasicMaterial, k * 0.12, 0.65); w.rotation.y = Math.PI / 2; w.position.set(sx * 9, -9, 0); cup.add(w); waves.push({ m: w, ph: k / 3, sx }); }
      H.add(cup);
    }
    // micrófono flexible con punta de espuma
    const boom = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-26, -13, 2), new THREE.Vector3(-29, -18, 9), new THREE.Vector3(-25, -22, 18), new THREE.Vector3(-16, -22.5, 24)]), 28, 0.95, 8), dark); H.add(boom);
    const tip = mesh(new THREE.CapsuleGeometry(2.2, 3.4, 4, 10), soft); tip.position.set(-14, -22.5, 24.6); tip.rotation.z = Math.PI / 2; H.add(tip);
    const led = mesh(new THREE.SphereGeometry(0.9, 8, 6), basic(c, 0.3, 0.7)); led.position.set(-12.2, -22.5, 24.6); H.add(led);
    H.add(halo(c, 78, 0.25, 0.28)); g.add(H, sparkles(c, 8, 34, 4, 60, 6));
    c.on((t) => {
      H.rotation.y = t * 0.9; H.rotation.z = Math.sin(t * 1.2) * 0.04; H.position.y = 24 + Math.sin(t * 1.8) * 1.8;
      for (const w of waves) { const k = (t * 0.55 + w.ph) % 1; w.m.scale.setScalar(0.75 + k * 1.1); w.m.position.x = w.sx * (9 + k * 5); (w.m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.75; }
    });
    return g;
  },
} satisfies Record<string, Builder>;

/** Aro fino de un material aditivo que sigue el color RGB (ondas, escáneres). */
const glowRing = (c: Ctx, r: number, tube: number, off = 0, opacity = 0.8) => { const m = new THREE.MeshBasicMaterial({ ...additive, toneMapped: false, opacity }); c.ctl.bind(m, off, 0.6); return mesh(new THREE.TorusGeometry(r, tube, 8, 64), m); };

export const RGB_NEW_B = {
  /** Lámpara de lava: base metálica, vidrio con líquido de color y burbujas que suben y bajan. */
  lava_lamp(c) {
    const g = new THREE.Group(); const L = new THREE.Group(); L.scale.setScalar(1.02);
    const metal = shell(c, { metalness: 0.85, roughness: 0.28, rim: 0.4 });
    const base = mesh(lathe([[0, 0], [14, 0], [14.6, 1.4], [13.4, 3.4], [10.6, 8], [8.6, 12], [7.6, 13.4], [0, 13.4]], 56, 40), metal);
    const trim = glowRing(c, 14.1, 0.55, 0.1, 0.9); trim.rotation.x = Math.PI / 2; trim.position.y = 2.2;
    const profile = [[7.5, 13.4], [8.7, 16], [8.5, 25], [7.2, 36], [5.8, 46], [5, 52], [4.7, 54.4]];
    const glass = mesh(lathe(profile, 48, 40), c.M({ color: 0xffffff, mix: 0.1, glow: 0, rim: 1.3, metalness: 0, roughness: 0.04, opacity: 0.2, side: THREE.DoubleSide }));
    const liquid = mesh(lathe(profile.map(([r, y]) => [r * 0.93, y + (y > 14 ? 0 : 0.6)]), 40, 40), c.M({ mix: 1, glow: 0.34, rim: 0.2, metalness: 0, roughness: 0.4, opacity: 0.55, flow: 0.012, side: THREE.DoubleSide }));
    const cap = mesh(lathe([[4.8, 54], [5.3, 55.2], [5.2, 58], [4, 60.4], [2.4, 61.6], [0, 62]], 40, 30), metal);
    const bulb = halo(c, 40, 0.5, 0.9); bulb.position.y = 17;
    L.add(base, trim, liquid, glass, cap, bulb);
    const blobMat = [c.M({ mix: 1, glow: 1.0, rim: 0.3, metalness: 0, roughness: 0.35, flow: 0.05 }), basic(c, 0.5, 0.62), c.M({ mix: 1, glow: 1.0, rim: 0.3, metalness: 0, roughness: 0.35, flow: -0.05 })];
    const blobs = Array.from({ length: 7 }, (_, i) => { const m = mesh(new THREE.SphereGeometry(1, 20, 14), blobMat[i % 3]); L.add(m); return { m, r: 2.6 + (i % 4) * 0.85, sp: 0.5 + (i * 0.173) % 0.55, ph: i * 1.37, ox: Math.cos(i * 2.4) * 1.6, oz: Math.sin(i * 2.4) * 1.6 }; });
    g.add(L, sparkles(c, 8, 16, 10, 62, 5));
    c.on((t) => {
      for (const b of blobs) {
        const k = (Math.sin(t * b.sp + b.ph) + 1) / 2; const y = 19 + k * 31; const rad = (profile.reduce((a, [r, py], idx, arr) => idx && y >= arr[idx - 1][1] && y <= py ? arr[idx - 1][0] + (r - arr[idx - 1][0]) * ((y - arr[idx - 1][1]) / (py - arr[idx - 1][1])) : a, 7) * 0.93) - b.r * 0.9;
        const vy = Math.cos(t * b.sp + b.ph); b.m.position.set(b.ox * Math.max(0.2, rad / 5), y, b.oz * Math.max(0.2, rad / 5)); b.m.scale.set(b.r * (1 - 0.1 * Math.abs(vy)), b.r * (1 + 0.28 * Math.abs(vy)), b.r * (1 - 0.1 * Math.abs(vy)));
      }
      L.rotation.y = t * 0.5; bulb.scale.setScalar(40 * (1 + Math.sin(t * 3) * 0.06));
    });
    return g;
  },

  /** Bola de cristal sobre un pedestal con energía de colores girando dentro. */
  crystal_ball(c) {
    const g = new THREE.Group(); const metal = shell(c, { metalness: 0.9, roughness: 0.25, rim: 0.35 });
    const foot = mesh(lathe([[0, 0], [15.5, 0], [16, 1.4], [15, 3], [11, 4.4], [7.8, 6.6], [6.8, 9], [8.4, 11.2], [12.4, 12.4], [13.4, 13.4], [12.6, 14.4], [0, 14.4]], 60, 60), metal);
    const trimA = glowRing(c, 15.6, 0.6, 0, 0.95); trimA.rotation.x = Math.PI / 2; trimA.position.y = 1.5;
    const trimB = glowRing(c, 13.1, 0.55, 0.3, 0.95); trimB.rotation.x = Math.PI / 2; trimB.position.y = 13.6;
    const gold = new THREE.MeshStandardMaterial({ color: 0xe0b85c, metalness: 0.95, roughness: 0.22 });
    const cradle = new THREE.Group(); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; const st = mesh(new THREE.SphereGeometry(1.2, 12, 8), gold); st.position.set(Math.cos(a) * 12.4, 14.3, Math.sin(a) * 12.4); cradle.add(st); }
    const BALL = new THREE.Group(); BALL.position.y = 31;
    const R = 17.5;
    const glass = mesh(new THREE.SphereGeometry(R, 48, 32), c.M({ color: 0xffffff, mix: 0.05, glow: 0, rim: 0.85, metalness: 0, roughness: 0.02, opacity: 0.1, side: THREE.DoubleSide }));
    const knot = mesh(new THREE.TorusKnotGeometry(7.2, 1.7, 140, 14, 2, 3), c.M({ mix: 1, glow: 0.95, rim: 0.35, metalness: 0.1, roughness: 0.3, flow: 0.05 }));
    const knot2 = mesh(new THREE.TorusKnotGeometry(4, 0.9, 100, 10, 3, 2), basic(c, 0.5, 0.65));
    const coreOrb = mesh(new THREE.SphereGeometry(2.6, 16, 12), basic(c, 0.2, 0.85));
    const motes = (() => { const n = 46; const pos = new Float32Array(n * 3); const seeds = Array.from({ length: n }, (_, i) => ({ a: i * 2.399, r: 5 + (i % 7) * 1.35, y: ((i * 53) % 100) / 100 * 2 - 1, sp: 0.4 + (i % 5) * 0.14 }));
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const pm = new THREE.PointsMaterial({ map: softDot(), size: 3.2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); c.ctl.bind(pm, 0.3, 0.7);
      const pts = new THREE.Points(geo, pm); pts.frustumCulled = false;
      c.on((t) => { seeds.forEach((s, i) => { const a = s.a + t * s.sp; const yy = s.y * 10 + Math.sin(t * s.sp * 2 + i) * 2; const rr = Math.min(s.r, Math.sqrt(Math.max(1, (R - 2) ** 2 - yy * yy))); pos[i * 3] = Math.cos(a) * rr; pos[i * 3 + 1] = yy; pos[i * 3 + 2] = Math.sin(a) * rr; }); (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true; });
      return pts; })();
    const shine = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false })); shine.scale.set(9, 6, 1); shine.position.set(-7, 9, 11);
    BALL.add(glass, knot, knot2, coreOrb, motes, halo(c, 50, 0.1, 0.55), shine);
    g.add(foot, trimA, trimB, cradle, BALL, sparkles(c, 10, 26, 10, 56, 6));
    c.on((t) => { knot.rotation.set(t * 0.9, t * 0.6, 0); knot2.rotation.set(-t * 1.3, t * 0.8, t * 0.4); coreOrb.scale.setScalar(1 + Math.sin(t * 4) * 0.2); BALL.position.y = 31 + Math.sin(t * 1.4) * 0.6; });
    return g;
  },

  /** Lazo infinito (lemniscata) de neón con una luz que lo recorre y estela de destellos. */
  infinity(c) {
    const g = new THREE.Group(); const I = new THREE.Group(); I.position.y = 34;
    const A = 25;
    const pt = (th: number, o = new THREE.Vector3()) => { const d = 1 + Math.sin(th) ** 2; return o.set((A * Math.cos(th)) / d, (A * 1.5 * Math.sin(th) * Math.cos(th)) / d, 6 * Math.sin(th)); };
    class Lem extends THREE.Curve<THREE.Vector3> { constructor() { super(); } getPoint(t: number, o = new THREE.Vector3()) { return pt(t * TAU, o); } }
    const curve = new Lem();
    const outer = mesh(new THREE.TubeGeometry(curve, 240, 3.3, 14, true), c.M({ color: 0x151a2a, mix: 0.8, glow: 0.75, rim: 0.6, metalness: 0.2, roughness: 0.3, flow: 0.04 }));
    const coreT = mesh(new THREE.TubeGeometry(curve, 240, 1.15, 8, true), basic(c, 0.12, 0.88));
    const runner = new THREE.Group(); runner.add(mesh(new THREE.SphereGeometry(4.4, 18, 14), basic(c, 0.55, 0.88)), halo(c, 30, 0.55, 0.9));
    const trail = Array.from({ length: 7 }, (_, i) => { const m = mesh(new THREE.SphereGeometry(3.4 - i * 0.35, 12, 10), basic(c, 0.55 - i * 0.03, 0.75)); (m.material as THREE.MeshBasicMaterial).transparent = true; (m.material as THREE.MeshBasicMaterial).opacity = 0.8 - i * 0.1; return m; });
    const ringBase = glowRing(c, 20, 0.5, 0.3, 0.6); ringBase.rotation.x = Math.PI / 2; ringBase.position.y = -30;
    I.add(outer, coreT, runner, ...trail, halo(c, 66, 0.2, 0.28)); g.add(I, ringBase, sparkles(c, 12, 34, 6, 62, 6));
    ringBase.position.y = 3; ringBase.scale.setScalar(1.15);
    c.on((t) => {
      I.rotation.y = t * 0.8; I.position.y = 36 + Math.sin(t * 1.7) * 2; const th = t * 1.5; pt(th, runner.position); trail.forEach((m, i) => pt(th - (i + 1) * 0.16, m.position)); const k = 1 + Math.sin(t * 6) * 0.1; runner.scale.setScalar(k);
    });
    return g;
  },

  /** Globo terráqueo holográfico: puntos con los continentes, retícula, anillo de escaneo y un satélite. */
  hologram_globe(c) {
    const g = new THREE.Group(); const metal = shell(c, { metalness: 0.9, roughness: 0.25, rim: 0.4 });
    const base = mesh(lathe([[0, 0], [15, 0], [15.8, 1.2], [14.6, 3.2], [10.4, 5.4], [8.2, 6.8], [0, 6.8]], 56, 36), metal);
    const trim = glowRing(c, 15.3, 0.6, 0, 0.95); trim.rotation.x = Math.PI / 2; trim.position.y = 1.6;
    const lens = mesh(new THREE.CircleGeometry(7, 36), basic(c, 0.1, 0.8)); lens.rotation.x = -Math.PI / 2; lens.position.y = 6.9;
    const R = 17, GY = 42;
    const beamMat = new THREE.MeshBasicMaterial({ ...additive, toneMapped: false, opacity: 0.16, side: THREE.DoubleSide }); c.ctl.bind(beamMat, 0.2, 0.6);
    const beam = mesh(new THREE.CylinderGeometry(10, 6.8, GY - R + 1 - 7, 32, 1, true), beamMat); beam.position.y = 7 + (GY - R + 1 - 7) / 2;
    const GL = new THREE.Group(); GL.position.y = GY;
    // retícula: 5 paralelos y 6 meridianos como aros muy finos
    const lineMat = new THREE.MeshBasicMaterial({ ...additive, toneMapped: false, opacity: 0.55 }); c.ctl.bind(lineMat, 0.05, 0.6);
    const ringGeo = new THREE.TorusGeometry(1, 0.016, 6, 72);
    const lats = [-60, -30, 0, 30, 60].map((d) => ({ p: [0, Math.sin((d * Math.PI) / 180) * R, 0] as [number, number, number], r: [Math.PI / 2, 0, 0] as [number, number, number], s: Math.cos((d * Math.PI) / 180) * R }));
    const grid = new THREE.Group();
    for (const l of lats) { const m = mesh(ringGeo, lineMat); m.position.set(...l.p); m.rotation.set(...l.r); m.scale.set(l.s, l.s, l.s * 1); m.scale.z = 1; grid.add(m); }
    for (let k = 0; k < 6; k++) { const m = mesh(ringGeo, lineMat); m.scale.setScalar(R); m.rotation.y = (k * Math.PI) / 6; grid.add(m); }
    for (const m of grid.children) { (m as THREE.Mesh).geometry = ringGeo; }
    // continentes: puntos de una espiral de Fibonacci que caen dentro de polígonos aproximados (lon, lat)
    const LAND: number[][][] = [
      [[-168, 66], [-140, 70], [-95, 72], [-65, 62], [-55, 50], [-67, 44], [-76, 35], [-81, 25], [-90, 30], [-97, 26], [-97, 18], [-87, 21], [-83, 10], [-78, 8], [-86, 12], [-95, 16], [-105, 22], [-112, 30], [-118, 34], [-124, 40], [-125, 49], [-135, 58], [-150, 60], [-165, 60]],
      [[-55, 60], [-45, 60], [-20, 70], [-20, 82], [-60, 82], [-72, 76]],
      [[-80, 8], [-62, 11], [-50, 0], [-35, -6], [-39, -15], [-48, -25], [-58, -35], [-65, -42], [-68, -52], [-72, -54], [-75, -45], [-72, -30], [-70, -18], [-81, -6]],
      [[-10, 36], [-9, 43], [-2, 48], [2, 51], [8, 55], [12, 57], [20, 60], [28, 70], [40, 68], [40, 50], [30, 45], [25, 38], [20, 40], [12, 44], [3, 43]],
      [[-17, 21], [-10, 30], [-5, 36], [10, 37], [20, 32], [32, 31], [35, 22], [43, 12], [51, 12], [40, -3], [40, -15], [33, -26], [20, -35], [12, -18], [9, -1], [8, 5], [-8, 4], [-17, 14]],
      [[40, 68], [60, 72], [100, 78], [140, 72], [180, 68], [170, 60], [140, 50], [130, 35], [122, 30], [120, 22], [108, 16], [105, 10], [100, 2], [98, 15], [90, 22], [80, 10], [72, 20], [68, 24], [58, 24], [55, 17], [44, 13], [35, 30], [28, 38], [40, 50]],
      [[114, -22], [122, -18], [137, -12], [142, -11], [150, -22], [153, -28], [147, -38], [138, -35], [130, -32], [115, -34]],
      [[-180, -72], [-90, -75], [0, -70], [90, -68], [180, -72], [180, -90], [-180, -90]],
    ];
    const inside = (lon: number, lat: number) => LAND.some((poly) => { let ins = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) ins = !ins; } return ins; });
    const land: number[] = []; const N = 4600; const ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + 0.5)) / N; const rr = Math.sqrt(1 - y * y); const th = ga * i; const x = Math.cos(th) * rr, z = Math.sin(th) * rr; const lat = (Math.asin(y) * 180) / Math.PI, lon = (Math.atan2(-z, x) * 180) / Math.PI; if (inside(lon, lat)) land.push(x * R, y * R, z * R); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(land, 3));
    const lm = new THREE.PointsMaterial({ map: softDot(), size: 3.1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, sizeAttenuation: true }); c.ctl.bind(lm, 0.15, 0.62);
    const dots = new THREE.Points(lg, lm); dots.frustumCulled = false;
    const sea = mesh(new THREE.SphereGeometry(R * 0.985, 36, 24), c.M({ color: 0x0a1a2a, mix: 0.9, glow: 0.12, rim: 1.4, metalness: 0, roughness: 0.4, opacity: 0.22 }));
    GL.add(sea, grid, dots);
    const scan = glowRing(c, R, 0.38, 0.4, 0.95); scan.rotation.x = Math.PI / 2; GL.add(scan);
    const orbit = new THREE.Group(); orbit.rotation.set(0.5, 0, 0.35); const oring = glowRing(c, R + 9, 0.12, 0.6, 0.35); oring.rotation.x = Math.PI / 2; orbit.add(oring);
    const sat = new THREE.Group(); sat.add(mesh(new THREE.BoxGeometry(2.4, 1.8, 2.4), new THREE.MeshStandardMaterial({ color: 0xd8dbe6, metalness: 0.9, roughness: 0.25 })));
    for (const sx of [-1, 1]) { const pnl = mesh(new THREE.BoxGeometry(4.6, 0.25, 2.2), basic(c, 0.55, 0.55)); pnl.position.x = sx * 3.8; sat.add(pnl); }
    sat.add(halo(c, 9, 0.55, 0.9)); orbit.add(sat); GL.add(orbit);
    g.add(base, trim, lens, beam, GL, sparkles(c, 10, 28, 8, 66, 6));
    c.on((t) => {
      dots.rotation.y = grid.rotation.y = sea.rotation.y = t * 0.5; const k = (Math.sin(t * 0.9) + 1) / 2; const h = (k * 2 - 1) * R * 0.92; scan.position.y = h; scan.scale.setScalar(Math.sqrt(Math.max(0.02, 1 - (h / R) ** 2)));
      sat.position.set(Math.cos(t * 1.1) * (R + 9), 0, Math.sin(t * 1.1) * (R + 9)); sat.rotation.y = -t * 1.1; GL.position.y = GY + Math.sin(t * 1.5) * 1.2; (beamMat as THREE.MeshBasicMaterial).opacity = 0.14 + Math.sin(t * 5) * 0.025;
    });
    return g;
  },

  /** Calavera de azúcar con ojos de fuego RGB, flores de neón en la frente y un aro luminoso que flota encima. */
  skull(c) {
    const g = new THREE.Group(); const S = new THREE.Group(); S.position.y = 30;
    const bone = c.M({ color: 0xe9e4d4, mix: 0, glow: 0, rim: 0.3, metalness: 0, roughness: 0.34 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x07080d, roughness: 0.85, metalness: 0 });
    const cran = mesh(new THREE.SphereGeometry(17, 40, 28), bone); cran.scale.set(1, 0.98, 1.06); cran.position.z = -1;
    const maxilla = mesh(new THREE.SphereGeometry(12.6, 32, 22), bone); maxilla.scale.set(1.0, 0.95, 0.92); maxilla.position.set(0, -9, 6.2);
    const cheeks = [-1, 1].map((sx) => { const m = mesh(new THREE.SphereGeometry(4.8, 16, 12), bone); m.position.set(sx * 10.4, -6.6, 10.4); return m; });
    const jaw = new THREE.Group(); jaw.position.set(0, -15, 3);
    const jawBox = mesh(roundedBox(20, 8.6, 15, 3.6), bone); jawBox.position.set(0, -3.6, 4.6); jaw.add(jawBox);
    // boca: fondo oscuro con dos hileras de dientes por delante y las costuras verticales típicas de las calaveras de azúcar
    const mouth = mesh(roundedBox(17.8, 8.4, 1.0, 0.45), dark); mouth.position.set(0, -18.6, 15.3); S.add(mouth);
    const toothGeo = roundedBox(2.2, 3.5, 1.3, 0.5); const tMat = c.M({ color: 0xf4f0e4, mix: 0, glow: 0, rim: 0.15, metalness: 0, roughness: 0.28 });
    const upper = new THREE.InstancedMesh(toothGeo, tMat, 8), lower = new THREE.InstancedMesh(toothGeo, tMat, 8); const o = new THREE.Object3D();
    for (let i = 0; i < 8; i++) { const x = (i - 3.5) * 2.22; const z = 15.95 - x * x * 0.012; o.position.set(x, -16.7, z); o.rotation.set(0, -x * 0.035, 0); o.updateMatrix(); upper.setMatrixAt(i, o.matrix); o.position.set(x, -20.6, z); o.updateMatrix(); lower.setMatrixAt(i, o.matrix); }
    upper.instanceMatrix.needsUpdate = lower.instanceMatrix.needsUpdate = true; upper.frustumCulled = lower.frustumCulled = false;
    for (let i = -4; i <= 4; i++) { const st = mesh(new THREE.BoxGeometry(0.38, 9, 0.5), dark); st.position.set(i * 2.22, -18.6, 16.15 - i * i * 0.012); S.add(st); }
    const gap = mesh(new THREE.BoxGeometry(17.4, 0.45, 0.5), dark); gap.position.set(0, -18.6, 16.1); S.add(gap);
    S.add(cran, maxilla, ...cheeks, jaw, upper, lower);
    const zFront = (x: number, y: number) => -1 + 1.06 * Math.sqrt(Math.max(1, 17 * 17 - x * x - (y / 0.98) ** 2)) + 0.4;
    const socketGlow: THREE.Mesh[] = [];
    for (const sx of [-1, 1]) {
      const x = sx * 7.4; const sock = mesh(new THREE.SphereGeometry(5.3, 24, 16), dark); sock.scale.set(1, 1.08, 0.5); sock.position.set(x, -3.6, 14.4); S.add(sock);
      const ring = mesh(new THREE.TorusGeometry(6, 0.8, 8, 36), neon(c, 0.04, 0.9)); ring.position.set(x, -3.6, 15.8); S.add(ring);
      const eye = mesh(new THREE.SphereGeometry(2.5, 16, 12), basic(c, sx > 0 ? 0 : 0.5, 0.65)); eye.position.set(x, -3.6, 16.2); S.add(eye); socketGlow.push(eye);
      const hl = halo(c, 13, sx > 0 ? 0 : 0.5, 0.95); hl.position.set(x, -3.6, 17.6); S.add(hl);
    }
    const nose = mesh(new THREE.ConeGeometry(2.9, 5.6, 3), dark); nose.rotation.set(0, Math.PI, Math.PI); nose.scale.z = 0.5; nose.position.set(0, -10.6, 16.6); S.add(nose);
    // flor de neón en la frente y puntos sobre las cejas
    const fy = 9.2; const fz = zFront(0, fy) + 0.5;
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + Math.PI / 2; const pet = mesh(new THREE.SphereGeometry(1.9, 12, 10), basic(c, i * 0.2, 0.62)); pet.scale.z = 0.55; pet.position.set(Math.cos(a) * 3.2, fy + Math.sin(a) * 3.2, fz); S.add(pet); }
    const ctr = mesh(new THREE.SphereGeometry(1.6, 12, 10), basic(c, 0.12, 0.85)); ctr.scale.z = 0.6; ctr.position.set(0, fy, fz + 0.3); S.add(ctr);
    for (let i = 0; i < 7; i++) { const x = (i - 3) * 3.2 * (1 + Math.abs(i - 3) * 0.04); const y = 3.4 - Math.abs(i - 3) * 0.2 + (Math.abs(i - 3) > 2 ? -1.2 : 0); const d = mesh(new THREE.SphereGeometry(0.95, 8, 6), basic(c, i / 7, 0.65)); d.position.set(x, y, zFront(x, y) + 0.2); S.add(d); }
    for (const sx of [-1, 1]) { for (let i = 0; i < 3; i++) { const d = mesh(new THREE.SphereGeometry(0.85, 8, 6), basic(c, 0.3 + i * 0.1, 0.65)); d.position.set(sx * (12.6 + i * 1.3), -3 - i * 3.2, zFront(sx * (12.6 + i * 1.3), -3 - i * 3.2) * 0.8); S.add(d); } }
    const crown = glowRing(c, 14.5, 0.7, 0.2, 0.95); crown.position.y = 23; crown.rotation.x = Math.PI / 2 - 0.2; S.add(crown);
    S.add(halo(c, 66, 0.1, 0.3));
    g.add(S, sparkles(c, 10, 28, 8, 62, 6));
    c.on((t) => {
      S.rotation.y = Math.PI / 2 + Math.sin(t * 0.8) * 0.75; S.position.y = 30 + Math.sin(t * 1.9) * 1.8; crown.rotation.z = t * 1.4;
      for (const e of socketGlow) e.scale.setScalar(1 + Math.sin(t * 5 + e.position.x) * 0.16);
    });
    return g;
  },

  /** Espada de energía: empuñadura metálica con gema y una hoja de luz que zumba. */
  energy_sword(c) {
    const g = new THREE.Group(); const W = new THREE.Group(); W.position.y = 2; W.scale.setScalar(1.12);
    const metal = new THREE.MeshStandardMaterial({ color: 0xaab2c4, metalness: 0.95, roughness: 0.22 }); const grip = shell(c, { color: 0x20263a, metalness: 0.6, roughness: 0.5, rim: 0.45 });
    const pommel = mesh(lathe([[0, 0], [2.4, 0.4], [3.4, 2.2], [3.2, 4.6], [2.2, 5.6], [0, 5.8]], 28, 24), metal);
    const gem = mesh(new THREE.OctahedronGeometry(1.5, 0), basic(c, 0.3, 0.7)); gem.position.set(0, 3, 3.1); gem.scale.z = 0.7;
    const handle = mesh(new THREE.CylinderGeometry(2.1, 2.1, 17, 22), grip); handle.position.y = 14;
    const rings = new THREE.Group(); for (let i = 0; i < 7; i++) { const r = mesh(new THREE.TorusGeometry(2.2, 0.38, 6, 20), metal); r.rotation.x = Math.PI / 2; r.position.y = 7.6 + i * 2.55; rings.add(r); }
    const emitter = mesh(lathe([[2.4, 22.5], [3.6, 23.2], [3.9, 26], [3.4, 28.2], [2.6, 28.6]], 28, 20), metal);
    const guard = mesh(roundedBox(14, 1.8, 3.2, 0.8), metal); guard.position.y = 29.2; const tip = [-1, 1].map((sx) => { const m = mesh(new THREE.ConeGeometry(1.7, 3.2, 12), metal); m.rotation.z = -sx * Math.PI / 2; m.position.set(sx * 8.4, 29.2, 0); return m; });
    const btn = mesh(new THREE.SphereGeometry(0.95, 8, 6), basic(c, 0.0, 0.62)); btn.position.set(0, 20, 2.2);
    const blade = new THREE.Group(); blade.position.y = 29.6;
    const core = mesh(new THREE.CapsuleGeometry(2.2, 31, 6, 18), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); core.position.y = 17.6;
    const mid = mesh(new THREE.CapsuleGeometry(3.5, 31.5, 6, 18), basic(c, 0.0, 0.62, { transparent: true, opacity: 0.88 })); mid.position.y = 17.6;
    const outerM = new THREE.MeshBasicMaterial({ ...additive, toneMapped: false, opacity: 0.4 }); c.ctl.bind(outerM, 0.0, 0.55); const outer = mesh(new THREE.CapsuleGeometry(6, 31, 6, 18), outerM); outer.position.y = 17.6;
    const bh = halo(c, 56, 0.0, 0.85); bh.position.y = 18; blade.add(outer, mid, core, bh);
    W.add(pommel, gem, handle, rings, emitter, guard, ...tip, btn, blade); g.add(W, sparkles(c, 12, 14, 30, 66, 5));
    c.on((t) => { W.rotation.z = 0.2 + Math.sin(t * 1.3) * 0.08; W.rotation.y = t * 0.9; W.position.y = 2 + Math.sin(t * 2) * 1.6; const f = 1 + Math.sin(t * 38) * 0.025 + Math.sin(t * 9) * 0.03; outer.scale.set(f, 1, f); (outerM as THREE.MeshBasicMaterial).opacity = 0.34 + Math.sin(t * 31) * 0.05; bh.scale.setScalar(56 * (1 + Math.sin(t * 6) * 0.05)); });
    return g;
  },
} satisfies Record<string, Builder>;
