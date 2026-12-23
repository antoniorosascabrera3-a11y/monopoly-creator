import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { t } from '../lib/i18n';

/** Vista previa 3D giratoria (arrastra para rotar): ficha con el color elegido o dado con el color elegido. */
export function Preview3D({ kind, color }: { kind: 'pawn' | 'die'; color: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { el.textContent = t('Vista 3D no disponible en este dispositivo'); return; }
    const W = el.clientWidth || 200, H = el.clientHeight || 160; renderer.setSize(W, H); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); el.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(35, W / H, 0.1, 50); cam.position.set(0, 1.2, 4.2); cam.lookAt(0, 0.5, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x333344, 1.6)); const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(3, 5, 4); scene.add(dl);
    const mat = new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.35 });
    let obj: THREE.Object3D;
    if (kind === 'pawn') {
      const pts = [[0, 0], [0.55, 0], [0.55, 0.12], [0.3, 0.3], [0.2, 0.7], [0.32, 0.85], [0.18, 0.95], [0.3, 1.1], [0.3, 1.25], [0.15, 1.4], [0, 1.45]].map(([x, y]) => new THREE.Vector2(x, y));
      obj = new THREE.Mesh(new THREE.LatheGeometry(pts, 36), mat); obj.position.y = -0.2;
    } else {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d')!; g.fillStyle = '#fff0'; g.clearRect(0, 0, 128, 128); g.fillStyle = '#0d1117';
      for (const [x, y] of [[64, 64], [28, 28], [100, 100], [28, 100], [100, 28]]) { g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); }
      const tex = new THREE.CanvasTexture(cv); const m2 = new THREE.MeshStandardMaterial({ color, map: tex, roughness: 0.3 });
      obj = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), m2); obj.position.y = 0.5;
    }
    scene.add(obj);
    let drag = false, lx = 0, vel = 0.01; const down = (e: PointerEvent) => { drag = true; lx = e.clientX; }; const up = () => { drag = false; };
    const move = (e: PointerEvent) => { if (drag) { vel = (e.clientX - lx) * 0.01; obj.rotation.y += vel; lx = e.clientX; } };
    renderer.domElement.addEventListener('pointerdown', down); window.addEventListener('pointerup', up); window.addEventListener('pointermove', move);
    let raf = 0; const loop = () => { if (!drag) obj.rotation.y += 0.012; if (kind === 'die' && !drag) obj.rotation.x += 0.006; renderer.render(scene, cam); raf = requestAnimationFrame(loop); }; loop();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointerup', up); window.removeEventListener('pointermove', move); renderer.dispose(); mat.dispose(); el.innerHTML = ''; };
  }, [kind, color]);
  return <div ref={ref} className="h-40 w-full cursor-grab touch-none rounded-xl" style={{ background: 'radial-gradient(circle at 50% 40%, color-mix(in srgb, var(--gold) 25%, transparent), transparent 70%)' }} aria-label={t('Vista previa 3D')} />;
}
