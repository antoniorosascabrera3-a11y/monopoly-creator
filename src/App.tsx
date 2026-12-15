import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AppCtx, type Ctx, type Draft, type View } from './lib/ctx';
import { ensureUser, supabase } from './lib/supabase';
import { Menu } from './screens/Menu';
import { Create, Join, Online } from './screens/Lobbies';
import { RoomScreen } from './screens/Room';
import { Creator } from './screens/Creator';
import { Profile, Rules, Saved, Settings } from './screens/Misc';

const ls = {
  get: (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
};

export default function App() {
  const [uid, setUid] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [name, setNameS] = useState(() => ls.get('mc.name', ''));
  const [theme, setThemeS] = useState<'light' | 'dark'>(() => (ls.get('mc.theme', '') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) as 'light' | 'dark');
  const [sound, setSoundS] = useState(() => ls.get('mc.sound', 'on') === 'on');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: 'ok' | 'err' }[]>([]);
  const initial = new URLSearchParams(location.search).get('sala');
  const [view, setView] = useState<View>(initial ? { name: 'join', code: initial } : { name: 'menu' });

  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); }, [theme]);
  useEffect(() => {
    ensureUser().then(async (u) => {
      setUid(u.id);
      if (!ls.get('mc.name', '')) { const { data } = await supabase.from('profiles').select('name').eq('id', u.id).maybeSingle(); if (data?.name && data.name !== 'Jugador') setNameS(data.name); }
    }).catch((e) => setErr(e.message));
  }, []);

  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random(); setToasts((t) => [...t.slice(-3), { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 5000 : 2600);
  }, []);
  const go = useCallback((v: View) => { setView(v); window.scrollTo(0, 0); if (location.search) history.replaceState(null, '', location.pathname); }, []);

  const ctx: Ctx | null = useMemo(() => uid ? {
    uid, name, setName: (n) => { setNameS(n); ls.set('mc.name', n); },
    theme, setTheme: (t) => { setThemeS(t); ls.set('mc.theme', t); },
    sound, setSound: (b) => { setSoundS(b); ls.set('mc.sound', b ? 'on' : 'off'); },
    go, draft, setDraft, toast,
  } : null, [uid, name, theme, sound, go, draft, toast]);

  if (err) return <div className="mx-auto max-w-md p-8"><div className="panel p-4"><h1 className="display mb-2 text-xl">No se pudo conectar</h1><p className="text-sm">{err}</p><button className="btn mt-3" onClick={() => location.reload()}>Reintentar</button></div></div>;
  if (!ctx) return <div className="flex h-full items-center justify-center muted">Conectando…</div>;

  return (
    <AppCtx.Provider value={ctx}>
      {view.name === 'menu' && <Menu />}
      {view.name === 'online' && <Online />}
      {view.name === 'create' && <Create />}
      {view.name === 'join' && <Join code={view.code} />}
      {view.name === 'room' && <RoomScreen roomId={view.roomId} />}
      {view.name === 'creator' && <Creator key={draft?.id ?? 'new'} />}
      {view.name === 'saved' && <Saved />}
      {view.name === 'rules' && <Rules />}
      {view.name === 'profile' && <Profile />}
      {view.name === 'settings' && <Settings />}
      <div className="pointer-events-none fixed inset-x-0 bottom-3 z-50 flex flex-col items-center gap-2 px-3" role="status" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-auto rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-lg" style={{ background: t.kind === 'err' ? 'var(--brand)' : 'var(--ink)' }}>{t.msg}</motion.div>
          ))}
        </AnimatePresence>
      </div>
    </AppCtx.Provider>
  );
}
