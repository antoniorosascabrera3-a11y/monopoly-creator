// Cartas especiales del Cofre de Comunidad: TODOS los números de equilibrio están aquí.
// Para ajustar el juego en futuras versiones basta con tocar este archivo.

export type SpecialId = 'potOfGold' | 'deathNote' | 'bazooka' | 'antidado' | 'pasoDoble'
  | 'swap' | 'freeze' | 'audit' | 'smartInvest' | 'repair' | 'mirror' | 'precisionDie' | 'emergencyBank' | 'luckSteal' | 'lastChance';
export const SPECIAL_IDS: SpecialId[] = ['pasoDoble', 'antidado', 'potOfGold', 'deathNote', 'bazooka', 'swap', 'freeze', 'audit', 'smartInvest', 'repair', 'mirror', 'precisionDie', 'emergencyBank', 'luckSteal', 'lastChance'];
/** Cartas ofensivas: el Espejo puede devolverlas y el nivel “seguro” (competitivo) las excluye. */
export const OFFENSIVE: SpecialId[] = ['deathNote', 'bazooka', 'swap', 'freeze', 'luckSteal'];
/** Nivel de cartas de la sala: seguro (sin ofensivas), normal o caos (salen mucho más). */
export type SpecialLevel = 'safe' | 'normal' | 'chaos';
export const SPECIAL_LEVELS: Record<SpecialLevel, { chance: number }> = { safe: { chance: 0.22 }, normal: { chance: 0.3 }, chaos: { chance: 0.55 } };

export const SPECIAL_CONFIG = {
  /** Probabilidad de que una casilla del Cofre entregue una carta especial en lugar de una tradicional. */
  drawChance: 0.3,
  /** Máximo de cartas especiales guardadas por jugador. Con el inventario lleno se saca una carta tradicional. */
  maxHeld: 4,
  /** Peso relativo de cada carta al salir una especial. Death Note y Bazooka son las menos frecuentes (≈11 % cada una). */
  weights: { pasoDoble: 16, antidado: 14, potOfGold: 14, deathNote: 6, bazooka: 6, swap: 8, freeze: 10, audit: 10, smartInvest: 10, repair: 8, mirror: 9, precisionDie: 8, emergencyBank: 9, luckSteal: 6, lastChance: 7 } as Record<SpecialId, number>,
  potOfGold: { turns: 4, rentBonusPct: 25 },
  deathNote: { rentMultiplier: 2, moneyLossPct: 20 },
  bazooka: { maxTargets: 2, moneyLoss: 250, maxHouses: 2 },
  antidado: { sides: 6 },
  pasoDoble: { multiplier: 2 },
  smartInvest: { turns: 3, refundPct: 15 },
  emergencyBank: { loan: 500, interestPct: 20, turns: 5 },
  lastChance: { aid: 300 },
  swap: {}, freeze: {}, audit: {}, repair: {}, mirror: {}, precisionDie: {}, luckSteal: {},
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
  swap: { id: 'swap', name: 'Intercambio', short: 'Cambia de lugar con un rival', text: 'Úsala después de lanzar: tu ficha y la de un rival intercambian casilla. Solo se resuelve la casilla de destino de quien la activa. No en la cárcel.' },
  freeze: { id: 'freeze', name: 'Congelación', short: 'Sin cartas en su turno', text: 'Un rival no podrá usar cartas especiales durante su siguiente turno.' },
  audit: { id: 'audit', name: 'Auditoría', short: 'Espía las cartas de un rival', text: 'Consulta las cartas especiales que guarda un rival hasta que termine tu turno.' },
  smartInvest: { id: 'smartInvest', name: 'Inversión inteligente', short: '15 % de vuelta al comprar', text: `Durante ${SPECIAL_CONFIG.smartInvest.turns} turnos, cada propiedad nueva que adquieras te devuelve el ${SPECIAL_CONFIG.smartInvest.refundPct} % de su precio.` },
  repair: { id: 'repair', name: 'Reparación', short: 'Recupera una casa destruida', text: 'Recupera gratis una casa que te destruyó una carta ofensiva, respetando las reglas de construcción (grupo completo, sin hipotecas, parejo).' },
  mirror: { id: 'mirror', name: 'Espejo', short: 'Devuelve el próximo ataque', text: 'Activa el escudo: el siguiente efecto ofensivo individual que recibas se le aplica al atacante. No se refleja de vuelta.' },
  precisionDie: { id: 'precisionDie', name: 'Dado de precisión', short: 'Eliges el resultado (1–6)', text: 'Antes de lanzar, elige el resultado de UN dado de 1 a 6: avanzas esas casillas en lugar del lanzamiento habitual.' },
  emergencyBank: { id: 'emergencyBank', name: 'Banco de emergencia', short: 'Préstamo de $500', text: `Recibes $${SPECIAL_CONFIG.emergencyBank.loan} ahora y debes devolver $${SPECIAL_CONFIG.emergencyBank.loan * (100 + SPECIAL_CONFIG.emergencyBank.interestPct) / 100} (20 % de interés) al empezar tu turno número ${SPECIAL_CONFIG.emergencyBank.turns} desde hoy. Solo un préstamo a la vez.` },
  luckSteal: { id: 'luckSteal', name: 'Robo de suerte', short: 'Roba una carta al azar', text: 'Quitas una carta especial al azar a un rival que tenga alguna.' },
  lastChance: { id: 'lastChance', name: 'Última oportunidad', short: 'Evita una bancarrota', text: `Pasiva: si vas a quebrar y el banco puede cubrir lo que te falta (hasta $${SPECIAL_CONFIG.lastChance.aid}), se usa sola y pagas tu deuda. Si falta más, se aplica la liquidación normal y no se gasta.` },
};

/** Para los efectos “sobre el próximo lanzamiento”. */
export type RollMod = 'anti' | 'double' | 'precise';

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
