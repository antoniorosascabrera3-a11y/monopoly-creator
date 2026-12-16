// Catálogo de cosméticos premium: fichas RGB, estelas, efectos de victoria, canciones al tirar y paquetes de emoticones.
// Se compran con DIAMANTES 💎 (moneda virtual que solo se gana jugando o por el staff; todavía no hay compras con dinero real).
// Este archivo solo tiene DATOS (ids, nombres, precios): cómo se dibuja o suena cada cosa está en el cliente (src/utils, src/lib/songs).
import { PREMIUM_PIECES, pieceItemId } from './pieces.ts';
import type { ShopItem } from './progression.ts';

export type Rarity = ShopItem['rarity'];
/** Precio en diamantes por rareza (propuesta de balance; se cambia aquí y en ningún otro sitio). */
export const DIAMOND_PRICE: Record<Rarity, number> = { common: 100, rare: 250, epic: 600, legendary: 1200 };
const d = (id: string, type: ShopItem['type'], name: string, rarity: Rarity, value?: string): ShopItem => ({ id, type, name, rarity, value, price: DIAMOND_PRICE[rarity], currency: 'diamonds' });

/* ───────── Estelas (rastro de partículas que deja la ficha al moverse) ───────── */
export const TRAILS = [
  { id: 'tr_smoke', kind: 'smoke', name: 'Humo', rarity: 'common', desc: 'Una estela suave de humo gris.' },
  { id: 'tr_sparks', kind: 'sparks', name: 'Chispas', rarity: 'rare', desc: 'Chispas doradas que saltan a tu paso.' },
  { id: 'tr_neon', kind: 'neon', name: 'Neón', rarity: 'rare', desc: 'Puntos de luz que cambian de color.' },
  { id: 'tr_stars', kind: 'stars', name: 'Estrellas', rarity: 'rare', desc: 'Estrellitas que titilan y se apagan.' },
  { id: 'tr_rainbow', kind: 'rainbow', name: 'Arcoíris', rarity: 'epic', desc: 'Un rastro con todos los colores.' },
  { id: 'tr_fire', kind: 'fire', name: 'Fuego', rarity: 'epic', desc: 'Llamas que se elevan detrás de tu ficha.' },
  { id: 'tr_coins', kind: 'coins', name: 'Monedas', rarity: 'epic', desc: 'Monedas doradas que caen girando.' },
  { id: 'tr_diamonds', kind: 'diamonds', name: 'Diamantes', rarity: 'legendary', desc: 'Gemas que brillan y se desvanecen.' },
] as const;
export type TrailKind = (typeof TRAILS)[number]['kind'];
export const trailById = (id: string | undefined) => TRAILS.find((t) => t.id === id) ?? null;

/* ───────── Efectos de victoria (los ve toda la sala cuando ganas) ───────── */
export const WIN_FX = [
  { id: 'wf_conf', kind: 'confetti', name: 'Confeti', rarity: 'common', coins: true, free: true, desc: 'El clásico confeti de colores.' },
  { id: 'wf_fire', kind: 'fireworks', name: 'Fuegos artificiales', rarity: 'epic', coins: true, desc: 'Estallidos de fuegos artificiales.' },
  { id: 'wf_gold', kind: 'goldrain', name: 'Lluvia de oro', rarity: 'legendary', coins: true, desc: 'Monedas de oro cayendo sin parar.' },
  { id: 'wf_balloons', kind: 'balloons', name: 'Globos', rarity: 'common', desc: 'Globos de colores que suben flotando.' },
  { id: 'wf_neon', kind: 'neon', name: 'Onda neón', rarity: 'rare', desc: 'Ondas de neón que se expanden desde el centro.' },
  { id: 'wf_sakura', kind: 'sakura', name: 'Pétalos', rarity: 'rare', desc: 'Pétalos de cerezo que caen mecidos por el viento.' },
  { id: 'wf_flames', kind: 'flames', name: 'Llamas', rarity: 'rare', desc: 'Una pared de llamas sube desde abajo.' },
  { id: 'wf_money', kind: 'money', name: 'Lluvia de billetes', rarity: 'rare', desc: 'Billetes verdes volando por toda la pantalla.' },
  { id: 'wf_diamonds', kind: 'diamonds', name: 'Lluvia de diamantes', rarity: 'epic', desc: 'Diamantes que brillan al caer.' },
  { id: 'wf_lightning', kind: 'lightning', name: 'Tormenta eléctrica', rarity: 'epic', desc: 'Relámpagos y destellos de tormenta.' },
  { id: 'wf_meteors', kind: 'meteors', name: 'Meteoritos', rarity: 'epic', desc: 'Una lluvia de meteoros cruza el cielo.' },
  { id: 'wf_aurora', kind: 'aurora', name: 'Aurora boreal', rarity: 'legendary', desc: 'Cortinas de luz verde, azul y violeta.' },
  { id: 'wf_rgb', kind: 'rgb', name: 'Explosión RGB', rarity: 'legendary', desc: 'Una explosión de luz con todos los colores.' },
] as const;
export type WinFxKind = (typeof WIN_FX)[number]['kind'];
export const winFxById = (id: string | undefined) => WIN_FX.find((w) => w.id === id) ?? WIN_FX[0];

/* ───────── Canciones al tirar los dados (originales, sintetizadas en el navegador; sin material con derechos de autor) ───────── */
export const ROLL_SONGS = [
  { id: 'rs_boombap', genre: 'Rap', name: 'Boom Bap', bpm: 90, rarity: 'common', free: true, desc: 'Rap clásico de los 90: bombo seco, caja polvorienta y piano.' },
  { id: 'rs_oldschool', genre: 'Rap', name: 'Rap Old School', bpm: 100, rarity: 'rare', desc: 'Bajo eléctrico, palmas y sintetizador de la vieja escuela.' },
  { id: 'rs_trap', genre: 'Rap', name: 'Trap 808', bpm: 140, rarity: 'epic', desc: 'Bajos 808 profundos, hi-hats veloces y campanas.' },
  { id: 'rs_phonk1', genre: 'Phonk', name: 'Phonk Nocturno', bpm: 136, rarity: 'rare', desc: 'Cowbell oscura y bajo distorsionado para manejar de noche.' },
  { id: 'rs_phonk2', genre: 'Phonk', name: 'Drift Phonk', bpm: 142, rarity: 'epic', desc: 'Más rápido y agresivo: bajo deslizante y cencerro a todo.' },
  { id: 'rs_corrido', genre: 'Corrido', name: 'Corrido Norteño', bpm: 118, rarity: 'rare', desc: 'Acordeón, bajo sexto y tololoche en una polka norteña.' },
  { id: 'rs_tumbado', genre: 'Corrido', name: 'Corrido Tumbado', bpm: 96, rarity: 'epic', desc: 'Guitarras acústicas, requinto y bajo pesado, estilo tumbado.' },
  { id: 'rs_banda', genre: 'Corrido', name: 'Banda Sinaloense', bpm: 104, rarity: 'rare', desc: 'Tuba, metales y redoble de banda.' },
  { id: 'rs_mariachi', genre: 'Corrido', name: 'Mariachi', bpm: 108, rarity: 'rare', desc: 'Trompetas en terceras, vihuela y guitarrón.' },
  { id: 'rs_reggaeton', genre: 'Urbano', name: 'Reggaetón', bpm: 94, rarity: 'rare', desc: 'Dembow, bajo y sintetizador pegajoso.' },
  { id: 'rs_cumbia', genre: 'Tropical', name: 'Cumbia', bpm: 92, rarity: 'common', desc: 'Güiro, bajo tumbao y acordeón.' },
  { id: 'rs_synthwave', genre: 'Electrónica', name: 'Synthwave', bpm: 112, rarity: 'epic', desc: 'Arpegios ochenteros y caja con reverb.' },
  { id: 'rs_lofi', genre: 'Chill', name: 'Lo-fi', bpm: 78, rarity: 'common', desc: 'Piano eléctrico suave con crepitar de vinilo.' },
  { id: 'rs_edm', genre: 'Electrónica', name: 'EDM Drop', bpm: 128, rarity: 'epic', desc: 'Subida, caída y sintetizadores a todo volumen.' },
] as const;
export type RollSongId = (typeof ROLL_SONGS)[number]['id'];
export const songById = (id: string | undefined) => ROLL_SONGS.find((s) => s.id === id) ?? null;
export const FREE_SONG = 'rs_boombap';
/** Duración aproximada de una canción al tirar, en segundos (cada una dura 8–10 s según el compás). */
export const SONG_SECONDS = 8;

/* ───────── Paquetes de emoticones (cada paquete tiene 8 emotes animados) ───────── */
export const EMOTE_PACKS = [
  { id: 'ep_neon', name: 'Neón', rarity: 'rare', desc: 'Íconos de neón que brillan y pulsan.', emotes: [['ne_heart', 'Corazón'], ['ne_star', 'Estrella'], ['ne_like', 'Me gusta'], ['ne_fire', 'Fuego'], ['ne_crown', 'Corona'], ['ne_skull', 'Calavera'], ['ne_rocket', 'Cohete'], ['ne_dollar', 'Dólar']] },
  { id: 'ep_pixel', name: 'Pixel', rarity: 'rare', desc: 'Sprites de píxeles al estilo de los juegos clásicos.', emotes: [['px_heart', 'Corazón'], ['px_coin', 'Moneda'], ['px_gem', 'Gema'], ['px_skull', 'Calavera'], ['px_ghost', 'Fantasma'], ['px_star', 'Estrella'], ['px_sword', 'Espada'], ['px_crown', 'Corona']] },
  { id: 'ep_jelly', name: 'Gelatina', rarity: 'epic', desc: 'Caritas de gelatina que se estiran y rebotan.', emotes: [['jl_happy', 'Feliz'], ['jl_laugh', 'Risa'], ['jl_cry', 'Llanto'], ['jl_angry', 'Enojo'], ['jl_love', 'Amor'], ['jl_cool', 'Genial'], ['jl_sleep', 'Sueño'], ['jl_shock', 'Susto']] },
  { id: 'ep_tycoon', name: 'Magnate', rarity: 'epic', desc: 'Emotes del mundo de los bienes raíces.', emotes: [['mg_hat', 'Sombrero'], ['mg_bag', 'Bolsa de dinero'], ['mg_house', 'Casa'], ['mg_hotel', 'Hotel'], ['mg_jail', 'Cárcel'], ['mg_dice', 'Dados'], ['mg_key', 'Llave'], ['mg_rich', '¡Rico!']] },
] as const;
export type EmotePackId = (typeof EMOTE_PACKS)[number]['id'];
export const packById = (id: string | undefined) => EMOTE_PACKS.find((p) => p.id === id) ?? null;
/** Paquete al que pertenece un emote animado (null si es un emote suelto de la tienda básica). */
export const packOfEmote = (emoteId: string) => EMOTE_PACKS.find((p) => p.emotes.some(([id]) => id === emoteId)) ?? null;
export const isPackEmote = (id: string) => !!packOfEmote(id);
export const packEmoteName = (emoteId: string) => packOfEmote(emoteId)?.emotes.find(([id]) => id === emoteId)?.[1] ?? emoteId;
/** ¿Puede usar este emote quien tiene estos objetos? Los sueltos, si los compró (o son gratis); los de paquete, si tiene el paquete. */
export const ownsEmote = (owned: { has(id: string): boolean }, emoteId: string) => { const pk = packOfEmote(emoteId); return pk ? owned.has(pk.id) : owned.has(emoteId); };

/* ───────── Objetos de la tienda de diamantes ───────── */
export const COSMETIC_ITEMS: ShopItem[] = [
  ...PREMIUM_PIECES.map((p) => d(pieceItemId(p.id), 'piece', p.name, p.rarity, p.id)),
  { id: 'tr_none', type: 'trail', name: 'Sin estela', rarity: 'common', value: 'none', price: 0, free: true },
  ...TRAILS.map((t) => d(t.id, 'trail', t.name, t.rarity, t.kind)),
  ...WIN_FX.filter((w) => !('coins' in w)).map((w) => d(w.id, 'winFx', w.name, w.rarity, w.kind)),
  ...ROLL_SONGS.map((s) => ('free' in s ? { id: s.id, type: 'rollSound' as const, name: s.name, rarity: s.rarity, value: s.genre, price: 0, free: true } : d(s.id, 'rollSound', s.name, s.rarity, s.genre))),
  { id: 'rs_none', type: 'rollSound', name: 'Sin canción', rarity: 'common', value: 'none', price: 0, free: true },
  ...EMOTE_PACKS.map((p) => d(p.id, 'emotePack', `Paquete ${p.name}`, p.rarity, p.id)),
];
