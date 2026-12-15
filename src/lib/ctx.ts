import { createContext, useContext } from 'react';
import type { Config } from '@engine/index.ts';

export type View =
  | { name: 'menu' } | { name: 'online' } | { name: 'create' } | { name: 'join'; code?: string }
  | { name: 'room'; roomId: string } | { name: 'creator' } | { name: 'saved' } | { name: 'rules' }
  | { name: 'profile' } | { name: 'settings' };

export interface Draft { id?: string; name: string; config: Config }
export interface Ctx {
  uid: string; name: string; setName: (n: string) => void;
  theme: 'light' | 'dark'; setTheme: (t: 'light' | 'dark') => void;
  sound: boolean; setSound: (b: boolean) => void;
  go: (v: View) => void;
  draft: Draft | null; setDraft: (d: Draft | null) => void;
  toast: (msg: string, kind?: 'ok' | 'err') => void;
}
export const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);
