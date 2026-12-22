import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { EMOTE_PACKS, PREMIUM_PIECES, TRAILS, WIN_FX } from '@engine/index.ts';
import { ParticleField, TRAIL_CAPACITY, TRAIL_KINDS, parseHue } from '../src/utils/fx3d';
import { FX_DURATION, FX_KINDS, VictoryFx, fxFade } from '../src/utils/victoryFx';
import { PREMIUM_BUILDERS, buildPremiumPiece } from '../src/utils/premiumPieces';
import { PIXEL_ART, hasEmoteArt } from '../src/components/EmoteArt';
import { fakeCtx, fakeDocument } from './helpers/fakeCanvas';

describe('catálogo ↔ dibujo: nada del catálogo se queda sin su arte', () => {
  it('cada estela del catálogo tiene su motor de partículas y al revés', () => {
    expect(new Set(TRAILS.map((t) => t.kind))).toEqual(new Set(TRAIL_KINDS));
  });
  it('cada efecto de victoria del catálogo tiene su animación y al revés', () => {
    expect(new Set(WIN_FX.map((w) => w.kind))).toEqual(new Set(FX_KINDS));
  });
  it('cada ficha premium tiene su constructor 3D y al revés', () => {
    expect(new Set(PREMIUM_PIECES.map((p) => p.id))).toEqual(new Set(PREMIUM_BUILDERS));
  });
  it('cada ficha premium tiene su miniatura PNG de 192×192', () => {
    for (const p of PREMIUM_PIECES) {
      const f = `public/pieces/${p.id}.png`; expect(existsSync(f), f).toBe(true);
      const b = readFileSync(f); expect(b.subarray(1, 4).toString(), f).toBe('PNG'); expect([b.readUInt32BE(16), b.readUInt32BE(20)], f).toEqual([192, 192]);
    }
  });
  it('cada emote de cada paquete tiene su dibujo animado (32 en total, sin dibujos sobrantes)', () => {
    const ids = EMOTE_PACKS.flatMap((p) => p.emotes.map(([id]) => id));
    expect(ids).toHaveLength(32); expect(new Set(ids).size).toBe(32);
    for (const id of ids) expect(hasEmoteArt(id), id).toBe(true);
    for (const p of EMOTE_PACKS) expect(p.emotes, p.id).toHaveLength(8);
  });
  it('los sprites del paquete Pixel son de 12×12 y solo usan colores de su paleta', () => {
    const pixel = EMOTE_PACKS.find((p) => p.id === 'ep_pixel')!.emotes.map(([id]) => id);
    expect(Object.keys(PIXEL_ART).sort()).toEqual([...pixel].sort());
    for (const [id, a] of Object.entries(PIXEL_ART)) {
      expect(a.rows, id).toHaveLength(12);
      for (const r of a.rows) { expect(r.length, id + ' ' + r).toBe(12); for (const ch of r) expect(ch === '.' || ch in a.pal, `${id}: '${ch}'`).toBe(true); }
      for (const c of Object.values(a.pal)) expect(c, id).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

describe('efectos de victoria (sin navegador, con semilla fija)', () => {
  for (const kind of FX_KINDS) {
    it(`${kind}: no genera números inválidos, no pasa de 800 partículas y termina`, () => {
      for (const [w, h] of [[390, 700], [1280, 720], [1920, 1080]]) {
        const fx = new VictoryFx(null, kind, { seed: 7, width: w, height: h }); const g = fakeCtx(); let peak = 0, drew = 0;
        for (let i = 0; i < 60 * 15 && !fx.finished; i++) {
          fx.step(1 / 60); peak = Math.max(peak, fx.count()); expect(Number.isFinite(fx.count())).toBe(true);
          if (i % 20 === 0) { fx.draw(g); drew++; }
        }
        expect(g.__bad, `${w}×${h}: ${g.__log.slice(0, 3).join(' | ')}`).toBe(0); expect(g.__calls).toBeGreaterThan(drew);
        expect(peak, `${w}×${h}`).toBeLessThanOrEqual(800); expect(fx.finished, `${w}×${h} no terminó`).toBe(true);
        if (fx.count() > 0) expect(fxFade(fx.env.t), `${w}×${h}: quedaron partículas y no se habían desvanecido`).toBe(0); // si el efecto no terminó solo, ya estaba invisible
        expect(fx.env.t).toBeLessThan(FX_DURATION + 5);
      }
    });
  }
  it('con `loop` nunca termina y vuelve a empezar', () => {
    const fx = new VictoryFx(null, 'confetti', { seed: 3, loop: true, width: 600, height: 400 }); let resets = 0, last = 0;
    for (let i = 0; i < 60 * 30; i++) { fx.step(1 / 60); if (fx.env.t < last) resets++; last = fx.env.t; }
    expect(fx.finished).toBe(false); expect(resets).toBeGreaterThanOrEqual(2);
  });
  it('con la misma semilla el efecto es idéntico', () => {
    const run = () => { const fx = new VictoryFx(null, 'fireworks', { seed: 11, width: 800, height: 600 }); const out: number[] = []; for (let i = 0; i < 300; i++) { fx.step(1 / 60); out.push(fx.count()); } return out.join(','); };
    expect(run()).toBe(run());
  });
});

describe('fichas RGB y estelas (con lienzos falsos)', () => {
  beforeAll(() => { vi.stubGlobal('document', fakeDocument()); });
  afterAll(() => { vi.unstubAllGlobals(); });

  it('el matiz guardado se interpreta bien y lo que no es número cae al arcoíris', () => {
    expect(parseHue('cycle')).toBe('cycle'); expect(parseHue('0')).toBe(0); expect(parseHue('200')).toBe(200); expect(parseHue('359')).toBe(359);
    expect(parseHue('360')).toBe(0); expect(parseHue('-5')).toBe(355); expect(parseHue(721)).toBe(1); // cualquier número se lleva a 0–359
    for (const bad of [undefined, null, '', 'rojo', 'NaN', 'Infinity']) expect(parseHue(bad as never), String(bad)).toBe('cycle');
  });
  for (const p of PREMIUM_PIECES) {
    it(`ficha ${p.id}: se construye, se anima sin números inválidos y se libera`, () => {
      for (const look of ['cycle', 120] as const) {
        const pc = buildPremiumPiece(p.id, look, true, 0.5);
        for (let t = 0; t < 12; t += 0.25) pc.update(t, 0.25);
        pc.root.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(pc.root); const sz = box.getSize(new THREE.Vector3());
        for (const v of [box.min, box.max]) for (const c of [v.x, v.y, v.z]) expect(Number.isFinite(c), `${p.id} ${look}`).toBe(true);
        expect(sz.y, p.id).toBeGreaterThan(8); expect(Math.max(sz.x, sz.z), p.id).toBeLessThan(120); // ni invisible ni más grande que una casilla
        pc.setLook(250); pc.setAnimated(false); pc.update(20, 0.1); pc.dispose();
      }
    });
  }
  it('las fichas normales no brillan ni cambian con el matiz: proyectan sombra de contacto y las RGB un resplandor de color', () => {
    for (const p of PREMIUM_PIECES) {
      const a = buildPremiumPiece(p.id, 'cycle', true, 0), b = buildPremiumPiece(p.id, 40, true, 0); a.update(2, 0.1); b.update(2, 0.1);
      const ga = a.root.children[0] as THREE.Mesh, gb = b.root.children[0] as THREE.Mesh; expect(ga.userData.ground, p.id).toBe(true);
      const ma = ga.material as THREE.MeshBasicMaterial, mb = gb.material as THREE.MeshBasicMaterial;
      if (p.style === 'normal') { expect(ma.color.getHex(), p.id).toBe(0xffffff); expect(mb.color.getHex(), p.id).toBe(0xffffff); } else { expect(ma.color.getHex() === mb.color.getHex(), p.id).toBe(false); }
      a.dispose(); b.dispose();
    }
  });
  for (const kind of TRAIL_KINDS) {
    it(`estela ${kind}: nunca supera su capacidad, sus partículas son finitas y se apaga sola`, () => {
      const f = new ParticleField(kind); const pos = f.points.geometry.getAttribute('position').array as Float32Array; let x = 0, peak = 0;
      for (let step = 0; step < 60 * 3; step++) { x += 2.5; f.move('a', x, 8, 0, 2.5, step * 0.01); if (step % 40 === 39) f.land(x, 6, 0, step * 0.01); f.update(1 / 60, 1); peak = Math.max(peak, f.alive); }
      expect(peak, kind).toBeGreaterThan(5); expect(peak, kind).toBeLessThanOrEqual(TRAIL_CAPACITY);
      for (let i = 0; i < pos.length; i++) expect(Number.isFinite(pos[i]), `${kind} pos[${i}]`).toBe(true);
      for (let i = 0; i < 60 * 4; i++) f.update(1 / 60, 1);
      expect(f.alive, kind).toBe(0); f.dispose();
    });
  }
});
