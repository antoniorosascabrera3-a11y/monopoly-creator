import type { Config } from './types.ts';
import { classicConfig } from './defaults.ts';

export type Mode = 'classic' | 'competitive' | 'strategic' | 'chaos' | 'fast' | 'millionaire' | 'survival' | 'custom';
export const MODES: Record<Mode, { name: string; text: string }> = {
  classic: { name: 'Clásico', text: 'Reglas tradicionales.' },
  competitive: { name: 'Competitivo', text: 'Reglas estandarizadas, temporizadores obligatorios y cartas sin efectos devastadores.' },
  strategic: { name: 'Estratégico', text: 'Cartas especiales equilibradas.' },
  chaos: { name: 'Caos', text: 'Muchas más cartas y eventos económicos frecuentes.' },
  fast: { name: 'Rápido', text: 'Partidas cortas y temporizadores reducidos.' },
  millionaire: { name: 'Millonario', text: 'Gana quien alcance primero un patrimonio de $4.000.' },
  survival: { name: 'Supervivencia', text: 'Eventos cada vez más exigentes (impuestos crecientes).' },
  custom: { name: 'Personalizado', text: 'Configuración libre del anfitrión.' },
};
/** Reglas fijas del modo competitivo: nadie puede cambiarlas (el servidor las impone en las salas clasificatorias). */
export const RANKED_RULES = { startMoney: 1500, goSalary: 200, goLandBonus: 0, auctions: true, mortgages: true, jailFine: 50, maxJailTurns: 3, maxDoubles: 3, maxTurns: 45, rollSeconds: 20, manageSeconds: 60, specialCards: true, specialLevel: 'safe' as const, events: false, eventEvery: 5, targetWealth: 0, survival: false, botReplace: false, mode: 'competitive' };

/** Cada modalidad es una configuración del mismo motor (no hay motores aparte). */
export function modeConfig(mode: Mode, base: Config = classicConfig()): Config {
  const c = structuredClone(base); const r = c.rules; r.mode = mode;
  switch (mode) {
    case 'classic': r.specialCards = false; r.events = false; break;
    case 'competitive': Object.assign(r, RANKED_RULES); c.board = classicConfig().board; c.cards = classicConfig().cards; break;
    case 'strategic': r.specialCards = true; r.specialLevel = 'normal'; r.events = false; break;
    case 'chaos': r.specialCards = true; r.specialLevel = 'chaos'; r.events = true; r.eventEvery = 3; break;
    case 'fast': r.startMoney = 1000; r.rollSeconds = 10; r.manageSeconds = 30; r.maxTurns = 20; r.specialCards = true; break;
    case 'millionaire': r.targetWealth = 4000; r.specialCards = true; break;
    case 'survival': r.events = true; r.eventEvery = 2; r.survival = true; r.specialCards = true; break;
    default: break;
  }
  return c;
}
