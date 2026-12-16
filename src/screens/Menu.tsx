import { motion } from 'framer-motion';
import { ShieldCheck, Swords, Trophy, Users, ShoppingBag, Target, Coins, Globe, KeyRound, Palette, FolderHeart, BookOpen, UserRound, Settings, Play, PlusCircle, Dices } from 'lucide-react';
import type { ComponentType } from 'react';
import { useApp, type View } from '../lib/ctx';
import { roleDef, useRoles } from '../lib/roles';
import { PlayerName, isAdmin, staffOf } from '../components/AdminName';
import { Avatar, LevelBadge, RankEmblem, StreakFlame } from '../components/Rank';

interface Item { label: string; sub: string; icon: ComponentType<{ size?: number }>; hue: string; to: View }
const SECTIONS: { title: string; items: Item[] }[] = [
  { title: 'Jugar', items: [
    { label: 'Crear sala', sub: 'Reglas, tiempos y visibilidad', icon: PlusCircle, hue: '#d49a1f', to: { name: 'create' } },
    { label: 'Explorar salas', sub: 'Entra a salas públicas sin código', icon: Globe, hue: '#2dd4bf', to: { name: 'online' } },
    { label: 'Unirse con código', sub: 'Para salas privadas de amigos', icon: KeyRound, hue: '#a78bfa', to: { name: 'join' } },
    { label: 'Competitivo', sub: 'Partida clasificatoria con rangos', icon: Swords, hue: '#ef4444', to: { name: 'compete' } },
  ] },
  { title: 'Comunidad y progreso', items: [
    { label: 'Clasificación', sub: 'Mejores jugadores', icon: Trophy, hue: '#f5b800', to: { name: 'ranking' } },
    { label: 'Misiones', sub: 'Diarias, semanales y logros', icon: Target, hue: '#84cc16', to: { name: 'missions' } },
    { label: 'Amigos', sub: 'Invita y chatea', icon: Users, hue: '#06b6d4', to: { name: 'social' } },
    { label: 'Tienda', sub: 'Cosméticos con monedas', icon: ShoppingBag, hue: '#d946ef', to: { name: 'shop' } },
  ] },
  { title: 'Tu Toñopoly', items: [
    { label: 'Personalizar', sub: 'Reglas, tablero, cartas y fichas', icon: Palette, hue: '#f97316', to: { name: 'creator' } },
    { label: 'Mis configuraciones', sub: 'Tus versiones guardadas', icon: FolderHeart, hue: '#f43f5e', to: { name: 'saved' } },
    { label: 'Reglas del juego', sub: 'Cómo se juega aquí', icon: BookOpen, hue: '#eab308', to: { name: 'rules' } },
    { label: 'Mi perfil', sub: 'Estadísticas, rango y logros', icon: UserRound, hue: '#22c55e', to: { name: 'profile' } },
  ] },
];

export function Menu() {
  const { go, name, me, guest } = useApp(); const pf = me?.profile; useRoles();
  const rd = roleDef(pf?.display_role); const isStaff = !!rd && (rd.can_moderate || rd.can_manage);
  return (
    <div className="relative mx-auto w-full max-w-5xl overflow-hidden px-4 pb-16 pt-10">
      <div className="menu-glow pointer-events-none absolute inset-x-0 top-0 h-80" aria-hidden />
      {[['8%', '14%', -12, 46], ['86%', '10%', 14, 38], ['92%', '58%', -8, 30], ['3%', '66%', 10, 34]].map(([l, t, r, sz], i) => (
        <Dices key={i} className="floaty pointer-events-none absolute opacity-[.13]" style={{ left: l as string, top: t as string, ['--r' as string]: `${r}deg`, animationDelay: `${i * 1.3}s` }} size={sz as number} aria-hidden />
      ))}
      <div className="relative mx-auto mb-4 flex w-fit max-w-full items-center gap-2">
      {pf && <button onClick={() => go({ name: 'profile' })} className="panel relative flex w-fit max-w-full items-center gap-3 px-3 py-2" aria-label="Abrir mi perfil"><Avatar avatar={pf.avatar} frame={pf.frame} size={40} admin={isAdmin(staffOf(pf))} /><span className="text-left"><b className="block leading-tight"><PlayerName name={pf.username ?? name} staff={staffOf(pf)} />{guest ? ' (invitado)' : ''}</b><span className="flex items-center gap-1 text-xs"><LevelBadge xp={pf.xp} /></span></span><RankEmblem points={pf.rating} size={34} showLabel /><StreakFlame n={pf.streak} size={22} /><span className="money-pill"><Coins size={13} />{pf.coins}</span><span className="money-pill" title="Diamantes">💎 {pf.diamonds ?? 0}</span></button>}
        {isStaff && <button className="panel flex h-12 items-center justify-center gap-1.5 px-3 text-sm font-bold" onClick={() => go({ name: 'admin' })} aria-label="Panel de staff"><ShieldCheck size={18} />Staff</button>}
        <button className="panel flex h-12 w-12 items-center justify-center" onClick={() => go({ name: 'settings' })} aria-label="Ajustes" title="Ajustes"><Settings size={22} /></button>
      </div>
      <motion.header initial={{ y: -24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 140, damping: 16 }} className="relative mb-8 text-center">
        <div className="mb-1 text-xs font-extrabold uppercase tracking-[0.35em]" style={{ color: 'var(--gold)' }}>{name ? `Bienvenido, ${name}` : 'Bienvenido'}</div>
        <h1 className="display gold-text text-5xl sm:text-7xl" style={{ filter: 'drop-shadow(0 6px 18px color-mix(in srgb, var(--gold) 35%, transparent))' }}>TOÑOPOLY</h1>
        <p className="muted mx-auto mt-2 max-w-md text-sm sm:text-base">Arma tu propio Toñopoly y juégalo en línea con 2 a 8 jugadores.</p>
      </motion.header>

      <motion.div className="relative mb-8 flex justify-center" initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.15, type: 'spring', stiffness: 200, damping: 14 }}>
        <motion.button className="btn btn-brand btn-play" whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.97 }} onClick={() => go({ name: 'online' })}>
          <Play size={24} fill="currentColor" />JUGAR
        </motion.button>
      </motion.div>

      <div className="relative space-y-6">
        {SECTIONS.map((sec, si) => (
          <section key={sec.title} aria-label={sec.title}>
            <h2 className="mb-2 text-xs font-extrabold uppercase tracking-[0.25em]" style={{ color: 'var(--gold)' }}>{sec.title}</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {sec.items.map((it, i) => (
                <motion.button key={it.label} onClick={() => go(it.to)} initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.2 + (si * 4 + i) * 0.04, type: 'spring', stiffness: 220, damping: 20 }}
                  whileHover={{ y: -5 }} whileTap={{ scale: 0.97 }} className="panel group relative flex min-h-[132px] flex-col overflow-hidden p-4 text-left">
                  <span className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${it.hue}, transparent)` }} />
                  <span className="mb-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-110 group-hover:-rotate-6" style={{ background: `color-mix(in srgb, ${it.hue} 22%, transparent)`, color: it.hue }}><it.icon size={24} /></span>
                  <div className="display text-base leading-tight sm:text-lg">{it.label}</div>
                  <div className="muted mt-0.5 text-xs">{it.sub}</div>
                </motion.button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
