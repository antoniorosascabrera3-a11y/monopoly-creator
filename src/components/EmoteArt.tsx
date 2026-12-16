// Emoticones animados (SVG + CSS, sin imágenes). Cada emote de los 4 paquetes de la tienda (EMOTE_PACKS) tiene su dibujo aquí.
// Las animaciones usan las clases `.em-*` de index.css y se detienen con "animaciones reducidas".
import { useId, type ReactNode } from 'react';

type G = { u: string }; // `u` = prefijo único para ids de degradados/filtros dentro del mismo SVG

/* ───────── Paquete Pixel: sprites de 12×12 ───────── */
export const PIXEL_ART: Record<string, { rows: string[]; pal: Record<string, string> }> = {
  px_heart: { pal: { X: '#e11d48', W: '#ffd1dc', D: '#9f1239' }, rows: ['............', '..XXX..XXX..', '.XWWXXXXXXX.', '.XWXXXXXXXD.', '.XXXXXXXXXD.', '..XXXXXXXD..', '...XXXXXD...', '....XXXD....', '.....XD.....', '............', '............', '............'] },
  px_coin: { pal: { X: '#7a5200', Y: '#f5b50a', W: '#fff2a6', D: '#c98a00' }, rows: ['....XXXX....', '..XXYYYYXX..', '.XYYYWYYYYX.', '.XYYWYYYYYX.', 'XYYYWYYYYYYX', 'XYYWYYYYYYDX', 'XYYWYYYYYYDX', 'XYYYYYYYYYDX', '.XYYYYYYYDX.', '.XYYYYYYDDX.', '..XXDDDDXX..', '....XXXX....'] },
  px_gem: { pal: { X: '#1e3a8a', Y: '#38bdf8', W: '#e0f7ff', D: '#0284c7' }, rows: ['............', '...XXXXXX...', '..XWWYYYYX..', '.XWYYYYYYYX.', 'XXXXXXXXXXXX', '.XYYYYYYYDX.', '..XYYYYYDX..', '...XYYYDX...', '....XYDX....', '.....XX.....', '............', '............'] },
  px_skull: { pal: { X: '#6b7280', W: '#f3f4f6', K: '#111827' }, rows: ['............', '...XXXXXX...', '..XWWWWWWX..', '.XWWWWWWWWX.', '.XWKKWWKKWX.', '.XWKKWWKKWX.', '.XWWWKKWWWX.', '..XWWWWWWX..', '..XWKWKWKX..', '...XWWWWX...', '....XXXX....', '............'] },
  px_ghost: { pal: { X: '#6366f1', W: '#f8fafc', K: '#111827' }, rows: ['............', '...XXXXXX...', '..XWWWWWWX..', '.XWWWWWWWWX.', '.XWKKWWKKWX.', '.XWKKWWKKWX.', '.XWWWWWWWWX.', '.XWWWWWWWWX.', '.XWWWWWWWWX.', '.XWXWWXWWXWX', '..X.XX.XX.X.', '............'] },
  px_star: { pal: { X: '#a16207', Y: '#fde047' }, rows: ['.....XX.....', '.....XX.....', '....XYYX....', 'XXXXXYYXXXXX', '.XYYYYYYYYX.', '..XYYYYYYX..', '...XYYYYX...', '...XYYYYX...', '..XYYXXYYX..', '..XYXX.XXYX.', '..XX....XX..', '............'] },
  px_sword: { pal: { K: '#374151', W: '#e5e7eb', Y: '#f59e0b' }, rows: ['..........KK', '.........KWK', '........KWWK', '.......KWWK.', '......KWWK..', '.K...KWWK...', '.KK.KWWK....', '..KKWWK.....', '...KWK......', '..YKKYY.....', '.YY.KY......', 'YY..........'] },
  px_crown: { pal: { Y: '#fbbf24', D: '#b45309', W: '#fff7d6', R: '#ef4444', G: '#22c55e' }, rows: ['............', '............', '..Y...Y...Y.', '..YY.YYY.YY.', '..YYYYYYYYY.', '..YWYYRYYGY.', '..YYYYYYYYY.', '..DDDDDDDDD.', '............', '............', '............', '............'] },
};
function Pix({ id }: { id: string }) {
  const a = PIXEL_ART[id]; const px = 64 / 12; const rects: ReactNode[] = [];
  a.rows.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') rects.push(<rect key={`${x}-${y}`} x={x * px} y={y * px} width={px + 0.2} height={px + 0.2} fill={a.pal[c]} />); }));
  const cls = { px_heart: 'em-beat-px', px_coin: 'em-spin-px', px_gem: 'em-bob-px', px_skull: 'em-shake-px', px_ghost: 'em-float-px', px_star: 'em-jump-px', px_sword: 'em-swing', px_crown: 'em-bob-px' }[id];
  return <g shapeRendering="crispEdges" className={`em ${cls}`}>{rects}{id === 'px_gem' && <g className="em-blink" fill="#fff"><rect x={px * 8} y={px * 2} width={px} height={px} /><rect x={px * 2} y={px * 6} width={px} height={px} /></g>}</g>;
}

/* ───────── Paquete Neón: contornos que brillan ───────── */
const glow = (c: string) => ({ filter: `drop-shadow(0 0 2px ${c}) drop-shadow(0 0 6px ${c})` });
const N = ({ c, children, cls = '' }: { c: string; children: ReactNode; cls?: string }) => <g className={`em ${cls}`} fill="none" stroke={c} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" style={glow(c)}>{children}</g>;
const NEON: Record<string, () => ReactNode> = {
  ne_heart: () => <N c="#ff3da6" cls="em-pulse"><path d="M32 54C14 41 8 31 8 22c0-7 5-12 12-12 5 0 9 3 12 8 3-5 7-8 12-8 7 0 12 5 12 12 0 9-6 19-24 32z" /></N>,
  ne_star: () => <N c="#ffe14d" cls="em-twirl"><path d="M32 6l7.6 16.2 17.7 2.1-13 12.2 3.4 17.5L32 45.2 16.3 54l3.4-17.5-13-12.2 17.7-2.1z" /></N>,
  ne_like: () => <N c="#35e0ff" cls="em-bob"><path d="M10 28h11v26H10zM21 30l9-18c4 0 6 3 5 7l-2 8h17c3 0 5 3 4 6l-5 18c-1 3-3 4-6 4H21" /></N>,
  ne_fire: () => <><N c="#ff7a1a" cls="em-flicker"><path d="M32 6c3 10 14 15 14 29a14 14 0 0 1-28 0c0-6 3-9 6-13 1 5 4 7 6 7-2-8-1-15 2-23z" /></N><N c="#ffd23f" cls="em-flicker2"><path d="M32 30c2 5 7 7 7 13a7 7 0 0 1-14 0c0-4 4-6 7-13z" /></N></>,
  ne_crown: () => <><N c="#ffd23f" cls="em-bob"><path d="M10 48V22l11 12 11-18 11 18 11-12v26zM10 54h44" /></N><g className="em-blink" fill="#fff"><circle cx="32" cy="14" r="2.4" /><circle cx="10" cy="20" r="2" /><circle cx="54" cy="20" r="2" /></g></>,
  ne_skull: () => <N c="#b46bff" cls="em-shake"><path d="M32 8c-12 0-20 8-20 19 0 7 4 11 8 14v8h24v-8c4-3 8-7 8-14 0-11-8-19-20-19zM24 28a4 4 0 1 0 0 .1zM40 28a4 4 0 1 0 0 .1zM32 36l-3 5h6zM26 49v-5M32 49v-5M38 49v-5" /></N>,
  ne_rocket: () => <><N c="#4dff9a" cls="em-rocket"><path d="M32 4c9 7 12 18 11 30l-6 6H27l-6-6C20 22 23 11 32 4zM21 34l-9 10 3 6 8-6M43 34l9 10-3 6-8-6M32 22a4 4 0 1 0 0 .1z" /></N><N c="#ffb02e" cls="em-flicker"><path d="M27 46c0 6 2 10 5 14 3-4 5-8 5-14" /></N></>,
  ne_dollar: () => <N c="#b6ff3d" cls="em-coin"><circle cx="32" cy="32" r="24" /><path d="M39 22c-2-3-5-4-8-4-5 0-8 3-8 6 0 9 17 5 17 14 0 3-4 6-9 6-4 0-7-2-9-5M32 12v6M32 46v6" /></N>,
};

/* ───────── Paquete Gelatina: caritas que se estiran ───────── */
const Jelly = ({ u, c1, c2, children, cls = 'em-squash' }: G & { c1: string; c2: string; children: ReactNode; cls?: string }) => (
  <g className={`em ${cls}`}>
    <defs><radialGradient id={`${u}j`} cx="35%" cy="28%" r="80%"><stop offset="0" stopColor={c1} /><stop offset="1" stopColor={c2} /></radialGradient></defs>
    <path d="M32 7c15 0 25 9 25 24 0 15-9 26-25 26S7 46 7 31C7 16 17 7 32 7z" fill={`url(#${u}j)`} stroke="rgba(0,0,0,.25)" strokeWidth="1.5" />
    <ellipse cx="22" cy="19" rx="7" ry="4" fill="rgba(255,255,255,.55)" transform="rotate(-25 22 19)" />
    {children}
  </g>
);
const eye = (x: number, y = 28, r = 3.4) => <circle cx={x} cy={y} r={r} fill="#1f2937" />;
const JELLY: Record<string, (g: G) => ReactNode> = {
  jl_happy: (g) => <Jelly {...g} c1="#fff27a" c2="#ffb300"><path d="M20 28q4-6 8 0M36 28q4-6 8 0" fill="none" stroke="#1f2937" strokeWidth="3" strokeLinecap="round" /><path d="M20 38q12 12 24 0" fill="#7f1d1d" stroke="#1f2937" strokeWidth="2.5" strokeLinejoin="round" /></Jelly>,
  jl_laugh: (g) => <Jelly {...g} c1="#fff27a" c2="#ffb300" cls="em-laugh"><path d="M18 27l8 3-8 3M46 27l-8 3 8 3" fill="none" stroke="#1f2937" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /><path d="M18 37h28c0 10-6 16-14 16s-14-6-14-16z" fill="#7f1d1d" stroke="#1f2937" strokeWidth="2.5" strokeLinejoin="round" /><path d="M24 48q8 6 16 0" fill="#f87171" /><g fill="#5bc8ff"><ellipse className="em-tear" cx="14" cy="34" rx="3" ry="4.5" /><ellipse className="em-tear2" cx="50" cy="34" rx="3" ry="4.5" /></g></Jelly>,
  jl_cry: (g) => <Jelly {...g} c1="#9fd8ff" c2="#3b82f6"><path d="M16 24l9 3M48 24l-9 3" stroke="#1f2937" strokeWidth="2.6" strokeLinecap="round" />{eye(23, 31, 3.2)}{eye(41, 31, 3.2)}<path d="M23 47q9-8 18 0" fill="none" stroke="#1f2937" strokeWidth="3" strokeLinecap="round" /><g fill="#bfe9ff" stroke="#3b82f6" strokeWidth="1"><path className="em-tear" d="M20 36q-3 7 0 9 3-2 0-9z" /><path className="em-tear2" d="M44 36q-3 7 0 9 3-2 0-9z" /></g></Jelly>,
  jl_angry: (g) => <Jelly {...g} c1="#ff9a8a" c2="#e11d48" cls="em-rage"><path d="M15 21l12 7M49 21l-12 7" stroke="#1f2937" strokeWidth="3.6" strokeLinecap="round" />{eye(23, 33)}{eye(41, 33)}<path d="M21 48q11-9 22 0" fill="none" stroke="#1f2937" strokeWidth="3" strokeLinecap="round" /></Jelly>,
  jl_love: (g) => <Jelly {...g} c1="#ffc2e2" c2="#ec4899"><g fill="#e11d48" className="em-pulse"><path d="M23 33c-5-3-6-7-3-9 2-1 3 0 3 2 0-2 1-3 3-2 3 2 2 6-3 9z" transform="translate(0 -1) scale(1.15)" /><path d="M41 33c-5-3-6-7-3-9 2-1 3 0 3 2 0-2 1-3 3-2 3 2 2 6-3 9z" transform="translate(0 -1) scale(1.15)" /></g><path d="M22 41q10 10 20 0" fill="#7f1d1d" stroke="#1f2937" strokeWidth="2.4" strokeLinejoin="round" /></Jelly>,
  jl_cool: (g) => <Jelly {...g} c1="#b6ff9a" c2="#22c55e"><path d="M12 25h40v4c0 6-5 9-10 9-6 0-8-4-10-4s-4 4-10 4c-5 0-10-3-10-9z" fill="#111827" /><path d="M16 27l8 0" stroke="rgba(255,255,255,.5)" strokeWidth="2.5" strokeLinecap="round" /><path d="M24 46q8 6 16 0" fill="none" stroke="#1f2937" strokeWidth="3" strokeLinecap="round" /></Jelly>,
  jl_sleep: (g) => <><Jelly {...g} c1="#d3c5ff" c2="#8b5cf6" cls="em-breathe"><path d="M17 31q4 4 8 0M39 31q4 4 8 0" fill="none" stroke="#1f2937" strokeWidth="3" strokeLinecap="round" /><ellipse cx="32" cy="45" rx="4" ry="3" fill="#4c1d95" /></Jelly><g fill="#fff" stroke="#6d28d9" strokeWidth=".8" fontWeight="900" fontFamily="sans-serif"><text className="em-z1" x="46" y="20" fontSize="12">z</text><text className="em-z2" x="52" y="12" fontSize="9">z</text></g></>,
  jl_shock: (g) => <Jelly {...g} c1="#fff0a0" c2="#f59e0b" cls="em-shock"><circle cx="23" cy="28" r="6.5" fill="#fff" stroke="#1f2937" strokeWidth="2" /><circle cx="41" cy="28" r="6.5" fill="#fff" stroke="#1f2937" strokeWidth="2" /><circle className="em-look" cx="23" cy="28" r="2.6" fill="#1f2937" /><circle className="em-look" cx="41" cy="28" r="2.6" fill="#1f2937" /><ellipse cx="32" cy="46" rx="6" ry="8" fill="#7f1d1d" stroke="#1f2937" strokeWidth="2.4" /></Jelly>,
};

/* ───────── Paquete Magnate: iconos del juego ───────── */
const MAGNATE: Record<string, (g: G) => ReactNode> = {
  mg_hat: () => <g className="em em-tip"><ellipse cx="32" cy="48" rx="26" ry="7" fill="#1f2937" /><path d="M16 46V20c0-6 7-10 16-10s16 4 16 10v26c0 3-7 5-16 5s-16-2-16-5z" fill="#111827" /><path d="M16 38c0 3 7 5 16 5s16-2 16-5v-7c0 3-7 5-16 5s-16-2-16-5z" fill="#c99700" /><path d="M20 18c2-3 6-4 10-4" stroke="rgba(255,255,255,.35)" strokeWidth="3" strokeLinecap="round" fill="none" /><circle className="em-blink" cx="46" cy="14" r="2.6" fill="#fff" /></g>,
  mg_bag: ({ u }) => <g className="em em-wobble"><defs><linearGradient id={`${u}b`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7ed36b" /><stop offset="1" stopColor="#2f8f3a" /></linearGradient></defs><path d="M24 14l-5-8h26l-5 8c13 8 18 18 18 28 0 9-8 14-26 14S6 51 6 42c0-10 5-20 18-28z" fill={`url(#${u}b)`} stroke="#1c5a24" strokeWidth="2" strokeLinejoin="round" /><path d="M23 14h18" stroke="#1c5a24" strokeWidth="3" strokeLinecap="round" /><text x="32" y="46" textAnchor="middle" fontSize="26" fontWeight="900" fontFamily="sans-serif" fill="#fff6b0" stroke="#7a5200" strokeWidth="1">$</text></g>,
  mg_house: () => <g className="em em-bob"><path d="M8 32L32 10l24 22v22H8z" fill="#f3d9a4" stroke="#7a5a1a" strokeWidth="2" strokeLinejoin="round" /><path d="M5 33L32 8l27 25" fill="none" stroke="#c0392b" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /><rect x="40" y="12" width="7" height="12" fill="#a9542b" /><rect x="26" y="38" width="12" height="16" rx="1.5" fill="#6b3f1d" /><rect x="13" y="36" width="9" height="9" fill="#bfe9ff" stroke="#7a5a1a" strokeWidth="1.5" /><circle className="em-smoke" cx="43" cy="9" r="3" fill="#cbd5e1" /><circle className="em-smoke2" cx="45" cy="6" r="2.4" fill="#e2e8f0" /></g>,
  mg_hotel: () => <g className="em em-bob"><rect x="12" y="10" width="40" height="46" rx="2" fill="#d94b3d" stroke="#7a1f16" strokeWidth="2" /><rect x="8" y="6" width="48" height="8" rx="2" fill="#7a1f16" />{[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} className={`em-win em-win${(r + c) % 3}`} x={17 + c * 12} y={18 + r * 10} width="7" height="6" fill="#ffe27a" />))}<rect x="27" y="44" width="10" height="12" fill="#5b1a12" /><path d="M32 2l2 3h-4z" fill="#ffd23f" /></g>,
  mg_jail: () => <g className="em"><rect x="8" y="8" width="48" height="48" rx="4" fill="#27303f" stroke="#111827" strokeWidth="2" /><g className="em-peek"><circle cx="32" cy="34" r="11" fill="#fcd9b6" /><path d="M24 30h6M34 30h6" stroke="#1f2937" strokeWidth="2.4" strokeLinecap="round" /><path d="M27 41q5-3 10 0" stroke="#1f2937" strokeWidth="2.4" fill="none" strokeLinecap="round" /></g>{[16, 25, 34, 43, 52].map((x) => <rect key={x} x={x - 2} y="8" width="4" height="48" fill="#9aa3b2" stroke="#4b5563" strokeWidth=".8" />)}<rect x="8" y="26" width="48" height="4" fill="#6b7280" /></g>,
  mg_dice: () => <g className="em"><g className="em-roll1"><rect x="6" y="22" width="28" height="28" rx="5" fill="#fff" stroke="#111827" strokeWidth="2" />{[[13, 29], [27, 29], [20, 36], [13, 43], [27, 43]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="2.6" fill="#111827" />)}</g><g className="em-roll2"><rect x="34" y="12" width="24" height="24" rx="4.5" fill="#e11d48" stroke="#111827" strokeWidth="2" />{[[41, 19], [51, 29], [46, 24]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="2.4" fill="#fff" />)}</g></g>,
  mg_key: () => <g className="em em-swing2"><circle cx="20" cy="22" r="13" fill="none" stroke="#e6a800" strokeWidth="7" /><circle cx="20" cy="22" r="13" fill="none" stroke="#ffe27a" strokeWidth="2" strokeDasharray="14 70" /><path d="M30 31l22 22M43 44l6-6M49 50l5-5" stroke="#e6a800" strokeWidth="7" strokeLinecap="round" fill="none" /><path d="M31 31l21 21" stroke="#ffe27a" strokeWidth="2" strokeLinecap="round" /></g>,
  mg_rich: ({ u }) => <g className="em em-bob"><defs><radialGradient id={`${u}r`} cx="35%" cy="28%" r="80%"><stop offset="0" stopColor="#ffe9a8" /><stop offset="1" stopColor="#f5b84a" /></radialGradient></defs><circle cx="32" cy="34" r="22" fill={`url(#${u}r)`} stroke="#8a5a00" strokeWidth="2" /><path d="M16 16l5-10h22l5 10z" fill="#111827" /><rect x="14" y="14" width="36" height="4" rx="2" fill="#c99700" /><text x="22" y="36" textAnchor="middle" fontSize="15" fontWeight="900" fontFamily="sans-serif" fill="#1f7a2e">$</text><text x="42" y="36" textAnchor="middle" fontSize="15" fontWeight="900" fontFamily="sans-serif" fill="#1f7a2e">$</text><path d="M20 44q12 12 24 0" fill="#7f1d1d" stroke="#1f2937" strokeWidth="2.4" strokeLinejoin="round" /><g fill="#f5b50a" stroke="#7a5200" strokeWidth="1"><circle className="em-pop1" cx="12" cy="28" r="3.5" /><circle className="em-pop2" cx="52" cy="24" r="3.5" /></g></g>,
};

/** Dibujo de un emote animado; `null` si el id no pertenece a ningún paquete. */
export function hasEmoteArt(id: string) { return id in PIXEL_ART || id in NEON || id in JELLY || id in MAGNATE; }
export function EmoteArt({ id, size = 48, title }: { id: string; size?: number | string; title?: string }) {
  const u = useId().replace(/[^a-zA-Z0-9]/g, '');
  const neon = NEON[id]?.();
  const body = id in PIXEL_ART ? <Pix id={id} /> : neon ? <><rect x="-3" y="-3" width="70" height="70" rx="15" fill="#14122b" stroke="#3b2f7a" strokeWidth="1.5" /><g transform="translate(6.4 6.4) scale(.8)">{neon}</g></> : JELLY[id]?.({ u }) ?? MAGNATE[id]?.({ u });
  if (!body) return null;
  return <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label={title ?? id} className="em-svg" style={{ overflow: 'visible' }}>{body}</svg>;
}
