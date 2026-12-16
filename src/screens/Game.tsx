import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Dices, Layers, Handshake, Coins, Flame } from 'lucide-react';
import { can, netWorth, pieceAssignments, pieceName, type Action, type Config, type Fx, type GameState } from '@engine/index.ts';
import { useApp } from '../lib/ctx';
import { api, sendAction } from '../lib/api';
import { beep, sfx } from '../lib/sfx';
import { serverNow } from '../lib/clock';
import { TurnTimer } from '../components/TurnTimer';
import { ActivationFx, CardReveal, MyCards } from '../components/CardLayer';
import type { Room, RP } from '../lib/useRoom';
import { Board } from '../components/Board';
import { Board3DView } from '../components/Safe3D';
import { Dice } from '../components/Dice';
import { Modal, TokenIcon } from '../components/ui';
import { TradeModal, TradeSummary } from '../components/Trade';
import { ROOM_OPTIONS } from '../utils/roomList';
import { MusicDock } from '../components/MusicDock';

type Cam = 'cenital' | 'angular';
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
};

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Error');

/** Efectos de cartas activos de un jugador (públicos). */
function Badges({ p }: { p: GameState['players'][number] }) {
  if (!(p.potLeft > 0 || p.rollMod || p.doubleRent)) return null;
  return (
    <span className="mt-0.5 flex flex-wrap gap-1">
      {p.potLeft > 0 && <span className="chip chip-gold !py-0 !text-[10px]" title="Pot of Gold: +25 % en alquileres cobrados"><Coins size={10} />Pot ×{p.potLeft}</span>}
      {p.rollMod && <span className="chip chip-gold !py-0 !text-[10px]">{p.rollMod === 'anti' ? 'Antidado' : 'Paso Doble'}</span>}
      {p.doubleRent && <span className="chip chip-bad !py-0 !text-[10px]" title="Death Note: su próximo alquiler es doble"><Flame size={10} />Alquiler ×2</span>}
    </span>
  );
}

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

  // Escenario 3D, cámara y panel abierto (se recuerdan en este navegador)
  const [scenery, setScenery] = useState(() => { const v = store.get('mc.room3d'); return ROOM_OPTIONS.some((r) => r.id === v) ? v! : matchMedia('(pointer: coarse)').matches ? 'studio' : 'room1'; });
  const chooseRoom = (id: string) => { setScenery(id); store.set('mc.room3d', id); };
  const [follow, setFollow] = useState(() => store.get('mc.follow3d') !== 'off');
  const [cam, setCam] = useState<Cam>('angular');
  const [viewCmd, setViewCmd] = useState<{ preset: Cam; n: number } | null>(null);
  const [focusCmd, setFocusCmd] = useState<{ id: string; n: number } | null>(null);
  const [drawer, setDrawer] = useState<'props' | 'log' | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [forced, setForced] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const nameOf = (id: string | null) => state.players.find((p) => p.id === id)?.name ?? '';

  const run = async (a: Action) => {
    if (busy) return false; setBusy(true); (document.activeElement as HTMLElement | null)?.blur?.();
    try { await sendAction(room.id, a); await reload(); return true; } catch (e) { toast(msg(e), 'err'); beep('error', sound); return false; } finally { setBusy(false); }
  };
  const ok = (a: Action) => !busy && !!me && can(state, a, uid, cfg);

  // Sonidos, revelación de cartas y animaciones: se derivan de CAMBIOS del estado oficial y se procesan una sola vez por `seq`
  // (las actualizaciones repetidas de Realtime/polling o una reconexión no repiten sonidos ni animaciones).
  const rollKey = `${state.turnCount}-${state.doubles}-${state.dice?.join(',') ?? ''}`;
  const seen = useRef<{ seq: number; fx: number; state: GameState }>({ seq: state.seq, fx: state.fx?.id ?? 0, state });
  const [reveal, setReveal] = useState<Extract<Fx, { kind: 'draw' }> | null>(null);
  const [pendingReveal, setPendingReveal] = useState<Extract<Fx, { kind: 'draw' }> | null>(null);
  const [activation, setActivation] = useState<Extract<Fx, { kind: 'use' }> | null>(null);
  const [cardsOpen, setCardsOpen] = useState(false);
  const keyOf = (g: GameState) => `${g.turnCount}-${g.doubles}-${g.dice?.join(',') ?? ''}`;
  useEffect(() => {
    const prevS = seen.current.state; if (state.seq <= seen.current.seq) return;
    const lastFx = seen.current.fx; seen.current = { seq: state.seq, fx: state.fx?.id ?? lastFx, state };
    const rolled = !!state.dice && keyOf(state) !== keyOf(prevS);
    if (rolled) sfx('dice', sound);
    const later = (n: Parameters<typeof sfx>[0], ms = rolled ? 1300 : 0) => setTimeout(() => sfx(n, sound), ms);
    const m0 = prevS.players.find((p) => p.id === uid), m1 = state.players.find((p) => p.id === uid);
    if (m0 && m1 && m0.money !== m1.money) {
      const assets = (g: GameState) => Object.values(g.props).filter((o) => o.owner === uid).reduce((n, o) => n + 1 + o.houses + (o.mortgaged ? 100 : 0), 0);
      const d = m1.money - m0.money;
      later(d > 0 ? (d >= 100 ? 'cash' : 'coins') : assets(prevS) !== assets(state) ? 'spend' : 'loss');
    }
    for (const p of state.players) { const o = prevS.players.find((x) => x.id === p.id); if (o && o.inJail !== p.inJail) later(p.inJail ? 'jailIn' : 'jailOut'); }
    if (prevS.turn !== state.turn && state.players[state.turn].id === uid && state.phase !== 'over') { toast('¡Es tu turno!', 'ok'); later('turn', 400); }
    const fx = state.fx;
    if (fx && fx.id > lastFx) {
      if (fx.kind === 'draw') setPendingReveal(fx);
      else { setActivation(fx); sfx(fx.special, sound); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.seq]);

  // La compra solo se ofrece cuando la ficha ya aterrizó (en 3D); si el 3D no avisa en 9 s, se muestra igual.
  const buyReady = !view3d || settledKey === rollKey || forced === rollKey;
  useEffect(() => {
    if (!(view3d && state.phase === 'buy' && myTurn && !buyReady)) return;
    const t = setTimeout(() => setForced(rollKey), 9000); return () => clearTimeout(t);
  }, [view3d, state.phase, myTurn, buyReady, rollKey]);

  // La carta se revela cuando la ficha ya aterrizó (o a los 9 s como máximo).
  useEffect(() => {
    if (!pendingReveal) return;
    const show = () => { setReveal(pendingReveal); setPendingReveal(null); sfx('chest', sound); setTimeout(() => sfx('reveal', sound), 520); };
    if (!view3d || settledKey === rollKey) { show(); return; }
    const t = setTimeout(show, 9000); return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingReveal, settledKey, rollKey, view3d]);

  // Vencimiento de temporizadores: lo decide el servidor; cualquier jugador conectado avisa cuando la cuenta llega a cero.
  const tickRef = useRef({ at: 0, busy: false });
  useEffect(() => {
    api({ op: 'tick', roomId: room.id }).catch(() => {}); // calibra el reloj con el del servidor
    const iv = setInterval(() => {
      const t = state.timer; if (!t || state.phase === 'over' || document.hidden) return;
      const owner = t.kind === 'auction' ? state.auction?.active[state.auction.idx] === uid : myTurn;
      const wait = 400 + (owner ? 0 : 900 + (uid.charCodeAt(0) % 7) * 250); // el responsable avisa primero; los demás son respaldo
      if (serverNow() < t.deadline + wait || tickRef.current.busy || Date.now() - tickRef.current.at < 2500) return;
      tickRef.current = { at: Date.now(), busy: true };
      api({ op: 'tick', roomId: room.id }).then(() => reload()).catch(() => {}).finally(() => { tickRef.current.busy = false; });
    }, 500);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.timer?.deadline, state.phase, state.seq, myTurn]);

  // resultado de los dados en pantalla
  const firstKey = useRef(rollKey);
  useEffect(() => {
    if (rollKey === firstKey.current || !state.dice) return;
    const [a, b] = state.dice;
    setBanner(b === 0 ? `${cp.name} · Antidado: ${a} → retrocede ${a}` : `${cp.name}: ${a} + ${b} = ${a + b}${a === b ? ' · ¡dobles!' : ''}${state.rollKind === 'double' ? ` · Paso Doble: ${(a + b) * 2} casillas` : ''}`);
    const t = setTimeout(() => setBanner(null), 4500); return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollKey]);

  const bidder = state.auction ? state.auction.active[state.auction.idx] : null;
  const timerMine = state.timer?.kind === 'auction' ? bidder === uid : myTurn;
  const timerWho = state.timer?.kind === 'auction' ? nameOf(bidder) : cp.name;
  const pieces = pieceAssignments(state.players);
  const pieceOf = (id: string) => pieceName(pieces.get(id) ?? '');
  const lastLog = state.log[state.log.length - 1];
  const au = state.auction; const debt = state.debt;
  const myProps = Object.entries(state.props).filter(([, o]) => o.owner === uid).map(([k, o]) => ({ i: +k, o, t: cfg.board[+k] }));
  const hint = state.phase === 'over' ? 'Partida terminada' : !myTurn ? `Turno de ${cp.name}` : state.phase === 'roll' ? (cp.inJail ? 'Estás en la cárcel: saca dobles, paga la fianza o usa tu carta' : 'Lanza los dados') : state.phase === 'buy' ? (buyReady ? '¿Compras esta propiedad?' : 'Avanzando…') : state.phase === 'end' ? 'Construye, hipoteca o termina tu turno' : state.phase === 'debt' ? 'Tienes una deuda pendiente' : '';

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

  const myCards = me?.specials ?? [];
  const buyOpen0 = state.phase === 'buy' && myTurn && buyReady;
  const Btn = ({ a, label, cls = '' }: { a: Action; label: string; cls?: string }) => <button className={`btn ${cls}`} disabled={!ok(a)} onClick={() => run(a)}>{label}</button>;
  // Barra espaciadora = lanzar dados. Solo en tu turno, si el motor permite lanzar, sin repetir al mantenerla y sin ventanas ni formularios.
  const modalOpen = tile !== null || buyOpen0 || !!state.auction || (!!state.trade && state.trade.to === uid) || tradeOpen || leave || cardsOpen || !!reveal || state.phase === 'over';
  const spaceRef = useRef({ go: () => {} });
  spaceRef.current.go = () => { if (!modalOpen && !busy && ok({ type: 'roll' })) void run({ type: 'roll' }); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || document.hidden) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A|SUMMARY)$/.test(t.tagName) || t.closest?.('[role="dialog"]'))) return; // escribiendo, formulario, botón enfocado o ventana
      e.preventDefault(); spaceRef.current.go();
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, []);
  const buyTile = cfg.board[cp.pos];
  const buyOpen = buyOpen0;

  const notices = (
    <>
      {state.trade && state.trade.from === uid && (
        <div className="rounded-lg border-2 p-2 text-sm" style={{ borderColor: 'var(--gold)' }}>
          <div className="mb-1 font-semibold">Oferta enviada a {nameOf(state.trade.to)}, esperando respuesta…</div>
          <TradeSummary t={state.trade} state={state} cfg={cfg} />
          <button className="btn mt-2 !py-1" disabled={busy} onClick={() => run({ type: 'cancelTrade' })}>Cancelar oferta</button>
        </div>
      )}
      {debt && debt.payer === uid && (
        <div className="rounded-lg border-2 p-2 text-sm" style={{ borderColor: 'var(--brand)' }}>
          Debes <b>${debt.amount}</b>{debt.creditor ? ` a ${nameOf(debt.creditor)}` : ' al banco'} y tienes <b>${me?.money}</b>. Vende construcciones o hipoteca propiedades{view3d ? ' en “Propiedades”' : ' abajo'}, o declárate en bancarrota.
          <div className="mt-2 flex gap-2"><Btn a={{ type: 'payDebt' }} label="Pagar deuda" cls="btn-gold" /><Btn a={{ type: 'bankrupt' }} label="Declararme en bancarrota" cls="btn-brand" /></div>
        </div>
      )}
    </>
  );
  const actions = (
    <>
      <button className="btn btn-brand" disabled={!ok({ type: 'roll' })} onClick={() => run({ type: 'roll' })} aria-keyshortcuts="Space" title="Lanzar dados (barra espaciadora)">
        <Dices size={18} />{me?.rollMod === 'anti' ? 'Lanzar (Antidado)' : me?.rollMod === 'double' ? 'Lanzar (Paso Doble)' : 'Lanzar dados'}<kbd className="key">ESPACIO</kbd>
      </button>
      {state.phase === 'buy' && myTurn && buyReady && <><Btn a={{ type: 'buy' }} label={`Comprar $${buyTile.price}`} cls="btn-gold" /><Btn a={{ type: 'decline' }} label={cfg.rules.auctions ? 'Subastar' : 'No comprar'} /></>}
      {cp.inJail && myTurn && state.phase === 'roll' && <><Btn a={{ type: 'payFine' }} label={`Pagar fianza $${cfg.rules.jailFine}`} />{cp.jailCards > 0 && <Btn a={{ type: 'useCard' }} label="Usar carta de salida" />}</>}
      <button className="btn" disabled={busy || !myTurn || !(state.phase === 'roll' || state.phase === 'end') || !!state.trade || state.players.filter((p) => !p.bankrupt).length < 2} onClick={() => setTradeOpen(true)}><Handshake size={17} />Negociar</button>
      <button className="btn" onClick={() => setCardsOpen(true)} aria-label={`Mis cartas (${myCards.length})`}><Layers size={17} />Mis cartas{myCards.length ? <span className="chip chip-gold !py-0">{myCards.length}</span> : null}</button>
      <Btn a={{ type: 'endTurn' }} label="Terminar turno" />
    </>
  );
  const propsList = (
    <>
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
    </>
  );
  const logList = <ol className="max-h-56 space-y-1 overflow-y-auto text-sm">{[...state.log].reverse().slice(0, 40).map((l, k) => <li key={state.log.length - k} className={k === 0 ? 'font-semibold' : 'muted'}>{l}</li>)}</ol>;

  const pickCam = (c: Cam) => { setCam(c); setViewCmd({ preset: c, n: Date.now() }); };
  const toggleFollow = () => { const on = !follow; setFollow(on); store.set('mc.follow3d', on ? 'on' : 'off'); if (on) setFocusCmd({ id: cp.id, n: Date.now() }); };
  const turnActive = state.phase !== 'over';

  const hud3d = (
    <div className="fixed inset-0 overflow-hidden" style={{ background: 'var(--board)' }}>
      <Board3DView state={state} cfg={cfg} rollKey={rollKey} dark={theme === 'dark'} room={scenery} follow={follow} viewCmd={viewCmd} focusCmd={focusCmd}
        onTile={setTile} onSettled={setSettledKey} onFallback={() => setView3d(false)} />

      {/* Arriba: jugadores y controles discretos */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-1.5 p-2">
        <div className="pointer-events-auto flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5">
          <button className="hud-btn" onClick={() => go({ name: 'menu' })} aria-label="Volver al menú">← Menú</button>
          <button className="hud-btn" title="Copiar código" onClick={() => { navigator.clipboard?.writeText(room.code); toast('Código copiado', 'ok'); }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: connected ? 'var(--ok)' : 'var(--brand)' }} />Sala {room.code}{connected ? '' : ' · reconectando…'}
          </button>
          <span className="min-w-0 flex-1" />
          <span className="flex shrink-0 gap-1" role="group" aria-label="Cámara">
            <button className="hud-btn" aria-pressed={cam === 'cenital'} onClick={() => pickCam('cenital')}>Cenital</button>
            <button className="hud-btn" aria-pressed={cam === 'angular'} onClick={() => pickCam('angular')}>Angular</button>
            <button className="hud-btn" aria-pressed={follow} onClick={toggleFollow} title="La cámara acompaña a la ficha mientras avanza">Seguir ficha</button>
          </span>
          <select className="hud-btn" value={scenery} onChange={(e) => chooseRoom(e.target.value)} aria-label="Habitación 3D">
            {ROOM_OPTIONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
          <button className="hud-btn" aria-pressed={drawer === 'props'} onClick={() => setDrawer(drawer === 'props' ? null : 'props')}>Propiedades{myProps.length ? ` (${myProps.length})` : ''}</button>
          <MusicDock />
          <button className="hud-btn" aria-pressed={drawer === 'log'} onClick={() => setDrawer(drawer === 'log' ? null : 'log')}>Historial</button>
          <button className="hud-btn" onClick={() => chooseView(false)} aria-label="Cambiar a vista 2D" title="Cambiar a vista 2D">2D</button>
          <button className="hud-btn" onClick={() => setSound(!sound)} aria-label="Sonido">{sound ? '🔊' : '🔇'}</button>
          <button className="hud-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Tema">{theme === 'dark' ? '☀️' : '🌙'}</button>
        </div>
        <ul className="pointer-events-auto flex w-fit max-w-full gap-1.5 overflow-x-auto pb-1" aria-label="Jugadores">
          {state.players.map((p, idx) => {
            const active = idx === state.turn && !p.bankrupt && turnActive;
            return (
              <li key={p.id} className="shrink-0">
                <button className="hud-card" style={{ outline: active ? '2px solid var(--gold)' : undefined, opacity: p.bankrupt ? 0.45 : 1, background: active ? 'color-mix(in srgb, var(--gold) 28%, var(--panel))' : undefined }}
                  onClick={() => setFocusCmd({ id: p.id, n: Date.now() })} title={`${p.name} · ${pieceOf(p.id)}${p.inJail ? ' · en la cárcel' : ''} · ${Object.values(state.props).filter((o) => o.owner === p.id).length} propiedades`}>
                  <TokenIcon token={p.token} color={p.color} size={26} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 truncate text-xs font-bold" style={{ textDecoration: p.bankrupt ? 'line-through' : undefined }}>
                      {p.name}{p.id === uid && <span className="muted font-medium">(tú)</span>}
                      <span title={online.has(p.id) ? 'Conectado' : 'Desconectado'} className="inline-block h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: online.has(p.id) ? 'var(--ok)' : '#9ca3af' }} />
                    </span>
                    <motion.span key={p.money} initial={{ scale: 1.2 }} animate={{ scale: 1 }} className="block text-xs font-bold">${p.money}{p.inJail ? ' · cárcel' : ''}<span className="muted ml-1 font-medium">· {pieceOf(p.id)}</span></motion.span>
                    <Badges p={p} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Cajones: propiedades e historial */}
      {drawer && (
        <div className="hud-bar absolute bottom-28 right-2 top-24 z-20 w-[min(92vw,380px)] overflow-y-auto p-3 shadow-xl" role="dialog" aria-label={drawer === 'props' ? 'Mis propiedades' : 'Historial'}>
          <div className="mb-2 flex items-center justify-between"><h2 className="display text-lg">{drawer === 'props' ? 'Mis propiedades' : 'Historial'}</h2><button className="hud-btn" onClick={() => setDrawer(null)} aria-label="Cerrar">✕</button></div>
          {drawer === 'props' ? propsList : logList}
          {drawer === 'props' && me && !me.bankrupt && <button className="btn mt-3 !py-1 text-xs" onClick={() => setLeave(true)}>Abandonar partida</button>}
        </div>
      )}

      {/* Abajo: turno y acciones */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2 p-2">
        {banner && <div className="hud-bar pointer-events-none px-4 py-1.5 text-sm font-bold shadow-lg" role="status">{banner}</div>}
        {(state.trade?.from === uid || (debt && debt.payer === uid)) && <div className="hud-bar pointer-events-auto w-full max-w-xl space-y-2 p-2">{notices}</div>}
        <div className="hud-bar pointer-events-auto flex w-full max-w-3xl flex-wrap items-center gap-x-3 gap-y-2 p-2" aria-live="polite">
          <div className="flex min-w-0 flex-1 items-center gap-2" style={{ flexBasis: '11rem' }}>
            <TokenIcon token={cp.token} color={cp.color} size={30} />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-bold">{myTurn ? 'Tu turno' : `Turno de ${cp.name}`}</div>
              <div className="muted truncate text-xs">{myTurn || state.phase === 'over' ? hint : lastLog}</div>
            </div>
          </div>
          {state.timer && state.phase !== 'over' && <TurnTimer timer={state.timer} who={timerWho} mine={timerMine} sound={sound} />}
          {me && <span className="money-pill"><Coins size={14} />{me.money}</span>}
          <div className="hud-actions flex flex-wrap items-center justify-end gap-2">{actions}</div>
        </div>
      </div>
    </div>
  );

  const layout2d = (
    <>
      <header className="flex flex-wrap items-center gap-2 px-3 py-2">
        <button className="btn !px-3 !py-1.5" onClick={() => go({ name: 'menu' })}>← Menú</button>
        <button className="btn !px-3 !py-1.5" title="Copiar código" onClick={() => { navigator.clipboard?.writeText(room.code); toast('Código copiado', 'ok'); }}>Sala {room.code}</button>
        <span className="flex items-center gap-1.5 text-sm font-semibold"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: connected ? 'var(--ok)' : 'var(--brand)' }} />{connected ? 'En línea' : 'Reconectando…'}</span>
        <span className="flex-1" />
        <MusicDock buttonClass="btn !px-3 !py-1.5" />
        <button className="btn !px-3 !py-1.5" onClick={() => chooseView(true)} aria-label="Cambiar a vista 3D" title="Cambiar a vista 3D">3D</button>
        <button className="btn !px-3 !py-1.5" onClick={() => setSound(!sound)} aria-label="Sonido">{sound ? '🔊' : '🔇'}</button>
        <button className="btn !px-3 !py-1.5" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Tema">{theme === 'dark' ? '☀️' : '🌙'}</button>
      </header>

      <div className="grid flex-1 items-start gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="mx-auto flex w-full flex-col gap-3" style={{ maxWidth: 'min(100%, calc(100vh - 150px))' }}>
          <Board state={state} cfg={cfg} onTile={setTile} center={center} />

          <div className="panel flex flex-col gap-2 p-3" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">{hint}</span>
              <span className="flex-1" />
              {state.timer && state.phase !== 'over' && <TurnTimer timer={state.timer} who={timerWho} mine={timerMine} sound={sound} compact />}
              {me && <span className="money-pill"><Coins size={14} />{me.money}</span>}
            </div>
            {notices}
            <div className="flex flex-wrap gap-2">{actions}</div>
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
                    <Badges p={p} />
                    <div className="muted text-xs">{pieceOf(p.id)} · {Object.values(state.props).filter((o) => o.owner === p.id).length} propiedades{p.inJail ? ' · en la cárcel' : ''}{p.jailCards ? ` · ${p.jailCards} carta(s)` : ''}{p.bankrupt ? ' · eliminado' : ''}</div>
                  </div>
                  <motion.span key={p.money} initial={{ scale: 1.25 }} animate={{ scale: 1 }} className="font-bold">${p.money}</motion.span>
                </li>
              ))}
            </ul>
          </div>
          <div className="panel p-3"><h2 className="display mb-2 text-lg">Mis propiedades</h2>{propsList}</div>
          <div className="panel p-3"><h2 className="display mb-2 text-lg">Historial</h2>{logList}</div>
          {me && !me.bankrupt && <button className="btn self-start !py-1.5 text-sm" onClick={() => setLeave(true)}>Abandonar partida</button>}
        </aside>
      </div>
    </>
  );

  return (
    <div className="flex min-h-full flex-col">
      {view3d ? hud3d : layout2d}

      <Modal open={tile !== null} onClose={() => setTile(null)}>{tile !== null && <><TileInfo i={tile} state={state} cfg={cfg} /><button className="btn mt-4 w-full" onClick={() => setTile(null)}>Cerrar</button></>}</Modal>

      <Modal open={buyOpen} title="¿Comprar esta propiedad?">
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
      <MyCards open={cardsOpen} onClose={() => setCardsOpen(false)} state={state} cfg={cfg} uid={uid} busy={busy} onUse={run} />
      <CardReveal fx={reveal} state={state} onClose={() => setReveal(null)} />
      <ActivationFx fx={activation} state={state} />
      <span className="sr-only">{players.length}</span>
    </div>
  );
}
