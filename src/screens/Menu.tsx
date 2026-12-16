import { motion } from 'framer-motion';
import { Globe, KeyRound, Palette, FolderHeart, BookOpen, UserRound, Settings, Play, PlusCircle, Dices } from 'lucide-react';
import type { ComponentType } from 'react';
import { useApp, type View } from '../lib/ctx';

interface Item { label: string; sub: string; icon: ComponentType<{ size?: number }>; hue: string; to: View }
const ITEMS: Item[] = [
  { label: 'Crear sala', sub: 'Reglas, tiempos y visibilidad', icon: PlusCircle, hue: '#d49a1f', to: { name: 'create' } },
  { label: 'Explorar salas', sub: 'Entra a salas públicas sin código', icon: Globe, hue: '#2dd4bf', to: { name: 'online' } },
  { label: 'Unirse con código', sub: 'Para salas privadas de amigos', icon: KeyRound, hue: '#a78bfa', to: { name: 'join' } },
  { label: 'Personalizar', sub: 'Reglas, tablero, cartas y fichas', icon: Palette, hue: '#f97316', to: { name: 'creator' } },
  { label: 'Mis configuraciones', sub: 'Tus versiones guardadas', icon: FolderHeart, hue: '#f43f5e', to: { name: 'saved' } },
  { label: 'Reglas del juego', sub: 'Cómo se juega aquí', icon: BookOpen, hue: '#eab308', to: { name: 'rules' } },
  { label: 'Perfil', sub: 'Tu nombre de jugador', icon: UserRound, hue: '#22c55e', to: { name: 'profile' } },
  { label: 'Ajustes', sub: 'Tema, sonido y sesión', icon: Settings, hue: '#38bdf8', to: { name: 'settings' } },
];

export function Menu() {
  const { go, name } = useApp();
  return (
    <div className="relative mx-auto w-full max-w-5xl overflow-hidden px-4 pb-16 pt-10">
      <div className="menu-glow pointer-events-none absolute inset-x-0 top-0 h-80" aria-hidden />
      {[['8%', '14%', -12, 46], ['86%', '10%', 14, 38], ['92%', '58%', -8, 30], ['3%', '66%', 10, 34]].map(([l, t, r, sz], i) => (
        <Dices key={i} className="floaty pointer-events-none absolute opacity-[.13]" style={{ left: l as string, top: t as string, ['--r' as string]: `${r}deg`, animationDelay: `${i * 1.3}s` }} size={sz as number} aria-hidden />
      ))}
      <motion.header initial={{ y: -24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 140, damping: 16 }} className="relative mb-8 text-center">
        <div className="mb-1 text-xs font-extrabold uppercase tracking-[0.35em]" style={{ color: 'var(--gold)' }}>{name ? `Bienvenido, ${name}` : 'Bienvenido'}</div>
        <h1 className="display gold-text text-5xl sm:text-7xl" style={{ filter: 'drop-shadow(0 6px 18px color-mix(in srgb, var(--gold) 35%, transparent))' }}>MONOPOLY CREATOR</h1>
        <p className="muted mx-auto mt-2 max-w-md text-sm sm:text-base">Arma tu propio Monopoly y juégalo en línea con 2 a 6 jugadores.</p>
      </motion.header>

      <motion.div className="relative mb-8 flex justify-center" initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.15, type: 'spring', stiffness: 200, damping: 14 }}>
        <motion.button className="btn btn-brand btn-play" whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.97 }} onClick={() => go({ name: 'online' })}>
          <Play size={24} fill="currentColor" />JUGAR
        </motion.button>
      </motion.div>

      <div className="relative grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ITEMS.map((it, i) => (
          <motion.button key={it.label} onClick={() => go(it.to)} initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.25 + i * 0.05, type: 'spring', stiffness: 220, damping: 20 }}
            whileHover={{ y: -5 }} whileTap={{ scale: 0.97 }} className="panel group relative overflow-hidden p-4 text-left">
            <span className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${it.hue}, transparent)` }} />
            <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl transition-transform group-hover:scale-110 group-hover:-rotate-6" style={{ background: `color-mix(in srgb, ${it.hue} 22%, transparent)`, color: it.hue }}><it.icon size={24} /></span>
            <div className="display text-lg leading-tight">{it.label}</div>
            <div className="muted mt-0.5 text-xs">{it.sub}</div>
          </motion.button>
        ))}
      </div>
    </div>
  );
}
