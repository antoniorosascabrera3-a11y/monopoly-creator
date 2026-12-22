import { describe, expect, it } from 'vitest';
import { SHOP, TRAILS, WIN_FX, ROLL_SONGS, currencyOf, PREMIUM_PIECES, shopItem } from '@engine/index.ts';
import { FX_ICON, GENRE, TRAIL_ICON, iconOf } from '../src/screens/store/icons';

describe('tienda: nada queda sin imagen', () => {
  it('cada estela y cada efecto de victoria tiene su icono, y cada género de canción también', () => {
    for (const t of TRAILS) expect(TRAIL_ICON[t.kind], `estela ${t.id} (${t.kind})`).toBeTruthy();
    for (const w of WIN_FX) expect(FX_ICON[w.kind], `efecto ${w.id} (${w.kind})`).toBeTruthy();
    for (const s of ROLL_SONGS) expect(GENRE[s.genre], `género ${s.genre} de ${s.id}`).toBeTruthy();
  });
  it('iconOf da un icono para todo lo que se dibuja con emoji', () => {
    for (const i of SHOP.filter((x) => ['trail', 'winFx', 'rollSound'].includes(x.type))) expect(iconOf(i).length, i.id).toBeGreaterThan(0);
  });
  it('los objetos de pago (monedas) y los premium (diamantes) tienen precio coherente con su moneda', () => {
    for (const i of SHOP) { if (i.free) { expect(i.price, i.id).toBe(0); continue; } expect(i.price, i.id).toBeGreaterThan(0); expect(['coins', 'diamonds']).toContain(currencyOf(i)); }
  });
  it('ya no existen colores de ficha ni emotes sueltos de pago', () => {
    expect(SHOP.some((i) => (i.type as string) === 'tokenColor')).toBe(false);
    expect(SHOP.filter((i) => i.type === 'emote' && !i.free)).toEqual([]);
  });
  it('toda pieza premium tiene su objeto en la tienda', () => { for (const p of PREMIUM_PIECES) expect(shopItem(`pc_${p.id}`)?.type, p.id).toBe('piece'); });
});
