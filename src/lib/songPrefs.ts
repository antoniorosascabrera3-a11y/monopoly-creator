// Preferencias de las canciones al tirar los dados (se guardan en este navegador).
export type SongMode = 'all' | 'mine' | 'off';
const K_MODE = 'mc.songMode', K_VOL = 'mc.songVol';
const rd = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const wr = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
/** Todos = suena la canción de quien tira; Solo la mía = solo cuando tiras tú; Apagadas = nunca. */
export const getSongMode = (): SongMode => { const v = rd(K_MODE); return v === 'mine' || v === 'off' ? v : 'all'; };
export const setSongMode = (m: SongMode) => wr(K_MODE, m);
export const getSongVolume = () => { const n = Number(rd(K_VOL)); return Number.isFinite(n) && rd(K_VOL) !== null ? Math.min(1, Math.max(0, n)) : 0.7; };
export const setSongVolume = (v: number) => wr(K_VOL, String(Math.min(1, Math.max(0, v))));
/** ¿Debe sonar la canción de `rollerId` en este dispositivo? */
export const shouldPlaySong = (mode: SongMode, soundOn: boolean, rollerId: string, myId: string | null | undefined) => soundOn && mode !== 'off' && (mode === 'all' || rollerId === myId);
