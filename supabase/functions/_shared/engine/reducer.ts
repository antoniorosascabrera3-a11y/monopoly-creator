import type { Action, Config, Fx, GameState, Player, PlayerInit, Stats, Tile, Trade } from './types.ts';
import { EVENT_CONFIG, EVENT_PARAMS, type EventKind } from './events.ts';
import { botStep, BOT_THINK_MS } from './bots.ts';
/** Tamaño del tablero (40 en el clásico; 48 en los mapas ampliados) y casilla de la cárcel (una esquina). */
const NB = (s: GameState) => s.size ?? 40;
const JAILOF = (s: GameState) => NB(s) / 4;
import { OFFENSIVE, SPECIALS, SPECIAL_CONFIG, SPECIAL_IDS, SPECIAL_LEVELS, TIMER_CONFIG, type SpecialId } from './specials.ts';

type Rng = () => number;
/** Jugada ilegal o petición inválida (esperado: la persona se equivocó o llegó tarde). Cualquier OTRO error del motor es un fallo real y se registra. */
export class RuleError extends Error { constructor(m: string) { super(m); this.name = 'RuleError'; } }
const err = (m: string): never => { throw new RuleError(m); };
const need = (c: unknown, m: string) => { if (!c) err(m); };
export const cur = (s: GameState) => s.players[s.turn];
const pl = (s: GameState, id: string): Player => s.players.find((p) => p.id === id) ?? err('Jugador no encontrado');
const log = (s: GameState, t: string) => { s.log.push(t); if (s.log.length > 150) s.log.splice(0, s.log.length - 150); };
const alive = (s: GameState) => s.players.filter((p) => !p.bankrupt);
const isBuyable = (t: Tile) => t.type === 'property' || t.type === 'station' || t.type === 'utility';
const groupIds = (cfg: Config, color?: string) => cfg.board.flatMap((t, i) => (t.type === 'property' && t.color === color ? [i] : []));
export const ownsGroup = (s: GameState, cfg: Config, pid: string, color?: string) => groupIds(cfg, color).every((i) => s.props[i]?.owner === pid);
const die = (rng: Rng) => 1 + Math.floor(rng() * 6);
const settle = (s: GameState) => { s.phase = s.extra && !cur(s).inJail ? 'roll' : 'end'; };
const money = (n: number) => `$${n}`;

export function createGame(init: PlayerInit[], cfg: Config, rng: Rng, now = 0): GameState {
  const shuffle = <T>(a: T[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  const players: Player[] = shuffle(init).map((p) => ({ ...p, money: cfg.rules.startMoney, pos: 0, inJail: false, jailTurns: 0, jailCards: 0, bankrupt: false, specials: [], potLeft: 0, doubleRent: false, rollMod: null, idle: 0, frozen: false, audit: null, investLeft: 0, mirror: false, loan: null, st: newStats(cfg.rules.startMoney) }));
  const ids = (d: 'chance' | 'chest') => shuffle(cfg.cards.filter((c) => c.deck === d).map((c) => c.id));
  const s: GameState = {
    players, turn: 0, phase: 'roll', dice: null, doubles: 0, extra: false, props: {},
    size: cfg.board.length, decks: { chance: ids('chance'), chest: ids('chest') }, debt: null, auction: null,
    log: [`Empieza la partida. Turno de ${players[0].name}.`], winner: null, turnCount: 0, seq: 0, trade: null,
    timer: null, move: null, fx: null, rollKind: null, round: 0, hist: [], elim: [], income: {}, event: null, destroyed: {},
  };
  s.hist!.push({ r: 0, w: Object.fromEntries(players.map((p) => [p.id, p.money])) });
  armTimer({ ...s, timer: null }, s, cfg, now);
  return s;
}

/** Estados guardados antes de las cartas especiales no traen los campos nuevos: se completan sin cambiar nada más. */
function normalize(s: GameState) {
  for (const p of s.players) { p.specials ??= []; p.potLeft ??= 0; p.doubleRent ??= false; p.rollMod ??= null; p.idle ??= 0; p.frozen ??= false; p.audit ??= null; p.investLeft ??= 0; p.mirror ??= false; p.loan ??= null; p.st ??= newStats(p.money); }
  s.timer ??= null; s.move ??= null; s.fx ??= null; s.rollKind ??= null; s.round ??= 0; s.hist ??= []; s.elim ??= []; s.income ??= {}; s.event ??= null; s.destroyed ??= {};
}
const newStats = (money: number): Stats => ({ rent: 0, paid: 0, spent: 0, bought: 0, trades: 0, cards: 0, biggest: 0, jail: 0, houses: 0, hotels: 0, minMoney: money, maxProps: 0, maxHotels: 0, groups: 0, wasLast: false });
const S = (p: Player): Stats => (p.st ??= newStats(p.money));

/** Multiplicadores de los eventos económicos activos. */
export const eventRentMult = (s: GameState) => (s.event?.kind === 'crisis' ? EVENT_PARAMS.rentCrisis : s.event?.kind === 'boom' ? EVENT_PARAMS.rentBoom : 1);
/** Precio de compra con el festival de inversiones. */
export const priceFor = (s: GameState, cfg: Config, i: number) => Math.floor((cfg.board[i].price ?? 0) * (s.event?.kind === 'festival' ? EVENT_PARAMS.festival : 1));
/** Costo de construir una casa con el subsidio de construcción. */
export const buildCost = (s: GameState, cfg: Config, i: number) => Math.floor((cfg.board[i].houseCost ?? 0) * (s.event?.kind === 'subsidy' ? EVENT_PARAMS.buildSubsidy : 1));

export function rentFor(s: GameState, cfg: Config, i: number, diceSum: number): number {
  return Math.floor(baseRent(s, cfg, i, diceSum) * eventRentMult(s));
}
function baseRent(s: GameState, cfg: Config, i: number, diceSum: number): number {
  const t = cfg.board[i]; const o = s.props[i];
  if (!o || o.mortgaged) return 0;
  const owned = (type: Tile['type']) => cfg.board.reduce((n, x, k) => n + (x.type === type && s.props[k]?.owner === o.owner ? 1 : 0), 0);
  const r = t.rent ?? [0];
  if (t.type === 'station') return r[Math.min(owned('station'), r.length) - 1] ?? 0;
  if (t.type === 'utility') return diceSum * (r[Math.min(owned('utility'), r.length) - 1] ?? 0);
  if (o.houses > 0) return r[Math.min(o.houses, r.length - 1)];
  return r[0] * (ownsGroup(s, cfg, o.owner, t.color) ? 2 : 1);
}

export function netWorth(s: GameState, cfg: Config, p: Player): number {
  let w = p.money;
  for (const [k, o] of Object.entries(s.props)) {
    if (o.owner !== p.id) continue;
    const t = cfg.board[+k];
    w += o.mortgaged ? Math.floor((t.price ?? 0) / 2) : (t.price ?? 0);
    w += o.houses * (t.houseCost ?? 0);
  }
  return w;
}

/** Cobra `amount`. Si no alcanza el dinero, abre una deuda (el jugador debe vender/hipotecar o declararse en bancarrota). */
function charge(s: GameState, payerId: string, amount: number, creditor: string | null, move?: number, rent = false): boolean {
  const p = pl(s, payerId);
  if (amount <= 0) return true;
  if (p.money >= amount) { p.money -= amount; if (creditor) pl(s, creditor).money += amount; return true; }
  s.debt = { payer: payerId, amount, creditor, move, rent }; s.phase = 'debt';
  log(s, `${p.name} debe ${money(amount)} y no tiene suficiente dinero.`);
  return false;
}

function sendToJail(s: GameState, p: Player) {
  p.pos = JAILOF(s); p.inJail = true; p.jailTurns = 0; s.extra = false; S(p).jail++;
  log(s, `${p.name} va a la cárcel.`);
}

function moveTo(s: GameState, cfg: Config, rng: Rng, dest: number, collect: boolean, depth = 0, dir: 1 | -1 = 1) {
  const p = cur(s);
  if (collect && dest < p.pos) { p.money += cfg.rules.goSalary; log(s, `${p.name} pasa por la Salida y cobra ${money(cfg.rules.goSalary)}.`); }
  const steps = dir === 1 ? (dest - p.pos + NB(s)) % NB(s) : (p.pos - dest + NB(s)) % NB(s);
  if (steps > 0) s.move = { n: (s.move?.n ?? 0) + 1, pl: p.id, from: p.pos, to: dest, dir, steps };
  p.pos = dest;
  land(s, cfg, rng, depth);
}

function land(s: GameState, cfg: Config, rng: Rng, depth: number) {
  const p = cur(s); const t = cfg.board[p.pos];
  switch (t.type) {
    case 'go':
      if (cfg.rules.goLandBonus > 0) { p.money += cfg.rules.goLandBonus; log(s, `${p.name} cae en la Salida y cobra ${money(cfg.rules.goLandBonus)} extra.`); }
      return settle(s);
    case 'property': case 'station': case 'utility': {
      const o = s.props[p.pos];
      if (!o) { s.phase = 'buy'; log(s, `${p.name} cae en ${t.name} (${money(t.price ?? 0)}).`); return; }
      if (o.owner === p.id || o.mortgaged) return settle(s);
      let rent = rentFor(s, cfg, p.pos, s.dice ? s.dice[0] + s.dice[1] : 7);
      if (rent > 0 && p.doubleRent) { // Death Note: se consume con el primer alquiler que realmente deba pagar
        rent *= SPECIAL_CONFIG.deathNote.rentMultiplier; p.doubleRent = false;
        log(s, `¡La Death Note multiplica el alquiler de ${p.name}!`);
      }
      log(s, `${p.name} paga ${money(rent)} de alquiler a ${pl(s, o.owner).name} por ${t.name}.`);
      if (charge(s, p.id, rent, o.owner, undefined, true)) { rentStats(s, p.id, o.owner, p.pos, rent); potBonus(s, o.owner, rent); settle(s); }
      return;
    }
    case 'tax':
      log(s, `${p.name} paga ${money(t.amount ?? 0)} de ${t.name.toLowerCase()}.`);
      if (charge(s, p.id, t.amount ?? 0, null)) settle(s);
      return;
    case 'chance': case 'chest':
      if (depth > 4) return settle(s);
      return drawCard(s, cfg, rng, t.type, depth);
    case 'gotojail': sendToJail(s, p); return settle(s);
    default: return settle(s);
  }
}

function drawCard(s: GameState, cfg: Config, rng: Rng, kind: 'chance' | 'chest', depth: number) {
  const p = cur(s); const deck = s.decks[kind];
  if (kind === 'chest' && cfg.rules.specialCards !== false && p.specials.length < SPECIAL_CONFIG.maxHeld && rng() < SPECIAL_LEVELS[cfg.rules.specialLevel ?? 'normal'].chance) {
    const sp = pickSpecial(rng, cfg.rules.specialLevel === 'safe'); p.specials.push(sp);
    s.fx = { id: (s.fx?.id ?? 0) + 1, kind: 'draw', player: p.id, deck: 'chest', special: sp };
    log(s, `${p.name} saca la carta especial ${SPECIALS[sp].name} del Cofre de Comunidad y la guarda.`);
    return settle(s);
  }
  const id = deck.shift();
  const card = id ? cfg.cards.find((c) => c.id === id) : undefined;
  if (!card) return settle(s);
  log(s, `${p.name} saca una carta: ${card.text}`);
  s.fx = { id: (s.fx?.id ?? 0) + 1, kind: 'draw', player: p.id, deck: kind, text: card.text };
  if (card.effect !== 'jailFree') deck.push(card.id);
  const others = alive(s).filter((o) => o.id !== p.id);
  switch (card.effect) {
    case 'money': {
      const a = card.amount ?? 0;
      if (a >= 0) { p.money += a; return settle(s); }
      if (charge(s, p.id, -a, null)) settle(s);
      return;
    }
    case 'moveTo': return moveTo(s, cfg, rng, Math.min(NB(s) - 1, Math.max(0, card.to ?? 0)), true, depth + 1);
    case 'moveBack': return moveTo(s, cfg, rng, (((p.pos - (card.amount ?? 3)) % NB(s)) + NB(s)) % NB(s), false, depth + 1, -1);
    case 'jailFree': p.jailCards++; return settle(s);
    case 'goToJail': sendToJail(s, p); return settle(s);
    case 'collectFromAll':
      for (const o of others) { const a = Math.min(o.money, card.amount ?? 0); o.money -= a; p.money += a; }
      return settle(s);
    case 'payAll': {
      const each = card.amount ?? 0; const total = each * others.length;
      if (p.money >= total) { p.money -= total; others.forEach((o) => (o.money += each)); return settle(s); }
      charge(s, p.id, total, null); return;
    }
  }
}

function eliminate(s: GameState, pid: string, creditor: string | null) {
  const p = pl(s, pid);
  p.bankrupt = true; s.elim!.push(pid);
  if (creditor) pl(s, creditor).money += p.money;
  p.money = 0; p.jailCards = 0; p.specials = []; p.potLeft = 0; p.doubleRent = false; p.rollMod = null; p.loan = null; p.mirror = false; p.frozen = false;
  for (const [k, o] of Object.entries(s.props)) {
    if (o.owner !== pid) continue;
    if (creditor) s.props[+k] = { owner: creditor, houses: o.houses, mortgaged: o.mortgaged }; // el acreedor recibe también las casas
    else delete s.props[+k];
  }
  if (s.trade && (s.trade.from === pid || s.trade.to === pid)) s.trade = null;
  log(s, creditor ? `${p.name} queda eliminado y entrega todo a ${pl(s, creditor).name}.` : `${p.name} queda eliminado.`);
  const left = alive(s);
  if (left.length === 1) { s.winner = left[0].id; s.phase = 'over'; log(s, `¡${left[0].name} gana la partida!`); }
}

function advance(s: GameState, cfg: Config, rng: Rng) {
  const prevIdx = s.turn; const prev = cur(s);
  if (prev.frozen === 'active') prev.frozen = false; // la Congelación dura todo el turno del afectado
  prev.audit = null;
  do { s.turn = (s.turn + 1) % s.players.length; } while (cur(s).bankrupt);
  s.phase = 'roll'; s.doubles = 0; s.extra = false; s.dice = null; s.turnCount++; s.trade = null; s.rollKind = null;
  if (cur(s).potLeft > 0) cur(s).potLeft--; // Pot of Gold: un turno propio menos
  if ((cur(s).investLeft ?? 0) > 0) cur(s).investLeft!--;
  if (cur(s).frozen === 'pending') cur(s).frozen = 'active';
  if (s.turn <= prevIdx) { s.round = (s.round ?? 0) + 1; roundTick(s, cfg, rng); }
  const np = cur(s);
  if (np.loan) { // Banco de emergencia: se cobra al empezar el turno número 5
    np.loan.left--;
    if (np.loan.left <= 0) { const amt = np.loan.amount; np.loan = null; log(s, `${np.name} debe devolver el préstamo del banco: ${money(amt)}.`); if (!charge(s, np.id, amt, null)) s.debt!.turnStart = true; }
  }
  const max = cfg.rules.maxTurns;
  if (max > 0 && s.turnCount >= max * s.players.length) {
    const best = alive(s).sort((a, b) => netWorth(s, cfg, b) - netWorth(s, cfg, a))[0];
    s.winner = best.id; s.phase = 'over';
    log(s, `Se alcanzó el límite de turnos. ¡${best.name} gana con mayor patrimonio!`);
  } else log(s, `Turno de ${cur(s).name}.`);
}

function roundTick(s: GameState, cfg: Config, rng: Rng) {
  const al = alive(s); const net = Object.fromEntries(al.map((p) => [p.id, netWorth(s, cfg, p)]));
  s.hist!.push({ r: s.round!, w: net }); if (s.hist!.length > 150) s.hist!.shift();
  if (al.length >= 3) { const last = al.reduce((a, b) => (net[a.id] <= net[b.id] ? a : b)); S(last).wasLast = true; }
  if (s.event && s.round! >= s.event.until) s.event = null;
  if (cfg.rules.events && cfg.rules.eventEvery > 0 && s.round! % cfg.rules.eventEvery === 0 && !s.event) startEvent(s, cfg, rng, net);
}
function startEvent(s: GameState, cfg: Config, rng: Rng, net: Record<string, number>) {
  const kinds = Object.keys(EVENT_CONFIG) as EventKind[]; const total = kinds.reduce((n, k) => n + EVENT_CONFIG[k].weight, 0);
  let r = rng() * total; let kind = kinds[0]; for (const k of kinds) { r -= EVENT_CONFIG[k].weight; if (r < 0) { kind = k; break; } }
  const ev = EVENT_CONFIG[kind]; log(s, `Evento: ${ev.name}. ${ev.text}`);
  s.fx = { id: (s.fx?.id ?? 0) + 1, kind: 'event', event: kind };
  if (ev.rounds > 0) s.event = { kind, until: s.round! + ev.rounds };
  if (kind === 'taxDay') {
    const pct = EVENT_PARAMS.taxPct + (cfg.rules.survival ? EVENT_PARAMS.taxPctGrowthSurvival * Math.floor(s.round! / Math.max(1, cfg.rules.eventEvery)) : 0);
    for (const p of alive(s)) p.money -= Math.floor((p.money * pct) / 100);
    log(s, `Todos pagan ${pct} % de su dinero al banco.`);
  }
  if (kind === 'lottery') { const w = alive(s).reduce((a, b) => (net[a.id] <= net[b.id] ? a : b)); w.money += EVENT_PARAMS.lotteryPrize; log(s, `${w.name} gana ${money(EVENT_PARAMS.lotteryPrize)} de la lotería bancaria.`); }
}
const rentStats = (s: GameState, payer: string, owner: string, tile: number, rent: number) => {
  S(pl(s, payer)).paid += rent; S(pl(s, owner)).rent += rent; S(pl(s, owner)).biggest = Math.max(S(pl(s, owner)).biggest, rent); s.income![tile] = (s.income![tile] ?? 0) + rent;
};
function bought(s: GameState, p: Player, price: number) {
  S(p).spent += price; S(p).bought++; S(p).biggest = Math.max(S(p).biggest, price);
  if ((p.investLeft ?? 0) > 0) { const back = Math.floor((price * SPECIAL_CONFIG.smartInvest.refundPct) / 100); p.money += back; log(s, `Inversión inteligente: ${p.name} recupera ${money(back)}.`); }
}

function finishAuction(s: GameState) {
  const a = s.auction!;
  if (a.active.length === 0) { log(s, 'Nadie pujó. La propiedad sigue libre.'); s.auction = null; return settle(s); }
  if (a.active.length === 1 && a.leader === a.active[0]) {
    const w = pl(s, a.leader);
    w.money -= a.bid; s.props[a.tile] = { owner: w.id, houses: 0, mortgaged: false };
    log(s, `${w.name} gana la subasta por ${money(a.bid)}.`); bought(s, w, a.bid);
    s.auction = null; return settle(s);
  }
  a.idx %= a.active.length;
}


/** Comprueba que un intercambio sea legal con el estado actual (se usa al proponer y de nuevo al aceptar). */
function checkTrade(s: GameState, cfg: Config, t: Trade) {
  const from = pl(s, t.from), to = pl(s, t.to);
  need(!from.bankrupt && !to.bankrupt, 'Un jugador ya está eliminado');
  const okInt = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 1_000_000;
  need(okInt(t.giveMoney) && okInt(t.getMoney), 'Cantidad de dinero inválida');
  need(Array.isArray(t.give) && Array.isArray(t.get) && t.give.length <= 28 && t.get.length <= 28, 'Oferta inválida');
  need(t.giveMoney > 0 || t.getMoney > 0 || t.give.length > 0 || t.get.length > 0, 'La oferta está vacía');
  need(from.money >= t.giveMoney, `${from.name} no tiene ese dinero`);
  need(to.money >= t.getMoney, `${to.name} no tiene ese dinero`);
  const chk = (list: number[], owner: string) => {
    need(new Set(list).size === list.length, 'Propiedad repetida');
    for (const i of list) {
      need(Number.isInteger(i) && i >= 0 && i < NB(s), 'Casilla inválida');
      need(s.props[i]?.owner === owner, 'Una propiedad ya no pertenece a quien la ofrece');
      const tl = cfg.board[i];
      if (tl.type === 'property') need(groupIds(cfg, tl.color).every((k) => (s.props[k]?.houses ?? 0) === 0), `Hay construcciones en el grupo de ${tl.name}: véndelas antes`);
    }
  };
  chk(t.give, t.from); chk(t.get, t.to);
}

/** Estadísticas que dependen del estado completo (mínimos, máximos, grupos). */
function finalStats(s: GameState, cfg: Config) {
  for (const p of s.players) {
    const st = S(p); st.minMoney = Math.min(st.minMoney, p.money);
    const mine = Object.entries(s.props).filter(([, o]) => o.owner === p.id);
    st.maxProps = Math.max(st.maxProps, mine.length);
    st.maxHotels = Math.max(st.maxHotels, mine.filter(([, o]) => o.houses === 5).length);
    const colors = new Set(cfg.board.flatMap((t) => (t.type === 'property' && t.color ? [t.color] : [])));
    st.groups = Math.max(st.groups, [...colors].filter((c) => ownsGroup(s, cfg, p.id, c)).length);
  }
}

/** Aplica una acción. `now` (ms) solo sirve para fijar la cuenta atrás oficial; las reglas no dependen del reloj. */
export function applyAction(prev: GameState, a: Action, actor: string, cfg: Config, rng: Rng, now = 0): GameState {
  const s = applyCore(prev, a, actor, cfg, rng);
  const tw = cfg.rules.targetWealth; // Millonario: gana quien alcance el patrimonio objetivo
  if (tw > 0 && s.phase !== 'over') {
    const hit = alive(s).filter((p) => netWorth(s, cfg, p) >= tw).sort((x, y) => netWorth(s, cfg, y) - netWorth(s, cfg, x))[0];
    if (hit) { s.winner = hit.id; s.phase = 'over'; log(s, `${hit.name} alcanza el patrimonio objetivo de ${money(tw)} y gana.`); }
  }
  finalStats(s, cfg);
  if (s.phase !== 'over' && s.players.some((p) => p.bot) && !s.players.some((p) => !p.bot && !p.bankrupt)) { // sin humanos vivos la partida termina
    const best = alive(s).sort((x, y) => netWorth(s, cfg, y) - netWorth(s, cfg, x))[0]; s.winner = best?.id ?? null; s.phase = 'over'; log(s, 'No quedan jugadores humanos: la partida termina.');
  }
  armTimer(prev, s, cfg, now);
  return s;
}

function applyCore(prev: GameState, a: Action, actor: string, cfg: Config, rng: Rng): GameState {
  const s: GameState = structuredClone(prev); normalize(s);
  need(s.phase !== 'over', 'La partida ya terminó');
  const me = pl(s, actor);
  need(!me.bankrupt, 'Estás eliminado'); me.idle = 0; // cualquier jugada propia cuenta como presencia
  const isTurn = cur(s).id === actor;
  const p = cur(s);
  const ownTile = (i: unknown) => {
    need(Number.isInteger(i) && (i as number) >= 0 && (i as number) < NB(s), 'Casilla inválida');
    const o = s.props[i as number];
    need(o && o.owner === actor, 'Esa propiedad no es tuya');
    return { i: i as number, t: cfg.board[i as number], o };
  };

  switch (a.type) {
    case 'roll': {
      need(isTurn, 'No es tu turno'); need(s.phase === 'roll', 'No puedes lanzar los dados ahora');
      const mod = p.inJail ? null : p.rollMod; p.rollMod = null; s.rollKind = mod;
      if (mod === 'anti') { // Antidado: un solo dado y se retrocede; sin dinero por la Salida ni dobles
        const d = 1 + Math.floor(rng() * SPECIAL_CONFIG.antidado.sides);
        s.dice = [d, 0]; s.extra = false;
        log(s, `${p.name} usa Antidado: saca ${d} y retrocede ${d} ${d === 1 ? 'casilla' : 'casillas'}.`);
        moveTo(s, cfg, rng, (((p.pos - d) % NB(s)) + NB(s)) % NB(s), false, 0, -1);
        return done(s);
      }
      if (mod === 'precise') { // Dado de precisión: un solo dado con el valor elegido; avanza, sin dobles
        const d = Math.min(6, Math.max(1, p.rollValue ?? 1)); p.rollValue = undefined;
        s.dice = [d, 0]; s.extra = false;
        log(s, `${p.name} usa Dado de precisión: elige ${d} y avanza ${d} ${d === 1 ? 'casilla' : 'casillas'}.`);
        moveTo(s, cfg, rng, (p.pos + d) % NB(s), true);
        return done(s);
      }
      const d1 = die(rng), d2 = die(rng), dbl = d1 === d2;
      s.dice = [d1, d2]; s.extra = false;
      const steps = mod === 'double' ? (d1 + d2) * SPECIAL_CONFIG.pasoDoble.multiplier : d1 + d2;
      log(s, mod === 'double' ? `${p.name} usa Paso Doble: saca ${d1} y ${d2} y avanza ${steps} casillas.` : `${p.name} saca ${d1} y ${d2}.`);
      const dest = (p.pos + steps) % NB(s);
      if (p.inJail) {
        if (dbl) { p.inJail = false; p.jailTurns = 0; log(s, `${p.name} saca dobles y sale de la cárcel.`); return done(s, moveTo(s, cfg, rng, dest, true)); }
        p.jailTurns++;
        if (p.jailTurns >= cfg.rules.maxJailTurns) {
          p.inJail = false; p.jailTurns = 0;
          log(s, `${p.name} paga la fianza de ${money(cfg.rules.jailFine)} y sale.`);
          if (charge(s, p.id, cfg.rules.jailFine, null, d1 + d2)) moveTo(s, cfg, rng, dest, true);
          return done(s);
        }
        log(s, `${p.name} sigue en la cárcel.`); s.phase = 'end'; return done(s);
      }
      if (dbl) {
        s.doubles++;
        if (s.doubles >= cfg.rules.maxDoubles) { log(s, `${p.name} saca dobles ${s.doubles} veces seguidas.`); sendToJail(s, p); s.phase = 'end'; return done(s); }
        s.extra = true;
      }
      moveTo(s, cfg, rng, dest, true);
      return done(s);
    }
    case 'buy': {
      need(isTurn && s.phase === 'buy', 'No puedes comprar ahora');
      const t = cfg.board[p.pos]; const price = priceFor(s, cfg, p.pos);
      need(p.money >= price, 'No tienes dinero suficiente');
      p.money -= price; s.props[p.pos] = { owner: p.id, houses: 0, mortgaged: false };
      log(s, `${p.name} compra ${t.name} por ${money(price)}.`); bought(s, p, price); settle(s); return done(s);
    }
    case 'decline': {
      need(isTurn && s.phase === 'buy', 'No hay nada que rechazar');
      const t = cfg.board[p.pos];
      if (cfg.rules.auctions && alive(s).length >= 2) {
        const order = alive(s); const start = order.findIndex((x) => x.id === p.id);
        const active = [...order.slice(start), ...order.slice(0, start)].map((x) => x.id);
        s.auction = { tile: p.pos, bid: 0, leader: null, active, idx: 0 }; s.phase = 'auction';
        log(s, `Subasta de ${t.name}.`);
      } else settle(s);
      return done(s);
    }
    case 'bid': {
      const au = s.auction; need(s.phase === 'auction' && au, 'No hay subasta activa');
      need(au!.active[au!.idx] === actor, 'No es tu turno de pujar');
      need(Number.isInteger(a.amount) && a.amount > au!.bid, 'Debes pujar más que la oferta actual');
      need(a.amount <= me.money, 'No tienes dinero suficiente');
      au!.bid = a.amount; au!.leader = actor; au!.idx = (au!.idx + 1) % au!.active.length;
      log(s, `${me.name} puja ${money(a.amount)}.`);
      finishAuction(s); return done(s);
    }
    case 'pass': {
      const au = s.auction; need(s.phase === 'auction' && au, 'No hay subasta activa');
      need(au!.active[au!.idx] === actor, 'No es tu turno de pujar');
      need(au!.leader !== actor, 'Eres quien lleva la mejor oferta');
      au!.active.splice(au!.idx, 1); log(s, `${me.name} se retira de la subasta.`);
      finishAuction(s); return done(s);
    }
    case 'build': {
      need(isTurn && (s.phase === 'roll' || s.phase === 'end'), 'No puedes construir ahora');
      need(s.event?.kind !== 'freeze', 'Congelamiento inmobiliario: no se puede construir esta ronda');
      const { i, t, o } = ownTile(a.tile);
      need(t.type === 'property', 'Solo se construye en propiedades de color');
      need(ownsGroup(s, cfg, actor, t.color), 'Necesitas todo el grupo de color');
      const g = groupIds(cfg, t.color);
      need(g.every((k) => !s.props[k].mortgaged), 'Hay propiedades hipotecadas en el grupo');
      need(o.houses < 5, 'Ya tiene hotel');
      need(g.every((k) => s.props[k].houses >= o.houses), 'Construye de forma pareja en el grupo');
      const cost = buildCost(s, cfg, i); need(p.money >= cost, 'No tienes dinero suficiente');
      p.money -= cost; o.houses++; S(p).spent += cost; S(p).biggest = Math.max(S(p).biggest, cost); if (o.houses === 5) S(p).hotels++; else S(p).houses++;
      log(s, `${p.name} construye ${o.houses === 5 ? 'un hotel' : 'una casa'} en ${t.name} (${money(cost)}).`); void i; return done(s);
    }
    case 'sell': {
      need(isTurn && ['roll', 'end', 'debt'].includes(s.phase), 'No puedes vender ahora');
      const { t, o } = ownTile(a.tile);
      need(o.houses > 0, 'No hay construcciones');
      const g = groupIds(cfg, t.color);
      need(g.every((k) => s.props[k]?.houses <= o.houses), 'Vende de forma pareja en el grupo');
      const back = Math.floor((t.houseCost ?? 0) / 2); p.money += back; o.houses--;
      log(s, `${p.name} vende una construcción en ${t.name} (+${money(back)}).`); return done(s);
    }
    case 'mortgage': {
      need(cfg.rules.mortgages, 'Las hipotecas están desactivadas');
      need(isTurn && ['roll', 'end', 'debt', 'buy'].includes(s.phase), 'No puedes hipotecar ahora');
      const { t, o } = ownTile(a.tile);
      need(!o.mortgaged, 'Ya está hipotecada');
      if (t.type === 'property') need(groupIds(cfg, t.color).every((k) => (s.props[k]?.houses ?? 0) === 0), 'Vende primero las construcciones del grupo');
      o.mortgaged = true; const v = Math.floor((t.price ?? 0) / 2); p.money += v;
      log(s, `${p.name} hipoteca ${t.name} (+${money(v)}).`); return done(s);
    }
    case 'unmortgage': {
      need(cfg.rules.mortgages, 'Las hipotecas están desactivadas');
      need(isTurn && (s.phase === 'roll' || s.phase === 'end'), 'No puedes deshipotecar ahora');
      const { t, o } = ownTile(a.tile);
      need(o.mortgaged, 'No está hipotecada');
      const cost = Math.ceil((Math.floor((t.price ?? 0) / 2) * 11) / 10); need(p.money >= cost, 'No tienes dinero suficiente');
      p.money -= cost; o.mortgaged = false; log(s, `${p.name} deshipoteca ${t.name} (${money(cost)}).`); return done(s);
    }
    case 'payFine': {
      need(isTurn && s.phase === 'roll' && p.inJail, 'No estás en la cárcel o no es el momento');
      need(p.money >= cfg.rules.jailFine, 'No tienes dinero suficiente');
      p.money -= cfg.rules.jailFine; p.inJail = false; p.jailTurns = 0;
      log(s, `${p.name} paga ${money(cfg.rules.jailFine)} y sale de la cárcel.`); return done(s);
    }
    case 'useCard': {
      need(isTurn && s.phase === 'roll' && p.inJail && p.jailCards > 0, 'No puedes usar la carta ahora');
      p.jailCards--; p.inJail = false; p.jailTurns = 0;
      const back = cfg.cards.find((c) => c.effect === 'jailFree' && !s.decks.chance.includes(c.id) && !s.decks.chest.includes(c.id));
      if (back) s.decks[back.deck].push(back.id);
      log(s, `${p.name} usa su carta y sale de la cárcel.`); return done(s);
    }
    case 'payDebt': {
      const d = s.debt; need(s.phase === 'debt' && d && d.payer === actor, 'No tienes deudas pendientes');
      need(me.money >= d!.amount, 'Aún no tienes dinero suficiente: vende o hipoteca propiedades');
      payOff(s, cfg, rng, me, d!);
      return done(s);
    }
    case 'bankrupt': {
      const d = s.debt; need(s.phase === 'debt' && d && d.payer === actor, 'Solo puedes declararte en bancarrota con una deuda pendiente');
      const lc = me.specials.indexOf('lastChance'); const short = d!.amount - me.money;
      if (lc >= 0 && short <= SPECIAL_CONFIG.lastChance.aid) { // Última oportunidad: ayuda limitada del banco, una sola vez
        me.specials.splice(lc, 1); me.money += short; S(me).cards++;
        log(s, `Última oportunidad: el banco le da ${money(short)} a ${me.name} y evita su bancarrota.`);
        payOff(s, cfg, rng, me, d!); return done(s);
      }
      eliminate(s, actor, d!.creditor); s.debt = null;
      if (s.phase !== 'over') advance(s, cfg, rng);
      return done(s);
    }
    case 'endTurn': {
      need(isTurn && s.phase === 'end', 'No puedes terminar el turno ahora');
      advance(s, cfg, rng); return done(s);
    }
    case 'resign': {
      need(s.phase !== 'auction', 'No puedes abandonar durante una subasta');
      const owed = s.debt && s.debt.payer === actor ? s.debt.creditor : null; // si debía dinero a un rival, él se queda con todo
      (s.left ??= []).push(actor); eliminate(s, actor, owed);
      if (s.phase !== 'over' && isTurn) { s.debt = null; advance(s, cfg, rng); }
      return done(s);
    }
    case 'useSpecial': {
      const why = specialBlock(s, cfg, actor, a.card); need(!why, why ?? '');
      useSpecial(s, cfg, rng, me, a);
      return done(s);
    }
    case 'propose': {
      need(isTurn && (s.phase === 'roll' || s.phase === 'end'), 'Solo puedes negociar durante tu turno');
      need(!s.trade, 'Ya hay una oferta pendiente');
      need(typeof a.to === 'string' && a.to !== actor, 'Elige a otro jugador');
      need(Array.isArray(a.give) && Array.isArray(a.get), 'Oferta inválida');
      const tr: Trade = { from: actor, to: a.to, giveMoney: a.giveMoney, getMoney: a.getMoney, give: [...a.give], get: [...a.get] };
      checkTrade(s, cfg, tr); s.trade = tr;
      log(s, `${p.name} le propone un trato a ${pl(s, tr.to).name}.`); return done(s);
    }
    case 'counterTrade': { // el receptor responde con otra oferta (los papeles se invierten)
      const old = s.trade; need(old && old.to === actor, 'No tienes ofertas pendientes'); need(s.phase !== 'auction', 'No durante una subasta');
      const tr: Trade = { from: actor, to: old!.from, giveMoney: a.giveMoney, getMoney: a.getMoney, give: [...(a.give ?? [])], get: [...(a.get ?? [])] };
      checkTrade(s, cfg, tr); s.trade = tr; log(s, `${me.name} responde con una contraoferta a ${pl(s, tr.to).name}.`); return done(s);
    }
    case 'acceptTrade': {
      const tr = s.trade; need(tr && tr.to === actor, 'No tienes ofertas pendientes'); need(s.phase !== 'auction', 'No durante una subasta');
      checkTrade(s, cfg, tr!);
      const from = pl(s, tr!.from), to = pl(s, tr!.to);
      from.money += tr!.getMoney - tr!.giveMoney; to.money += tr!.giveMoney - tr!.getMoney;
      tr!.give.forEach((i) => (s.props[i].owner = to.id)); tr!.get.forEach((i) => (s.props[i].owner = from.id));
      s.trade = null; S(from).trades++; S(to).trades++; log(s, `${to.name} acepta el trato de ${from.name}.`); return done(s);
    }
    case 'rejectTrade': { need(s.trade && s.trade.to === actor, 'No tienes ofertas pendientes'); s.trade = null; log(s, `${me.name} rechaza el trato.`); return done(s); }
    case 'cancelTrade': { need(s.trade && s.trade.from === actor, 'No tienes ofertas enviadas'); s.trade = null; log(s, `${me.name} cancela su oferta.`); return done(s); }
    default: return err('Acción desconocida');
  }
}

function done(s: GameState, _?: unknown): GameState { s.seq++; return s; }

function payOff(s: GameState, cfg: Config, rng: Rng, me: Player, d: NonNullable<GameState['debt']>) {
  me.money -= d.amount; if (d.creditor) pl(s, d.creditor).money += d.amount;
  s.debt = null; log(s, `${me.name} salda su deuda.`);
  if (d.rent && d.creditor) { rentStats(s, me.id, d.creditor, me.pos, d.amount); potBonus(s, d.creditor, d.amount); }
  if (d.turnStart) { s.phase = 'roll'; return; }
  if (d.move !== undefined) moveTo(s, cfg, rng, (cur(s).pos + d.move) % NB(s), true); else settle(s);
}

/* ───────── Cartas especiales ───────── */

function pickSpecial(rng: Rng, safe = false): SpecialId {
  const ids = safe ? SPECIAL_IDS.filter((i) => !OFFENSIVE.includes(i)) : SPECIAL_IDS;
  const total = ids.reduce((n, id) => n + SPECIAL_CONFIG.weights[id], 0);
  let r = rng() * total;
  for (const id of ids) { r -= SPECIAL_CONFIG.weights[id]; if (r < 0) return id; }
  return ids[0];
}

/** Pot of Gold: el banco añade un porcentaje extra a cada alquiler cobrado (el rival paga lo de siempre). */
function potBonus(s: GameState, ownerId: string, rent: number) {
  const o = s.players.find((x) => x.id === ownerId);
  if (!o || o.bankrupt || (o.potLeft ?? 0) <= 0 || rent <= 0) return;
  const extra = Math.floor((rent * SPECIAL_CONFIG.potOfGold.rentBonusPct) / 100);
  if (extra <= 0) return;
  o.money += extra; log(s, `Pot of Gold: el banco le paga ${money(extra)} extra a ${o.name}.`);
}

/** Motivo por el que una carta no se puede usar ahora (null = se puede). Lo usa también la interfaz. */
export function specialBlock(s: GameState, cfg: Config, actor: string, card: SpecialId): string | null {
  const me = s.players.find((p) => p.id === actor);
  if (!me || me.bankrupt) return 'Estás eliminado';
  if (!SPECIAL_IDS.includes(card)) return 'Carta desconocida';
  if (s.phase === 'over') return 'La partida terminó';
  if (!(me.specials ?? []).includes(card)) return 'No tienes esa carta';
  if (s.players[s.turn].id !== actor) return 'Solo en tu turno';
  if (s.phase === 'buy') return 'Primero decide la compra';
  if (s.phase === 'auction') return 'No durante una subasta';
  if (s.phase === 'debt') return 'Primero resuelve tu deuda';
  if (card === 'antidado' || card === 'pasoDoble') {
    if (s.phase !== 'roll') return 'Solo antes de lanzar los dados';
    if (me.inJail) return 'No disponible en la cárcel';
    if (me.rollMod) return 'Ya hay una carta de dados activa';
  }
  if (card === 'precisionDie') {
    if (s.phase !== 'roll') return 'Solo antes de lanzar los dados';
    if (me.inJail) return 'No disponible en la cárcel';
    if (me.rollMod) return 'Ya hay una carta de dados activa';
  }
  if (me.frozen === 'active') return 'Estás congelado: no puedes usar cartas este turno';
  const others = s.players.filter((p) => !p.bankrupt && p.id !== actor);
  if (card === 'swap') {
    if (s.phase !== 'end') return 'Úsala después de lanzar (al final de tu movimiento)';
    if (me.inJail) return 'No disponible en la cárcel';
    if (!others.some((p) => !p.inJail)) return 'Ningún rival es intercambiable (cárcel)';
  }
  if (card === 'freeze' && !others.some((p) => p.frozen !== 'pending')) return 'Todos los rivales ya están congelados';
  if (card === 'luckSteal' && !others.some((p) => (p.specials ?? []).length > 0)) return 'Ningún rival tiene cartas';
  if (card === 'audit' && !others.length) return 'No hay rivales';
  if (card === 'smartInvest' && (me.investLeft ?? 0) > 0) return 'Ya está activa';
  if (card === 'mirror' && me.mirror) return 'Ya está activa';
  if (card === 'emergencyBank' && me.loan) return 'Ya tienes un préstamo del banco';
  if (card === 'repair') {
    if (s.phase !== 'roll' && s.phase !== 'end') return 'Ahora no';
    if (!repairTarget(s, cfg, me)) return 'No tienes casas destruidas que se puedan reconstruir';
  }
  if (card === 'lastChance') return 'Es pasiva: se usa sola cuando vas a quebrar';
  if (card === 'potOfGold' && (me.potLeft ?? 0) > 0) return 'Ya está activa';
  if ((card === 'deathNote' || card === 'bazooka') && !others.length) return 'No hay rivales';
  void cfg; return null;
}

/** Casilla donde se puede reconstruir una casa destruida respetando las reglas de construcción. */
function repairTarget(s: GameState, cfg: Config, me: Player, want?: number): number | null {
  const list = s.destroyed?.[me.id] ?? [];
  for (const i of want !== undefined ? [want] : list) {
    const o = s.props[i], t = cfg.board[i];
    if (!list.includes(i) || !o || o.owner !== me.id || t.type !== 'property' || o.houses >= 4) continue;
    const g = groupIds(cfg, t.color);
    if (!ownsGroup(s, cfg, me.id, t.color) || g.some((k) => s.props[k].mortgaged)) continue;
    if (!g.every((k) => s.props[k].houses >= o.houses)) continue;
    return i;
  }
  return null;
}

const circ = (a: number, b: number, n: number) => { const d = Math.abs(a - b) % n; return Math.min(d, n - d); };
/** Casilla con casas del jugador más cercana a su ficha (empate: la que está más adelante, luego la de menor número). */
function nearestHouseTile(s: GameState, pid: string, pos: number): number | null {
  let best: number | null = null; let key: [number, number, number] = [99, 99, 99];
  for (const [k, o] of Object.entries(s.props)) {
    if (o.owner !== pid || o.houses <= 0) continue;
    const i = +k; const cand: [number, number, number] = [circ(i, pos, NB(s)), (i - pos + NB(s)) % NB(s), i];
    if (cand[0] < key[0] || (cand[0] === key[0] && (cand[1] < key[1] || (cand[1] === key[1] && cand[2] < key[2])))) { best = i; key = cand; }
  }
  return best;
}

function useSpecial(s: GameState, cfg: Config, rng: Rng, me: Player, a: Extract<Action, { type: 'useSpecial' }>) {
  const idx = me.specials.indexOf(a.card);
  const rivals = (ids: unknown, min: number, max: number): Player[] => {
    need(Array.isArray(ids) && ids.length >= min && ids.length <= max, max === 1 ? 'Elige a un rival' : `Elige de ${min} a ${max} rivales`);
    const list = ids as unknown[]; need(new Set(list).size === list.length, 'Rival repetido');
    return list.map((id) => { const t = s.players.find((p) => p.id === id); need(t && !t.bankrupt && t.id !== me.id, 'Rival inválido'); return t as Player; });
  };
  const fx = (f: Omit<Extract<Fx, { kind: 'use' }>, 'id' | 'kind' | 'player' | 'special'>) => { s.fx = { id: (s.fx?.id ?? 0) + 1, kind: 'use', player: me.id, special: a.card, ...f }; };
  let used = true; let reflected = false;
  /** Espejo: el primer efecto ofensivo individual recibido vuelve al atacante (una vez, sin rebote). */
  const mirrorOr = (t: Player): Player => { if (t.mirror) { t.mirror = false; reflected = true; log(s, `¡Espejo! ${t.name} devuelve el ataque a ${me.name}.`); return me; } return t; };
  switch (a.card) {
    case 'potOfGold':
      me.potLeft = SPECIAL_CONFIG.potOfGold.turns; fx({ targets: [] });
      log(s, `${me.name} activa Pot of Gold: +${SPECIAL_CONFIG.potOfGold.rentBonusPct} % en alquileres durante ${SPECIAL_CONFIG.potOfGold.turns} turnos.`); break;
    case 'antidado':
      me.rollMod = 'anti'; fx({ targets: [] }); log(s, `${me.name} activa Antidado: su próximo lanzamiento será hacia atrás.`); break;
    case 'pasoDoble':
      me.rollMod = 'double'; fx({ targets: [] }); log(s, `${me.name} activa Paso Doble: su próximo lanzamiento avanza el doble.`); break;
    case 'deathNote': {
      const [t0] = rivals(a.targets, 1, 1); const t = mirrorOr(t0);
      need(a.choice === 'rent' || a.choice === 'jail' || a.choice === 'money', 'Elige una de las tres condenas');
      let lost = 0;
      if (a.choice === 'rent') { t.doubleRent = true; log(s, `${me.name} escribe en la Death Note: ${t.name} pagará el doble en su próximo alquiler.`); }
      else if (a.choice === 'jail') {
        const from = t.pos; t.pos = JAILOF(s); t.inJail = true; t.jailTurns = 0;
        s.move = { n: (s.move?.n ?? 0) + 1, pl: t.id, from, to: JAILOF(s), dir: 1, steps: 99 }; // 99 = salto directo (no camina)
        log(s, `${me.name} escribe en la Death Note: ${t.name} va directo a la cárcel.`);
      } else {
        lost = Math.floor((t.money * SPECIAL_CONFIG.deathNote.moneyLossPct) / 100); t.money -= lost;
        log(s, `${me.name} escribe en la Death Note: ${t.name} pierde ${money(lost)} (${SPECIAL_CONFIG.deathNote.moneyLossPct} % de su dinero).`);
      }
      fx({ targets: [t.id], choice: a.choice, lost, reflected }); break;
    }
    case 'bazooka': {
      const ts = rivals(a.targets, 1, SPECIAL_CONFIG.bazooka.maxTargets).map(mirrorOr);
      let lost = 0;
      for (const t of ts) { const l = Math.min(SPECIAL_CONFIG.bazooka.moneyLoss, t.money); t.money -= l; lost += l; }
      // Casas: primero una por rival (la más cercana a su ficha); si sobra cupo, más del rival que aún tenga.
      const tiles: number[] = []; let quota = SPECIAL_CONFIG.bazooka.maxHouses;
      while (quota > 0) {
        let hit = false;
        for (const t of ts) {
          if (quota <= 0) break;
          const i = nearestHouseTile(s, t.id, t.pos); if (i === null) continue;
          s.props[i].houses--; tiles.push(i); quota--; hit = true; (s.destroyed![t.id] ??= []).push(i);
        }
        if (!hit) break;
      }
      // Frases completas (sin palabras sueltas pegadas) para que cada idioma pueda traducirlas enteras.
      const n = tiles.length; const list = [...new Set(tiles)].map((i) => cfg.board[i].name).join(', '); const rival = ts[0]?.name ?? '';
      if (ts.length > 1) {
        if (n === 0) log(s, `${me.name} dispara el Bazooka contra ${ts[0].name} y ${ts[1].name}: ${money(lost)} perdidos y ninguna casa destruida.`);
        else if (n === 1) log(s, `${me.name} dispara el Bazooka contra ${ts[0].name} y ${ts[1].name}: ${money(lost)} perdidos y 1 casa destruida (${list}).`);
        else log(s, `${me.name} dispara el Bazooka contra ${ts[0].name} y ${ts[1].name}: ${money(lost)} perdidos y ${n} casas destruidas (${list}).`);
      } else if (n === 0) log(s, `${me.name} dispara el Bazooka contra ${rival}: ${money(lost)} perdidos y ninguna casa destruida.`);
      else if (n === 1) log(s, `${me.name} dispara el Bazooka contra ${rival}: ${money(lost)} perdidos y 1 casa destruida (${list}).`);
      else log(s, `${me.name} dispara el Bazooka contra ${rival}: ${money(lost)} perdidos y ${n} casas destruidas (${list}).`);
      fx({ targets: ts.map((t) => t.id), tiles, lost, reflected }); break;
    }
    case 'swap': {
      const [t0] = rivals(a.targets, 1, 1); need(!t0.inJail, 'Ese rival está en la cárcel');
      if (t0.mirror) { t0.mirror = false; reflected = true; log(s, `¡Espejo! ${t0.name} anula el intercambio de ${me.name}.`); fx({ targets: [t0.id], reflected }); break; }
      const pa = me.pos, pb = t0.pos; me.pos = pb; t0.pos = pa;
      s.move = { n: (s.move?.n ?? 0) + 1, pl: me.id, from: pa, to: pb, dir: 1, steps: 99 };
      log(s, `${me.name} intercambia su lugar con ${t0.name}.`);
      fx({ targets: [t0.id] });
      land(s, cfg, rng, 0); // solo se resuelve la casilla de quien activa la carta
      break;
    }
    case 'freeze': {
      const [t0] = rivals(a.targets, 1, 1); need(t0.frozen !== 'pending', 'Ese rival ya está congelado'); const t = mirrorOr(t0);
      if (t.id === me.id) { me.frozen = 'pending'; } else t.frozen = 'pending';
      log(s, `${t.name} no podrá usar cartas en su siguiente turno.`); fx({ targets: [t.id], reflected }); break;
    }
    case 'audit': {
      const [t] = rivals(a.targets, 1, 1); me.audit = t.id;
      log(s, `${me.name} audita las cartas de ${t.name}.`); fx({ targets: [t.id] }); break;
    }
    case 'smartInvest':
      me.investLeft = SPECIAL_CONFIG.smartInvest.turns + 1; fx({ targets: [] });
      log(s, `${me.name} activa Inversión inteligente: ${SPECIAL_CONFIG.smartInvest.refundPct} % de vuelta por compra durante ${SPECIAL_CONFIG.smartInvest.turns} turnos.`); break;
    case 'repair': {
      const i = repairTarget(s, cfg, me, a.tile); need(i !== null, 'Elige una casa destruida que se pueda reconstruir');
      s.props[i!].houses++; s.destroyed![me.id] = (s.destroyed![me.id] ?? []).filter((k, j, arr) => !(k === i && arr.indexOf(k) === j));
      log(s, `${me.name} reconstruye gratis una casa en ${cfg.board[i!].name}.`); fx({ targets: [], tiles: [i!] }); break;
    }
    case 'mirror':
      me.mirror = true; fx({ targets: [] }); log(s, `${me.name} activa el Espejo.`); break;
    case 'precisionDie': {
      const v = a.value; need(Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 6, 'Elige un valor del 1 al 6');
      me.rollMod = 'precise'; me.rollValue = v; fx({ targets: [] }); log(s, `${me.name} activa el Dado de precisión.`); break;
    }
    case 'emergencyBank': {
      const c = SPECIAL_CONFIG.emergencyBank; me.money += c.loan; me.loan = { amount: Math.floor((c.loan * (100 + c.interestPct)) / 100), left: c.turns };
      fx({ targets: [] }); log(s, `${me.name} recibe ${money(c.loan)} del Banco de emergencia (devolverá ${money(me.loan.amount)}).`); break;
    }
    case 'luckSteal': {
      const [t0] = rivals(a.targets, 1, 1); need(t0.specials.length > 0, 'Ese rival no tiene cartas');
      const victim = t0.mirror ? (t0.mirror = false, reflected = true, log(s, `¡Espejo! ${t0.name} devuelve el robo.`), me) : t0;
      const thief = victim.id === me.id ? t0 : me;
      if (victim.specials.length === 0) { fx({ targets: [t0.id], reflected }); break; }
      const k = Math.floor(rng() * victim.specials.length); const [card] = victim.specials.splice(k, 1);
      if (thief.specials.length < SPECIAL_CONFIG.maxHeld) thief.specials.push(card);
      log(s, `${thief.name} le roba una carta especial a ${victim.name}.`); fx({ targets: [victim.id], reflected }); break;
    }
    default: used = false;
  }
  if (used) { const j = me.specials.indexOf(a.card); if (j >= 0) me.specials.splice(j, 1); S(me).cards++; }
}

/* ───────── Temporizadores (los controla el servidor) ───────── */

/** Pausa de un bot entre acciones de gestión consecutivas del mismo turno. */
export const BOT_FOLLOWUP_MS = 450;
const secOf = (v: number | undefined, def: number) => (typeof v === 'number' && Number.isFinite(v) ? v : def);

/**
 * Fija la cuenta atrás oficial según la fase. La de gestión se conserva mientras dure el turno (no se reinicia
 * por construir o negociar), y la de lanzar se conserva hasta que haya un lanzamiento nuevo.
 * El margen inicial (`startsAt`) cubre la animación de la ficha: así la cuenta no corre mientras camina.
 */
export const actorOf = (s: GameState) => (s.phase === 'auction' && s.auction ? s.auction.active[s.auction.idx] : s.phase === 'debt' && s.debt ? s.debt.payer : s.players[s.turn]?.id);
export function armTimer(prev: GameState, s: GameState, cfg: Config, now: number) {
  if (s.phase === 'over') { s.timer = null; return; }
  const bot = s.players.find((p) => p.id === actorOf(s))?.bot;
  if (bot) { // los bots “piensan” un momento y el servidor juega por ellos al vencer este temporizador
    const k = s.phase === 'roll' ? 'roll' : s.phase === 'auction' ? 'auction' : 'manage';
    const moved = !!s.move && s.move.n !== (prev.move?.n ?? 0);
    const grace = moved ? Math.min(TIMER_CONFIG.graceMaxMs, TIMER_CONFIG.graceBaseMs + Math.min(s.move!.steps, 24) * TIMER_CONFIG.graceStepMs) : 0;
    // Varias acciones de gestión seguidas del mismo bot en el mismo turno (construir, hipotecar…): pausa corta, para que un bot rico no tarde más de un minuto en construir
    const followUp = !moved && s.phase === 'end' && prev.phase === 'end' && prev.turnCount === s.turnCount;
    s.timer = { kind: k, turn: s.turnCount, at: now, startsAt: now + grace, deadline: now + grace + (followUp ? Math.min(BOT_THINK_MS[bot], BOT_FOLLOWUP_MS) : BOT_THINK_MS[bot]) };
    return;
  }
  const kind = s.phase === 'roll' ? 'roll' : s.phase === 'auction' ? 'auction' : 'manage';
  const sec = kind === 'roll' ? secOf(cfg.rules.rollSeconds, TIMER_CONFIG.defaultRollSeconds)
    : kind === 'manage' ? secOf(cfg.rules.manageSeconds, TIMER_CONFIG.defaultManageSeconds) : TIMER_CONFIG.auctionSeconds;
  if (sec <= 0) { s.timer = null; return; }
  const t = prev.timer;
  const sameWindow = !!t && t.kind === kind && t.turn === s.turnCount && (kind === 'manage' || (kind === 'roll' && prev.phase === 'roll' && prev.doubles === s.doubles));
  if (sameWindow) { s.timer = t; return; }
  const moved = !!s.move && s.move.n !== (prev.move?.n ?? 0);
  const grace = moved ? Math.min(TIMER_CONFIG.graceMaxMs, TIMER_CONFIG.graceBaseMs + Math.min(s.move!.steps, 24) * TIMER_CONFIG.graceStepMs) : 0;
  s.timer = { kind, turn: s.turnCount, at: now, startsAt: now + grace, deadline: now + grace + sec * 1000 };
}

/** Siguiente jugada para reunir dinero cuando vence el tiempo con una deuda: casas primero, luego hipotecas. */
function liquidation(s: GameState, cfg: Config, payer: string): Action | null {
  const mine = Object.entries(s.props).filter(([, o]) => o.owner === payer).map(([k, o]) => ({ i: +k, o, t: cfg.board[+k] }));
  const sells = mine.filter((x) => x.o.houses > 0).sort((a, b) => (b.t.houseCost ?? 0) - (a.t.houseCost ?? 0) || b.o.houses - a.o.houses);
  for (const x of sells) { const a: Action = { type: 'sell', tile: x.i }; if (can(s, a, payer, cfg)) return a; }
  if (cfg.rules.mortgages) {
    const mortg = mine.filter((x) => !x.o.mortgaged && x.o.houses === 0).sort((a, b) => (b.t.price ?? 0) - (a.t.price ?? 0));
    for (const x of mortg) { const a: Action = { type: 'mortgage', tile: x.i }; if (can(s, a, payer, cfg)) return a; }
  }
  return null;
}

/**
 * El tiempo venció: el servidor resuelve la decisión pendiente con una alternativa válida.
 *  · lanzar → se lanza (con los modificadores activados) · comprar → no comprar (subasta si está activa)
 *  · subasta → el postor se retira · gestionar → termina el turno
 *  · deuda → se vende/hipoteca lo necesario y se paga; si no alcanza, bancarrota (el tiempo nunca perdona una deuda)
 */
export function applyTimeout(prev: GameState, cfg: Config, rng: Rng, now: number): { state: GameState; actor: string; action: Action } {
  const res = applyTimeoutCore(prev, cfg, rng, now);
  const who = res.actor; const p = res.state.players.find((x) => x.id === who);
  if (p && !p.bankrupt && !p.bot && res.state.phase !== 'over') { // inactividad: cada vencimiento suma un turno ausente
    p.idle = (prev.players.find((x) => x.id === who)?.idle ?? 0) + 1;
    if (p.idle >= IDLE_LIMIT) { idlePolicy(res.state, cfg, rng, p); armTimer(res.state, res.state, cfg, now); }
  }
  return res;
}
export const IDLE_LIMIT = 3;
/** Acciones máximas de un bot en un mismo turno (construir, hipotecar, pujar…). Una vuelta normal usa menos de 20. */
export const BOT_MAX_ACTIONS_PER_TURN = 120; // medido con 1 000 partidas: el turno más largo de un bot rico fue de 61 acciones (una casa por acción); 60 recortaba decisiones legítimas

/** La acción más conservadora que es legal ahora mismo para `pid`, o `null` si ninguna lo es (estado incoherente). Nunca lanza. */
export function safeAction(s: GameState, cfg: Config, pid: string): Action | null {
  const order: Action[] = s.phase === 'auction' ? [{ type: 'pass' }]
    : s.phase === 'buy' ? [{ type: 'decline' }]
    : s.phase === 'debt' ? [{ type: 'payDebt' }, { type: 'bankrupt' }]
    : s.phase === 'roll' ? [{ type: 'roll' }]
    : [{ type: 'endTurn' }];
  for (const a of order) if (can(s, a, pid, cfg)) return a;
  if (s.phase === 'debt') { const l = liquidation(s, cfg, pid); if (l) return l; }
  for (const a of [{ type: 'endTurn' }, { type: 'decline' }, { type: 'pass' }, { type: 'roll' }, { type: 'bankrupt' }, { type: 'resign' }] as Action[]) if (can(s, a, pid, cfg)) return a; // «resign» solo si el motor lo permite (no durante una subasta)
  return null;
}

/**
 * Cura estados incoherentes que dejarían la partida detenida para siempre (p. ej. fase «subasta» o «deuda» sin subasta ni deuda).
 * Devuelve el estado corregido o `null` si no hay nada que corregir. Es pura: no modifica `prev`.
 */
export function repairState(prev: GameState, cfg: Config, now: number): GameState | null {
  if (prev.phase === 'over') return null;
  const s = structuredClone(prev); let why: string | null = null;
  if (s.phase === 'auction' && (!s.auction || s.auction.active.length === 0)) { s.auction = null; settle(s); why = 'subasta sin subasta'; }
  else if (s.phase === 'debt' && !s.debt) { settle(s); why = 'deuda sin deuda'; }
  else if (s.phase === 'auction' && s.auction && !s.auction.active.every((id) => s.players.some((p) => p.id === id && !p.bankrupt))) {
    s.auction.active = s.auction.active.filter((id) => s.players.some((p) => p.id === id && !p.bankrupt)); s.auction.idx = 0;
    if (s.auction.leader && !s.auction.active.includes(s.auction.leader)) s.auction.leader = null;
    if (s.auction.active.length === 0) { s.auction = null; settle(s); } else finishAuction(s);
    why = 'subasta con jugadores eliminados';
  } else if (cur(s).bankrupt && s.phase !== 'over') { why = 'turno de un jugador eliminado'; s.phase = 'end'; advance(s, cfg, () => 0.5); }
  if (!why) return null;
  log(s, 'El servidor corrigió un estado inconsistente de la partida.'); s.seq++;
  armTimer(prev, s, cfg, now);
  return s;
}

/**
 * Igual que `applyTimeout`, pero GARANTIZA avance: si la decisión automática falla por un error inesperado (no por «todavía no vence»),
 * se aplica la acción segura y, si el estado mismo es incoherente, se repara. Así un fallo de la lógica de un bot nunca deja la partida
 * detenida en el mismo estado. Devuelve `recovered` con el motivo cuando tuvo que usar la salida segura (el servidor lo anota en su bitácora).
 */
export function applyTimeoutSafe(prev: GameState, cfg: Config, rng: Rng, now: number): { state: GameState; actor: string; action: Action; recovered?: string } {
  try { return applyTimeout(prev, cfg, rng, now); } catch (e) {
    if (e instanceof RuleError && /todavía no vence|No hay temporizador/.test(e.message)) throw e; // no es un fallo: aún no toca
    const who = actorOf(prev); const reason = (e as Error)?.message ?? String(e);
    if (!who || prev.phase === 'over') throw e;
    // 1) si el estado mismo es incoherente (la causa más probable de que el turno no avance), se repara sin eliminar a nadie
    const fixed = repairState(prev, cfg, now);
    if (fixed) return { state: fixed, actor: who, action: { type: 'repair' } as unknown as Action, recovered: `${reason} · estado reparado` };
    // 2) si no, la acción más conservadora que el motor acepte
    const a = safeAction(prev, cfg, who);
    if (a) {
      const st = applyAction(prev, a, who, cfg, rng, now);
      const bp = prev.players.find((p) => p.id === who);
      if (bp?.bot) st.botActs = { turn: prev.turnCount, n: (prev.botActs && prev.botActs.turn === prev.turnCount ? prev.botActs.n : 0) + 1 };
      return { state: st, actor: who, action: a, recovered: reason };
    }
    throw e;
  }
}

/** 3 turnos ausentes: en competitivo abandona (pierde); en casual un bot lo reemplaza si la sala lo permite, si no abandona. */
function idlePolicy(s: GameState, cfg: Config, rng: Rng, p: Player) {
  if (cfg.rules.mode !== 'competitive' && cfg.rules.botReplace) { p.bot = 'normal'; p.replaced = true; p.idle = 0; log(s, `${p.name} estuvo ausente: un bot toma su lugar.`); return; }
  log(s, `${p.name} estuvo ausente ${IDLE_LIMIT} turnos y abandona la partida.`); (s.left ??= []).push(p.id);
  const wasTurn = s.players[s.turn].id === p.id;
  const owed = s.debt && s.debt.payer === p.id ? s.debt.creditor : null;
  s.auction = null; s.trade = null; s.debt = null;
  const wasAuction = s.phase === 'auction', wasDebt = s.phase === 'debt';
  eliminate(s, p.id, owed);
  if (s.phase !== 'over' && wasTurn) { s.phase = 'end'; advance(s, cfg, rng); }
  else if (s.phase !== 'over' && (wasAuction || wasDebt)) settle(s); // se canceló una subasta o deuda que NO era del jugador en turno: sigue el turno de quien lo tiene (antes la fase se quedaba en «subasta» sin subasta y la partida no avanzaba nunca)
  s.seq++;
}
function applyTimeoutCore(prev: GameState, cfg: Config, rng: Rng, now: number): { state: GameState; actor: string; action: Action } {
  const t = prev.timer;
  const who = actorOf(prev); const bp = prev.players.find((p) => p.id === who);
  if (t && bp?.bot && prev.phase !== 'over') { // turno de un bot: juega con las mismas reglas que un humano
    need(now >= t.deadline, 'El tiempo todavía no vence');
    const acts = prev.botActs && prev.botActs.turn === prev.turnCount ? prev.botActs.n : 0;
    // Tope por turno: si un bot (por un fallo de su lógica) encadenara acciones sin terminar, se le cierra el turno. Nunca debería activarse.
    const fallback = (): Action => safeAction(prev, cfg, bp.id) ?? ({ type: prev.phase === 'auction' ? 'pass' : 'endTurn' } as Action);
    const a = acts >= BOT_MAX_ACTIONS_PER_TURN ? fallback() : (botStep(prev, cfg, bp.bot, bp.id) ?? fallback());
    const st = applyAction(prev, a, bp.id, cfg, rng, now);
    st.botActs = { turn: prev.turnCount, n: acts + 1 };
    return { state: st, actor: bp.id, action: a };
  }
  need(t && prev.phase !== 'over', 'No hay temporizador activo');
  need(now >= t!.deadline, 'El tiempo todavía no vence');
  const cp = prev.players[prev.turn];
  const run = (st: GameState, a: Action, who: string) => applyAction(st, a, who, cfg, rng, now);
  const warn = (st: GameState, text: string) => { const c = structuredClone(st); log(c, text); return c; };
  if (t!.kind === 'auction' && prev.auction) {
    const bidder = prev.auction.active[prev.auction.idx];
    const name = prev.players.find((p) => p.id === bidder)?.name ?? '';
    return { state: run(warn(prev, `⏱ ${name} no pujó a tiempo y se retira.`), { type: 'pass' }, bidder), actor: bidder, action: { type: 'pass' } };
  }
  if (prev.phase === 'roll') return { state: run(warn(prev, `⏱ ${cp.name} no lanzó a tiempo: se lanzan los dados automáticamente.`), { type: 'roll' }, cp.id), actor: cp.id, action: { type: 'roll' } };
  if (prev.phase === 'buy') return { state: run(warn(prev, `⏱ ${cp.name} no decidió a tiempo: no compra.`), { type: 'decline' }, cp.id), actor: cp.id, action: { type: 'decline' } };
  if (prev.phase === 'debt' && prev.debt) {
    const payer = prev.debt.payer; let st = warn(prev, `⏱ Se acabó el tiempo de ${cp.name}: la deuda se salda automáticamente.`);
    for (let i = 0; i < 200 && st.phase === 'debt' && st.debt && st.players.find((p) => p.id === payer)!.money < st.debt.amount; i++) {
      const a = liquidation(st, cfg, payer); if (!a) break; st = run(st, a, payer);
    }
    if (st.phase === 'debt' && st.debt) {
      const enough = st.players.find((p) => p.id === payer)!.money >= st.debt.amount;
      st = run(st, enough ? { type: 'payDebt' } : { type: 'bankrupt' }, payer);
    }
    return { state: st, actor: payer, action: { type: 'payDebt' } };
  }
  return { state: run(warn(prev, `⏱ Se acabó el tiempo de ${cp.name}: termina su turno.`), { type: 'endTurn' }, cp.id), actor: cp.id, action: { type: 'endTurn' } };
}

/** ¿Es legal esta acción ahora mismo? (usado por la interfaz para activar/desactivar botones) */
export function can(s: GameState, a: Action, actor: string, cfg: Config): boolean {
  try { applyAction(s, a, actor, cfg, () => 0.5); return true; } catch { return false; }
}
