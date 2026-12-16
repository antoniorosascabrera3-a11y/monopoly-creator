import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePublicProfiles, type Profile } from '../lib/me';
import { useApp } from '../lib/ctx';
import { sfx } from '../lib/sfx';

export type Staff = { role?: string | null; color?: string | null };
export const isAdmin = (s?: Staff | null) => s?.role === 'admin';
/** El color viene de Supabase; se valida el formato por seguridad y se usa rojo brillante si falta. */
export const staffColor = (c?: string | null) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#ff2d2d');
export const staffOf = (p?: { display_role?: string | null; name_color?: string | null } | null): Staff => ({ role: p?.display_role ?? null, color: p?.name_color ?? null });

export function Crown({ size = 14 }: { size?: number }) {
  return (
    <svg className="admin-crown" width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d="M2.5 8l5 4.5L12 4l4.5 8.5L21.5 8l-2 11h-15z" fill="#ffd23f" stroke="#b8860b" strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="2.5" cy="8" r="1.6" fill="#fff2a8" /><circle cx="12" cy="4" r="1.6" fill="#fff2a8" /><circle cx="21.5" cy="8" r="1.6" fill="#fff2a8" />
    </svg>
  );
}
export const AdminBadge = () => <span className="admin-badge" title="Administrador de Toñopoly">ADMIN</span>;

/** Nombre de jugador: si es administrador, rojo con degradado animado, corona e insignia ADMIN. */
export function PlayerName({ name, staff, badge = true, crown = true, className = '' }: { name: string; staff?: Staff | null; badge?: boolean; crown?: boolean; className?: string }) {
  if (!isAdmin(staff)) return <span className={className}>{name}</span>;
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 ${className}`}>
      {crown && <Crown />}
      <span className="admin-name truncate" style={{ ['--ac' as string]: staffColor(staff?.color) }}>{name}</span>
      {badge && <AdminBadge />}
    </span>
  );
}

/** Marco de administrador: negro con bordes dorados y partículas. */
export function AdminFrame({ children }: { children: React.ReactNode }) {
  const sparks = useMemo(() => Array.from({ length: 8 }, (_, i) => ({ dx: Math.cos(i * 0.8) * 26, dy: Math.sin(i * 0.8) * 26, d: (i * 0.27).toFixed(2) })), []);
  return <span className="admin-frame">{children}{sparks.map((s, i) => <i key={i} style={{ ['--dx' as string]: `${s.dx}px`, ['--dy' as string]: `${s.dy}px`, animationDelay: `${s.d}s` }} />)}</span>;
}

/** Rol y color de varios jugadores (datos reales de Supabase vía get_profiles; el usuario actual se toma de su propio perfil). */
export function useStaff(ids: string[]) {
  const { uid, me } = useApp();
  const map = usePublicProfiles(ids);
  return (id: string): Staff => {
    if (id === uid && me?.profile) return staffOf(me.profile as Profile);
    return staffOf(map[id]);
  };
}

/** Mensaje especial cuando un administrador entra a la sala (una vez por administrador y sala en esta sesión). */
export function AdminJoinBanner({ roomId, ids, names }: { roomId: string; ids: string[]; names: Record<string, string> }) {
  const { uid, sound } = useApp();
  const staff = useStaff(ids);
  const [show, setShow] = useState<{ id: string; name: string; color: string }[]>([]);
  const seen = useRef<Set<string>>(new Set());
  useEffect(() => {
    const fresh = ids.filter((id) => id !== uid && isAdmin(staff(id)) && !seen.current.has(id) && !sessionStorage.getItem(`mc.adm.${roomId}.${id}`));
    if (!fresh.length) return;
    for (const id of fresh) { seen.current.add(id); try { sessionStorage.setItem(`mc.adm.${roomId}.${id}`, '1'); } catch { /* sin almacenamiento */ } }
    const items = fresh.map((id) => ({ id, name: names[id] ?? 'Administrador', color: staffColor(staff(id).color) }));
    setShow((s) => [...s, ...items]); sfx('reveal', sound);
    const t = setTimeout(() => setShow((s) => s.filter((x) => !items.some((i) => i.id === x.id))), 5000);
    return () => clearTimeout(t);
  });
  if (!show.length) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-16 z-[95]" role="status">
      {show.map((s, i) => (
        <div key={s.id} className="absolute left-1/2 flex items-center gap-2 rounded-xl border-2 px-4 py-2 text-base font-black shadow-2xl" style={{ top: i * 56, background: '#000d', borderColor: '#ffd23f', animation: 'adminToast 5s ease both', color: '#fff', boxShadow: `0 0 28px ${s.color}aa` }}>
          <Crown size={22} /><span>El administrador</span><span className="admin-name" style={{ ['--ac' as string]: s.color }}>{s.name}</span><span>ha entrado a la sala</span><AdminBadge />
        </div>
      ))}
    </div>, document.body);
}
