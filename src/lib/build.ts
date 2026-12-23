import { t, langInfo } from './i18n';
declare const __BUILD_TIME__: string | undefined;

/** Hora (ISO) en que se compiló esta versión del sitio, o '' si no se conoce (pruebas / servidor de desarrollo sin sello). */
export const BUILD_TIME: string = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';

/** "16 dic 2026, 18:55" en la zona horaria de quien mira. */
export function buildLabel(iso: string = BUILD_TIME): string {
  const d = new Date(iso); if (!iso || Number.isNaN(d.getTime())) return t('sin sello');
  return d.toLocaleString(langInfo().locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
