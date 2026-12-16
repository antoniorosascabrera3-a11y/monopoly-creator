import { useState } from 'react';
import type { Config, GameState, Trade } from '@engine/index.ts';
import { Modal, Num, TokenIcon } from './ui';

export function TradeSummary({ t, state, cfg }: { t: Trade; state: GameState; cfg: Config }) {
  const name = (id: string) => state.players.find((p) => p.id === id)?.name ?? '?';
  const side = (money: number, tiles: number[]) => [money ? `$${money}` : '', ...tiles.map((i) => cfg.board[i].name)].filter(Boolean).join(', ') || 'nada';
  return (
    <div className="space-y-2 text-sm">
      <div><span className="muted">{name(t.from)} da:</span> <b>{side(t.giveMoney, t.give)}</b></div>
      <div><span className="muted">{name(t.to)} da:</span> <b>{side(t.getMoney, t.get)}</b></div>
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
    const t = cfg.board[i]; return t.type !== 'property' || cfg.board.every((x, k) => x.type !== 'property' || x.color !== t.color || (state.props[k]?.houses ?? 0) === 0);
  });
  const mine = tradable(uid); const theirs = tradable(target);
  const toggle = (list: number[], set: (l: number[]) => void, i: number) => set(list.includes(i) ? list.filter((x) => x !== i) : [...list, i]);
  const Pick = ({ ids, sel, onPick }: { ids: number[]; sel: number[]; onPick: (i: number) => void }) => (
    <ul className="max-h-40 space-y-1 overflow-y-auto">
      {ids.length === 0 && <li className="muted text-sm">Sin propiedades disponibles</li>}
      {ids.map((i) => (
        <li key={i}><label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={sel.includes(i)} onChange={() => onPick(i)} />
          <span className="h-3.5 w-3.5 rounded-sm ring-1 ring-black/30" style={{ background: cfg.board[i].color ?? 'var(--muted)' }} />{cfg.board[i].name}{state.props[i].mortgaged ? ' (hipotecada)' : ''}</label></li>
      ))}
    </ul>
  );
  const them = state.players.find((p) => p.id === target);
  return (
    <Modal open={open} onClose={onClose} title={fixedTo ? 'Contraoferta' : 'Negociar'}>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <label className="lbl !mb-0" htmlFor="tto">Con</label>
          <select id="tto" className="field" value={target} onChange={(e) => { setTo(e.target.value); setGet([]); }}>{others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          {them && <TokenIcon token={them.token} color={them.color} size={30} />}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><div className="mb-1 font-semibold">Tú das</div><label className="lbl">Dinero</label><Num value={giveMoney} onChange={setGiveMoney} max={state.players.find((p) => p.id === uid)?.money ?? 0} /><div className="mt-2"><Pick ids={mine} sel={give} onPick={(i) => toggle(give, setGive, i)} /></div></div>
          <div><div className="mb-1 font-semibold">Pides</div><label className="lbl">Dinero</label><Num value={getMoney} onChange={setGetMoney} max={them?.money ?? 0} /><div className="mt-2"><Pick ids={theirs} sel={get} onPick={(i) => toggle(get, setGet, i)} /></div></div>
        </div>
        <div className="flex gap-2"><button className="btn flex-1" onClick={onClose}>Cancelar</button>
          <button className="btn btn-brand flex-1" disabled={busy || !target || (!giveMoney && !getMoney && !give.length && !get.length)} onClick={() => { onSend({ to: target, giveMoney, getMoney, give, get }); setGive([]); setGet([]); setGiveMoney(0); setGetMoney(0); }}>Enviar oferta</button></div>
      </div>
    </Modal>
  );
}
