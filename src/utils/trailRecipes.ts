// Recetas de las estelas nuevas: cada una describe cómo nacen, se mueven, cambian de tamaño y se desvanecen sus partículas.
// Las 8 estelas originales (humo, chispas, neón…) siguen programadas aparte en fx3d.ts. Las recetas solo usan texturas dibujadas con canvas
// o emoji del sistema, así que no hay imágenes que descargar.
import type * as THREE from 'three';
import { atlasSize, boltTex, bubbleTex, confettiTex, dropTex, emojiAtlas, flakeTex, pixelTex, ringTex, shardTex, sunTex } from './fxTex';
import { softDot, starTex, smokeTex } from './fxTex';

export type Fade = 'out' | 'late' | 'twinkle' | 'pulse';
export interface Recipe {
  /** Textura (o cuadrícula de emoji si hay `glyphs`). */
  tex: () => THREE.Texture;
  /** Emoji de la cuadrícula: cada partícula elige uno al azar. */
  glyphs?: readonly string[];
  additive: boolean;
  /** Unidades de recorrido entre partículas y partículas de la ráfaga al llegar. */
  step: number; burst: number;
  /** [mínimo, rango] de vida (s) y de tamaño inicial/final. */
  life: [number, number]; s0: [number, number]; s1: [number, number];
  /** Velocidad horizontal máxima (±) y vertical [mínima, rango]. */
  vh: number; vy: [number, number];
  /** Gravedad (unidades/s², positiva cae), freno horizontal por segundo, balanceo lateral, giro del plano y remolino del movimiento horizontal (rad/s). */
  grav: number; drag: number; sway?: number; spin: number; swirl?: number;
  /** Color: matices al azar (0–1) con saturación/luminosidad, o arcoíris, o un RGB fijo; sin nada, la textura se ve tal cual (emoji). */
  hues?: readonly number[]; rainbow?: boolean; sat?: number; light?: number; rgb?: readonly [number, number, number];
  fade: Fade;
  /** Multiplicador de dispersión en la ráfaga de llegada. */
  burstMul?: number;
}

const glyph = (key: string, list: readonly string[]) => ({ glyphs: list, tex: () => emojiAtlas(key, list) });

export const RECIPES = {
  hearts: { ...glyph('hearts', ['❤️', '💖', '💗', '💕', '🩷', '💜']), additive: false, step: 9, burst: 7, life: [1.1, 0.6], s0: [7, 3], s1: [15, 4], vh: 14, vy: [14, 14], grav: -6, drag: 1.2, sway: 18, spin: 0.8, fade: 'late' },
  snow: { tex: flakeTex, additive: false, step: 7, burst: 8, life: [1.5, 0.8], s0: [8, 4], s1: [5, 3], vh: 12, vy: [4, 8], grav: 12, drag: 0.8, sway: 22, spin: 1.8, rgb: [0.88, 0.96, 1], fade: 'late' },
  bubbles: { tex: bubbleTex, additive: false, step: 8, burst: 8, life: [1.2, 0.8], s0: [5, 3], s1: [15, 7], vh: 16, vy: [14, 16], grav: -5, drag: 1.1, sway: 20, spin: 0, rgb: [0.75, 0.95, 1], fade: 'late' },
  notes: { ...glyph('notes', ['♪', '♫', '♩', '♬']), additive: false, step: 11, burst: 6, life: [1.2, 0.6], s0: [11, 3], s1: [17, 4], vh: 16, vy: [12, 14], grav: -2, drag: 1.4, sway: 24, spin: 0.6, hues: [0.55, 0.85, 0.12, 0.38, 0.0], sat: 0.85, light: 0.66, fade: 'late' },
  leaves: { ...glyph('leaves', ['🍃', '🍂', '🍁']), additive: false, step: 10, burst: 7, life: [1.4, 0.8], s0: [9, 3], s1: [9, 3], vh: 18, vy: [2, 10], grav: 14, drag: 0.8, sway: 28, spin: 2.6, fade: 'late' },
  petals: { ...glyph('petals', ['🌸', '🌺', '🌷', '🌼', '🌹']), additive: false, step: 9, burst: 8, life: [1.4, 0.7], s0: [8, 3], s1: [9, 3], vh: 20, vy: [4, 12], grav: 10, drag: 0.9, sway: 26, spin: 2.2, fade: 'late' },
  confetti: { tex: confettiTex, additive: false, step: 5, burst: 14, life: [0.9, 0.7], s0: [6, 3], s1: [5, 2], vh: 40, vy: [20, 50], grav: 150, drag: 1.6, sway: 14, spin: 7, rainbow: true, sat: 0.95, light: 0.6, fade: 'late', burstMul: 1.4 },
  embers: { tex: softDot, additive: true, step: 5, burst: 9, life: [1, 0.9], s0: [5, 3], s1: [1, 1], vh: 18, vy: [16, 26], grav: -10, drag: 1, sway: 16, spin: 0, hues: [0.03, 0.06, 0.09, 0.11], sat: 1, light: 0.58, fade: 'twinkle' },
  lightning: { tex: boltTex, additive: true, step: 8, burst: 9, life: [0.25, 0.3], s0: [15, 6], s1: [8, 3], vh: 30, vy: [-6, 30], grav: 0, drag: 2.4, spin: 0.8, hues: [0.58, 0.6, 0.62, 0.15], sat: 0.7, light: 0.8, fade: 'twinkle', burstMul: 1.8 },
  comet: { tex: softDot, additive: true, step: 2.4, burst: 12, life: [0.55, 0.25], s0: [12, 3], s1: [1, 1], vh: 3, vy: [1, 3], grav: 0, drag: 3, spin: 0, hues: [0.55, 0.58, 0.62], sat: 0.85, light: 0.7, fade: 'out' },
  galaxy: { tex: starTex, additive: true, step: 4, burst: 12, life: [1.1, 0.7], s0: [6, 4], s1: [1, 1], vh: 26, vy: [2, 10], grav: 0, drag: 0.5, swirl: 4, spin: 1.2, hues: [0.7, 0.75, 0.82, 0.9, 0.58], sat: 0.9, light: 0.68, fade: 'twinkle', burstMul: 1.5 },
  pixels: { tex: pixelTex, additive: false, step: 5, burst: 10, life: [0.8, 0.4], s0: [7, 2], s1: [3, 1], vh: 12, vy: [10, 18], grav: 40, drag: 1, spin: 0, rainbow: true, sat: 1, light: 0.55, fade: 'late' },
  rain: { tex: dropTex, additive: false, step: 5, burst: 9, life: [0.7, 0.35], s0: [6, 2], s1: [5, 2], vh: 6, vy: [-30, 12], grav: 160, drag: 2, spin: 0, rgb: [0.45, 0.72, 1], fade: 'late' },
  toxic: { tex: bubbleTex, additive: false, step: 7, burst: 9, life: [1, 0.7], s0: [6, 3], s1: [14, 6], vh: 14, vy: [10, 14], grav: -4, drag: 1.2, sway: 14, spin: 0, rgb: [0.35, 1, 0.2], fade: 'late' },
  ice: { tex: shardTex, additive: true, step: 6, burst: 10, life: [0.9, 0.5], s0: [8, 4], s1: [3, 2], vh: 20, vy: [4, 16], grav: 22, drag: 1.4, spin: 2.4, hues: [0.52, 0.55, 0.58, 0.5], sat: 0.8, light: 0.8, fade: 'twinkle' },
  ghosts: { ...glyph('ghosts', ['👻']), additive: false, step: 14, burst: 5, life: [1.3, 0.5], s0: [7, 2], s1: [15, 3], vh: 12, vy: [10, 12], grav: -4, drag: 1.2, sway: 20, spin: 0.4, fade: 'late' },
  clovers: { ...glyph('clovers', ['🍀', '☘️']), additive: false, step: 9, burst: 7, life: [1.2, 0.6], s0: [8, 2], s1: [12, 3], vh: 18, vy: [8, 14], grav: -2, drag: 1.2, sway: 18, spin: 2, fade: 'late' },
  skulls: { ...glyph('skulls', ['💀', '☠️', '🦴']), additive: false, step: 12, burst: 6, life: [1.1, 0.5], s0: [8, 2], s1: [13, 3], vh: 18, vy: [6, 12], grav: 6, drag: 1.2, sway: 10, spin: 1.2, fade: 'late' },
  stardust: { tex: starTex, additive: true, step: 2.8, burst: 14, life: [0.8, 0.6], s0: [4.5, 2.5], s1: [0.6, 0.5], vh: 18, vy: [4, 14], grav: 10, drag: 1.4, spin: 3, hues: [0.12, 0.13, 0.15, 0.1], sat: 1, light: 0.7, fade: 'twinkle' },
  fireflies: { tex: softDot, additive: true, step: 10, burst: 6, life: [1.6, 0.9], s0: [6, 2], s1: [5, 2], vh: 20, vy: [0, 10], grav: -1, drag: 0.6, sway: 34, spin: 0, hues: [0.17, 0.2, 0.23], sat: 1, light: 0.6, fade: 'pulse' },
  plasma: { tex: ringTex, additive: true, step: 6, burst: 9, life: [0.9, 0.5], s0: [7, 3], s1: [16, 6], vh: 14, vy: [4, 14], grav: -2, drag: 1.2, sway: 10, spin: 0, hues: [0.83, 0.5, 0.88, 0.55], sat: 1, light: 0.6, fade: 'pulse' },
  bills: { ...glyph('bills', ['💵', '💸', '💴']), additive: false, step: 11, burst: 7, life: [1.3, 0.6], s0: [10, 3], s1: [11, 3], vh: 20, vy: [4, 14], grav: 22, drag: 0.9, sway: 26, spin: 2.4, fade: 'late' },
  foods: { ...glyph('foods', ['🍔', '🍟', '🌭', '🍩', '🌮', '🍕', '🍦', '🍰', '🥤']), additive: false, step: 12, burst: 6, life: [1.1, 0.5], s0: [9, 2], s1: [12, 3], vh: 18, vy: [20, 24], grav: 70, drag: 1, spin: 2.4, fade: 'late' },
  butterflies: { ...glyph('butterflies', ['🦋']), additive: false, step: 12, burst: 5, life: [1.5, 0.7], s0: [9, 2], s1: [12, 3], vh: 18, vy: [6, 10], grav: -2, drag: 0.7, sway: 38, spin: 0.9, fade: 'late' },
  void: { tex: smokeTex, additive: false, step: 7, burst: 8, life: [1, 0.6], s0: [10, 3], s1: [28, 8], vh: 10, vy: [3, 9], grav: -2, drag: 0.8, sway: 8, spin: 0.5, rgb: [0.22, 0.05, 0.38], fade: 'out' },
  sun: { tex: sunTex, additive: true, step: 9, burst: 6, life: [0.9, 0.5], s0: [7, 2], s1: [14, 4], vh: 8, vy: [2, 8], grav: -2, drag: 1, spin: 1.2, hues: [0.1, 0.12, 0.14], sat: 1, light: 0.62, fade: 'pulse' },
  cosmos: { ...glyph('cosmos', ['🪐', '☄️', '🌙', '⭐', '🚀', '🛸', '🌟', '💫']), additive: false, step: 12, burst: 6, life: [1.2, 0.5], s0: [8, 2], s1: [12, 3], vh: 22, vy: [6, 14], grav: 0, drag: 0.8, swirl: 2, spin: 1.6, fade: 'late' },
  dice: { ...glyph('dice', ['🎲']), additive: false, step: 12, burst: 5, life: [1.1, 0.4], s0: [9, 2], s1: [10, 2], vh: 22, vy: [26, 26], grav: 130, drag: 1.2, spin: 6, fade: 'late' },
} as const satisfies Record<string, Recipe>;

export type RecipeKind = keyof typeof RECIPES;
export const RECIPE_KINDS = Object.keys(RECIPES) as RecipeKind[];
export const recipeOf = (k: string): Recipe | undefined => (k in RECIPES ? (RECIPES as Record<string, Recipe>)[k] : undefined);
export const atlasCells = (r: Recipe) => (r.glyphs ? atlasSize(r.glyphs.length) : 0);
