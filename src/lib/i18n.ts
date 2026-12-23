// Idiomas de la interfaz. El español es el idioma BASE: el texto en español es la clave (`t('Comprar')`), así que lo que no esté traducido
// se muestra en español en lugar de quedar en blanco. Los diccionarios de los demás idiomas se cargan solo cuando se eligen.
import { useSyncExternalStore } from 'react';

export type Lang = 'es' | 'en' | 'pt' | 'fr' | 'de' | 'it';
export interface LangInfo { id: Lang; native: string; flag: string; locale: string; stripe: string }
export const LANGS: readonly LangInfo[] = [
  { id: 'es', native: 'Español', flag: '🇲🇽', locale: 'es-MX', stripe: 'es-419' },
  { id: 'en', native: 'English', flag: '🇺🇸', locale: 'en-US', stripe: 'en' },
  { id: 'pt', native: 'Português', flag: '🇧🇷', locale: 'pt-BR', stripe: 'pt-BR' },
  { id: 'fr', native: 'Français', flag: '🇫🇷', locale: 'fr-FR', stripe: 'fr' },
  { id: 'de', native: 'Deutsch', flag: '🇩🇪', locale: 'de-DE', stripe: 'de' },
  { id: 'it', native: 'Italiano', flag: '🇮🇹', locale: 'it-IT', stripe: 'it' },
];
export const isLang = (v: unknown): v is Lang => LANGS.some((l) => l.id === v);
export type Dict = Record<string, string>;

const KEY = 'mc.lang';
const read = (): Lang | null => { try { const v = localStorage.getItem(KEY); return isLang(v) ? v : null; } catch { return null; } };
/** Idioma inicial: el guardado; si no hay, el del navegador si lo tenemos; si no, español. */
export function detectLang(nav: string | undefined = typeof navigator === 'undefined' ? undefined : navigator.language): Lang {
  const saved = read(); if (saved) return saved;
  const base = (nav ?? 'es').slice(0, 2).toLowerCase();
  return isLang(base) ? base : 'es';
}

let current: Lang = 'es'; let dict: Dict = {};
const subs = new Set<() => void>();
const loaders: Record<Exclude<Lang, 'es'>, () => Promise<{ default: Dict }>> = {
  en: () => import('../i18n/en'), pt: () => import('../i18n/pt'), fr: () => import('../i18n/fr'), de: () => import('../i18n/de'), it: () => import('../i18n/it'),
};

/** Cambia el idioma (descarga su diccionario la primera vez). Si falla la descarga, se queda en español y avisa al llamador. */
export async function setLang(l: Lang): Promise<boolean> {
  let next: Dict = {};
  if (l !== 'es') { try { next = (await loaders[l]()).default; } catch { return false; } }
  current = l; dict = next;
  try { localStorage.setItem(KEY, l); } catch { /* sin almacenamiento */ }
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  subs.forEach((f) => f());
  return true;
}
export const getLang = () => current;
export const langInfo = () => LANGS.find((x) => x.id === current) ?? LANGS[0];
/** Define el diccionario directamente (pruebas y arranque). */
export function installDict(l: Lang, d: Dict) { current = l; dict = d; subs.forEach((f) => f()); }

/** Fecha y hora con las costumbres del idioma elegido. */
const asDate = (d: string | number | Date) => (d instanceof Date ? d : new Date(d));
export const fmtDate = (d: string | number | Date): string => asDate(d).toLocaleDateString(langInfo().locale);
export const fmtTime = (d: string | number | Date): string => asDate(d).toLocaleTimeString(langInfo().locale);
export const fmtDateTime = (d: string | number | Date): string => asDate(d).toLocaleString(langInfo().locale);
/** Número con separador de miles según el idioma. */
export const fmtNum = (n: number, opts?: Intl.NumberFormatOptions): string => n.toLocaleString(langInfo().locale, opts);

/** Busca una clave en el diccionario; solo cuenta lo que es texto (así un nombre como «constructor» o «toString» nunca devuelve algo heredado del objeto). */
const look = (k: string): string | undefined => { const v = dict[k]; return typeof v === 'string' ? v : undefined; };

/** Valores que se pueden poner en un marcador `{nombre}`: lo que esté vacío (null o undefined) se escribe como texto vacío. */
export type TParam = string | number | null | undefined;
/** Traduce un texto escrito en español; `{nombre}` se sustituye por `params.nombre`. Sin traducción devuelve el español. */
export function t(msg: string, params?: Record<string, TParam>): string {
  let s = msg;
  if (current !== 'es') {
    const hit = look(msg);
    if (hit !== undefined) s = hit;
    else { // las claves se guardan sin espacios al borde: se conservan los del texto original
      const core = msg.trim(); const tr = core !== msg ? look(core) : undefined;
      if (tr !== undefined) { const at = msg.indexOf(core); s = msg.slice(0, at) + tr + msg.slice(at + core.length); }
    }
  }
  return params ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k] ?? '') : m)) : s;
}

/** Traduce un texto que llega del servidor (mensajes de error y líneas del registro de la partida), que salen escritos en español. */
export function tServer(line: string): string { return current === 'es' ? line : serverText(line, 0); }
const BOT_NAME = /^Bot \d+ \((fácil|normal|difícil)\)$/;
/** Nombre de un jugador para mostrarlo: los bots se llaman «Bot 1 (normal)» y esa parte se traduce; los nombres de personas nunca se tocan. */
export const displayName = (name: string): string => (BOT_NAME.test(name) ? tServer(name) : name);
/** Texto de un error para mostrarlo: los mensajes del servidor se traducen; cualquier otra cosa es «Error». */
export const errText = (e: unknown): string => (e instanceof Error ? tServer(e.message) : t('Error'));

/** Marca un texto en español para que se pueda extraer y traducir, sin traducirlo todavía (para textos que se guardan en tablas y se traducen al dibujarlos con `t(...)`). */
export const T = <S extends string>(s: S): S => s;

/** Hook: vuelve a dibujar el componente cuando cambia el idioma. */
export function useLang(): Lang {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => current, () => 'es' as Lang);
}

// ── Textos del servidor ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// El servidor escribe sus mensajes en español (errores, registro de la partida). Los diccionarios traen esos textos como PLANTILLAS: las partes
// variables (nombres, importes) son `{0}`, `{1}`… y cada línea recibida se compara con las plantillas para traducirla. Los nombres de jugadores
// nunca se traducen (se pegan tal cual); las demás partes variables se traducen si coinciden con una palabra del diccionario («casa», «hotel»…).
interface Tpl { re: RegExp; to: string; idx: number[] }
let tpls: Tpl[] | null = null; let tplFor: Dict | null = null;
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function templates(): Tpl[] {
  if (tpls && tplFor === dict) return tpls;
  const out: Tpl[] = [];
  for (const k of Object.keys(dict)) {
    if (!/\{\d+\}/.test(k)) continue;
    if (!/\p{L}/u.test(k.replace(/\{\d+\}/g, ''))) continue; // solo marcadores (p. ej. «${0}»): casaría con cualquier cosa
    const parts = k.split(/\{\d+\}/); const idx = [...k.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1]));
    out.push({ re: new RegExp('^' + parts.map(esc).join('(.*?)') + '$', 's'), to: dict[k], idx });
  }
  out.sort((a, b) => b.re.source.length - a.re.source.length); // las más específicas primero
  tpls = out; tplFor = dict; return out;
}
const lineCache = new Map<string, string>(); let cacheFor: Dict | null = null;
let lowerIdx: Map<string, string> | null = null; let lowerFor: Dict | null = null;
/** Busca una clave sin distinguir mayúsculas (los textos con marcadores no cuentan). */
function lowerLook(v: string): string | undefined {
  if (!lowerIdx || lowerFor !== dict) { lowerIdx = new Map(); for (const k of Object.keys(dict)) { const lk = k.toLowerCase(); if (!lowerIdx.has(lk) && !/\{\w+\}/.test(k)) lowerIdx.set(lk, k); } lowerFor = dict; }
  const k = lowerIdx.get(v.toLowerCase()); return k === undefined ? undefined : look(k);
}
let keep = new Set<string>(); let keepKey = '';
/** Nombres de las personas de la partida en curso: dentro de una línea del registro se pegan tal cual, aunque se llamen igual que una palabra del diccionario (los bots no: su nivel sí se traduce). */
export function protectNames(names: Iterable<string>): void {
  const arr = [...names].filter((n) => !BOT_NAME.test(n)).sort(); const key = arr.join('\u0000');
  if (key === keepKey) return;
  keepKey = key; keep = new Set(arr); lineCache.clear();
}
/** Una parte variable de una plantilla: los nombres se dejan, las palabras («casa», «hotel») se traducen y lo que lleva cifras («2 hora(s)», «Bot 1 (fácil)») vuelve a pasar por las plantillas. */
function part(v: string, depth: number): string {
  if (keep.has(v)) return v;
  const w = look(v); if (w !== undefined) return w;
  if (/^\p{Ll}/u.test(v)) { // «impuesto de lujo», «impuesto sat»: el motor escribe en minúscula el nombre del impuesto; se busca con su mayúscula (o sin distinguir mayúsculas: «Impuesto SAT») y se devuelve en minúscula (en alemán los sustantivos llevan mayúscula; las siglas se conservan)
    const up = look(v.charAt(0).toUpperCase() + v.slice(1)) ?? lowerLook(v);
    if (up !== undefined) return current === 'de' ? up : up.replace(/\p{Lu}(?=\p{Ll})/gu, (c) => c.toLowerCase());
  }
  if (v.includes(', ')) return v.split(', ').map((x) => part(x, depth)).join(', '); // lista de nombres de casillas
  return depth < 2 && /\d/.test(v) && /\p{L}/u.test(v) ? serverText(v, depth + 1) : v;
}
function serverText(line: string, depth: number): string {
  if (cacheFor !== dict) { lineCache.clear(); cacheFor = dict; }
  const hit = look(line); if (hit !== undefined) return hit;
  const c = lineCache.get(line); if (c !== undefined) return c;
  let res = line;
  for (const tp of templates()) {
    const m = tp.re.exec(line); if (!m) continue;
    const vals: Record<number, string> = {}; tp.idx.forEach((n, j) => { vals[n] = m[j + 1] ?? ''; });
    res = tp.to.replace(/\{(\d+)\}/g, (_x, i: string) => part(vals[Number(i)] ?? '', depth));
    break;
  }
  if (lineCache.size > 2000) lineCache.clear();
  lineCache.set(line, res); return res;
}
