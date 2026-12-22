// Cuándo y cómo se muestra la carta que saca un jugador (Suerte / Cofre).
// Es lógica pura (sin React ni reloj) para poder probarla: el servidor decide qué carta sale; aquí solo se decide
// el MOMENTO y la FORMA en que cada pantalla la enseña, para que nunca aparezca sobre la tirada de otro jugador.

/** Tiempos de animación (ms): lo que tardan dados + salida de la ficha, y cada salto. Los efectos de dinero y sonido se sincronizan con ellos. */
export const ROLL_MS = 1050;
export const HOP_MS = 125;
/** Margen máximo que se espera a que la ficha 3D avise que ya aterrizó antes de mostrar la carta de todos modos. */
export const SETTLE_CAP_MS = 1500;
/** En 2D no hay recorrido de la ficha: basta un margen corto tras los dados. */
export const FLAT_MARGIN_MS = 150;

/** Milisegundos que tardan los dados y la ficha en llegar a su casilla. */
export function landingMs(rolled: boolean, steps: number, view3d: boolean): number {
  if (!rolled) return 0;
  return ROLL_MS + (view3d ? Math.min(SETTLE_CAP_MS, Math.max(0, steps) * HOP_MS) : 0);
}

export interface DrawPlan {
  /** La carta se sacó en ESTA jugada, por el jugador que tiene el turno. Si no, llegó tarde (se perdió una actualización o hubo reconexión). */
  live: boolean;
  /** ¿Vale la pena enseñarla? Una carta de hace varios turnos ya solo queda en el historial. */
  show: boolean;
  /** Cuánto esperar, desde que llegó el estado, para enseñarla como máximo (tope duro: la carta nunca queda pendiente más tiempo). */
  waitMs: number;
}

export function planDraw(i: { fxPlayer: string; mover: string | undefined; turnsAgo: number; rolled: boolean; steps: number; view3d: boolean }): DrawPlan {
  const live = i.fxPlayer === i.mover && i.turnsAgo === 0;
  if (!live) return { live: false, show: i.turnsAgo <= 1, waitMs: 0 };
  return { live: true, show: true, waitMs: landingMs(i.rolled, i.steps, i.view3d) + (i.view3d ? SETTLE_CAP_MS : FLAT_MARGIN_MS) };
}

/**
 * Forma de enseñarla:
 *  - "full": secuencia completa a pantalla completa (cofre/mazo → carta). Solo para una carta "en vivo", en su momento.
 *  - "compact": aviso breve y que no tapa nada. Se usa si ya empezó otra tirada, si la carta llegó tarde o si ya hay otra en pantalla.
 */
export function revealMode(i: { live: boolean; sameRoll: boolean; otherShowing: boolean }): 'full' | 'compact' {
  return i.live && i.sameRoll && !i.otherShowing ? 'full' : 'compact';
}

/** ¿Ya toca enseñarla? 3D: cuando la ficha aterrizó o se cumplió el tope. 2D (o carta tardía): al cumplirse el plazo. */
export function revealDue(i: { sameRoll: boolean; live: boolean; view3d: boolean; settled: boolean; now: number; dueAt: number }): boolean {
  if (!i.sameRoll) return true; // ya empezó otra tirada: no se espera más
  if (i.view3d && i.live && i.settled) return true;
  return i.now >= i.dueAt;
}

/** Mientras una carta está por mostrarse (o tapa la pantalla) no se aceptan jugadas: así nadie se adelanta a la carta. */
export function revealBlocksActions(pending: boolean, shown: 'full' | 'compact' | null): boolean {
  return pending || shown === 'full';
}
