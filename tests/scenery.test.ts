import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOMS } from '../src/utils/rooms3d';
import { ROOM_OPTIONS, isHeavyRoom } from '../src/utils/roomList';
import { SCENERY_KEY, defaultScenery, hasChosenScenery, isScenery, readScenery, writeScenery } from '../src/lib/scenery';

const pub = (...p: string[]) => resolve(__dirname, '..', 'public', ...p);

describe('catálogo de mapas 3D', () => {
  it('cada mapa tiene vista previa (.jpg) y, salvo el estudio, su modelo .glb', () => {
    for (const r of ROOM_OPTIONS) {
      expect(existsSync(pub('rooms', `${r.id}.jpg`)), `falta public/rooms/${r.id}.jpg`).toBe(true);
      expect(statSync(pub('rooms', `${r.id}.jpg`)).size).toBeGreaterThan(5_000);
      if (r.id !== 'studio') expect(existsSync(pub('models', `${r.file}.glb`)), `falta public/models/${r.file}.glb`).toBe(true);
    }
  });
  it('el archivo y el peso anunciados coinciden con la configuración y con el modelo real', () => {
    for (const r of ROOM_OPTIONS) {
      if (r.id === 'studio') { expect(r.file).toBe(''); expect(r.mb).toBe(0); continue; }
      expect(ROOMS.find((x) => x.id === r.id)?.file).toBe(r.file);
      const real = statSync(pub('models', `${r.file}.glb`)).size / 1048576;
      expect(Math.abs(real - r.mb), `${r.id}: pesa ${real.toFixed(2)} MB y la lista dice ${r.mb}`).toBeLessThan(0.25);
    }
  });
  it('los ids son únicos, tienen nombre y descripción, y los más pesados se marcan', () => {
    expect(new Set(ROOM_OPTIONS.map((r) => r.id)).size).toBe(ROOM_OPTIONS.length);
    for (const r of ROOM_OPTIONS) { expect(r.label.length).toBeGreaterThan(3); expect(r.blurb.length).toBeGreaterThan(10); }
    expect(ROOM_OPTIONS.filter(isHeavyRoom).map((r) => r.id)).toEqual(['room3', 'room4', 'room7']);
  });
});

describe('preferencia de mapa 3D', () => {
  const mem = new Map<string, string>(); let coarse = false;
  beforeEach(() => {
    mem.clear(); coarse = false;
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('coarse') && coarse }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sin elección guardada: estudio en celulares y comedor en computadora', () => {
    expect(readScenery()).toBe('room1'); expect(hasChosenScenery()).toBe(false);
    coarse = true; expect(defaultScenery()).toBe('studio'); expect(readScenery()).toBe('studio');
  });
  it('guarda y recuerda la elección (misma clave que antes, para no perder lo que ya habían elegido)', () => {
    expect(SCENERY_KEY).toBe('mc.room3d');
    writeScenery('room5'); expect(mem.get('mc.room3d')).toBe('room5'); expect(readScenery()).toBe('room5'); expect(hasChosenScenery()).toBe(true);
  });
  it('ignora ids inválidos al guardar y al leer', () => {
    writeScenery('no-existe'); expect(mem.has('mc.room3d')).toBe(false);
    mem.set('mc.room3d', 'sala-borrada'); expect(readScenery()).toBe('room1'); expect(hasChosenScenery()).toBe(false);
    expect(isScenery('room7')).toBe(true); expect(isScenery(7)).toBe(false); expect(isScenery('')).toBe(false);
  });
  it('sin localStorage (modo privado estricto) no truena y usa el recomendado', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('bloqueado'); } });
    expect(() => writeScenery('room2')).not.toThrow(); expect(readScenery()).toBe('room1');
  });
});
