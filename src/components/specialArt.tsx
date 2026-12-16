import type { ReactNode } from 'react';
import { SPECIALS, type SpecialId } from '@engine/index.ts';

/** Identidad visual propia de cada carta especial (ilustraciones originales en SVG). */
export const SPECIAL_THEME: Record<SpecialId, { a: string; b: string; ink: string; glow: string; tag: string }> = {
  potOfGold: { a: '#fbe38a', b: '#b8830b', ink: '#3a2600', glow: '#f7c948', tag: 'Economía' },
  deathNote: { a: '#2a1735', b: '#07030b', ink: '#f3d9e6', glow: '#c1121f', tag: 'Ataque' },
  bazooka: { a: '#ff9a3c', b: '#8a1c0b', ink: '#fff3e3', glow: '#ff5a1f', tag: 'Ataque' },
  antidado: { a: '#4fd1c5', b: '#0d4f63', ink: '#eafffd', glow: '#2dd4bf', tag: 'Movimiento' },
  pasoDoble: { a: '#8b5cf6', b: '#1e1b6e', ink: '#f1eaff', glow: '#a78bfa', tag: 'Movimiento' },
};

const Pip = ({ x, y, r = 5 }: { x: number; y: number; r?: number }) => <circle cx={x} cy={y} r={r} fill="#10202e" />;
const Star = ({ cx, cy, r, n = 10, k = 0.5, fill }: { cx: number; cy: number; r: number; n?: number; k?: number; fill: string }) => {
  const pts = Array.from({ length: n * 2 }, (_, i) => { const a = (Math.PI * i) / n - Math.PI / 2; const rr = i % 2 ? r * k : r; return `${cx + Math.cos(a) * rr},${cy + Math.sin(a) * rr}`; });
  return <polygon points={pts.join(' ')} fill={fill} />;
};

const ART: Record<SpecialId, ReactNode> = {
  potOfGold: (<g>
    <defs><radialGradient id="pg" cx="50%" cy="30%"><stop offset="0" stopColor="#fff6b0" /><stop offset="1" stopColor="#e0a100" /></radialGradient></defs>
    {[[70, 62], [92, 54], [114, 58], [132, 66], [82, 70], [104, 68], [122, 74]].map(([x, y], i) => <g key={i}><ellipse cx={x} cy={y} rx="13" ry="13" fill="url(#pg)" stroke="#8a5a00" strokeWidth="2" /><ellipse cx={x} cy={y} rx="7" ry="7" fill="none" stroke="#b9820a" strokeWidth="1.5" /></g>)}
    <path d="M48 78 Q46 128 100 130 Q154 128 152 78 Z" fill="#1d1a24" stroke="#000" strokeWidth="2" /><ellipse cx="100" cy="78" rx="52" ry="11" fill="#2b2733" stroke="#000" strokeWidth="2" />
    <path d="M62 96 Q70 118 90 122" stroke="#5a5568" strokeWidth="4" fill="none" strokeLinecap="round" />
    <Star cx={44} cy={42} r={9} n={4} k={0.3} fill="#fff7c2" /><Star cx={158} cy={36} r={12} n={4} k={0.3} fill="#fff7c2" /><Star cx={170} cy={78} r={6} n={4} k={0.3} fill="#fff7c2" />
  </g>),
  deathNote: (<g>
    <circle cx="100" cy="70" r="58" fill="#c1121f" opacity="0.18" />
    <circle cx="100" cy="70" r="50" fill="none" stroke="#c1121f" strokeWidth="1.5" strokeDasharray="4 5" />
    <rect x="54" y="26" width="92" height="112" rx="7" fill="#0b0710" stroke="#7a1d35" strokeWidth="3" transform="rotate(-5 100 80)" />
    <rect x="62" y="34" width="12" height="96" fill="#1c1226" transform="rotate(-5 100 80)" />
    <g transform="rotate(-5 100 80)" stroke="#e8c6d6" strokeWidth="2.5" fill="none" strokeLinecap="round"><circle cx="110" cy="80" r="20" /><path d="M110 60 L128 92 L92 92 Z" /><circle cx="110" cy="82" r="5" fill="#c1121f" stroke="none" /></g>
    <path d="M150 20 Q168 60 138 118" stroke="#d9d2e3" strokeWidth="3" fill="none" /><path d="M150 20 Q148 34 138 44 Q154 38 150 20Z" fill="#d9d2e3" />
  </g>),
  bazooka: (<g>
    <Star cx={140} cy={66} r={52} n={11} k={0.55} fill="#ffd23f" /><Star cx={140} cy={66} r={36} n={9} k={0.55} fill="#ff7a1a" /><Star cx={140} cy={66} r={19} n={8} k={0.55} fill="#fff6c9" />
    <g transform="rotate(-18 70 86)"><rect x="18" y="72" width="104" height="26" rx="13" fill="#3a4a3a" stroke="#0e140e" strokeWidth="3" /><rect x="100" y="68" width="26" height="34" rx="6" fill="#222c22" stroke="#0e140e" strokeWidth="3" /><rect x="40" y="62" width="30" height="12" rx="3" fill="#5a6a5a" stroke="#0e140e" strokeWidth="2.5" /><rect x="46" y="96" width="12" height="26" rx="3" fill="#222c22" stroke="#0e140e" strokeWidth="2.5" /><path d="M18 78 L4 70 M18 92 L4 100" stroke="#999" strokeWidth="4" strokeLinecap="round" /></g>
    {[[30, 120], [50, 130], [24, 104]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={7 + i * 2} fill="#555" opacity="0.5" />)}
  </g>),
  antidado: (<g>
    <rect x="62" y="38" width="76" height="76" rx="14" fill="#fff" stroke="#0a3a47" strokeWidth="4" />
    <Pip x={82} y={58} /><Pip x={118} y={58} /><Pip x={100} y={76} /><Pip x={82} y={94} /><Pip x={118} y={94} />
    <g stroke="#eafffd" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none"><path d="M168 36 H122 M122 36 L136 22 M122 36 L136 50" transform="translate(-8 4)" /><path d="M176 122 H128 M128 122 L142 108 M128 122 L142 136" transform="translate(-14 -2)" /></g>
    <g stroke="#0d4f63" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.7"><path d="M160 40 H114" /><path d="M162 120 H114" /></g>
  </g>),
  pasoDoble: (<g>
    <g stroke="#f1eaff" strokeLinecap="round" opacity="0.6">{[28, 48, 66, 90, 112, 130].map((y, i) => <line key={i} x1={6 + (i % 3) * 10} y1={y} x2={50 + (i % 2) * 20} y2={y} strokeWidth={3 + (i % 2)} />)}</g>
    <g transform="rotate(-8 100 70)"><rect x="52" y="38" width="62" height="62" rx="12" fill="#fff" stroke="#1e1b6e" strokeWidth="4" /><Pip x={68} y={54} /><Pip x={98} y={54} /><Pip x={68} y={84} /><Pip x={98} y={84} /><Pip x={83} y={69} /></g>
    <g transform="rotate(10 130 90)"><rect x="100" y="60" width="62" height="62" rx="12" fill="#fff" stroke="#1e1b6e" strokeWidth="4" /><Pip x={116} y={76} /><Pip x={146} y={76} /><Pip x={116} y={106} /><Pip x={146} y={106} /><Pip x={131} y={91} /></g>
    <g stroke="#ffd23f" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none"><path d="M150 18 L170 34 L150 50" /><path d="M170 18 L190 34 L170 50" opacity="0.7" /></g>
  </g>),
};

export function SpecialArt({ id, className = '' }: { id: SpecialId; className?: string }) {
  const th = SPECIAL_THEME[id];
  return (
    <svg viewBox="0 0 200 140" className={className} role="img" aria-label={SPECIALS[id].name}>
      <defs><linearGradient id={`bg-${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={th.a} /><stop offset="1" stopColor={th.b} /></linearGradient></defs>
      <rect width="200" height="140" fill={`url(#bg-${id})`} />
      <circle cx="30" cy="20" r="46" fill="#fff" opacity="0.08" />
      {ART[id]}
    </svg>
  );
}

/** Carta completa (nombre, ilustración, descripción). `compact` para el inventario. */
export function SpecialCardFace({ id, compact = false, children }: { id: SpecialId; compact?: boolean; children?: ReactNode }) {
  const th = SPECIAL_THEME[id]; const info = SPECIALS[id];
  const frame = { background: `linear-gradient(160deg, ${th.a}, ${th.b})`, color: th.ink, boxShadow: `0 0 0 2px #00000055, 0 0 0 4px ${th.glow}88, 0 10px 40px ${th.glow}55` };
  if (compact) return (
    <div className="relative flex gap-3 overflow-hidden rounded-2xl p-2.5 text-left" style={frame}>
      <div className="w-28 shrink-0 self-start overflow-hidden rounded-xl ring-2" style={{ ['--tw-ring-color' as string]: `${th.glow}aa` }}><SpecialArt id={id} className="block w-full" /></div>
      <div className="min-w-0 flex-1">
        <div className="text-[9px] font-bold uppercase tracking-[0.16em]" style={{ opacity: 0.8 }}>{th.tag}</div>
        <h3 className="display text-lg leading-tight">{info.name}</h3>
        <p className="mb-2 text-[11.5px] font-semibold leading-snug">{info.text}</p>
        {children}
      </div>
    </div>
  );
  return (
    <div className="relative overflow-hidden rounded-2xl text-left" style={{ ...frame, width: 'min(86vw, 300px)' }}>
      <div className="flex items-center justify-between px-3 pt-2 text-[10px] font-bold uppercase tracking-[0.16em]" style={{ opacity: 0.85 }}><span>Cofre de Comunidad</span><span>{th.tag}</span></div>
      <h3 className="display px-3 pt-0.5" style={{ fontSize: '1.55rem', lineHeight: 1.1 }}>{info.name}</h3>
      <div className="mx-3 mt-2 overflow-hidden rounded-xl ring-2" style={{ ['--tw-ring-color' as string]: `${th.glow}aa` }}><SpecialArt id={id} className="block w-full" /></div>
      <p className="px-3 pb-3 pt-2 text-[0.86rem] font-semibold leading-snug">{info.text}</p>
      {children && <div className="px-3 pb-3">{children}</div>}
    </div>
  );
}
