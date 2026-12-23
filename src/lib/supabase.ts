import { createClient } from '@supabase/supabase-js';
import { t } from './i18n';

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
export const supabase = createClient(SUPABASE_URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } });
export const API_KEY = KEY;

/** Sesión anónima: el jugador solo escribe un nombre y conserva su identidad en este navegador. */
export async function ensureUser() {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session.user;
  const { data: d, error } = await supabase.auth.signInAnonymously();
  if (error) throw new Error(t('No se pudo iniciar sesión anónima. ¿Está activada en Supabase? ({detail})', { detail: error.message }));
  return d.user!;
}
