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

/** Traduce un texto escrito en español; `{nombre}` se sustituye por `params.nombre`. Sin traducción devuelve el español. */
export function t(msg: string, params?: Record<string, string | number>): string {
  const s = current === 'es' ? msg : (dict[msg] ?? msg);
  return params ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : s;
}

/** Marca un texto en español para que se pueda extraer y traducir, sin traducirlo todavía (para textos que se guardan en tablas y se traducen al dibujarlos con `t(...)`). */
export const T = <S extends string>(s: S): S => s;

/** Hook: vuelve a dibujar el componente cuando cambia el idioma. */
export function useLang(): Lang {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => current, () => 'es' as Lang);
}
