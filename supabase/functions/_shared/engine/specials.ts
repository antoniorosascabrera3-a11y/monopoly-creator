// Cartas especiales del Cofre de Comunidad: TODOS los números de equilibrio están aquí.
// Para ajustar el juego en futuras versiones basta con tocar este archivo.

export type SpecialId = 'potOfGold' | 'deathNote' | 'bazooka' | 'antidado' | 'pasoDoble';
export const SPECIAL_IDS: SpecialId[] = ['pasoDoble', 'antidado', 'potOfGold', 'deathNote', 'bazooka'];

export const SPECIAL_CONFIG = {
  /** Probabilidad de que una casilla del Cofre entregue una carta especial en lugar de una tradicional. */
  drawChance: 0.3,
  /** Máximo de cartas especiales guardadas por jugador. Con el inventario lleno se saca una carta tradicional. */
  maxHeld: 4,
  /** Peso relativo de cada carta al salir una especial. Death Note y Bazooka son las menos frecuentes (≈11 % cada una). */
  weights: { pasoDoble: 28, antidado: 24, potOfGold: 25, deathNote: 12, bazooka: 11 } as Record<SpecialId, number>,
  potOfGold: { turns: 4, rentBonusPct: 25 },
  deathNote: { rentMultiplier: 2, moneyLossPct: 20 },
  bazooka: { maxTargets: 2, moneyLoss: 250, maxHouses: 2 },
  antidado: { sides: 6 },
  pasoDoble: { multiplier: 2 },
} as const;

export interface SpecialInfo { id: SpecialId; name: string; short: string; text: string }
export const SPECIALS: Record<SpecialId, SpecialInfo> = {
  potOfGold: {
    id: 'potOfGold', name: 'Pot of Gold', short: '+25 % de alquileres',
    text: `Durante tus siguientes ${SPECIAL_CONFIG.potOfGold.turns} turnos recibes un ${SPECIAL_CONFIG.potOfGold.rentBonusPct} % extra sobre cada alquiler que cobres. El extra lo paga el banco: tu rival paga lo normal.`,
  },
  deathNote: {
    id: 'deathNote', name: 'Death Note', short: 'Castiga a un rival',
    text: `Elige a un rival y una condena: paga el doble de alquiler la próxima vez que deba pagar renta, va directo a la cárcel, o pierde el ${SPECIAL_CONFIG.deathNote.moneyLossPct} % de su dinero. Solo una.`,
  },
  bazooka: {
    id: 'bazooka', name: 'Bazooka', short: 'Dinero y casas de 1–2 rivales',
    text: `Elige a 1 o 2 rivales: cada uno pierde hasta $${SPECIAL_CONFIG.bazooka.moneyLoss} y se destruyen hasta ${SPECIAL_CONFIG.bazooka.maxHouses} casas en total, las más cercanas a sus fichas. No toca terrenos ni dueños.`,
  },
  antidado: {
    id: 'antidado', name: 'Antidado', short: 'Retrocede con un dado',
    text: 'Actívala antes de lanzar: tu próximo lanzamiento usa un solo dado de seis caras y retrocedes esas casillas. Pasar por la Salida hacia atrás no da dinero.',
  },
  pasoDoble: {
    id: 'pasoDoble', name: 'Paso Doble', short: 'Avanzas el doble',
    text: `Actívala antes de lanzar: en tu próximo lanzamiento normal avanzas el doble de casillas. La Salida paga lo de siempre. No se combina con Antidado.`,
  },
};

/** Para los efectos “sobre el próximo lanzamiento”. */
export type RollMod = 'anti' | 'double';

/** Tiempos centralizados (en segundos). Los de lanzar y gestionar son configurables por sala (reglas). */
export const TIMER_CONFIG = {
  defaultRollSeconds: 20,
  defaultManageSeconds: 60,
  /** Tiempo que tiene cada postor para pujar o retirarse en una subasta. */
  auctionSeconds: 20,
  minSeconds: 5,
  maxSeconds: 600,
  /** La cuenta del turno de gestión empieza después de este margen + el tiempo estimado del recorrido de la ficha. */
  graceBaseMs: 1500,
  graceStepMs: 380,
  graceMaxMs: 9000,
  /** Una jugada manual que llega tarde por la red todavía se acepta durante este margen. */
  lateToleranceMs: 1500,
} as const;
