// Segundo paquete de efectos de victoria en Canvas 2D (corazones, estrellas, nieve, burbujas, serpentinas, arcoíris, lluvia digital, coronas,
// láseres, galaxia, portal y rayos de sol). Misma estructura que victoryFx.ts: `step` simula, `draw` dibuja, y no hay imágenes ni librerías.
import { FX_DURATION, Pool, TAU, advance, hsl, mk, type Ctx, type Effect, type FxEnv, type P } from './fxKit';

export type NewFxKind = 'hearts' | 'stars' | 'snow' | 'bubbles' | 'streamers' | 'rainbow' | 'digital' | 'crowns' | 'lasers' | 'galaxy' | 'portal' | 'sunburst';

/** Estrella de `n` puntas centrada en el origen (`inner` = radio interior relativo). */
function starPath(g: Ctx, r: number, inner = 0.45, n = 5) {
  g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n, rr = i % 2 ? r * inner : r; if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath();
}
/** Destello de cuatro puntas (brillo). */
function glint(g: Ctx, x: number, y: number, r: number) {
  g.beginPath(); g.moveTo(x, y - r); g.quadraticCurveTo(x + r * 0.12, y - r * 0.12, x + r, y); g.quadraticCurveTo(x + r * 0.12, y + r * 0.12, x, y + r); g.quadraticCurveTo(x - r * 0.12, y + r * 0.12, x - r, y); g.quadraticCurveTo(x - r * 0.12, y - r * 0.12, x, y - r); g.closePath(); g.fill();
}
const fadeEnd = (t: number, from = FX_DURATION - 1.5, len = 1.5) => (t > from ? Math.max(0, 1 - (t - from) / len) : 1);

export const FX2: Record<NewFxKind, (e: FxEnv) => Effect> = {
  hearts(e) {
    const pool = new Pool<P>(130, mk); let acc = 0;
    return {
      step(dt) {
        acc += dt; while (acc > 0.07 && e.t < 6.5) { acc -= 0.07; pool.add((p) => Object.assign(p, { x: e.rng() * e.w, y: e.h + 40, vx: 0, vy: -(110 + e.rng() * 120), life: 12, age: 0, s: (14 + e.rng() * 16) * e.k, r: (e.rng() - 0.5) * 0.5, vr: 0, h: [345, 350, 0, 330, 300][Math.floor(e.rng() * 5)], k: e.rng() * TAU })); }
        advance(pool, dt, e, { offscreen: false }); for (const p of pool.items) if (p.on) { p.x += Math.sin(p.age * 2 + p.k) * 38 * dt; if (p.y < -60) p.on = false; }
      },
      draw(g) {
        for (const p of pool.items) {
          if (!p.on) continue; const s = p.s, pulse = 1 + 0.08 * Math.sin(p.age * 7 + p.k); g.save(); g.translate(p.x, p.y); g.rotate(p.r + Math.sin(p.age * 2 + p.k) * 0.18); g.scale(pulse, pulse);
          const gr = g.createRadialGradient(-s * 0.3, -s * 0.4, 1, 0, 0, s * 1.2); gr.addColorStop(0, hsl(p.h, 95, 78)); gr.addColorStop(1, hsl(p.h, 85, 48)); g.fillStyle = gr;
          g.beginPath(); g.moveTo(0, s * 0.9); g.bezierCurveTo(-s * 1.35, -s * 0.1, -s * 0.7, -s * 1.1, 0, -s * 0.4); g.bezierCurveTo(s * 0.7, -s * 1.1, s * 1.35, -s * 0.1, 0, s * 0.9); g.fill();
          g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(-s * 0.5, -s * 0.45, s * 0.2, s * 0.11, -0.7, 0, TAU); g.fill(); g.restore();
        }
      },
      count: () => pool.live,
    };
  },
  stars(e) {
    const pool = new Pool<P>(170, mk); let acc = 0;
    return {
      step(dt) { acc += dt; while (acc > 0.04 && e.t < 6.5) { acc -= 0.04; pool.add((p) => Object.assign(p, { x: e.rng() * e.w, y: -30, vx: (e.rng() - 0.5) * 50, vy: 130 + e.rng() * 140, life: 8, age: 0, s: (8 + e.rng() * 12) * e.k, r: e.rng() * TAU, vr: (e.rng() - 0.5) * 4, h: [48, 50, 45, 330, 190][Math.floor(e.rng() * 5)], k: e.rng() * TAU })); } advance(pool, dt, e, { g: 40 }); },
      draw(g) {
        g.globalCompositeOperation = 'lighter';
        for (const p of pool.items) {
          if (!p.on) continue; const tw = 0.55 + 0.45 * Math.sin(p.age * 9 + p.k); g.save(); g.translate(p.x, p.y); g.rotate(p.r);
          const gl = g.createRadialGradient(0, 0, 0, 0, 0, p.s * 2.4); gl.addColorStop(0, hsl(p.h, 100, 70, 0.45 * tw)); gl.addColorStop(1, hsl(p.h, 100, 60, 0)); g.fillStyle = gl; g.beginPath(); g.arc(0, 0, p.s * 2.4, 0, TAU); g.fill();
          starPath(g, p.s); g.fillStyle = hsl(p.h, 100, 82, 0.5 + 0.5 * tw); g.fill(); g.restore();
        }
        g.globalCompositeOperation = 'source-over';
      },
      count: () => pool.live,
    };
  },
  snow(e) {
    const pool = new Pool<P>(320, mk); let acc = 0;
    return {
      step(dt) { acc += dt; while (acc > 0.022 && e.t < 7) { acc -= 0.022; pool.add((p) => Object.assign(p, { x: e.rng() * (e.w + 120) - 60, y: -20, vx: -10 + e.rng() * 30, vy: 50 + e.rng() * 90, life: 14, age: 0, s: (2.5 + e.rng() * 6.5) * e.k, r: e.rng() * TAU, vr: (e.rng() - 0.5) * 2, k: e.rng() * TAU })); } advance(pool, dt, e); for (const p of pool.items) if (p.on) p.x += Math.sin(p.age * 1.4 + p.k) * 24 * dt; },
      draw(g) {
        g.lineCap = 'round';
        for (const p of pool.items) {
          if (!p.on) continue; const a = Math.min(1, (p.life - p.age) * 2) * (0.6 + 0.4 * Math.min(1, p.s / (9 * e.k)));
          if (p.s > 6 * e.k) { g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.strokeStyle = `rgba(236,247,255,${a})`; g.lineWidth = 1.5; for (let i = 0; i < 3; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(-p.s, 0); g.lineTo(p.s, 0); g.moveTo(p.s * 0.55, -p.s * 0.28); g.lineTo(p.s * 0.55, 0); g.lineTo(p.s * 0.55, p.s * 0.28); g.moveTo(-p.s * 0.55, -p.s * 0.28); g.lineTo(-p.s * 0.55, 0); g.lineTo(-p.s * 0.55, p.s * 0.28); g.stroke(); } g.restore(); }
          else { const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s * 1.6); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, p.s * 1.6, 0, TAU); g.fill(); }
        }
      },
      count: () => pool.live,
    };
  },
  bubbles(e) {
    const pool = new Pool<P>(100, mk); let acc = 0;
    return {
      step(dt) { acc += dt; while (acc > 0.1 && e.t < 6.5) { acc -= 0.1; pool.add((p) => Object.assign(p, { x: e.rng() * e.w, y: e.h + 60, vx: 0, vy: -(60 + e.rng() * 110), life: 5 + e.rng() * 4, age: 0, s: (14 + e.rng() * 34) * e.k, h: e.rng() * 360, k: e.rng() * TAU })); } advance(pool, dt, e, { offscreen: false }); for (const p of pool.items) if (p.on) { p.x += Math.sin(p.age * 1.7 + p.k) * 26 * dt; if (p.y < -80) p.on = false; } },
      draw(g) {
        for (const p of pool.items) {
          if (!p.on) continue; const wob = 1 + 0.04 * Math.sin(p.age * 6 + p.k); g.save(); g.translate(p.x, p.y); g.scale(wob, 1 / wob); g.globalAlpha = Math.min(1, (p.life - p.age) * 4);
          const gr = g.createRadialGradient(0, 0, p.s * 0.55, 0, 0, p.s); gr.addColorStop(0, 'rgba(255,255,255,0.04)'); gr.addColorStop(0.75, hsl(p.h + p.age * 40, 90, 70, 0.22)); gr.addColorStop(1, hsl(p.h + 120 + p.age * 40, 95, 70, 0.7)); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, p.s, 0, TAU); g.fill();
          g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.2; g.stroke(); g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(-p.s * 0.38, -p.s * 0.4, p.s * 0.2, p.s * 0.1, -0.7, 0, TAU); g.fill(); g.restore();
        }
      },
      count: () => pool.live,
    };
  },
  streamers(e) {
    interface R { pts: number[]; x: number; y: number; vx: number; vy: number; h: number; age: number; life: number; w: number; k: number }
    let rs: R[] = []; let wait = 0, shots = 0;
    const shoot = (x: number, dir: number) => { for (let i = 0; i < 9; i++) { const a = 1.0 + e.rng() * 0.55, v = 700 + e.rng() * 520; rs.push({ pts: [], x, y: e.h + 10, vx: Math.cos(a) * v * dir, vy: -Math.sin(a) * v, h: e.rng() * 360, age: 0, life: 4.5 + e.rng() * 1.5, w: (4 + e.rng() * 3) * e.k, k: e.rng() * TAU }); } };
    return {
      step(dt) {
        wait -= dt; if (wait <= 0 && shots < 4) { shoot(e.w * 0.03, 1); shoot(e.w * 0.97, -1); shots++; wait = 1.1; }
        for (const r of rs) { r.age += dt; r.vy += 520 * dt; const d = Math.max(0, 1 - 1.1 * dt); r.vx *= d; r.vy *= d; r.x += (r.vx + Math.sin(r.age * 9 + r.k) * 130) * dt; r.y += r.vy * dt; r.pts.push(r.x, r.y); if (r.pts.length > 56) r.pts.splice(0, 2); }
        rs = rs.filter((r) => r.age < r.life && r.y < e.h + 120);
      },
      draw(g) { g.lineCap = 'round'; g.lineJoin = 'round'; for (const r of rs) { if (r.pts.length < 4) continue; g.strokeStyle = hsl(r.h, 90, 58, Math.min(1, (r.life - r.age) * 1.5)); g.lineWidth = r.w; g.beginPath(); g.moveTo(r.pts[0], r.pts[1]); for (let i = 2; i < r.pts.length; i += 2) g.lineTo(r.pts[i], r.pts[i + 1]); g.stroke(); } },
      count: () => rs.length,
    };
  },
  rainbow(e) {
    const sp = new Pool<P>(220, mk); let acc = 0; const hues = [0, 28, 55, 120, 200, 235, 275];
    const geo = () => ({ cx: e.w / 2, base: e.h * 0.86, R: Math.min(e.w * 0.46, e.h * 0.8) });
    return {
      step(dt) {
        if (e.t <= 0.8) acc = 0; else acc += dt; const { cx, base, R } = geo();
        while (acc > 0.03 && e.t < 6.5) { acc -= 0.03; const a = Math.PI + e.rng() * Math.PI, rr = R * (0.72 + e.rng() * 0.3); sp.add((p) => Object.assign(p, { x: cx + Math.cos(a) * rr, y: base + Math.sin(a) * rr, vx: (e.rng() - 0.5) * 30, vy: 20 + e.rng() * 50, life: 1.4 + e.rng(), age: 0, s: (3 + e.rng() * 5) * e.k, h: e.rng() * 360, k: e.rng() * TAU })); }
        advance(sp, dt, e, { g: 80 });
      },
      draw(g) {
        const { cx, base, R } = geo(), sweep = Math.min(1, e.t / 1.6), fade = fadeEnd(e.t, FX_DURATION - 1.2, 1.2), bw = R * 0.075; g.lineCap = 'butt';
        for (let i = 0; i < 7; i++) { g.strokeStyle = hsl(hues[i], 95, 58, 0.88 * fade); g.lineWidth = bw + 1; g.beginPath(); g.arc(cx, base, R - i * bw, Math.PI, Math.PI + Math.PI * sweep); g.stroke(); }
        const cloud = (x: number) => { g.fillStyle = `rgba(255,255,255,${0.95 * fade * Math.min(1, e.t / 0.8)})`; for (const [dx, dy, k] of [[0, 0, 1], [-0.9, 0.25, 0.75], [0.9, 0.25, 0.8], [0.35, -0.35, 0.7], [-0.4, -0.3, 0.65]]) { g.beginPath(); g.arc(x + dx * bw * 1.6, base + dy * bw * 1.2, k * bw * 1.3, 0, TAU); g.fill(); } };
        cloud(cx - R + bw * 3.5); cloud(cx + R - bw * 3.5);
        g.globalCompositeOperation = 'lighter'; for (const p of sp.items) { if (!p.on) continue; const k = 1 - p.age / p.life; g.fillStyle = hsl(p.h, 100, 75, k * fade); glint(g, p.x, p.y, p.s * (0.6 + k)); } g.globalCompositeOperation = 'source-over';
      },
      count: () => sp.live + (e.t < FX_DURATION ? 1 : 0),
    };
  },
  digital(e) {
    const size = Math.max(12, Math.round(16 * e.k)), n = Math.ceil(e.w / size) + 1, G = '0123456789ABCDEF$#%+*';
    const cols = Array.from({ length: n }, () => ({ y: -e.rng() * e.h * 0.9, v: 220 + e.rng() * 300, len: 8 + Math.floor(e.rng() * 11), start: e.rng() * 1.6, ch: Array.from({ length: 40 }, () => Math.floor(e.rng() * G.length)) }));
    let tick = 0;
    return {
      step(dt) {
        tick += dt;
        for (const c of cols) { if (e.t < c.start) continue; c.y += c.v * dt; if (c.y - c.len * size > e.h && e.t < 6.2) { c.y = -e.rng() * e.h * 0.3; c.v = 220 + e.rng() * 300; c.len = 8 + Math.floor(e.rng() * 11); } /* mientras dura el efecto, cada columna vuelve a empezar arriba */ if (tick > 0.07) c.ch[Math.floor(e.rng() * c.ch.length)] = Math.floor(e.rng() * G.length); }
        if (tick > 0.07) tick = 0;
      },
      draw(g) {
        g.font = `bold ${size}px "Courier New",monospace`; g.textAlign = 'center'; g.textBaseline = 'top';
        for (let i = 0; i < cols.length; i++) {
          const c = cols[i]; if (e.t < c.start) continue; const head = Math.floor(c.y / size);
          for (let j = 0; j < c.len; j++) { const row = head - j, y = row * size; if (y < -size || y > e.h) continue; g.fillStyle = j === 0 ? 'rgba(225,255,235,0.95)' : `rgba(40,255,120,${(1 - j / c.len) * 0.85})`; g.fillText(G[c.ch[((row % 40) + 40) % 40]], i * size + size / 2, y); }
        }
      },
      count: () => cols.filter((c) => e.t >= c.start && c.y - c.len * size < e.h).length,
    };
  },
  crowns(e) {
    const pool = new Pool<P>(130, mk), glints = new Pool<P>(120, mk); let acc = 0; const JEWEL = ['#e11d48', '#22c55e', '#38bdf8', '#a855f7'];
    return {
      step(dt) {
        acc += dt; while (acc > 0.06 && e.t < 6.5) { acc -= 0.06; pool.add((p) => Object.assign(p, { x: e.rng() * e.w, y: -50, vx: (e.rng() - 0.5) * 50, vy: 110 + e.rng() * 120, life: 9, age: 0, s: (16 + e.rng() * 14) * e.k, r: (e.rng() - 0.5) * 0.7, vr: (e.rng() - 0.5) * 1.2, h: Math.floor(e.rng() * 4), k: e.rng() * TAU })); }
        advance(pool, dt, e, { g: 50 }); for (const p of pool.items) if (p.on && e.rng() < dt * 3) glints.add((q) => Object.assign(q, { x: p.x + (e.rng() - 0.5) * p.s * 2, y: p.y + (e.rng() - 0.5) * p.s * 1.5, vx: 0, vy: 10, life: 0.5, age: 0, s: (3 + e.rng() * 4) * e.k })); advance(glints, dt, e);
      },
      draw(g) {
        for (const p of pool.items) {
          if (!p.on) continue; const s = p.s; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.scale(Math.max(0.15, Math.abs(Math.cos(p.age * 2.2 + p.k))), 1);
          const gr = g.createLinearGradient(0, -s, 0, s); gr.addColorStop(0, '#fff2a8'); gr.addColorStop(0.5, '#f2b705'); gr.addColorStop(1, '#b97a00'); g.fillStyle = gr; g.strokeStyle = '#8a5a00'; g.lineWidth = 1.5;
          g.beginPath(); g.moveTo(-s, s * 0.8); g.lineTo(-s * 1.05, -s * 0.5); g.lineTo(-s * 0.5, s * 0.1); g.lineTo(0, -s * 0.85); g.lineTo(s * 0.5, s * 0.1); g.lineTo(s * 1.05, -s * 0.5); g.lineTo(s, s * 0.8); g.closePath(); g.fill(); g.stroke();
          g.fillStyle = JEWEL[p.h]; for (const dx of [-0.55, 0, 0.55]) { g.beginPath(); g.arc(dx * s, s * 0.45, s * 0.14, 0, TAU); g.fill(); } g.restore();
        }
        g.globalCompositeOperation = 'lighter'; for (const q of glints.items) if (q.on) { const k = 1 - q.age / q.life; g.fillStyle = `rgba(255,236,150,${k})`; glint(g, q.x, q.y, q.s * (0.6 + k)); } g.globalCompositeOperation = 'source-over';
      },
      count: () => pool.live + glints.live,
    };
  },
  lasers(e) {
    const beams = [{ x: 0.12, ph: 0, h: 150 }, { x: 0.5, ph: 1.7, h: 320 }, { x: 0.88, ph: 3.1, h: 280 }, { x: 0.3, ph: 2.2, h: 60 }, { x: 0.7, ph: 4.4, h: 100 }];
    return {
      step() {},
      draw(g) {
        const fade = Math.min(1, e.t / 0.8) * fadeEnd(e.t, FX_DURATION, 1.2); if (fade <= 0) return; g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
        beams.forEach((b, i) => {
          const ox = b.x * e.w, oy = e.h + 10, ang = -Math.PI / 2 + Math.sin(e.t * (0.9 + i * 0.17) + b.ph) * (0.75 + 0.1 * i), len = Math.hypot(e.w, e.h) * 1.2, hue = b.h + e.t * 40, x2 = ox + Math.cos(ang) * len, y2 = oy + Math.sin(ang) * len;
          for (const [w, l, a] of [[34, 55, 0.1], [12, 62, 0.28], [2.5, 85, 0.9]]) { g.strokeStyle = hsl(hue, 100, l, a * fade); g.lineWidth = w * e.k; g.beginPath(); g.moveTo(ox, oy); g.lineTo(x2, y2); g.stroke(); }
          const gl = g.createRadialGradient(ox, oy, 0, ox, oy, 120 * e.k); gl.addColorStop(0, hsl(hue, 100, 70, 0.6 * fade)); gl.addColorStop(1, hsl(hue, 100, 60, 0)); g.fillStyle = gl; g.beginPath(); g.arc(ox, oy, 120 * e.k, 0, TAU); g.fill();
        });
        const hz = g.createLinearGradient(0, e.h, 0, e.h * 0.55); hz.addColorStop(0, `rgba(190,170,255,${0.22 * fade})`); hz.addColorStop(1, 'rgba(190,170,255,0)'); g.fillStyle = hz; g.fillRect(0, e.h * 0.55, e.w, e.h * 0.45); g.globalCompositeOperation = 'source-over';
      },
      count: () => (e.t < FX_DURATION + 1.2 ? beams.length : 0),
    };
  },
  galaxy(e) {
    const N = 640, st = Array.from({ length: N }, () => { const rr = Math.pow(e.rng(), 0.7), arm = e.rng() < 0.5 ? 0 : Math.PI; return { rr, a: arm + rr * 5.2 + (e.rng() - 0.5) * (0.5 + rr * 0.5), w: 1.7 / (0.28 + rr), s: (1.1 + e.rng() * 2.4) * (1.2 - rr * 0.5), h: rr < 0.18 ? 45 : 200 + rr * 110, k: e.rng() * TAU }; });
    return {
      step() {},
      draw(g) {
        const fade = Math.min(1, e.t / 1.2) * fadeEnd(e.t), cx = e.w / 2, cy = e.h * 0.46, R = Math.min(e.w, e.h * 1.5) * 0.46, grow = Math.pow(Math.min(1, e.t / 2.2), 0.6); if (fade <= 0) return;
        g.globalCompositeOperation = 'lighter';
        const core = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.45 * grow); core.addColorStop(0, `rgba(255,240,200,${0.9 * fade})`); core.addColorStop(0.3, `rgba(255,190,110,${0.35 * fade})`); core.addColorStop(1, 'rgba(120,90,255,0)'); g.fillStyle = core; g.beginPath(); g.arc(cx, cy, R * 0.45 * grow, 0, TAU); g.fill();
        const tilt = -0.35, ct = Math.cos(tilt), sn = Math.sin(tilt);
        for (const s of st) { const th = s.a + s.w * e.t * 0.7, px = Math.cos(th) * s.rr * R * grow, py = Math.sin(th) * s.rr * R * grow * 0.5; const x = cx + px * ct - py * sn, y = cy + px * sn + py * ct; g.fillStyle = hsl(s.h, 90, 72, fade * (0.45 + 0.55 * Math.abs(Math.sin(e.t * 2.2 + s.k)))); g.beginPath(); g.arc(x, y, s.s * e.k, 0, TAU); g.fill(); }
        g.globalCompositeOperation = 'source-over';
      },
      count: () => (e.t < FX_DURATION ? N : 0),
    };
  },
  portal(e) {
    const sp = new Pool<P>(260, mk); let acc = 0, burst = false; const cx = () => e.w / 2, cy = () => e.h * 0.46, R = () => Math.min(e.w, e.h) * 0.42;
    return {
      step(dt) {
        acc += dt; while (acc > 0.012 && e.t > 0.6 && e.t < 5) { acc -= 0.012; const a = e.rng() * TAU, rr = R() * (1 + e.rng() * 0.5); sp.add((p) => Object.assign(p, { x: cx() + Math.cos(a) * rr, y: cy() + Math.sin(a) * rr * 0.9, vx: 0, vy: 0, life: 1.4, age: 0, s: (2 + e.rng() * 3) * e.k, r: a, vr: 0, h: 260 + e.rng() * 100, k: rr })); }
        if (e.t <= 0.6) acc = 0;
        if (!burst && e.t >= 5.2) { burst = true; for (let i = 0; i < 160; i++) sp.add((p) => { const a = (i / 160) * TAU, v = 160 + e.rng() * 520; Object.assign(p, { x: cx(), y: cy(), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.9, life: 1.5 + e.rng(), age: 0, s: (2 + e.rng() * 4) * e.k, r: 0, vr: 0, h: 170 + e.rng() * 140, k: -1 }); }); }
        for (const p of sp.items) {
          if (!p.on) continue; p.age += dt; if (p.age >= p.life) { p.on = false; continue; }
          if (p.k < 0) { const d = Math.max(0, 1 - 1.3 * dt); p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt; } else { const k = p.age / p.life, rr = p.k * (1 - k * k); p.r += dt * 2.4; p.x = cx() + Math.cos(p.r) * rr; p.y = cy() + Math.sin(p.r) * rr * 0.9; }
        }
      },
      draw(g) {
        const fade = fadeEnd(e.t, FX_DURATION - 1.5, 1.5), r = R(), x = cx(), y = cy(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const ap = Math.min(1, Math.max(0, (e.t - i * 0.12) / 1)), rad = r * (0.28 + i * 0.14) * (1 - Math.pow(1 - ap, 3)); if (rad < 2) continue;
          g.setLineDash([rad * 0.35, rad * 0.18]); g.lineDashOffset = (i % 2 ? -1 : 1) * e.t * 90; g.strokeStyle = hsl(260 + i * 18 + e.t * 20, 100, 62, 0.85 * fade); g.shadowColor = hsl(260 + i * 18 + e.t * 20, 100, 60); g.shadowBlur = 16; g.lineWidth = (3 + (5 - i) * 0.8) * e.k; g.beginPath(); g.ellipse(x, y, rad, rad * 0.9, 0, 0, TAU); g.stroke();
        }
        g.setLineDash([]); g.shadowBlur = 0;
        const core = g.createRadialGradient(x, y, 0, x, y, r * 0.3 * Math.min(1, e.t / 1.2)); core.addColorStop(0, `rgba(235,250,255,${0.9 * fade})`); core.addColorStop(0.5, `rgba(120,150,255,${0.4 * fade})`); core.addColorStop(1, 'rgba(70,40,200,0)'); g.fillStyle = core; g.beginPath(); g.arc(x, y, r * 0.3 * Math.min(1, e.t / 1.2), 0, TAU); g.fill();
        for (const p of sp.items) { if (!p.on) continue; const k = 1 - p.age / p.life; g.fillStyle = hsl(p.h, 100, 68, k * fade); g.beginPath(); g.arc(p.x, p.y, p.s * (0.5 + k), 0, TAU); g.fill(); }
        if (e.t > 5.2 && e.t < 6.2) { g.fillStyle = `rgba(220,235,255,${(1 - (e.t - 5.2)) * 0.5})`; g.fillRect(0, 0, e.w, e.h); }
        g.globalCompositeOperation = 'source-over';
      },
      count: () => sp.live + (e.t < FX_DURATION ? 1 : 0),
    };
  },
  sunburst(e) {
    const sp = new Pool<P>(200, mk); let acc = 0;
    return {
      step(dt) { acc += dt; while (acc > 0.05 && e.t < 6.5) { acc -= 0.05; const a = e.rng() * TAU, v = 90 + e.rng() * 260; sp.add((p) => Object.assign(p, { x: e.w / 2, y: e.h * 0.44, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.6 + e.rng() * 1.2, age: 0, s: (4 + e.rng() * 7) * e.k, r: e.rng() * TAU, vr: (e.rng() - 0.5) * 4, h: 38 + e.rng() * 20 })); } advance(sp, dt, e, { drag: 0.6 }); },
      draw(g) {
        const fade = Math.min(1, e.t / 1) * fadeEnd(e.t), cx = e.w / 2, cy = e.h * 0.44, R = Math.hypot(e.w, e.h), n = 16; if (fade <= 0) return; g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < n; i++) { const a0 = e.t * 0.22 + (i / n) * TAU, w = (TAU / n) * 0.5; g.fillStyle = `rgba(255,214,90,${0.17 * fade})`; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R); g.lineTo(cx + Math.cos(a0 + w) * R, cy + Math.sin(a0 + w) * R); g.closePath(); g.fill(); }
        const gl = g.createRadialGradient(cx, cy, 0, cx, cy, Math.min(e.w, e.h) * 0.5); gl.addColorStop(0, `rgba(255,240,170,${0.85 * fade})`); gl.addColorStop(0.35, `rgba(255,200,60,${0.35 * fade})`); gl.addColorStop(1, 'rgba(255,170,0,0)'); g.fillStyle = gl; g.fillRect(0, 0, e.w, e.h);
        for (const p of sp.items) { if (!p.on) continue; const k = 1 - p.age / p.life; g.fillStyle = hsl(p.h, 100, 75, k * fade); g.save(); g.translate(p.x, p.y); g.rotate(p.r + p.age * p.vr); glint(g, 0, 0, p.s * (0.7 + k)); g.restore(); }
        g.globalCompositeOperation = 'source-over';
      },
      count: () => sp.live + (e.t < FX_DURATION ? 1 : 0),
    };
  },
};
