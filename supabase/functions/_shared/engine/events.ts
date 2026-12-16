// Eventos económicos globales (partidas casuales; desactivados en competitivo). Todo configurable aquí.
export type EventKind = 'crisis' | 'boom' | 'subsidy' | 'taxDay' | 'festival' | 'lottery' | 'freeze';
export const EVENT_CONFIG: Record<EventKind, { name: string; text: string; rounds: number; weight: number }> = {
  crisis: { name: 'Crisis inmobiliaria', text: 'Los alquileres bajan un 25 % durante 2 rondas.', rounds: 2, weight: 14 },
  boom: { name: 'Auge económico', text: 'Los alquileres suben un 20 % durante 2 rondas.', rounds: 2, weight: 14 },
  subsidy: { name: 'Subsidio de construcción', text: 'Construir cuesta un 30 % menos durante 1 ronda.', rounds: 1, weight: 14 },
  taxDay: { name: 'Día de impuestos', text: 'Todos pagan al banco el 5 % de su dinero disponible.', rounds: 0, weight: 12 },
  festival: { name: 'Festival de inversiones', text: 'Las propiedades libres tienen 15 % de descuento durante 1 ronda.', rounds: 1, weight: 14 },
  lottery: { name: 'Lotería bancaria', text: 'El banco entrega $200 al jugador con menor patrimonio.', rounds: 0, weight: 10 },
  freeze: { name: 'Congelamiento inmobiliario', text: 'Durante 1 ronda no se pueden construir casas ni hoteles.', rounds: 1, weight: 12 },
};
export const EVENT_PARAMS = { rentCrisis: 0.75, rentBoom: 1.2, buildSubsidy: 0.7, festival: 0.85, taxPct: 5, taxPctGrowthSurvival: 2, lotteryPrize: 200 } as const;
export interface ActiveEvent { kind: EventKind; until: number }
