import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Dices, Layers, Handshake, Coins, Flame, Hammer } from 'lucide-react';
import { actorOf, can, EVENT_CONFIG, netWorth, pieceAssignments, pieceName, type Action, type Config, type Fx, type GameState } from '@engine/index.ts';
import { useApp } from '../lib/ctx';
import { api, sendAction } from '../lib/api';
import { beep, sfx, tileSound, tokenSound, moneySfx, setAmbient, tileKindOf, type SfxName } from '../lib/sfx';
import { PlayerName, AdminJoinBanner, useStaff, staffColor } from '../components/AdminName';
import { ModMenu, useCanModerate } from '../components/ModMenu';
import { roleDef } from '../lib/roles';
import { BuildPanel, buildableGroups } from '../components/BuildPanel';
import { PlayersOverview } from '../components/PlayersOverview';
import { ChatDock } from '../components/ChatDock';
import { Results } from '../components/Results';
import { anchorOf, CountUp, DiceResult, MoneyFloats, type Float } from '../components/Feedback';
import { serverNow } from '../lib/clock';
import { TurnTimer } from '../components/TurnTimer';
import { ActivationFx, CardNotice, CardReveal, MyCards } from '../components/CardLayer';
import type { Room, RP } from '../lib/useRoom';
import { Board } from '../components/Board';
import { Board3DView } from '../components/Safe3D';
import { Dice } from '../components/Dice';
import { Modal, TokenIcon } from '../components/ui';
import { TradeModal, TradeSummary } from '../components/Trade';
import { readScenery } from '../lib/scenery';
import { MusicDock } from '../components/MusicDock';
import { usePublicProfiles } from '../lib/me';
import { parseHue } from '../utils/fx3d';
import { songById, trailById } from '@engine/index.ts';
import { playSong, prepareSong, stopSong } from '../lib/songs/player';
import { getSongMode, getSongVolume, shouldPlaySong } from '../lib/songPrefs';
import type { TokenLook } from '../utils/scene3d';
import { HOP_MS, ROLL_MS, landingMs, planDraw, revealBlocksActions, revealDue, revealMode } from '../lib/reveal';
import { t, errText, tServer, displayName, protectNames } from '../lib/i18n';

type Cam = 'cenital' | 'angular';
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
};

const msg = errText;

/** Efectos de cartas activos de un jugador (públicos). */
const HOP = HOP_MS;
function Badges({ p }: { p: GameState['players'][number] }) {
  const idle = (p.idle ?? 0) > 0 && !p.bankrupt && !p.bot;
  if (!(p.potLeft > 0 || p.rollMod || p.doubleRent || p.bot || p.replaced || p.frozen || p.audit || p.investLeft || p.mirror || p.loan || idle)) return null;
  return (
    <span className="mt-0.5 flex flex-wrap gap-1">
      {p.potLeft > 0 && <span className="chip chip-gold !py-0 !text-[10px]" title={t('Pot of Gold: +25 % en alquileres cobrados')}><Coins size={10} />{t('Pot ×{potLeft}', { potLeft: p.potLeft })}</span>}
      {p.rollMod && <span className="chip chip-gold !py-0 !text-[10px]">{p.rollMod === 'anti' ? t('Antidado') : t('Paso Doble')}</span>}
      {p.bot && <span className="chip !py-0 !text-[10px]" title={t('Jugador automático')}>🤖 {p.replaced ? t('Reemplazo (ausente)') : t('Bot')}</span>}
      {p.frozen && <span className="chip !py-0 !text-[10px]" title={t('Congelado: no cobra ni construye')}>{t('❄ Congelado')}</span>}
      {p.audit && <span className="chip chip-bad !py-0 !text-[10px]" title={t('Auditoría en curso')}>{t('🔍 Auditado')}</span>}
      {!!p.investLeft && <span className="chip chip-gold !py-0 !text-[10px]" title={t('Inversión inteligente activa')}>{t('📈 Inversión ×{investLeft}', { investLeft: p.investLeft })}</span>}
      {p.mirror && <span className="chip !py-0 !text-[10px]" title={t('Espejo: refleja el próximo ataque')}>{t('🪞 Espejo')}</span>}
      {p.loan && <span className="chip chip-bad !py-0 !text-[10px]" title={t('Préstamo del banco pendiente')}>{t('🏦 Deuda ${amount}', { amount: p.loan.amount })}</span>}
      {idle && <span className="chip chip-bad !py-0 !text-[10px]" title={t('Turnos sin actuar: a los 3 se le reemplaza o elimina')}>{t('⏳ Ausente {idle}/3', { idle: p.idle })}</span>}
      {p.doubleRent && <span className="chip chip-bad !py-0 !text-[10px]" title={t('Death Note: su próximo alquiler es doble')}><Flame size={10} />{t('Alquiler ×2')}</span>}
    </span>
  );
}

function TileInfo({ i, state, cfg }: { i: number; state: GameState; cfg: Config }) {
  const tl = cfg.board[i]; const o = state.props[i]; const owner = state.players.find((p) => p.id === o?.owner);
  const rows: [string, string][] = [];
  if (tl.type === 'property') {
    const r = tl.rent!;
    rows.push([t('Alquiler'), `$${r[0]}`], [t('Con grupo completo'), `$${r[0] * 2}`], [t('Con 1 casa'), `$${r[1]}`], [t('Con 2 casas'), `$${r[2]}`], [t('Con 3 casas'), `$${r[3]}`], [t('Con 4 casas'), `$${r[4]}`], [t('Con hotel'), `$${r[5]}`], [t('Costo por casa'), `$${tl.houseCost}`]);
  } else if (tl.type === 'station') tl.rent!.forEach((r, k) => rows.push([k ? t('{n} estaciones', { n: k + 1 }) : t('{n} estación', { n: 1 }), `$${r}`]));
  else if (tl.type === 'utility') tl.rent!.forEach((r, k) => rows.push([k ? t('{n} servicios', { n: k + 1 }) : t('{n} servicio', { n: 1 }), t('{n}× dados', { n: r })]));
  else if (tl.type === 'tax') rows.push([t('Impuesto'), `$${tl.amount}`]);
  if (tl.price) rows.push([t('Precio'), `$${tl.price}`], [t('Hipoteca'), `$${Math.floor(tl.price / 2)}`]);
  if (o && tl.price !== undefined) {
    const sell = Math.floor(((tl.houseCost ?? 0) * o.houses) / 2) + (o.mortgaged ? 0 : Math.floor(tl.price / 2));
    rows.push([t('Ingresos generados'), `$${state.income?.[i] ?? 0}`], [t('Liquidación (vender y/o hipotecar)'), `$${sell}`]);
  }
  return (
    <div>
      <div className="mb-3 overflow-hidden rounded-lg border-2 p-3 text-center" style={{ borderColor: tl.color ?? 'var(--ink)' }}>
        {tl.color && <div className="-mx-3 -mt-3 mb-2 h-6 rounded-t-md" style={{ background: tl.color }} />}
        <div className="display text-lg">{tServer(tl.name)}</div>
      </div>
      <dl className="space-y-1 text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between"><dt className="muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}</dl>
      {tl.price !== undefined && (
        <p className="mt-3 text-sm font-semibold">
          {owner ? t('Dueño: {name}{v}{v2}', { name: displayName(owner.name), v: o!.mortgaged ? ' · ' + t('hipotecada') : '', v2: o!.houses ? ' · ' + (o!.houses === 5 ? t('hotel') : t('{n} casa(s)', { n: o!.houses })) : '' }) : t('Sin dueño')}
        </p>
      )}
    </div>
  );
}

export function Game({ room, players, state, online, connected, reload }: { room: Room; players: RP[]; state: GameState; online: Set<string>; connected: boolean; reload: () => Promise<void> }) {
  const { uid, go, toast, sound, theme, setTheme, setSound, quality, anim, particles, me: account } = useApp();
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
  // El mapa 3D se elige ANTES de iniciar (sala de espera o Ajustes) y aquí solo se lee: dentro de la partida ya no se cambia.
  const [scenery] = useState(readScenery);
  const [follow, setFollow] = useState(() => store.get('mc.follow3d') !== 'off');
  const [cam, setCam] = useState<Cam>('angular');
  const [viewCmd, setViewCmd] = useState<{ preset: Cam; n: number } | null>(null);
  const [focusCmd, setFocusCmd] = useState<{ id?: string; tile?: number; release?: boolean; n: number } | null>(null);
  const [buildAt, setBuildAt] = useState<{ tile: number | null } | null>(null);
  const [playersOpen, setPlayersOpen] = useState(false);
  const [drawer, setDrawer] = useState<'props' | 'log' | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [forced, setForced] = useState<string | null>(null);
  const staff = useStaff(state.players.map((p) => p.id));
  const canMod = useCanModerate();
  // Cosméticos que se ven en el tablero: matiz de la ficha RGB y estela de cada jugador (los de los demás vienen de su perfil público; los bots no tienen)
  const pubs = usePublicProfiles(state.players.map((p) => p.id));
  const looks = useMemo(() => {
    const out: Record<string, TokenLook> = {};
    for (const p of state.players) {
      const eq = p.id === uid ? account?.profile.equipped : pubs[p.id]?.equipped; if (!eq) continue;
      const trail = trailById(eq.trail);
      out[p.id] = { hue: parseHue(eq.pieceHue), trail: trail ? trail.kind : null };
    }
    return out;
  }, [state.players, pubs, uid, account]);
  const effects = useMemo(() => ({ animate: anim !== 0, particles }), [anim, particles]);
  // Canción que cada jugador tiene equipada para cuando tira los dados (los bots no tienen; la de los demás viene de su perfil público)
  const rollSongs = useMemo(() => {
    const out: Record<string, string> = {};
    for (const p of state.players) { const eq = p.id === uid ? account?.profile.equipped : pubs[p.id]?.equipped; const sg = songById(eq?.rollSound); if (sg) out[p.id] = sg.id; }
    return out;
  }, [state.players, pubs, uid, account]);
  const rollSongsRef = useRef(rollSongs); rollSongsRef.current = rollSongs;
  // Las canciones se generan con calma, antes de necesitarlas, para que suenen justo al tirar
  useEffect(() => {
    if (!sound) return; const mode = getSongMode(); if (mode === 'off') return;
    const ids = new Set<string>(); for (const [pid, sid] of Object.entries(rollSongs)) if (mode === 'all' || pid === uid) ids.add(sid);
    ids.forEach((id) => { void prepareSong(id); });
  }, [rollSongs, sound, uid]);
  useEffect(() => { if (!sound) stopSong(); }, [sound]);
  useEffect(() => () => stopSong(0.3), []);
  protectNames(state.players.map((p) => p.name)); // los nombres de las personas no se traducen aunque coincidan con una palabra del diccionario
  const nameOf = (id: string | null) => displayName(state.players.find((p) => p.id === id)?.name ?? '');

  const run = async (a: Action) => {
    if (busy) return false; setBusy(true); (document.activeElement as HTMLElement | null)?.blur?.();
    try { await sendAction(room.id, a); await reload(); return true; } catch (e) { toast(msg(e), 'err'); beep('error', sound); return false; } finally { setBusy(false); }
  };
  // Mientras una carta está por mostrarse (o tapa la pantalla) no se aceptan jugadas: nadie se adelanta a la carta ni la recibe encima de su tirada.
  const ok = (a: Action) => !busy && !revealBlocksActions(!!pendingReveal, reveal?.mode ?? null) && !!me && can(state, a, uid, cfg);

  // Sonidos, revelación de cartas y animaciones: se derivan de CAMBIOS del estado oficial y se procesan una sola vez por `seq`
  // (las actualizaciones repetidas de Realtime/polling o una reconexión no repiten sonidos ni animaciones).
  const rollKey = `${state.turnCount}-${state.doubles}-${state.dice?.join(',') ?? ''}`;
  const seen = useRef<{ seq: number; fx: number; state: GameState }>({ seq: state.seq, fx: state.fx?.id ?? 0, state });
  type DrawFx = Extract<Fx, { kind: 'draw' }>;
  const [reveal, setReveal] = useState<{ fx: DrawFx; mode: 'full' | 'compact' } | null>(null);
  const [pendingReveal, setPendingReveal] = useState<{ fx: DrawFx; key: string; live: boolean; dueAt: number } | null>(null);
  const revealRef = useRef(reveal); revealRef.current = reveal;
  // Dinero que aún se muestra con el valor anterior hasta que se revela la carta que lo cambió (los números del panel y los flotantes se mueven con la carta)
  const [moneyHold, setMoneyHold] = useState<Record<string, number> | null>(null);
  // En el primer dibujo del estado nuevo (antes de que el efecto lo registre) ya se retiene el dinero de una carta en vivo: así no hay ni un destello del valor nuevo.
  const incomingHold = (() => {
    const prev = seen.current; const f = state.fx;
    if (state.seq <= prev.seq || f?.kind !== 'draw' || f.id <= prev.fx) return null;
    if (!(f.player === state.players[state.turn]?.id && state.turnCount === prev.state.turnCount)) return null;
    const hold: Record<string, number> = {};
    for (const p1 of state.players) { const p0 = prev.state.players.find((x) => x.id === p1.id); if (p0 && p0.money !== p1.money) hold[p1.id] = p0.money; }
    return hold;
  })();
  const shownMoney = (p: { id: string; money: number }) => (moneyHold ?? incomingHold)?.[p.id] ?? p.money;
  const [activation, setActivation] = useState<Extract<Fx, { kind: 'use' }> | null>(null);
  const [cardsOpen, setCardsOpen] = useState(false);
  const keyOf = (g: GameState) => `${g.turnCount}-${g.doubles}-${g.dice?.join(',') ?? ''}`;
  const [floats, setFloats] = useState<Float[]>([]);
  const [shake, setShake] = useState<Record<string, number>>({});
  const [counterOpen, setCounterOpen] = useState(false);
  const heldFx = useRef<(() => void) | null>(null);
  const [eventFx, setEventFx] = useState<string | null>(null);
  const colors = useMemo(() => [...new Set(cfg.board.flatMap((tl) => (tl.type === 'property' && tl.color ? [tl.color] : [])))], [cfg]);
  const colorIdx = (c?: string) => Math.max(0, colors.indexOf(c ?? ''));
  useEffect(() => {
    const prevS = seen.current.state; if (state.seq <= seen.current.seq) return;
    const lastFx = seen.current.fx; seen.current = { seq: state.seq, fx: state.fx?.id ?? lastFx, state };
    const rolled = !!state.dice && keyOf(state) !== keyOf(prevS);
    if (rolled) {
      sfx('dice', sound);
      // al tirar suena la canción que tiene equipada quien tira (si este dispositivo la quiere oír)
      const roller = state.players[state.turn]; const song = roller ? rollSongsRef.current[roller.id] : undefined;
      if (song && roller && shouldPlaySong(getSongMode(), sound, roller.id, uid)) void playSong(song, getSongVolume());
    }
    const later = (n: SfxName, ms = rolled ? ROLL_MS : 0, opt?: { i?: number }) => setTimeout(() => sfx(n, sound, opt), ms);
    // ¿Salió una carta nueva? "En vivo" = la sacó el jugador en turno en ESTA jugada; si no, llegó tarde (actualización perdida o reconexión).
    const dfx = state.fx?.kind === 'draw' && state.fx.id > lastFx ? state.fx : null;
    const plan = dfx ? planDraw({ fxPlayer: dfx.player, mover: state.players[state.turn]?.id, turnsAgo: state.turnCount - prevS.turnCount, rolled, steps: state.move?.steps ?? 0, view3d }) : null;
    const landMs = landingMs(rolled, state.move?.steps ?? 0, view3d);
    // ── dinero: números flotantes (todos los jugadores) + sonido según el monto (el mío). Una vez por `seq`: sin duplicados por Realtime/polling.
    const newFloats: Float[] = []; const shk: Record<string, number> = {}; const heldSfx: (() => void)[] = []; // sonidos de dinero que esperan a que se revele la carta
    const assetsOf = (g: GameState, id: string) => Object.values(g.props).filter((o) => o.owner === id).reduce((n, o) => n + 1 + o.houses + (o.mortgaged ? 100 : 0), 0);
    for (const p1 of state.players) {
      const p0 = prevS.players.find((x) => x.id === p1.id); if (!p0 || p0.money === p1.money) continue;
      const d = p1.money - p0.money; const a = anchorOf(p1.id);
      newFloats.push({ key: `${state.seq}-${p1.id}`, pid: p1.id, delta: d, x: a.x, y: a.y }); if (d < 0) shk[p1.id] = state.seq;
      if (p1.id === uid) { const bought = assetsOf(state, uid) !== assetsOf(prevS, uid); if (!(d < 0 && bought)) { const sn: SfxName = d > 0 ? 'cash' : 'loss'; const opt = { i: Math.min(1, Math.max(0, (Math.log10(Math.max(10, Math.abs(d))) - 1.3) / 2.2)) }; if (plan?.live) heldSfx.push(() => sfx(sn, sound, opt)); else later(sn, rolled ? ROLL_MS : 0, opt); } }
    }
    if (newFloats.length) {
      const show = () => { setFloats((f) => [...f, ...newFloats]); const keys = newFloats.map((f) => f.key); setTimeout(() => setFloats((f) => f.filter((x) => !keys.includes(x.key))), 1700); };
      if (plan?.live) { // el dinero de la carta (flotantes y números del panel) se muestra cuando la carta se revela
        const hold: Record<string, number> = {}; for (const p1 of state.players) { const p0 = prevS.players.find((x) => x.id === p1.id); if (p0 && p0.money !== p1.money) hold[p1.id] = p0.money; }
        const release = () => { show(); setMoneyHold(null); heldSfx.forEach((f) => f()); };
        heldFx.current = release; setMoneyHold(hold);
        setTimeout(() => { if (heldFx.current === release) { heldFx.current = null; release(); } }, plan.waitMs + 3500); // por si la carta no llegara a mostrarse
      } else if (landMs) setTimeout(show, landMs); else show();
    }
    const doShake = () => { if (Object.keys(shk).length) { setShake((v) => ({ ...v, ...shk })); setTimeout(() => setShake((v) => { const n = { ...v }; for (const k of Object.keys(shk)) if (n[k] === shk[k]) delete n[k]; return n; }), 600); } };
    if (plan?.live && newFloats.length) heldSfx.push(doShake); else doShake();
    // ── construcciones, compras, cárcel, bancarrota, dobles, salida, tratos, subasta, final
    for (const [k, o] of Object.entries(state.props)) {
      const o0 = prevS.props[+k];
      if (o.houses > (o0?.houses ?? 0)) later(o.houses === 5 ? 'hotel' : 'build', 500);
      else if (!o0 && o.owner) later('buy', rolled ? ROLL_MS : 0);
    }
    for (const p of state.players) {
      const o = prevS.players.find((x) => x.id === p.id); if (!o) continue;
      if (o.inJail !== p.inJail) later(p.inJail ? 'jailIn' : 'jailOut');
      if (!o.bankrupt && p.bankrupt) later('bankrupt', 300);
      if (state.move && state.move.n !== (prevS.move?.n ?? 0) && state.move.pl === p.id && state.move.dir === 1 && p.pos < o.pos && !p.inJail) later('passGo', ROLL_MS + Math.min(1500, state.move.steps * HOP));
    }
    if (rolled && state.dice && state.dice[0] === state.dice[1] && state.dice[1] !== 0) later('doubles', ROLL_MS + 200);
    if (prevS.trade && !state.trade) later(state.players.some((p) => (p.st?.trades ?? 0) > (prevS.players.find((x) => x.id === p.id)?.st?.trades ?? 0)) ? 'tradeOk' : 'tradeNo', 0);
    if (!prevS.auction && state.auction) later('gavel', 300); if (prevS.auction && !state.auction) { later('gavel', 100); later('gavel', 400); }
    if (prevS.phase !== 'over' && state.phase === 'over') later('win', 1500);
    // ── sonido de la ficha (según su modelo 3D) y de la casilla de destino, al aterrizar
    const mv = state.move;
    if (mv && mv.n !== (prevS.move?.n ?? 0)) {
      const mover = state.players.find((p) => p.id === mv.pl); const delay = mv.steps >= 99 ? 200 : Math.min(6000, (rolled ? ROLL_MS - 100 : 150) + mv.steps * HOP);
      const piece = mover ? pieceAssignments(state.players).get(mover.id) : undefined;
      if (piece && mv.steps < 99) setTimeout(() => tokenSound(piece, mv.steps, sound), rolled ? ROLL_MS - 150 : 100);
      if (mover && !mover.inJail) {
        const tl = cfg.board[mover.pos]; const lv = state.props[mover.pos]?.houses ?? 0;
        if (tl.type !== 'chest' && tl.type !== 'chance') setTimeout(() => tileSound(tileKindOf(tl, colorIdx), mover.pos, lv, sound), delay);
      }
    }
    if (prevS.turn !== state.turn && state.players[state.turn].id === uid && state.phase !== 'over') { later('turn', 400); } // aviso solo con sonido: sin mensajes flotantes
    const fx = state.fx;
    if (fx && fx.id > lastFx) {
      if (fx.kind === 'draw') { if (plan?.show) setPendingReveal({ fx, key: keyOf(state), live: plan.live, dueAt: Date.now() + plan.waitMs }); }
      else if (fx.kind === 'event') { setEventFx(t(EVENT_CONFIG[fx.event].name) + ': ' + t(EVENT_CONFIG[fx.event].text)); later('event', 200); setTimeout(() => setEventFx(null), 5000); }
      else { setActivation(fx); sfx(fx.special, sound); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.seq]);
  useEffect(() => { setAmbient(scenery, sound); return () => setAmbient(null, false); }, [scenery, sound]);

  // La compra solo se ofrece cuando la ficha ya aterrizó (en 3D); si el 3D no avisa en 9 s, se muestra igual.
  const buyReady = !view3d || settledKey === rollKey || forced === rollKey;
  useEffect(() => {
    if (!(view3d && state.phase === 'buy' && myTurn && !buyReady)) return;
    const tl = setTimeout(() => setForced(rollKey), 4000); return () => clearTimeout(tl);
  }, [view3d, state.phase, myTurn, buyReady, rollKey]);

  // La carta se revela cuando la ficha DE ESA TIRADA ya aterrizó (3D) o a más tardar al vencer su plazo (fijo: otros cambios no lo reinician).
  // Mientras está pendiente nadie puede jugar (ver `ok`), así que la carta siempre sale ANTES de la siguiente tirada. Si aun así ya empezó otra
  // tirada (jugó un bot o un rival más rápido que esta pantalla), la carta no se pone encima: sale como aviso breve con el nombre de quien la sacó.
  useEffect(() => {
    if (!pendingReveal) return;
    const p = pendingReveal;
    const show = () => {
      const r = p.fx;
      const mode = revealMode({ live: p.live, sameRoll: rollKey === p.key, otherShowing: revealRef.current?.mode === 'full' });
      setPendingReveal(null); setReveal({ fx: r, mode });
      if (mode === 'compact') { sfx('reveal', sound); setTimeout(() => { const f = heldFx.current; heldFx.current = null; f?.(); }, 300); return; }
      if (r.deck === 'chance') sfx('shuffle', sound); else setTimeout(() => sfx('chest', sound), 350);
      setTimeout(() => { sfx('reveal', sound); if (r.special) setTimeout(() => sfx(r.special!, sound), 150); }, 850);
    };
    const args = { sameRoll: rollKey === p.key, live: p.live, view3d, settled: settledKey === p.key, dueAt: p.dueAt };
    if (revealDue({ ...args, now: Date.now() })) { show(); return; }
    const tl = setTimeout(show, Math.max(0, p.dueAt - Date.now())); return () => clearTimeout(tl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingReveal, settledKey, rollKey, view3d]);

  // Si el turno pasó a este jugador mientras aún ve la carta de otro a pantalla completa, la carta pasa a aviso breve: nadie espera para tirar.
  useEffect(() => { if (reveal?.mode === 'full' && myTurn && reveal.fx.player !== uid) setReveal({ fx: reveal.fx, mode: 'compact' }); }, [reveal, myTurn, uid]);

  // Vencimiento de temporizadores: lo decide el servidor; cualquier jugador conectado avisa cuando la cuenta llega a cero.
  // Una sola llamada `tick` encadena los turnos de los bots a su ritmo (el servidor espera hasta ~20 s), así que un bot no necesita una llamada por jugada.
  // Si falla, se reintenta con espera creciente y se avisa tras varios fallos seguidos (antes el error se descartaba en silencio y la partida parecía congelada).
  const tickRef = useRef({ next: 0, busy: false, fails: 0, warned: false });
  const runTick = () => {
    const tr = tickRef.current; if (tr.busy) return; tr.busy = true;
    api({ op: 'tick', roomId: room.id }).then(() => { tr.fails = 0; tr.warned = false; tr.next = Date.now() + 1200; return reload(); }).catch((e) => {
      tr.fails++; tr.next = Date.now() + Math.min(20000, 2500 * 2 ** Math.min(tr.fails, 3)); // 5 s → 10 s → 20 s
      console.warn('tick falló', tr.fails, msg(e));
      if (/Operaci[oó]n desconocida/i.test(msg(e))) { if (!tr.warned) { tr.warned = true; toast(t('El servidor no tiene el temporizador: redespliega la Edge Function (npx supabase functions deploy api --no-verify-jwt).'), 'err'); } }
      else if (tr.fails >= 3 && !tr.warned) { tr.warned = true; toast(t('No se pudo avanzar el turno automático ({e}). Se seguirá intentando.', { e: msg(e) }), 'err'); }
    }).finally(() => { tr.busy = false; });
  };
  useEffect(() => { runTick(); /* al entrar: calibra el reloj con el del servidor y adelanta lo que ya hubiera vencido */ }, [room.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const iv = setInterval(() => {
      const tl = state.timer; if (!tl || state.phase === 'over') return;
      const tr = tickRef.current; if (tr.busy || Date.now() < tr.next) return;
      const owner = tl.kind === 'auction' ? state.auction?.active[state.auction.idx] === uid : myTurn;
      // Responsable de avisar: la persona a la que le toca; si el turno es de un bot, quien tenga el menor id entre los conectados (así no avisan todos a la vez).
      const botTurn = !!state.players.find((p) => p.id === actorOf(state))?.bot;
      const leader = botTurn && [...online].filter((id) => players.some((p) => p.user_id === id)).sort()[0] === uid;
      const wait = 400 + (owner || leader ? 0 : 900 + (uid.charCodeAt(0) % 7) * 250); // el responsable avisa primero; los demás son respaldo
      if (serverNow() < tl.deadline + wait) return;
      if (document.hidden && Date.now() - tr.next < 6000) return; // en segundo plano se avisa con menos frecuencia
      runTick();
    }, 500);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.timer?.deadline, state.phase, state.seq, myTurn, online]);

  useEffect(() => { // diagnóstico: una partida con tiempos configurados debe traer temporizador del servidor
    if (state.phase === 'over' || state.timer || !(cfg.rules.rollSeconds > 0 || cfg.rules.manageSeconds > 0)) return;
    const tl = setTimeout(() => toast(t('Esta partida no tiene temporizador del servidor (se creó con una versión anterior o falta redesplegar la Edge Function).'), 'err'), 3000); return () => clearTimeout(tl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!state.timer, state.phase]);
  const bidder = state.auction ? state.auction.active[state.auction.idx] : null;
  const timerMine = state.timer?.kind === 'auction' ? bidder === uid : myTurn;
  const timerWho = state.timer?.kind === 'auction' ? nameOf(bidder) : displayName(cp.name);
  const pieces = pieceAssignments(state.players);
  const pieceOf = (id: string) => t(pieceName(pieces.get(id) ?? ''));
  const lastLog = state.log[state.log.length - 1];
  const au = state.auction; const debt = state.debt;
  const buildGroups = buildableGroups(state, cfg, uid);
  const myProps = Object.entries(state.props).filter(([, o]) => o.owner === uid).map(([k, o]) => ({ i: +k, o, t: cfg.board[+k] }));

  const center = (
    <>
      <div className="display text-center" style={{ fontSize: '3.4cqw', lineHeight: 1 }}>TOÑOPOLY</div>
      <Dice dice={state.dice} rollKey={rollKey} />
      <div className="flex items-center gap-[1cqw]" style={{ fontSize: '1.9cqw' }}>
        <TokenIcon token={cp.token} color={cp.color} size="4cqw" fs="2.4cqw" />
        <span className="sr-only">{myTurn ? t('Tu turno') : t('Turno de {name}', { name: displayName(cp.name) })}</span>
      </div>
      <div className="muted max-w-[85%] text-center font-medium" style={{ fontSize: '1.6cqw' }}>{lastLog ? tServer(lastLog) : lastLog}</div>
    </>
  );

  const myCards = me?.specials ?? [];
  const buyOpen0 = state.phase === 'buy' && myTurn && buyReady;
  const Btn = ({ a, label, cls = '' }: { a: Action; label: string; cls?: string }) => <button className={`btn ${cls}`} disabled={!ok(a)} onClick={() => run(a)}>{label}</button>;
  // Barra espaciadora = lanzar dados. Solo en tu turno, si el motor permite lanzar, sin repetir al mantenerla y sin ventanas ni formularios.
  const modalOpen = tile !== null || buyOpen0 || !!state.auction || (!!state.trade && state.trade.to === uid) || tradeOpen || leave || cardsOpen || reveal?.mode === 'full' || state.phase === 'over';
  const spaceRef = useRef({ go: () => {} });
  spaceRef.current.go = () => { if (!modalOpen && !busy && ok({ type: 'roll' })) void run({ type: 'roll' }); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || document.hidden) return;
      const tl = e.target as HTMLElement | null;
      if (tl && (tl.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A|SUMMARY)$/.test(tl.tagName) || tl.closest?.('[role="dialog"]'))) return; // escribiendo, formulario, botón enfocado o ventana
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
          <div className="mb-1 font-semibold">{t('Oferta enviada a {nameOf}, esperando respuesta…', { nameOf: nameOf(state.trade.to) })}</div>
          <TradeSummary t={state.trade} state={state} cfg={cfg} />
          <button className="btn mt-2 !py-1" disabled={busy} onClick={() => run({ type: 'cancelTrade' })}>{t('Cancelar oferta')}</button>
        </div>
      )}
      {debt && debt.payer === uid && (
        <div className="rounded-lg border-2 p-2 text-sm" style={{ borderColor: 'var(--brand)' }}>{t('Debes')}{' '}<b>${debt.amount}</b>{debt.creditor ? t(' a {name}', { name: nameOf(debt.creditor) }) : t(' al banco')}{' '}{t('y tienes')}{' '}<b>${me?.money}</b>{view3d ? t('. Vende construcciones o hipoteca propiedades en “Propiedades”, o declárate en bancarrota.') : t('. Vende construcciones o hipoteca propiedades abajo, o declárate en bancarrota.')}<div className="mt-2 flex gap-2"><Btn a={{ type: 'payDebt' }} label={t('Pagar deuda')} cls="btn-gold" /><Btn a={{ type: 'bankrupt' }} label={t('Declararme en bancarrota')} cls="btn-brand" /></div>
        </div>
      )}
    </>
  );
  const actions = (
    <>
      <button className="btn btn-brand" disabled={!ok({ type: 'roll' })} onClick={() => run({ type: 'roll' })} aria-keyshortcuts="Space" title={t('Lanzar dados (barra espaciadora)')}>
        <Dices size={18} />{me?.rollMod === 'anti' ? t('Lanzar (Antidado)') : me?.rollMod === 'double' ? t('Lanzar (Paso Doble)') : t('Lanzar dados')}<kbd className="key">{t('ESPACIO')}</kbd>
      </button>
      {state.phase === 'buy' && myTurn && buyReady && <><Btn a={{ type: 'buy' }} label={t('Comprar ${price}', { price: buyTile.price })} cls="btn-gold" /><Btn a={{ type: 'decline' }} label={cfg.rules.auctions ? t('Subastar') : t('No comprar')} /></>}
      {myTurn && (state.phase === 'roll' || state.phase === 'end') && buildableGroups(state, cfg, uid).length > 0 && <button className="btn" onClick={() => setBuildAt(buildAt ? null : { tile: null })} aria-pressed={!!buildAt}><Hammer size={17} />{t('Construir')}</button>}
      <button className="btn" disabled={busy || !myTurn || !(state.phase === 'roll' || state.phase === 'end') || !!state.trade || state.players.filter((p) => !p.bankrupt).length < 2} onClick={() => setTradeOpen(true)}><Handshake size={17} />{t('Negociar')}</button>
      <button className="btn" onClick={() => setCardsOpen(true)} aria-label={t('Mis cartas ({n})', { n: myCards.length })}><Layers size={17} />{t('Mis cartas')}{myCards.length ? <span className="chip chip-gold !py-0">{myCards.length}</span> : null}</button>
      <Btn a={{ type: 'endTurn' }} label={t('Terminar turno')} />
    </>
  );
  useEffect(() => { if (buildAt && (!myTurn || state.phase === 'over')) setBuildAt(null); }, [buildAt, myTurn, state.phase]);
  const focusTile = (i: number | null) => { if (view3d) setFocusCmd(i === null ? { release: true, n: Date.now() } : { tile: i, n: Date.now() }); };
  const buildPanel = buildAt && me && !me.bankrupt ? (
    <BuildPanel state={state} cfg={cfg} uid={uid} startTile={buildAt.tile} canBuild={(i) => ok({ type: 'build', tile: i })} canSell={(i) => ok({ type: 'sell', tile: i })}
      onBuild={(i) => run({ type: 'build', tile: i })} onSell={(i) => run({ type: 'sell', tile: i })} onFocus={focusTile} onClose={() => setBuildAt(null)} />
  ) : null;
  const jailBox = cp.inJail && myTurn && state.phase === 'roll' ? (
    <div className="pointer-events-auto w-full max-w-xl rounded-2xl border-4 p-3 text-center shadow-2xl" style={{ borderColor: 'var(--brand)', background: 'color-mix(in srgb, var(--panel) 94%, var(--brand))' }} role="alert">
      <div className="display text-2xl leading-none">{t('🔒 ¡Estás en la cárcel!')}</div>
      <p className="mt-1 text-sm font-semibold">{t('Intento {v} de {maxJailTurns}. {v2}', { v: cp.jailTurns + 1, maxJailTurns: cfg.rules.maxJailTurns, v2: cp.jailTurns + 1 >= cfg.rules.maxJailTurns ? t('Si no sacas dobles, pagas la fianza y sales obligado.') : t('Saca dobles o elige cómo salir.') })}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <button className="btn !py-3 text-base font-extrabold" disabled={!ok({ type: 'roll' })} onClick={() => run({ type: 'roll' })}><Dices size={20} />{t('Tirar dados')}</button>
        <button className="btn btn-gold !py-3 text-base font-extrabold" disabled={!ok({ type: 'payFine' })} onClick={() => run({ type: 'payFine' })}>{t('Pagar ${jailFine}', { jailFine: cfg.rules.jailFine })}</button>
        <button className="btn btn-brand !py-3 text-base font-extrabold" disabled={!ok({ type: 'useCard' })} onClick={() => run({ type: 'useCard' })}>{t('Usar carta{v}', { v: cp.jailCards ? ` (${cp.jailCards})` : '' })}</button>
      </div>
    </div>
  ) : null;
  const propsList = (
    <>
      {myProps.length === 0 && <p className="muted text-sm">{t('Aún no tienes propiedades. Compra una al caer en ella.')}</p>}
      <ul className="space-y-1.5">
        {myProps.map(({ i, o, t: tl }) => (
          <li key={i} className="flex flex-wrap items-center gap-1.5 text-sm">
            <span className="h-4 w-4 shrink-0 rounded-sm ring-1 ring-black/30" style={{ background: tl.color ?? 'var(--muted)' }} />
            <button className="min-w-0 flex-1 truncate text-left font-semibold underline-offset-2 hover:underline" onClick={() => setTile(i)}>{tServer(tl.name)}</button>
            <span className="muted text-xs">{o.mortgaged ? 'hipotecada' : o.houses === 5 ? 'hotel' : o.houses ? `${o.houses}🏠` : ''}</span>
            {tl.type === 'property' && buildGroups.some((g) => g.includes(i)) && <button className="btn !px-2 !py-0.5 text-xs" onClick={() => { setDrawer(null); setBuildAt({ tile: i }); }} aria-label={t('Construir en {name}', { name: tServer(tl.name) })}><Hammer size={12} />{t('Construir')}</button>}
            {tl.type === 'property' && o.houses > 0 && <button className="btn !px-2 !py-0.5 text-xs" disabled={!ok({ type: 'sell', tile: i })} onClick={() => run({ type: 'sell', tile: i })} aria-label={t('Vender casa en {name}', { name: tServer(tl.name) })}>{t('Vender casa')}</button>}
            {cfg.rules.mortgages && (o.mortgaged
              ? <button className="btn !px-2 !py-0.5 text-xs" disabled={!ok({ type: 'unmortgage', tile: i })} onClick={() => run({ type: 'unmortgage', tile: i })}>{t('Deshipotecar')}</button>
              : <button className="btn !px-2 !py-0.5 text-xs" disabled={!ok({ type: 'mortgage', tile: i })} onClick={() => run({ type: 'mortgage', tile: i })}>{t('Hipotecar')}</button>)}
          </li>
        ))}
      </ul>
    </>
  );
  const logList = <ol className="max-h-56 space-y-1 overflow-y-auto text-sm">{[...state.log].reverse().slice(0, 40).map((l, k) => <li key={state.log.length - k} className={k === 0 ? 'font-semibold' : 'muted'}>{tServer(l)}</li>)}</ol>;

  const pickCam = (c: Cam) => { setCam(c); setViewCmd({ preset: c, n: Date.now() }); };
  const toggleFollow = () => { const on = !follow; setFollow(on); store.set('mc.follow3d', on ? 'on' : 'off'); if (on) setFocusCmd({ id: cp.id, n: Date.now() }); };
  const turnActive = state.phase !== 'over';

  const hud3d = (
    <div className="fixed inset-0 overflow-hidden" style={{ background: 'var(--board)' }}>
      <Board3DView state={state} cfg={cfg} rollKey={rollKey} dark={theme === 'dark'} room={scenery} follow={follow} quality={quality} glows={state.players.flatMap((p) => { const d = roleDef(staff(p.id).role); return d?.glow ? [`${p.id}|${staffColor(staff(p.id).color, d)}`] : []; })} looks={looks} effects={effects} viewCmd={viewCmd} focusCmd={focusCmd}
        onTile={setTile} onSettled={setSettledKey} onFallback={() => setView3d(false)} />

      {/* Arriba: jugadores y controles discretos */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-1.5 p-2">
        <div className="pointer-events-auto flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5">
          <button className="hud-btn" onClick={() => go({ name: 'menu' })} aria-label={t('Volver al menú')}>{t('← Menú')}</button>
          <button className="hud-btn" title={t('Copiar código')} onClick={() => { navigator.clipboard?.writeText(room.code); toast(t('Código copiado'), 'ok'); }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: connected ? 'var(--ok)' : 'var(--brand)' }} />{connected ? t('Sala {code}', { code: room.code }) : t('Sala {code} · reconectando…', { code: room.code })}</button>
          {state.event && <span className="chip chip-gold shrink-0" title={t(EVENT_CONFIG[state.event.kind].text)}>{t('⚡ {name} · hasta la ronda {until}', { name: t(EVENT_CONFIG[state.event.kind].name), until: state.event.until })}</span>}
          {me?.bankrupt && state.phase !== 'over' && <span className="chip shrink-0">{t('👁 Modo espectador')}</span>}
          <span className="min-w-0 flex-1" />
          <span className="flex shrink-0 gap-1" role="group" aria-label={t('Cámara')}>
            <button className="hud-btn" aria-pressed={cam === 'cenital'} onClick={() => pickCam('cenital')}>{t('Cenital')}</button>
            <button className="hud-btn" aria-pressed={cam === 'angular'} onClick={() => pickCam('angular')}>{t('Angular')}</button>
            <button className="hud-btn" aria-pressed={follow} onClick={toggleFollow} title={t('La cámara acompaña a la ficha mientras avanza')}>{t('Seguir ficha')}</button>
          </span>
          <button className="hud-btn" onClick={() => setPlayersOpen(true)}>{t('Jugadores')}</button>
          <button className="hud-btn" aria-pressed={drawer === 'props'} onClick={() => setDrawer(drawer === 'props' ? null : 'props')}>{t('Propiedades{v}', { v: myProps.length ? ` (${myProps.length})` : '' })}</button>
          <MusicDock />
          <button className="hud-btn" aria-pressed={drawer === 'log'} onClick={() => setDrawer(drawer === 'log' ? null : 'log')}>{t('Historial')}</button>
          <button className="hud-btn" onClick={() => chooseView(false)} aria-label={t('Cambiar a vista 2D')} title={t('Cambiar a vista 2D')}>2D</button>
          <button className="hud-btn" onClick={() => setSound(!sound)} aria-label={t('Sonido')}>{sound ? '🔊' : '🔇'}</button>
          <button className="hud-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t('Tema')}>{theme === 'dark' ? '☀️' : '🌙'}</button>
        </div>
        <ul className="pointer-events-auto flex w-fit max-w-full gap-1.5 overflow-x-auto pb-1" aria-label={t('Jugadores')}>
          {state.players.map((p, idx) => {
            const active = idx === state.turn && !p.bankrupt && turnActive;
            return (
              <li key={p.id} className="shrink-0">
                <button className={`hud-card ${p.id in shake ? 'shake' : ''}`} data-pl={p.id} style={{ outline: active ? '2px solid var(--gold)' : undefined, opacity: p.bankrupt ? 0.45 : 1, background: active ? 'color-mix(in srgb, var(--gold) 28%, var(--panel))' : undefined }}
                  onClick={() => setFocusCmd({ id: p.id, n: Date.now() })} title={`${displayName(p.name)} · ${pieceOf(p.id)}${p.inJail ? ' · ' + t('en la cárcel') : ''} · ${t('{n} propiedades', { n: Object.values(state.props).filter((o) => o.owner === p.id).length })}`}>
                  <TokenIcon token={p.token} color={p.color} size={26} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 truncate text-xs font-bold" style={{ textDecoration: p.bankrupt ? 'line-through' : undefined }}>
                      <PlayerName name={p.name} staff={staff(p.id)} />{p.id === uid && <span className="muted font-medium">{t('(tú)')}</span>}
                      <span title={online.has(p.id) ? t('Conectado') : t('Desconectado')} className="inline-block h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: online.has(p.id) ? 'var(--ok)' : '#9ca3af' }} />
                    </span>
                    <span className="block text-xs font-bold">$<CountUp value={shownMoney(p)} />{p.inJail ? t(' · cárcel') : ''}<span className="muted ml-1 font-medium">· {pieceOf(p.id)}</span></span>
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
        <div className="hud-bar absolute bottom-28 right-2 top-24 z-20 w-[min(92vw,380px)] overflow-y-auto p-3 shadow-xl" role="dialog" aria-label={drawer === 'props' ? t('Mis propiedades') : t('Historial')}>
          <div className="mb-2 flex items-center justify-between"><h2 className="display text-lg">{drawer === 'props' ? t('Mis propiedades') : t('Historial')}</h2><button className="hud-btn" onClick={() => setDrawer(null)} aria-label={t('Cerrar')}>✕</button></div>
          {drawer === 'props' ? propsList : logList}
          {drawer === 'props' && me && !me.bankrupt && <button className="btn mt-3 !py-1 text-xs" onClick={() => setLeave(true)}>{t('Abandonar partida')}</button>}
        </div>
      )}

      {/* Abajo: turno y acciones */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2 p-2">
        {jailBox}
        {buildPanel}
        {(state.trade?.from === uid || (debt && debt.payer === uid)) && <div className="hud-bar pointer-events-auto w-full max-w-xl space-y-2 p-2">{notices}</div>}
        <div className="hud-bar pointer-events-auto flex w-full max-w-3xl flex-wrap items-center gap-x-3 gap-y-2 p-2" aria-live="polite">
          <div className="flex min-w-0 flex-1 items-center gap-2" style={{ flexBasis: '11rem' }}>
            <TokenIcon token={cp.token} color={cp.color} size={30} />
            <span className="sr-only">{state.phase === 'over' ? t('Partida terminada') : myTurn ? t('Tu turno') : t('Turno de {name}', { name: displayName(cp.name) })}</span>
          </div>
          {state.timer && state.phase !== 'over' && <TurnTimer timer={state.timer} who={timerWho} mine={timerMine} sound={sound} />}
          {me && <span className={`money-pill ${me.id in shake ? 'shake' : ''}`}><Coins size={14} /><CountUp value={shownMoney(me)} /></span>}
          <div className="hud-actions flex flex-wrap items-center justify-end gap-2">{actions}</div>
        </div>
      </div>
    </div>
  );

  const layout2d = (
    <>
      <header className="flex flex-wrap items-center gap-2 px-3 py-2">
        <button className="btn !px-3 !py-1.5" onClick={() => go({ name: 'menu' })}>{t('← Menú')}</button>
        <button className="btn !px-3 !py-1.5" title={t('Copiar código')} onClick={() => { navigator.clipboard?.writeText(room.code); toast(t('Código copiado'), 'ok'); }}>{t('Sala {code}', { code: room.code })}</button>
        <span className="flex items-center gap-1.5 text-sm font-semibold"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: connected ? 'var(--ok)' : 'var(--brand)' }} />{connected ? t('En línea') : t('Reconectando…')}</span>
        <span className="flex-1" />
        <MusicDock buttonClass="btn !px-3 !py-1.5" />
        <button className="btn !px-3 !py-1.5" onClick={() => chooseView(true)} aria-label={t('Cambiar a vista 3D')} title={t('Cambiar a vista 3D')}>3D</button>
        <button className="btn !px-3 !py-1.5" onClick={() => setSound(!sound)} aria-label={t('Sonido')}>{sound ? '🔊' : '🔇'}</button>
        <button className="btn !px-3 !py-1.5" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t('Tema')}>{theme === 'dark' ? '☀️' : '🌙'}</button>
      </header>

      <div className="grid flex-1 items-start gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="mx-auto flex w-full flex-col gap-3" style={{ maxWidth: 'min(100%, calc(100vh - 150px))' }}>
          <Board state={state} cfg={cfg} onTile={setTile} center={center} />

          <div className="panel flex flex-col gap-2 p-3" aria-live="polite">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1" />
              {state.timer && state.phase !== 'over' && <TurnTimer timer={state.timer} who={timerWho} mine={timerMine} sound={sound} compact />}
              {me && <span className={`money-pill ${me.id in shake ? 'shake' : ''}`}><Coins size={14} /><CountUp value={shownMoney(me)} /></span>}
            </div>
            {notices}
            {jailBox}
            {buildPanel && <div className="flex justify-center">{buildPanel}</div>}
            <div className="flex flex-wrap gap-2">{actions}</div>
          </div>
        </section>

        <aside className="mx-auto flex w-full max-w-xl flex-col gap-3 lg:max-w-none">
          <div className="panel p-3">
            <div className="mb-2 flex items-center"><h2 className="display flex-1 text-lg">{t('Jugadores')}</h2><button className="btn !py-1 text-xs" onClick={() => setPlayersOpen(true)}>{t('Ver qué tiene cada uno')}</button></div>
            <ul className="space-y-1.5">
              {state.players.map((p, idx) => (
                <li key={p.id} data-pl={p.id} className={`flex items-center gap-2 rounded-lg p-1.5 ${p.id in shake ? 'shake' : ''}`} style={{ background: idx === state.turn && !p.bankrupt && state.phase !== 'over' ? 'color-mix(in srgb, var(--gold) 35%, transparent)' : undefined, opacity: p.bankrupt ? 0.45 : 1 }}>
                  <TokenIcon token={p.token} color={p.color} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 truncate font-semibold" style={{ textDecoration: p.bankrupt ? 'line-through' : undefined }}>
                      <PlayerName name={p.name} staff={staff(p.id)} />{p.id === uid && <span className="muted text-xs">{t('(tú)')}</span>}
                      <span title={online.has(p.id) ? t('Conectado') : t('Desconectado')} className="inline-block h-2 w-2 rounded-full" style={{ background: online.has(p.id) ? 'var(--ok)' : '#9ca3af' }} />
                    </div>
                    <Badges p={p} />
                    <div className="muted text-xs">{t('{pieceOf} · {n} propiedades{v}{v2}{v3}', { pieceOf: pieceOf(p.id), n: Object.values(state.props).filter((o) => o.owner === p.id).length, v: p.inJail ? t(' · en la cárcel') : '', v2: p.jailCards ? ' · ' + t('{n} carta(s)', { n: p.jailCards }) : '', v3: p.bankrupt ? ' · ' + t('eliminado') : '' })}</div>
                  </div>
                  <span className="font-bold">$<CountUp value={shownMoney(p)} /></span>
                  {!p.bot && canMod(staff(p.id), p.id) && <ModMenu roomId={room.id} userId={p.id} name={p.name} />}
                </li>
              ))}
            </ul>
          </div>
          <div className="panel p-3"><h2 className="display mb-2 text-lg">{t('Mis propiedades')}</h2>{propsList}</div>
          <div className="panel p-3"><h2 className="display mb-2 text-lg">{t('Historial')}</h2>{logList}</div>
          {me && !me.bankrupt && <button className="btn self-start !py-1.5 text-sm" onClick={() => setLeave(true)}>{t('Abandonar partida')}</button>}
        </aside>
      </div>
    </>
  );

  return (
    <div className="flex min-h-full flex-col">
      {view3d ? hud3d : layout2d}

      <Modal open={tile !== null} onClose={() => setTile(null)}>{tile !== null && <><TileInfo i={tile} state={state} cfg={cfg} /><button className="btn mt-4 w-full" onClick={() => setTile(null)}>{t('Cerrar')}</button></>}</Modal>

      <Modal open={buyOpen} title={t('¿Comprar esta propiedad?')}>
        <TileInfo i={cp.pos} state={state} cfg={cfg} />
        <p className="muted mt-2 text-sm">{t('Tienes ${money}.', { money: me?.money })}</p>
        <div className="mt-3 flex gap-2"><Btn a={{ type: 'buy' }} label={t('Comprar ${price}', { price: buyTile.price })} cls="btn-gold flex-1" /><Btn a={{ type: 'decline' }} label={cfg.rules.auctions ? t('Subastar') : t('No comprar')} cls="flex-1" /></div>
      </Modal>

      <Modal open={!!au} title={t('Subasta')}>
        {au && <>
          <TileInfo i={au.tile} state={state} cfg={cfg} />
          <div className="mt-3 rounded-lg p-2 text-center" style={{ background: 'color-mix(in srgb, var(--gold) 30%, transparent)' }}>
            <div className="display text-2xl">${au.bid}</div>
            <div className="muted text-sm">{au.leader ? t('Va ganando {nameOf}', { nameOf: nameOf(au.leader) }) : t('Aún no hay ofertas')}</div>
          </div>
          {au.active[au.idx] === uid ? (
            <div className="mt-3 space-y-2">
              <div className="flex gap-2">{[10, 50, 100].map((inc) => <button key={inc} className="btn flex-1" disabled={busy || au.bid + inc > (me?.money ?? 0)} onClick={() => run({ type: 'bid', amount: au.bid + inc })}>+${inc}</button>)}</div>
              <div className="flex gap-2"><input className="field" type="number" value={custom} min={au.bid + 1} onChange={(e) => setCustom(Number(e.target.value))} aria-label={t('Oferta personalizada')} /><button className="btn btn-gold" disabled={busy} onClick={() => run({ type: 'bid', amount: custom })}>{t('Pujar')}</button></div>
              <button className="btn w-full" disabled={busy || au.leader === uid} onClick={() => run({ type: 'pass' })}>{t('Retirarme')}</button>
            </div>
          ) : <p className="muted mt-3 text-center text-sm">{t('Turno de {nameOf}…', { nameOf: nameOf(au.active[au.idx]) })}</p>}
        </>}
      </Modal>

      <Modal open={!!state.trade && state.trade.to === uid} title={t('Te proponen un trato')} wide>
        {state.trade && <>
          <TradeSummary t={state.trade} state={state} cfg={cfg} />
          <div className="mt-3 flex gap-2"><Btn a={{ type: 'rejectTrade' }} label={t('Rechazar')} cls="flex-1" /><button className="btn flex-1" onClick={() => setCounterOpen(true)}>{t('Contraoferta')}</button><Btn a={{ type: 'acceptTrade' }} label={t('Aceptar')} cls="btn-gold flex-1" /></div>
          {!can(state, { type: 'acceptTrade' }, uid, cfg) && <p className="muted mt-2 text-xs">{t('Ahora mismo no puedes aceptar (falta dinero, una propiedad cambió o hay una subasta).')}</p>}
        </>}
      </Modal>

      <TradeModal open={counterOpen && state.trade?.to === uid} fixedTo={state.trade?.from} onClose={() => setCounterOpen(false)} state={state} cfg={cfg} uid={uid} busy={busy}
        onSend={async (o) => { if (await run({ type: 'counterTrade', giveMoney: o.giveMoney, getMoney: o.getMoney, give: o.give, get: o.get })) setCounterOpen(false); }} />
      <TradeModal open={tradeOpen} onClose={() => setTradeOpen(false)} state={state} cfg={cfg} uid={uid} busy={busy}
        onSend={async (o) => { if (await run({ type: 'propose', ...o })) setTradeOpen(false); }} />

      <Results open={state.phase === 'over'} state={state} cfg={cfg} roomId={room.id} uid={uid} ranked={!!room.ranked} sound={sound} onMenu={() => go({ name: 'menu' })} onRoom={(id) => go({ name: 'room', roomId: id })} />

      <Modal open={leave} onClose={() => setLeave(false)} title={t('¿Abandonar la partida?')}>
        <p className="muted mb-3 text-sm">{t('Quedarás eliminado y tus propiedades volverán al banco. Si solo quieres salir un momento, usa “← Menú”: podrás volver a entrar con el código {code}.', { code: room.code })}</p>
        <div className="flex gap-2"><button className="btn flex-1" onClick={() => setLeave(false)}>{t('Cancelar')}</button>
          <button className="btn btn-brand flex-1" onClick={async () => { try { await api({ op: 'leave', roomId: room.id }); go({ name: 'menu' }); } catch (e) { toast(msg(e), 'err'); } }}>{t('Abandonar')}</button></div>
      </Modal>
      <ChatDock roomId={room.id} uid={uid} bottom={78} />
      <AdminJoinBanner roomId={room.id} ids={state.players.filter((p) => !p.bot).map((p) => p.id)} names={Object.fromEntries(state.players.map((p) => [p.id, p.name]))} />
      <DiceResult rollKey={rollKey} dice={state.dice} kind={state.rollKind} />
      <MoneyFloats floats={floats} />
      {eventFx && <div className="hud-bar pointer-events-none fixed inset-x-0 top-24 z-[45] mx-auto w-fit max-w-[90vw] px-4 py-2 text-center text-sm font-bold shadow-lg" role="status">{eventFx}</div>}
      <PlayersOverview open={playersOpen} onClose={() => setPlayersOpen(false)} state={state} cfg={cfg} uid={uid} onTile={setTile} />
      <MyCards open={cardsOpen} onClose={() => setCardsOpen(false)} state={state} cfg={cfg} uid={uid} busy={busy} onUse={run} />
      <CardReveal fx={reveal?.mode === 'full' ? reveal.fx : null} seconds={reveal?.fx.player === uid ? 4 : 3} state={state} onClose={() => { const id = reveal?.fx.id; setReveal((c) => (c && c.fx.id === id ? null : c)); }} onRevealed={() => { const f = heldFx.current; heldFx.current = null; f?.(); }} />
      <CardNotice fx={reveal?.mode === 'compact' ? reveal.fx : null} state={state} onClose={() => { const id = reveal?.fx.id; setReveal((c) => (c && c.fx.id === id ? null : c)); }} />
      <ActivationFx fx={activation} state={state} />
      <span className="sr-only">{players.length}</span>
    </div>
  );
}
