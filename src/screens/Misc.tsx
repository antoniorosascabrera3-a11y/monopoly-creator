import { useEffect, useState } from 'react';
import { buildLabel } from '../lib/build';
import { useApp } from '../lib/ctx';
import { supabase } from '../lib/supabase';
import { Page, Toggle } from '../components/ui';
import { SceneryPicker } from '../components/SceneryPicker';
import type { Config } from '@engine/index.ts';
import { getSongMode, getSongVolume, setSongMode, setSongVolume, type SongMode } from '../lib/songPrefs';
import { stopSong } from '../lib/songs/player';
import { t, fmtDate, LANGS, setLang, useLang, type Lang } from '../lib/i18n';

export function Saved() {
  const { uid, go, setDraft, toast } = useApp();
  const [rows, setRows] = useState<{ id: string; name: string; config: Config; created_at: string }[] | null>(null);
  const load = () => supabase.from('rule_configs').select('*').eq('owner', uid).order('created_at', { ascending: false }).then(({ data }) => setRows((data ?? []) as never));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [uid]);
  return (
    <Page title={t('Mis configuraciones')}>
      <div className="panel p-4">
        {rows === null && <p className="muted text-sm">{t('Cargando…')}</p>}
        {rows?.length === 0 && <p className="muted text-sm">{t('Aún no guardaste ninguna. Crea una en “Personalizar Toñopoly”.')}</p>}
        <ul className="space-y-3">{rows?.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1"><div className="truncate font-semibold">{r.name}</div><div className="muted text-xs">{t('{v} · ${startMoney} iniciales', { v: fmtDate(r.created_at), startMoney: r.config.rules.startMoney })}</div></div>
            <button className="btn !py-1" onClick={() => { setDraft({ id: r.id, name: r.name, config: r.config }); go({ name: 'create' }); }}>{t('Usar')}</button>
            <button className="btn !py-1" onClick={() => { setDraft({ id: r.id, name: r.name, config: r.config }); go({ name: 'creator' }); }}>{t('Editar')}</button>
            <button className="btn !py-1" onClick={async () => { const { error } = await supabase.from('rule_configs').delete().eq('id', r.id); if (error) toast(error.message, 'err'); else load(); }}>{t('Eliminar')}</button>
          </li>))}</ul>
      </div>
    </Page>
  );
}

export function Rules() {
  const S = ({ t: tl, children }: { t: string; children: React.ReactNode }) => <section className="panel mb-3 p-4"><h2 className="display mb-1 text-lg">{tl}</h2><div className="space-y-1 text-sm leading-relaxed">{children}</div></section>;
  return (
    <Page title={t('Reglas del juego')}>
      <S t={t('Objetivo')}><p>{t('Ser el último jugador que no quede en bancarrota. Si la sala tiene límite de rondas, gana quien tenga más patrimonio (dinero + propiedades + construcciones) al terminar.')}</p></S>
      <S t={t('Tu turno')}><p>{t('Lanza los dados y tu ficha avanza. Al pasar por la Salida cobras el sueldo configurado. Si sacas dobles juegas otra vez; con tres dobles seguidos vas a la cárcel.')}</p></S>
      <S t={t('Propiedades')}><p>{t('Si caes en una propiedad libre puedes comprarla. Si no la compras, se subasta entre todos (si la sala tiene subastas activadas). Si cae alguien en una propiedad tuya, te paga alquiler; es el doble si tienes todo el grupo de color.')}</p></S>
      <S t={t('Construir')}><p>{t('Con todo un grupo de color puedes construir casas (hasta 4) y luego un hotel, siempre de forma pareja entre las propiedades del grupo. Se vende una construcción por la mitad de su costo.')}</p></S>
      <S t={t('Hipotecas')}><p>{t('Puedes hipotecar una propiedad sin construcciones y recibir la mitad de su precio. No cobra alquiler mientras esté hipotecada. Para deshipotecarla pagas el valor más 10 %.')}</p></S>
      <S t={t('Cárcel')}><p>{t('Vas a la cárcel por la casilla “Ve a la cárcel”, ciertas cartas o tres dobles seguidos. Sales sacando dobles, pagando la fianza, usando una carta de salida o, al tercer intento fallido, pagando la fianza y avanzando.')}</p></S>
      <S t={t('Cartas')}><p>{t('Suerte y Caja de comunidad se aplican automáticamente: dinero, movimientos, cárcel o cobros a los demás jugadores. Puedes editarlas en Personalizar.')}</p></S>
      <S t={t('Deudas y bancarrota')}><p>{t('Si debes más de lo que tienes, vende construcciones o hipoteca para pagar. Si no puedes, te declaras en bancarrota: tus propiedades pasan a quien te cobró (o al banco).')}</p></S>
      <S t={t('Partidas en línea')}><p>{t('El servidor tira los dados y valida cada jugada, así que nadie puede alterar su dinero. Si pierdes la conexión, entra con el mismo código y recuperas tu lugar.')}</p></S>
    </Page>
  );
}

/** Ajustes de las canciones que suenan al tirar los dados (quién las oye y a qué volumen). Se guardan en este navegador. */
function SongSettings({ sound }: { sound: boolean }) {
  const [mode, setMode] = useState<SongMode>(getSongMode);
  const [vol, setVol] = useState(() => Math.round(getSongVolume() * 100));
  const pick = (m: SongMode) => { setMode(m); setSongMode(m); if (m === 'off') stopSong(); };
  const opts: [SongMode, string][] = [['all', t('De todos')], ['mine', t('Solo la mía')], ['off', t('Apagadas')]];
  return (
    <div className="panel space-y-2 p-4">
      <h2 className="display text-lg">{t('Canciones al tirar los dados')}</h2>
      <p className="muted text-xs">{t('Cada jugador puede equipar una canción en la Tienda; suena cuando tira. Elige si quieres oír la de todos, solo la tuya o ninguna.')}{!sound && ' ' + t('Ahora tienes los sonidos apagados: actívalos para oírlas.')}</p>
      <div className="flex flex-wrap gap-1" role="group" aria-label={t('Quién se oye')}>{opts.map(([k, l]) => <button key={k} className={`btn !py-1 text-sm ${mode === k ? 'btn-gold' : ''}`} aria-pressed={mode === k} onClick={() => pick(k)}>{l}</button>)}</div>
      <label className="flex items-center gap-3 text-sm">{t('Volumen')}<input type="range" min={0} max={100} step={5} value={vol} disabled={mode === 'off'} aria-label={t('Volumen de las canciones')} className="min-w-0 flex-1 accent-[var(--brand)]" onChange={(e) => { const n = Number(e.target.value); setVol(n); setSongVolume(n / 100); }} />
        <span className="w-10 text-right tabular-nums">{vol}%</span>
      </label>
    </div>
  );
}

/** Selector de idioma de la interfaz: se guarda en este navegador y se aplica al instante. */
function LanguagePanel() {
  const { toast } = useApp(); const cur = useLang(); const [busy, setBusy] = useState(false);
  const choose = async (id: Lang) => { if (id === cur || busy) return; setBusy(true); const ok = await setLang(id); setBusy(false); if (!ok) toast(t('No se pudo cargar ese idioma. Revisa tu conexión e inténtalo de nuevo.'), 'err'); };
  return (
    <div className="panel space-y-2 p-4">
      <h2 className="display text-lg">{t('Idioma')}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t('Idioma')}>
        {LANGS.map((l) => <button key={l.id} role="radio" aria-checked={cur === l.id} disabled={busy} className={`pick ${cur === l.id ? 'pick-on' : ''}`} onClick={() => choose(l.id)}><b className="chip !px-1.5 !py-0 text-[10px]">{l.id.toUpperCase()}</b><span className="flex-1 text-left font-semibold">{l.native}</span></button>)}
      </div>
      <p className="muted text-xs">{t('Lo que todavía no tenga traducción se muestra en español. Se guarda en este navegador.')}</p>
    </div>
  );
}

export function Settings() {
  const { theme, setTheme, sound, setSound, toast, quality, setQuality, anim, setAnim, particles, setParticles, guest, email, go } = useApp();
  const Seg = <T extends string>({ v, set, opts }: { v: T; set: (x: T) => void; opts: [T, string][] }) => <div className="flex gap-1">{opts.map(([k, l]) => <button key={k} className={`btn !py-1 text-sm ${v === k ? 'btn-gold' : ''}`} aria-pressed={v === k} onClick={() => set(k)}>{l}</button>)}</div>;
  return (
    <Page title={t('Ajustes')}>
      <div className="space-y-3">
        <LanguagePanel />
        <Toggle on={theme === 'dark'} onChange={(b) => setTheme(b ? 'dark' : 'light')} label={t('Modo oscuro')} />
        <Toggle on={sound} onChange={setSound} label={t('Sonidos')} />
        <SongSettings sound={sound} />
        <Toggle on={particles} onChange={setParticles} label={t('Partículas y efectos (monedas, chispas)')} />
        <div className="panel space-y-2 p-4"><h2 className="display text-lg">{t('Mapa 3D')}</h2><p className="muted text-xs">{t('Dónde ves la partida. Se aplica la próxima vez que entres a una partida; dentro de la partida ya no se cambia. También puedes elegirlo en la sala de espera.')}</p><SceneryPicker /></div>
        <div className="panel space-y-2 p-4"><h2 className="display text-lg">{t('Calidad gráfica 3D')}</h2><Seg v={quality} set={setQuality} opts={[['auto', t('Automática')], ['low', t('Baja')], ['high', t('Alta')]]} /><p className="muted text-xs">{t('Baja reduce sombras y resolución; úsala en móviles o equipos lentos.')}</p></div>
        <div className="panel space-y-2 p-4"><h2 className="display text-lg">{t('Velocidad de animaciones')}</h2><Seg v={anim === 0 ? '0' : '1'} set={(x) => setAnim(Number(x))} opts={[['1', t('Normal')], ['0', t('Reducidas (sin movimiento)')]]} /></div>
        <div className="panel p-4">
          <h2 className="display mb-1 text-lg">{t('Cuenta')}</h2>
          {guest ? <><p className="muted mb-3 text-sm">{t('Juegas como invitado: tu progreso vive en este navegador. Crea una cuenta para conservarlo y usarlo en otros dispositivos.')}</p><button className="btn btn-brand" onClick={() => go({ name: 'auth', mode: 'register' })}>{t('Crear cuenta')}</button> <button className="btn" onClick={() => go({ name: 'auth', mode: 'login' })}>{t('Iniciar sesión')}</button></>
            : <><p className="muted mb-3 text-sm">{t('Sesión: {email}', { email })}</p><button className="btn" onClick={async () => { await supabase.auth.signOut(); location.href = location.pathname; }}>{t('Cerrar sesión')}</button></>}
          {guest && <div className="mt-3"><button className="btn" onClick={async () => { if (!confirm(t('¿Reiniciar tu identidad de invitado? Perderás su progreso.'))) return; await supabase.auth.signOut(); toast(t('Sesión reiniciada'), 'ok'); location.href = location.pathname; }}>{t('Reiniciar identidad')}</button></div>}
        </div>
        <p className="muted pb-2 text-center text-xs">{t('Versión del sitio: {buildLabel}', { buildLabel: buildLabel() })}</p>
      </div>
    </Page>
  );
}
