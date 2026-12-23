import { T } from '../lib/i18n';
/** Lista ligera de escenarios para el selector (sin importar Three.js). Los ajustes de cada habitación están en rooms3d.ts.
 *  `file`: nombre del modelo en public/models/ (el estudio no tiene). `mb`: peso aproximado de la descarga.
 *  La vista previa de cada escenario es public/rooms/<id>.jpg. */
export const ROOM_OPTIONS = [
  { id: 'studio', label: T('Estudio minimalista'), file: '', mb: 0, blurb: T('Fondo limpio y sin muebles. El más ligero: ideal para celulares.') },
  { id: 'room1', label: T('Comedor moderno'), file: 'room1', mb: 0.6, blurb: T('Mesa de mármol claro en un comedor luminoso.') },
  { id: 'room2', label: T('Sala de juegos'), file: 'room2', mb: 2.2, blurb: T('Mesa de madera oscura con una taza de café y un sofá claro al fondo.') },
  { id: 'room3', label: T('Dormitorio'), file: 'room3', mb: 3.5, blurb: T('Dormitorio con cajas, un teclado y detalles naranjas; el tablero va sobre la mesita.') },
  { id: 'room4', label: T('Cuarto al atardecer'), file: 'room4', mb: 3.7, blurb: T('Piso de madera y una mesa blanca de esquinas redondas.') },
  { id: 'room5', label: T('Interior moderno'), file: 'room5', mb: 0.9, blurb: T('Mesa de madera con sillas blancas y mucha luz de ventana.') },
  { id: 'room6', label: T('Sala de interrogatorio'), file: 'room6', mb: 2.1, blurb: T('Mesa de madera con marco metálico, una silla y pared de azulejo blanco.') },
  { id: 'room7', label: T('Habitación futurista'), file: 'room7', mb: 6.0, blurb: T('Mesa oscura en un ambiente de tonos grises.') },
] as const;
export type RoomOption = (typeof ROOM_OPTIONS)[number];
/** Modelos grandes (≥ 3 MB): tardan en cargar con datos móviles o equipos lentos. */
export const isHeavyRoom = (r: { mb: number }) => r.mb >= 3;
