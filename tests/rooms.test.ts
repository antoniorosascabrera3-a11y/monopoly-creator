import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ROOMS, prepareRoom, type RoomDef } from '../src/utils/rooms3d';
import { ROOM_OPTIONS } from '../src/utils/roomList';

/** Habitación sintética (metros): suelo 6×6, mesa 1,6×0,9 con la cara superior a 0,75 m, maceta encima y una silla. */
function fakeRoom() {
  const g = new THREE.Group(); const mat = new THREE.MeshStandardMaterial();
  const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.name = name; m.position.set(x, y + h / 2, z); g.add(m); return m;
  };
  box('Floor_0', 6, 0.02, 6, 0.5, -0.02, 0.5);
  box('Wall_0', 6, 2.6, 0.1, 0.5, 0, -2.5);
  box('Mesa_Comedor', 1.6, 0.05, 0.9, 1.2, 0.7, 0.4);          // cara superior: y = 0.75
  box('Pot_Pot_0', 0.3, 0.3, 0.3, 1.2, 0.75, 0.4);             // maceta sobre la mesa
  box('Silla', 0.45, 0.05, 0.45, 1.2, 0.45, 1.2);              // asiento (por debajo de la mesa)
  return g;
}
const def: RoomDef = { id: 't', label: 't', file: 't', unitsPerMeter: 1, tableNames: /mesa|table/i, autoClean: true };

describe('habitaciones 3D', () => {
  it('detecta la mesa, la apoya en y=0 y centra el tablero', () => {
    const p = prepareRoom(fakeRoom(), def, 1500);
    expect(p.table.topY).toBeCloseTo(0.75, 2);
    expect(p.table.cx).toBeCloseTo(1.2, 2); expect(p.table.cz).toBeCloseTo(0.4, 2);
    expect(p.table.source).toBe('Mesa_Comedor');
    p.group.updateMatrixWorld(true);
    const top = new THREE.Box3(); p.group.traverse((o) => { if (o.name === 'Mesa_Comedor') top.setFromObject(o); });
    expect(top.max.y).toBeCloseTo(0, 3);                      // la cara superior queda en y = 0 (base del tablero)
    expect((top.min.x + top.max.x) / 2).toBeCloseTo(0, 3);    // centrada en x
    expect((top.min.z + top.max.z) / 2).toBeCloseTo(0, 3);    // y en z
  });
  it('el tablero cabe en la mesa y su escala es coherente', () => {
    const p = prepareRoom(fakeRoom(), def, 1500);
    expect(p.boardMeters).toBeGreaterThanOrEqual(0.45); expect(p.boardMeters).toBeLessThanOrEqual(0.9 * 0.95);
    expect(p.scale).toBeCloseTo(1500 / p.boardMeters, 3);
  });
  it('oculta la maceta que estorba sobre la mesa y deja lo demás', () => {
    const room = fakeRoom(); const p = prepareRoom(room, def, 1500);
    expect(p.hidden).toContain('Pot_Pot_0');
    const vis = new Map<string, boolean>(); room.traverse((o) => { if (o.name) vis.set(o.name, o.visible); });
    expect(vis.get('Pot_Pot_0')).toBe(false); expect(vis.get('Mesa_Comedor')).toBe(true); expect(vis.get('Silla')).toBe(true); expect(vis.get('Floor_0')).toBe(true);
  });
  it('respeta las reglas por habitación (hideNames) y los límites de cámara', () => {
    const room = fakeRoom(); const p = prepareRoom(room, { ...def, autoClean: false, hideNames: [/^Silla$/], maxCamHeightM: 2, maxCamRadiusM: 2 }, 1500);
    expect(p.hidden).toEqual(['Silla']);
    const m = 1500 / p.boardMeters; expect(p.camBox.max.y).toBeCloseTo(2 * m, 3); expect(p.camBox.max.x).toBeLessThanOrEqual(2 * m + 1e-6);
  });
  it('sin mesa reconocible no falla: usa el centro de la habitación', () => {
    const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(4, 0.02, 4), new THREE.MeshStandardMaterial()));
    const p = prepareRoom(g, def, 1500); expect(p.report.join(' ')).toMatch(/No se encontró una mesa/); expect(Number.isFinite(p.scale)).toBe(true);
  });
  it('el selector de la interfaz coincide con las habitaciones configuradas', () => {
    expect(ROOM_OPTIONS.map((r) => r.id).filter((i) => i !== 'studio').sort()).toEqual(ROOMS.map((r) => r.id).sort());
  });
});
