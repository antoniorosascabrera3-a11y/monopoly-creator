import { createContext, useContext } from 'react';
import type { Config } from '@engine/index.ts';
import type { MeData } from './me';

export type View =
  | { name: 'menu' } | { name: 'online' } | { name: 'create' } | { name: 'join'; code?: string }
  | { name: 'room'; roomId: string } | { name: 'creator' } | { name: 'saved' } | { name: 'rules' }
  | { name: 'profile'; userId?: string } | { name: 'settings' } | { name: 'auth'; mode?: 'login' | 'register' | 'recover' | 'newpass' }
  | { name: 'shop'; tab?: 'piece' | 'trail' | 'sound' | 'win' | 'profile' | 'emotes' | 'gems'; payment?: { result: 'ok' | 'cancelado'; sessionId?: string } } | { name: 'missions' } | { name: 'ranking' } | { name: 'social' } | { name: 'compete' } | { name: 'admin' };

export interface Draft { id?: string; name: string; config: Config }
export interface Ctx {
  uid: string; name: string; setName: (n: string) => void;
  theme: 'light' | 'dark'; setTheme: (t: 'light' | 'dark') => void;
  sound: boolean; setSound: (b: boolean) => void;
  go: (v: View) => void;
  draft: Draft | null; setDraft: (d: Draft | null) => void;
  toast: (msg: string, kind?: 'ok' | 'err') => void;
  me: MeData | null; refreshMe: () => Promise<void>; guest: boolean; email: string | null;
  quality: 'auto' | 'high' | 'low'; setQuality: (q: 'auto' | 'high' | 'low') => void;
  anim: number; setAnim: (n: number) => void; particles: boolean; setParticles: (b: boolean) => void;
}
export const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);
