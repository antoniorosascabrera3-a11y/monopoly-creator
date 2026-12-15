/** Convierte un enlace de YouTube (video o lista) en una URL de embed segura. Devuelve null si no es válido. */
export interface YouTubeSource { kind: 'video' | 'playlist'; id: string; list?: string; embed: string; watch: string }

const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be']);
const VIDEO = /^[A-Za-z0-9_-]{11}$/;
const LIST = /^[A-Za-z0-9_-]{10,60}$/;

export function parseYouTube(input: string): YouTubeSource | null {
  const raw = input.trim(); if (!raw || raw.length > 300) return null;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password || !HOSTS.has(u.hostname.toLowerCase())) return null;

  let video: string | null = null; const list = u.searchParams.get('list');
  if (u.hostname.toLowerCase().endsWith('youtu.be')) video = u.pathname.split('/')[1] ?? null;
  else if (u.pathname === '/watch') video = u.searchParams.get('v');
  else { const m = u.pathname.match(/^\/(embed|shorts|live|v)\/([^/?#]+)/); if (m && m[2] !== 'videoseries') video = m[2]; }

  const validList = list && LIST.test(list) ? list : undefined;
  if (video && VIDEO.test(video)) {
    const q = new URLSearchParams(validList ? { list: validList } : {});
    return { kind: 'video', id: video, list: validList, embed: `https://www.youtube.com/embed/${video}${q.size ? `?${q}` : ''}`, watch: `https://www.youtube.com/watch?v=${video}${validList ? `&list=${validList}` : ''}` };
  }
  if (validList && (u.pathname === '/playlist' || /^\/embed\/videoseries/.test(u.pathname) || u.pathname === '/watch')) {
    return { kind: 'playlist', id: validList, list: validList, embed: `https://www.youtube.com/embed/videoseries?list=${validList}`, watch: `https://www.youtube.com/playlist?list=${validList}` };
  }
  return null;
}

/** URL final del iframe: autoplay solo porque el usuario acaba de pulsar "Reproducir". */
export function playerSrc(s: YouTubeSource, origin: string): string {
  const u = new URL(s.embed);
  u.searchParams.set('autoplay', '1'); u.searchParams.set('playsinline', '1'); u.searchParams.set('rel', '0'); u.searchParams.set('enablejsapi', '1'); u.searchParams.set('origin', origin);
  return u.toString();
}
