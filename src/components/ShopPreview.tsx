// Vistas previas en vivo de la tienda: ficha premium RGB (con su color), estela en movimiento y canción (con su onda real).
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Play, Square } from 'lucide-react';
import type { PremiumPieceId } from '@engine/index.ts';
import { buildPremiumPiece, type PremiumPiece } from '../utils/premiumPieces';
import { ParticleField, type HueMode, type TrailShape } from '../utils/fx3d';
import { TILE } from '../utils/board3dLayout';
import { playSong, prepareSong, songData, songProgress, stopSong } from '../lib/songs/player';
import { getSongVolume } from '../lib/songPrefs';
import { t } from '../lib/i18n';

/** Escenario mínimo con la misma luz que el tablero. Devuelve null si el dispositivo no puede dibujar en 3D. */
function makeStage(el: HTMLElement) {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setClearColor(0x000000, 0); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setSize(el.clientWidth || 280, el.clientHeight || 200); renderer.domElement.style.display = 'block'; el.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); const pm = new THREE.PMREMGenerator(renderer); const env = pm.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = env.texture; scene.environmentIntensity = 0.7;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x99aabb, 0.6)); const sun = new THREE.DirectionalLight(0xffffff, 1.1); sun.position.set(80, 160, 120); scene.add(sun);
  const cam = new THREE.PerspectiveCamera(30, 1.4, 1, 5000);
  const fit = () => { const w = el.clientWidth || 280, h = el.clientHeight || 200; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  fit();
  return { renderer, scene, cam, fit, dispose() { pm.dispose(); env.dispose(); renderer.dispose(); renderer.domElement.remove(); } };
}
type Stage = NonNullable<ReturnType<typeof makeStage>>;

/** Libera la memoria de todo lo que cuelga de un objeto 3D. */
function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []; for (const x of mats) x.dispose(); });
}

/** Ejecuta `draw(t, dt)` unas 30 veces por segundo mientras la pestaña esté visible. Si `live` es falso solo dibuja cuando se pide con `kick()`. */
function useLoop(st: Stage | null, live: boolean, draw: (t: number, dt: number) => void) {
  const kickRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!st) return; let raf = 0, last = 0, t0 = performance.now(), dirty = true; let stop = false;
    const loop = (now: number) => {
      if (stop) return; raf = requestAnimationFrame(loop);
      if (document.hidden) return; if (!live && !dirty) return; if (now - last < 32) return;
      const dt = Math.min(0.1, (now - (last || now - 33)) / 1000); last = now; dirty = false; draw((now - t0) / 1000, dt); st.renderer.render(st.scene, st.cam);
    };
    kickRef.current = () => { dirty = true; };
    const ro = new ResizeObserver(() => { st.fit(); dirty = true; }); ro.observe(st.renderer.domElement.parentElement!);
    raf = requestAnimationFrame(loop);
    return () => { stop = true; cancelAnimationFrame(raf); ro.disconnect(); };
  }, [st, live]); // eslint-disable-line react-hooks/exhaustive-deps
  return () => kickRef.current();
}

/** Ficha premium dando vueltas. Arrastra para girarla; `hue` cambia su color al instante. */
export function PiecePreview({ piece, hue, animate = true }: { piece: PremiumPieceId; hue: HueMode; animate?: boolean }) {
  const host = useRef<HTMLDivElement>(null); const [st, setSt] = useState<Stage | null>(null); const [fail, setFail] = useState(false);
  const pc = useRef<PremiumPiece | null>(null); const spin = useRef({ yaw: 0.6, drag: false, x: 0 }); const hueRef = useRef(hue); hueRef.current = hue;
  useEffect(() => { const el = host.current; if (!el) return; const s = makeStage(el); if (!s) { setFail(true); return; } setSt(s); return () => { s.dispose(); setSt(null); }; }, []);
  useEffect(() => {
    if (!st) return;
    const p = buildPremiumPiece(piece, hueRef.current, animate, 0); pc.current = p; st.scene.add(p.root); p.update(1.2, 0.016);
    // encuadre: solo cuenta el cuerpo de la pieza (no el resplandor del suelo)
    const box = new THREE.Box3(); p.root.updateMatrixWorld(true);
    p.root.children[1].traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(o as THREE.Sprite).isSprite && !(o as THREE.Points).isPoints) box.expandByObject(o, true); });
    const c = box.getCenter(new THREE.Vector3()); const sz = box.getSize(new THREE.Vector3()); const rad = Math.max(sz.y, sz.x * 0.95, sz.z * 0.95) * 0.64 + 6;
    const d = rad / Math.sin(THREE.MathUtils.degToRad(15)); st.cam.position.copy(c).add(new THREE.Vector3(0.85, 0.55, 0.95).normalize().multiplyScalar(d)); st.cam.lookAt(c);
    return () => { st.scene.remove(p.root); p.dispose(); pc.current = null; };
  }, [st, piece]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { pc.current?.setAnimated(animate); }, [animate]);
  const kick = useLoop(st, animate, (tl, dt) => { const p = pc.current; if (!p) return; if (animate && !spin.current.drag) spin.current.yaw += dt * 0.7; p.root.rotation.y = spin.current.yaw; p.update(tl, dt); });
  useEffect(() => { pc.current?.setLook(hue); kick(); }, [hue]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { kick(); }, [piece, animate]); // eslint-disable-line react-hooks/exhaustive-deps
  const down = (e: React.PointerEvent) => { spin.current.drag = true; spin.current.x = e.clientX; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent) => { const s = spin.current; if (!s.drag) return; s.yaw += (e.clientX - s.x) * 0.012; s.x = e.clientX; kick(); };
  const up = () => { spin.current.drag = false; };
  return <div ref={host} className="h-48 w-full cursor-grab touch-none rounded-xl" style={{ background: 'radial-gradient(circle at 50% 45%, color-mix(in srgb, var(--gold) 22%, transparent), transparent 72%)' }} aria-label={t('Vista previa 3D de la ficha')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>{fail && <p className="muted p-4 text-sm">{t('La vista 3D no está disponible en este dispositivo.')}</p>}</div>;
}

/** Una ficha avanza por unas casillas dejando la estela elegida; se repite sin parar. */
export function TrailPreview({ kind, animate = true, piece, hue }: { kind: TrailShape; animate?: boolean; piece?: PremiumPieceId; hue?: HueMode }) {
  const pieceId: PremiumPieceId = piece ?? 'neon_ring'; const look: HueMode = hue ?? 'cycle';
  const host = useRef<HTMLDivElement>(null); const [st, setSt] = useState<Stage | null>(null); const [fail, setFail] = useState(false);
  const sim = useRef<{ field: ParticleField; piece: PremiumPiece; x: number; phase: number } | null>(null);
  useEffect(() => { const el = host.current; if (!el) return; const s = makeStage(el); if (!s) { setFail(true); return; } setSt(s); return () => { s.dispose(); setSt(null); }; }, []);
  const HOP = TILE; const X0 = -1.5 * HOP; const END = X0 + 3 * HOP; const RUN = 0.9, PERIOD = 3.4;
  // un paso de la simulación: la ficha avanza 3 casillas (con saltito), deja la estela, llega con una ráfaga y vuelve a empezar
  const step = (tl: number, dt: number) => {
    const s = sim.current; if (!s || !st) return;
    s.field.setScale(st.renderer.getDrawingBufferSize(new THREE.Vector2()).y, st.cam.fov);
    if (!animate) return; // sin animaciones: se muestra el cuadro ya calculado
    const p = tl % PERIOD, cyc = Math.floor(tl / PERIOD);
    const x1 = p < RUN ? X0 + (p / RUN) * 3 * HOP : END; const lift = p < RUN ? Math.sin(Math.PI * (((x1 - X0) % HOP) / HOP)) * 14 : 0;
    if (s.phase !== cyc) { s.phase = cyc; s.x = x1; s.field.forget('p'); } // otra vuelta: la ficha reaparece en la primera casilla sin dejar rastro del salto
    const moved = Math.abs(x1 - s.x); if (p < RUN && moved > 0) s.field.move('p', x1, 7 + lift * 0.6, 0, moved, tl * 0.11);
    if (s.x < END - 0.01 && x1 >= END - 0.01) s.field.land(x1, 6, 0, tl * 0.11);
    s.x = x1; s.piece.root.position.set(x1, lift, 0); s.piece.update(tl, dt); s.field.update(dt, 1);
  };
  useEffect(() => {
    if (!st) return;
    // casillas de fondo, la ficha que recorre y el campo de partículas de la estela
    const tiles = new THREE.Group(); const tm = new THREE.MeshStandardMaterial({ color: 0xcfd8cf, roughness: 0.9 }); const tm2 = new THREE.MeshStandardMaterial({ color: 0x9fb3a6, roughness: 0.9 });
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(HOP * 0.94, 2, HOP * 1.15), i % 2 ? tm2 : tm); m.position.set(X0 + i * HOP, -1, 0); tiles.add(m); }
    st.scene.add(tiles);
    const piece = buildPremiumPiece(pieceId, look, animate, 0); st.scene.add(piece.root); piece.root.position.set(X0, 0, 0);
    const field = new ParticleField(kind); st.scene.add(field.points);
    st.cam.fov = 38; st.cam.position.set(15, 215, 480); st.cam.lookAt(0, 6, 0); st.cam.updateProjectionMatrix();
    sim.current = { field, piece, x: X0, phase: -1 };
    if (!animate) { // animaciones reducidas: un solo cuadro con la estela ya dibujada (la ficha a mitad de recorrido, sin movimiento)
      const s = sim.current; s.phase = 0; for (let i = 0; i <= 63; i++) { const tt = i / 60, x1 = X0 + Math.min(1, tt / RUN) * 3 * HOP; const lift = tt < RUN ? Math.sin(Math.PI * (((x1 - X0) % HOP) / HOP)) * 14 : 0; if (tt < RUN) field.move('p', x1, 7 + lift * 0.6, 0, Math.abs(x1 - s.x), tt * 0.11); if (s.x < END - 0.01 && x1 >= END - 0.01) field.land(x1, 6, 0, tt * 0.11); s.x = x1; field.update(1 / 60, 1); }
      piece.root.position.set(s.x, 0, 0); piece.update(1.2, 0.016);
    }
    return () => { st.scene.remove(tiles, piece.root, field.points); disposeTree(tiles); piece.dispose(); field.dispose(); sim.current = null; };
  }, [st, kind, animate, pieceId, look]); // eslint-disable-line react-hooks/exhaustive-deps
  const kick = useLoop(st, animate, step);
  useEffect(() => { kick(); }, [kind, animate, st]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={host} className="h-48 w-full rounded-xl" style={{ background: 'linear-gradient(180deg, #1c2733, #243b32)' }} aria-label={t('Vista previa de la estela')}>{fail && <p className="muted p-4 text-sm">{t('La vista 3D no está disponible en este dispositivo.')}</p>}</div>;
}

/** Reproductor de una canción: genera el audio, dibuja su onda real y muestra el avance. */
export function SongPreview({ id, sound, label }: { id: string; sound: boolean; label: string }) {
  const cv = useRef<HTMLCanvasElement>(null); const [ready, setReady] = useState(() => !!songData(id)); const [playing, setPlaying] = useState(false); const [failed, setFailed] = useState(false); const [tl, setT] = useState(0);
  useEffect(() => { let off = false; setReady(!!songData(id)); setFailed(false); prepareSong(id).then((d) => { if (off) return; if (d) setReady(true); else setFailed(true); }); return () => { off = true; }; }, [id]);
  // al cambiar de canción o salir de la tienda, deja de sonar la vista previa
  useEffect(() => () => { if (songProgress()?.id === id) stopSong(0.1); }, [id]);
  // onda: el pico de cada tramo del audio real
  useEffect(() => {
    const c = cv.current, d = songData(id); if (!c || !d) return; const W = c.width = c.clientWidth * (window.devicePixelRatio || 1) || 300, H = c.height = c.clientHeight * (window.devicePixelRatio || 1) || 64; const g = c.getContext('2d')!;
    g.clearRect(0, 0, W, H); const bars = Math.max(20, Math.floor(W / 5)), per = Math.floor(d.length / bars); const style = getComputedStyle(c); g.fillStyle = style.getPropertyValue('--brand').trim() || '#e11d48';
    for (let b = 0; b < bars; b++) { let m = 0; for (let i = b * per; i < (b + 1) * per; i++) m = Math.max(m, Math.abs(d[i])); const h = Math.max(2, m * H * 0.95); g.fillRect(b * (W / bars) + 1, (H - h) / 2, Math.max(1, W / bars - 2), h); }
  }, [id, ready]);
  useEffect(() => {
    if (!playing) return; let raf = 0; const loop = () => { const pr = songProgress(); if (!pr || pr.id !== id) { setPlaying(false); setT(0); return; } setT(pr.t); raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf);
  }, [playing, id]);
  const toggle = async () => { if (playing) { stopSong(); setPlaying(false); setT(0); return; } setFailed(false); const ok = await playSong(id, Math.max(0.5, getSongVolume())); if (ok) setPlaying(true); else setFailed(true); };
  return (
    <div className="space-y-2 rounded-xl p-3" style={{ background: 'color-mix(in srgb, var(--brand) 10%, var(--panel, #0000))' }}>
      <div className="relative h-16"><canvas ref={cv} className="h-full w-full" aria-hidden />{ready && <span className="absolute inset-y-0 w-0.5 bg-white/80 mix-blend-difference" style={{ left: `${tl * 100}%` }} aria-hidden />}{!ready && !failed && <span className="muted absolute inset-0 flex items-center justify-center text-xs">{t('Generando la canción…')}</span>}{failed && <span className="absolute inset-0 flex items-center justify-center text-xs">{t('No se pudo reproducir en este dispositivo')}</span>}</div>
      <button className="btn btn-brand w-full" disabled={!ready} onClick={toggle} aria-label={`${playing ? t('Detener') : t('Escuchar')} ${label}`}>{playing ? <><Square size={14} />{t('Detener')}</> : <><Play size={14} />{t('Escuchar')}</>}</button>
      {!sound && <p className="muted text-xs">{t('Tienes los sonidos apagados en la partida; esta vista previa sí suena.')}</p>}
    </div>
  );
}
