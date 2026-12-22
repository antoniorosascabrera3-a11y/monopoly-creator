// Iconos (emoji) de cada estela, efecto y género musical de la tienda. Sin React para poder probarlos: cada tipo nuevo del catálogo necesita su icono aquí.
import { songById, winFxById, type ShopItem } from '@engine/index.ts';

/** Iconos por tipo de estela / efecto / género. Si un tipo nuevo no está aquí se usa uno genérico. */
export const GENRE: Record<string, string> = { Rap: '🎤', Phonk: '🏎️', Corrido: '🤠', Urbano: '🔊', Tropical: '💃', 'Electrónica': '🎛️', Chill: '☕', Rock: '🎸', Pop: '🎤', Jazz: '🎷', Latino: '🪘', Clásica: '🎻', Retro: '🕹️', Épica: '🥁', Folk: '🪕', Funk: '🕺', Country: '🐎' };
export const TRAIL_ICON: Record<string, string> = { smoke: '💨', sparks: '✨', neon: '🟣', stars: '⭐', rainbow: '🌈', fire: '🔥', coins: '🪙', diamonds: '💎', none: '🚫',
  bubbles: '🔵', leaves: '🍃', confetti: '🎊', rain: '🌧️', hearts: '💖', snow: '❄️', notes: '🎵', petals: '🌸', embers: '🌋', pixels: '👾', toxic: '☣️', clovers: '🍀', stardust: '🌟', fireflies: '🟡', dice: '🎲',
  lightning: '⚡', comet: '☄️', galaxy: '🌌', ice: '🧊', ghosts: '👻', skulls: '💀', bills: '💵', foods: '🍔', butterflies: '🦋', plasma: '🔮', void: '🕳️', sun: '☀️', cosmos: '🪐' };
export const FX_ICON: Record<string, string> = { confetti: '🎉', fireworks: '🎆', goldrain: '🪙', balloons: '🎈', neon: '🌀', sakura: '🌸', flames: '🔥', money: '💵', diamonds: '💎', lightning: '⚡', meteors: '☄️', aurora: '🌌', rgb: '💥',
  hearts: '💖', snow: '❄️', bubbles: '🫧', streamers: '🎊', stars: '⭐', rainbow: '🌈', digital: '🟩', crowns: '👑', lasers: '🪩', sunburst: '☀️', galaxy: '🪐', portal: '🔮' };

export const iconOf = (it: ShopItem): string => {
  if (it.type === 'trail') return TRAIL_ICON[it.value ?? 'none'] ?? '✨';
  if (it.type === 'winFx') return FX_ICON[winFxById(it.id).kind] ?? '🎉';
  if (it.type === 'rollSound') return it.id === 'rs_none' ? '🔇' : GENRE[songById(it.id)?.genre ?? ''] ?? '🎵';
  return '•';
};

