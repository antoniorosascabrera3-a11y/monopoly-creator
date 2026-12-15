import { useEffect, useState } from 'react';
import { useApp } from '../lib/ctx';
import { supabase } from '../lib/supabase';
import { Page, Toggle } from '../components/ui';
import type { Config } from '@engine/index.ts';

export function Saved() {
  const { uid, go, setDraft, toast } = useApp();
  const [rows, setRows] = useState<{ id: string; name: string; config: Config; created_at: string }[] | null>(null);
  const load = () => supabase.from('rule_configs').select('*').eq('owner', uid).order('created_at', { ascending: false }).then(({ data }) => setRows((data ?? []) as never));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [uid]);
  return (
    <Page title="Mis configuraciones">
      <div className="panel p-4">
        {rows === null && <p className="muted text-sm">Cargando…</p>}
        {rows?.length === 0 && <p className="muted text-sm">Aún no guardaste ninguna. Crea una en “Personalizar Monopoly”.</p>}
        <ul className="space-y-3">{rows?.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1"><div className="truncate font-semibold">{r.name}</div><div className="muted text-xs">{new Date(r.created_at).toLocaleDateString()} · ${r.config.rules.startMoney} iniciales</div></div>
            <button className="btn !py-1" onClick={() => { setDraft({ id: r.id, name: r.name, config: r.config }); go({ name: 'create' }); }}>Usar</button>
            <button className="btn !py-1" onClick={() => { setDraft({ id: r.id, name: r.name, config: r.config }); go({ name: 'creator' }); }}>Editar</button>
            <button className="btn !py-1" onClick={async () => { const { error } = await supabase.from('rule_configs').delete().eq('id', r.id); if (error) toast(error.message, 'err'); else load(); }}>Eliminar</button>
          </li>))}</ul>
      </div>
    </Page>
  );
}

export function Rules() {
  const S = ({ t, children }: { t: string; children: React.ReactNode }) => <section className="panel mb-3 p-4"><h2 className="display mb-1 text-lg">{t}</h2><div className="space-y-1 text-sm leading-relaxed">{children}</div></section>;
  return (
    <Page title="Reglas del juego">
      <S t="Objetivo"><p>Ser el último jugador que no quede en bancarrota. Si la sala tiene límite de rondas, gana quien tenga más patrimonio (dinero + propiedades + construcciones) al terminar.</p></S>
      <S t="Tu turno"><p>Lanza los dados y tu ficha avanza. Al pasar por la Salida cobras el sueldo configurado. Si sacas dobles juegas otra vez; con tres dobles seguidos vas a la cárcel.</p></S>
      <S t="Propiedades"><p>Si caes en una propiedad libre puedes comprarla. Si no la compras, se subasta entre todos (si la sala tiene subastas activadas). Si cae alguien en una propiedad tuya, te paga alquiler; es el doble si tienes todo el grupo de color.</p></S>
      <S t="Construir"><p>Con todo un grupo de color puedes construir casas (hasta 4) y luego un hotel, siempre de forma pareja entre las propiedades del grupo. Se vende una construcción por la mitad de su costo.</p></S>
      <S t="Hipotecas"><p>Puedes hipotecar una propiedad sin construcciones y recibir la mitad de su precio. No cobra alquiler mientras esté hipotecada. Para deshipotecarla pagas el valor más 10 %.</p></S>
      <S t="Cárcel"><p>Vas a la cárcel por la casilla “Ve a la cárcel”, ciertas cartas o tres dobles seguidos. Sales sacando dobles, pagando la fianza, usando una carta de salida o, al tercer intento fallido, pagando la fianza y avanzando.</p></S>
      <S t="Cartas"><p>Suerte y Caja de comunidad se aplican automáticamente: dinero, movimientos, cárcel o cobros a los demás jugadores. Puedes editarlas en Personalizar.</p></S>
      <S t="Deudas y bancarrota"><p>Si debes más de lo que tienes, vende construcciones o hipoteca para pagar. Si no puedes, te declaras en bancarrota: tus propiedades pasan a quien te cobró (o al banco).</p></S>
      <S t="Partidas en línea"><p>El servidor tira los dados y valida cada jugada, así que nadie puede alterar su dinero. Si pierdes la conexión, entra con el mismo código y recuperas tu lugar.</p></S>
    </Page>
  );
}

export function Profile() {
  const { uid, name, setName, toast } = useApp();
  const [n, setN] = useState(name);
  return (
    <Page title="Perfil">
      <div className="panel space-y-3 p-4">
        <div><label className="lbl" htmlFor="pn">Nombre de jugador</label><input id="pn" className="field" maxLength={20} value={n} onChange={(e) => setN(e.target.value)} /></div>
        <button className="btn btn-brand" onClick={async () => {
          if (!n.trim()) return toast('El nombre no puede estar vacío', 'err');
          setName(n.trim());
          const { error } = await supabase.from('profiles').upsert({ id: uid, name: n.trim() });
          toast(error ? error.message : 'Perfil guardado', error ? 'err' : 'ok');
        }}>Guardar</button>
        <p className="muted text-xs">Identificador de jugador: {uid.slice(0, 8)}. Se guarda en este navegador.</p>
      </div>
    </Page>
  );
}

export function Settings() {
  const { theme, setTheme, sound, setSound, toast } = useApp();
  return (
    <Page title="Ajustes">
      <div className="space-y-3">
        <Toggle on={theme === 'dark'} onChange={(b) => setTheme(b ? 'dark' : 'light')} label="Modo oscuro" />
        <Toggle on={sound} onChange={setSound} label="Sonidos" />
        <div className="panel p-4">
          <h2 className="display mb-1 text-lg">Sesión</h2>
          <p className="muted mb-3 text-sm">Tu identidad vive en este navegador. Si la reinicias, perderás el acceso a tus partidas y configuraciones guardadas.</p>
          <button className="btn" onClick={async () => { if (!confirm('¿Reiniciar tu identidad? Perderás el acceso a tus partidas y configuraciones.')) return; await supabase.auth.signOut(); toast('Sesión reiniciada', 'ok'); location.href = location.pathname; }}>Reiniciar identidad</button>
        </div>
      </div>
    </Page>
  );
}
