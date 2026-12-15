import type { Action, Config, GameState, Player, PlayerInit, Tile, Trade } from './types.ts';
import { JAIL } from './defaults.ts';

type Rng = () => number;
const err = (m: string): never => { throw new Error(m); };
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

export function createGame(init: PlayerInit[], cfg: Config, rng: Rng): GameState {
  const shuffle = <T>(a: T[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  const players: Player[] = shuffle(init).map((p) => ({ ...p, money: cfg.rules.startMoney, pos: 0, inJail: false, jailTurns: 0, jailCards: 0, bankrupt: false }));
  const ids = (d: 'chance' | 'chest') => shuffle(cfg.cards.filter((c) => c.deck === d).map((c) => c.id));
  return {
    players, turn: 0, phase: 'roll', dice: null, doubles: 0, extra: false, props: {},
    decks: { chance: ids('chance'), chest: ids('chest') }, debt: null, auction: null,
    log: [`Empieza la partida. Turno de ${players[0].name}.`], winner: null, turnCount: 0, seq: 0, trade: null,
  };
}

export function rentFor(s: GameState, cfg: Config, i: number, diceSum: number): number {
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
function charge(s: GameState, payerId: string, amount: number, creditor: string | null, move?: number): boolean {
  const p = pl(s, payerId);
  if (amount <= 0) return true;
  if (p.money >= amount) { p.money -= amount; if (creditor) pl(s, creditor).money += amount; return true; }
  s.debt = { payer: payerId, amount, creditor, move }; s.phase = 'debt';
  log(s, `${p.name} debe ${money(amount)} y no tiene suficiente dinero.`);
  return false;
}

function sendToJail(s: GameState, p: Player) {
  p.pos = JAIL; p.inJail = true; p.jailTurns = 0; s.extra = false;
  log(s, `${p.name} va a la cárcel.`);
}

function moveTo(s: GameState, cfg: Config, rng: Rng, dest: number, collect: boolean, depth = 0) {
  const p = cur(s);
  if (collect && dest < p.pos) { p.money += cfg.rules.goSalary; log(s, `${p.name} pasa por la Salida y cobra ${money(cfg.rules.goSalary)}.`); }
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
      const rent = rentFor(s, cfg, p.pos, s.dice ? s.dice[0] + s.dice[1] : 7);
      log(s, `${p.name} paga ${money(rent)} de alquiler a ${pl(s, o.owner).name} por ${t.name}.`);
      if (charge(s, p.id, rent, o.owner)) settle(s);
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
  const id = deck.shift();
  const card = id ? cfg.cards.find((c) => c.id === id) : undefined;
  if (!card) return settle(s);
  log(s, `${p.name} saca una carta: ${card.text}`);
  if (card.effect !== 'jailFree') deck.push(card.id);
  const others = alive(s).filter((o) => o.id !== p.id);
  switch (card.effect) {
    case 'money': {
      const a = card.amount ?? 0;
      if (a >= 0) { p.money += a; return settle(s); }
      if (charge(s, p.id, -a, null)) settle(s);
      return;
    }
    case 'moveTo': return moveTo(s, cfg, rng, Math.min(39, Math.max(0, card.to ?? 0)), true, depth + 1);
    case 'moveBack': return moveTo(s, cfg, rng, (((p.pos - (card.amount ?? 3)) % 40) + 40) % 40, false, depth + 1);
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
  p.bankrupt = true;
  if (creditor) pl(s, creditor).money += p.money;
  p.money = 0; p.jailCards = 0;
  for (const [k, o] of Object.entries(s.props)) {
    if (o.owner !== pid) continue;
    if (creditor) s.props[+k] = { owner: creditor, houses: 0, mortgaged: o.mortgaged };
    else delete s.props[+k];
  }
  if (s.trade && (s.trade.from === pid || s.trade.to === pid)) s.trade = null;
  log(s, `${p.name} queda eliminado${creditor ? ` y entrega todo a ${pl(s, creditor).name}` : ''}.`);
  const left = alive(s);
  if (left.length === 1) { s.winner = left[0].id; s.phase = 'over'; log(s, `¡${left[0].name} gana la partida!`); }
}

function advance(s: GameState, cfg: Config) {
  do { s.turn = (s.turn + 1) % s.players.length; } while (cur(s).bankrupt);
  s.phase = 'roll'; s.doubles = 0; s.extra = false; s.dice = null; s.turnCount++; s.trade = null;
  const max = cfg.rules.maxTurns;
  if (max > 0 && s.turnCount >= max * s.players.length) {
    const best = alive(s).sort((a, b) => netWorth(s, cfg, b) - netWorth(s, cfg, a))[0];
    s.winner = best.id; s.phase = 'over';
    log(s, `Se alcanzó el límite de turnos. ¡${best.name} gana con mayor patrimonio!`);
  } else log(s, `Turno de ${cur(s).name}.`);
}

function finishAuction(s: GameState) {
  const a = s.auction!;
  if (a.active.length === 0) { log(s, 'Nadie pujó. La propiedad sigue libre.'); s.auction = null; return settle(s); }
  if (a.active.length === 1 && a.leader === a.active[0]) {
    const w = pl(s, a.leader);
    w.money -= a.bid; s.props[a.tile] = { owner: w.id, houses: 0, mortgaged: false };
    log(s, `${w.name} gana la subasta por ${money(a.bid)}.`);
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
      need(Number.isInteger(i) && i >= 0 && i < 40, 'Casilla inválida');
      need(s.props[i]?.owner === owner, 'Una propiedad ya no pertenece a quien la ofrece');
      const tl = cfg.board[i];
      if (tl.type === 'property') need(groupIds(cfg, tl.color).every((k) => (s.props[k]?.houses ?? 0) === 0), `Hay construcciones en el grupo de ${tl.name}: véndelas antes`);
    }
  };
  chk(t.give, t.from); chk(t.get, t.to);
}

export function applyAction(prev: GameState, a: Action, actor: string, cfg: Config, rng: Rng): GameState {
  const s: GameState = structuredClone(prev);
  need(s.phase !== 'over', 'La partida ya terminó');
  const me = pl(s, actor);
  need(!me.bankrupt, 'Estás eliminado');
  const isTurn = cur(s).id === actor;
  const p = cur(s);
  const ownTile = (i: unknown) => {
    need(Number.isInteger(i) && (i as number) >= 0 && (i as number) < 40, 'Casilla inválida');
    const o = s.props[i as number];
    need(o && o.owner === actor, 'Esa propiedad no es tuya');
    return { i: i as number, t: cfg.board[i as number], o };
  };

  switch (a.type) {
    case 'roll': {
      need(isTurn, 'No es tu turno'); need(s.phase === 'roll', 'No puedes lanzar los dados ahora');
      const d1 = die(rng), d2 = die(rng), dbl = d1 === d2;
      s.dice = [d1, d2]; s.extra = false;
      log(s, `${p.name} saca ${d1} y ${d2}.`);
      const dest = (p.pos + d1 + d2) % 40;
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
      const t = cfg.board[p.pos]; const price = t.price ?? 0;
      need(p.money >= price, 'No tienes dinero suficiente');
      p.money -= price; s.props[p.pos] = { owner: p.id, houses: 0, mortgaged: false };
      log(s, `${p.name} compra ${t.name} por ${money(price)}.`); settle(s); return done(s);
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
      const { i, t, o } = ownTile(a.tile);
      need(t.type === 'property', 'Solo se construye en propiedades de color');
      need(ownsGroup(s, cfg, actor, t.color), 'Necesitas todo el grupo de color');
      const g = groupIds(cfg, t.color);
      need(g.every((k) => !s.props[k].mortgaged), 'Hay propiedades hipotecadas en el grupo');
      need(o.houses < 5, 'Ya tiene hotel');
      need(g.every((k) => s.props[k].houses >= o.houses), 'Construye de forma pareja en el grupo');
      const cost = t.houseCost ?? 0; need(p.money >= cost, 'No tienes dinero suficiente');
      p.money -= cost; o.houses++;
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
      me.money -= d!.amount; if (d!.creditor) pl(s, d!.creditor).money += d!.amount;
      s.debt = null; log(s, `${me.name} salda su deuda.`);
      if (d!.move !== undefined) moveTo(s, cfg, rng, (p.pos + d!.move) % 40, true); else settle(s);
      return done(s);
    }
    case 'bankrupt': {
      const d = s.debt; need(s.phase === 'debt' && d && d.payer === actor, 'Solo puedes declararte en bancarrota con una deuda pendiente');
      eliminate(s, actor, d!.creditor); s.debt = null;
      if (s.phase !== 'over') advance(s, cfg);
      return done(s);
    }
    case 'endTurn': {
      need(isTurn && s.phase === 'end', 'No puedes terminar el turno ahora');
      advance(s, cfg); return done(s);
    }
    case 'resign': {
      need(s.phase !== 'auction', 'No puedes abandonar durante una subasta');
      eliminate(s, actor, null);
      if (s.phase !== 'over' && isTurn) { s.debt = null; advance(s, cfg); }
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
    case 'acceptTrade': {
      const tr = s.trade; need(tr && tr.to === actor, 'No tienes ofertas pendientes'); need(s.phase !== 'auction', 'No durante una subasta');
      checkTrade(s, cfg, tr!);
      const from = pl(s, tr!.from), to = pl(s, tr!.to);
      from.money += tr!.getMoney - tr!.giveMoney; to.money += tr!.giveMoney - tr!.getMoney;
      tr!.give.forEach((i) => (s.props[i].owner = to.id)); tr!.get.forEach((i) => (s.props[i].owner = from.id));
      s.trade = null; log(s, `${to.name} acepta el trato de ${from.name}.`); return done(s);
    }
    case 'rejectTrade': { need(s.trade && s.trade.to === actor, 'No tienes ofertas pendientes'); s.trade = null; log(s, `${me.name} rechaza el trato.`); return done(s); }
    case 'cancelTrade': { need(s.trade && s.trade.from === actor, 'No tienes ofertas enviadas'); s.trade = null; log(s, `${me.name} cancela su oferta.`); return done(s); }
    default: return err('Acción desconocida');
  }
}

function done(s: GameState, _?: unknown): GameState { s.seq++; return s; }

/** ¿Es legal esta acción ahora mismo? (usado por la interfaz para activar/desactivar botones) */
export function can(s: GameState, a: Action, actor: string, cfg: Config): boolean {
  try { applyAction(s, a, actor, cfg, () => 0.5); return true; } catch { return false; }
}
