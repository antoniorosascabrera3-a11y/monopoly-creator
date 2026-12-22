import { describe, expect, it } from 'vitest';
import { FLAT_MARGIN_MS, HOP_MS, ROLL_MS, SETTLE_CAP_MS, landingMs, planDraw, revealBlocksActions, revealDue, revealMode } from '../src/lib/reveal';

// La carta de Suerte/Cofre debe salir en SU momento (cuando la ficha de esa tirada llega) y nunca encima de la tirada de otro jugador.
describe('carta de Suerte: cuándo y cómo se muestra', () => {
  it('el tiempo de llegada suma dados + saltos (con tope) solo en 3D', () => {
    expect(landingMs(true, 7, true)).toBe(ROLL_MS + 7 * HOP_MS);
    expect(landingMs(true, 40, true)).toBe(ROLL_MS + SETTLE_CAP_MS); // recorridos largos tienen tope
    expect(landingMs(true, 7, false)).toBe(ROLL_MS); // en 2D no hay recorrido de la ficha
    expect(landingMs(false, 7, true)).toBe(0); // sin tirada nueva no hay nada que esperar
  });

  it('carta en vivo: la saca el jugador en turno en esta misma jugada → se muestra, con plazo máximo', () => {
    const p = planDraw({ fxPlayer: 'a', mover: 'a', turnsAgo: 0, rolled: true, steps: 7, view3d: true });
    expect(p).toEqual({ live: true, show: true, waitMs: ROLL_MS + 7 * HOP_MS + SETTLE_CAP_MS });
    const flat = planDraw({ fxPlayer: 'a', mover: 'a', turnsAgo: 0, rolled: true, steps: 7, view3d: false });
    expect(flat.waitMs).toBe(ROLL_MS + FLAT_MARGIN_MS);
  });

  it('carta tardía (se perdió una actualización o hubo reconexión): ya no es "en vivo"', () => {
    // el estado ya pasó al turno de otro jugador
    expect(planDraw({ fxPlayer: 'a', mover: 'b', turnsAgo: 1, rolled: true, steps: 5, view3d: true })).toEqual({ live: false, show: true, waitMs: 0 });
    // pasaron varios turnos (tab dormida): ya solo queda en el historial, no se enseña
    expect(planDraw({ fxPlayer: 'a', mover: 'c', turnsAgo: 3, rolled: true, steps: 5, view3d: true }).show).toBe(false);
    // mismo turno pero la carta no es del jugador en turno (estado viejo): no es en vivo
    expect(planDraw({ fxPlayer: 'a', mover: 'b', turnsAgo: 0, rolled: false, steps: 0, view3d: true }).live).toBe(false);
  });

  it('solo una carta en vivo, en su tirada y sin otra en pantalla, usa la secuencia completa; lo demás es un aviso breve', () => {
    expect(revealMode({ live: true, sameRoll: true, otherShowing: false })).toBe('full');
    expect(revealMode({ live: true, sameRoll: false, otherShowing: false })).toBe('compact'); // otro jugador ya tiró
    expect(revealMode({ live: false, sameRoll: true, otherShowing: false })).toBe('compact'); // llegó tarde
    expect(revealMode({ live: true, sameRoll: true, otherShowing: true })).toBe('compact'); // ya hay una carta a pantalla completa
  });

  it('cuándo ya toca mostrarla', () => {
    const base = { sameRoll: true, live: true, view3d: true, settled: false, now: 1000, dueAt: 3000 };
    expect(revealDue(base)).toBe(false); // la ficha aún camina
    expect(revealDue({ ...base, settled: true })).toBe(true); // 3D: aterrizó
    expect(revealDue({ ...base, now: 3000 })).toBe(true); // se cumplió el plazo aunque el 3D no avise
    expect(revealDue({ ...base, view3d: false, settled: true })).toBe(false); // en 2D se usa solo el plazo
    expect(revealDue({ ...base, sameRoll: false })).toBe(true); // ya empezó otra tirada: no se espera más
  });

  it('mientras la carta está pendiente o tapa la pantalla no se aceptan jugadas', () => {
    expect(revealBlocksActions(true, null)).toBe(true);
    expect(revealBlocksActions(false, 'full')).toBe(true);
    expect(revealBlocksActions(false, 'compact')).toBe(false); // el aviso breve no bloquea
    expect(revealBlocksActions(false, null)).toBe(false);
  });
});
