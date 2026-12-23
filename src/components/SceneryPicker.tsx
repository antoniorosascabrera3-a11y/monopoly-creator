import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { ROOM_OPTIONS, isHeavyRoom } from '../utils/roomList';
import { hasChosenScenery, readScenery, warmScenery, writeScenery } from '../lib/scenery';
import { t, fmtNum } from '../lib/i18n';

const previewUrl = (id: string) => `${import.meta.env.BASE_URL}rooms/${id}.jpg`;
const coarse = () => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } };
const mb = (n: number) => `${fmtNum(n, { maximumFractionDigits: 1 })} MB`;

/**
 * Menú de escenarios 3D con vista previa. Se usa en la sala de espera (antes de iniciar) y en Ajustes.
 * La elección es personal (cada jugador ve su propia habitación) y no cambia ninguna regla de la partida.
 */
export function SceneryPicker({ onChange }: { onChange?: (id: string) => void }) {
  const [sel, setSel] = useState(readScenery);
  const [chosen, setChosen] = useState(hasChosenScenery);
  const [broken, setBroken] = useState<Set<string>>(new Set());
  const phone = coarse();
  const pick = (id: string) => { setSel(id); setChosen(true); writeScenery(id); warmScenery(id); onChange?.(id); };
  // Calienta el modelo del escenario ya elegido para que la partida cargue al instante
  useEffect(() => { const tl = setTimeout(() => warmScenery(sel), 800); return () => clearTimeout(tl); }, [sel]);
  const cur = ROOM_OPTIONS.find((r) => r.id === sel) ?? ROOM_OPTIONS[0];

  return (
    <div>
      <ul className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0" aria-label={t('Elegir mapa 3D')}>
        {ROOM_OPTIONS.map((r) => {
          const on = r.id === sel; const heavy = isHeavyRoom(r); const recommended = !chosen && r.id === sel;
          return (
            <li key={r.id} className="w-[9.5rem] shrink-0 snap-start sm:w-auto">
              <button onClick={() => pick(r.id)} aria-pressed={on} data-scenery={r.id} title={t(r.blurb)}
                className="relative flex w-full flex-col overflow-hidden rounded-xl border text-left" style={{ borderColor: on ? 'var(--gold)' : 'var(--line)', outline: on ? '2px solid var(--gold)' : undefined, background: 'var(--bg)' }}>
                <span className="relative block aspect-[8/5] w-full overflow-hidden" style={{ background: 'linear-gradient(135deg, var(--line), var(--bg))' }}>
                  {!broken.has(r.id) && <img src={previewUrl(r.id)} alt={t('Vista previa: {label}', { label: t(r.label) })} loading="lazy" decoding="async" draggable={false} className="h-full w-full object-cover" onError={() => setBroken((s) => new Set(s).add(r.id))} />}
                  {on && <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ background: 'var(--gold)', color: '#1a1305' }}><Check size={11} />{t('Elegido')}</span>}
                </span>
                <span className="block px-2 pb-2 pt-1.5">
                  <span className="block truncate text-xs font-bold">{t(r.label)}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                    <span className="muted">{r.mb ? mb(r.mb) : t('Sin descarga')}</span>
                    {heavy && <span className="rounded-full px-1.5 py-px font-bold" style={{ background: 'color-mix(in srgb, var(--brand) 18%, transparent)', color: 'var(--brand)' }}>{t('Pesada')}</span>}
                    {recommended && phone && r.id === 'studio' && <span className="rounded-full px-1.5 py-px font-bold" style={{ background: 'color-mix(in srgb, var(--gold) 30%, transparent)' }}>{t('Recomendada')}</span>}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="muted text-[11px]" aria-live="polite">
        <b>{t(cur.label)}:</b> {t(cur.blurb)} {isHeavyRoom(cur) && phone ? t('Es un modelo grande: en el celular puede tardar en cargar; si va lento, elige el estudio o el comedor.') : ''}
      </p>
    </div>
  );
}
