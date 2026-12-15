import { motion } from 'framer-motion';
import { useApp, type View } from '../lib/ctx';

const ITEMS: { label: string; sub: string; color: string; to: View }[] = [
  { label: 'JUGAR ONLINE', sub: 'Vuelve a tus partidas o entra a una nueva', color: '#955436', to: { name: 'online' } },
  { label: 'CREAR SALA', sub: 'Elige las reglas y comparte el código', color: '#aae0fa', to: { name: 'create' } },
  { label: 'UNIRSE A UNA SALA', sub: 'Escribe el código que te dio tu amigo', color: '#d93a96', to: { name: 'join' } },
  { label: 'PERSONALIZAR MONOPOLY', sub: 'Reglas, tablero, cartas y fichas', color: '#f7941d', to: { name: 'creator' } },
  { label: 'MIS CONFIGURACIONES', sub: 'Tus versiones guardadas', color: '#ed1b24', to: { name: 'saved' } },
  { label: 'REGLAS DEL JUEGO', sub: 'Cómo se juega aquí', color: '#f6d800', to: { name: 'rules' } },
  { label: 'PERFIL', sub: 'Tu nombre de jugador', color: '#1fb25a', to: { name: 'profile' } },
  { label: 'AJUSTES', sub: 'Tema, sonido y sesión', color: '#0072bb', to: { name: 'settings' } },
];

export function Menu() {
  const { go, name } = useApp();
  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-16 pt-8">
      <motion.div initial={{ rotate: -6, scale: 0.8, opacity: 0 }} animate={{ rotate: -2, scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 160, damping: 12 }}
        className="mx-auto mb-2 max-w-2xl rounded-md border-4 border-white px-6 py-5 text-center text-white shadow-xl ring-4" style={{ background: 'var(--brand)', ['--tw-ring-color' as string]: 'var(--brand)' }}>
        <h1 className="display text-4xl sm:text-6xl">MONOPOLY CREATOR</h1>
      </motion.div>
      <p className="muted mb-8 text-center">{name ? `Hola, ${name}. ` : ''}Arma tu propio Monopoly y juégalo en línea con 2 a 6 amigos.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {ITEMS.map((it, i) => (
          <motion.button key={it.label} onClick={() => go(it.to)} initial={{ y: -30, opacity: 0, rotate: i % 2 ? 3 : -3 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ delay: 0.25 + i * 0.07, type: 'spring', stiffness: 220, damping: 18 }}
            whileHover={{ y: -4 }} whileTap={{ scale: 0.98 }} className="panel overflow-hidden text-left shadow-md" style={{ borderWidth: 2, borderColor: 'var(--ink)' }}>
            <div className="h-7 w-full" style={{ background: it.color }} />
            <div className="p-4">
              <div className="display text-lg">{it.label}</div>
              <div className="muted text-sm">{it.sub}</div>
            </div>
          </motion.button>
        ))}
      </div>
    </div>
  );
}
