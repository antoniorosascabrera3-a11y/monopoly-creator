import { THEMES, themePreview, type ThemeId } from '@engine/index.ts';
import { t } from '../lib/i18n';

/** Vista previa de un mapa temático antes de crear la sala: su descripción y los lugares de cada grupo de color (los de verdad: salen del mismo tablero). */
export function MapPreview({ id }: { id: ThemeId }) {
  const info = THEMES[id]; const groups = themePreview(id);
  return (
    <div className="-mt-2 space-y-2 rounded-2xl border p-3" style={{ borderColor: 'var(--line)', background: 'var(--panel2)' }}>
      <p className="text-sm"><b>{info.icon} {t(info.name)}</b> <span className="muted">· {t(info.desc)}</span></p>
      <ul className="grid gap-x-3 gap-y-1 text-xs sm:grid-cols-2" aria-label={t('Lugares del mapa por color')}>
        {groups.map((g) => (
          <li key={g.color + g.places[0]} className="flex items-start gap-1.5">
            <span aria-hidden className="mt-[3px] inline-block h-2.5 w-2.5 shrink-0 rounded-full border" style={{ background: g.color, borderColor: 'var(--line)' }} />
            <span>{g.places.map((p) => t(p)).join(' · ')}</span>
          </li>
        ))}
      </ul>
      <p className="muted text-xs">{t('Mismas reglas y precios que el clásico, con más casillas. Por rendimiento, los tableros de 48 casillas admiten hasta 6 jugadores.')}</p>
    </div>
  );
}
