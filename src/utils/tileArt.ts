/* Ilustraciones de las casillas del tablero dibujado (mapas ampliados y tableros personalizados).
   1) Si existe public/tiles/<nombre>.jpg y está listado en public/tiles/index.json, se usa esa foto.
   2) Si no, se dibuja un emoji grande según el nombre del lugar: primero el de los mapas de Estados Unidos (cada lugar trae el suyo,
      ver themesUs.ts) y, si no es uno de ellos, por palabras clave de los mapas de México. */
import { themeArt } from '@engine/index.ts';

const RULES: [RegExp, string][] = [
  [/chapultepec/i, '🦗'], [/zócalo|tenochtitlan|balderas|querétaro|mérida/i, '🏛️'], [/bellas artes|guanajuato/i, '🎭'], [/polanco/i, '🏙️'],
  [/auditorio/i, '🎤'], [/terminal aérea|aicm|aeropuerto/i, '✈️'], [/oceanía/i, '🌊'], [/la raza/i, '👪'], [/garibaldi/i, '🎺'],
  [/velódromo/i, '🚴'], [/puebla|monterrey/i, '🌋'], [/consulado/i, '🏢'], [/candelaria/i, '🕯️'], [/fray servando|tlaxcala|ermita/i, '⛪'],
  [/insurgentes/i, '🔄'], [/constituyentes/i, '📜'], [/lindavista/i, '🌆'], [/villa|basílica/i, '🌹'], [/martín carrera|buenavista/i, '🚉'],
  [/chabacano/i, '🔁'], [/cuatro caminos/i, '🛣️'], [/peñón/i, '⛰️'], [/guelatao/i, '⚖️'], [/mixcoac|cuernavaca/i, '🌸'], [/coyoacán|san miguel/i, '🎨'],
  [/universidad/i, '🎓'], [/ciudad azteca|tulum/i, '🗿'], [/metrobús|central de autobuses/i, '🚌'], [/tren ligero/i, '🚈'], [/tren suburbano|tren maya|chihuahua/i, '🚆'],
  [/cablebús/i, '🚡'], [/cfe|luz|eléctrica/i, '💡'], [/sacmex|conagua|agua/i, '💧'],
  [/zacatecas/i, '⛏️'], [/mazatlán/i, '🌅'], [/veracruz|manzanillo/i, '⚓'], [/tampico/i, '🛢️'], [/campeche/i, '🏰'], [/valladolid/i, '🌿'],
  [/oaxaca/i, '🌶️'], [/guadalajara/i, '🎻'], [/tequila/i, '🥃'], [/vallarta|cancún/i, '🏖️'], [/saltillo/i, '🧣'], [/playa del carmen/i, '🏝️'],
  [/los cabos/i, '🐋'], [/taxco/i, '💍'], [/acapulco/i, '🌴'], [/huatulco/i, '🐢'], [/cozumel/i, '🤿'], [/holbox/i, '🦩'],
];
const BY_TYPE: Record<string, string> = { go: '⬅', jail: '🔒', parking: '🅿️', gotojail: '👮', chance: '❓', chest: '🎁', tax: '💸', station: '🚂', utility: '💡', property: '📍' };

export function tileArt(name: string, type: string): string {
  if (type === 'property' || type === 'station' || type === 'utility') {
    const own = themeArt(name); if (own) return own;
    for (const [re, e] of RULES) if (re.test(name)) return e;
  }
  return BY_TYPE[type] ?? '📍';
}

export const slugOf = (name: string) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* ── Fotos opcionales (las pone el dueño del juego en public/tiles/) ── */
let manifest: Set<string> | null = null; let loading = false;
const imgs = new Map<string, HTMLImageElement | null>();

/** Foto ya cargada de esa casilla (o null). Al terminar de cargar alguna foto nueva llama a `onNew` una sola vez por lote. */
export function photoFor(name: string, onNew: () => void): HTMLImageElement | null {
  const slug = slugOf(name);
  if (manifest === null) {
    if (!loading) {
      loading = true;
      fetch('/tiles/index.json').then((r) => (r.ok ? r.json() : [])).then((l: unknown) => { manifest = new Set(Array.isArray(l) ? l.filter((x): x is string => typeof x === 'string') : []); if (manifest.size) onNew(); }).catch(() => { manifest = new Set(); });
    }
    return null;
  }
  if (!manifest.has(slug)) return null;
  if (!imgs.has(slug)) {
    imgs.set(slug, null); const im = new Image(); im.decoding = 'async';
    im.onload = () => { imgs.set(slug, im); onNew(); }; im.onerror = () => imgs.set(slug, null); im.src = `/tiles/${slug}.jpg`;
  }
  return imgs.get(slug) ?? null;
}
