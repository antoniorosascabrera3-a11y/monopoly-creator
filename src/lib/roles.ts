import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { T, t } from './i18n';

/** Rango de staff tal como está en la tabla `staff_roles` de Supabase (datos reales; se pueden crear/editar desde el panel Staff). */
export interface RoleDef { id: string; label: string; color: string; color2: string | null; icon: string; style: string; priority: number; can_moderate: boolean; can_manage: boolean; frame: boolean; glow: boolean; builtin: boolean }

/** Respaldo mínimo si la tabla aún no existe (antes de ejecutar la migración): solo el rango admin con su aspecto original. */
const FALLBACK: RoleDef[] = [
  { id: 'player', label: T('Jugador'), color: '#98a0b0', color2: null, icon: 'none', style: 'plain', priority: 0, can_moderate: false, can_manage: false, frame: false, glow: false, builtin: true },
  { id: 'admin', label: T('Admin'), color: '#ff2d2d', color2: '#ff8a3d', icon: 'crown', style: 'gradient', priority: 100, can_moderate: true, can_manage: true, frame: true, glow: true, builtin: true },
];
let defs = new Map<string, RoleDef>(FALLBACK.map((r) => [r.id, r]));
let version = 0; const subs = new Set<() => void>(); let loading: Promise<void> | null = null;
const emit = () => { version++; subs.forEach((f) => f()); };

export function loadRoles(force = false) {
  if (loading && !force) return loading;
  loading = (async () => {
    const { data, error } = await supabase.from('staff_roles').select('*');
    if (!error && data?.length) { defs = new Map((data as RoleDef[]).map((r) => [r.id, r])); emit(); }
  })();
  return loading;
}
export const roleDef = (id?: string | null): RoleDef | undefined => (id && id !== 'player' ? defs.get(id) : undefined);
export const allRoles = () => [...defs.values()].sort((a, b) => b.priority - a.priority);
/** Re-renderiza cuando cambia el catálogo de rangos. */
export function useRoles() {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => version);
}

/** Nombre del rango para mostrarlo: los rangos de fábrica se traducen; los que crea el staff se muestran como los escribió. */
export const roleLabel = (d: { label: string; builtin?: boolean }): string => (d.builtin ? t(d.label) : d.label);
