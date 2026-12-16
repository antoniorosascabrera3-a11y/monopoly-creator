import { useEffect, useRef } from 'react';
import type { WinFxKind } from '@engine/index.ts';
import { VictoryFx } from '../utils/victoryFx';

/** Lienzo que dibuja un efecto de victoria. `loop` lo repite sin parar (vista previa de la tienda); `nonce` lo reinicia al cambiar. */
export function WinFxCanvas({ kind, loop = false, nonce = 0, className = '', onDone }: { kind: WinFxKind; loop?: boolean; nonce?: number; className?: string; onDone?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const fx = new VictoryFx(c, kind, { loop }); fx.start(onDone);
    const ro = new ResizeObserver(() => fx.resize()); ro.observe(c);
    return () => { fx.stop(); ro.disconnect(); };
  }, [kind, loop, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className={className} aria-hidden style={{ width: '100%', height: '100%', display: 'block' }} />;
}
