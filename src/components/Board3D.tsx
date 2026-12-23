import { useEffect, useRef, useState } from 'react';
import type { Config, GameState } from '@engine/index.ts';
import { GameScene, type EffectsOpts, type SceneStatus, type TokenLook, type ViewPreset } from '../utils/scene3d';
import { t } from '../lib/i18n';

export interface Board3DProps {
  state: GameState; cfg: Config; rollKey: string; dark: boolean;
  /** Escenario: 'studio' o el id de una habitación (rooms3d.ts). */
  room: string;
  /** Seguir la ficha durante su recorrido. */
  follow: boolean;
  /** Resplandor de staff: lista `id|#color` de jugadores cuyo rango tiene brillo 3D. */
  glows?: string[];
  /** Cosméticos de cada jugador (id → matiz RGB y estela). Se serializa para que solo cambie cuando cambian de verdad. */
  looks?: Record<string, TokenLook>;
  /** Efectos de adorno: animaciones de las fichas premium y estelas (se apagan con "animaciones reducidas"). */
  effects?: EffectsOpts;
  quality?: 'auto' | 'high' | 'low';
  /** Órdenes de cámara: `n` cambia en cada pulsación para repetir la misma vista. */
  viewCmd: { preset: ViewPreset; n: number } | null;
  focusCmd: { id?: string; tile?: number; release?: boolean; n: number } | null;
  onTile: (tile: number) => void;
  /** Dados y fichas terminaron de moverse para esa tirada (se usa para abrir la compra solo al aterrizar). */
  onSettled: (rollKey: string) => void;
  /** Se llama si el 3D no puede iniciar: la pantalla vuelve a la vista 2D. */
  onFallback: () => void;
}

/** Lienzo 3D a pantalla completa. Solo dibuja el estado que llega por props: no envía acciones ni modifica la partida. */
export default function Board3D({ state, cfg, rollKey, dark, room, follow, quality, glows, looks, effects, viewCmd, focusCmd, onTile, onSettled, onFallback }: Board3DProps) {
  const mount = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GameScene | null>(null);
  const [status, setStatus] = useState<SceneStatus>({ loading: 1, failed: [] });
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({ state, cfg, rollKey, dark, room, follow, quality, onTile, onSettled });
  latest.current = { state, cfg, rollKey, dark, room, follow, quality, onTile, onSettled };

  // Crea la escena una sola vez (y de nuevo si el usuario pulsa "Reintentar"); libera todo al desmontar.
  useEffect(() => {
    const el = mount.current; if (!el) return;
    let scene: GameScene;
    try {
      scene = new GameScene(el, {
        dark: latest.current.dark, room: latest.current.room, follow: latest.current.follow, quality: latest.current.quality,
        onPick: (i) => latest.current.onTile(i),
        onStatus: setStatus,
        onSettled: (k) => latest.current.onSettled(k),
        onContextLost: () => setError(t('El navegador interrumpió los gráficos 3D (poca memoria). Usa la vista 2D o pulsa Reintentar.')),
      });
    } catch {
      setError(t('Este dispositivo o navegador no puede mostrar gráficos 3D (WebGL).')); return;
    }
    setError(null); setStatus({ loading: 1, failed: [] });
    sceneRef.current = scene;
    scene.sync(latest.current.state, latest.current.cfg, latest.current.rollKey);
    return () => { scene.dispose(); sceneRef.current = null; };
  }, [attempt]);

  useEffect(() => { sceneRef.current?.sync(state, cfg, rollKey); }, [state, cfg, rollKey]);
  const glowKey = (glows ?? []).join(',');
  useEffect(() => { sceneRef.current?.setGlows(Object.fromEntries((glowKey ? glowKey.split(',') : []).map((x) => x.split('|') as [string, string]))); }, [glowKey, attempt]);
  const looksKey = JSON.stringify(looks ?? {});
  useEffect(() => { sceneRef.current?.setLooks(JSON.parse(looksKey)); }, [looksKey, attempt]);
  const animate = effects?.animate ?? true, particles = effects?.particles ?? true;
  useEffect(() => { sceneRef.current?.setEffects({ animate, particles }); }, [animate, particles, attempt]);
  useEffect(() => { sceneRef.current?.setDark(dark); }, [dark]);
  useEffect(() => { sceneRef.current?.setRoom(room); }, [room, attempt]);
  useEffect(() => { sceneRef.current?.setFollow(follow); }, [follow, attempt]);
  useEffect(() => { if (viewCmd) sceneRef.current?.setView(viewCmd.preset); }, [viewCmd]);
  useEffect(() => { if (!focusCmd) return; const sc = sceneRef.current; if (focusCmd.release) sc?.releaseFocus(); else if (focusCmd.tile !== undefined) sc?.focusTile(focusCmd.tile); else if (focusCmd.id) sc?.focusPlayer(focusCmd.id); }, [focusCmd]);

  const chip = { background: 'color-mix(in srgb, var(--panel) 90%, transparent)', border: '1px solid var(--line)', color: 'var(--ink)' } as const;

  if (error) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center" style={{ background: 'var(--bg)' }}>
        <p className="font-semibold">{error}</p>
        <div className="flex gap-2">
          <button className="btn" onClick={() => setAttempt((n) => n + 1)}>{t('Reintentar')}</button>
          <button className="btn btn-brand" onClick={onFallback}>{t('Usar vista 2D')}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: 'var(--board)' }}>
      <div ref={mount} className="absolute inset-0 touch-none" />
      {(status.loading > 0 || status.failed.length > 0) && (
        <div className="pointer-events-none absolute left-1/2 top-[7.5rem] flex -translate-x-1/2 flex-col items-center gap-1 text-center text-xs font-semibold" role="status">
          {status.loading > 0 && <span className="rounded-full px-3 py-1" style={chip}>{t('Cargando modelos 3D…')}</span>}
          {status.failed.length > 0 && (
            <span className="pointer-events-auto rounded-full px-3 py-1" style={chip}>{t('No se pudo cargar: {v}. Se muestran piezas simples.', { v: status.failed.join(', ') })}{' '}<button className="underline" onClick={() => setAttempt((n) => n + 1)}>{t('Reintentar')}</button>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
