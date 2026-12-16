// Filtro de groserías en español (México / Latinoamérica / España). Puro y sin dependencias: lo usa la Edge Function y las pruebas.
// Compara PALABRAS completas (con sufijos comunes), así "computadora" no se bloquea por contener "puta".
// Resiste trucos habituales: mayúsculas, acentos, repeticiones ("puuuto"), números/símbolos ("p1t0", "m13rd@") y letras separadas ("p i t o", "p.i.t.o").

const EXACT = [
  // palabras cotidianas de "groserías suaves"
  'pito', 'caca', 'popo', 'pedo', 'pipi', 'pene', 'vagina', 'pedorro', 'cagon', 'cagada', 'cagado', 'cagar', 'cago', 'culo', 'culito', 'nalgon',
  // fuertes
  'mierda', 'mierdas', 'puta', 'puto', 'putas', 'putos', 'putita', 'putito', 'putazo', 'puteada', 'putear', 'puton', 'putisima', 'hdp', 'ptm', 'ctm', 'csm', 'hijueputa', 'hijoputa', 'hijodeputa', 'jueputa',
  'pendejo', 'pendeja', 'pendejos', 'pendejas', 'pendejada', 'cabron', 'cabrona', 'cabrones', 'cabronazo', 'chingar', 'chinga', 'chingo', 'chingada', 'chingado', 'chingadera', 'chingatumadre', 'chingon', 'chingue', 'chingues',
  'verga', 'vergas', 'vergon', 'vergazo', 'culero', 'culera', 'culeros', 'ojete', 'pinche', 'pinches', 'mamada', 'mamadas', 'mamon', 'mamona', 'mamaguevo', 'mamahuevo',
  'joder', 'jodete', 'jodido', 'jodida', 'jodidos', 'carajo', 'cojones', 'gilipollas', 'capullo', 'coño', 'polla', 'pinga', 'pija', 'concha', 'conchatumadre', 'conchudo', 'boludo', 'boluda', 'pelotudo', 'pelotuda', 'forro', 'huevon', 'huevona',
  'idiota', 'imbecil', 'estupido', 'estupida', 'retrasado', 'retrasada', 'mongolo', 'tarado', 'tarada', 'subnormal', 'zorra', 'perra', 'cerdo', 'malparido', 'malparida', 'gonorrea', 'marica', 'maricon', 'maricona', 'joto', 'jotos', 'puñal', 'travesti', 'sudaca', 'panocha', 'chocha', 'tetas', 'follar', 'coger', 'cogida', 'cogete', 'violar', 'violador', 'nazi', 'cabrear',
].filter((w) => w !== 'puñal' && w !== 'concha' && w !== 'coger' && w !== 'cogida' && w !== 'chocha' && w !== 'travesti' && w !== 'perra' && w !== 'cerdo' && w !== 'nazi' && w !== 'pija' && w !== 'forro' && w !== 'violar' && w !== 'follar' && w !== 'cogete' && w !== 'cabrear');
/** Raíces que, al inicio de una palabra, ya indican grosería (sin falsos positivos habituales en español). */
const PREFIX = ['ching', 'pendej', 'mierd', 'hijueput', 'hijoput', 'culer', 'putaz', 'mamaguev', 'malpari', 'gilipoll', 'cabron', 'verga', 'putit', 'puteri'];
const SUFFIXES = ['', 's', 'es', 'ito', 'ita', 'itos', 'itas', 'azo', 'aza', 'azos', 'on', 'ona', 'ones', 'ote', 'ota', 'illo', 'illa', 'udo', 'uda'];
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '!': 'i', '|': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '€': 'e', '8': 'b', '9': 'g' };

/** minúsculas, sin acentos (conserva la ñ), números/símbolos parecidos a letras → letra, repeticiones colapsadas. */
export function normalizeWord(w: string): string {
  let s = w.toLowerCase().replace(/ñ/g, '§').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/§/g, 'ñ');
  s = [...s].map((c) => LEET[c] ?? c).join('');
  return s.replace(/(.)\1+/g, '$1');
}
const norm = normalizeWord;
const BASE = new Set(EXACT.map(norm));

function wordsOf(text: string): string[] {
  const tokens = text.toLowerCase().split(/[^0-9a-záéíóúüñ@$€!|]+/i).filter(Boolean).map(norm);
  const out = [...tokens];
  // letras sueltas seguidas ("p i t o", "p.i.t.o") → una sola palabra
  let run = '';
  for (const t of [...tokens, '']) { if (t.length === 1) run += t; else { if (run.length >= 3) out.push(run); run = ''; } }
  return out;
}

/** Devuelve la palabra detectada o null. `extra` son palabras prohibidas adicionales (las que agrega el admin). */
export function findProfanity(text: string, extra: string[] = []): string | null {
  const ban = extra.length ? new Set([...BASE, ...extra.map(norm)]) : BASE;
  for (const w of wordsOf(text)) {
    if (w.length < 2) continue;
    if (ban.has(w)) return w;
    if (w.length >= 5 && PREFIX.some((p) => w.startsWith(p))) return w;
    for (const suf of SUFFIXES) if (suf && w.length - suf.length >= 3 && w.endsWith(suf) && ban.has(w.slice(0, -suf.length))) return w;
  }
  // frases pegadas ("chingatumadre", "hijodeputa") por si las separan con espacios
  const squashed = norm(text.toLowerCase().replace(/[^a-z0-9ñáéíóú]+/g, ''));
  for (const p of ['chingatumadre', 'hijodeputa', 'hijoeputa', 'conchatumadre', 'mamaguevo', 'tumadre']) if (squashed.includes(norm(p)) && p !== 'tumadre') return p;
  return null;
}
export const PROFANITY_MESSAGE = 'Ese texto contiene lenguaje no permitido. Cuida tu lenguaje.';
