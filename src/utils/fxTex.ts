// Texturas compartidas de efectos (halos, destellos, monedas, emoji, formas dibujadas con canvas). Se crean una sola vez por clave y se reutilizan.
import * as THREE from 'three';

/* ───────── Texturas compartidas (se crean una vez) ───────── */
const texCache = new Map<string, THREE.CanvasTexture>();
export function canvasTex(key: string, draw: (g: CanvasRenderingContext2D, s: number) => void, size = 128): THREE.CanvasTexture {
  let t = texCache.get(key); if (t) return t;
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d')!, size);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData.shared = true; texCache.set(key, t); return t;
}
/** Punto de luz suave (halo). */
export const softDot = () => canvasTex('dot', (g, s) => { const r = g.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); });
/** Destello en forma de estrella de cuatro puntas. */
export const starTex = () => canvasTex('star', (g, s) => {
  const c = s / 2; const r = g.createRadialGradient(c, c, 0, c, c, c * 0.5); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s);
  g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.moveTo(c, 2); g.quadraticCurveTo(c + 4, c - 4, s - 2, c); g.quadraticCurveTo(c + 4, c + 4, c, s - 2); g.quadraticCurveTo(c - 4, c + 4, 2, c); g.quadraticCurveTo(c - 4, c - 4, c, 2); g.fill();
});
/** Rombo (gema). */
export const gemTex = () => canvasTex('gem', (g, s) => {
  const c = s / 2; g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.moveTo(c, 4); g.lineTo(s - 14, c); g.lineTo(c, s - 4); g.lineTo(14, c); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.moveTo(c, 14); g.lineTo(s - 28, c); g.lineTo(c, s - 14); g.lineTo(28, c); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 3; g.stroke();
});
/** Moneda dorada. */
export const coinTex = () => canvasTex('coin', (g, s) => {
  const c = s / 2; const r = g.createRadialGradient(c * 0.8, c * 0.8, 2, c, c, c - 3); r.addColorStop(0, '#fff6b8'); r.addColorStop(0.6, '#f2b705'); r.addColorStop(1, '#a8740a');
  g.fillStyle = r; g.beginPath(); g.arc(c, c, c - 3, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#7a5200'; g.lineWidth = 4; g.stroke(); g.strokeStyle = 'rgba(122,82,0,0.7)'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, c * 0.62, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#7a5200'; g.font = `bold ${s * 0.46}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', c, c + 3);
});
/** Pluma de humo. */
export const smokeTex = () => canvasTex('smoke', (g, s) => { const r = g.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2); r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(0.5, 'rgba(255,255,255,0.4)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); });


/* ───────── Texturas para las estelas nuevas ───────── */

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif';
/** Cuadrícula n×n de emoji (una celda por emoji). Las estelas eligen una celda por partícula. */
export function emojiAtlas(key: string, glyphs: readonly string[]): THREE.CanvasTexture {
  const n = Math.ceil(Math.sqrt(glyphs.length)); const cell = 96;
  return canvasTex(`emoji:${key}`, (g, s) => {
    g.clearRect(0, 0, s, s); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; /* los símbolos de texto (♪) salen blancos y se tiñen; el emoji a color no cambia */ g.font = `bold ${Math.round(cell * 0.74)}px ${EMOJI_FONT}`;
    glyphs.forEach((ch, i) => g.fillText(ch, (i % n) * cell + cell / 2, Math.floor(i / n) * cell + cell / 2 + cell * 0.04));
  }, n * cell);
}
export const atlasSize = (count: number) => Math.ceil(Math.sqrt(count));

/** Burbuja: borde claro, interior casi transparente y un brillo. */
export const bubbleTex = () => canvasTex('bubble', (g, s) => {
  const c = s / 2; const r = g.createRadialGradient(c, c, c * 0.45, c, c, c - 2); r.addColorStop(0, 'rgba(255,255,255,0.06)'); r.addColorStop(0.85, 'rgba(255,255,255,0.4)'); r.addColorStop(1, 'rgba(255,255,255,0.95)');
  g.fillStyle = r; g.beginPath(); g.arc(c, c, c - 2, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse(c * 0.68, c * 0.62, c * 0.2, c * 0.11, -0.6, 0, Math.PI * 2); g.fill();
});
/** Papelito de confeti (rectángulo con un poco de sombreado). */
export const confettiTex = () => canvasTex('confetti', (g, s) => { const c = s / 2; const r = g.createLinearGradient(0, 0, s, 0); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0.7)'); g.fillStyle = r; g.fillRect(c * 0.45, c * 0.12, c * 1.1, c * 1.76); });
/** Gota de lluvia. */
export const dropTex = () => canvasTex('drop', (g, s) => { const c = s / 2; g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.moveTo(c, 6); g.bezierCurveTo(c + c * 0.9, c * 1.1, c + c * 0.55, s - 8, c, s - 8); g.bezierCurveTo(c - c * 0.55, s - 8, c - c * 0.9, c * 1.1, c, 6); g.fill(); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(c - 3, 14, 6, 6); });
/** Rayo en zigzag con un resplandor suave detrás. */
export const boltTex = () => canvasTex('bolt', (g, s) => {
  const c = s / 2; const glow = g.createRadialGradient(c, c, 2, c, c, c); glow.addColorStop(0, 'rgba(255,255,255,0.4)'); glow.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = glow; g.fillRect(0, 0, s, s);
  g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = s * 0.07;
  g.beginPath(); g.moveTo(s * 0.64, s * 0.03); g.lineTo(s * 0.2, s * 0.56); g.lineTo(s * 0.46, s * 0.56); g.lineTo(s * 0.33, s * 0.97); g.lineTo(s * 0.82, s * 0.4); g.lineTo(s * 0.56, s * 0.4); g.closePath(); g.fill();
});
/** Copo de nieve de seis brazos. */
export const flakeTex = () => canvasTex('flake', (g, s) => {
  const c = s / 2; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = 6;
  for (let i = 0; i < 6; i++) { g.save(); g.translate(c, c); g.rotate((i * Math.PI) / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -c + 8); g.moveTo(0, -c * 0.55); g.lineTo(-12, -c * 0.8); g.moveTo(0, -c * 0.55); g.lineTo(12, -c * 0.8); g.stroke(); g.restore(); }
});
/** Cristal de hielo: rombo alargado con una faceta. */
export const shardTex = () => canvasTex('shard', (g, s) => {
  const c = s / 2; g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.moveTo(c, 2); g.lineTo(c + 20, c); g.lineTo(c, s - 2); g.lineTo(c - 20, c); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.moveTo(c, 2); g.lineTo(c + 20, c); g.lineTo(c, c + 6); g.closePath(); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
});
/** Píxel cuadrado de 8 bits. */
export const pixelTex = () => canvasTex('pixel', (g, s) => { g.fillStyle = '#fff'; g.fillRect(14, 14, s - 28, s - 28); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(14, s - 34, s - 28, 20); g.fillRect(s - 34, 14, 20, s - 28); });
/** Anillo luminoso (plasma). */
export const ringTex = () => canvasTex('ring', (g, s) => { const c = s / 2; const r = g.createRadialGradient(c, c, c * 0.35, c, c, c - 2); r.addColorStop(0, 'rgba(255,255,255,0.15)'); r.addColorStop(0.62, 'rgba(255,255,255,0.95)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s); });
/** Orbe con rayos (sol). */
export const sunTex = () => canvasTex('sun', (g, s) => {
  const c = s / 2; const r = g.createRadialGradient(c, c, 2, c, c, c); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,0.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, s, s);
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 4; g.lineCap = 'round'; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.5, c + Math.sin(a) * c * 0.5); g.lineTo(c + Math.cos(a) * (c - 6), c + Math.sin(a) * (c - 6)); g.stroke(); }
});
