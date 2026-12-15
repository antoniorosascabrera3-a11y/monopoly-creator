/** Las 6 fichas 3D. Cada jugador recibe una según su posición en la partida (jugador 1 = payaso, 2 = clásico…),
 *  así todos los navegadores ven lo mismo sin tocar el estado del servidor.
 *  `yaw` gira el modelo para que su frente quede apuntando a +X (comprobado con renders de cada modelo). */
export const VEHICLES = [
  { id: 'payaso', name: 'Payaso', yaw: Math.PI / 2 },
  { id: 'clasico', name: 'Clásico', yaw: 0 },
  { id: 'deportivo', name: 'Deportivo', yaw: -Math.PI / 2 },
  { id: 'combi', name: 'Combi', yaw: Math.PI / 2 },
  { id: 'coupe', name: 'Coupé', yaw: Math.PI / 2 },
  { id: 'futurista', name: 'Futurista', yaw: Math.PI / 2 },
] as const;

export const vehicleFor = (playerIndex: number) => VEHICLES[((playerIndex % 6) + 6) % 6];
/** Largo de una ficha sola en su casilla (unidades del tablero; una casilla mide ~119). */
export const VEHICLE_LENGTH = 74;
