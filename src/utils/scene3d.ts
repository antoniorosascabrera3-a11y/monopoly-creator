import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { classicBoard, type Config, type GameState, type Tile } from '@engine/index.ts';
import { clone as cloneDeep } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadModel, measure, normalize, unloadModel, type NormSpec } from './gltfLoader';
import { STUDIO_ID, disposeTree, prepareRoom, roomById, type PreparedRoom } from './rooms3d';
import { BOARD_SHIFT, BOARD_TOP_Y, CORNER, HALF, HALF_CLASSIC, SIDE, TILE, houseSlot, setBoardSide, slotFor, tileAt, tileCenter, tileFrame, yawOf } from './board3dLayout';
import { photoFor, tileArt } from './tileArt';
import { VEHICLE_LENGTH, isPremiumPiece, pieceAssignments, vehicleById, type PieceId } from './vehicles3d';
import { buildPremiumPiece, type PremiumPiece } from './premiumPieces';
import { ParticleField, type HueMode, type TrailShape } from './fx3d';
import { tServer, t } from '../lib/i18n';

export type ViewPreset = 'angular' | 'cenital';
export interface SceneStatus { loading: number; failed: string[] }
/** Aspecto personalizado de la ficha de un jugador (cosméticos que tiene equipados). */
export interface TokenLook { hue: HueMode; trail: TrailShape | null }
export interface EffectsOpts { /** false = animaciones reducidas: las fichas premium quedan quietas y no hay estelas. */ animate: boolean; /** false = sin partículas (estelas). */ particles: boolean }
export interface SceneOptions {
  dark: boolean; room: string; follow: boolean; quality?: 'auto' | 'high' | 'low';
  onPick: (tile: number) => void; onStatus: (s: SceneStatus) => void; onContextLost?: () => void;
  /** Se llama cuando dados y fichas terminaron de moverse para esa tirada (clave `rollKey` de sync). */
  onSettled?: (rollKey: string) => void;
  /** El usuario tomó el control de la cámara con el dedo/ratón. */
  onManual?: () => void;
  onRoomInfo?: (info: string[]) => void;
}

const PRESETS: Record<ViewPreset, { dist: number; polar: number; azimuth: number }> = {
  angular: { dist: 2750, polar: THREE.MathUtils.degToRad(50), azimuth: 0 },
  cenital: { dist: 3200, polar: 0.0008, azimuth: 0 },
};
const LOAD_TIMEOUT = 30000;
const FOLLOW = { dist: 1100, polar: THREE.MathUtils.degToRad(52) };
const TILE_FOCUS = { dist: 640, polar: THREE.MathUtils.degToRad(46) };
const STUDIO_LIGHT = { env: 0.55, hemi: 0.55, sun: 1.15 };
const HOP_MS = 115;
const DICE_SIZE = 46;
const DICE_REST: [number, number][] = [[-70, 70], [55, 20]];
/** Cara del dado que mira hacia cada eje del modelo dice.glb (comprobado contra la textura): 1=+Z 2=+X 3=−Y 4=+Y 5=−X 6=−Z */
const FACE_NORMAL: Record<number, THREE.Vector3> = {
  1: new THREE.Vector3(0, 0, 1), 2: new THREE.Vector3(1, 0, 0), 3: new THREE.Vector3(0, -1, 0),
  4: new THREE.Vector3(0, 1, 0), 5: new THREE.Vector3(-1, 0, 0), 6: new THREE.Vector3(0, 0, -1),
};
const HOUSE_SPEC: NormSpec = { rotate: [-Math.PI / 2, 0, 0], fit: { axis: 'x', size: 24 } }; // casa.glb viene con Z hacia arriba
const HOTEL_SPEC: NormSpec = { ...HOUSE_SPEC, scale: 1.32 };

const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const shortest = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const tileSig = (b: Tile[]) => b.map((t) => [t.name, t.type, t.color ?? '', t.price ?? '', t.amount ?? ''].join('|')).join(';');
const CLASSIC_SIG = tileSig(classicBoard());

interface Waypoint { pos: THREE.Vector3; dur: number; arc: number }
interface Token {
  idx: number; group: THREE.Group; holder: THREE.Group; turnRing: THREE.Mesh;
  pos: THREE.Vector3; lift: number; yaw: number; yawTarget: number; scale: number; scaleTarget: number;
  path: Waypoint[]; seg: { from: THREE.Vector3; t0: number; wp: Waypoint } | null;
  placed: boolean; lastTile: number; finalYaw: number; fallback: THREE.Object3D | null;
  /** Pieza elegida y, si es premium, su modelo animado; `look` y `trail` vienen de los cosméticos del jugador. */
  piece: PieceId; fx: PremiumPiece | null; look: HueMode; trail: TrailShape | null; lastX: number; lastZ: number;
  /** Resplandor rojo de administrador (solo visual). */
  glow?: { disc: THREE.Mesh; aura: THREE.Sprite; ring: THREE.Mesh }; glowColor?: string;
}
interface Die { group: THREE.Group; holder: THREE.Group; shadow: THREE.Mesh; anim: DieAnim | null; rest: THREE.Vector3; q: THREE.Quaternion; fallback: THREE.Object3D | null }
interface DieAnim { t0: number; dur: number; from: THREE.Vector3; to: THREE.Vector3; qFinal: THREE.Quaternion; axis: THREE.Vector3; spin: number }
interface Instanced { meshes: THREE.InstancedMesh[]; local: THREE.Matrix4[] }
const freeInstanced = (i: Instanced | null, remove: (m: THREE.Object3D) => void) => {
  if (!i) return;
  for (const m of i.meshes) { remove(m); m.dispose(); if (m.userData.ownGeo) { m.geometry.dispose(); [m.material].flat().forEach((x) => x.dispose()); } }
};

export class GameScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private root = new THREE.Group();
  private boardHolder = new THREE.Group();
  private table: THREE.Mesh;
  private ro: ResizeObserver;
  private raf = 0;
  private disposed = false;
  private owned: { dispose(): void }[] = [];
  private env: THREE.Texture;
  private blobTex: THREE.CanvasTexture;
  private camAnim: { t0: number; dur: number; from: THREE.Spherical; to: THREE.Spherical; target0: THREE.Vector3 } | null = null;
  private last = 0;
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private roomHolder = new THREE.Group();
  private roomId = STUDIO_ID;
  private roomToken = 0;
  private roomFile: string | null = null;
  private roomPrep: PreparedRoom | null = null;
  private overview: ViewPreset = 'angular';
  private autoView = true; // la cámara sigue siendo la de un botón (se reajusta al girar/redimensionar la pantalla)
  private followOn: boolean;
  private manual = false;
  private followTk: Token | null = null;
  private followView = FOLLOW;
  private followHold = false;
  private returnAt = 0;
  private currentKey = '';
  private reportedKey: string | null = null;

  private state: GameState | null = null;
  private cfg: Config | null = null;
  private tokens = new Map<string, Token>();
  private glows = new Map<string, string>();
  private looks = new Map<string, TokenLook>();
  private effects: EffectsOpts = { animate: true, particles: true };
  private fields = new Map<TrailShape, ParticleField>();
  private lastDraw = 0;
  private readonly fxInterval: number;
  private glowTex: THREE.CanvasTexture | null = null;
  private dice: Die[] = [];
  private lastRollKey: string | null = null;
  private holdUntil = 0;
  private boardMode: 'glb' | 'custom' | null = null;
  private boardSig = '';
  private houses: Instanced | null = null;
  private hotels: Instanced | null = null;
  private houseFallback = true;
  private markers: THREE.InstancedMesh;
  private status: SceneStatus = { loading: 0, failed: [] };
  private down: { x: number; y: number; t: number } | null = null;
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_TOP_Y);

  constructor(private mount: HTMLElement, private opts: SceneOptions) {
    const coarse = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: opts.quality !== 'low', powerPreference: 'high-performance' }); // lanza si no hay WebGL
    this.renderer.setPixelRatio(opts.quality === 'low' ? 1 : Math.min(window.devicePixelRatio || 1, opts.quality === 'high' ? 2 : coarse ? 1.5 : 2));
    const canvas = this.renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%;outline:none';
    canvas.setAttribute('aria-label', t('Tablero 3D de Toñopoly'));
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointerup', this.onUp);
    mount.appendChild(canvas);

    this.followOn = opts.follow;
    this.fxInterval = opts.quality === 'low' ? 66 : (coarse && opts.quality !== 'high') ? 40 : 33; // ms entre cuadros cuando solo hay animaciones de adorno
    this.camera = new THREE.PerspectiveCamera(40, 1, 30, 60000);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.12;
    this.controls.enablePan = false; this.controls.minDistance = 380; this.controls.maxDistance = 5200;
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(80);
    this.controls.addEventListener('change', this.requestRender);
    this.controls.addEventListener('start', this.onManual);

    // Iluminación: entorno suave (reflejos de pintura) + sol + hemisférica. Sin sombras dinámicas (se usan sombras "blob").
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose();
    this.scene.environment = this.env; this.scene.environmentIntensity = 0.55;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8899aa, STUDIO_LIGHT.hemi); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, STUDIO_LIGHT.sun); this.sun.position.set(-700, 1400, 900); this.scene.add(this.sun);
    this.scene.add(this.roomHolder);

    const tableMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.table = new THREE.Mesh(new THREE.CircleGeometry(6000, 48), tableMat);
    this.table.rotation.x = -Math.PI / 2; this.table.position.y = -0.6;
    this.scene.add(this.table); this.owned.push(this.table.geometry, tableMat);
    this.setDark(opts.dark);

    this.blobTex = this.makeBlobTexture(); this.owned.push(this.blobTex);
    this.scene.add(this.root); this.root.add(this.boardHolder);

    const markGeo = new THREE.CylinderGeometry(11, 11, 4, 20);
    const markMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 });
    this.markers = new THREE.InstancedMesh(markGeo, markMat, 32); this.markers.count = 0; this.markers.frustumCulled = false;
    this.root.add(this.markers); this.owned.push(markGeo, markMat, this.markers);

    this.createDice();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(mount); this.resize();
    this.setView('angular', false); // después de medir el lienzo, para ajustar la distancia a pantallas verticales
    this.buildFallbackBuildings();
    this.loadBuildings();
    this.setRoom(opts.room);
    this.requestRender();
  }

  /* ───────── API pública ───────── */

  sync(state: GameState, cfg: Config, rollKey: string) {
    if (this.disposed) return;
    this.state = state; this.cfg = cfg; this.currentKey = rollKey;
    this.syncBoard();
    this.syncDice(rollKey);
    this.syncPlayers();
    this.syncBuildings();
    this.syncFx();
    this.requestRender();
  }

  /* ───────── Explosiones (Bazooka) ───────── */
  private fxSeen: number | null = null;
  private bursts: { t0: number; pts: THREE.Points; flash: THREE.Mesh; vel: Float32Array }[] = [];
  private syncFx() {
    const fx = this.state!.fx;
    if (this.fxSeen === null) { this.fxSeen = fx?.id ?? 0; return; } // al abrir/reconectar no se repiten animaciones viejas
    if (!fx || fx.id <= this.fxSeen) return;
    this.fxSeen = fx.id;
    if (fx.kind === 'use' && fx.special === 'bazooka') {
      const tiles = [...new Set(fx.tiles ?? [])];
      // sin casas destruidas igual se ve el impacto en las fichas de los rivales
      const spots = tiles.length ? tiles.map((i) => tileCenter(i)) : fx.targets.map((id) => this.tokens.get(id)?.pos).filter(Boolean).map((v) => ({ x: v!.x, z: v!.z }));
      spots.forEach((c, k) => this.burst(c.x, c.z, k * 180));
    }
  }
  private burst(x: number, z: number, delay: number) {
    const N = 60; const g = new THREE.BufferGeometry(); const pos = new Float32Array(N * 3); const vel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const a = Math.random() * Math.PI * 2, u = Math.random(), sp = 90 + Math.random() * 260; vel[i * 3] = Math.cos(a) * sp * (1 - u * 0.4); vel[i * 3 + 1] = 120 + Math.random() * 300 * u; vel[i * 3 + 2] = Math.sin(a) * sp * (1 - u * 0.4); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffa21f, size: 16, transparent: true, depthWrite: false, sizeAttenuation: true })); pts.frustumCulled = false; pts.position.set(x, BOARD_TOP_Y + 10, z); pts.visible = false;
    const flash = new THREE.Mesh(new THREE.SphereGeometry(40, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 0 })); flash.position.copy(pts.position); flash.visible = false;
    this.own(pts); this.own(flash); this.scene.add(pts, flash);
    this.bursts.push({ t0: performance.now() + delay, pts, flash, vel });
  }
  private updateBursts(now: number) {
    let busy = false;
    this.bursts = this.bursts.filter((b) => {
      const k = (now - b.t0) / 1100;
      if (k < 0) { busy = true; return true; }
      if (k >= 1) { this.scene.remove(b.pts, b.flash); b.pts.geometry.dispose(); (b.pts.material as THREE.Material).dispose(); b.flash.geometry.dispose(); (b.flash.material as THREE.Material).dispose(); return false; }
      b.pts.visible = b.flash.visible = true; const t = k * 1.1;
      const p = b.pts.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { p.setXYZ(i, b.vel[i * 3] * t, b.vel[i * 3 + 1] * t - 520 * t * t, b.vel[i * 3 + 2] * t); }
      p.needsUpdate = true; (b.pts.material as THREE.PointsMaterial).opacity = 1 - k; (b.pts.material as THREE.PointsMaterial).color.setHSL(0.1 - k * 0.08, 1, 0.55);
      b.flash.scale.setScalar(1 + k * 3.2); (b.flash.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - k * 1.6);
      busy = true; return true;
    });
    return busy;
  }

  setView(p: ViewPreset, animate = true) {
    this.overview = p; this.autoView = true; this.manual = false; this.followTk = null; this.followHold = false; this.returnAt = 0;
    const to = { ...PRESETS[p], dist: this.fitDist(PRESETS[p].dist * (HALF / HALF_CLASSIC)) };
    const from = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    this.camAnim = { t0: performance.now(), dur: animate ? 650 : 0, from, to: new THREE.Spherical(to.dist, to.polar, to.azimuth), target0: this.controls.target.clone() };
    this.requestRender();
  }

  private dark = false;
  /** Aleja la cámara lo necesario para que el ancho del tablero quepa en pantallas verticales (celulares). */
  private fitDist(d: number) {
    const a = Math.max(0.3, Math.min(this.camera.aspect || 1, 10));
    const needW = (2 * HALF * 1.12) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * a);
    return Math.max(d, needW);
  }
  setDark(dark: boolean) {
    this.dark = dark;
    (this.table.material as THREE.MeshBasicMaterial).color.set(dark ? '#0f1d17' : '#d9e3de');
    if (!this.roomPrep) this.scene.background = new THREE.Color(dark ? '#0b1511' : '#e9efec');
    this.requestRender();
  }

  /* ───────── Habitaciones ───────── */

  /** Cambia de escenario: 'studio' (ligero, por defecto de respaldo) o el id de una habitación (ver rooms3d.ts). */
  setRoom(id: string) {
    if (this.disposed) return;
    const def = id === STUDIO_ID ? null : roomById(id);
    const next = def ? def.id : STUDIO_ID;
    if (next === this.roomId && (!def || this.roomPrep)) return;
    const token = ++this.roomToken;
    this.clearRoom(false);
    this.roomId = next; this.applyLook(null);
    if (!def) return;
    this.load(def.file).then((tpl) => {
      if (this.disposed || token !== this.roomToken) { if (tpl) unloadModel(def.file); return; }
      if (!tpl) return;
      try {
        const room = cloneDeep(tpl); const prep = prepareRoom(room, def, 1500);
        this.roomHolder.add(prep.group); this.roomPrep = prep; this.roomFile = def.file; this.applyLook(def);
        this.opts.onRoomInfo?.(prep.report);
      } catch {
        this.status = { ...this.status, failed: [...this.status.failed, def.file] }; this.opts.onStatus(this.status); this.requestRender();
      }
    });
  }
  private applyLook(def: ReturnType<typeof roomById>) {
    this.table.visible = !def;
    this.scene.background = new THREE.Color(def ? def.background ?? '#d8dde0' : this.dark ? '#0b1511' : '#e9efec');
    this.scene.environmentIntensity = def?.env ?? STUDIO_LIGHT.env; this.hemi.intensity = def?.hemi ?? STUDIO_LIGHT.hemi; this.sun.intensity = def?.sun ?? STUDIO_LIGHT.sun;
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(def?.maxPolarDeg ?? 80);
    this.requestRender();
  }
  private clearRoom(final: boolean) {
    const p = this.roomPrep; if (!p) return;
    this.roomHolder.remove(p.group); disposeTree(p.group); if (this.roomFile) unloadModel(this.roomFile);
    this.roomPrep = null; this.roomFile = null; if (!final) this.requestRender();
  }
  /** Mantiene la cámara dentro de la habitación (sin atravesar paredes ni techo). */
  private clampCamera() {
    const b = this.roomPrep?.camBox; if (!b) return;
    const p = this.camera.position; const x = THREE.MathUtils.clamp(p.x, b.min.x, b.max.x), y = THREE.MathUtils.clamp(p.y, b.min.y, b.max.y), z = THREE.MathUtils.clamp(p.z, b.min.z, b.max.z);
    if (x !== p.x || y !== p.y || z !== p.z) { p.set(x, y, z); this.camera.lookAt(this.controls.target); }
  }

  /* ───────── Cámara que sigue la ficha ───────── */

  /** Cosméticos de cada jugador (matiz RGB de su ficha y estela). */
  setLooks(m: Record<string, TokenLook>) {
    this.looks = new Map(Object.entries(m));
    for (const [id, tk] of this.tokens) this.applyTokenLook(id, tk);
    this.requestRender();
  }
  setEffects(e: EffectsOpts) {
    this.effects = e;
    for (const tk of this.tokens.values()) tk.fx?.setAnimated(e.animate);
    if (!e.particles || !e.animate) for (const f of this.fields.values()) f.clear();
    this.requestRender();
  }
  private applyTokenLook(id: string, tk: Token) {
    const l = this.looks.get(id); tk.look = l?.hue ?? 'cycle'; tk.trail = l?.trail ?? null; tk.fx?.setLook(tk.look);
  }
  /** Jugadores con rol de administrador: su ficha lleva un resplandor rojo pulsante. */
  setGlows(m: Record<string, string>) { this.glows = new Map(Object.entries(m)); this.applyGlows(); this.requestRender(); }
  private applyGlows() {
    for (const [id, tk] of this.tokens) {
      const want = this.glows.has(id); const col = this.glows.get(id) ?? '#ff2020';
      if (want && tk.glow && tk.glowColor !== col) { (tk.glow.disc.material as THREE.MeshBasicMaterial).color.set(col); (tk.glow.ring.material as THREE.MeshBasicMaterial).color.set(col); (tk.glow.aura.material as THREE.SpriteMaterial).color.set(col); tk.glowColor = col; }
      if (want && !tk.glow) {
        if (!this.glowTex) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); this.glowTex = new THREE.CanvasTexture(c); this.owned.push(this.glowTex); }
        const dm = new THREE.MeshBasicMaterial({ color: col, map: this.glowTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 });
        const disc = new THREE.Mesh(new THREE.CircleGeometry(84, 32), dm); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.6; disc.renderOrder = 3;
        const sm = new THREE.SpriteMaterial({ color: col, map: this.glowTex, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, opacity: 0.55 });
        const aura = new THREE.Sprite(sm); aura.scale.set(120, 120, 1); aura.position.y = 26; aura.renderOrder = 4;
        const ring = this.ringMesh(col, 47, 53, 0.9, 0.9); (ring.material as THREE.MeshBasicMaterial).toneMapped = false; ring.renderOrder = 5;
        tk.group.add(disc, aura, ring); tk.glow = { disc, aura, ring }; tk.glowColor = col;
      } else if (!want && tk.glow) {
        tk.group.remove(tk.glow.disc, tk.glow.aura, tk.glow.ring); tk.glow.ring.geometry.dispose(); (tk.glow.ring.material as THREE.Material).dispose(); tk.glow.disc.geometry.dispose(); (tk.glow.disc.material as THREE.Material).dispose(); tk.glow.aura.material.dispose(); tk.glow = undefined; tk.glowColor = undefined;
      }
    }
  }
  setFollow(on: boolean) { this.followOn = on; if (!on && !this.followHold) { this.followTk = null; this.returnAt = 0; } this.requestRender(); }
  /** Enfoca la ficha de un jugador y se queda ahí hasta que el usuario elija otra vista o tome el control. */
  focusPlayer(id: string) {
    const tk = this.tokens.get(id); if (!tk) return;
    this.followView = FOLLOW; this.followTk = tk; this.followHold = true; this.manual = false; this.camAnim = null; this.returnAt = 0; this.requestRender();
  }
  /** Acerca la cámara a una casilla (para ver cómo quedan las casas al construir) y se queda ahí hasta `releaseFocus`. */
  focusTile(i: number) {
    const c = tileCenter(i); const v = new THREE.Vector3(c.x, BOARD_TOP_Y, c.z);
    // el panel de construcción tapa la parte baja de la pantalla: se mira un poco hacia el lado de la cámara para que la casilla quede arriba
    const toCam = this.camera.position.clone().sub(this.controls.target).setY(0); if (toCam.lengthSq() > 1) v.addScaledVector(toCam.normalize(), 150);
    this.followView = TILE_FOCUS; this.followTk = { pos: v } as unknown as Token; this.followHold = true; this.manual = false; this.camAnim = null; this.returnAt = 0; this.requestRender();
  }
  releaseFocus() { this.followView = FOLLOW; this.followTk = null; this.followHold = false; this.setView(this.overview); }
  private onManual = () => { this.manual = true; this.autoView = false; this.camAnim = null; this.followTk = null; this.followHold = false; this.returnAt = 0; this.opts.onManual?.(); };
  private movingToken(now: number): Token | null {
    for (const tk of this.tokens.values()) if (tk.group.visible && (tk.seg || (tk.path.length && now >= this.holdUntil))) return tk;
    return null;
  }
  private updateFollow(now: number, dt: number): boolean {
    if (this.manual) return false;
    const mv = this.followOn ? this.movingToken(now) : null;
    if (mv) { this.followView = FOLLOW; this.followTk = mv; this.followHold = false; this.returnAt = 0; this.camAnim = null; }
    const tk = this.followTk; if (!tk) return false;
    const k = 1 - Math.exp(-dt * 4.5);
    const off = this.camera.position.clone().sub(this.controls.target); const sph = new THREE.Spherical().setFromVector3(off);
    const want = new THREE.Vector3(tk.pos.x, BOARD_TOP_Y + 12, tk.pos.z);
    this.controls.target.lerp(want, k);
    const fv = this.followView; sph.radius += (fv.dist - sph.radius) * k; sph.phi += (fv.polar - sph.phi) * k; sph.makeSafe();
    this.camera.position.copy(this.controls.target).add(new THREE.Vector3().setFromSpherical(sph)); this.camera.lookAt(this.controls.target);
    if (mv) return true;
    if (this.followHold) return this.controls.target.distanceTo(want) > 2 || Math.abs(sph.radius - fv.dist) > 6; // enfoque manual: se queda ahí
    if (!this.returnAt) this.returnAt = now + 1000; // terminó el recorrido: breve pausa y vuelve a la vista general
    if (now >= this.returnAt) { this.setView(this.overview); }
    return true;
  }
  private reportSettled() {
    if (this.reportedKey === this.currentKey || !this.state) return;
    this.reportedKey = this.currentKey; this.opts.onSettled?.(this.currentKey);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true; cancelAnimationFrame(this.raf); this.ro.disconnect();
    const c = this.renderer.domElement;
    c.removeEventListener('webglcontextlost', this.onLost); c.removeEventListener('webglcontextrestored', this.onRestored);
    c.removeEventListener('pointerdown', this.onDown); c.removeEventListener('pointerup', this.onUp);
    this.controls.removeEventListener('change', this.requestRender); this.controls.removeEventListener('start', this.onManual); this.controls.dispose();
    this.clearRoom(true);
    this.scene.traverse((o) => { // recursos propios (los de los .glb en caché se liberan con el contexto de WebGL)
      const m = o as THREE.Mesh; if (m.userData?.own) { m.geometry?.dispose(); const mats = Array.isArray(m.material) ? m.material : [m.material]; mats.forEach((x) => { (x as THREE.MeshBasicMaterial | undefined)?.map?.dispose(); x?.dispose(); }); }
    });
    freeInstanced(this.houses, () => {}); freeInstanced(this.hotels, () => {});
    for (const tk of this.tokens.values()) tk.fx?.dispose();
    for (const f of this.fields.values()) f.dispose();
    for (const o of this.owned) o.dispose();
    this.env.dispose(); this.scene.clear();
    this.renderer.dispose(); this.renderer.forceContextLoss();
    c.remove();
  }

  /* ───────── Bucle (solo dibuja cuando hay algo que mover) ───────── */

  /** true = el cuadro anterior solo se dibujó por el adorno de las fichas premium (se puede espaciar). */
  private ambientOnly = false;
  private requestRender = () => { this.ambientOnly = false; if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(this.frame); };

  /** ¿Hay algo que se anima solo (fichas premium visibles)? Entonces se dibuja de forma continua, pero con un límite de cuadros para no gastar batería. */
  private hasAmbient() {
    if (!this.effects.animate) return false;
    for (const tk of this.tokens.values()) if (tk.fx && tk.group.visible) return true;
    return false;
  }
  private frame = (now: number) => {
    this.raf = 0; if (this.disposed) return;
    // Si lo único que se mueve es el adorno de las fichas premium, se salta el cuadro hasta que toque (30 fps; 15 en calidad baja)
    if (this.lastDraw && now - this.lastDraw < this.fxInterval - 2 && this.ambientOnly) { this.raf = requestAnimationFrame(this.frame); return; }
    const dt = Math.min(0.05, Math.max(0.001, (now - (this.last || now - 16)) / 1000)); this.last = now; this.lastDraw = now;
    const tokBusy = this.updateTokens(now, dt), diceBusy = this.updateDice(now);
    let busy = tokBusy || diceBusy || now < this.holdUntil;
    busy = this.updateBursts(now) || busy;
    busy = this.updateCamera(now) || busy;
    busy = this.updateFollow(now, dt) || busy;
    busy = this.updateTrails(dt) || busy;
    const ambient = this.hasAmbient();
    this.controls.update(); this.clampCamera();
    this.renderer.render(this.scene, this.camera);
    if (!tokBusy && !diceBusy && now >= this.holdUntil) this.reportSettled();
    if (busy || ambient) { if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(this.frame); this.ambientOnly = !busy; } else { this.last = 0; this.lastDraw = 0; this.ambientOnly = false; }
  };

  private resize() {
    const w = Math.max(1, this.mount.clientWidth), h = Math.max(1, this.mount.clientHeight);
    const changed = Math.abs(this.camera.aspect - w / h) > 0.05;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (changed && this.autoView && !this.followTk) this.setView(this.overview, false);
    this.requestRender();
  }
  private onLost = (e: Event) => { e.preventDefault(); this.opts.onContextLost?.(); };
  private onRestored = () => this.requestRender();

  private updateCamera(now: number) {
    const a = this.camAnim; if (!a) return false;
    const k = a.dur <= 0 ? 1 : Math.min(1, (now - a.t0) / a.dur), e = ease(k);
    const s = new THREE.Spherical(
      THREE.MathUtils.lerp(a.from.radius, a.to.radius, e), THREE.MathUtils.lerp(a.from.phi, Math.max(0.0008, a.to.phi), e),
      a.from.theta + shortest(a.to.theta - a.from.theta) * e);
    this.controls.target.lerpVectors(a.target0, new THREE.Vector3(0, 0, 0), e);
    this.camera.position.setFromSpherical(s).add(this.controls.target); this.camera.lookAt(this.controls.target);
    if (k >= 1) this.camAnim = null;
    return k < 1;
  }

  /* ───────── Selección de casillas con toque/clic ───────── */

  private onDown = (e: PointerEvent) => { this.down = { x: e.clientX, y: e.clientY, t: performance.now() }; };
  private onUp = (e: PointerEvent) => {
    const d = this.down; this.down = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 600) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const p = this.ray.ray.intersectPlane(this.plane, new THREE.Vector3());
    if (!p) return;
    const t = tileAt(p.x, p.z); if (t >= 0) this.opts.onPick(t);
  };

  /* ───────── Carga de modelos con respaldo ───────── */

  private track<T>(name: string, p: Promise<T>): Promise<T | null> {
    this.status = { ...this.status, loading: this.status.loading + 1 }; this.opts.onStatus(this.status);
    return p.then((v) => v, () => { if (!this.disposed) this.status = { ...this.status, failed: [...this.status.failed, name] }; return null; })
      .finally(() => { if (this.disposed) return; this.status = { ...this.status, loading: this.status.loading - 1 }; this.opts.onStatus(this.status); this.requestRender(); }) as Promise<T | null>;
  }
  private load(name: string) { return this.track(name, loadModel(name, { timeoutMs: LOAD_TIMEOUT })); }

  private own<T extends THREE.Object3D>(o: T): T { o.traverse((c) => { c.userData.own = true; }); return o; }

  /* ───────── Tablero ───────── */

  private syncBoard() {
    const cfg = this.cfg!; const sig = tileSig(cfg.board);
    const side = cfg.board.length / 4; if (side !== SIDE) { setBoardSide(side); this.boardSig = ''; this.setView(this.overview, false); }
    const mode = sig === CLASSIC_SIG ? 'glb' : 'custom';
    if (mode === this.boardMode && (mode === 'glb' || sig === this.boardSig)) return;
    this.boardMode = mode; this.boardSig = sig;
    this.clearHolder(this.boardHolder);
    // mientras llega el modelo (o si el tablero está personalizado) se muestra el tablero dibujado a partir de la configuración
    const custom = this.own(this.makeCustomBoard(cfg)); this.boardHolder.add(custom);
    if (mode === 'glb') {
      this.load('board').then((tpl) => {
        if (!tpl || this.disposed || this.boardMode !== 'glb') return;
        const b = normalizeBoard(tpl);
        this.clearHolder(this.boardHolder); this.boardHolder.add(b); this.requestRender();
      });
    }
  }
  private clearHolder(h: THREE.Group) {
    for (const c of [...h.children]) { h.remove(c); c.traverse((o) => { const m = o as THREE.Mesh; if (m.userData?.own) { m.geometry?.dispose(); const mats = Array.isArray(m.material) ? m.material : [m.material]; mats.forEach((x) => { (x as THREE.MeshStandardMaterial | undefined)?.map?.dispose(); x?.dispose(); }); } }); }
  }

  private photoTimer = 0;
  private redrawBoardSoon = () => { clearTimeout(this.photoTimer); this.photoTimer = window.setTimeout(() => { if (this.disposed || this.boardMode !== 'custom') return; this.boardSig = ''; this.syncBoard(); this.requestRender(); }, 120); };

  private makeCustomBoard(cfg: Config): THREE.Group {
    const coarse = matchMedia('(pointer: coarse)').matches;
    const N = coarse ? 1536 : 2048, k = N / (2 * HALF);
    const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d')!;
    // paleta suave: fieltro verde oscuro y casillas crema (nada de blanco puro, que deslumbra con la luz de la habitación)
    const bg = g.createRadialGradient(N / 2, N / 2, N * 0.1, N / 2, N / 2, N * 0.75); bg.addColorStop(0, '#3d7a5c'); bg.addColorStop(1, '#244a39');
    g.fillStyle = bg; g.fillRect(0, 0, N, N);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const CARD = '#e6dcc0', CARD_CORNER = '#d6cba9', INK = '#1d2a24', LINE = '#16211c';
    cfg.board.forEach((t, i) => {
      const f = tileFrame(i); const horiz = Math.abs(f.t.x) > 0; // fila superior/inferior: ancho en X
      const w = (f.corner ? CORNER : horiz ? TILE : CORNER) * k, h = (f.corner ? CORNER : horiz ? CORNER : TILE) * k;
      const x = (f.c.x + HALF) * k - w / 2, y = (f.c.z + HALF) * k - h / 2;
      g.fillStyle = f.corner ? CARD_CORNER : CARD; g.fillRect(x, y, w, h); g.strokeStyle = LINE; g.lineWidth = Math.max(3, N / 560); g.strokeRect(x, y, w, h);
      // franja de color hacia el centro del tablero (más gruesa que antes)
      const band = (t.type === 'property' && t.color ? 41 : 0) * k;
      const bx = horiz ? x : f.n.x > 0 ? x + w - band : x, by = horiz ? (f.n.z > 0 ? y + h - band : y) : y, bw = horiz ? w : band, bh = horiz ? band : h;
      if (band) { g.fillStyle = t.color!; g.fillRect(bx, by, bw, bh); g.strokeRect(bx, by, bw, bh); }
      // zona útil de la casilla (sin la franja)
      const ux = horiz ? x : f.n.x > 0 ? x : x + band, uy = horiz ? (f.n.z > 0 ? y : y + band) : y, uw = horiz ? w : w - band, uh = horiz ? h - band : h;
      const cx = ux + uw / 2, cy = uy + uh / 2;
      const label = tServer(t.name); // el texto se traduce; la foto y el emoji siguen buscándose por el nombre original
      const photo = t.type === 'property' || t.type === 'station' || t.type === 'utility' ? photoFor(t.name, this.redrawBoardSoon) : null;
      let fs = (f.corner ? 26 : 24) * k;
      g.font = `800 ${fs}px system-ui, "Segoe UI", sans-serif`; g.fillStyle = INK;
      const longest = Math.max(...label.split(/[\s/]+/).map((wd) => g.measureText(wd).width), 1); // una palabra larga no debe salirse de la casilla
      if (longest > uw * 0.92) { fs *= (uw * 0.92) / longest; g.font = `800 ${fs}px system-ui, "Segoe UI", sans-serif`; }
      fs = Math.min(fs, uh * 0.17); g.font = `800 ${fs}px system-ui, "Segoe UI", sans-serif`;
      for (let guard = 0; guard < 8 && countLines(g, label, uw * 0.94) > 2; guard++) { fs *= 0.9; g.font = `800 ${fs}px system-ui, "Segoe UI", sans-serif`; } // máximo 2 renglones
      if (photo) { // foto del lugar, recortada para llenar la parte superior de la casilla
        const ph = uh * 0.5, pw = uw * 0.92, px = cx - pw / 2, py = uy + uh * 0.05; const sc = Math.max(pw / photo.width, ph / photo.height);
        g.save(); g.beginPath(); g.rect(px, py, pw, ph); g.clip(); g.drawImage(photo, cx - (photo.width * sc) / 2, py + ph / 2 - (photo.height * sc) / 2, photo.width * sc, photo.height * sc); g.restore(); g.strokeRect(px, py, pw, ph);
        wrapText(g, label, cx, py + ph + fs * 1.5, uw * 0.94, fs * 1.08);
      } else {
        // emoji arriba, precio abajo y el nombre (1 o 2 renglones) centrado en el hueco que queda entre los dos: en las casillas de los lados
        // (más bajas que anchas) el nombre de 2 renglones antes se encimaba con el precio.
        const em = Math.min(uw * 0.42, uh * 0.32), ecy = uy + uh * 0.05 + em / 2; g.font = `${em}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
        g.fillText(tileArt(t.name, t.type), cx, ecy);
        const top = ecy + em * 0.52, bottom = uy + uh - ((t.price ?? t.amount) ? fs * 1.45 : fs * 0.3);
        g.font = `800 ${fs}px system-ui, "Segoe UI", sans-serif`;
        const need = countLines(g, label, uw * 0.94) * 1.08 * fs;
        if (need > bottom - top) { fs *= Math.max(0.6, (bottom - top) / need); g.font = `800 ${fs}px system-ui, "Segoe UI", sans-serif`; }
        wrapText(g, label, cx, (top + bottom) / 2, uw * 0.94, fs * 1.08);
      }
      const price = t.price ?? t.amount; if (price) { g.fillStyle = '#3d4b44'; g.font = `700 ${fs * 0.95}px system-ui, sans-serif`; g.fillText(`$${price}`, cx, uy + uh - fs * 0.9); }
    });
    g.fillStyle = '#b3122a'; g.save(); g.translate(N / 2, N / 2); g.rotate(-0.42); g.fillRect(-N * 0.27, -N * 0.065, N * 0.54, N * 0.13);
    g.strokeStyle = '#f2c94c'; g.lineWidth = N / 260; g.strokeRect(-N * 0.27, -N * 0.065, N * 0.54, N * 0.13);
    g.fillStyle = '#f4ead0'; g.font = `800 ${N * 0.064}px Georgia, serif`; g.fillText('TOÑOPOLY', 0, 0); g.restore();
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const group = new THREE.Group();
    const top = new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF, 2 * HALF), new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, color: 0xd2d2cc }));
    top.rotation.x = -Math.PI / 2; top.position.y = BOARD_TOP_Y;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(2 * HALF + 40, BOARD_TOP_Y - 0.1, 2 * HALF + 40), new THREE.MeshStandardMaterial({ color: 0x14231c, roughness: 0.8 }));
    slab.position.y = (BOARD_TOP_Y - 0.1) / 2 + 0.05;
    group.add(top, slab); return group;
  }

  /* ───────── Fichas ───────── */

  private makeBlob(radius: number) {
    const mat = new THREE.MeshBasicMaterial({ map: this.blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 24), mat); m.rotation.x = -Math.PI / 2; m.position.y = 0.25; m.renderOrder = 1;
    return m;
  }
  private makeBlobTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  }
  private ringMesh(color: THREE.ColorRepresentation, r0: number, r1: number, y: number, opacity = 1) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 });
    const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 40), mat); m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 2; return m;
  }
  /** Coche sencillo del color del jugador, usado mientras llega el .glb o si falla la carga. */
  private makeFallbackCar(color: THREE.ColorRepresentation) {
    const g = new THREE.Group(); const body = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.2 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.7 }); const glass = new THREE.MeshStandardMaterial({ color: 0xcfe8f5, roughness: 0.2 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(VEHICLE_LENGTH, 12, 30), body); b.position.y = 12;
    const c = new THREE.Mesh(new THREE.BoxGeometry(34, 11, 25), glass); c.position.set(-3, 23.5, 0);
    g.add(b, c);
    for (const [x, z] of [[-23, 15], [23, 15], [-23, -15], [23, -15]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 5, 14), dark); w.rotation.x = Math.PI / 2; w.position.set(x, 7, z); g.add(w); }
    return this.own(g);
  }

  private createToken(id: string, idx: number, color: string, piece: PieceId): Token {
    const group = new THREE.Group(); const holder = new THREE.Group(); group.add(holder);
    const shadow = this.makeBlob(52); shadow.userData.own = false; group.add(shadow); this.owned.push(shadow.geometry, shadow.material as THREE.Material);
    const ring = this.ringMesh(color, 33, 37.5, 0.45); group.add(ring); this.owned.push(ring.geometry, ring.material as THREE.Material);
    const turnRing = this.ringMesh(0xffffff, 40.5, 44.5, 0.5, 0.95); turnRing.visible = false; group.add(turnRing); this.owned.push(turnRing.geometry, turnRing.material as THREE.Material);
    this.root.add(group);
    const tk: Token = { idx, group, holder, turnRing, pos: new THREE.Vector3(), lift: 0, yaw: 0, yawTarget: 0, scale: 1, scaleTarget: 1, path: [], seg: null, placed: false, lastTile: 0, finalYaw: 0, fallback: null, piece, fx: null, look: 'cycle', trail: null, lastX: 0, lastZ: 0 };
    this.tokens.set(id, tk); this.applyGlows(); this.applyTokenLook(id, tk);
    this.buildModel(tk, color);
    return tk;
  }
  /** Pone el modelo de la ficha: las premium se construyen por código al instante; las gratuitas cargan su .glb (con un coche simple mientras tanto). */
  private buildModel(tk: Token, color: string) {
    const holder = tk.holder;
    if (isPremiumPiece(tk.piece)) {
      const fx = buildPremiumPiece(tk.piece, tk.look, this.effects.animate); tk.fx = fx; holder.add(fx.root); return;
    }
    const fallback = this.makeFallbackCar(color); holder.add(fallback); tk.fallback = fallback;
    const v = vehicleById(tk.piece);
    this.load(v.id).then((tpl) => {
      if (!tpl || this.disposed || tk.piece !== v.id) return;
      const m = normalize(tpl, { yaw: v.yaw, fit: v.fit, trim: v.trim });
      if (tk.fallback) { holder.remove(tk.fallback); tk.fallback.traverse((o) => { const x = o as THREE.Mesh; if (x.isMesh) { x.geometry.dispose(); (x.material as THREE.Material).dispose(); } }); tk.fallback = null; }
      holder.add(m); this.requestRender();
    });
  }
  /** Cambia la pieza de una ficha ya creada (por ejemplo si el servidor reasignó una repetida). */
  private swapPiece(tk: Token, piece: PieceId, color: string) {
    tk.piece = piece;
    for (const c of [...tk.holder.children]) tk.holder.remove(c);
    if (tk.fx) { tk.fx.dispose(); tk.fx = null; }
    tk.fallback = null;
    this.buildModel(tk, color); this.requestRender();
  }

  private syncPlayers() {
    const s = this.state!;
    const groups = new Map<string, string[]>();
    const jt = SIDE; const keyOf = (p: GameState['players'][number]) => (p.pos === jt ? `${jt}:${p.inJail ? 1 : 0}` : String(p.pos));
    for (const p of s.players) if (!p.bankrupt) { const k = keyOf(p); const l = groups.get(k); if (l) l.push(p.id); else groups.set(k, [p.id]); }
    const pieces = pieceAssignments(s.players);
    s.players.forEach((p, idx) => {
      const tk = this.tokens.get(p.id) ?? this.createToken(p.id, idx, p.color, pieces.get(p.id)!);
      if (tk.piece !== pieces.get(p.id)) this.swapPiece(tk, pieces.get(p.id)!, p.color);
      tk.group.visible = !p.bankrupt; if (p.bankrupt) return;
      const list = groups.get(keyOf(p))!; const slot = slotFor(p.pos, list.indexOf(p.id), list.length, { jail: p.inJail });
      const fin = new THREE.Vector3(slot.pos.x, 0, slot.pos.z);
      tk.finalYaw = yawOf(slot.heading.x, slot.heading.z); tk.scaleTarget = slot.scale;
      tk.turnRing.visible = idx === s.turn && s.phase !== 'over';
      if (!tk.placed) { tk.placed = true; tk.pos.copy(fin); tk.yaw = tk.yawTarget = tk.finalYaw; tk.scale = tk.scaleTarget; tk.lastTile = p.pos; return; }
      if (tk.lastTile !== p.pos) {
        const NB = 4 * SIDE; const d = (p.pos - tk.lastTile + NB) % NB;
        const mv = s.move;
        if (mv && mv.pl === p.id && mv.from === tk.lastTile && mv.to === p.pos && mv.steps >= 1 && mv.steps <= 24) {
          // movimiento conocido por el servidor (también hacia atrás con Antidado y hasta 24 pasos con Paso Doble)
          for (let k = 1; k < mv.steps; k++) tk.path.push({ pos: slotVec((((tk.lastTile + mv.dir * k) % NB) + NB) % NB), dur: HOP_MS, arc: 14 });
          tk.path.push({ pos: fin, dur: HOP_MS, arc: 14 });
        } else if (d >= 1 && d <= 12) {
          for (let k = 1; k < d; k++) tk.path.push({ pos: slotVec((tk.lastTile + k) % NB), dur: HOP_MS, arc: 14 });
          tk.path.push({ pos: fin, dur: HOP_MS, arc: 14 });
        } else tk.path.push({ pos: fin, dur: 450, arc: 90 }); // salto (cárcel, carta…)
        tk.lastTile = p.pos; tk.yawTarget = tk.yaw;
      } else if (tk.path.length) tk.path[tk.path.length - 1].pos.copy(fin);
      else if (tk.seg) tk.seg.wp.pos.copy(fin);
      else if (tk.pos.distanceTo(fin) > 1) tk.path.push({ pos: fin, dur: 260, arc: 0 }); // se reacomoda al llegar otro jugador
    });
  }

  private updateTokens(now: number, dt: number) {
    let busy = false;
    for (const [id, tk] of this.tokens) {
      if (!tk.group.visible) continue;
      const wasSeg = !!tk.seg; let landed = false;
      if (tk.glow) { const k = 0.65 + 0.35 * Math.sin(now / 320); (tk.glow.disc.material as THREE.MeshBasicMaterial).opacity = k; tk.glow.aura.material.opacity = 0.3 + 0.3 * k; tk.glow.disc.scale.setScalar(0.92 + 0.12 * k); (tk.glow.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.5 * k; tk.glow.ring.scale.setScalar(0.95 + 0.1 * k); busy = true; }
      if (!tk.seg && tk.path.length && now >= this.holdUntil) {
        const wp = tk.path.shift()!; tk.seg = { from: tk.pos.clone(), t0: now, wp };
        const dx = wp.pos.x - tk.pos.x, dz = wp.pos.z - tk.pos.z; if (Math.hypot(dx, dz) > 8) tk.yawTarget = yawOf(dx, dz);
      }
      if (!tk.seg && !tk.path.length) tk.yawTarget = tk.finalYaw;
      if (tk.seg) {
        const k = Math.min(1, (now - tk.seg.t0) / tk.seg.wp.dur);
        tk.pos.lerpVectors(tk.seg.from, tk.seg.wp.pos, ease(k)); tk.lift = Math.sin(Math.PI * k) * tk.seg.wp.arc;
        if (k >= 1) { tk.pos.copy(tk.seg.wp.pos); tk.seg = null; tk.lift = 0; landed = !tk.path.length; }
        busy = true;
      } else if (tk.path.length) busy = true; // esperando a que termine el dado
      const dy = shortest(tk.yawTarget - tk.yaw);
      if (Math.abs(dy) > 0.002) { tk.yaw += dy * Math.min(1, dt * 14); busy = true; } else tk.yaw = tk.yawTarget;
      const ds = tk.scaleTarget - tk.scale; if (Math.abs(ds) > 0.002) { tk.scale += ds * Math.min(1, dt * 10); busy = true; } else tk.scale = tk.scaleTarget;
      tk.group.position.set(tk.pos.x, BOARD_TOP_Y, tk.pos.z); tk.group.rotation.y = tk.yaw; tk.group.scale.setScalar(tk.scale);
      tk.holder.position.y = tk.lift; // el salto solo levanta la ficha; anillo y sombra se quedan en el tablero
      if (tk.fx) tk.fx.update(now / 1000, dt); // las fichas premium se animan solas (el bucle las dibuja de forma continua, con límite de cuadros: ver `frame`)
      this.emitTrail(id, tk, wasSeg, landed, now);
    }
    return busy;
  }

  /* ───────── Estelas ───────── */

  private fieldFor(kind: TrailShape) {
    let f = this.fields.get(kind);
    if (!f) { f = new ParticleField(kind); this.fields.set(kind, f); this.root.add(f.points); }
    return f;
  }
  private emitTrail(id: string, tk: Token, wasSeg: boolean, landed: boolean, now: number) {
    const moved = Math.hypot(tk.pos.x - tk.lastX, tk.pos.z - tk.lastZ); tk.lastX = tk.pos.x; tk.lastZ = tk.pos.z;
    if (!tk.trail || !this.effects.animate || !this.effects.particles) return;
    const f = this.fieldFor(tk.trail); const y = BOARD_TOP_Y + 7 + tk.lift * 0.6; const hueT = (now / 1000) * 0.11;
    if (wasSeg && moved > 0.01) f.move(id, tk.pos.x, y, tk.pos.z, moved, hueT);
    if (landed) f.land(tk.pos.x, BOARD_TOP_Y + 6, tk.pos.z, hueT);
  }
  private updateTrails(dt: number) {
    let busy = false;
    if (!this.fields.size) return false;
    const h = this.renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    for (const f of this.fields.values()) { f.setScale(h, this.camera.fov); if (f.update(dt, BOARD_TOP_Y + 1)) busy = true; }
    return busy;
  }

  /* ───────── Dados ───────── */

  private makeFallbackDie() {
    const face = (n: number) => {
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
      g.fillStyle = n === 1 ? '#c8102e' : '#10202e'; const P = [[], [[64, 64]], [[34, 34], [94, 94]], [[34, 34], [64, 64], [94, 94]], [[34, 34], [94, 34], [34, 94], [94, 94]], [[34, 34], [94, 34], [64, 64], [34, 94], [94, 94]], [[34, 30], [94, 30], [34, 64], [94, 64], [34, 98], [94, 98]]][n] as number[][];
      for (const [x, y] of P) { g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); } return new THREE.CanvasTexture(c);
    };
    // orden de BoxGeometry: +X −X +Y −Y +Z −Z  → mismas caras que dice.glb
    const mats = [2, 5, 4, 3, 1, 6].map((n) => new THREE.MeshStandardMaterial({ map: face(n), roughness: 0.5 }));
    const m = new THREE.Mesh(new THREE.BoxGeometry(DICE_SIZE, DICE_SIZE, DICE_SIZE), mats); m.position.y = 0; return this.own(m);
  }

  private createDice() {
    for (let i = 0; i < 2; i++) {
      const group = new THREE.Group(); const holder = new THREE.Group(); group.add(holder);
      const fb = this.makeFallbackDie(); holder.add(fb);
      const shadow = this.makeBlob(30); this.scene.add(shadow); this.owned.push(shadow.geometry, shadow.material as THREE.Material);
      group.visible = false; shadow.visible = false; this.root.add(group);
      this.dice.push({ group, holder, shadow, anim: null, rest: new THREE.Vector3(DICE_REST[i][0], 0, DICE_REST[i][1]), q: new THREE.Quaternion(), fallback: fb });
    }
    this.load('dice').then((tpl) => {
      if (!tpl || this.disposed) return;
      for (const d of this.dice) {
        const m = normalize(tpl, { fit: { axis: 'max', size: DICE_SIZE } }); m.position.y = -DICE_SIZE / 2; // el cubo gira alrededor de su centro
        if (d.fallback) { d.holder.remove(d.fallback); d.fallback.traverse((o) => { const x = o as THREE.Mesh; if (x.isMesh) { x.geometry.dispose(); [x.material].flat().forEach((q) => { (q as THREE.MeshStandardMaterial).map?.dispose(); q.dispose(); }); } }); d.fallback = null; }
        d.holder.add(m);
      }
      this.requestRender();
    });
  }
  private qForValue(v: number, yaw: number) {
    const n = FACE_NORMAL[Math.min(6, Math.max(1, v))];
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(new THREE.Quaternion().setFromUnitVectors(n, new THREE.Vector3(0, 1, 0)));
  }
  private syncDice(rollKey: string) {
    const dv = this.state!.dice; const first = this.lastRollKey === null; const changed = rollKey !== this.lastRollKey;
    this.lastRollKey = rollKey;
    if (!dv || (!first && !changed)) return;
    const now = performance.now();
    this.dice.forEach((d, i) => {
      if (dv[i] === 0) { d.anim = null; d.group.visible = false; d.shadow.visible = false; return; } // Antidado: un solo dado
      const jitter = () => (Math.random() - 0.5) * 50;
      d.rest.set(DICE_REST[i][0] + jitter(), BOARD_TOP_Y + DICE_SIZE / 2, DICE_REST[i][1] + jitter());
      const qFinal = this.qForValue(dv[i], (Math.random() - 0.5) * 1.0);
      d.group.visible = true; d.shadow.visible = true;
      if (first) { d.group.position.copy(d.rest); d.group.quaternion.copy(qFinal); d.q.copy(qFinal); d.anim = null; this.placeShadow(d, 0); return; }
      d.anim = { t0: now + i * 100, dur: 900, from: new THREE.Vector3(d.rest.x + 160 + Math.random() * 120, 0, d.rest.z + 420 + Math.random() * 120), to: d.rest.clone(), qFinal, axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: (5 + Math.random() * 3) * Math.PI * 2 };
    });
    if (!first) { this.holdUntil = now + 950; this.manual = false; } // las fichas esperan a que los dados terminen de rodar
  }
  private placeShadow(d: Die, h: number) {
    d.shadow.position.set(d.group.position.x, BOARD_TOP_Y + 0.25, d.group.position.z);
    d.shadow.scale.setScalar(1 + h / 260); (d.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.25, 1 - h / 500);
  }
  private updateDice(now: number) {
    let busy = false;
    for (const d of this.dice) {
      const a = d.anim; if (!a) continue;
      const k = Math.max(0, Math.min(1, (now - a.t0) / a.dur));
      if (now < a.t0) { d.group.visible = false; d.shadow.visible = false; busy = true; continue; }
      d.group.visible = true; d.shadow.visible = true;
      const e = 1 - Math.pow(1 - k, 3);
      const x = THREE.MathUtils.lerp(a.from.x, a.to.x, e), z = THREE.MathUtils.lerp(a.from.z, a.to.z, e);
      const h = 300 * Math.pow(1 - k, 2) * Math.abs(Math.cos(Math.PI * 1.75 * k));
      d.group.position.set(x, a.to.y + h, z);
      d.group.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(a.axis, a.spin * (1 - e))).multiply(a.qFinal);
      this.placeShadow(d, h);
      if (k >= 1) { d.anim = null; d.group.position.copy(a.to); d.group.quaternion.copy(a.qFinal); d.q.copy(a.qFinal); this.placeShadow(d, 0); } else busy = true;
    }
    return busy;
  }

  /* ───────── Casas, hoteles y marcadores de dueño ───────── */

  private makeFallbackHouse(color: number, hotel: boolean) {
    const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    const w = hotel ? 32 : 24;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, hotel ? 20 : 14, hotel ? 22 : 18), m); body.position.y = hotel ? 10 : 7;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.78, 9, 4), m); roof.rotation.y = Math.PI / 4; roof.position.y = (hotel ? 20 : 14) + 4.5;
    g.add(body, roof); return this.own(g);
  }
  private buildInstanced(group: THREE.Object3D, capacity: number, own = false): Instanced {
    group.updateMatrixWorld(true); const meshes: THREE.InstancedMesh[] = [], local: THREE.Matrix4[] = [];
    group.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const im = new THREE.InstancedMesh(m.geometry, m.material, capacity); im.count = 0; im.frustumCulled = false; im.userData.ownGeo = own;
      meshes.push(im); local.push(m.matrixWorld.clone()); this.root.add(im);
    });
    return { meshes, local };
  }
  private dropInstanced(i: Instanced | null) { freeInstanced(i, (m) => this.root.remove(m)); }
  private buildFallbackBuildings() {
    this.houses = this.buildInstanced(this.makeFallbackHouse(0x1fa35a, false), 96, true);
    this.hotels = this.buildInstanced(this.makeFallbackHouse(0xd42a2a, true), 32, true);
  }
  private loadBuildings() {
    Promise.all([this.load('casa'), this.load('hotel')]).then(([casa, hotel]) => {
      if (this.disposed || !casa || !hotel) return;
      this.dropInstanced(this.houses); this.dropInstanced(this.hotels);
      this.houses = this.buildInstanced(normalize(casa, HOUSE_SPEC), 96);
      this.hotels = this.buildInstanced(normalize(hotel, HOTEL_SPEC), 32);
      this.houseFallback = false; if (this.state) this.syncBuildings(); this.requestRender();
    });
  }

  private syncBuildings() {
    const s = this.state!; if (!this.houses || !this.hotels) return;
    const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), AX = new THREE.Vector3(0, 1, 0);
    let nh = 0, nt = 0, nm = 0; const c = new THREE.Color();
    for (const [key, o] of Object.entries(s.props)) {
      const i = +key; const f = tileFrame(i);
      // marcador del dueño (disco de su color en el borde exterior de la casilla)
      const owner = s.players.find((p) => p.id === o.owner);
      if (owner && nm < 32) {
        const pos = { x: f.c.x - f.n.x * 72, z: f.c.z - f.n.z * 72 };
        M.compose(P.set(pos.x, BOARD_TOP_Y + 2, pos.z), Q.identity(), S);
        this.markers.setMatrixAt(nm, M); this.markers.setColorAt(nm, c.set(owner.color).lerp(new THREE.Color('#555555'), o.mortgaged ? 0.7 : 0)); nm++;
      }
      if (o.houses <= 0) continue;
      Q.setFromAxisAngle(AX, yawOf(f.t.x, f.t.z));
      if (o.houses >= 5) {
        const p = houseSlot(i, 'hotel'); P.set(p.x, BOARD_TOP_Y, p.z);
        M.compose(P, Q, S); this.hotels.meshes.forEach((m, k) => m.setMatrixAt(nt, new THREE.Matrix4().multiplyMatrices(M, this.hotels!.local[k]))); nt++;
      } else {
        for (let k = 0; k < o.houses; k++) {
          const p = houseSlot(i, k); P.set(p.x, BOARD_TOP_Y, p.z); M.compose(P, Q, S);
          this.houses.meshes.forEach((m, j) => m.setMatrixAt(nh, new THREE.Matrix4().multiplyMatrices(M, this.houses!.local[j]))); nh++;
        }
      }
    }
    for (const m of this.houses.meshes) { m.count = Math.min(nh, 96); m.instanceMatrix.needsUpdate = true; }
    for (const m of this.hotels.meshes) { m.count = Math.min(nt, 32); m.instanceMatrix.needsUpdate = true; }
    this.markers.count = nm; this.markers.instanceMatrix.needsUpdate = true; if (this.markers.instanceColor) this.markers.instanceColor.needsUpdate = true;
  }
}

/** Punto por el que pasa una ficha al cruzar una casilla (en la cárcel, el centro de la esquina). */
const slotVec = (tile: number) => { const s = tile === SIDE ? { pos: tileCenter(SIDE) } : slotFor(tile, 0, 1); return new THREE.Vector3(s.pos.x, 0, s.pos.z); };

/** Coloca el tablero GLB con el centro de la zona jugable en el origen y verifica su escala (1500 unidades). */
function normalizeBoard(tpl: THREE.Object3D): THREE.Group {
  const g = new THREE.Group(); const b = cloneDeep(tpl) as THREE.Object3D; g.add(b);
  const w = measure(g).getSize(new THREE.Vector3()).x;
  if (Math.abs(w - 1500) <= 75) b.position.set(BOARD_SHIFT.x, 0, BOARD_SHIFT.z); // medidas tomadas del modelo original
  else { // otro archivo de tablero: se escala y se centra por su caja
    b.scale.setScalar(1500 / w); const bb = measure(g); b.position.set(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2);
  }
  return g;
}

function countLines(g: CanvasRenderingContext2D, text: string, maxW: number) {
  let n = 1; let cur = '';
  for (const w of text.split(/ |(?<=\/)/)) { const t = cur ? `${cur} ${w}` : w; if (g.measureText(t).width > maxW && cur) { n++; cur = w; } else cur = t; }
  return n;
}
function wrapText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  const words = text.split(/ |(?<=\/)/); const lines: string[] = []; let cur = '';
  for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  lines.slice(0, 3).forEach((l, i) => g.fillText(l, x, y + (i - (Math.min(3, lines.length) - 1) / 2) * lh));
}
