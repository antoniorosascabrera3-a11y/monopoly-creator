// Utilidades de efectos 3D compartidas: color RGB animado para las fichas premium, destellos y campos de partículas (estelas).
// Todo es procedural (sin imágenes ni modelos externos) y se libera con dispose().
import * as THREE from 'three';

/* ───────── Color RGB ───────── */

/** Aspecto de una ficha RGB: 'cycle' = cambia de color sola; un número 0–359 = matiz fijo. */
export type HueMode = 'cycle' | number;
export const parseHue = (v: string | number | null | undefined): HueMode => {
  if (v === undefined || v === null || v === '' || v === 'cycle') return 'cycle';
  const n = Number(v); return Number.isFinite(n) ? ((Math.round(n) % 360) + 360) % 360 : 'cycle';
};

/** Controla el color de UNA ficha: sus materiales leen estos valores y los halos se recalculan con `tick`. */
export class RgbCtl {
  uTime = { value: 0 }; uMode = { value: 0 }; uHue = { value: 0 };
  mode: HueMode = 'cycle'; t = 0; animated = true;
  private bound: { m: { color: THREE.Color }; off: number; light: number }[] = [];
  set(look: HueMode) { this.mode = look; this.uMode.value = look === 'cycle' ? 0 : 1; this.uHue.value = look === 'cycle' ? 0 : look / 360; }
  setAnimated(on: boolean) { this.animated = on; }
  /** Matiz 0..1 para materiales sin sombreado. `off` desfasa para que no todo tenga el mismo color. */
  hue(off = 0) { return this.mode === 'cycle' ? (((this.t * 0.11 + off) % 1) + 1) % 1 : (((this.mode / 360 + off * 0.06) % 1) + 1) % 1; }
  bind<T extends { color: THREE.Color }>(m: T, off = 0, light = 0.55): T { this.bound.push({ m, off, light }); m.color.setHSL(this.hue(off), 1, light, THREE.SRGBColorSpace); return m; }
  /** Instante fijo que se usa cuando las animaciones están reducidas: una pose bonita y quieta. */
  static readonly STILL = 1.3;
  tick(t: number) { this.t = this.animated ? t : RgbCtl.STILL; this.uTime.value = this.t; for (const b of this.bound) b.m.color.setHSL(this.hue(b.off), 1, b.light, THREE.SRGBColorSpace); }
}

export interface RgbOpts { color?: number; map?: THREE.Texture | null; bumpMap?: THREE.Texture | null; mix?: number; glow?: number; rim?: number; flow?: number; metalness?: number; roughness?: number; opacity?: number; side?: THREE.Side; flat?: boolean }

/** Material estándar al que se le añade un color que recorre el arcoíris (o un matiz fijo), brillo propio y borde luminoso (fresnel). */
export function rgbMaterial(ctl: RgbCtl, o: RgbOpts = {}): THREE.MeshStandardMaterial {
  const op = o.opacity ?? 1;
  const m = new THREE.MeshStandardMaterial({ color: o.color ?? 0x1c2030, map: o.map ?? null, bumpMap: o.bumpMap ?? null, metalness: o.metalness ?? 0.35, roughness: o.roughness ?? 0.4, transparent: op < 1, opacity: op, side: o.side ?? THREE.FrontSide, flatShading: !!o.flat });
  if (op < 1) m.depthWrite = op > 0.85;
  const uMix = { value: o.mix ?? 0.9 }, uGlow = { value: o.glow ?? 0.5 }, uRim = { value: o.rim ?? 0.8 }, uFlow = { value: o.flow ?? 0.012 };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: ctl.uTime, uMode: ctl.uMode, uHue: ctl.uHue, uMix, uGlow, uRim, uFlow });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRgbP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n  vRgbP = (instanceMatrix * vec4(position, 1.0)).xyz;\n#else\n  vRgbP = position;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime; uniform float uMode; uniform float uHue; uniform float uMix; uniform float uGlow; uniform float uRim; uniform float uFlow;
varying vec3 vRgbP;
vec3 hsv2rgb(vec3 c) { vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float rgbH = uMode < 0.5 ? fract(uTime * 0.11 + vRgbP.y * uFlow + vRgbP.x * uFlow * 0.55 + vRgbP.z * uFlow * 0.3) : fract(uHue + (vRgbP.y + vRgbP.x * 0.5) * uFlow * 0.18);
  vec3 rgbC = pow(hsv2rgb(vec3(rgbH, 0.96, 1.0)), vec3(2.2)); // el matiz se calcula en sRGB; se pasa a lineal para que no se vea lavado
  diffuseColor.rgb = mix(diffuseColor.rgb, rgbC, uMix);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += rgbC * uGlow * 1.6;
  float rgbF = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.2);
  totalEmissiveRadiance += rgbC * rgbF * uRim * 1.6;`);
  };
  m.customProgramCacheKey = () => 'rgbmat2';
  return m;
}

import { canvasTex, softDot, starTex, gemTex, coinTex, smokeTex } from './fxTex';
import { RECIPE_KINDS, atlasCells, recipeOf, type Recipe, type RecipeKind } from './trailRecipes';
export { softDot, starTex, gemTex, coinTex, smokeTex };

/* ───────── Estelas: campo de partículas (un solo dibujo para todas las fichas que usan la misma estela) ───────── */

export type ClassicTrail = 'smoke' | 'sparks' | 'neon' | 'stars' | 'rainbow' | 'fire' | 'coins' | 'diamonds';
/** Las 8 estelas originales (programadas aquí) más las que se definen por receta en trailRecipes.ts. */
export type TrailShape = ClassicTrail | RecipeKind;
interface Spec {
  tex: () => THREE.Texture; additive: boolean; coin?: boolean; /** Lado de la cuadrícula de emoji (0 = textura simple). */ cells?: number;
  /** Distancia (unidades del tablero) entre partículas emitidas al avanzar. */
  step: number; burst: number;
}
const SPECS: Record<ClassicTrail, Spec> = {
  smoke: { tex: smokeTex, additive: false, step: 11, burst: 5 },
  sparks: { tex: starTex, additive: true, step: 5, burst: 10 },
  neon: { tex: softDot, additive: true, step: 5.5, burst: 8 },
  stars: { tex: starTex, additive: true, step: 8, burst: 8 },
  rainbow: { tex: softDot, additive: false, step: 3.4, burst: 6 },
  fire: { tex: softDot, additive: true, step: 5, burst: 10 },
  coins: { tex: coinTex, additive: false, coin: true, step: 13, burst: 6 },
  diamonds: { tex: gemTex, additive: true, step: 8, burst: 8 },
};
/** Tipos de estela que sabe dibujar el motor (las pruebas comprueban que coinciden con el catálogo). */
/** Las recetas se escriben en una escala cómoda; aquí se ajustan al tamaño real de las casillas y a la distancia de la cámara de la partida. */
const RECIPE_SIZE = 1.55, RECIPE_STEP = 0.8;
const specOf = (shape: TrailShape): Spec => { const c = SPECS[shape as ClassicTrail]; if (c) return c; const r = recipeOf(shape)!; return { tex: r.tex, additive: r.additive, step: r.step * RECIPE_STEP, burst: r.burst, cells: atlasCells(r) }; };
export const TRAIL_KINDS = [...(Object.keys(SPECS) as ClassicTrail[]), ...RECIPE_KINDS] as TrailShape[];
export const TRAIL_CAPACITY = 360;

const VERT = /* glsl */`
attribute vec4 aData; // x = tamaño, y = rotación, z = giro de moneda, w = 1 si está viva
attribute vec4 aCol;
uniform float uScale;
varying vec4 vCol; varying float vRot; varying float vFlip;
void main() {
  vCol = aCol; vRot = aData.y; vFlip = aData.z;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aData.w > 0.5 ? aData.x * uScale / max(1.0, -mv.z) : 0.0;
}`;
const FRAG = /* glsl */`
uniform sampler2D uMap; uniform float uCoin; uniform float uCells;
varying vec4 vCol; varying float vRot; varying float vFlip;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  if (uCoin > 0.5) p.x /= max(0.16, abs(cos(vFlip)));
  float c = cos(vRot), s = sin(vRot); p = mat2(c, -s, s, c) * p + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) discard;
  vec4 t;
  if (uCells > 0.5) { float cell = floor(vFlip + 0.5); vec2 cr = vec2(mod(cell, uCells), floor(cell / uCells)); t = texture2D(uMap, vec2((cr.x + p.x) / uCells, 1.0 - (cr.y + p.y) / uCells)); } // cuadrícula de emoji: la celda va en vFlip
  else t = texture2D(uMap, p);
  vec4 o = vec4(vCol.rgb * t.rgb, vCol.a * t.a);
  if (o.a < 0.01) discard;
  gl_FragColor = o;
  #include <colorspace_fragment>
}`;

/** Partículas simuladas en CPU y dibujadas como puntos con tamaño propio. Una instancia por tipo de estela. */
export class ParticleField {
  readonly points: THREE.Points;
  private geo = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;
  private pos = new Float32Array(TRAIL_CAPACITY * 3); private data = new Float32Array(TRAIL_CAPACITY * 4); private col = new Float32Array(TRAIL_CAPACITY * 4);
  private vel = new Float32Array(TRAIL_CAPACITY * 3);
  private life = new Float32Array(TRAIL_CAPACITY); private age = new Float32Array(TRAIL_CAPACITY);
  private s0 = new Float32Array(TRAIL_CAPACITY); private s1 = new Float32Array(TRAIL_CAPACITY); private spin = new Float32Array(TRAIL_CAPACITY);
  private seed = new Float32Array(TRAIL_CAPACITY); private tint = new Float32Array(TRAIL_CAPACITY); private rot0 = new Float32Array(TRAIL_CAPACITY); private cell = new Float32Array(TRAIL_CAPACITY);
  private next = 0; alive = 0; private hueCount = 0;
  readonly spec: Spec; private readonly rec: Recipe | undefined;
  private c = new THREE.Color();
  /** Contador de recorrido por ficha (para espaciar las partículas). */
  private acc = new Map<string, number>(); private dist = 0;

  constructor(readonly shape: TrailShape) {
    this.spec = specOf(shape); this.rec = recipeOf(shape);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aData', new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uMap: { value: this.spec.tex() }, uScale: { value: 300 }, uCoin: { value: this.spec.coin ? 1 : 0 }, uCells: { value: this.spec.cells ?? 0 } }, transparent: true, depthWrite: false, blending: this.spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(this.geo, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 6;
  }
  /** `heightPx`: alto del lienzo en píxeles reales; `fovDeg`: ángulo de visión vertical de la cámara. Así el tamaño de cada partícula se mide en unidades del tablero. */
  setScale(heightPx: number, fovDeg: number) { this.mat.uniforms.uScale.value = (heightPx * 0.5) / Math.tan((fovDeg * Math.PI) / 360); }
  get capacity() { return TRAIL_CAPACITY; }

  /** Emite partículas por haberse movido `d` unidades; `key` identifica a la ficha. */
  move(key: string, x: number, y: number, z: number, d: number, hueT: number) {
    let a = (this.acc.get(key) ?? 0) + d; const step = this.spec.step;
    while (a >= step) { a -= step; this.spawn(x, y, z, hueT, false); }
    this.acc.set(key, a);
  }
  /** Ráfaga al llegar a la casilla. */
  land(x: number, y: number, z: number, hueT: number) { for (let i = 0; i < this.spec.burst; i++) this.spawn(x, y, z, hueT, true); }
  forget(key: string) { this.acc.delete(key); }

  private spawn(x: number, y: number, z: number, hueT: number, burst: boolean) {
    const i = this.next; this.next = (this.next + 1) % TRAIL_CAPACITY;
    const r = Math.random; const sp = burst ? 1.6 : 1; this.age[i] = 0; this.seed[i] = r() * 6.28; this.rot0[i] = r() * 6.28; this.spin[i] = (r() - 0.5) * 3;
    const jit = burst ? 14 : 5; this.pos[i * 3] = x + (r() - 0.5) * jit; this.pos[i * 3 + 1] = y + r() * 4; this.pos[i * 3 + 2] = z + (r() - 0.5) * jit;
    let vx = (r() - 0.5) * 6, vy = 6 + r() * 8, vz = (r() - 0.5) * 6, hue = 0;
    const R = this.rec;
    if (R) { // estela por receta
      this.life[i] = R.life[0] + r() * R.life[1]; this.s0[i] = (R.s0[0] + r() * R.s0[1]) * RECIPE_SIZE; this.s1[i] = (R.s1[0] + r() * R.s1[1]) * RECIPE_SIZE;
      const hv = R.vh * (burst ? (R.burstMul ?? 1.5) : 1); vx = (r() - 0.5) * 2 * hv; vz = (r() - 0.5) * 2 * hv; vy = (R.vy[0] + r() * R.vy[1]) * (burst ? 1.25 : 1);
      this.spin[i] = (r() - 0.5) * 2 * R.spin; this.cell[i] = R.glyphs ? Math.floor(r() * R.glyphs.length) : 0;
      this.tint[i] = R.hues ? R.hues[Math.floor(r() * R.hues.length)] : R.rainbow ? ((this.hueCount++) * 0.07 + hueT) % 1 : 0;
      this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz; this.data[i * 4 + 3] = 1; return;
    }
    switch (this.shape) {
      case 'smoke': this.life[i] = 0.9 + r() * 0.6; this.s0[i] = 9 + r() * 3; this.s1[i] = 26 + r() * 9; this.tint[i] = 0.5 + r() * 0.25; vy = 9 + r() * 7; break;
      case 'sparks': this.life[i] = 0.5 + r() * 0.5; this.s0[i] = 8 + r() * 3.5; this.s1[i] = 0.5; this.tint[i] = 0.1 + r() * 0.06; vx = (r() - 0.5) * 150 * sp; vz = (r() - 0.5) * 150 * sp; vy = 30 + r() * 110 * sp; break;
      case 'neon': this.life[i] = 0.8 + r() * 0.5; this.s0[i] = 8 + r() * 3; this.s1[i] = 2; hue = hueT + r() * 0.08; this.tint[i] = hue; vy = 4 + r() * 10; break;
      case 'stars': this.life[i] = 1 + r() * 0.6; this.s0[i] = 10 + r() * 4; this.s1[i] = 2; this.tint[i] = [0.12, 0.92, 0.55, 0.15][Math.floor(r() * 4)]; vy = 12 + r() * 16; vx *= 3; vz *= 3; break;
      case 'rainbow': this.life[i] = 1.1; this.s0[i] = 13; this.s1[i] = 4; this.tint[i] = ((this.hueCount++) * 0.045 + hueT) % 1; vx = vy = vz = 0; vy = 1; break; // cada partícula un matiz más: el rastro recorre el arcoíris
      case 'fire': this.life[i] = 0.5 + r() * 0.35; this.s0[i] = 11 + r() * 4; this.s1[i] = 24; this.tint[i] = r(); vx = (r() - 0.5) * 14; vz = (r() - 0.5) * 14; vy = 50 + r() * 70; break;
      case 'coins': this.life[i] = 1 + r() * 0.5; this.s0[i] = 9.5; this.s1[i] = 8; this.tint[i] = 0; vx = (r() - 0.5) * 50 * sp; vz = (r() - 0.5) * 50 * sp; vy = 50 + r() * 50; break;
      case 'diamonds': this.life[i] = 1 + r() * 0.6; this.s0[i] = 9 + r() * 3; this.s1[i] = 2.5; this.tint[i] = [0.5, 0.55, 0.88, 0.6, 0.95][Math.floor(r() * 5)]; vy = 10 + r() * 18; vx *= 4; vz *= 4; break;
    }
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz; this.data[i * 4 + 3] = 1;
  }

  /** Avanza la simulación; devuelve true mientras queden partículas vivas. */
  update(dt: number, floorY: number): boolean {
    let alive = 0;
    for (let i = 0; i < TRAIL_CAPACITY; i++) {
      const L = this.life[i]; if (this.data[i * 4 + 3] < 0.5) continue;
      const a = (this.age[i] += dt); if (a >= L) { this.data[i * 4 + 3] = 0; this.col[i * 4 + 3] = 0; continue; }
      alive++; const k = a / L; const o = i * 3;
      const R = this.rec;
      if (R) { // estela por receta: movimiento, tamaño, color y desvanecido
        this.vel[o + 1] -= R.grav * dt; const dh = Math.max(0, 1 - R.drag * dt); this.vel[o] *= dh; this.vel[o + 2] *= dh;
        if (R.swirl) { const w = R.swirl * dt, cs = Math.cos(w), sn = Math.sin(w), vx0 = this.vel[o], vz0 = this.vel[o + 2]; this.vel[o] = vx0 * cs - vz0 * sn; this.vel[o + 2] = vx0 * sn + vz0 * cs; }
        this.pos[o] += this.vel[o] * dt + (R.sway ? Math.sin(this.seed[i] + a * 3.2) * R.sway * dt : 0); this.pos[o + 1] = Math.max(floorY, this.pos[o + 1] + this.vel[o + 1] * dt); this.pos[o + 2] += this.vel[o + 2] * dt;
        this.data[i * 4] = this.s0[i] + (this.s1[i] - this.s0[i]) * k; this.data[i * 4 + 1] = this.rot0[i] + this.spin[i] * a; this.data[i * 4 + 2] = R.glyphs ? this.cell[i] : this.seed[i] + a * 9;
        const c = this.c; if (R.rgb) c.setRGB(R.rgb[0], R.rgb[1], R.rgb[2], THREE.SRGBColorSpace); else if (R.hues || R.rainbow) c.setHSL(this.tint[i], R.sat ?? 1, R.light ?? 0.6, THREE.SRGBColorSpace); else c.setRGB(1, 1, 1, THREE.SRGBColorSpace);
        let al = R.fade === 'late' ? (k < 0.65 ? 1 : (1 - k) / 0.35) : R.fade === 'twinkle' ? (1 - k) * (0.55 + 0.45 * Math.sin(a * 22 + this.seed[i])) : R.fade === 'pulse' ? Math.sin(Math.PI * k) * (0.7 + 0.3 * Math.sin(a * 9 + this.seed[i])) : 1 - k * k;
        al *= Math.min(1, a * 10); this.col[i * 4] = c.r; this.col[i * 4 + 1] = c.g; this.col[i * 4 + 2] = c.b; this.col[i * 4 + 3] = Math.max(0, al);
        continue;
      }
      switch (this.shape) {
        case 'sparks': this.vel[o + 1] -= 260 * dt; this.vel[o] *= 1 - dt * 2; this.vel[o + 2] *= 1 - dt * 2; break;
        case 'coins': this.vel[o + 1] -= 190 * dt; break;
        case 'fire': this.vel[o] *= 1 - dt * 1.5; this.vel[o + 2] *= 1 - dt * 1.5; break;
        case 'smoke': this.vel[o] *= 1 - dt * 0.8; this.vel[o + 2] *= 1 - dt * 0.8; break;
        default: this.vel[o] *= 1 - dt * 1.2; this.vel[o + 2] *= 1 - dt * 1.2; this.vel[o + 1] *= 1 - dt * 0.4;
      }
      this.pos[o] += this.vel[o] * dt; this.pos[o + 1] = Math.max(floorY, this.pos[o + 1] + this.vel[o + 1] * dt); this.pos[o + 2] += this.vel[o + 2] * dt;
      const size = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      this.data[i * 4] = size; this.data[i * 4 + 1] = this.rot0[i] + this.spin[i] * a; this.data[i * 4 + 2] = this.seed[i] + a * 9;
      const c = this.c; let alpha = 1 - k * k; const t = this.tint[i];
      switch (this.shape) {
        case 'smoke': c.setRGB(t, t, t * 1.04, THREE.SRGBColorSpace); alpha = 0.62 * (1 - k) * Math.min(1, a * 6); break;
        case 'sparks': c.setHSL(t, 1, 0.62, THREE.SRGBColorSpace); alpha = 1 - k; break;
        case 'neon': c.setHSL(t, 1, 0.55, THREE.SRGBColorSpace); alpha = (1 - k) * 0.95; break;
        case 'stars': c.setHSL(t, 0.95, 0.7, THREE.SRGBColorSpace); alpha = (1 - k) * (0.55 + 0.45 * Math.sin(a * 18 + this.seed[i])); break;
        case 'rainbow': c.setHSL((t + k * 0.12) % 1, 1, 0.55, THREE.SRGBColorSpace); alpha = 0.95 * (1 - k * k * k); break;
        case 'fire': { const f = Math.min(1, t * 0.35 + k * 1.1); c.setHSL(0.14 - f * 0.12, 1, 0.62 - f * 0.22, THREE.SRGBColorSpace); alpha = (1 - k) * 0.9; break; }
        case 'coins': c.setRGB(1, 1, 1, THREE.SRGBColorSpace); alpha = k < 0.75 ? 1 : (1 - k) / 0.25; break;
        case 'diamonds': c.setHSL(t, 0.9, 0.72, THREE.SRGBColorSpace); alpha = (1 - k) * (0.7 + 0.3 * Math.sin(a * 14 + this.seed[i])); break;
      }
      this.col[i * 4] = c.r; this.col[i * 4 + 1] = c.g; this.col[i * 4 + 2] = c.b; this.col[i * 4 + 3] = Math.max(0, alpha);
    }
    this.alive = alive;
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true; (this.geo.attributes.aData as THREE.BufferAttribute).needsUpdate = true; (this.geo.attributes.aCol as THREE.BufferAttribute).needsUpdate = true;
    return alive > 0;
  }
  clear() { this.cell.fill(0); this.data.fill(0); this.col.fill(0); this.age.fill(0); this.life.fill(0); this.alive = 0; this.acc.clear(); }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
