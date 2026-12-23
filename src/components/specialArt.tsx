import type { ReactNode } from 'react';
import { SPECIALS, type SpecialId } from '@engine/index.ts';
import { t, T } from '../lib/i18n';

/** Identidad visual propia de cada carta especial (ilustraciones originales en SVG). */
export const SPECIAL_THEME: Record<SpecialId, { a: string; b: string; ink: string; glow: string; tag: string }> = {
  potOfGold: { a: '#fbe38a', b: '#b8830b', ink: '#3a2600', glow: '#f7c948', tag: T('Economía') },
  deathNote: { a: '#2a1735', b: '#07030b', ink: '#f3d9e6', glow: '#c1121f', tag: T('Ataque') },
  bazooka: { a: '#ff9a3c', b: '#8a1c0b', ink: '#fff3e3', glow: '#ff5a1f', tag: T('Ataque') },
  antidado: { a: '#4fd1c5', b: '#0d4f63', ink: '#eafffd', glow: '#2dd4bf', tag: T('Movimiento') },
  pasoDoble: { a: '#8b5cf6', b: '#1e1b6e', ink: '#f1eaff', glow: '#a78bfa', tag: T('Movimiento') },
  swap: { a: '#34d399', b: '#064e3b', ink: '#ecfff6', glow: '#34d399', tag: T('Movimiento') },
  freeze: { a: '#bae6fd', b: '#0c4a6e', ink: '#062a40', glow: '#7dd3fc', tag: T('Ataque') },
  audit: { a: '#fde68a', b: '#78350f', ink: '#2c1a05', glow: '#fbbf24', tag: T('Información') },
  smartInvest: { a: '#86efac', b: '#14532d', ink: '#f0fff4', glow: '#4ade80', tag: T('Economía') },
  repair: { a: '#fdba74', b: '#7c2d12', ink: '#fff5ea', glow: '#fb923c', tag: T('Defensa') },
  mirror: { a: '#e5e7eb', b: '#334155', ink: '#0f172a', glow: '#cbd5e1', tag: T('Defensa') },
  precisionDie: { a: '#fca5a5', b: '#7f1d1d', ink: '#fff1f1', glow: '#f87171', tag: T('Movimiento') },
  emergencyBank: { a: '#fcd34d', b: '#1f2937', ink: '#fff8e1', glow: '#f59e0b', tag: T('Economía') },
  luckSteal: { a: '#c4b5fd', b: '#312e81', ink: '#f5f0ff', glow: '#a78bfa', tag: T('Ataque') },
  lastChance: { a: '#fecdd3', b: '#9f1239', ink: '#fff0f3', glow: '#fb7185', tag: T('Defensa') },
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
  swap: (<g><circle cx="64" cy="70" r="26" fill="#10b981" stroke="#043d2b" strokeWidth="4" /><circle cx="136" cy="70" r="26" fill="#f9fafb" stroke="#043d2b" strokeWidth="4" /><g stroke="#ecfff6" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none"><path d="M70 30 Q100 6 130 30 M122 20 L132 32 L116 36" /><path d="M130 110 Q100 134 70 110 M78 120 L68 108 L84 104" /></g></g>),
  freeze: (<g><g stroke="#e0f6ff" strokeWidth="6" strokeLinecap="round">{[0, 60, 120].map((a) => <g key={a} transform={`rotate(${a} 100 70)`}><line x1="100" y1="16" x2="100" y2="124" /><path d="M100 34 L88 26 M100 34 L112 26 M100 106 L88 114 M100 106 L112 114" /></g>)}</g><circle cx="100" cy="70" r="10" fill="#fff" /></g>),
  audit: (<g><rect x="52" y="24" width="76" height="98" rx="8" fill="#fffbe9" stroke="#5b3a07" strokeWidth="3" />{[44, 60, 76, 92].map((y) => <line key={y} x1="64" y1={y} x2="116" y2={y} stroke="#9a7b3a" strokeWidth="3" />)}<circle cx="136" cy="86" r="24" fill="#e0f2fe" fillOpacity="0.8" stroke="#3b2a06" strokeWidth="5" /><line x1="153" y1="104" x2="176" y2="128" stroke="#3b2a06" strokeWidth="8" strokeLinecap="round" /></g>),
  smartInvest: (<g><path d="M30 118 L70 82 L96 98 L150 40" stroke="#eafff0" strokeWidth="9" fill="none" strokeLinecap="round" strokeLinejoin="round" /><path d="M128 36 H152 V60" stroke="#eafff0" strokeWidth="9" fill="none" strokeLinecap="round" strokeLinejoin="round" /><circle cx="52" cy="48" r="20" fill="#fde047" stroke="#7a5b00" strokeWidth="3" /><text x="52" y="56" textAnchor="middle" fontSize="24" fontWeight="800" fill="#7a5b00">%</text></g>),
  repair: (<g><path d="M52 126 V74 L100 34 L148 74 V126 Z" fill="#fff4e5" stroke="#5a2a0a" strokeWidth="4" /><rect x="88" y="92" width="24" height="34" fill="#c2410c" /><g transform="rotate(35 150 40)"><rect x="140" y="12" width="14" height="62" rx="5" fill="#6b7280" stroke="#111" strokeWidth="3" /><rect x="128" y="8" width="38" height="16" rx="5" fill="#9ca3af" stroke="#111" strokeWidth="3" /></g></g>),
  mirror: (<g><ellipse cx="100" cy="70" rx="44" ry="58" fill="#e8f2fb" stroke="#475569" strokeWidth="6" /><path d="M70 40 Q98 30 118 56" stroke="#fff" strokeWidth="8" fill="none" strokeLinecap="round" opacity="0.9" /><path d="M76 84 Q100 100 124 84" stroke="#94a3b8" strokeWidth="5" fill="none" strokeLinecap="round" /><Star cx={150} cy={30} r={9} n={4} k={0.3} fill="#fff" /></g>),
  precisionDie: (<g><rect x="56" y="30" width="88" height="88" rx="16" fill="#fff" stroke="#6b0f0f" strokeWidth="4" /><Pip x={80} y={54} /><Pip x={120} y={54} /><Pip x={80} y={94} /><Pip x={120} y={94} /><g stroke="#ff4d4d" strokeWidth="4" fill="none"><circle cx="100" cy="74" r="40" /><path d="M100 22 V40 M100 108 V126 M48 74 H66 M134 74 H152" /></g><circle cx="100" cy="74" r="5" fill="#ff4d4d" /></g>),
  emergencyBank: (<g><path d="M40 62 L100 26 L160 62 Z" fill="#fef3c7" stroke="#1f2937" strokeWidth="4" /><rect x="50" y="62" width="100" height="56" fill="#fffbeb" stroke="#1f2937" strokeWidth="4" />{[64, 88, 112, 136].map((x) => <rect key={x} x={x - 6} y="68" width="12" height="44" fill="#d6b45a" />)}<rect x="40" y="118" width="120" height="12" fill="#1f2937" /><circle cx="150" cy="40" r="16" fill="#ef4444" stroke="#7f1d1d" strokeWidth="3" /><path d="M150 32 V48 M142 40 H158" stroke="#fff" strokeWidth="5" strokeLinecap="round" /></g>),
  luckSteal: (<g><path d="M100 20 C100 20 54 34 54 70 C54 100 100 124 100 124 C100 124 146 100 146 70 C146 34 100 20 100 20Z" fill="#ede9fe" stroke="#2e1065" strokeWidth="4" /><g fill="#16a34a" stroke="#14532d" strokeWidth="2">{[[84, 62], [116, 62], [100, 84], [100, 44]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="13" />)}</g><path d="M150 100 L176 78 L166 106 L180 112" stroke="#2e1065" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>),
  lastChance: (<g><path d="M100 120 C34 80 40 34 76 34 C92 34 100 46 100 46 C100 46 108 34 124 34 C160 34 166 80 100 120Z" fill="#ffe4e6" stroke="#881337" strokeWidth="4" /><path d="M100 46 L90 70 L108 74 L96 100" stroke="#e11d48" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" /><g stroke="#fff" strokeWidth="5" strokeLinecap="round"><path d="M154 22 V40 M145 31 H163" /></g></g>),
};

export function SpecialArt({ id, className = '' }: { id: SpecialId; className?: string }) {
  const th = SPECIAL_THEME[id];
  return (
    <svg viewBox="0 0 200 140" className={className} role="img" aria-label={t(SPECIALS[id].name)}>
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
        <div className="text-[9px] font-bold uppercase tracking-[0.16em]" style={{ opacity: 0.8 }}>{t(th.tag)}</div>
        <h3 className="display text-lg leading-tight">{t(info.name)}</h3>
        <p className="mb-2 text-[11.5px] font-semibold leading-snug">{t(info.text)}</p>
        {children}
      </div>
    </div>
  );
  return (
    <div className="relative overflow-hidden rounded-2xl text-left" style={{ ...frame, width: 'min(86vw, 300px)' }}>
      <div className="flex items-center justify-between px-3 pt-2 text-[10px] font-bold uppercase tracking-[0.16em]" style={{ opacity: 0.85 }}><span>{t('Cofre de Comunidad')}</span><span>{t(th.tag)}</span></div>
      <h3 className="display px-3 pt-0.5" style={{ fontSize: '1.55rem', lineHeight: 1.1 }}>{t(info.name)}</h3>
      <div className="mx-3 mt-2 overflow-hidden rounded-xl ring-2" style={{ ['--tw-ring-color' as string]: `${th.glow}aa` }}><SpecialArt id={id} className="block w-full" /></div>
      <p className="px-3 pb-3 pt-2 text-[0.86rem] font-semibold leading-snug">{t(info.text)}</p>
      {children && <div className="px-3 pb-3">{children}</div>}
    </div>
  );
}
