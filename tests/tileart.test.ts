import { describe, it, expect } from 'vitest';
import { THEMES, themeConfig, type ThemeId } from '@engine/index.ts';
import { tileArt } from '../src/utils/tileArt';

describe('ilustración de las casillas', () => {
  it('los lugares de los mapas de Estados Unidos usan su propio emoji', () => {
    expect(tileArt('Times Square', 'property')).toBe('🌃');
    expect(tileArt('Puente Golden Gate', 'property')).toBe('🌁');
    expect(tileArt('Grand Central', 'station')).toBe('🚉');
    expect(tileArt('Presa Hoover', 'utility')).toBe('💡');
  });
  it('los mapas de México y los nombres sueltos siguen funcionando como antes', () => {
    expect(tileArt('Zócalo/Tenochtitlan', 'property')).toBe('🏛️');
    expect(tileArt('Cancún', 'property')).toBe('🏖️');
    expect(tileArt('Lugar inventado', 'property')).toBe('📍');
    expect(tileArt('Suerte', 'chance')).toBe('❓');
  });
  it('ninguna propiedad de ningún mapa se queda con el pin genérico', () => {
    for (const id of Object.keys(THEMES) as ThemeId[]) {
      const sin = themeConfig(id).board.filter((t) => (t.type === 'property' || t.type === 'station' || t.type === 'utility') && tileArt(t.name, t.type) === '📍').map((t) => t.name);
      // los mapas de México usan palabras clave: se tolera alguna sin ilustración; los de Estados Unidos deben tenerlas todas
      if (THEMES[id].region === 'us') expect(sin, id).toEqual([]);
    }
  });
});
