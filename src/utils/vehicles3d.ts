import type { NormSpec } from './gltfLoader';
import { PIECES, pieceAssignments, pieceName, type PieceId } from '@engine/index.ts';

/** Largo de una ficha sola en su casilla (unidades del tablero; una casilla mide ~119). */
export const VEHICLE_LENGTH = 74;

/** Cómo colocar cada .glb: `yaw` gira el modelo para que su frente quede apuntando a +X (comprobado con renders),
 *  `fit` fija su tamaño. Los nombres y la lista de piezas válidas están en el motor (pieces.ts), compartidos con el servidor. */
const SPECS: Record<PieceId, Pick<NormSpec, 'yaw' | 'fit' | 'trim'>> = {
  payaso: { yaw: Math.PI / 2, fit: { axis: 'horizontal', size: VEHICLE_LENGTH }, trim: 0.001 },
  clasico: { yaw: 0, fit: { axis: 'horizontal', size: VEHICLE_LENGTH }, trim: 0.001 },
  deportivo: { yaw: -Math.PI / 2, fit: { axis: 'horizontal', size: VEHICLE_LENGTH }, trim: 0.001 },
  combi: { yaw: Math.PI / 2, fit: { axis: 'horizontal', size: VEHICLE_LENGTH }, trim: 0.001 },
  coupe: { yaw: Math.PI / 2, fit: { axis: 'horizontal', size: VEHICLE_LENGTH }, trim: 0.001 },
  futurista: { yaw: Math.PI / 2, fit: { axis: 'horizontal', size: VEHICLE_LENGTH }, trim: 0.001 },
  // Piezas hechas con scripts/generate_custom_tokens.py: frente hacia +Z en el .glb, y se miden por su dimensión mayor
  cadena: { yaw: Math.PI / 2, fit: { axis: 'max', size: 76 } },
  rubik: { yaw: 0, fit: { axis: 'max', size: 44 } },
  chuyin: { yaw: Math.PI / 2, fit: { axis: 'max', size: 92 } },
  caballo: { yaw: Math.PI / 2, fit: { axis: 'max', size: 80 } },
};

export const VEHICLES = PIECES.map((p) => ({ id: p.id, name: p.name, ...SPECS[p.id] }));
export const vehicleById = (id: PieceId) => VEHICLES.find((v) => v.id === id)!;
export { pieceAssignments, pieceName };
export const thumbUrl = (id: string) => `${import.meta.env.BASE_URL}pieces/${id}.png`;
