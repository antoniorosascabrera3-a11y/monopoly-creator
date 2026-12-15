import { useEffect, useRef, useState } from 'react';
import type { Config, GameState } from '@engine/index.ts';
import { GameScene, type SceneStatus, type ViewPreset } from '../utils/scene3d';
import { vehicleFor } from '../utils/vehicles3d';

export interface Board3DProps {
  state: GameState; cfg: Config; rollKey: string; dark: boolean; uid: string;
  /** Texto breve que se muestra abajo (de quién es el turno y la última jugada). */
  caption: string;
  onTile: (tile: number) => void;
  /** Se llama si el 3D no puede iniciar: la pantalla vuelve a la vista 2D. */
  onFallback: () => void;
}

/** Tablero 3D. Solo dibuja el estado que llega por props: no envía acciones ni modifica la partida. */
export default function Board3D({ state, cfg, rollKey, dark, uid, caption, onTile, onFallback }: Board3DProps) {
  const mount = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GameScene | null>(null);
  const [status, setStatus] = useState<SceneStatus>({ loading: 1, failed: [] });
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewPreset>('angular');
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({ state, cfg, rollKey, dark, onTile });
  latest.current = { state, cfg, rollKey, dark, onTile };

  // Crea la escena una sola vez (y de nuevo si el usuario pulsa "Reintentar"); libera todo al desmontar.
  useEffect(() => {
    const el = mount.current; if (!el) return;
    let scene: GameScene;
    try {
      scene = new GameScene(el, {
        dark: latest.current.dark,
        onPick: (i) => latest.current.onTile(i),
        onStatus: setStatus,
        onContextLost: () => setError('El navegador interrumpió los gráficos 3D (poca memoria). Usa la vista 2D o pulsa Reintentar.'),
      });
    } catch {
      setError('Este dispositivo o navegador no puede mostrar gráficos 3D (WebGL).'); return;
    }
    setError(null); setStatus({ loading: 1, failed: [] });
    sceneRef.current = scene;
    scene.sync(latest.current.state, latest.current.cfg, latest.current.rollKey);
    return () => { scene.dispose(); sceneRef.current = null; };
  }, [attempt]);

  useEffect(() => { sceneRef.current?.sync(state, cfg, rollKey); }, [state, cfg, rollKey]);
  useEffect(() => { sceneRef.current?.setDark(dark); }, [dark]);

  const pick = (p: ViewPreset) => { setView(p); sceneRef.current?.setView(p); };
  const btn = 'rounded-md px-2 py-1 text-xs font-bold shadow';
  const chip = { background: 'color-mix(in srgb, var(--panel) 88%, transparent)', border: '1px solid var(--line)', color: 'var(--ink)' } as const;

  if (error) {
    return (
      <div className="panel flex aspect-square w-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-semibold">{error}</p>
        <div className="flex gap-2">
          <button className="btn" onClick={() => setAttempt((n) => n + 1)}>Reintentar</button>
          <button className="btn btn-brand" onClick={onFallback}>Usar vista 2D</button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative aspect-square w-full overflow-hidden" style={{ border: '3px solid var(--ink)', borderRadius: 8, background: 'var(--board)' }}>
      <div ref={mount} className="absolute inset-0" />

      <ul className="pointer-events-none absolute left-2 top-2 flex max-w-[55%] flex-col gap-1" aria-label="Jugadores y fichas">
        {state.players.map((p, i) => (
          <li key={p.id} className="flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ ...chip, opacity: p.bankrupt ? 0.45 : 1 }}>
            <span className="inline-block h-3 w-3 shrink-0 rounded-full ring-1 ring-black/40" style={{ background: p.color }} />
            <span className="truncate">{p.name}{p.id === uid ? ' (tú)' : ''}</span>
            <span className="muted shrink-0">· {vehicleFor(i).name}</span>
          </li>
        ))}
      </ul>

      <div className="absolute right-2 top-2 flex flex-col gap-1" role="group" aria-label="Cámara">
        <button className={btn} style={{ ...chip, outline: view === 'cenital' ? '2px solid var(--gold)' : undefined }} onClick={() => pick('cenital')} aria-pressed={view === 'cenital'}>Cenital</button>
        <button className={btn} style={{ ...chip, outline: view === 'angular' ? '2px solid var(--gold)' : undefined }} onClick={() => pick('angular')} aria-pressed={view === 'angular'}>Angular</button>
      </div>

      {(status.loading > 0 || status.failed.length > 0) && (
        <div className="absolute bottom-10 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1 text-center text-xs font-semibold" role="status">
          {status.loading > 0 && <span className="rounded-full px-3 py-1" style={chip}>Cargando modelos 3D…</span>}
          {status.failed.length > 0 && (
            <span className="rounded-full px-3 py-1" style={chip}>
              No se pudo cargar: {status.failed.join(', ')}. Se muestran piezas simples.{' '}
              <button className="underline" onClick={() => setAttempt((n) => n + 1)}>Reintentar</button>
            </span>
          )}
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-2 bottom-2 flex justify-center">
        <span className="max-w-full truncate rounded-full px-3 py-1 text-xs font-semibold" style={chip} aria-live="polite">{caption}</span>
      </div>
    </div>
  );
}
