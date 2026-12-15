import { describe, expect, it } from 'vitest';
import { parseYouTube, playerSrc } from '../src/utils/youtube';

describe('enlaces de YouTube', () => {
  it('acepta los formatos habituales de video', () => {
    for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=10', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'https://music.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'youtube.com/watch?v=dQw4w9WgXcQ']) {
      const s = parseYouTube(u); expect(s?.kind, u).toBe('video'); expect(s!.embed.startsWith('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe(true);
    }
  });
  it('acepta listas', () => {
    const s = parseYouTube('https://www.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI');
    expect(s?.kind).toBe('playlist'); expect(s!.embed).toBe('https://www.youtube.com/embed/videoseries?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI');
    expect(parseYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI')!.embed).toContain('list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI');
  });
  it('rechaza lo que no es YouTube o es peligroso', () => {
    for (const u of ['', 'hola', 'https://evil.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 'https://evil.com/?u=youtube.com/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://user:pw@www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=corto', 'https://www.youtube.com/watch?v="><script>', 'https://www.youtube.com/', 'https://www.youtube.com/channel/UC123', 'data:text/html,<script>']) expect(parseYouTube(u), u).toBeNull();
  });
  it('el iframe usa siempre el dominio de YouTube y autoplay solo en playerSrc', () => {
    const s = parseYouTube('https://youtu.be/dQw4w9WgXcQ')!;
    expect(s.embed).not.toContain('autoplay'); const p = new URL(playerSrc(s, 'https://x.app'));
    expect(p.origin).toBe('https://www.youtube.com'); expect(p.searchParams.get('autoplay')).toBe('1');
  });
});
