import { Component, lazy, Suspense, type ReactNode } from 'react';
import type { Board3DProps } from './Board3D';
import { t } from '../lib/i18n';

// Three.js (~600 KB) solo se descarga cuando se usa la vista 3D.
const Board3D = lazy(() => import('./Board3D'));

class Boundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() {
    return this.state.failed
      ? <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm font-semibold" style={{ background: 'var(--bg)' }}>{t('No se pudo cargar la vista 3D. Cambiando a la vista 2D…')}</div>
      : this.props.children;
  }
}

/** Vista 3D aislada: si falla la descarga o el dibujado, la partida sigue en 2D sin perder ninguna acción. */
export function Board3DView(props: Board3DProps) {
  return (
    <Boundary onFail={props.onFallback}>
      <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center text-sm muted" style={{ background: 'var(--bg)' }}>{t('Cargando vista 3D…')}</div>}>
        <Board3D {...props} />
      </Suspense>
    </Boundary>
  );
}
