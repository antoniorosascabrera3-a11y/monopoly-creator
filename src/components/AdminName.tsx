import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Crown as CrownIcon, Shield, Star, Heart, Zap, Flame, Gem, Wrench } from 'lucide-react';
import { usePublicProfiles, type Profile } from '../lib/me';
import { roleDef, useRoles, type RoleDef, roleLabel } from '../lib/roles';
import { useApp } from '../lib/ctx';
import { sfx } from '../lib/sfx';
import { t, displayName } from '../lib/i18n';

export type Staff = { role?: string | null; color?: string | null };
/** ¿Tiene un rango de staff (distinto de "player")? Los rangos vienen del catálogo `staff_roles` de Supabase. */
export const isAdmin = (s?: Staff | null) => !!roleDef(s?.role)?.frame;
export const hasRole = (s?: Staff | null) => !!roleDef(s?.role);
export const staffOf = (p?: { display_role?: string | null; name_color?: string | null } | null): Staff => ({ role: p?.display_role ?? null, color: p?.name_color ?? null });
/** El color viene de Supabase; se valida el formato por seguridad. */
export const staffColor = (c?: string | null, def?: RoleDef) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : def?.color ?? '#ff2d2d');

const STOPS = (d: RoleDef, c1: string): string[] => {
  const c2 = d.color2 ?? c1;
  switch (d.style) {
    case 'gold': return ['#ffd23f', '#fff2a8', '#b8860b', '#ffd23f'];
    case 'ice': return [c1, '#e0f2fe', c2, c1];
    case 'neon': return [c1, '#ffffff', c2, c1];
    case 'gradient': return [c1, c2, c1];
    default: return [c1, c1];
  }
};
export const ICONS: Record<string, typeof CrownIcon> = { crown: CrownIcon, shield: Shield, star: Star, heart: Heart, bolt: Zap, flame: Flame, diamond: Gem, wrench: Wrench };

export function RoleIcon({ icon, color, size = 14 }: { icon: string; color: string; size?: number }) {
  if (icon === 'none') return null;
  if (icon === 'crown') return (
    <svg className="admin-crown" width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d="M2.5 8l5 4.5L12 4l4.5 8.5L21.5 8l-2 11h-15z" fill="#ffd23f" stroke="#b8860b" strokeWidth="1.2" strokeLinejoin="round" />
      <circle cx="2.5" cy="8" r="1.6" fill="#fff2a8" /><circle cx="12" cy="4" r="1.6" fill="#fff2a8" /><circle cx="21.5" cy="8" r="1.6" fill="#fff2a8" />
    </svg>
  );
  const I = ICONS[icon] ?? Star;
  return <span className="admin-crown" style={{ color, display: 'inline-flex' }}><I size={size} fill="currentColor" strokeWidth={1.5} /></span>;
}
export const Crown = ({ size = 14 }: { size?: number }) => <RoleIcon icon="crown" color="#ffd23f" size={size} />;
export const RoleBadge = ({ def, color }: { def: RoleDef; color?: string }) => <span className="admin-badge" style={{ ['--bc' as string]: color ?? def.color }} title={roleLabel(def)}>{roleLabel(def).toUpperCase()}</span>;
export const AdminBadge = () => { const d = roleDef('admin'); return d ? <RoleBadge def={d} /> : null; };

/** Nombre de jugador. Con rango de staff: degradado animado, icono e insignia con el estilo del rango (todo configurable en el panel Staff). */
export function StyledName({ def, name, color, badge = true, crown = true, className = '' }: { def: RoleDef; name: string; color?: string | null; badge?: boolean; crown?: boolean; className?: string }) {
  const c1 = staffColor(color, def); const stops = STOPS(def, c1).join(', ');
  return (
    <span className={`inline-flex min-w-0 items-center gap-1 ${className}`}>
      {crown && <RoleIcon icon={def.icon} color={c1} />}
      <span className={def.style === 'plain' ? 'truncate font-black' : 'admin-name truncate'} style={def.style === 'plain' ? { color: c1 } : { ['--ac' as string]: c1, backgroundImage: `linear-gradient(90deg, ${stops})` }}>{name}</span>
      {badge && <RoleBadge def={def} color={c1} />}
    </span>
  );
}
/** Nombre de jugador. Con rango de staff: degradado animado, icono e insignia con el estilo del rango (todo configurable en el panel Staff). */
export function PlayerName({ name, staff, badge = true, crown = true, className = '' }: { name: string; staff?: Staff | null; badge?: boolean; crown?: boolean; className?: string }) {
  useRoles();
  const def = roleDef(staff?.role);
  if (!def) return <span className={className}>{displayName(name)}</span>;
  return <StyledName def={def} name={displayName(name)} color={staff?.color} badge={badge} crown={crown} className={className} />;
}

/** Marco negro con bordes dorados y partículas (rangos con "marco"). */
export function AdminFrame({ children }: { children: React.ReactNode }) {
  const sparks = useMemo(() => Array.from({ length: 8 }, (_, i) => ({ dx: Math.cos(i * 0.8) * 26, dy: Math.sin(i * 0.8) * 26, d: (i * 0.27).toFixed(2) })), []);
  return <span className="admin-frame">{children}{sparks.map((s, i) => <i key={i} style={{ ['--dx' as string]: `${s.dx}px`, ['--dy' as string]: `${s.dy}px`, animationDelay: `${s.d}s` }} />)}</span>;
}

/** Rol y color de varios jugadores (datos reales de Supabase vía get_profiles; el usuario actual se toma de su propio perfil). */
export function useStaff(ids: string[]) {
  const { uid, me } = useApp();
  const map = usePublicProfiles(ids);
  useRoles();
  return (id: string): Staff => {
    if (id === uid && me?.profile) return staffOf(me.profile as Profile);
    return staffOf(map[id]);
  };
}

/** Mensaje especial cuando entra a la sala alguien del staff con permisos de moderación (una vez por persona y sala en esta sesión). */
export function AdminJoinBanner({ roomId, ids, names }: { roomId: string; ids: string[]; names: Record<string, string> }) {
  const { uid, sound } = useApp();
  const staff = useStaff(ids);
  const [show, setShow] = useState<{ id: string; name: string; color: string; label: string; icon: string }[]>([]);
  const seen = useRef<Set<string>>(new Set());
  useEffect(() => {
    const announce = (id: string) => { const d = roleDef(staff(id).role); return !!d && (d.can_moderate || d.can_manage || d.frame); };
    const fresh = ids.filter((id) => id !== uid && announce(id) && !seen.current.has(id) && !sessionStorage.getItem(`mc.adm.${roomId}.${id}`));
    if (!fresh.length) return;
    for (const id of fresh) { seen.current.add(id); try { sessionStorage.setItem(`mc.adm.${roomId}.${id}`, '1'); } catch { /* sin almacenamiento */ } }
    const items = fresh.map((id) => { const d = roleDef(staff(id).role)!; return { id, name: names[id] ?? t('Staff'), color: staffColor(staff(id).color, d), label: roleLabel(d), icon: d.icon }; });
    setShow((s) => [...s, ...items]); sfx('reveal', sound);
    const tl = setTimeout(() => setShow((s) => s.filter((x) => !items.some((i) => i.id === x.id))), 5000);
    return () => clearTimeout(tl);
  });
  if (!show.length) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-16 z-[95]" role="status">
      {show.map((s, i) => (
        <div key={s.id} className="absolute left-1/2 flex items-center gap-2 rounded-xl border-2 px-4 py-2 text-base font-black shadow-2xl" style={{ top: i * 56, background: '#000d', borderColor: '#ffd23f', animation: 'adminToast 5s ease both', color: '#fff', boxShadow: `0 0 28px ${s.color}aa` }}>
          <RoleIcon icon={s.icon} color={s.color} size={22} /><span>{s.label}</span><span className="admin-name" style={{ ['--ac' as string]: s.color, backgroundImage: `linear-gradient(90deg, ${s.color}, #fff, ${s.color})` }}>{s.name}</span><span>{t('ha entrado a la sala')}</span>
        </div>
      ))}
    </div>, document.body);
}
