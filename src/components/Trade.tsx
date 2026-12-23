import { useState } from 'react';
import { ArrowLeftRight, Check, Coins, Send } from 'lucide-react';
import type { Config, GameState, Trade } from '@engine/index.ts';
import { Modal, Num, TokenIcon } from './ui';
import { t, tServer, displayName } from '../lib/i18n';

const valueOf = (cfg: Config, i: number) => cfg.board[i].price ?? 0;

/** Mini escritura de propiedad: franja de color, nombre y precio. */
function Deed({ i, cfg, state, on, onClick }: { i: number; cfg: Config; state: GameState; on?: boolean; onClick?: () => void }) {
  const tl = cfg.board[i]; const mort = state.props[i]?.mortgaged;
  const body = (
    <>
      <span className="block h-2 w-full" style={{ background: tl.color ?? (tl.type === 'station' ? '#475569' : tl.type === 'utility' ? '#d4a017' : 'var(--muted)') }} />
      <span className="block px-1.5 py-1 text-left"><span className="block truncate text-[11px] font-bold leading-tight">{tServer(tl.name)}</span><span className="muted block text-[10px]">${valueOf(cfg, i)}{mort ? t(' · hipotecada') : ''}</span></span>
      {on && <span className="absolute right-1 top-3 flex h-4 w-4 items-center justify-center rounded-full text-white" style={{ background: 'var(--ok)' }}><Check size={11} strokeWidth={3} /></span>}
    </>
  );
  const cls = 'relative overflow-hidden rounded-lg border-2 transition-transform';
  const st = { borderColor: on ? 'var(--ok)' : 'var(--line)', background: on ? 'color-mix(in srgb, var(--ok) 12%, var(--panel))' : 'var(--panel)', opacity: mort ? 0.75 : 1 };
  return onClick ? <button type="button" className={`${cls} hover:-translate-y-0.5`} style={st} onClick={onClick} aria-pressed={!!on}>{body}</button> : <div className={cls} style={st}>{body}</div>;
}

function SideCard({ title, who, money, tiles, state, cfg, tone }: { title: string; who: GameState['players'][number] | undefined; money: number; tiles: number[]; state: GameState; cfg: Config; tone: string }) {
  return (
    <div className="rounded-xl border-2 p-2.5" style={{ borderColor: `color-mix(in srgb, ${tone} 55%, var(--line))`, background: `color-mix(in srgb, ${tone} 7%, var(--panel))` }}>
      <div className="mb-2 flex items-center gap-2">{who && <TokenIcon token={who.token} color={who.color} size={26} />}<div className="min-w-0"><div className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: tone }}>{title}</div><div className="truncate text-sm font-bold">{who ? displayName(who.name) : '?'}</div></div>
        <span className="money-pill ml-auto"><Coins size={12} />${money}</span></div>
      {tiles.length ? <div className="grid grid-cols-2 gap-1.5">{tiles.map((i) => <Deed key={i} i={i} cfg={cfg} state={state} />)}</div> : <p className="muted py-1 text-center text-xs">{money ? t('Solo dinero') : t('Nada')}</p>}
    </div>
  );
}

/** Resumen visual de una oferta (la que te llega o la que enviaste). */
export function TradeSummary({ t: tl, state, cfg }: { t: Trade; state: GameState; cfg: Config }) {
  const from = state.players.find((p) => p.id === tl.from), to = state.players.find((p) => p.id === tl.to);
  const vGive = tl.giveMoney + tl.give.reduce((n, i) => n + valueOf(cfg, i), 0), vGet = tl.getMoney + tl.get.reduce((n, i) => n + valueOf(cfg, i), 0);
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
        <SideCard title={t('Ofrece')} who={from} money={tl.giveMoney} tiles={tl.give} state={state} cfg={cfg} tone="#e11d48" />
        <div className="flex items-center"><span className="flex h-8 w-8 items-center justify-center rounded-full" style={{ background: 'var(--gold)', color: '#2b1d00' }}><ArrowLeftRight size={16} /></span></div>
        <SideCard title={t('A cambio de')} who={to} money={tl.getMoney} tiles={tl.get} state={state} cfg={cfg} tone="#16a34a" />
      </div>
      <p className="muted text-center text-[11px]">{t('Valor aproximado (precio de compra): {name} da ${vGive} · {name2} da ${vGet}', { name: from?.name, vGive, name2: to?.name, vGet })}</p>
    </div>
  );
}

/** Ventana para armar una oferta: propiedades y/o dinero a cambio de propiedades y/o dinero. */
export function TradeModal({ open, onClose, state, cfg, uid, onSend, busy, fixedTo }: { fixedTo?: string; open: boolean; onClose: () => void; state: GameState; cfg: Config; uid: string; onSend: (t: { to: string; giveMoney: number; getMoney: number; give: number[]; get: number[] }) => void; busy: boolean }) {
  const others = state.players.filter((p) => !p.bankrupt && p.id !== uid && (!fixedTo || p.id === fixedTo));
  const [to, setTo] = useState(others[0]?.id ?? '');
  const [giveMoney, setGiveMoney] = useState(0); const [getMoney, setGetMoney] = useState(0);
  const [give, setGive] = useState<number[]>([]); const [get, setGet] = useState<number[]>([]);
  const target = to || others[0]?.id || '';
  // solo propiedades cuyo grupo no tiene construcciones (regla clásica)
  const tradable = (owner: string) => Object.entries(state.props).filter(([, o]) => o.owner === owner).map(([k]) => +k).filter((i) => {
    const tl = cfg.board[i]; return tl.type !== 'property' || cfg.board.every((x, k) => x.type !== 'property' || x.color !== tl.color || (state.props[k]?.houses ?? 0) === 0);
  });
  const me = state.players.find((p) => p.id === uid); const them = state.players.find((p) => p.id === target);
  const mine = tradable(uid); const theirs = tradable(target);
  const toggle = (list: number[], set: (l: number[]) => void, i: number) => set(list.includes(i) ? list.filter((x) => x !== i) : [...list, i]);
  const vGive = giveMoney + give.reduce((n, i) => n + valueOf(cfg, i), 0), vGet = getMoney + get.reduce((n, i) => n + valueOf(cfg, i), 0);
  const empty = !giveMoney && !getMoney && !give.length && !get.length;
  const Money = ({ v, set, max, tone }: { v: number; set: (n: number) => void; max: number; tone: string }) => (
    <div className="mb-2">
      <div className="mb-1 flex items-center gap-2"><Coins size={14} style={{ color: tone }} /><Num value={v} onChange={set} max={max} className="!py-1" /><span className="muted whitespace-nowrap text-[11px]">{t('de ${max}', { max })}</span></div>
      <input type="range" min={0} max={max} step={10} value={Math.min(v, max)} onChange={(e) => set(Number(e.target.value))} className="w-full" style={{ accentColor: tone }} aria-label={t('Cantidad de dinero')} />
      <div className="mt-1 flex gap-1">{[50, 100, 500].map((n) => <button key={n} type="button" className="chip !py-0 text-[11px]" disabled={v + n > max} onClick={() => set(Math.min(max, v + n))}>+{n}</button>)}<button type="button" className="chip !py-0 text-[11px]" onClick={() => set(0)}>{t('Quitar')}</button></div>
    </div>
  );
  const Col = ({ title, who, tone, ids, sel, onPick, money, setMoney, max }: { title: string; who?: GameState['players'][number]; tone: string; ids: number[]; sel: number[]; onPick: (i: number) => void; money: number; setMoney: (n: number) => void; max: number }) => (
    <div className="rounded-xl border-2 p-2.5" style={{ borderColor: `color-mix(in srgb, ${tone} 55%, var(--line))`, background: `color-mix(in srgb, ${tone} 6%, var(--panel))` }}>
      <div className="mb-2 flex items-center gap-2">{who && <TokenIcon token={who.token} color={who.color} size={24} />}<div className="min-w-0"><div className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: tone }}>{title}</div><div className="truncate text-sm font-bold">{who ? displayName(who.name) : ''}</div></div></div>
      <Money v={money} set={setMoney} max={max} tone={tone} />
      <div className="mb-1 text-[11px] font-bold uppercase tracking-wide opacity-70">{t('Propiedades')}</div>
      {ids.length === 0 ? <p className="muted rounded-lg border border-dashed p-2 text-center text-xs" style={{ borderColor: 'var(--line)' }}>{t('Sin propiedades disponibles')}</p>
        : <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">{ids.map((i) => <Deed key={i} i={i} cfg={cfg} state={state} on={sel.includes(i)} onClick={() => onPick(i)} />)}</div>}
    </div>
  );
  return (
    <Modal open={open} onClose={onClose} title={fixedTo ? t('Contraoferta') : t('Negociar')} wide>
      <div className="space-y-3">
        {!fixedTo && others.length > 1 && (
          <div><div className="lbl">{t('¿Con quién?')}</div><div className="flex flex-wrap gap-1.5">{others.map((p) => (
            <button key={p.id} type="button" className={`pick !w-auto !py-1.5 ${p.id === target ? 'pick-on' : ''}`} aria-pressed={p.id === target} onClick={() => { setTo(p.id); setGet([]); setGetMoney(0); }}><TokenIcon token={p.token} color={p.color} size={22} /><span className="text-sm font-bold">{displayName(p.name)}</span></button>))}</div></div>
        )}
        <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr]">
          <Col title={t('Tú ofreces')} who={me} tone="#e11d48" ids={mine} sel={give} onPick={(i) => toggle(give, setGive, i)} money={giveMoney} setMoney={setGiveMoney} max={me?.money ?? 0} />
          <div className="flex items-center justify-center"><span className="flex h-9 w-9 items-center justify-center rounded-full" style={{ background: 'var(--gold)', color: '#2b1d00' }}><ArrowLeftRight size={18} /></span></div>
          <Col title={t('Pides a cambio')} who={them} tone="#16a34a" ids={theirs} sel={get} onPick={(i) => toggle(get, setGet, i)} money={getMoney} setMoney={setGetMoney} max={them?.money ?? 0} />
        </div>
        <div className="rounded-xl p-2.5 text-center text-sm" style={{ background: 'color-mix(in srgb, var(--ink) 6%, transparent)' }}>
          <b>{t('Das:')}</b> ${giveMoney}{give.length ? (give.length > 1 ? t(' + {n} propiedades', { n: give.length }) : t(' + {n} propiedad', { n: give.length })) : ''} <span className="mx-1 opacity-50">⇄</span> <b>{t('Recibes:')}</b> ${getMoney}{get.length ? (get.length > 1 ? t(' + {n} propiedades', { n: get.length }) : t(' + {n} propiedad', { n: get.length })) : ''}
          <div className="muted text-[11px]">{t('Valor aproximado: das ${vGive} · recibes ${vGet}', { vGive, vGet })}</div>
        </div>
        <div className="flex gap-2"><button className="btn flex-1" onClick={onClose}>{t('Cancelar')}</button>
          <button className="btn btn-brand flex-1" disabled={busy || !target || empty} onClick={() => { onSend({ to: target, giveMoney, getMoney, give, get }); setGive([]); setGet([]); setGiveMoney(0); setGetMoney(0); }}><Send size={16} />{t('Enviar oferta')}</button></div>
      </div>
    </Modal>
  );
}
