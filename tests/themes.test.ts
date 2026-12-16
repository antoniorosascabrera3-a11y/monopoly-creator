import { describe, it, expect } from 'vitest';
import { extendedBoard, classicBoard, createGame, applyAction, classicConfig, sanitizeConfig, themeConfig, THEMES, type ThemeId } from '@engine/index.ts';

describe('mapas temáticos', () => {
  for (const id of Object.keys(THEMES) as ThemeId[]) {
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
  }
});
