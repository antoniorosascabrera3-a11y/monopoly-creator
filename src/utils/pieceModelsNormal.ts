// Fichas normales (ampliación): modelos con materiales realistas (PBR) y texturas dibujadas por código, sin luz propia ni selector de color.
// Cada constructor recibe un `Ctx` (ver pieceKit.ts) y devuelve un grupo apoyado en y = 0 con su frente hacia +X; `c.on(...)` registra la animación.
import * as THREE from 'three';
import { TAU, bandsTex, cloth, glints, grainTex, instances, lathe, marbleTex, mesh, ribbedCapsule, rockGeo, roundedBox, rnd, sail, stoneTex, stripeTex, tex, tilesTex, weaveTex, woodTex, type Ctx } from './pieceKit';
import { smokeTex, softDot } from './fxTex';

type Builder = (c: Ctx) => THREE.Object3D;
const GOLD = { color: 0xf2c14e, metalness: 1, roughness: 0.2, envMapIntensity: 1.25 } as const;

export const NORMAL_A = {
  /** Sombrero de copa de fieltro con cinta roja, hebilla dorada y una carta asomando. */
  top_hat(c) {
    const g = new THREE.Group(); const H = new THREE.Group();
    const felt = c.P({ color: 0x1a1a21, roughness: 0.92, sheen: 0.7, sheenColor: 0x4a4a5c, bumpMap: grainTex('felt', 80, [5, 5], 12000), bumpScale: 0.5 });
    const brim = mesh(lathe([[9, 0.2], [20, 0], [24.4, 0.5], [26.2, 1.8], [25.6, 3], [23, 3.4], [20, 2.8], [9, 3.2]], 72, 60), felt);
    const crown = mesh(lathe([[0, 3], [13.2, 3], [13.6, 10], [13.4, 24], [13.9, 38], [13.3, 39.6], [11.8, 40.2], [0, 40.2]], 64, 70), felt);
    const satin = c.P({ color: 0xb3121e, roughness: 0.3, clearcoat: 0.6, sheen: 1, sheenColor: 0xff7a7a });
    const band = mesh(lathe([[13.4, 5], [14.3, 5.4], [14.4, 8.4], [14.3, 11.4], [13.4, 11.8]], 64, 30), satin);
    const goldM = c.P({ ...GOLD }); const bz = 14.9;
    const frame = new THREE.Group(); const bar = (w: number, h: number, x: number, y: number) => { const m = mesh(roundedBox(w, h, 1.5, 0.45), goldM); m.position.set(x, y, 0); frame.add(m); };
    bar(10, 1.5, 0, 4); bar(10, 1.5, 0, -4); bar(1.5, 9.5, -4.3, 0); bar(1.5, 9.5, 4.3, 0); bar(1.2, 7, 0, 0); frame.position.set(0, 8.6, bz); frame.rotation.y = 0; H.add(frame);
    const cardTex = tex('hat-card', (x, s) => {
      x.fillStyle = '#fbfaf5'; x.fillRect(0, 0, s, s * 1.4); x.strokeStyle = '#c9c4b4'; x.lineWidth = 3; x.strokeRect(3, 3, s - 6, s * 1.4 - 6);
      x.fillStyle = '#d4182d'; x.beginPath(); const cx = s / 2, cy = s * 0.68, k = s * 0.26; x.moveTo(cx, cy + k * 0.9); x.bezierCurveTo(cx - k * 1.5, cy - k * 0.1, cx - k * 0.7, cy - k * 1.1, cx, cy - k * 0.35); x.bezierCurveTo(cx + k * 0.7, cy - k * 1.1, cx + k * 1.5, cy - k * 0.1, cx, cy + k * 0.9); x.fill();
      x.font = `bold ${s * 0.26}px serif`; x.fillText('A', s * 0.1, s * 0.3);
    }, { size: 128 });
    const card = mesh(new THREE.BoxGeometry(7, 10, 0.3), [c.P({ color: 0xfbfaf5, roughness: 0.6 }), c.P({ color: 0xfbfaf5, roughness: 0.6 }), c.P({ color: 0xfbfaf5, roughness: 0.6 }), c.P({ color: 0xfbfaf5, roughness: 0.6 }), c.P({ map: cardTex, roughness: 0.5 }), c.P({ color: 0xfbfaf5, roughness: 0.5 })]);
    const ca = Math.PI * 0.62; card.position.set(Math.cos(ca) * 14.6, 12.6, Math.sin(ca) * 14.6); card.rotation.set(0.08, -ca + Math.PI / 2 + 0.2, 0.18); card.scale.set(1, 1, 1);
    H.add(brim, crown, band, card);
    g.add(H, glints(c, 8, 26, 6, 52, 5)); g.position.y = 0;
    c.on((t) => { H.rotation.y = t * 0.7; H.rotation.z = Math.sin(t * 1.5) * 0.05; H.position.y = 1 + Math.sin(t * 2) * 1.2; });
    return g;
  },

  /** Rey de ajedrez de palorrosa pulida con corona y cruz doradas. */
  chess_king(c) {
    const g = new THREE.Group(); const K = new THREE.Group(); K.scale.setScalar(0.94);
    const wood = c.P({ color: 0xffffff, map: woodTex('rosewood', '#1c0c05', '#4a2412', 5, [1, 1]), roughness: 0.3, clearcoat: 0.85, clearcoatRoughness: 0.08, metalness: 0.05 });
    const gold = c.P({ ...GOLD, roughness: 0.18 });
    const foot = mesh(lathe([[0, 0], [15, 0], [15.8, 1.4], [15, 3], [12.2, 3.9], [0, 3.9]], 64, 30), wood);
    const stem = mesh(lathe([[11.4, 3.8], [8.8, 6.2], [7, 11.4], [6.1, 19], [6.3, 25], [7.7, 29.2]], 56, 60), wood);
    const collarR = mesh(new THREE.TorusGeometry(10.2, 1.5, 12, 56), gold); collarR.rotation.x = Math.PI / 2; collarR.position.y = 30.4;
    const collar = mesh(lathe([[7.2, 29.6], [10.6, 30.4], [11.2, 31.8], [10, 33], [7.4, 33.6]], 56, 30), wood);
    const head = mesh(lathe([[7.4, 33.2], [9.6, 36.2], [10.4, 40.4], [9.2, 44.2], [6.2, 46.4], [0, 47.2]], 56, 60), wood);
    const ringG = mesh(new THREE.TorusGeometry(9.7, 0.95, 10, 56), gold); ringG.rotation.x = Math.PI / 2; ringG.position.y = 38.2;
    const ringG2 = mesh(new THREE.TorusGeometry(7.1, 0.8, 10, 48), gold); ringG2.rotation.x = Math.PI / 2; ringG2.position.y = 45;
    const v = mesh(roundedBox(3.6, 12.4, 3.6, 0.9), gold); v.position.y = 52.4; const h = mesh(roundedBox(10.4, 3.6, 3.6, 0.9), gold); h.position.y = 54.4;
    const orb = mesh(new THREE.SphereGeometry(2.6, 20, 14), gold); orb.position.y = 47.6;
    K.add(foot, stem, collar, collarR, head, ringG, ringG2, orb, v, h);
    // pequeñas piedras rojas en el aro del cuello
    const ruby = c.P({ color: 0xc4122d, roughness: 0.08, clearcoat: 1, metalness: 0.1 }); const rubies = instances(new THREE.SphereGeometry(1.15, 12, 8), ruby, Array.from({ length: 8 }, (_, i) => ({ p: [Math.cos((i / 8) * TAU) * 11.5, 30.4, Math.sin((i / 8) * TAU) * 11.5] as [number, number, number] }))); K.add(rubies);
    g.add(K, glints(c, 9, 22, 8, 62, 5));
    c.on((t) => { K.rotation.y = t * 0.6; K.position.y = Math.sin(t * 1.8) * 0.8; });
    return g;
  },

  /** Pilas de monedas de oro con bordes acanalados y una moneda que gira en el aire. */
  coin_stack(c) {
    const g = new THREE.Group(); const R = 13, T = 3.5; const r = rnd(41);
    const faceMap = tex('coin-face', (x, s) => {
      const gr = x.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2); gr.addColorStop(0, '#ffe58a'); gr.addColorStop(0.7, '#f1b92f'); gr.addColorStop(1, '#c78a14'); x.fillStyle = gr; x.fillRect(0, 0, s, s);
      x.strokeStyle = '#a56d0a'; x.lineWidth = s * 0.03; x.beginPath(); x.arc(s / 2, s / 2, s * 0.43, 0, TAU); x.stroke(); x.lineWidth = s * 0.012; x.beginPath(); x.arc(s / 2, s / 2, s * 0.34, 0, TAU); x.stroke();
      x.fillStyle = '#b57a0c'; x.font = `bold ${s * 0.5}px serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('$', s / 2, s * 0.53);
    }, { size: 256 });
    const faceBump = tex('coin-face-b', (x, s) => {
      x.fillStyle = '#707070'; x.fillRect(0, 0, s, s); x.strokeStyle = '#f0f0f0'; x.lineWidth = s * 0.035; x.beginPath(); x.arc(s / 2, s / 2, s * 0.43, 0, TAU); x.stroke(); x.lineWidth = s * 0.012; x.beginPath(); x.arc(s / 2, s / 2, s * 0.34, 0, TAU); x.stroke();
      x.fillStyle = '#f0f0f0'; x.font = `bold ${s * 0.5}px serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('$', s / 2, s * 0.53);
    }, { size: 256, data: true });
    const reeding = tex('coin-reed', (x, s) => { x.fillStyle = '#909090'; x.fillRect(0, 0, s, s); x.fillStyle = '#e8e8e8'; for (let i = 0; i < 16; i++) x.fillRect((i * s) / 16, 0, s / 32, s); }, { size: 128, repeat: [4, 1], data: true });
    const side = c.P({ ...GOLD, roughness: 0.28, bumpMap: reeding, bumpScale: 1.4 });
    const face = c.P({ color: 0xffffff, map: faceMap, metalness: 0.95, roughness: 0.26, bumpMap: faceBump, bumpScale: 1.6, envMapIntensity: 1.2 });
    const geo = new THREE.CylinderGeometry(R, R, T, 56);
    const coin = (rad = 1) => { const m = mesh(geo, [side, face, face]); m.scale.set(rad, 1, rad); const rim = mesh(new THREE.TorusGeometry(R * 0.935, 0.55, 8, 56), c.P({ ...GOLD, roughness: 0.22 })); rim.rotation.x = Math.PI / 2; rim.position.y = T / 2; rim.scale.setScalar(1); const rim2 = rim.clone(); rim2.position.y = -T / 2; const gr = new THREE.Group(); gr.add(m, rim, rim2); gr.scale.set(rad, 1, rad); return gr; };
    const main = new THREE.Group(); for (let i = 0; i < 8; i++) { const co = coin(); co.position.set((r() - 0.5) * 1.8, T / 2 + i * T, (r() - 0.5) * 1.8); co.rotation.y = r() * TAU; main.add(co); }
    const second = new THREE.Group(); for (let i = 0; i < 4; i++) { const co = coin(0.82); co.position.set(-19 + (r() - 0.5) * 1.2, T / 2 + i * T, 11 + (r() - 0.5) * 1.2); co.rotation.y = r() * TAU; second.add(co); }
    const lean = coin(0.9); lean.position.set(9, 12.5, 19); lean.rotation.set(-1.25, 0.2, 0); lean.rotation.order = 'YXZ';
    const flip = new THREE.Group(); const fc = coin(0.82); flip.add(fc);
    g.add(main, second, lean, flip, glints(c, 12, 26, 6, 62, 6));
    c.on((t) => { main.rotation.y = t * 0.5; second.rotation.y = t * 0.5; lean.rotation.z = Math.sin(t * 0.5) * 0.02; flip.position.set(0, 44 + Math.sin(t * 2.2) * 3, 0); flip.rotation.set(t * 3.4, t * 0.6, 0.3); });
    return g;
  },

  /** Alcancía de cochinito de cerámica a la que le cae una moneda por la ranura. */
  piggy_bank(c) {
    const g = new THREE.Group(); const P = new THREE.Group(); const body = new THREE.Group(); P.add(body);
    const pink = c.P({ color: 0xf28bb3, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.3, sheenColor: 0xffc4da });
    const deep = c.P({ color: 0xdf6c98, roughness: 0.2, clearcoat: 0.8 }); const dark = c.P({ color: 0x2a1220, roughness: 0.3, clearcoat: 0.6 });
    const belly = mesh(new THREE.SphereGeometry(1, 56, 40), pink); belly.scale.set(19, 16, 16); belly.position.y = 24; body.add(belly);
    const snout = mesh(new THREE.CylinderGeometry(6.2, 6.8, 5.4, 36), deep); snout.rotation.z = -Math.PI / 2; snout.position.set(19.2, 23, 0); body.add(snout);
    const snoutFace = mesh(new THREE.CircleGeometry(6.1, 32), pink); snoutFace.position.set(22, 23, 0); snoutFace.rotation.y = Math.PI / 2; body.add(snoutFace);
    for (const s of [-1, 1]) { const n = mesh(new THREE.CapsuleGeometry(0.9, 1.8, 4, 10), dark); n.position.set(22.25, 23, s * 2.5); n.rotation.x = 0; body.add(n); }
    const ears: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const ear = new THREE.Group(); const e = mesh(new THREE.ConeGeometry(5.4, 8.6, 24), pink); e.scale.z = 0.52; e.position.y = 4.3; const tipE = mesh(new THREE.SphereGeometry(0.62, 12, 10), pink); tipE.scale.set(1, 1, 0.52); tipE.position.y = 8.55; tipE.scale.setScalar(0.01); const inner = mesh(new THREE.ConeGeometry(3.3, 5.8, 20), deep); inner.scale.z = 0.35; inner.position.set(0, 3.4, s * 0.9); ear.add(e, inner, tipE);
      ear.position.set(12.4, 37.6, s * 7.4); ear.rotation.set(s * 0.42, 0, -0.32); body.add(ear); ears.push(ear);
      const eye = mesh(new THREE.SphereGeometry(1.8, 16, 12), dark); eye.position.set(15.6, 29.6, s * 9.6); const hl = mesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); hl.position.set(16.7, 30.5, s * 9.2); body.add(eye, hl);
      const cheek = mesh(new THREE.CircleGeometry(2.7, 20), new THREE.MeshBasicMaterial({ color: 0xff6f9f, transparent: true, opacity: 0.45, depthWrite: false })); cheek.position.set(13.6, 24.6, s * 11.9); cheek.lookAt(13.6 + 0, 24.6, s * 30); body.add(cheek);
    }
    for (const [x, z] of [[11, 8.6], [11, -8.6], [-11, 8.6], [-11, -8.6]] as [number, number][]) { const leg = mesh(new THREE.CylinderGeometry(4.5, 4.9, 10.5, 24), pink); leg.position.set(x, 5.6, z); const hoof = mesh(new THREE.CylinderGeometry(4.95, 5, 2.2, 24), deep); hoof.position.set(x, 1.1, z); body.add(leg, hoof); }
    const tail = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-18.4, 27, 0], [-23, 29, 0], [-25.4, 33, 0], [-22.4, 36, 0.4], [-19.6, 34, 0.2], [-21.2, 31.6, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z))), 32, 0.95, 8), deep); body.add(tail);
    const slot = mesh(roundedBox(11.6, 1.1, 2.8, 0.45), dark); slot.position.set(-3, 39.9, 0); body.add(slot);
    const coinM = c.P({ color: 0xf7c93e, metalness: 0.35, roughness: 0.32, emissive: 0x9a6c08, emissiveIntensity: 0.7 }); const coinG = new THREE.CylinderGeometry(5.2, 5.2, 1.3, 36); const coin = mesh(coinG, coinM); coin.rotation.x = Math.PI / 2; const coinH = new THREE.Group(); coinH.add(coin); P.add(coinH);
    g.add(P, glints(c, 7, 26, 8, 52, 5, 0xffd6e6));
    c.on((t) => {
      const k = (t / 2.4) % 1; coinH.position.set(-3, 40.4 + (1 - Math.min(1, k / 0.78)) * 15, 0); coinH.rotation.y = Math.sin(t * 2) * 0.3 + (1 - Math.min(1, k / 0.78)) * 1.2; coinH.visible = k < 0.8; const hit = Math.max(0, 1 - Math.abs(k - 0.82) * 7);
      body.scale.set(1 + hit * 0.02, 1 - hit * 0.045, 1 + hit * 0.02); body.rotation.z = Math.sin(t * 1.4) * 0.015; for (const [i, e] of ears.entries()) e.rotation.x = (i ? 1 : -1) * (0.42 + Math.sin(t * 3 + i) * 0.06); tail.rotation.z = Math.sin(t * 5) * 0.12;
    });
    return g;
  },

  /** Cactus con flores en una maceta de barro con greca de talavera. */
  cactus(c) {
    const g = new THREE.Group(); const C = new THREE.Group();
    const potBands = bandsTex('pot', [['#c4622d', 0.3], ['#f5ecd8', 0.05], ['#1f8f93', 0.2], ['#f5ecd8', 0.05], ['#c4622d', 0.4]]);
    const clay = c.P({ color: 0xffffff, map: potBands, roughness: 0.78, bumpMap: grainTex('clay', 50, [3, 3], 6000), bumpScale: 0.5 });
    const pot = mesh(new THREE.CylinderGeometry(13.4, 9.6, 13, 48, 1, true), clay); pot.position.y = 6.5;
    const potRim = mesh(new THREE.TorusGeometry(13.9, 1.7, 12, 52), c.P({ color: 0xc4622d, roughness: 0.75, bumpMap: grainTex('clay', 50, [3, 3], 6000), bumpScale: 0.4 })); potRim.rotation.x = Math.PI / 2; potRim.position.y = 13.4;
    const potBase = mesh(new THREE.CylinderGeometry(9.6, 9.6, 1, 40), clay); potBase.position.y = 0.5;
    const soil = mesh(new THREE.CylinderGeometry(13, 13, 0.8, 40), c.P({ color: 0x3a2618, roughness: 1, bumpMap: grainTex('soil', 90, [2, 2], 9000), bumpScale: 1 })); soil.position.y = 13.6;
    const stones = instances(new THREE.DodecahedronGeometry(1, 0), c.P({ color: 0xb9b2a2, roughness: 0.9 }), Array.from({ length: 12 }, (_, i) => ({ p: [Math.cos(i * 2.4) * (6 + (i % 3) * 2.6), 14.2, Math.sin(i * 2.4) * (6 + (i % 3) * 2.6)] as [number, number, number], s: [1.2, 0.8, 1] as [number, number, number], r: [i, i * 2, 0] as [number, number, number] })));
    const green = c.P({ color: 0x4d9b53, roughness: 0.6, sheen: 0.7, sheenColor: 0xc4eaa8, bumpMap: grainTex('cactus', 40, [3, 3], 4000), bumpScale: 0.3 });
    const spineM = c.P({ color: 0xf4efd8, roughness: 0.6 }); const cone = new THREE.ConeGeometry(0.34, 3, 5); cone.translate(0, 1.5, 0);
    const spines = (r0: number, len: number, ribs: number, amp: number, levels: number) => {
      const list: { p: [number, number, number]; q?: THREE.Quaternion }[] = []; const mats: THREE.Matrix4[] = []; const o = new THREE.Object3D(); const up = new THREE.Vector3(0, 1, 0);
      for (let k = 0; k < ribs; k++) { const th = (k / ribs) * TAU; for (let j = 0; j < levels; j++) { const y = -len / 2 + 1 + ((j + (k % 2) * 0.5) / levels) * (len - 2); for (const off of [-0.55, 0, 0.55]) { const a = th + off / r0 * 0.9; const rr = r0 * (1 + amp * Math.cos(th * ribs)) + 0.1; const dir = new THREE.Vector3(Math.cos(a) * 0.92, 0.38 + Math.abs(off) * 0.3, Math.sin(a) * 0.92).normalize(); o.position.set(Math.cos(th) * rr, y + off * 1.2, Math.sin(th) * rr); o.quaternion.setFromUnitVectors(up, dir); o.scale.setScalar(off === 0 ? 1 : 0.8); o.updateMatrix(); mats.push(o.matrix.clone()); list.push({ p: [0, 0, 0] }); } } }
      const im = new THREE.InstancedMesh(cone, spineM, mats.length); mats.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; return im;
    };
    const trunk = mesh(ribbedCapsule(7.4, 19, 11, 0.1), green); trunk.position.y = 14 + 7.4 + 9.5 - 2; trunk.add(spines(7.4, 19 + 14.8, 11, 0.1, 6));
    const arm = (x: number, y: number, hl: number, vl: number, rr: number) => {
      const grp = new THREE.Group(); const hz = mesh(ribbedCapsule(rr, hl, 8, 0.1, 28, 8), green); hz.rotation.z = Math.PI / 2; hz.position.set(x + (hl / 2) * Math.sign(x), y, 0);
      const vt = mesh(ribbedCapsule(rr, vl, 8, 0.1, 28, 8), green); vt.position.set(x + (hl + rr * 0.1) * Math.sign(x), y + vl / 2 + 1, 0); hz.add(spines(rr, hl + 2 * rr, 8, 0.1, 3)); vt.add(spines(rr, vl + 2 * rr, 8, 0.1, 3)); grp.add(hz, vt); return { grp, tip: new THREE.Vector3(x + (hl + rr * 0.1) * Math.sign(x), y + vl + rr + 1, 0) };
    };
    const a1 = arm(5.2, 30, 8, 9, 3.7), a2 = arm(-5.2, 26, 6, 6.5, 3.3);
    const petalM = c.P({ color: 0xff4f9a, roughness: 0.35, clearcoat: 0.5, sheen: 0.5, sheenColor: 0xffb0d0 }); const centerM = c.P({ color: 0xffd23a, roughness: 0.5 });
    const flower = (sz: number) => { const f = new THREE.Group(); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; const p = mesh(new THREE.SphereGeometry(1, 14, 10), petalM); p.scale.set(2.6 * sz, 0.6 * sz, 1.4 * sz); p.position.set(Math.cos(a) * 2.6 * sz, 0.3, Math.sin(a) * 2.6 * sz); p.rotation.set(0, -a, 0.35); f.add(p); } const cc = mesh(new THREE.SphereGeometry(1.4 * sz, 14, 10), centerM); cc.position.y = 0.8; f.add(cc); return f; };
    const fl1 = flower(1.15); fl1.position.set(0, 14 + 7.4 * 2 + 19 - 2 + 0.6, 0); const fl2 = flower(0.8); fl2.position.copy(a1.tip).add(new THREE.Vector3(0, 0.6, 0));
    C.add(pot, potRim, potBase, soil, stones, trunk, a1.grp, a2.grp, fl1, fl2);
    g.add(C, glints(c, 7, 22, 20, 60, 5, 0xfff0a8));
    c.on((t) => { C.rotation.z = Math.sin(t * 1.3) * 0.025; C.rotation.y = Math.sin(t * 0.5) * 0.5; fl1.scale.setScalar(1 + Math.sin(t * 2.2) * 0.07); fl2.scale.setScalar(1 + Math.sin(t * 2.2 + 1) * 0.07); });
    return g;
  },

  /** Hamburguesa completa: pan con ajonjolí, carne, queso derretido, lechuga, jitomate y una banderita. */
  burger(c) {
    const g = new THREE.Group(); const B = new THREE.Group();
    const bunGrain = grainTex('bun', 55, [4, 4], 9000);
    const bunBot = c.P({ color: 0xdd9d50, roughness: 0.6, bumpMap: bunGrain, bumpScale: 0.5 });
    const bunTop = c.P({ color: 0xd0792c, roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.25, bumpMap: bunGrain, bumpScale: 0.45 });
    B.add(mesh(lathe([[0, 0], [15.4, 0], [16.8, 1.2], [17, 3.8], [16.4, 5.6], [0, 5.8]], 56, 30), bunBot));
    const patty = mesh(new THREE.CylinderGeometry(17.6, 17.2, 4.8, 64, 4), c.P({ color: 0x4a2716, roughness: 0.9, bumpMap: grainTex('meat', 120, [3, 3], 14000), bumpScale: 1.4 }));
    { const p = patty.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const a = Math.atan2(z, x); const k = 1 + 0.025 * Math.sin(a * 7) + 0.018 * Math.sin(a * 13 + 1); p.setX(i, x * k); p.setZ(i, z * k); } patty.geometry.computeVertexNormals(); }
    patty.position.y = 8.2; B.add(patty);
    const cheeseGeo = new THREE.BoxGeometry(30, 0.9, 30, 10, 1, 10); { const p = cheeseGeo.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const d = Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - 9); p.setY(i, p.getY(i) - d * d * 0.045 - (Math.abs(x) > 12 && Math.abs(z) > 12 ? 1.2 : 0)); } cheeseGeo.computeVertexNormals(); }
    const cheese = mesh(cheeseGeo, c.P({ color: 0xffc41f, roughness: 0.32, clearcoat: 0.6 })); cheese.position.y = 11.5; cheese.rotation.y = Math.PI / 4; B.add(cheese);
    const lettuceGeo = new THREE.RingGeometry(5, 19.8, 72, 8); lettuceGeo.rotateX(-Math.PI / 2); { const p = lettuceGeo.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const a = Math.atan2(z, x), r = Math.hypot(x, z); p.setY(i, Math.sin(a * 12 + r * 0.5) * 1.15 * (r / 20) + Math.sin(a * 5) * 0.7); } lettuceGeo.computeVertexNormals(); }
    const lettuce = mesh(lettuceGeo, c.P({ color: 0x6cc24a, roughness: 0.45, sheen: 0.6, sheenColor: 0xd8ffa8, side: THREE.DoubleSide })); lettuce.position.y = 13.4; B.add(lettuce);
    const lettuce2 = lettuce.clone(); lettuce2.material = c.P({ color: 0x4ea83a, roughness: 0.5, side: THREE.DoubleSide }); lettuce2.rotation.y = 0.5; lettuce2.position.y = 12.9; lettuce2.scale.setScalar(0.92); B.add(lettuce2);
    const tomTop = tex('tomato', (x, s) => { x.fillStyle = '#d92b2b'; x.fillRect(0, 0, s, s); x.strokeStyle = '#ff8a7a'; x.lineWidth = s * 0.04; for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; x.beginPath(); x.moveTo(s / 2, s / 2); x.lineTo(s / 2 + Math.cos(a) * s * 0.42, s / 2 + Math.sin(a) * s * 0.42); x.stroke(); } x.fillStyle = '#ffe9a8'; for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + 0.26; x.beginPath(); x.ellipse(s / 2 + Math.cos(a) * s * 0.3, s / 2 + Math.sin(a) * s * 0.3, s * 0.03, s * 0.016, a, 0, TAU); x.fill(); } x.strokeStyle = '#a81e1e'; x.lineWidth = s * 0.05; x.beginPath(); x.arc(s / 2, s / 2, s * 0.47, 0, TAU); x.stroke(); }, { size: 128 });
    for (const [x, z, rot] of [[3.5, 2, 0.4], [-5, -4, 1.1]] as [number, number, number][]) { const t = mesh(new THREE.CylinderGeometry(11.6, 11.6, 1.7, 40), [c.P({ color: 0xc72424, roughness: 0.3, clearcoat: 0.7 }), c.P({ map: tomTop, roughness: 0.3, clearcoat: 0.7 }), c.P({ color: 0xc72424, roughness: 0.3 })]); t.position.set(x, 15.3 + (x < 0 ? 1.7 : 0), z); t.rotation.y = rot; B.add(t); }
    const onion = c.P({ color: 0xeadcf2, roughness: 0.3, clearcoat: 0.5, opacity: 0.92 }); for (const [r, y] of [[9.4, 18.2], [6.6, 18.2]] as [number, number][]) { const o = mesh(new THREE.TorusGeometry(r, 0.7, 10, 44), onion); o.rotation.x = Math.PI / 2; o.position.set(-1, y, 1); B.add(o); }
    const top = new THREE.Group(); top.position.y = 19.4; const dome = mesh(new THREE.SphereGeometry(17.6, 56, 28, 0, TAU, 0, Math.PI / 2), bunTop); dome.scale.y = 0.8; top.add(dome);
    const lip = mesh(new THREE.TorusGeometry(17.2, 1.1, 10, 56), bunTop); lip.rotation.x = Math.PI / 2; lip.position.y = 0.3; top.add(lip);
    const sr = rnd(77); const seeds: { p: [number, number, number]; r: [number, number, number]; s: [number, number, number] }[] = [];
    for (let i = 0; i < 52; i++) { const a = sr() * TAU, ph = Math.acos(1 - sr() * 0.8); if (ph > 1.2) continue; const x = Math.sin(ph) * Math.cos(a), z = Math.sin(ph) * Math.sin(a), y = Math.cos(ph); seeds.push({ p: [x * 17.8, y * 17.8 * 0.8, z * 17.8], r: [Math.atan2(z, y) * 0.5, a, ph * Math.cos(a) * 0.6], s: [1.5, 0.75, 0.9] }); }
    top.add(instances(new THREE.SphereGeometry(0.9, 10, 8), c.P({ color: 0xf6e7b8, roughness: 0.5 }), seeds)); B.add(top);
    const stick = mesh(new THREE.CylinderGeometry(0.55, 0.55, 26, 8), c.P({ color: 0xe8d4a8, roughness: 0.7 })); stick.position.set(3, 33.5, -1); B.add(stick);
    const flagTex = tex('burger-flag', (x, s) => { x.fillStyle = '#d6202b'; x.fillRect(0, 0, s, s); x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? s * 0.12 : s * 0.3; x.lineTo(s / 2 + Math.cos(a) * rr, s / 2 + Math.sin(a) * rr); } x.closePath(); x.fill(); }, { size: 128 });
    const fl = cloth(12, 7.5, 10, 4); const flag = mesh(fl.geo, c.P({ map: flagTex, roughness: 0.8, side: THREE.DoubleSide })); flag.position.set(9.6, 42, -1); B.add(flag);
    g.add(B, glints(c, 8, 26, 10, 56, 5)); c.on((t) => { B.rotation.y = t * 0.55; top.position.y = 19.4 + (Math.sin(t * 2) * 0.5 + 0.5) * 1.8; top.rotation.z = Math.sin(t * 1.3) * 0.015; fl.wave(t, 1.6, 6); });
    return g;
  },
} satisfies Record<string, Builder>;

/** Mar pequeño bajo las fichas náuticas: disco azul brillante con espuma y ondas que se expanden. */
function seaDisc(c: Ctx, r: number) {
  const g = new THREE.Group();
  const sea = mesh(new THREE.CylinderGeometry(r, r, 3, 64), c.P({ color: 0x1b7ab8, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, metalness: 0.05 })); sea.position.y = 1.5;
  const foam = mesh(new THREE.TorusGeometry(r, 1.1, 10, 72), c.P({ color: 0xf4fbff, roughness: 0.5 })); foam.rotation.x = Math.PI / 2; foam.position.y = 3;
  const ripples = [0, 1, 2].map(() => { const m = mesh(new THREE.TorusGeometry(1, 0.1, 6, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false })); m.rotation.x = Math.PI / 2; m.position.y = 3.2; g.add(m); return m; });
  g.add(sea, foam);
  return { g, update(t: number, rr = r * 0.9) { ripples.forEach((m, i) => { const k = ((t * 0.35 + i / 3) % 1); m.scale.setScalar(4 + k * rr); (m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.5; }); } };
}

export const NORMAL_B = {
  /** Velero de madera con velas de tela que ondean sobre un mar pequeño. */
  sailboat(c) {
    const g = new THREE.Group(); const sea = seaDisc(c, 25); g.add(sea.g); const B = new THREE.Group(); B.position.y = 4;
    const L = 22, Wd = 9.6, D = 9;
    const deform = (x: number, y: number, z: number): [number, number, number] => { const u = x / L; if (u > 0) return [x + 4 * u * u, y + 4.2 * u * u * u, z * (1 - 0.8 * Math.pow(u, 1.7))]; return [x, y + 1.3 * u * u, z * (1 - 0.2 * u * u)]; };
    const hullG = new THREE.SphereGeometry(1, 56, 24, 0, TAU, Math.PI / 2, Math.PI / 2); const hp = hullG.attributes.position as THREE.BufferAttribute; const col = new Float32Array(hp.count * 3); const cc = new THREE.Color();
    for (let i = 0; i < hp.count; i++) { const [x, y, z] = deform(hp.getX(i) * L, hp.getY(i) * D, hp.getZ(i) * Wd); hp.setXYZ(i, x, y, z); const yy = hp.getY(i) - (x > 0 ? 4.2 * Math.pow(x / (L + 4), 3) : 0); cc.set(yy > -1.7 ? 0xf3efe2 : yy > -3.5 ? 0xc43a2e : 0x1b3f73); col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; }
    hullG.setAttribute('color', new THREE.BufferAttribute(col, 3)); hullG.computeVertexNormals();
    const hull = mesh(hullG, c.P({ vertexColors: true, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.1 }));
    const deckG = new THREE.CircleGeometry(1, 56); const dp = deckG.attributes.position as THREE.BufferAttribute; for (let i = 0; i < dp.count; i++) { const [x, , z] = deform(dp.getX(i) * L, 0, dp.getY(i) * Wd); const u = dp.getX(i); dp.setXYZ(i, x, 0, z); (deckG.attributes.uv as THREE.BufferAttribute).setXY(i, (x / L) * 0.5 + 0.5, (z / Wd) * 0.5 + 0.5); void u; }
    deckG.rotateX(-Math.PI / 2); deckG.computeVertexNormals(); const deck = mesh(deckG, c.P({ map: woodTex('deck', '#7a5230', '#c79a62', 9, [1, 1]), roughness: 0.55, bumpMap: grainTex('deck', 40, [2, 2], 3000), bumpScale: 0.3 })); deck.position.y = 0.05;
    const rimPts: THREE.Vector3[] = []; for (let i = 0; i < 64; i++) { const a = (i / 64) * TAU; const [x, , z] = deform(Math.cos(a) * L, 0, Math.sin(a) * Wd); rimPts.push(new THREE.Vector3(x, 0.4 + (x > 0 ? 4.2 * Math.pow(x / (L + 4), 3) : 0), z)); }
    const rail = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 128, 0.75, 8, true), c.P({ color: 0x6b4426, roughness: 0.45, clearcoat: 0.4 }));
    const woodM = c.P({ map: woodTex('mast', '#7a5230', '#c79a62', 3, [1, 4]), roughness: 0.5, clearcoat: 0.3 });
    const mast = mesh(new THREE.CylinderGeometry(0.75, 1.15, 47, 14), woodM); mast.position.set(-1, 23.5, 0);
    const boom = mesh(new THREE.CylinderGeometry(0.55, 0.55, 17, 10), woodM); boom.rotation.z = Math.PI / 2; boom.position.set(-9.6, 5.6, 0);
    const seams = tex('sail-seams', (x, s) => { x.fillStyle = '#f6f1e2'; x.fillRect(0, 0, s, s); x.strokeStyle = 'rgba(120,100,70,0.55)'; x.lineWidth = 2; for (let i = 1; i < 8; i++) { x.beginPath(); x.moveTo(0, (i * s) / 8); x.lineTo(s, (i * s) / 8 - s * 0.05 * i / 8); x.stroke(); } x.fillStyle = '#1d3f73'; x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? s * 0.07 : s * 0.17; x.lineTo(s * 0.34 + Math.cos(a) * rr, s * 0.58 + Math.sin(a) * rr); } x.closePath(); x.fill(); }, { size: 256 });
    const mainS = sail(17, 38, 14, 12); const main = mesh(mainS.geo, c.P({ map: seams, roughness: 0.85, sheen: 1, sheenColor: 0xffffff, side: THREE.DoubleSide })); main.rotation.y = Math.PI; main.position.set(-1.6, 6.2, 0);
    const jibS = sail(15, 34, 12, 12); const jib = mesh(jibS.geo, c.P({ map: stripeTex('jib', ['#d6403a', '#f6f1e2', '#d6403a', '#f6f1e2', '#d6403a'], 1), roughness: 0.85, sheen: 1, sheenColor: 0xffffff, side: THREE.DoubleSide })); jib.position.set(-0.2, 6.2, 0); jib.scale.set(1, 1, 1);
    const flagC = cloth(7, 3.6, 8, 3); const flag = mesh(flagC.geo, c.P({ color: 0xd6403a, roughness: 0.8, side: THREE.DoubleSide })); flag.position.set(2.8, 45.2, 0);
    const cab = mesh(roundedBox(12.5, 5.2, 8.2, 1), c.P({ map: woodTex('cabin', '#8a5a32', '#d2a46a', 5, [1, 1]), roughness: 0.4, clearcoat: 0.5 })); cab.position.set(-9.5, 2.9, 0);
    const roof = mesh(roundedBox(13.6, 0.9, 9.2, 0.4), c.P({ color: 0x3b2a1e, roughness: 0.55 })); roof.position.set(-9.5, 5.8, 0);
    for (const s of [-1, 1]) { const w = mesh(roundedBox(3.2, 2.2, 0.5, 0.5), c.P({ color: 0x9fd8f3, roughness: 0.05, clearcoat: 1, metalness: 0.2 })); w.position.set(-9.5, 3.4, s * 4.1); B.add(w); const w2 = w.clone(); w2.position.x = -13; B.add(w2); }
    const ring = mesh(new THREE.TorusGeometry(1.9, 0.65, 10, 24), c.P({ color: 0xd6403a, roughness: 0.4 })); ring.position.set(-9.5, 3.4, 4.5); ring.rotation.x = 0;
    const stayM = c.P({ color: 0x33363e, roughness: 0.6 }); const stay = (ax: number, ay: number, bx: number, by: number) => { const dx = bx - ax, dy = by - ay; const m = mesh(new THREE.CylinderGeometry(0.2, 0.2, Math.hypot(dx, dy), 6), stayM); m.position.set((ax + bx) / 2, (ay + by) / 2, 0); m.rotation.z = Math.atan2(dx, -dy) * -1 + Math.PI; return m; };
    const s1 = stay(-1, 46, 23, 4.2), s2 = stay(-1, 46, -19.5, 1.6);
    B.add(hull, deck, rail, mast, boom, main, jib, flag, cab, roof, ring, s1, s2); g.add(B, glints(c, 8, 26, 10, 54, 5, 0xe8f6ff));
    c.on((t) => { B.rotation.z = Math.sin(t * 1.3) * 0.055; B.rotation.x = Math.sin(t * 1.1 + 1) * 0.035; B.position.y = 4 + Math.sin(t * 1.7) * 0.8; mainS.wave(t, 2.2, 2.6); jibS.wave(t + 1, 2, 2.6); flagC.wave(t, 1.2, 7); sea.update(t); });
    return g;
  },

  /** Faro rayado sobre una roca, con una luz giratoria y una gaviota que lo rodea. */
  lighthouse(c) {
    const g = new THREE.Group(); const sea = seaDisc(c, 26); g.add(sea.g);
    const rock = mesh(rockGeo(1, 17, 7.5, 17, 11, 0.32), c.P({ color: 0x6f6a64, roughness: 0.95, flat: true, bumpMap: grainTex('rock', 120, [3, 3], 9000), bumpScale: 1.2 })); rock.position.y = 4; g.add(rock);
    const top = 9.6; const T = new THREE.Group(); T.position.y = top; g.add(T);
    const bands = bandsTex('lh', [['#f5f3ec', 0.17], ['#c8302b', 0.17], ['#f5f3ec', 0.17], ['#c8302b', 0.17], ['#f5f3ec', 0.16], ['#c8302b', 0.16]]);
    const tower = mesh(new THREE.CylinderGeometry(6.2, 9.4, 33, 48, 1, true), c.P({ map: bands, roughness: 0.55, clearcoat: 0.25, bumpMap: grainTex('plaster', 60, [3, 3], 6000), bumpScale: 0.3 })); tower.position.y = 16.5; T.add(tower);
    const stone = c.P({ color: 0x8c877d, roughness: 0.9, bumpMap: grainTex('stone', 100, [3, 3], 9000), bumpScale: 0.8 });
    const plinth = mesh(new THREE.CylinderGeometry(10.4, 11.4, 2.4, 40), stone); plinth.position.y = 1.2; T.add(plinth);
    const dark = c.P({ color: 0x2a1c14, roughness: 0.6 }); const door = mesh(roundedBox(4.2, 6.6, 1.2, 0.6), dark); door.position.set(9.0, 4.8, 0); door.rotation.y = Math.PI / 2; T.add(door);
    const arch = mesh(new THREE.CylinderGeometry(2.1, 2.1, 1.2, 20, 1, false, 0, Math.PI), dark); arch.rotation.set(Math.PI / 2, 0, Math.PI / 2); arch.position.set(8.9, 8.1, 0); arch.rotation.set(0, 0, 0); arch.rotation.x = Math.PI / 2; arch.rotation.z = Math.PI / 2; T.add(arch);
    for (const [y, a] of [[14, 0.9], [21, -0.7], [28, 1.4]] as [number, number][]) { const rr = 9.4 - (y / 33) * 3.2; const w = mesh(roundedBox(1.6, 3, 1, 0.5), c.P({ color: 0x1b1f2a, roughness: 0.2, clearcoat: 1 })); w.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr); w.rotation.y = -a + Math.PI / 2; T.add(w); }
    const gal = mesh(new THREE.CylinderGeometry(8.8, 7.4, 1.6, 40), c.P({ color: 0x23262e, roughness: 0.5, metalness: 0.6 })); gal.position.y = 33.8; T.add(gal);
    const post = new THREE.CylinderGeometry(0.28, 0.28, 3.8, 6); T.add(instances(post, c.P({ color: 0x23262e, roughness: 0.4, metalness: 0.7 }), Array.from({ length: 22 }, (_, i) => ({ p: [Math.cos((i / 22) * TAU) * 8.4, 36.4, Math.sin((i / 22) * TAU) * 8.4] as [number, number, number] }))));
    const rl = mesh(new THREE.TorusGeometry(8.4, 0.34, 8, 56), c.P({ color: 0x23262e, roughness: 0.4, metalness: 0.7 })); rl.rotation.x = Math.PI / 2; rl.position.y = 38.3; T.add(rl);
    const glass = mesh(new THREE.CylinderGeometry(4.6, 4.6, 6.8, 32, 1, true), c.P({ color: 0xcfeaff, roughness: 0.03, clearcoat: 1, opacity: 0.2, side: THREE.DoubleSide, metalness: 0 })); glass.position.y = 38.2; T.add(glass);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + Math.PI / 4; const bar = mesh(new THREE.BoxGeometry(0.5, 6.8, 0.5), c.P({ color: 0x23262e, roughness: 0.4, metalness: 0.7 })); bar.position.set(Math.cos(a) * 4.6, 38.2, Math.sin(a) * 4.6); T.add(bar); }
    const lamp = mesh(new THREE.SphereGeometry(2.3, 18, 14), new THREE.MeshBasicMaterial({ color: 0xfff1b0, toneMapped: false })); lamp.position.y = 38.2; T.add(lamp);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0xffe69a, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false })); glow.scale.set(22, 22, 1); glow.position.y = 38.2; T.add(glow);
    const roof = mesh(new THREE.ConeGeometry(5.9, 5.6, 36), c.P({ color: 0xc8302b, roughness: 0.35, metalness: 0.55, clearcoat: 0.5 })); roof.position.y = 44.6; T.add(roof);
    const ball = mesh(new THREE.SphereGeometry(0.9, 12, 10), c.P({ ...GOLD })); ball.position.y = 47.7; const rod = mesh(new THREE.CylinderGeometry(0.15, 0.15, 3.4, 6), c.P({ ...GOLD })); rod.position.y = 49.2; T.add(ball, rod);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const beams = new THREE.Group(); for (const s of [1, -1]) { const b = mesh(new THREE.ConeGeometry(6, 38, 24, 1, true), beamMat); b.rotation.z = -s * Math.PI / 2; b.position.x = s * 19; beams.add(b); } beams.position.y = 38.2; T.add(beams);
    const bird = new THREE.Group(); const bm = c.P({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide }); const bb = mesh(new THREE.CapsuleGeometry(0.9, 2.6, 4, 8), bm); bb.rotation.z = Math.PI / 2; bird.add(bb);
    const wings = [-1, 1].map((s) => { const w = new THREE.Group(); const wm = mesh(new THREE.PlaneGeometry(4.6, 1.8), bm); wm.rotation.x = -Math.PI / 2; wm.position.z = s * 2.3; w.add(wm); bird.add(w); return { w, s }; });
    g.add(bird, glints(c, 6, 28, 8, 56, 5, 0xfff1c0));
    c.on((t) => { beams.rotation.y = t * 1.6; glow.scale.setScalar(22 + Math.sin(t * 5) * 1.6); bird.position.set(Math.cos(t * 0.8) * 29, 36 + Math.sin(t * 1.9) * 3, Math.sin(t * 0.8) * 29); bird.rotation.y = -t * 0.8; for (const { w, s } of wings) w.rotation.x = s * Math.sin(t * 9) * 0.6; T.rotation.y = 0; sea.update(t); });
    return g;
  },

  /** Trofeo de campeón: copa de oro con asas sobre una base de mármol con placa, y una estrella que gira encima. */
  trophy(c) {
    const g = new THREE.Group(); const Tr = new THREE.Group();
    const marble = c.P({ color: 0xffffff, map: marbleTex('trophy'), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.06 }); const gold = c.P({ ...GOLD, roughness: 0.16 });
    const b1 = mesh(roundedBox(32, 5, 32, 1.4), marble); b1.position.y = 2.5; const b2 = mesh(roundedBox(23, 4, 23, 1.1), marble); b2.position.y = 7;
    const plaque = tex('plaque', (x, s) => { const gr = x.createLinearGradient(0, 0, s, 0); gr.addColorStop(0, '#d9a62f'); gr.addColorStop(0.5, '#ffe28a'); gr.addColorStop(1, '#d9a62f'); x.fillStyle = gr; x.fillRect(0, 0, s, s); x.strokeStyle = '#7a540c'; x.lineWidth = 6; x.strokeRect(6, 6, s - 12, s - 12); x.fillStyle = '#4a3206'; x.font = `bold ${s * 0.3}px serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('CAMPEÓN', s / 2, s * 0.52); }, { size: 256 });
    const pl = mesh(new THREE.PlaneGeometry(15, 2.8), c.P({ map: plaque, metalness: 0.9, roughness: 0.28, envMapIntensity: 1.2 })); pl.position.set(0, 2.8, 16.1);
    const cupP = lathe([[0, 9], [7.4, 9], [8, 10.2], [6.6, 11.6], [3.6, 12.8], [2.6, 15], [2.8, 18.6], [5.2, 20.4], [3.4, 21.6], [7.2, 23.4], [11.6, 27.6], [13.6, 33], [14, 38.6], [13.6, 43.2], [14.2, 44.2], [13.6, 45.2], [12.4, 45], [12, 43.4], [11.4, 37], [9.2, 31], [5, 27.4], [0, 26]], 64, 100);
    const cup = mesh(cupP, gold);
    const knob = mesh(new THREE.TorusGeometry(3.6, 1.5, 12, 36), gold); knob.rotation.x = Math.PI / 2; knob.position.y = 16.4;
    const handle = (s: number) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[s * 13.2, 41, 0], [s * 20, 42.4, 0], [s * 24, 37, 0], [s * 21.6, 30.6, 0], [s * 13.6, 29.6, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z))), 40, 1.5, 12), gold);
    const starS = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? 2.8 : 6.2; starS.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } starS.closePath();
    const starG = new THREE.ExtrudeGeometry(starS, { depth: 2.8, bevelEnabled: true, bevelThickness: 0.9, bevelSize: 0.7, bevelSegments: 3 }); starG.translate(0, 0, -1.4);
    const emblem = mesh(starG, gold); emblem.position.set(0, 35.5, 14.4); emblem.scale.setScalar(1.15);
    const topStar = mesh(starG, gold); topStar.scale.setScalar(1.15);
    const wreathM = gold; for (const s of [-1, 1]) { const leaf = new THREE.Group(); for (let i = 0; i < 6; i++) { const l = mesh(new THREE.SphereGeometry(1, 10, 8), wreathM); l.scale.set(2, 0.5, 0.9); const a = -0.2 + i * 0.32; l.position.set(s * Math.cos(a + 0.4) * 7.4, 35.5 - Math.sin(a + 0.1) * 7.6 + 4.2, 14.2); l.rotation.z = s * (a + 0.9); leaf.add(l); } Tr.add(leaf); }
    Tr.add(b1, b2, pl, cup, knob, handle(1), handle(-1), emblem); Tr.add(topStar); topStar.position.y = 55;
    g.add(Tr, glints(c, 12, 26, 12, 62, 6));
    c.on((t) => { Tr.rotation.y = Math.PI / 2 + Math.sin(t * 0.7) * 0.9; topStar.rotation.y = t * 2; topStar.position.y = 55 + Math.sin(t * 2.2) * 1.4; });
    return g;
  },

  /** Locomotora de vapor con ruedas que giran, bielas, faro encendido y humo. */
  locomotive(c) {
    const g = new THREE.Group(); const Lo = new THREE.Group(); Lo.scale.setScalar(0.96);
    const green = c.P({ color: 0x1f6b45, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.12 }); const black = c.P({ color: 0x1a1b20, roughness: 0.55, metalness: 0.5 });
    const brass = c.P({ color: 0xd8a847, metalness: 1, roughness: 0.26 }); const red = c.P({ color: 0xb02a22, roughness: 0.35, clearcoat: 0.7 });
    const frame = mesh(roundedBox(50, 3.2, 12.4, 0.8), black); frame.position.set(1, 7.2, 0); Lo.add(frame);
    const boiler = mesh(new THREE.CylinderGeometry(7.4, 7.4, 27, 48), green); boiler.rotation.z = Math.PI / 2; boiler.position.set(5, 16.6, 0); Lo.add(boiler);
    for (const x of [-3, 5, 13]) { const r = mesh(new THREE.TorusGeometry(7.55, 0.55, 8, 48), brass); r.rotation.y = Math.PI / 2; r.position.set(x, 16.6, 0); Lo.add(r); }
    const smoke = mesh(new THREE.CylinderGeometry(7.9, 7.9, 6.4, 48), black); smoke.rotation.z = Math.PI / 2; smoke.position.set(21.6, 16.6, 0); Lo.add(smoke);
    const door = mesh(new THREE.CircleGeometry(7.4, 40), c.P({ color: 0x2c2e36, roughness: 0.45, metalness: 0.6 })); door.rotation.y = Math.PI / 2; door.position.set(24.85, 16.6, 0); Lo.add(door);
    Lo.add(instances(new THREE.SphereGeometry(0.5, 8, 6), brass, Array.from({ length: 16 }, (_, i) => ({ p: [25, 16.6 + Math.sin((i / 16) * TAU) * 6.2, Math.cos((i / 16) * TAU) * 6.2] as [number, number, number] }))));
    const hub = mesh(new THREE.SphereGeometry(1.5, 14, 10), brass); hub.position.set(25.1, 16.6, 0); Lo.add(hub);
    const lampH = mesh(new THREE.CylinderGeometry(2.7, 2.7, 3, 22), black); lampH.rotation.z = Math.PI / 2; lampH.position.set(23.6, 25.2, 0); const lamp = mesh(new THREE.SphereGeometry(2.3, 18, 12, 0, TAU, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff2b0, toneMapped: false })); lamp.rotation.z = -Math.PI / 2; lamp.position.set(25.1, 25.2, 0); Lo.add(lampH, lamp);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0xffeaa0, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false })); glow.scale.set(16, 16, 1); glow.position.set(26.2, 25.2, 0); Lo.add(glow);
    const stack = mesh(lathe([[0, 0], [2.5, 0], [2.1, 5], [2.4, 8], [4.2, 10.8], [4.9, 12.2], [4.3, 12.8], [0, 12.8]], 32, 40), black); stack.position.set(21.6, 23.8, 0); Lo.add(stack);
    const cap = mesh(new THREE.TorusGeometry(4.5, 0.55, 8, 32), brass); cap.rotation.x = Math.PI / 2; cap.position.set(21.6, 36.2, 0); Lo.add(cap);
    const dome = new THREE.Group(); dome.add(mesh(new THREE.CylinderGeometry(3.3, 3.8, 2.4, 28), brass), mesh(new THREE.SphereGeometry(3.3, 28, 14, 0, TAU, 0, Math.PI / 2), brass).translateY(1.2)); dome.position.set(9, 23.6, 0); Lo.add(dome);
    const sand = new THREE.Group(); sand.add(mesh(new THREE.CylinderGeometry(2.4, 2.8, 2, 24), green), mesh(new THREE.SphereGeometry(2.4, 20, 10, 0, TAU, 0, Math.PI / 2), green).translateY(1)); sand.position.set(0, 23.6, 0); Lo.add(sand);
    const valve = mesh(new THREE.CylinderGeometry(0.5, 0.7, 4, 10), brass); valve.position.set(15, 25.8, 0); Lo.add(valve, mesh(new THREE.SphereGeometry(0.9, 10, 8), brass).translateX(15).translateY(28));
    // cabina
    const wall = (z: number) => { const w = mesh(roundedBox(13, 14.6, 1.2, 0.4), green); w.position.set(-14.6, 16.2, z); const win = mesh(roundedBox(5, 5.4, 0.5, 0.5), c.P({ color: 0xa8d4ea, roughness: 0.05, clearcoat: 1, metalness: 0.3 })); win.position.set(-14.6, 18.2, z + Math.sign(z) * 0.55); const fr = mesh(roundedBox(6, 6.4, 0.4, 0.5), brass); fr.position.set(-14.6, 18.2, z + Math.sign(z) * 0.3); Lo.add(w, fr, win); };
    wall(6.2); wall(-6.2);
    const back = mesh(roundedBox(1.2, 14.6, 12.4, 0.4), green); back.position.set(-21, 16.2, 0); Lo.add(back);
    const roofM = mesh(new THREE.CylinderGeometry(7.4, 7.4, 16, 32, 1, false, 0, Math.PI), black); roofM.rotation.set(Math.PI / 2, 0, Math.PI / 2); roofM.rotation.order = 'ZXY'; roofM.rotation.set(0, 0, 0); roofM.rotation.z = Math.PI / 2; roofM.rotation.x = 0; roofM.position.set(-14.6, 23.4, 0); roofM.scale.set(1, 1, 1); roofM.rotation.y = 0; Lo.add(roofM);
    const rb = mesh(roundedBox(17, 1.2, 15.6, 0.5), black); rb.position.set(-14.6, 23.4, 0); Lo.add(rb);
    const catcher = (() => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(8.4, 0); sh.lineTo(0, 8); sh.closePath(); const m = mesh(new THREE.ExtrudeGeometry(sh, { depth: 12.6, bevelEnabled: false }), red); m.position.set(25.4, 4, -6.3); return m; })(); Lo.add(catcher);
    for (let i = 0; i < 6; i++) { const sl = mesh(new THREE.BoxGeometry(0.5, 0.5, 12.8), black); const k = (i + 0.5) / 6; sl.position.set(25.4 + 8.4 * (1 - k) + 0.1, 4 + 8 * k * 0.9 * (k > 0 ? 1 : 0) * 0 + (1 - (1 - k)) * 0, 0); sl.position.y = 4 + 8 * (1 - (8.4 * (1 - k)) / 8.4 * 0) * 0; Lo.add(sl); }
    // ruedas
    const wheels: { g: THREE.Group; r: number; x: number; z: number }[] = []; const spokeG = new THREE.BoxGeometry(0.9, 1, 0.8);
    const wheel = (x: number, z: number, R: number) => { const w = new THREE.Group(); w.position.set(x, R + 0.2, z); const tire = mesh(new THREE.TorusGeometry(R - 0.7, 0.9, 10, 40), black); const web = mesh(new THREE.CylinderGeometry(R - 0.9, R - 0.9, 0.7, 36), red); web.rotation.x = Math.PI / 2; const hubW = mesh(new THREE.CylinderGeometry(1.7, 1.7, 1.6, 16), brass); hubW.rotation.x = Math.PI / 2; w.add(tire, web, hubW); for (let i = 0; i < 8; i++) { const sp = mesh(spokeG, black); sp.scale.y = R - 1.6; sp.position.set(Math.sin((i / 8) * TAU) * (R / 2), Math.cos((i / 8) * TAU) * (R / 2), 0.4); sp.rotation.z = -(i / 8) * TAU; w.add(sp); } Lo.add(w); wheels.push({ g: w, r: R, x, z }); };
    for (const z of [7.1, -7.1]) { for (const x of [-12, -1, 10]) wheel(x, z, 6.4); wheel(19.5, z, 3.7); }
    const pinR = 3.4; const pins: THREE.Mesh[] = []; const rods: THREE.Mesh[] = [];
    for (const z of [7.9, -7.9]) { const rodM = mesh(new THREE.BoxGeometry(1, 1.3, 0.9), brass); rodM.scale.x = 22; Lo.add(rodM); rods.push(rodM); for (let i = 0; i < 3; i++) { const p = mesh(new THREE.SphereGeometry(0.9, 10, 8), brass); Lo.add(p); pins.push(p); } }
    const cyl = [7.9, -7.9].map((z) => { const m = mesh(new THREE.CylinderGeometry(2.1, 2.1, 7, 20), black); m.rotation.z = Math.PI / 2; m.position.set(15.4, 9.4, z * 0.94); Lo.add(m); return m; }); void cyl;
    const conn = [7.9, -7.9].map(() => { const m = mesh(new THREE.BoxGeometry(1, 1, 0.8), brass); Lo.add(m); return m; });
    const puffs = Array.from({ length: 6 }, () => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex(), color: 0xf2f2f2, transparent: true, opacity: 0, depthWrite: false })); Lo.add(sp); return sp; });
    g.add(Lo, glints(c, 6, 30, 8, 48, 5));
    c.on((t) => {
      const th = -t * 2.6; wheels.forEach((w) => { w.g.rotation.z = th; });
      [7.9, -7.9].forEach((z, zi) => { const a = th + (z < 0 ? 0 : 0); const ax = (xx: number) => xx + Math.cos(a) * pinR, ay = 6.6 + Math.sin(a) * pinR; const r0 = rods[zi]; r0.position.set(-1 + Math.cos(a) * pinR, ay, z); [-12, -1, 10].forEach((x, i) => pins[zi * 3 + i].position.set(ax(x), ay, z)); const cx = 15.4 - 3.4, cy = 9.4; const px = ax(10), py = ay; const dx = px - cx, dy = py - cy; conn[zi].position.set((px + cx) / 2, (py + cy) / 2, z * 1.0); conn[zi].rotation.z = Math.atan2(dy, dx); conn[zi].scale.x = Math.hypot(dx, dy); });
      puffs.forEach((p, i) => { const k = ((t * 0.45 + i / puffs.length) % 1); p.position.set(21.6 - k * 12, 37.5 + k * 22, Math.sin(i * 2.1) * 2); p.scale.setScalar(5 + k * 15); (p.material as THREE.SpriteMaterial).opacity = Math.min(1, k * 8) * (1 - k) * 0.85; });
      Lo.position.y = Math.sin(t * 17) * 0.12; Lo.rotation.z = Math.sin(t * 9) * 0.004; glow.scale.setScalar(16 + Math.sin(t * 6) * 1);
    });
    return g;
  },

  /** Globo aerostático de gajos de colores con canasta de mimbre y llama de quemador. */
  hot_air_balloon(c) {
    const g = new THREE.Group(); const G = new THREE.Group(); G.position.y = 3;
    const gores = ['#d1202c', '#f5b400', '#f4eee0', '#1b4f9c', '#d1202c', '#f5b400', '#f4eee0', '#1b4f9c', '#d1202c', '#f5b400', '#f4eee0', '#1b4f9c'];
    const prof: number[][] = [[5.4, 22], [7.4, 24], [11.2, 28], [14.8, 33], [17.4, 40], [16.4, 47], [12.6, 53], [6.8, 57.2], [0, 58.8]];
    const env = mesh(lathe(prof, 72, 70), c.P({ map: stripeTex('balloon', gores, 1), roughness: 0.7, sheen: 0.15, sheenColor: 0xffffff, envMapIntensity: 0.7, bumpMap: grainTex('nylon', 40, [10, 10], 5000), bumpScale: 0.15 })); G.add(env);
    const gm = c.P({ color: 0xd8a847, metalness: 0.9, roughness: 0.3 }); for (const [y, r] of [[33, 15.2], [40, 17.55], [47, 16.5]] as [number, number][]) { const t = mesh(new THREE.TorusGeometry(r, 0.5, 8, 72), gm); t.rotation.x = Math.PI / 2; t.position.y = y; G.add(t); }
    const skirt = mesh(new THREE.CylinderGeometry(5.9, 5.4, 3.2, 36, 1, true), c.P({ color: 0x3a2a20, roughness: 0.8, side: THREE.DoubleSide })); skirt.position.y = 21.2; G.add(skirt);
    const wick = c.P({ map: weaveTex('wicker', '#c79442', [3, 1]), bumpMap: weaveTex('wicker', '#c79442', [3, 1], true), bumpScale: 1.4, roughness: 0.8 });
    const basket = mesh(roundedBox(12.6, 8, 12.6, 1.1), wick); basket.position.y = 8.6; const brim = mesh(roundedBox(13.8, 1.3, 13.8, 0.5), c.P({ color: 0x6b4426, roughness: 0.55, clearcoat: 0.3 })); brim.position.y = 12.9; G.add(basket, brim);
    const ropeM = c.P({ color: 0xd9c9a0, roughness: 0.8 }); const rope = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => { const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz); const d = b.clone().sub(a); const m = mesh(new THREE.CylinderGeometry(0.22, 0.22, d.length(), 6), ropeM); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); return m; };
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as [number, number][]) { G.add(rope(sx * 6.1, 13.2, sz * 6.1, sx * 5.6, 21.6, sz * 1.8), rope(sx * 6.1, 13.2, sz * 6.1, sx * 1.8, 21.6, sz * 5.6)); const post = mesh(new THREE.CylinderGeometry(0.32, 0.32, 5.2, 8), gm); post.position.set(sx * 3.6, 15.6, sz * 3.6); post.rotation.set(sz * 0.3, 0, -sx * 0.3); G.add(post); }
    const ringB = mesh(new THREE.TorusGeometry(3.6, 0.5, 8, 28), gm); ringB.rotation.x = Math.PI / 2; ringB.position.y = 18.2; G.add(ringB);
    const flame = new THREE.Group(); const f1 = mesh(new THREE.ConeGeometry(2.4, 7, 14), new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); const f2 = mesh(new THREE.ConeGeometry(1.2, 4.2, 12), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    flame.add(f1, f2); flame.position.y = 22; f1.position.y = 3.5; f2.position.y = 2.1; G.add(flame);
    const fglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0xff9a40, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); fglow.scale.set(18, 18, 1); fglow.position.y = 24; G.add(fglow);
    for (const s of [-1, 1]) { const bag = mesh(new THREE.SphereGeometry(2.1, 14, 10), c.P({ color: 0xb59a68, roughness: 0.95, bumpMap: grainTex('sack', 90, [2, 2], 3000), bumpScale: 0.8 })); bag.scale.y = 1.25; bag.position.set(0, 8.4, s * 8.7); G.add(bag, rope(0, 12.4, s * 6.9, 0, 10.4, s * 8.5)); }
    g.add(G, glints(c, 10, 28, 6, 62, 6));
    c.on((t) => { G.rotation.y = t * 0.35; G.rotation.z = Math.sin(t * 0.9) * 0.032; G.position.y = 3 + Math.sin(t * 1.3) * 1.6; const fl = 1 + Math.sin(t * 17) * 0.1 + Math.sin(t * 29) * 0.06; f1.scale.set(fl, 1 + (fl - 1) * 2, fl); f2.scale.set(1 / fl, fl, 1 / fl); fglow.scale.setScalar(18 * fl); });
    return g;
  },

  /** Castillo de piedra con cuatro torres, murallas almenadas, foso, puente levadizo y banderas. */
  castle(c) {
    const g = new THREE.Group(); const K = new THREE.Group();
    const stoneC = (rx: number, ry: number) => c.P({ map: stoneTex('castle', '#a29d92', 8, [rx, ry]), bumpMap: stoneTex('castle', '#a29d92', 8, [rx, ry], true), bumpScale: 1.8, roughness: 0.92 });
    const grass = mesh(new THREE.CylinderGeometry(26, 26.6, 2.4, 64), c.P({ color: 0x5aa046, roughness: 0.95, bumpMap: grainTex('grass', 100, [8, 8], 12000), bumpScale: 1.2 })); grass.position.y = 1.2;
    const moat = mesh(new THREE.RingGeometry(21, 25.4, 64, 2), c.P({ color: 0x2b86c5, roughness: 0.08, clearcoat: 1, side: THREE.DoubleSide })); moat.rotation.x = -Math.PI / 2; moat.position.y = 2.5;
    const earth = mesh(new THREE.CylinderGeometry(21, 21, 3.4, 64), c.P({ color: 0x6aaf50, roughness: 0.95 })); earth.position.y = 1.7; K.add(grass, moat, earth);
    const H = 12, half = 15; const wallM = [stoneC(3, 1), stoneC(3, 1)]; void wallM;
    const mer = new THREE.BoxGeometry(2.6, 2.4, 4.8); const merM = stoneC(1, 1); const merlons: { p: [number, number, number]; r?: [number, number, number] }[] = [];
    const wall = (x: number, z: number, len: number, rot: number) => { const w = mesh(new THREE.BoxGeometry(len, H, 4.4), stoneC(Math.max(1, len / 8), 1.2)); w.position.set(x, 3.4 + H / 2, z); w.rotation.y = rot; K.add(w); const n = Math.round(len / 4.2); for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * (len / n); merlons.push({ p: [x + Math.cos(rot) * o, 3.4 + H + 1.2, z - Math.sin(rot) * o], r: [0, rot, 0] }); } };
    wall(0, -half, 2 * half, 0); wall(0, half, 2 * half, 0); wall(-half, 0, 2 * half, Math.PI / 2); wall(half, 0, 2 * half, Math.PI / 2);
    K.add(instances(mer, merM, merlons));
    const roofM = c.P({ map: tilesTex('castle', '#b9452f', [4, 3]), bumpMap: tilesTex('castle', '#b9452f', [4, 3], true), bumpScale: 1.4, roughness: 0.65 });
    const towers: THREE.Object3D[] = [];
    for (const [sx, sz, th] of [[1, 1, 26], [1, -1, 23], [-1, 1, 24], [-1, -1, 27]] as [number, number, number][]) {
      const t = new THREE.Group(); t.position.set(sx * half, 3.4, sz * half); const body = mesh(new THREE.CylinderGeometry(5.4, 5.8, th, 32), stoneC(4, 2)); body.position.y = th / 2; const lip = mesh(new THREE.CylinderGeometry(6.4, 5.8, 2.4, 32), stoneC(4, 0.6)); lip.position.y = th + 0.4;
      const rf = mesh(new THREE.ConeGeometry(6.8, 10.5, 32), roofM); rf.position.y = th + 6.6; t.add(body, lip, rf);
      for (let i = 0; i < 3; i++) { const sl = mesh(new THREE.BoxGeometry(0.9, 3.4, 0.6), c.P({ color: 0x1b1f2a, roughness: 0.4 })); const a = (i / 3) * TAU + 0.6; sl.position.set(Math.cos(a) * 5.7, 9 + i * 5, Math.sin(a) * 5.7); sl.rotation.y = -a + Math.PI / 2; t.add(sl); }
      K.add(t); towers.push(t);
    }
    const keepH = 24; const keep = mesh(new THREE.BoxGeometry(14, keepH, 14), stoneC(3, 2.4)); keep.position.y = 3.4 + keepH / 2; K.add(keep);
    const kroof = mesh(new THREE.ConeGeometry(11.6, 11, 4), roofM); kroof.rotation.y = Math.PI / 4; kroof.position.y = 3.4 + keepH + 5.5; K.add(kroof);
    const darkM = c.P({ color: 0x1b1f2a, roughness: 0.35 }); for (const [x, z, ry] of [[7.1, 0, Math.PI / 2], [-7.1, 0, -Math.PI / 2], [0, 7.1, 0], [0, -7.1, Math.PI]] as [number, number, number][]) for (const dy of [0, 7]) for (const o of [-3, 3]) { const w = mesh(roundedBox(2, 3.6, 0.5, 0.6), darkM); const off = new THREE.Vector3(x === 0 ? o : 0, 0, z === 0 ? o : 0); w.position.set(x + off.x, 14 + dy, z + off.z); w.rotation.y = ry; K.add(w); }
    // puerta principal en el muro frontal (+x) y puente levadizo
    const gateW = mesh(new THREE.BoxGeometry(0.6, 8.6, 8), c.P({ color: 0x1b1210, roughness: 0.8 })); gateW.position.set(half + 2.3, 3.4 + 4.3, 0); const gateA = mesh(new THREE.CylinderGeometry(4, 4, 0.6, 24, 1, false, 0, Math.PI), c.P({ color: 0x1b1210, roughness: 0.8 })); gateA.rotation.set(Math.PI / 2, 0, Math.PI / 2); gateA.rotation.set(0, 0, 0); gateA.rotation.z = Math.PI / 2; gateA.rotation.y = 0; gateA.position.set(half + 2.3, 3.4 + 8.6, 0); K.add(gateW, gateA);
    for (let i = 0; i < 4; i++) { const b = mesh(new THREE.BoxGeometry(0.3, 0.5, 8), c.P({ color: 0x4a4a52, metalness: 0.8, roughness: 0.4 })); b.position.set(half + 2.65, 3.4 + 1.6 + i * 2.4, 0); K.add(b); }
    const bridge = mesh(new THREE.BoxGeometry(11, 0.9, 7.2), c.P({ map: woodTex('bridge', '#6a4528', '#b88a54', 6, [1, 1]), roughness: 0.6 })); bridge.position.set(half + 7.6, 3.8, 0); bridge.rotation.z = -0.07; K.add(bridge);
    const chainM = c.P({ color: 0x4a4a52, metalness: 0.9, roughness: 0.35 }); for (const s of [-1, 1]) { const ch = mesh(new THREE.CylinderGeometry(0.2, 0.2, 13, 6), chainM); ch.position.set(half + 7.2, 10, s * 3.4); ch.rotation.z = -1.08; K.add(ch); }
    const torches = [-1, 1].map((s) => { const post = mesh(new THREE.CylinderGeometry(0.3, 0.3, 4, 8), c.P({ color: 0x4a2f1a, roughness: 0.8 })); post.position.set(half + 3.6, 3.4 + 4.6, s * 5.4); const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0xffa23a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); fl.position.set(half + 3.6, 3.4 + 7.2, s * 5.4); fl.scale.set(5, 5, 1); K.add(post, fl); return fl; });
    const flagTex = (col: string) => tex(`castle-flag-${col}`, (x, s) => { x.fillStyle = col; x.fillRect(0, 0, s, s); x.fillStyle = '#f6c445'; x.beginPath(); x.arc(s * 0.5, s * 0.5, s * 0.18, 0, TAU); x.fill(); }, { size: 64 });
    const flags: { wave: (t: number, a?: number, sp?: number) => void }[] = [];
    for (const [pos, ht, col] of [[new THREE.Vector3(0, 3.4 + keepH + 11, 0), 7, '#d93a3a'], [new THREE.Vector3(half, 3.4 + 26 + 11.8, half), 5.5, '#2a5fa8'], [new THREE.Vector3(-half, 3.4 + 27 + 11.8, -half), 5.5, '#d93a3a']] as [THREE.Vector3, number, string][]) {
      const pole = mesh(new THREE.CylinderGeometry(0.28, 0.28, ht, 8), c.P({ color: 0x4a2f1a, roughness: 0.6 })); pole.position.copy(pos).add(new THREE.Vector3(0, ht / 2 - 0.4, 0)); const cl = cloth(7, 4, 9, 3); const f = mesh(cl.geo, c.P({ map: flagTex(col), roughness: 0.8, side: THREE.DoubleSide })); f.position.copy(pos).add(new THREE.Vector3(3.6, ht - 2.2, 0)); K.add(pole, f); flags.push(cl);
    }
    g.add(K, glints(c, 10, 30, 10, 62, 6));
    c.on((t) => { K.rotation.y = t * 0.35; flags.forEach((f, i) => f.wave(t + i, 1.3, 6)); torches.forEach((f, i) => { const k = 5 + Math.sin(t * 13 + i * 2) * 0.7; f.scale.set(k, k, 1); }); });
    return g;
  },
} satisfies Record<string, Builder>;
