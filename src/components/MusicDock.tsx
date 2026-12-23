import { useEffect, useRef, useState } from 'react';
import { parseYouTube, playerSrc } from '../utils/youtube';
import { t } from '../lib/i18n';

const KEY = 'mc.yt';
const load = (): string => { try { return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as { url?: string }).url ?? ''; } catch { return ''; } };
const save = (url: string) => { try { localStorage.setItem(KEY, JSON.stringify({ url })); } catch { /* sin almacenamiento */ } };

/** Botón "🎵 YouTube" + ventana flotante. Es solo local de cada jugador: no toca el estado de la partida ni Supabase.
 *  El <iframe> no existe hasta que el jugador pulsa "Reproducir" y se desmonta al detener o cerrar. */
export function MusicDock({ buttonClass = 'hud-btn' }: { buttonClass?: string }) {
  const [open, setOpen] = useState(false);          // cerrada por defecto
  const [mini, setMini] = useState(false);
  const [input, setInput] = useState(load);
  const [url, setUrl] = useState(load);             // enlace guardado
  const [playing, setPlaying] = useState(false);    // iframe montado
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState('');
  const frame = useRef<HTMLIFrameElement>(null);
  const src = parseYouTube(url);

  const stop = () => { setPlaying(false); setMuted(false); };
  const close = () => { stop(); setOpen(false); setMini(false); };
  const accept = () => {
    const s = parseYouTube(input);
    if (!s) { setError(t('Ese enlace no es de YouTube. Pega un video o una lista (youtube.com o youtu.be).')); return; }
    setError(''); setUrl(input.trim()); save(input.trim()); stop();
  };
  const cmd = (func: string) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), 'https://www.youtube.com');
  const toggleMute = () => { cmd(muted ? 'unMute' : 'mute'); setMuted(!muted); };

  useEffect(() => { if (!open && !playing) setMini(false); }, [open, playing]);

  return (
    <>
      <button className={buttonClass} aria-pressed={open} onClick={() => (open ? close() : setOpen(true))} title={t('Música de YouTube (solo para ti)')}>{t('🎵 YouTube{v}', { v: playing ? ' ●' : '' })}</button>
      {open && (
        <div className="hud-bar fixed bottom-24 left-2 z-30 w-[min(92vw,330px)] p-2 shadow-xl" role="dialog" aria-label={t('Música de YouTube')}>
          <div className="mb-1 flex items-center gap-1">
            <span className="flex-1 truncate text-sm font-bold">{t('🎵 Música de YouTube')}</span>
            <button className="hud-btn" onClick={() => setMini(!mini)} aria-label={mini ? t('Ampliar') : t('Minimizar')}>{mini ? '▢' : '—'}</button>
            <button className="hud-btn" onClick={close} aria-label={t('Cerrar y detener')}>✕</button>
          </div>
          {!mini && (
            <>
              <form className="mb-2 flex gap-1" onSubmit={(e) => { e.preventDefault(); accept(); }}>
                <input className="field !py-1 text-xs" placeholder={t('Pega un enlace de video o lista de YouTube')} value={input} onChange={(e) => { setInput(e.target.value); setError(''); }} aria-label={t('Enlace de YouTube')} inputMode="url" />
                <button className="btn !px-2 !py-1 text-xs" type="submit">{t('Usar')}</button>
              </form>
              {error && <p className="mb-2 text-xs font-semibold" style={{ color: 'var(--brand)' }} role="alert">{error}</p>}
            </>
          )}
          {src ? (
            <div className="text-xs">
              {!mini && <p className="muted mb-1 truncate">{src.kind === 'playlist' ? t('Lista') : t('Video')}: <a className="underline" href={src.watch} target="_blank" rel="noopener noreferrer">{src.watch.replace('https://www.', '')}</a></p>}
              {playing ? (
                <div className={mini ? 'w-40' : 'w-full'}>
                  <iframe ref={frame} className="aspect-video w-full rounded-md" src={playerSrc(src, location.origin)} title={t('Reproductor de YouTube')}
                    allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
                  <div className="mt-1 flex gap-1">
                    <button className="hud-btn" onClick={toggleMute} aria-pressed={muted}>{muted ? t('🔇 Silenciado') : t('🔊 Silenciar')}</button>
                    <button className="hud-btn" onClick={stop}>{t('■ Detener')}</button>
                  </div>
                </div>
              ) : !mini && <button className="btn btn-gold w-full !py-1.5" onClick={() => setPlaying(true)}>{t('▶ Escuchar aquí')}</button>}
            </div>
          ) : !mini && <p className="muted text-xs">{t('Pega un enlace y pulsa “Usar”. La música solo suena para ti, cuando tú lo decidas.')}</p>}
        </div>
      )}
    </>
  );
}
