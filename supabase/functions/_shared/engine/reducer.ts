import type { Action, Config, Fx, GameState, Player, PlayerInit, Tile, Trade } from './types.ts';
import { JAIL } from './defaults.ts';
import { SPECIALS, SPECIAL_CONFIG, SPECIAL_IDS, TIMER_CONFIG, type SpecialId } from './specials.ts';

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

export function createGame(init: PlayerInit[], cfg: Config, rng: Rng, now = 0): GameState {
  const shuffle = <T>(a: T[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  const players: Player[] = shuffle(init).map((p) => ({ ...p, money: cfg.rules.startMoney, pos: 0, inJail: false, jailTurns: 0, jailCards: 0, bankrupt: false, specials: [], potLeft: 0, doubleRent: false, rollMod: null }));
  const ids = (d: 'chance' | 'chest') => shuffle(cfg.cards.filter((c) => c.deck === d).map((c) => c.id));
  const s: GameState = {
    players, turn: 0, phase: 'roll', dice: null, doubles: 0, extra: false, props: {},
    decks: { chance: ids('chance'), chest: ids('chest') }, debt: null, auction: null,
    log: [`Empieza la partida. Turno de ${players[0].name}.`], winner: null, turnCount: 0, seq: 0, trade: null,
    timer: null, move: null, fx: null, rollKind: null,
  };
  armTimer({ ...s, timer: null }, s, cfg, now);
  return s;
}

/** Estados guardados antes de las cartas especiales no traen los campos nuevos: se completan sin cambiar nada más. */
function normalize(s: GameState) {
  for (const p of s.players) { p.specials ??= []; p.potLeft ??= 0; p.doubleRent ??= false; p.rollMod ??= null; }
  s.timer ??= null; s.move ??= null; s.fx ??= null; s.rollKind ??= null;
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
function charge(s: GameState, payerId: string, amount: number, creditor: string | null, move?: number, rent = false): boolean {
  const p = pl(s, payerId);
  if (amount <= 0) return true;
  if (p.money >= amount) { p.money -= amount; if (creditor) pl(s, creditor).money += amount; return true; }
  s.debt = { payer: payerId, amount, creditor, move, rent }; s.phase = 'debt';
  log(s, `${p.name} debe ${money(amount)} y no tiene suficiente dinero.`);
  return false;
}

function sendToJail(s: GameState, p: Player) {
  p.pos = JAIL; p.inJail = true; p.jailTurns = 0; s.extra = false;
  log(s, `${p.name} va a la cárcel.`);
}

function moveTo(s: GameState, cfg: Config, rng: Rng, dest: number, collect: boolean, depth = 0, dir: 1 | -1 = 1) {
  const p = cur(s);
  if (collect && dest < p.pos) { p.money += cfg.rules.goSalary; log(s, `${p.name} pasa por la Salida y cobra ${money(cfg.rules.goSalary)}.`); }
  const steps = dir === 1 ? (dest - p.pos + 40) % 40 : (p.pos - dest + 40) % 40;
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
      if (charge(s, p.id, rent, o.owner, undefined, true)) { potBonus(s, o.owner, rent); settle(s); }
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
  if (kind === 'chest' && cfg.rules.specialCards !== false && p.specials.length < SPECIAL_CONFIG.maxHeld && rng() < SPECIAL_CONFIG.drawChance) {
    const sp = pickSpecial(rng); p.specials.push(sp);
    s.fx = { id: (s.fx?.id ?? 0) + 1, kind: 'draw', player: p.id, special: sp };
    log(s, `${p.name} saca la carta especial ${SPECIALS[sp].name} del Cofre de Comunidad y la guarda.`);
    return settle(s);
  }
  const id = deck.shift();
  const card = id ? cfg.cards.find((c) => c.id === id) : undefined;
  if (!card) return settle(s);
  log(s, `${p.name} saca una carta: ${card.text}`);
  if (kind === 'chest') s.fx = { id: (s.fx?.id ?? 0) + 1, kind: 'draw', player: p.id, text: card.text };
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
    case 'moveBack': return moveTo(s, cfg, rng, (((p.pos - (card.amount ?? 3)) % 40) + 40) % 40, false, depth + 1, -1);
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
  p.money = 0; p.jailCards = 0; p.specials = []; p.potLeft = 0; p.doubleRent = false; p.rollMod = null;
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
  s.phase = 'roll'; s.doubles = 0; s.extra = false; s.dice = null; s.turnCount++; s.trade = null; s.rollKind = null;
  if (cur(s).potLeft > 0) cur(s).potLeft--; // Pot of Gold: un turno propio menos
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

/** Aplica una acción. `now` (ms) solo sirve para fijar la cuenta atrás oficial; las reglas no dependen del reloj. */
export function applyAction(prev: GameState, a: Action, actor: string, cfg: Config, rng: Rng, now = 0): GameState {
  const s = applyCore(prev, a, actor, cfg, rng);
  armTimer(prev, s, cfg, now);
  return s;
}

function applyCore(prev: GameState, a: Action, actor: string, cfg: Config, rng: Rng): GameState {
  const s: GameState = structuredClone(prev); normalize(s);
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
      const mod = p.inJail ? null : p.rollMod; p.rollMod = null; s.rollKind = mod;
      if (mod === 'anti') { // Antidado: un solo dado y se retrocede; sin dinero por la Salida ni dobles
        const d = 1 + Math.floor(rng() * SPECIAL_CONFIG.antidado.sides);
        s.dice = [d, 0]; s.extra = false;
        log(s, `${p.name} usa Antidado: saca ${d} y retrocede ${d} casilla${d === 1 ? '' : 's'}.`);
        moveTo(s, cfg, rng, (((p.pos - d) % 40) + 40) % 40, false, 0, -1);
        return done(s);
      }
      const d1 = die(rng), d2 = die(rng), dbl = d1 === d2;
      s.dice = [d1, d2]; s.extra = false;
      const steps = mod === 'double' ? (d1 + d2) * SPECIAL_CONFIG.pasoDoble.multiplier : d1 + d2;
      log(s, mod === 'double' ? `${p.name} usa Paso Doble: saca ${d1} y ${d2} y avanza ${steps} casillas.` : `${p.name} saca ${d1} y ${d2}.`);
      const dest = (p.pos + steps) % 40;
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
      if (d!.rent && d!.creditor) potBonus(s, d!.creditor, d!.amount);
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
    case 'useSpecial': {
      const why = specialBlock(s, cfg, actor, a.card); need(!why, why ?? '');
      useSpecial(s, cfg, me, a);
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

/* ───────── Cartas especiales ───────── */

function pickSpecial(rng: Rng): SpecialId {
  const total = SPECIAL_IDS.reduce((n, id) => n + SPECIAL_CONFIG.weights[id], 0);
  let r = rng() * total;
  for (const id of SPECIAL_IDS) { r -= SPECIAL_CONFIG.weights[id]; if (r < 0) return id; }
  return SPECIAL_IDS[0];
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
  if (card === 'potOfGold' && (me.potLeft ?? 0) > 0) return 'Ya está activa';
  if ((card === 'deathNote' || card === 'bazooka') && !s.players.some((p) => !p.bankrupt && p.id !== actor)) return 'No hay rivales';
  void cfg; return null;
}

const circ = (a: number, b: number) => { const d = Math.abs(a - b) % 40; return Math.min(d, 40 - d); };
/** Casilla con casas del jugador más cercana a su ficha (empate: la que está más adelante, luego la de menor número). */
function nearestHouseTile(s: GameState, pid: string, pos: number): number | null {
  let best: number | null = null; let key: [number, number, number] = [99, 99, 99];
  for (const [k, o] of Object.entries(s.props)) {
    if (o.owner !== pid || o.houses <= 0) continue;
    const i = +k; const cand: [number, number, number] = [circ(i, pos), (i - pos + 40) % 40, i];
    if (cand[0] < key[0] || (cand[0] === key[0] && (cand[1] < key[1] || (cand[1] === key[1] && cand[2] < key[2])))) { best = i; key = cand; }
  }
  return best;
}

function useSpecial(s: GameState, cfg: Config, me: Player, a: Extract<Action, { type: 'useSpecial' }>) {
  const idx = me.specials.indexOf(a.card);
  const rivals = (ids: unknown, min: number, max: number): Player[] => {
    need(Array.isArray(ids) && ids.length >= min && ids.length <= max, max === 1 ? 'Elige a un rival' : `Elige de ${min} a ${max} rivales`);
    const list = ids as unknown[]; need(new Set(list).size === list.length, 'Rival repetido');
    return list.map((id) => { const t = s.players.find((p) => p.id === id); need(t && !t.bankrupt && t.id !== me.id, 'Rival inválido'); return t as Player; });
  };
  const fx = (f: Omit<Extract<Fx, { kind: 'use' }>, 'id' | 'kind' | 'player' | 'special'>) => { s.fx = { id: (s.fx?.id ?? 0) + 1, kind: 'use', player: me.id, special: a.card, ...f }; };
  let used = true;
  switch (a.card) {
    case 'potOfGold':
      me.potLeft = SPECIAL_CONFIG.potOfGold.turns; fx({ targets: [] });
      log(s, `${me.name} activa Pot of Gold: +${SPECIAL_CONFIG.potOfGold.rentBonusPct} % en alquileres durante ${SPECIAL_CONFIG.potOfGold.turns} turnos.`); break;
    case 'antidado':
      me.rollMod = 'anti'; fx({ targets: [] }); log(s, `${me.name} activa Antidado: su próximo lanzamiento será hacia atrás.`); break;
    case 'pasoDoble':
      me.rollMod = 'double'; fx({ targets: [] }); log(s, `${me.name} activa Paso Doble: su próximo lanzamiento avanza el doble.`); break;
    case 'deathNote': {
      const [t] = rivals(a.targets, 1, 1);
      need(a.choice === 'rent' || a.choice === 'jail' || a.choice === 'money', 'Elige una de las tres condenas');
      let lost = 0;
      if (a.choice === 'rent') { t.doubleRent = true; log(s, `${me.name} escribe en la Death Note: ${t.name} pagará el doble en su próximo alquiler.`); }
      else if (a.choice === 'jail') {
        const from = t.pos; t.pos = JAIL; t.inJail = true; t.jailTurns = 0;
        s.move = { n: (s.move?.n ?? 0) + 1, pl: t.id, from, to: JAIL, dir: 1, steps: 99 }; // 99 = salto directo (no camina)
        log(s, `${me.name} escribe en la Death Note: ${t.name} va directo a la cárcel.`);
      } else {
        lost = Math.floor((t.money * SPECIAL_CONFIG.deathNote.moneyLossPct) / 100); t.money -= lost;
        log(s, `${me.name} escribe en la Death Note: ${t.name} pierde ${money(lost)} (${SPECIAL_CONFIG.deathNote.moneyLossPct} % de su dinero).`);
      }
      fx({ targets: [t.id], choice: a.choice, lost }); break;
    }
    case 'bazooka': {
      const ts = rivals(a.targets, 1, SPECIAL_CONFIG.bazooka.maxTargets);
      let lost = 0;
      for (const t of ts) { const l = Math.min(SPECIAL_CONFIG.bazooka.moneyLoss, t.money); t.money -= l; lost += l; }
      // Casas: primero una por rival (la más cercana a su ficha); si sobra cupo, más del rival que aún tenga.
      const tiles: number[] = []; let quota = SPECIAL_CONFIG.bazooka.maxHouses;
      while (quota > 0) {
        let hit = false;
        for (const t of ts) {
          if (quota <= 0) break;
          const i = nearestHouseTile(s, t.id, t.pos); if (i === null) continue;
          s.props[i].houses--; tiles.push(i); quota--; hit = true;
        }
        if (!hit) break;
      }
      log(s, `${me.name} dispara el Bazooka contra ${ts.map((t) => t.name).join(' y ')}: ${money(lost)} perdidos y ${tiles.length} casa${tiles.length === 1 ? '' : 's'} destruida${tiles.length === 1 ? '' : 's'}${tiles.length ? ` (${[...new Set(tiles)].map((i) => cfg.board[i].name).join(', ')})` : ''}.`);
      fx({ targets: ts.map((t) => t.id), tiles, lost }); break;
    }
    default: used = false;
  }
  if (used) me.specials.splice(idx, 1);
}

/* ───────── Temporizadores (los controla el servidor) ───────── */

const secOf = (v: number | undefined, def: number) => (typeof v === 'number' && Number.isFinite(v) ? v : def);

/**
 * Fija la cuenta atrás oficial según la fase. La de gestión se conserva mientras dure el turno (no se reinicia
 * por construir o negociar), y la de lanzar se conserva hasta que haya un lanzamiento nuevo.
 * El margen inicial (`startsAt`) cubre la animación de la ficha: así la cuenta no corre mientras camina.
 */
export function armTimer(prev: GameState, s: GameState, cfg: Config, now: number) {
  if (s.phase === 'over') { s.timer = null; return; }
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
  const t = prev.timer;
  need(t && prev.phase !== 'over', 'No hay temporizador activo');
  need(now >= t!.deadline, 'El tiempo todavía no vence');
  const cp = prev.players[prev.turn];
  const run = (st: GameState, a: Action, who: string) => applyAction(st, a, who, cfg, rng, now);
  const warn = (st: GameState, text: string) => { const c = structuredClone(st); c.log.push(text); return c; };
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
