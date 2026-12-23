import { describe, it, expect } from 'vitest';
import { extendedBoard, classicBoard, sanitizeConfig, themeConfig, themeArt, themePreview, themeIdOfBoard, isThemeId, THEMES, THEME_ORDER, type ThemeId } from '@engine/index.ts';
import { US_THEMES } from '@engine/themesUs.ts';
import { GROUPS, GROUP_SIZE, GROUP_HEX, placeName, placeEmoji, type ThemeDef } from '@engine/themeDefs.ts';

const IDS = Object.keys(THEMES) as ThemeId[];
const US = Object.entries(US_THEMES) as [string, ThemeDef][];
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const dist = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

describe('mapas temáticos', () => {
  for (const id of IDS) {
    it(`${id}: conserva la estructura, sobrevive a sanitizeConfig y los nombres caben`, () => {
      const t = themeConfig(id), c = extendedBoard();
      expect(t.board).toHaveLength(48);
      t.board.forEach((x, i) => { expect(x.type).toBe(c[i].type); expect(x.price).toBe(c[i].price); expect(x.name.length).toBeLessThanOrEqual(30); });
      const s = sanitizeConfig(t);
      s.board.forEach((x, i) => { expect(x.name).toBe(t.board[i].name); expect(x.color).toBe(t.board[i].color); });
      expect(s.cards.map((x) => x.text)).toEqual(t.cards.map((x) => x.text));
      const names = t.board.filter((x) => x.type === 'property' || x.type === 'station' || x.type === 'utility').map((x) => x.name);
      expect(new Set(names).size).toBe(names.length); // sin casillas repetidas
    });

    it(`${id}: las cartas son coherentes (11 de Suerte y 10 de Caja, destinos válidos, importes en el texto)`, () => {
      const t = themeConfig(id);
      expect(t.cards.filter((c) => c.deck === 'chance')).toHaveLength(11);
      expect(t.cards.filter((c) => c.deck === 'chest')).toHaveLength(10);
      for (const c of t.cards) {
        expect(c.text.length).toBeGreaterThan(8); expect(c.text.length).toBeLessThanOrEqual(120);
        if (c.effect === 'moveTo') { expect(c.to).toBeGreaterThanOrEqual(0); expect(c.to).toBeLessThan(48); if (c.to !== 0) expect(['property', 'station', 'utility']).toContain(t.board[c.to!].type); }
        if (c.effect === 'money' || c.effect === 'payAll' || c.effect === 'collectFromAll') expect(c.text, c.text).toContain(`$${Math.abs(c.amount!)}`);
        if (c.effect === 'moveBack') expect(c.text).toContain(String(c.amount));
      }
      expect(t.cards.filter((c) => c.effect === 'jailFree')).toHaveLength(2);
      expect(t.cards.filter((c) => c.effect === 'goToJail')).toHaveLength(2);
    });

    it(`${id}: 12 colores distintos y los grupos vecinos se distinguen`, () => {
      const t = themeConfig(id), seq: string[] = [];
      for (const x of t.board) if (x.type === 'property' && !seq.includes(x.color!)) seq.push(x.color!);
      expect(seq).toHaveLength(12);
      for (const c of seq) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
      for (let i = 0; i < 12; i++) expect(dist(seq[i], seq[(i + 1) % 12]), `${seq[i]} vs ${seq[(i + 1) % 12]}`).toBeGreaterThan(55);
      const sizes = new Map<string, number>(); for (const x of t.board) if (x.type === 'property') sizes.set(x.color!, (sizes.get(x.color!) ?? 0) + 1);
      for (const [color, n] of sizes) expect([2, 3], color).toContain(n); // grupos de 2 o 3
    });

    it(`${id}: se reconoce el mapa por su tablero`, () => { expect(themeIdOfBoard(themeConfig(id).board)).toBe(id); });
    it(`${id}: la vista previa lista las 30 propiedades por grupo`, () => {
      const p = themePreview(id); expect(p).toHaveLength(12); expect(p.flatMap((g) => g.places)).toHaveLength(30);
    });
  }

  it('el tablero clásico, el ampliado y uno personalizado no se confunden con un mapa', () => {
    expect(themeIdOfBoard(classicBoard())).toBeNull(); expect(themeIdOfBoard(extendedBoard())).toBeNull();
    const t = themeConfig('nyc').board.map((x, i) => (i === 45 ? { ...x, name: 'Otra' } : x)); expect(themeIdOfBoard(t)).toBeNull();
  });

  it('hay 12 mapas de Estados Unidos y 2 de México, todos en el orden de la pantalla', () => {
    expect(US).toHaveLength(12); expect(IDS).toHaveLength(14); expect([...THEME_ORDER].sort()).toEqual([...IDS].sort());
    expect(THEME_ORDER.every(isThemeId)).toBe(true); expect(isThemeId('classic')).toBe(false); expect(isThemeId('constructor')).toBe(false);
    for (const id of IDS) { const i = THEMES[id]; expect(i.name.length).toBeGreaterThan(2); expect(i.desc).toContain('48 casillas'); expect(i.icon.length).toBeGreaterThan(0); expect(['mx', 'us']).toContain(i.region); }
    expect(new Set(IDS.map((id) => THEMES[id].name)).size).toBe(14); // sin nombres repetidos
  });

  it('los mapas de Estados Unidos no se parecen entre sí (pocos lugares compartidos)', () => {
    for (const [a, da] of US) for (const [b, db] of US) {
      if (a >= b) continue;
      const na = new Set(themeConfig(a as ThemeId).board.filter((x) => x.type === 'property').map((x) => x.name));
      const shared = themeConfig(b as ThemeId).board.filter((x) => x.type === 'property' && na.has(x.name)).length;
      expect(shared, `${da.name} y ${db.name} comparten demasiado`).toBeLessThanOrEqual(4);
    }
  });

  describe('formato compacto de los mapas de Estados Unidos', () => {
    for (const [id, d] of US) {
      it(`${id}: cada grupo, estación y servicio está completo y con emoji`, () => {
        for (const g of GROUPS) { expect(d.groups[g], `${id}/${g}`).toHaveLength(GROUP_SIZE[g]); }
        expect(d.stations).toHaveLength(4); expect(d.utilities).toHaveLength(2);
        const all = [...GROUPS.flatMap((g) => d.groups[g]), ...d.stations, ...d.utilities];
        for (const p of all) { expect(p.split('|'), p).toHaveLength(2); expect(placeName(p).length, p).toBeGreaterThan(2); expect(placeName(p).length, p).toBeLessThanOrEqual(26); expect(placeEmoji(p), p).toBeTruthy(); expect(themeArt(placeName(p)), p).toBeTruthy(); }
        expect(new Set(all.map(placeName)).size).toBe(all.length);
        if (d.palette) { for (const g of Object.keys(d.palette)) expect(GROUPS).toContain(g); }
      });
      it(`${id}: las casillas de las cartas «Avanza hasta» existen en el tablero`, () => {
        const names = new Set(themeConfig(id as ThemeId).board.map((x) => x.name));
        for (const m of d.cards.moves) expect(names.has(m), m).toBe(true);
        expect(new Set(d.cards.moves).size).toBe(3);
      });
    }

    it('un mismo lugar lleva el mismo emoji en todos los mapas', () => {
      const seen = new Map<string, string>();
      for (const [id, d] of US) for (const p of [...GROUPS.flatMap((g) => d.groups[g]), ...d.stations, ...d.utilities]) {
        const n = placeName(p), e = placeEmoji(p)!;
        if (seen.has(n)) expect(seen.get(n), `${id}: ${n}`).toBe(e); else seen.set(n, e);
      }
    });

    it('los emoji son de versiones de Unicode antiguas (se ven en Windows 10 y en Android viejos) y sin banderas', () => {
      const bad = /[\u{1FA70}-\u{1FAFF}\u{1F1E6}-\u{1F1FF}]/u; // Unicode 13+ (🪨 🪑 🫀…) y banderas (Windows las muestra como letras)
      for (const [id, d] of US) for (const p of [...GROUPS.flatMap((g) => d.groups[g]), ...d.stations, ...d.utilities, d.icon]) expect(bad.test(p), `${id}: ${p}`).toBe(false);
    });

    it('los colores de las paletas propias son válidos y se distinguen de los demás', () => {
      for (const [id, d] of US) if (d.palette) for (const [g, hex] of Object.entries(d.palette)) { expect(hex, `${id}/${g}`).toMatch(/^#[0-9a-f]{6}$/i); expect(hex.toLowerCase()).not.toBe(GROUP_HEX[g as keyof typeof GROUP_HEX]); }
    });

    it('lugares que no son de un mapa de Estados Unidos no tienen emoji propio', () => {
      expect(themeArt('Zócalo/Tenochtitlan')).toBeUndefined(); expect(themeArt('')).toBeUndefined(); expect(themeArt('Times Square')).toBe('🌃');
    });
  });
});
