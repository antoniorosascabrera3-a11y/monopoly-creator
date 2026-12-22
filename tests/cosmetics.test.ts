import { describe, expect, it } from 'vitest';
import {
  COSMETIC_ITEMS, DEFAULT_EQUIP, DIAMOND_CONFIG, DIAMOND_PRICE, EMOTE_PACKS, FREE_ITEMS, PREMIUM_PIECES, ROLL_SONGS, SHOP, TRAILS, WIN_FX,
  currencyOf, diamondsForMatch, isPackEmote, ownsEmote, packOfEmote, pieceItemId, shopItem, SONG_SECONDS,
} from '@engine/index.ts';

describe('catálogo de la tienda', () => {
  it('todos los ids son únicos', () => {
    const ids = SHOP.map((x) => x.id); expect(new Set(ids).size).toBe(ids.length);
  });
  it('los objetos de diamantes cuestan según su rareza y los gratuitos cuestan 0', () => {
    for (const it of COSMETIC_ITEMS) {
      if (it.free) { expect(it.price, it.id).toBe(0); continue; }
      expect(currencyOf(it), it.id).toBe('diamonds'); expect(it.price, it.id).toBe(DIAMOND_PRICE[it.rarity]);
    }
    for (const it of SHOP.filter((x) => !COSMETIC_ITEMS.includes(x) && !x.free)) { expect(currencyOf(it), it.id).toBe('coins'); expect(it.price).toBeGreaterThan(0); }
  });
  it('cada ficha premium tiene su objeto `pc_<id>` con el id de la pieza como valor', () => {
    for (const p of PREMIUM_PIECES) { const it = shopItem(pieceItemId(p.id)); expect(it?.type, p.id).toBe('piece'); expect(it?.value).toBe(p.id); expect(it?.rarity).toBe(p.rarity); }
    expect(SHOP.filter((x) => x.type === 'piece')).toHaveLength(PREMIUM_PIECES.length);
  });
  it('cada estela, efecto de victoria, canción y paquete está en la tienda; hay opción de "sin estela" y "sin canción" gratis', () => {
    for (const t of TRAILS) expect(shopItem(t.id)?.type, t.id).toBe('trail');
    for (const w of WIN_FX) expect(shopItem(w.id)?.type, w.id).toBe('winFx');
    for (const s of ROLL_SONGS) expect(shopItem(s.id)?.type, s.id).toBe('rollSound');
    for (const p of EMOTE_PACKS) expect(shopItem(p.id)?.type, p.id).toBe('emotePack');
    expect(shopItem('tr_none')?.free).toBe(true); expect(shopItem('rs_none')?.free).toBe(true);
    expect(FREE_ITEMS).toEqual(expect.arrayContaining(['tr_none', 'rs_none', 'rs_boombap', 'wf_conf']));
  });
  it('los efectos de victoria que ya existían conservan su id y su precio en monedas', () => {
    expect(shopItem('wf_conf')?.free).toBe(true);
    expect(currencyOf(shopItem('wf_fire')!)).toBe('coins'); expect(currencyOf(shopItem('wf_gold')!)).toBe('coins');
    expect(SHOP.filter((x) => x.id === 'wf_fire')).toHaveLength(1);
  });
  it('lo equipado por defecto existe y es gratis', () => {
    for (const [type, id] of Object.entries(DEFAULT_EQUIP)) { const it = shopItem(id); expect(it, `${type}:${id}`).toBeTruthy(); expect(it!.free, id).toBe(true); expect(it!.type).toBe(type); }
  });
  it('hay variedad real: al menos 12 fichas, 36 estelas, 25 efectos, 30 canciones y 4 paquetes de 8 emotes (los emotes no crecieron)', () => {
    expect(PREMIUM_PIECES.length).toBeGreaterThanOrEqual(12); expect(TRAILS.length).toBeGreaterThanOrEqual(36); expect(WIN_FX.length).toBeGreaterThanOrEqual(25);
    expect(ROLL_SONGS.length).toBeGreaterThanOrEqual(30); expect(EMOTE_PACKS).toHaveLength(4); for (const p of EMOTE_PACKS) expect(p.emotes).toHaveLength(8);
    const genres = new Set<string>(ROLL_SONGS.map((s) => s.genre)); for (const g of ['Phonk', 'Corrido', 'Rap']) expect(genres.has(g), g).toBe(true);
    expect(ROLL_SONGS.filter((s) => s.genre === 'Phonk').length).toBeGreaterThanOrEqual(2); expect(ROLL_SONGS.filter((s) => s.genre === 'Corrido').length).toBeGreaterThanOrEqual(3); expect(ROLL_SONGS.filter((s) => s.genre === 'Rap').length).toBeGreaterThanOrEqual(3);
    expect(SONG_SECONDS).toBeGreaterThanOrEqual(6);
  });
});

describe('emoticones por paquete', () => {
  const all = EMOTE_PACKS.flatMap((p) => p.emotes.map(([id]) => id));
  it('los ids de los emotes no se repiten entre paquetes ni chocan con los emotes sueltos', () => {
    expect(new Set(all).size).toBe(all.length);
    for (const id of all) expect(SHOP.some((x) => x.id === id), id).toBe(false);
  });
  it('un emote de paquete solo se puede usar con el paquete; uno suelto, con su propio objeto o si es gratis', () => {
    const none = new Set(FREE_ITEMS); const neon = new Set([...FREE_ITEMS, 'ep_neon']);
    expect(ownsEmote(none, 'ne_heart')).toBe(false); expect(ownsEmote(neon, 'ne_heart')).toBe(true); expect(ownsEmote(neon, 'px_heart')).toBe(false);
    expect(ownsEmote(none, 'em_gg')).toBe(true); expect(ownsEmote(none, 'em_fire')).toBe(false); expect(ownsEmote(new Set(['em_fire']), 'em_fire')).toBe(true);
    expect(packOfEmote('mg_dice')?.id).toBe('ep_tycoon'); expect(isPackEmote('em_gg')).toBe(false);
  });
});

describe('economía de diamantes', () => {
  it('una partida normal da poco; ganar y la primera victoria del día dan más', () => {
    const base = { abandoned: false, capped: false, win: false, firstWin: false };
    expect(diamondsForMatch(base)).toBe(DIAMOND_CONFIG.game);
    expect(diamondsForMatch({ ...base, win: true })).toBe(DIAMOND_CONFIG.game + DIAMOND_CONFIG.win);
    expect(diamondsForMatch({ ...base, win: true, firstWin: true })).toBe(DIAMOND_CONFIG.game + DIAMOND_CONFIG.win + DIAMOND_CONFIG.firstWinOfDay);
  });
  it('abandonar o pasar el tope casual diario no da nada', () => {
    expect(diamondsForMatch({ abandoned: true, capped: false, win: true, firstWin: true })).toBe(0);
    expect(diamondsForMatch({ abandoned: false, capped: true, win: true, firstWin: true })).toBe(0);
  });
  it('la progresión es razonable: un objeto común se alcanza en pocos días y uno legendario no es inmediato', () => {
    const perDay = 4 * DIAMOND_CONFIG.game + 2 * DIAMOND_CONFIG.win + DIAMOND_CONFIG.firstWinOfDay + DIAMOND_CONFIG.weekly / 7 + 3 * DIAMOND_CONFIG.daily / 3;
    expect(DIAMOND_PRICE.common / perDay).toBeLessThan(6); expect(DIAMOND_PRICE.legendary / perDay).toBeGreaterThan(30); expect(DIAMOND_PRICE.legendary / perDay).toBeLessThan(90);
  });
  it('las recompensas de temporada crecen con el rango y el tope del staff es finito', () => {
    const v = Object.values(DIAMOND_CONFIG.season); expect(v).toEqual([...v].sort((a, b) => a - b)); expect(DIAMOND_CONFIG.staffMax).toBeGreaterThan(0); expect(Number.isFinite(DIAMOND_CONFIG.staffMax)).toBe(true);
  });
});
