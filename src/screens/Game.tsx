import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { can, netWorth, type Action, type Config, type GameState } from '@engine/index.ts';
import { useApp } from '../lib/ctx';
import { api, sendAction } from '../lib/api';
import { beep } from '../lib/sound';
import type { Room, RP } from '../lib/useRoom';
import { Board } from '../components/Board';
import { Board3DView } from '../components/Safe3D';
import { Dice } from '../components/Dice';
import { Modal, TokenIcon } from '../components/ui';
import { TradeModal, TradeSummary } from '../components/Trade';

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Error');

function TileInfo({ i, state, cfg }: { i: number; state: GameState; cfg: Config }) {
  const t = cfg.board[i]; const o = state.props[i]; const owner = state.players.find((p) => p.id === o?.owner);
  const rows: [string, string][] = [];
  if (t.type === 'property') {
    const r = t.rent!;
    rows.push(['Alquiler', `$${r[0]}`], ['Con grupo completo', `$${r[0] * 2}`], ['Con 1 casa', `$${r[1]}`], ['Con 2 casas', `$${r[2]}`], ['Con 3 casas', `$${r[3]}`], ['Con 4 casas', `$${r[4]}`], ['Con hotel', `$${r[5]}`], ['Costo por casa', `$${t.houseCost}`]);
  } else if (t.type === 'station') t.rent!.forEach((r, k) => rows.push([`${k + 1} estación${k ? 'es' : ''}`, `$${r}`]));
  else if (t.type === 'utility') t.rent!.forEach((r, k) => rows.push([`${k + 1} servicio${k ? 's' : ''}`, `${r}× dados`]));
  else if (t.type === 'tax') rows.push(['Impuesto', `$${t.amount}`]);
  if (t.price) rows.push(['Precio', `$${t.price}`], ['Hipoteca', `$${Math.floor(t.price / 2)}`]);
  return (
    <div>
      <div className="mb-3 rounded-lg border-2 p-3 text-center" style={{ borderColor: 'var(--ink)' }}>
        {t.color && <div className="-mx-3 -mt-3 mb-2 h-6 rounded-t-md" style={{ background: t.color }} />}
        <div className="display text-lg">{t.name}</div>
      </div>
      <dl className="space-y-1 text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between"><dt className="muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
      {t.price !== undefined && (
        <p className="mt-3 text-sm font-semibold">
          {owner ? `Dueño: ${owner.name}${o!.mortgaged ? ' · hipotecada' : ''}${o!.houses ? ` · ${o!.houses === 5 ? 'hotel' : o!.houses + ' casa(s)'}` : ''}` : 'Sin dueño'}
        </p>
      )}
    </div>
  );
}

export function Game({ room, players, state, online, connected, reload }: { room: Room; players: RP[]; state: GameState; online: Set<string>; connected: boolean; reload: () => Promise<void> }) {
  const { uid, go, toast, sound, theme, setTheme, setSound } = useApp();
  const cfg = room.config;
  const me = state.players.find((p) => p.id === uid);
  const cp = state.players[state.turn]; const myTurn = cp.id === uid;
  const [busy, setBusy] = useState(false);
  const [tile, setTile] = useState<number | null>(null);
  const [leave, setLeave] = useState(false);
  const [tradeOpen, setTradeOpen] = useState(false);
  // Vista 3D (por defecto) o 2D; se recuerda en este navegador. El 3D solo dibuja: no cambia ninguna regla ni acción.
  const [view3d, setView3d] = useState(() => { try { return localStorage.getItem('mc.view3d') !== 'off'; } catch { return true; } });
  const chooseView = (on: boolean) => { setView3d(on); try { localStorage.setItem('mc.view3d', on ? 'on' : 'off'); } catch { /* sin almacenamiento */ } };
  const [custom, setCustom] = useState(10);
  const nameOf = (id: string | null) => state.players.find((p) => p.id === id)?.name ?? '';

  const run = async (a: Action) => {
    if (busy) return false; setBusy(true);
    try { await sendAction(room.id, a); await reload(); return true; } catch (e) { toast(msg(e), 'err'); beep('error', sound); return false; } finally { setBusy(false); }
  };
  const ok = (a: Action) => !busy && !!me && can(state, a, uid, cfg);

  // sonidos y aviso de turno
  const prev = useRef({ turn: state.turn, key: '' });
  const rollKey = `${state.turnCount}-${state.doubles}-${state.dice?.join(',') ?? ''}`;
  useEffect(() => {
    if (prev.current.key && prev.current.key !== rollKey && state.dice) beep('dice', sound);
    if (prev.current.turn !== state.turn || (prev.current.key === '' && myTurn && state.phase === 'roll')) { if (myTurn) { toast('¡Es tu turno!', 'ok'); beep('turn', sound); } }
    prev.current = { turn: state.turn, key: rollKey };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.seq]);

  const lastLog = state.log[state.log.length - 1];
  const au = state.auction; const debt = state.debt;
  const myProps = Object.entries(state.props).filter(([, o]) => o.owner === uid).map(([k, o]) => ({ i: +k, o, t: cfg.board[+k] }));
  const hint = state.phase === 'over' ? 'Partida terminada' : !myTurn ? `Turno de ${cp.name}` : state.phase === 'roll' ? (cp.inJail ? 'Estás en la cárcel: saca dobles, paga la fianza o usa tu carta' : 'Lanza los dados') : state.phase === 'buy' ? '¿Compras esta propiedad?' : state.phase === 'end' ? 'Construye, hipoteca o termina tu turno' : state.phase === 'debt' ? 'Tienes una deuda pendiente' : '';

  const center = (
    <>
      <div className="display text-center" style={{ fontSize: '3.4cqw', lineHeight: 1 }}>MONOPOLY CREATOR</div>
      <Dice dice={state.dice} rollKey={rollKey} />
      <div className="flex items-center gap-[1cqw]" style={{ fontSize: '1.9cqw' }}>
        <TokenIcon token={cp.token} color={cp.color} size="4cqw" fs="2.4cqw" />
        <span className="font-bold">{myTurn ? 'Tu turno' : `Turno de ${cp.name}`}</span>
      </div>
      <div className="muted max-w-[85%] text-center font-medium" style={{ fontSize: '1.6cqw' }}>{lastLog}</div>
    </>
  );

  const Btn = ({ a, label, cls = '' }: { a: Action; label: string; cls?: string }) => <button className={`btn ${cls}`} disabled={!ok(a)} onClick={() => run(a)}>{label}</button>;
  const buyTile = cfg.board[cp.pos];

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 px-3 py-2">
        <button className="btn !px-3 !py-1.5" onClick={() => go({ name: 'menu' })}>← Menú</button>
        <button className="btn !px-3 !py-1.5" title="Copiar código" onClick={() => { navigator.clipboard?.writeText(room.code); toast('Código copiado', 'ok'); }}>Sala {room.code}</button>
        <span className="flex items-center gap-1.5 text-sm font-semibold"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: connected ? 'var(--ok)' : 'var(--brand)' }} />{connected ? 'En línea' : 'Reconectando…'}</span>
        <span className="flex-1" />
        <button className="btn !px-3 !py-1.5" onClick={() => chooseView(!view3d)} aria-label={view3d ? 'Cambiar a vista 2D' : 'Cambiar a vista 3D'} title="Cambiar entre vista 2D y 3D">{view3d ? '2D' : '3D'}</button>
        <button className="btn !px-3 !py-1.5" onClick={() => setSound(!sound)} aria-label="Sonido">{sound ? '🔊' : '🔇'}</button>
        <button className="btn !px-3 !py-1.5" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Tema">{theme === 'dark' ? '☀️' : '🌙'}</button>
      </header>

      <div className="grid flex-1 items-start gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="mx-auto flex w-full flex-col gap-3" style={{ maxWidth: 'min(100%, calc(100vh - 150px))' }}>
          {view3d
            ? <Board3DView state={state} cfg={cfg} rollKey={rollKey} dark={theme === 'dark'} uid={uid} onTile={setTile} onFallback={() => setView3d(false)}
                caption={`${myTurn ? 'Tu turno' : `Turno de ${cp.name}`} · ${lastLog}`} />
            : <Board state={state} cfg={cfg} onTile={setTile} center={center} />}

          <div className="panel flex flex-col gap-2 p-3" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{hint}</span>
              <span className="flex-1" />
              {me && <span className="text-sm font-bold">${me.money}</span>}
            </div>
            {state.trade && state.trade.from === uid && (
              <div className="rounded-lg border-2 p-2 text-sm" style={{ borderColor: 'var(--gold)' }}>
                <div className="mb-1 font-semibold">Oferta enviada a {nameOf(state.trade.to)}, esperando respuesta…</div>
                <TradeSummary t={state.trade} state={state} cfg={cfg} />
                <button className="btn mt-2 !py-1" disabled={busy} onClick={() => run({ type: 'cancelTrade' })}>Cancelar oferta</button>
              </div>
            )}
            {debt && debt.payer === uid && (
              <div className="rounded-lg border-2 p-2 text-sm" style={{ borderColor: 'var(--brand)' }}>
                Debes <b>${debt.amount}</b>{debt.creditor ? ` a ${nameOf(debt.creditor)}` : ' al banco'} y tienes <b>${me?.money}</b>. Vende construcciones o hipoteca propiedades abajo, o declárate en bancarrota.
                <div className="mt-2 flex gap-2"><Btn a={{ type: 'payDebt' }} label="Pagar deuda" cls="btn-gold" /><Btn a={{ type: 'bankrupt' }} label="Declararme en bancarrota" cls="btn-brand" /></div>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Btn a={{ type: 'roll' }} label="🎲 Lanzar dados" cls="btn-brand" />
              {state.phase === 'buy' && myTurn && <><Btn a={{ type: 'buy' }} label={`Comprar $${buyTile.price}`} cls="btn-gold" /><Btn a={{ type: 'decline' }} label={cfg.rules.auctions ? 'Subastar' : 'No comprar'} /></>}
              {cp.inJail && myTurn && state.phase === 'roll' && <><Btn a={{ type: 'payFine' }} label={`Pagar fianza $${cfg.rules.jailFine}`} />{cp.jailCards > 0 && <Btn a={{ type: 'useCard' }} label="Usar carta de salida" />}</>}
              <button className="btn" disabled={busy || !myTurn || !(state.phase === 'roll' || state.phase === 'end') || !!state.trade || state.players.filter((p) => !p.bankrupt).length < 2} onClick={() => setTradeOpen(true)}>Negociar</button>
              <Btn a={{ type: 'endTurn' }} label="Terminar turno" />
            </div>
          </div>
        </section>

        <aside className="mx-auto flex w-full max-w-xl flex-col gap-3 lg:max-w-none">
          <div className="panel p-3">
            <h2 className="display mb-2 text-lg">Jugadores</h2>
            <ul className="space-y-1.5">
              {state.players.map((p, idx) => (
                <li key={p.id} className="flex items-center gap-2 rounded-lg p-1.5" style={{ background: idx === state.turn && !p.bankrupt && state.phase !== 'over' ? 'color-mix(in srgb, var(--gold) 35%, transparent)' : undefined, opacity: p.bankrupt ? 0.45 : 1 }}>
                  <TokenIcon token={p.token} color={p.color} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 truncate font-semibold" style={{ textDecoration: p.bankrupt ? 'line-through' : undefined }}>
                      {p.name}{p.id === uid && <span className="muted text-xs">(tú)</span>}
                      <span title={online.has(p.id) ? 'Conectado' : 'Desconectado'} className="inline-block h-2 w-2 rounded-full" style={{ background: online.has(p.id) ? 'var(--ok)' : '#9ca3af' }} />
                    </div>
                    <div className="muted text-xs">{Object.values(state.props).filter((o) => o.owner === p.id).length} propiedades{p.inJail ? ' · en la cárcel' : ''}{p.jailCards ? ` · ${p.jailCards} carta(s)` : ''}{p.bankrupt ? ' · eliminado' : ''}</div>
                  </div>
                  <motion.span key={p.money} initial={{ scale: 1.25 }} animate={{ scale: 1 }} className="font-bold">${p.money}</motion.span>
                </li>
              ))}
            </ul>
          </div>

          <div className="panel p-3">
            <h2 className="display mb-2 text-lg">Mis propiedades</h2>
            {myProps.length === 0 && <p className="muted text-sm">Aún no tienes propiedades. Compra una al caer en ella.</p>}
            <ul className="space-y-1.5">
              {myProps.map(({ i, o, t }) => (
                <li key={i} className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className="h-4 w-4 shrink-0 rounded-sm ring-1 ring-black/30" style={{ background: t.color ?? 'var(--muted)' }} />
                  <button className="min-w-0 flex-1 truncate text-left font-semibold underline-offset-2 hover:underline" onClick={() => setTile(i)}>{t.name}</button>
                  <span className="muted text-xs">{o.mortgaged ? 'hipotecada' : o.houses === 5 ? 'hotel' : o.houses ? `${o.houses}🏠` : ''}</span>
                  {t.type === 'property' && <>
                    <button className="btn !px-2 !py-0.5 text-xs" disabled={!ok({ type: 'build', tile: i })} onClick={() => run({ type: 'build', tile: i })} aria-label={`Construir en ${t.name}`}>Construir</button>
                    <button className="btn !px-2 !py-0.5 text-xs" disabled={!ok({ type: 'sell', tile: i })} onClick={() => run({ type: 'sell', tile: i })} aria-label={`Vender casa en ${t.name}`}>Vender casa</button>
                  </>}
                  {cfg.rules.mortgages && (o.mortgaged
                    ? <button className="btn !px-2 !py-0.5 text-xs" disabled={!ok({ type: 'unmortgage', tile: i })} onClick={() => run({ type: 'unmortgage', tile: i })}>Deshipotecar</button>
                    : <button className="btn !px-2 !py-0.5 text-xs" disabled={!ok({ type: 'mortgage', tile: i })} onClick={() => run({ type: 'mortgage', tile: i })}>Hipotecar</button>)}
                </li>
              ))}
            </ul>
          </div>

          <div className="panel p-3">
            <h2 className="display mb-2 text-lg">Historial</h2>
            <ol className="max-h-56 space-y-1 overflow-y-auto text-sm">
              {[...state.log].reverse().slice(0, 40).map((l, k) => <li key={state.log.length - k} className={k === 0 ? 'font-semibold' : 'muted'}>{l}</li>)}
            </ol>
          </div>
          {me && !me.bankrupt && <button className="btn self-start !py-1.5 text-sm" onClick={() => setLeave(true)}>Abandonar partida</button>}
        </aside>
      </div>

      <Modal open={tile !== null} onClose={() => setTile(null)}>{tile !== null && <><TileInfo i={tile} state={state} cfg={cfg} /><button className="btn mt-4 w-full" onClick={() => setTile(null)}>Cerrar</button></>}</Modal>

      <Modal open={state.phase === 'buy' && myTurn} title="¿Comprar esta propiedad?">
        <TileInfo i={cp.pos} state={state} cfg={cfg} />
        <p className="muted mt-2 text-sm">Tienes ${me?.money}.</p>
        <div className="mt-3 flex gap-2"><Btn a={{ type: 'buy' }} label={`Comprar $${buyTile.price}`} cls="btn-gold flex-1" /><Btn a={{ type: 'decline' }} label={cfg.rules.auctions ? 'Subastar' : 'No comprar'} cls="flex-1" /></div>
      </Modal>

      <Modal open={!!au} title="Subasta">
        {au && <>
          <TileInfo i={au.tile} state={state} cfg={cfg} />
          <div className="mt-3 rounded-lg p-2 text-center" style={{ background: 'color-mix(in srgb, var(--gold) 30%, transparent)' }}>
            <div className="display text-2xl">${au.bid}</div>
            <div className="muted text-sm">{au.leader ? `Va ganando ${nameOf(au.leader)}` : 'Aún no hay ofertas'}</div>
          </div>
          {au.active[au.idx] === uid ? (
            <div className="mt-3 space-y-2">
              <div className="flex gap-2">{[10, 50, 100].map((inc) => <button key={inc} className="btn flex-1" disabled={busy || au.bid + inc > (me?.money ?? 0)} onClick={() => run({ type: 'bid', amount: au.bid + inc })}>+${inc}</button>)}</div>
              <div className="flex gap-2"><input className="field" type="number" value={custom} min={au.bid + 1} onChange={(e) => setCustom(Number(e.target.value))} aria-label="Oferta personalizada" /><button className="btn btn-gold" disabled={busy} onClick={() => run({ type: 'bid', amount: custom })}>Pujar</button></div>
              <button className="btn w-full" disabled={busy || au.leader === uid} onClick={() => run({ type: 'pass' })}>Retirarme</button>
            </div>
          ) : <p className="muted mt-3 text-center text-sm">Turno de {nameOf(au.active[au.idx])}…</p>}
        </>}
      </Modal>

      <Modal open={!!state.trade && state.trade.to === uid} title="Te proponen un trato">
        {state.trade && <>
          <TradeSummary t={state.trade} state={state} cfg={cfg} />
          <div className="mt-3 flex gap-2"><Btn a={{ type: 'rejectTrade' }} label="Rechazar" cls="flex-1" /><Btn a={{ type: 'acceptTrade' }} label="Aceptar" cls="btn-gold flex-1" /></div>
          {!can(state, { type: 'acceptTrade' }, uid, cfg) && <p className="muted mt-2 text-xs">Ahora mismo no puedes aceptar (falta dinero, una propiedad cambió o hay una subasta).</p>}
        </>}
      </Modal>

      <TradeModal open={tradeOpen} onClose={() => setTradeOpen(false)} state={state} cfg={cfg} uid={uid} busy={busy}
        onSend={async (o) => { if (await run({ type: 'propose', ...o })) setTradeOpen(false); }} />

      <Modal open={state.phase === 'over'} title="¡Fin de la partida!">
        <p className="mb-3">Ganador: <b>{nameOf(state.winner)}</b></p>
        <ul className="mb-3 space-y-1 text-sm">{[...state.players].sort((a, b) => netWorth(state, cfg, b) - netWorth(state, cfg, a)).map((p) => <li key={p.id} className="flex justify-between"><span>{p.name}{p.bankrupt ? ' (eliminado)' : ''}</span><b>${netWorth(state, cfg, p)}</b></li>)}</ul>
        <button className="btn btn-brand w-full" onClick={() => go({ name: 'menu' })}>Volver al menú</button>
      </Modal>

      <Modal open={leave} onClose={() => setLeave(false)} title="¿Abandonar la partida?">
        <p className="muted mb-3 text-sm">Quedarás eliminado y tus propiedades volverán al banco. Si solo quieres salir un momento, usa “← Menú”: podrás volver a entrar con el código {room.code}.</p>
        <div className="flex gap-2"><button className="btn flex-1" onClick={() => setLeave(false)}>Cancelar</button>
          <button className="btn btn-brand flex-1" onClick={async () => { try { await api({ op: 'leave', roomId: room.id }); go({ name: 'menu' }); } catch (e) { toast(msg(e), 'err'); } }}>Abandonar</button></div>
      </Modal>
      <span className="sr-only">{players.length}</span>
    </div>
  );
}
