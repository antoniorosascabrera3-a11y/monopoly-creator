// Invariantes que el simulador comprueba tras CADA transición del motor. Cada comprobación devuelve incidencias
// (código + mensaje); nunca lanza: el simulador las recoge con la semilla y el paso para poder reproducirlas.
import {
  SPECIAL_CONFIG, TIMER_CONFIG, BOT_THINK_MS, actorOf, buildCost, priceFor,
  type Action, type Config, type GameState, type Player,
} from '../../supabase/functions/_shared/engine/index.ts';
import type { Severity } from './types.ts';

export interface Issue { code: string; severity: Severity; message: string }
export type Groups = Map<string, number[]>;

export const buildGroups = (cfg: Config): Groups => {
  const g: Groups = new Map();
  cfg.board.forEach((t, i) => { if (t.type === 'property' && t.color) g.set(t.color, [...(g.get(t.color) ?? []), i]); });
  return g;
};
const BUYABLE = new Set(['property', 'station', 'utility']);
export const sumMoney = (s: GameState) => s.players.reduce((n, p) => n + p.money, 0);
const sumHouses = (s: GameState) => Object.values(s.props).reduce((n, o) => n + o.houses, 0);
const alive = (s: GameState) => s.players.filter((p) => !p.bankrupt);
const maxThinkMs = () => Math.max(...Object.values(BOT_THINK_MS as Record<string, number>).filter((v) => Number.isFinite(v)), 0);

/** Resumen corto del estado (para los ejemplos de violaciones). */
export function summarize(s: GameState): string {
  const pl = s.players.map((p, i) => `${i === s.turn ? '>' : ''}${p.id.slice(0, 8)}${p.bot ? `[${p.bot}]` : ''}${p.bankrupt ? '✗' : ''} $${p.money}@${p.pos}${p.inJail ? 'J' : ''}`).join(' ');
  const extra = [
    s.auction ? `subasta{casilla ${s.auction.tile}, oferta ${s.auction.bid}, líder ${s.auction.leader?.slice(0, 8) ?? '-'}, activos ${s.auction.active.map((x) => x.slice(0, 8)).join('/')}, idx ${s.auction.idx}}` : '',
    s.debt ? `deuda{${s.debt.payer.slice(0, 8)} debe ${s.debt.amount} a ${s.debt.creditor?.slice(0, 8) ?? 'banco'}}` : '',
    s.trade ? `trato{${s.trade.from.slice(0, 8)}→${s.trade.to.slice(0, 8)}}` : '',
    s.timer ? `timer{${s.timer.kind} vence ${s.timer.deadline}}` : 'timer{nulo}',
  ].filter(Boolean).join(' ');
  return `fase=${s.phase} turno=${s.turn} ronda=${s.round ?? 0} tc=${s.turnCount} seq=${s.seq} dados=${s.dice?.join(',') ?? '-'} | ${pl} | ${extra}`;
}

export interface StateCtx { cfg: Config; groups: Groups; now: number; driver: 'server' | 'direct'; startPlayers: number }

/** Invariantes del estado, independientes de cómo se llegó a él. */
export function checkState(s: GameState, ctx: StateCtx): Issue[] {
  const { cfg, groups, now } = ctx; const out: Issue[] = [];
  const add = (code: string, message: string, severity: Severity = 'error') => out.push({ code, severity, message });
  const size = s.size ?? 40; const jail = size / 4; const byId = new Map(s.players.map((p) => [p.id, p]));
  const r = cfg.rules;

  // ── jugadores
  if (byId.size !== s.players.length) add('S12-ids-repetidos', 'Hay ids de jugador repetidos');
  if (s.players.length !== ctx.startPlayers) add('S12-jugadores-cambian', `Cambió el número de jugadores (${ctx.startPlayers} → ${s.players.length})`);
  for (const p of s.players) {
    if (!Number.isSafeInteger(p.money)) add('S01-dinero-no-entero', `${p.id}: dinero no entero (${p.money})`);
    else if (p.money < 0) add('S01-dinero-negativo', `${p.id}: dinero negativo (${p.money})`);
    if (p.bankrupt && p.money !== 0) add('S02-eliminado-con-dinero', `${p.id} está eliminado pero conserva $${p.money}`);
    if (p.bankrupt && ((p.specials?.length ?? 0) > 0 || p.jailCards > 0)) add('S02-eliminado-con-cartas', `${p.id} está eliminado y conserva cartas`);
    if (!Number.isInteger(p.pos) || p.pos < 0 || p.pos >= size) add('S03-posicion', `${p.id}: posición inválida (${p.pos})`);
    if (p.inJail && p.pos !== jail) add('S04-carcel-posicion', `${p.id}: está en la cárcel pero su ficha está en la casilla ${p.pos}`);
    if (p.jailTurns < 0 || p.jailTurns > r.maxJailTurns) add('S04-turnos-carcel', `${p.id}: jailTurns=${p.jailTurns} fuera de [0,${r.maxJailTurns}]`);
    if ((p.specials?.length ?? 0) > SPECIAL_CONFIG.maxHeld) add('S16-demasiadas-cartas', `${p.id}: ${p.specials.length} cartas especiales (máx. ${SPECIAL_CONFIG.maxHeld})`);
    if (p.jailCards < 0 || (p.potLeft ?? 0) < 0) add('S16-contador-negativo', `${p.id}: contador negativo`);
  }

  // ── propiedades
  for (const [k, o] of Object.entries(s.props)) {
    const i = Number(k); const t = cfg.board[i];
    if (!Number.isInteger(i) || !t || !BUYABLE.has(t.type)) { add('S05-casilla-no-comprable', `props[${k}] no es una casilla comprable`); continue; }
    const owner = byId.get(o.owner);
    if (!owner) add('S05-dueno-inexistente', `${t.name}: dueño inexistente ${o.owner}`);
    else if (owner.bankrupt) add('S05-dueno-eliminado', `${t.name}: pertenece a ${o.owner}, que está eliminado`);
    if (!Number.isInteger(o.houses) || o.houses < 0 || o.houses > 5) add('S05-casas-fuera-de-rango', `${t.name}: ${o.houses} casas`);
    if (t.type !== 'property' && o.houses !== 0) add('S05-casas-en-no-propiedad', `${t.name}: tiene casas siendo ${t.type}`);
    if (typeof o.mortgaged !== 'boolean') add('S05-hipoteca-no-booleana', `${t.name}: mortgaged=${String(o.mortgaged)}`);
  }
  for (const [color, ids] of groups) {
    const withHouses = ids.filter((i) => (s.props[i]?.houses ?? 0) > 0);
    if (!withHouses.length) continue;
    const owner = s.props[withHouses[0]].owner;
    if (!ids.every((i) => s.props[i]?.owner === owner)) add('S06-casas-sin-grupo-completo', `Grupo ${color}: hay casas pero el grupo no es de un solo dueño`);
    if (ids.some((i) => s.props[i]?.mortgaged)) add('S06-casas-con-hipoteca', `Grupo ${color}: hay casas y alguna propiedad hipotecada`);
  }

  // ── turno, fase y ganador
  const living = alive(s);
  if (s.phase === 'over') {
    if (s.winner === null || !byId.has(s.winner)) add('S09-ganador-invalido', `La partida terminó con ganador ${String(s.winner)}`);
    if (s.timer) add('S10-timer-en-partida-terminada', 'La partida terminó pero sigue habiendo temporizador');
  } else {
    if (s.winner !== null) add('S09-ganador-antes-de-tiempo', `Hay ganador (${s.winner}) con la partida en fase ${s.phase}`);
    if (living.length < 2) add('S09-un-solo-jugador-vivo', `Queda ${living.length} jugador vivo y la partida no terminó`);
    if (!(s.turn >= 0 && s.turn < s.players.length) || s.players[s.turn]?.bankrupt) add('S08-turno-invalido', `Turno de un jugador inexistente o eliminado (turn=${s.turn})`);
    if (s.auction && s.phase !== 'auction') add('S07-subasta-fuera-de-fase', `Hay subasta pero la fase es ${s.phase}`);
    if (s.phase === 'auction' && !s.auction) add('S07-fase-subasta-sin-subasta', 'La fase es “subasta” pero no hay subasta: ningún jugador puede actuar (partida bloqueada)');
    if (s.debt && s.phase !== 'debt') add('S07-deuda-fuera-de-fase', `Hay deuda pendiente pero la fase es ${s.phase}`);
    if (s.phase === 'debt' && !s.debt) add('S07-fase-deuda-sin-deuda', 'La fase es “deuda” pero no hay deuda: ningún jugador puede actuar (partida bloqueada)');
    if (s.phase === 'buy') {
      const cp = s.players[s.turn]; const t = cp ? cfg.board[cp.pos] : undefined;
      if (!t || !BUYABLE.has(t.type) || s.props[cp.pos]) add('S07-fase-compra-sin-casilla-libre', 'La fase es “compra” pero la casilla actual no está libre');
    }
    if ((s.phase === 'roll' || s.phase === 'end') && (s.auction || s.debt)) add('S07-subasta-o-deuda-en-fase-libre', 'Hay subasta o deuda en fase de lanzar/terminar');
  }
  if (s.auction) {
    const a = s.auction; const t = cfg.board[a.tile];
    if (!t || !BUYABLE.has(t.type) || s.props[a.tile]) add('S14-subasta-casilla', `Subasta sobre una casilla no válida o ya con dueño (${a.tile})`);
    if (new Set(a.active).size !== a.active.length) add('S14-subasta-activos-repetidos', 'Postores repetidos');
    if (a.active.some((id) => !byId.get(id) || byId.get(id)!.bankrupt)) add('S14-subasta-postor-eliminado', 'Hay un postor inexistente o eliminado');
    if (a.active.length === 0 || !(a.idx >= 0 && a.idx < a.active.length)) add('S14-subasta-indice', `idx ${a.idx} fuera de ${a.active.length} postores`);
    if (a.bid > 0 && !a.leader) add('S14-subasta-sin-lider', 'Hay oferta pero no líder');
    if (a.leader && (byId.get(a.leader)?.money ?? 0) < a.bid) add('S14-lider-sin-fondos', 'El líder ya no tiene dinero para su oferta');
  }
  if (s.debt) {
    const d = s.debt; const payer = byId.get(d.payer);
    if (!payer || payer.bankrupt) add('S15-deudor-invalido', 'El deudor no existe o está eliminado');
    else if (!s.players[s.turn] || s.players[s.turn].id !== d.payer) add('S15-deudor-no-es-el-turno', 'El deudor no es quien tiene el turno (el bot no podría resolverlo)');
    if (!(Number.isInteger(d.amount) && d.amount > 0)) add('S15-deuda-importe', `Importe de deuda inválido (${d.amount})`);
    if (d.creditor !== null && (!byId.get(d.creditor) || byId.get(d.creditor)!.bankrupt)) add('S15-acreedor-eliminado', 'La deuda tiene como acreedor a alguien eliminado: al saldarla el dinero se perdería');
  }
  if (s.trade) {
    const t = s.trade; const f = byId.get(t.from), to = byId.get(t.to);
    if (!f || !to || f.bankrupt || to.bankrupt || t.from === t.to) add('S13-trato-invalido', 'Trato pendiente con jugadores inexistentes, eliminados o iguales');
  }
  if (!(s.doubles >= 0 && s.doubles <= r.maxDoubles)) add('S17-dobles', `doubles=${s.doubles} fuera de [0,${r.maxDoubles}]`);
  if (s.dice && !(s.dice.length === 2 && s.dice.every((d) => Number.isInteger(d) && d >= 0 && d <= 6))) add('S19-dados', `dados inválidos ${JSON.stringify(s.dice)}`);
  if (s.event && s.event.until <= (s.round ?? 0)) add('S18-evento-caducado', `Evento ${s.event.kind} sigue activo después de su fin (hasta la ronda ${s.event.until}, ronda ${s.round ?? 0})`);
  if (s.log.length > 150) add('S11-log-sin-limite', `El registro tiene ${s.log.length} líneas`, 'warn');

  // ── temporizador (solo en el servidor real: el modo directo no usa temporizadores)
  if (s.phase !== 'over' && ctx.driver === 'server') {
    const actorId = actorOf(s); const actor = actorId ? byId.get(actorId) : undefined;
    if (!actor || actor.bankrupt) add('S10-actor-invalido', `No hay quién deba actuar (actor=${String(actorId)})`);
    else {
      const kind = s.phase === 'roll' ? 'roll' : s.phase === 'auction' ? 'auction' : 'manage';
      const sec = kind === 'roll' ? r.rollSeconds : kind === 'manage' ? r.manageSeconds : TIMER_CONFIG.auctionSeconds;
      const t = s.timer;
      if (!t) { if (actor.bot || sec > 0) add('S10-sin-temporizador', `${actor.bot ? 'El bot' : 'El humano'} ${actor.id} debe actuar y no hay temporizador (${kind}, ${sec}s)`); }
      else {
        if (![t.at, t.startsAt, t.deadline].every(Number.isFinite)) add('S10-temporizador-no-finito', `Temporizador con valores no finitos ${JSON.stringify(t)}`);
        else {
          // Un bot siempre recibe un temporizador nuevo (vence después de «ahora»). Un humano puede heredar la ventana de gestión del turno, que ya
          // puede estar vencida justo «ahora» tras un vencimiento anterior (el siguiente tick la resuelve): solo es error si está vencida desde antes.
          if (actor.bot ? t.deadline <= now : t.deadline < now) add('S10-vencimiento-en-el-pasado', `El vencimiento (${t.deadline}) ${actor.bot ? 'no es posterior' : 'es anterior'} al reloj (${now})`);
          if (!(t.at <= t.startsAt && t.startsAt <= t.deadline)) add('S10-temporizador-desordenado', `at/startsAt/deadline desordenados ${JSON.stringify(t)}`);
          if (t.kind !== kind) add('S10-temporizador-tipo', `Temporizador “${t.kind}” en fase ${s.phase} (esperado ${kind})`);
          if (t.turn !== s.turnCount) add('S10-temporizador-turno', `Temporizador de otro turno (${t.turn} ≠ ${s.turnCount})`);
          if (actor.bot) { const span = t.deadline - t.at; const lim = TIMER_CONFIG.graceMaxMs + maxThinkMs() + 1; if (span > lim) add('S10-bot-tarda-demasiado', `El bot ${actor.id} tardaría ${span} ms en jugar (límite ${lim})`); }
        }
      }
    }
  }
  return out;
}

export interface TransitionCtx {
  cfg: Config; groups: Groups; prev: GameState; next: GameState; kind: 'action' | 'timeout' | 'interrupt';
  actor: string; action: Action; /** el reductor aplicó una sola acción (no el bucle de liquidación de un humano) */ single: boolean;
}

interface Bounds { inMax: number; outMax: number }
const cache = new WeakMap<Config, { maxCardGain: number; maxCardLoss: number; maxTax: number; maxRent: number }>();
function cfgFacts(cfg: Config) {
  let f = cache.get(cfg);
  if (!f) {
    const money = cfg.cards.filter((c) => c.effect === 'money').map((c) => c.amount ?? 0);
    f = {
      maxCardGain: Math.max(0, ...money), maxCardLoss: Math.max(0, ...money.map((m) => -m)),
      maxTax: Math.max(0, ...cfg.board.filter((t) => t.type === 'tax').map((t) => t.amount ?? 0)),
      maxRent: Math.max(0, ...cfg.board.map((t) => Math.max(0, ...(t.rent ?? [0]))), 0),
    };
    cache.set(cfg, f);
  }
  return f;
}
/** Cotas de lo que el banco puede poner o quitar en una transición “con azar” (tirada, fin de turno, vencimiento…). Son holgadas a propósito. */
function bounds(cfg: Config, prev: GameState): Bounds {
  const f = cfgFacts(cfg); const r = cfg.rules; const total = sumMoney(prev); const maxMoney = Math.max(0, ...prev.players.map((p) => p.money));
  const chain = 6; // una tirada puede encadenar hasta 5 cartas de movimiento además del propio movimiento
  const pot = 2 * Math.floor(f.maxRent * 1.2 * SPECIAL_CONFIG.deathNote.rentMultiplier * SPECIAL_CONFIG.potOfGold.rentBonusPct / 100);
  const inMax = chain * (r.goSalary + r.goLandBonus + f.maxCardGain) + 200 + SPECIAL_CONFIG.lastChance.aid + pot;
  const taxPct = Math.min(100, 5 + 2 * ((prev.round ?? 0) + 1));
  const loan = Math.floor(SPECIAL_CONFIG.emergencyBank.loan * (100 + SPECIAL_CONFIG.emergencyBank.interestPct) / 100);
  const outMax = chain * (f.maxTax + f.maxCardLoss + r.jailFine) + Math.ceil(total * taxPct / 100) + loan + maxMoney;
  return { inMax, outMax };
}

const turnPlayer = (s: GameState): Player => s.players[s.turn];

/** Invariantes de una transición concreta (prev → next). */
export function checkTransition(c: TransitionCtx): Issue[] {
  const { cfg, prev, next, action, actor } = c; const out: Issue[] = [];
  const add = (code: string, message: string, severity: Severity = 'error') => out.push({ code, severity, message });
  const dMoney = sumMoney(next) - sumMoney(prev); const dHouses = sumHouses(next) - sumHouses(prev);

  // contadores y estructura
  if (prev.phase === 'over' && next.phase !== 'over') add('T15-reabre-partida', 'Una partida terminada volvió a abrirse');
  if (!(next.seq > prev.seq)) add('T11-seq-no-avanza', `seq no avanzó (${prev.seq} → ${next.seq}) tras ${action.type}`);
  if (next.turnCount < prev.turnCount) add('T11-turnCount-retrocede', `turnCount retrocedió (${prev.turnCount} → ${next.turnCount})`);
  if ((next.round ?? 0) < (prev.round ?? 0)) add('T11-ronda-retrocede', 'La ronda retrocedió');
  if (next.players.length !== prev.players.length || next.players.some((p, i) => p.id !== prev.players[i].id)) add('T11-orden-jugadores', 'Cambió el orden o el número de jugadores');
  for (let i = 0; i < prev.players.length && i < next.players.length; i++) {
    const a = prev.players[i], b = next.players[i];
    if (a.bankrupt && !b.bankrupt) add('T13-eliminado-revive', `${a.id} estaba eliminado y volvió a jugar`);
    if (Boolean(a.bot) !== Boolean(b.bot)) {
      if (!(!a.bot && b.bot && b.replaced === true && b.bot === 'normal')) add('T14-bot-cambia', `${a.id}: el indicador de bot cambió sin ser un reemplazo válido (${String(a.bot)} → ${String(b.bot)})`);
    } else if (a.bot && b.bot && a.bot !== b.bot) add('T14-nivel-cambia', `${a.id}: el nivel del bot cambió (${a.bot} → ${b.bot})`);
  }
  // un terreno con dueño solo deja de tenerlo si su dueño fue eliminado
  for (const [k, o] of Object.entries(prev.props)) {
    const n = next.props[+k];
    if (!n) { if (!next.players.find((p) => p.id === o.owner)?.bankrupt) add('T16-propiedad-desaparece', `La casilla ${k} perdió a su dueño sin que él quebrara`); }
    else if (n.owner !== o.owner) {
      const ok = action.type === 'acceptTrade' || next.players.find((p) => p.id === o.owner)?.bankrupt;
      if (!ok) add('T16-cambio-de-dueno-ilegal', `La casilla ${k} cambió de dueño (${o.owner} → ${n.owner}) con ${action.type}`);
    }
  }

  // intercambio aceptado: se transfiere exactamente lo ofrecido
  if (action.type === 'acceptTrade' && prev.trade) {
    const t = prev.trade; const pf = prev.players.find((p) => p.id === t.from)!, pt = prev.players.find((p) => p.id === t.to)!;
    const nf = next.players.find((p) => p.id === t.from)!, nt = next.players.find((p) => p.id === t.to)!;
    if (nf.money !== pf.money + t.getMoney - t.giveMoney || nt.money !== pt.money + t.giveMoney - t.getMoney) add('T17-trato-dinero', `El trato no transfirió exactamente el dinero ofrecido (da ${t.giveMoney}, recibe ${t.getMoney})`);
    for (const i of t.give) if (next.props[i]?.owner !== t.to) add('T17-trato-propiedad', `La casilla ${i} que ofrecía ${t.from} no pasó a ${t.to}`);
    for (const i of t.get) if (next.props[i]?.owner !== t.from) add('T17-trato-propiedad', `La casilla ${i} que pedía ${t.from} no pasó a él`);
    const moved = new Set([...t.give, ...t.get]);
    for (const [k, o] of Object.entries(prev.props)) if (!moved.has(+k) && next.props[+k]?.owner !== o.owner) add('T17-trato-extra', `El trato cambió el dueño de la casilla ${k}, que no formaba parte de la oferta`);
    if (next.trade) add('T17-trato-sigue-pendiente', 'El trato aceptado sigue pendiente');
  }

  // dinero y casas: exactos en acciones deterministas, acotados en las que intervienen dados, cartas, eventos o liquidaciones
  const me = prev.players.find((p) => p.id === actor);
  const exact = (delta: number, houses: number, what: string) => {
    if (dMoney !== delta) add('T18-dinero-no-cuadra', `${what}: el dinero total cambió ${dMoney} (esperado ${delta})`);
    if (dHouses !== houses) add('T19-casas-no-cuadran', `${what}: las casas totales cambiaron ${dHouses} (esperado ${houses})`);
  };
  const refundOf = (buyer: string | null | undefined, paid: number) => {
    const b = prev.players.find((p) => p.id === buyer); return b && (b.investLeft ?? 0) > 0 ? Math.floor(paid * SPECIAL_CONFIG.smartInvest.refundPct / 100) : 0;
  };
  const tp = turnPlayer(prev);
  if (c.single) {
    switch (action.type) {
      case 'buy': { const paid = priceFor(prev, cfg, tp.pos); exact(-paid + refundOf(tp.id, paid), 0, 'buy'); break; }
      case 'decline': case 'propose': case 'counterTrade': case 'acceptTrade': case 'rejectTrade': case 'cancelTrade': case 'useCard': exact(0, 0, action.type); break;
      case 'bid': case 'pass': {
        const a = prev.auction; const won = a ? next.props[a.tile] : undefined;
        if (a && won && !prev.props[a.tile]) { const paid = action.type === 'bid' ? action.amount : a.bid; exact(-paid + refundOf(won.owner, paid), 0, `${action.type} (gana la subasta)`); } else exact(0, 0, action.type);
        break;
      }
      case 'build': exact(-buildCost(prev, cfg, action.tile), 1, 'build'); break;
      case 'sell': exact(Math.floor((cfg.board[action.tile].houseCost ?? 0) / 2), -1, 'sell'); break;
      case 'mortgage': exact(Math.floor((cfg.board[action.tile].price ?? 0) / 2), 0, 'mortgage'); break;
      case 'unmortgage': exact(-Math.ceil((Math.floor((cfg.board[action.tile].price ?? 0) / 2) * 11) / 10), 0, 'unmortgage'); break;
      case 'payFine': exact(-cfg.rules.jailFine, 0, 'payFine'); break;
      case 'useSpecial': {
        if (action.card === 'swap') { bounded(); break; } // resuelve la casilla de destino (alquiler, impuesto…): acotado
        const fx = next.fx && next.fx.kind === 'use' ? next.fx : null; const lost = fx?.lost ?? 0;
        switch (action.card) {
          case 'emergencyBank': exact(SPECIAL_CONFIG.emergencyBank.loan, 0, 'emergencyBank'); break;
          case 'deathNote': exact(-lost, 0, 'deathNote'); break;
          case 'bazooka': exact(-lost, -(fx?.tiles?.length ?? 0), 'bazooka'); break;
          case 'repair': exact(0, 1, 'repair'); break;
          default: exact(0, 0, `useSpecial:${action.card}`);
        }
        break;
      }
      default: bounded();
    }
  } else bounded();
  function bounded() {
    const b = bounds(cfg, prev); const leftover = me && (action.type === 'resign' || action.type === 'bankrupt') ? me.money : 0;
    if (dMoney > b.inMax) add('T18-dinero-creado', `${action.type}: el banco habría creado $${dMoney} en una sola transición (cota ${b.inMax})`);
    if (dMoney < -(b.outMax + leftover)) add('T18-dinero-perdido', `${action.type}: se perdieron $${-dMoney} en una sola transición (cota ${b.outMax + leftover})`);
    if (dHouses > 0) add('T19-casas-creadas', `${action.type}: aparecieron ${dHouses} casas sin construir`);
  }
  return out;
}

/** Fase del juego en la que está el reloj, para comprobar saltos de tiempo razonables. */
export const maxLegitJumpMs = (cfg: Config) =>
  Math.max(cfg.rules.rollSeconds, cfg.rules.manageSeconds, TIMER_CONFIG.auctionSeconds, 0) * 1000 + TIMER_CONFIG.graceMaxMs + maxThinkMs() + 1;
