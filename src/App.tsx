import { MotionConfig } from 'framer-motion';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Analytics } from '@vercel/analytics/react';
import { AppCtx, type Ctx, type Draft, type View } from './lib/ctx';
import { ensureUser, supabase } from './lib/supabase';
import { Menu } from './screens/Menu';
import { Create, Join, Online } from './screens/Lobbies';
import { RoomScreen } from './screens/Room';
import { Creator } from './screens/Creator';
import { Rules, Saved, Settings } from './screens/Misc';
import { lazy, Suspense } from 'react';
import { loadMe, type MeData } from './lib/me';
import { loadRoles, useRoles } from './lib/roles';
import { t, useLang } from './lib/i18n';
const Auth = lazy(() => import('./screens/Account').then((m) => ({ default: m.Auth })));
const ProfileScreen = lazy(() => import('./screens/Account').then((m) => ({ default: m.ProfileScreen })));
const Shop = lazy(() => import('./screens/Store').then((m) => ({ default: m.Shop })));
const Missions = lazy(() => import('./screens/Progress').then((m) => ({ default: m.Missions })));
const Ranking = lazy(() => import('./screens/Ranking').then((m) => ({ default: m.Ranking })));
const Compete = lazy(() => import('./screens/Ranking').then((m) => ({ default: m.Compete })));
const AdminPanel = lazy(() => import('./screens/Admin').then((m) => ({ default: m.AdminPanel })));
const Social = lazy(() => import('./screens/Social').then((m) => ({ default: m.Social })));

const ls = {
  get: (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
};

export default function App() {
  useRoles();
  const lang = useLang(); // al cambiar de idioma se vuelven a dibujar las pantallas con los textos nuevos
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => { if (uid) loadRoles(true); }, [uid]);
  const [err, setErr] = useState('');
  const [name, setNameS] = useState(() => ls.get('mc.name', ''));
  const [theme, setThemeS] = useState<'light' | 'dark'>(() => (ls.get('mc.theme', '') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) as 'light' | 'dark');
  const [sound, setSoundS] = useState(() => ls.get('mc.sound', 'on') === 'on');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [me, setMe] = useState<MeData | null>(null); const [guest, setGuest] = useState(true); const [email, setEmail] = useState<string | null>(null);
  const [quality, setQualityS] = useState<'auto' | 'high' | 'low'>(() => ls.get('mc.quality', 'auto') as 'auto'); const [anim, setAnimS] = useState(() => Number(ls.get('mc.anim', '1') ?? 1)); const [particles, setParticlesS] = useState(() => ls.get('mc.particles', 'on') === 'on');
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: 'ok' | 'err' }[]>([]);
  const qs = new URLSearchParams(location.search); const initial = qs.get('sala'); const pago = qs.get('pago'); const sid = qs.get('session_id') ?? undefined;
  const [view, setView] = useState<View>(initial ? { name: 'join', code: initial } : pago === 'ok' || pago === 'cancelado' ? { name: 'shop', tab: 'gems', payment: { result: pago, sessionId: sid && /^cs_(test|live)_[A-Za-z0-9]+$/.test(sid) ? sid : undefined } } : { name: 'menu' });

  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); }, [theme]);
  useEffect(() => { document.documentElement.dataset.anim = anim === 0 ? '0' : '1'; }, [anim]); // las miniaturas RGB solo cambian de color si las animaciones están activas
  useEffect(() => {
    ensureUser().then(async (u) => {
      setUid(u.id); setGuest(!!u.is_anonymous); setEmail(u.email ?? null);
      if (!ls.get('mc.name', '')) { const { data } = await supabase.from('profiles').select('name').eq('id', u.id).maybeSingle(); if (data?.name && data.name !== 'Jugador') setNameS(data.name); }
    }).catch((e) => setErr(e.message));
  }, []);

  const refreshMe = useCallback(async () => { try { const d = await loadMe(); setMe(d); if (d.profile.username && !ls.get('mc.name', '')) setNameS(d.profile.username); if (d.seasonRewards.length) toast(t('Recompensa de temporada: +{v} monedas', { v: d.seasonRewards.reduce((n, r) => n + r.coins, 0) }), 'ok'); } catch { /* la cuenta se carga cuando el servidor esté disponible */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!uid) return; refreshMe(); const iv = setInterval(() => { if (!document.hidden) refreshMe(); }, 60000); return () => clearInterval(iv); }, [uid, refreshMe]);
  useEffect(() => { const { data } = supabase.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') setView({ name: 'auth', mode: 'newpass' }); }); return () => data.subscription.unsubscribe(); }, []);
  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random(); setToasts((tl) => [...tl.slice(-3), { id, msg, kind }]);
    setTimeout(() => setToasts((tl) => tl.filter((x) => x.id !== id)), kind === 'err' ? 5000 : 2600);
  }, []);
  const go = useCallback((v: View) => { setView(v); window.scrollTo(0, 0); if (location.search) history.replaceState(null, '', location.pathname); }, []);

  const ctx: Ctx | null = useMemo(() => uid ? {
    uid, name, setName: (n) => { setNameS(n); ls.set('mc.name', n); },
    theme, setTheme: (tl) => { setThemeS(tl); ls.set('mc.theme', tl); },
    sound, setSound: (b) => { setSoundS(b); ls.set('mc.sound', b ? 'on' : 'off'); },
    go, draft, setDraft, toast, me, refreshMe, guest, email,
    quality, setQuality: (q) => { setQualityS(q); ls.set('mc.quality', q); }, anim, setAnim: (n) => { setAnimS(n); ls.set('mc.anim', String(n)); }, particles, setParticles: (b) => { setParticlesS(b); ls.set('mc.particles', b ? 'on' : 'off'); },
  } : null, [uid, name, theme, sound, go, draft, toast, me, refreshMe, guest, email, quality, anim, particles]);

  if (err) return <div className="mx-auto max-w-md p-8"><div className="panel p-4"><h1 className="display mb-2 text-xl">{t('No se pudo conectar')}</h1><p className="text-sm">{err}</p><button className="btn mt-3" onClick={() => location.reload()}>{t('Reintentar')}</button></div></div>;
  if (!ctx) return <div className="flex h-full items-center justify-center muted">{t('Conectando…')}</div>;

  return (
    <AppCtx.Provider value={ctx}>
    <MotionConfig reducedMotion={anim === 0 ? 'always' : 'user'}>
      <Fragment key={lang}>
      {view.name === 'menu' && <Menu />}
      {view.name === 'online' && <Online />}
      {view.name === 'create' && <Create />}
      {view.name === 'join' && <Join code={view.code} />}
      {view.name === 'room' && <RoomScreen roomId={view.roomId} />}
      {view.name === 'creator' && <Creator key={draft?.id ?? 'new'} />}
      {view.name === 'saved' && <Saved />}
      {view.name === 'rules' && <Rules />}
      <Suspense fallback={<div className="flex h-full items-center justify-center muted">{t('Cargando…')}</div>}>
        {view.name === 'profile' && <ProfileScreen userId={view.userId} />}
        {view.name === 'auth' && <Auth mode={view.mode} />}
        {view.name === 'shop' && <Shop tab={view.tab} payment={view.payment} />}
        {view.name === 'missions' && <Missions />}
        {view.name === 'ranking' && <Ranking />}
        {view.name === 'compete' && <Compete />}
        {view.name === 'social' && <Social />}
        {view.name === 'admin' && <AdminPanel />}
      </Suspense>
      {view.name === 'settings' && <Settings />}
      </Fragment>
      <div className="pointer-events-none fixed inset-x-0 bottom-3 z-50 flex flex-col items-center gap-2 px-3" role="status" aria-live="polite">
        <AnimatePresence>
          {toasts.map((tl) => (
            <motion.div key={tl.id} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-auto rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-lg" style={{ background: tl.kind === 'err' ? 'var(--brand)' : 'var(--ink)' }}>{tl.msg}</motion.div>
          ))}
        </AnimatePresence>
      </div>
      <Analytics />
    </MotionConfig>
    </AppCtx.Provider>
  );
}
