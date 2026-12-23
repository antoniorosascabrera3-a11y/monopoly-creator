// Idiomas: los diccionarios están completos y coherentes, y todo lo que el juego muestra (pantallas, catálogo, mapas, cartas, registro de la
// partida y errores del servidor) se traduce en los 5 idiomas. Lo que sale en español dentro de una línea traducida se detecta con un
// "diccionario marcado": cada texto traducido va entre ⟦ ⟧, así que lo que queda fuera de las marcas es texto que no se tradujo.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import * as E from '@engine/index.ts';
import { detectLang, displayName, errText, fmtNum, getLang, installDict, isLang, LANGS, protectNames, setLang, t, T, tServer, type Dict } from '../src/lib/i18n';
import en from '../src/i18n/en';
import pt from '../src/i18n/pt';
import fr from '../src/i18n/fr';
import de from '../src/i18n/de';
import itDict from '../src/i18n/it';

const ROOT = resolve(__dirname, '..');
const DICTS = { en, pt, fr, de, it: itDict } as const;
type Tr = keyof typeof DICTS;
const TRS = Object.keys(DICTS) as Tr[];
const ph = (s: string) => (s.match(/\{[A-Za-z0-9_]+\}/g) ?? []).sort().join(' ');
const hasWords = (s: string) => /[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,}/.test(s.replace(/\{[A-Za-z0-9_]+\}/g, ''));

beforeEach(() => { installDict('es', {}); protectNames([]); });
afterAll(() => { installDict('es', {}); protectNames([]); });

function walk(dir: string, ok: (f: string) => boolean, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) { const p = join(dir, n); if (statSync(p).isDirectory()) walk(p, ok, out); else if (ok(p)) out.push(p); }
  return out;
}

// ── Lectura de textos en el código fuente ─────────────────────────────────────────────────────────────────────────────────────────────────
const ESC: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', '0': '\0' };
function unescape(body: string): string {
  return body.replace(/\\(u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|\r?\n|[\s\S])/g, (m: string, g: string, cp?: string, u4?: string, x2?: string) => {
    if (cp) return String.fromCodePoint(parseInt(cp, 16));
    if (u4) return String.fromCharCode(parseInt(u4, 16));
    if (x2) return String.fromCharCode(parseInt(x2, 16));
    if (/^\r?\n$/.test(g)) return '';
    return ESC[g] ?? g;
  });
}
/** Índice siguiente a la cadena (comillas simples, dobles o plantilla) que empieza en `i`. */
function skipString(src: string, i: number): number {
  const q = src[i];
  for (let j = i + 1; j < src.length; j++) {
    const c = src[j];
    if (c === '\\') { j++; continue; }
    if (c === q) return j + 1;
    if (q === '`' && c === '$' && src[j + 1] === '{') j = skipBraces(src, j + 1) - 1;
  }
  return src.length;
}
/** Índice siguiente a la llave que cierra la que está en `i`. */
function skipBraces(src: string, i: number): number {
  let d = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === "'" || c === '"' || c === '`') { j = skipString(src, j) - 1; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) return j + 1; }
  }
  return src.length;
}
/** Argumentos de primer nivel de la llamada cuyo paréntesis de apertura está en `open`. */
function callArgs(src: string, open: number): string[] {
  const args: string[] = []; let d = 0; let start = open + 1;
  for (let j = open; j < src.length; j++) {
    const c = src[j];
    if (c === "'" || c === '"' || c === '`') { j = skipString(src, j) - 1; continue; }
    if (c === '/' && src[j + 1] === '/') { const e = src.indexOf('\n', j); if (e < 0) break; j = e; continue; }
    if (c === '/' && src[j + 1] === '*') { const e = src.indexOf('*/', j); if (e < 0) break; j = e + 1; continue; }
    if (c === '(' || c === '[' || c === '{') d++;
    else if (c === ')' || c === ']' || c === '}') { d--; if (d === 0) { args.push(src.slice(start, j)); return args; } }
    else if (c === ',' && d === 1) { args.push(src.slice(start, j)); start = j + 1; }
  }
  return args;
}
/** Un argumento que es solo un texto (o una plantilla: `${…}` pasa a ser {0}, {1}…). Si es otra cosa (variable, suma, condicional) devuelve null. */
function textOf(arg: string, numbered: boolean): string | null {
  const a = arg.trim(); const q = a[0];
  if ((q !== "'" && q !== '"' && q !== '`') || skipString(a, 0) !== a.length) return null;
  const body = a.slice(1, -1);
  if (q !== '`') return unescape(body);
  let n = 0; let out = '';
  for (let j = 0; j < body.length; j++) {
    if (body[j] === '\\') { out += body[j] + (body[j + 1] ?? ''); j++; continue; }
    if (body[j] === '$' && body[j + 1] === '{') { if (!numbered) return null; const e = skipBraces(body, j + 1); out += `{${n++}}`; j = e - 1; continue; }
    out += body[j];
  }
  return unescape(out);
}
/** Llamadas `name(…)` sueltas (no `x.name(`, no `fooname(`) y el argumento número `at`. */
function callsTo(src: string, name: string, at: number, numbered: boolean): string[] {
  const out: string[] = []; const re = new RegExp(`(?<![\\w$.])${name}\\(`, 'g'); let m: RegExpExecArray | null;
  while ((m = re.exec(src))) { const v = textOf(callArgs(src, m.index + m[0].length - 1)[at] ?? '', numbered); if (v !== null) out.push(v); }
  return out;
}

// ── Diccionarios ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('idiomas · diccionarios', () => {
  it('hay español y 5 idiomas más, cada uno con su código regional', () => {
    expect(LANGS.map((l) => l.id)).toEqual(['es', 'en', 'pt', 'fr', 'de', 'it']);
    expect(new Set(LANGS.map((l) => l.locale)).size).toBe(6);
    for (const l of LANGS) { expect(isLang(l.id)).toBe(true); expect(l.native.length).toBeGreaterThan(2); }
    expect(isLang('xx')).toBe(false); expect(isLang(undefined)).toBe(false);
  });
  it('los cinco diccionarios tienen exactamente las mismas claves', () => {
    const base = Object.keys(en).sort();
    expect(base.length).toBeGreaterThan(2000);
    for (const l of TRS) expect(Object.keys(DICTS[l]).sort(), l).toEqual(base);
  });
  it('cada traducción conserva los marcadores de su clave, no está vacía y las claves no llevan espacios al borde', () => {
    const bad: string[] = [];
    for (const l of TRS) for (const [k, v] of Object.entries(DICTS[l])) {
      if (!v.trim()) bad.push(`${l}: vacía → ${k}`);
      else if (ph(k) !== ph(v)) bad.push(`${l}: marcadores distintos → ${k} ⇒ ${v}`);
      if (l === 'en' && k !== k.trim()) bad.push(`clave con espacios al borde: ${JSON.stringify(k)}`);
      if (/[¦⟦⟧]/.test(v)) bad.push(`${l}: símbolo reservado en ${k}`);
    }
    expect(bad).toEqual([]);
  });
  it('no hay traducciones copiadas del español en masa (las idénticas son nombres propios, marcas, siglas…)', () => {
    for (const l of TRS) {
      const all = Object.entries(DICTS[l]); const same = all.filter(([k, v]) => k === v).length / all.length;
      expect(same, `${l}: ${(same * 100).toFixed(1)} % idénticas al español`).toBeLessThan(0.3);
    }
  });
  it('los idiomas se cargan con setLang y cambian los textos y el formato de números', async () => {
    for (const l of TRS) {
      expect(await setLang(l)).toBe(true); expect(getLang()).toBe(l);
      expect(t('Comprar')).toBe(DICTS[l]['Comprar']);
    }
    await setLang('de'); expect(fmtNum(1234567.5)).toBe('1.234.567,5');
    await setLang('en'); expect(fmtNum(1234567.5)).toBe('1,234,567.5');
    expect(await setLang('es')).toBe(true); expect(t('Comprar')).toBe('Comprar');
  });
});

// ── Textos de pantalla ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('idiomas · textos de las pantallas', () => {
  const found = new Map<string, string>();
  for (const f of walk(join(ROOT, 'src'), (p) => /\.tsx?$/.test(p) && !/[\\/]i18n[\\/]/.test(p) && !/[\\/]lib[\\/]i18n\.ts$/.test(p))) {
    const src = readFileSync(f, 'utf8');
    for (const name of ['t', 'T']) for (const k of callsTo(src, name, 0, false)) if (hasWords(k) && !found.has(k)) found.set(k, relative(ROOT, f));
  }
  it('se encuentran los textos t(…) del código (la prueba no está vacía)', () => { expect(found.size).toBeGreaterThan(800); });
  for (const l of TRS) it(`${l}: todos los textos de pantalla tienen traducción con los mismos marcadores`, () => {
    const bad: string[] = [];
    for (const [k, file] of found) {
      const v = DICTS[l][k.trim()];
      if (v === undefined) bad.push(`falta: «${k}» (${file})`);
      else if (ph(k) !== ph(v)) bad.push(`marcadores distintos: «${k}» ⇒ «${v}» (${file})`);
    }
    expect(bad).toEqual([]);
  });
});

// ── Catálogo y mapas ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const BOARDS: { id: string; cfg: () => E.Config }[] = [
  { id: 'classic', cfg: () => E.classicConfig() }, { id: 'extended', cfg: () => E.extendedConfig() },
  ...E.THEME_ORDER.map((id) => ({ id: String(id), cfg: () => E.themeConfig(id) })),
];
/** Palabras genéricas en español que, dentro de un nombre de casilla, obligan a que el nombre tenga traducción (o una decisión explícita de dejarlo igual). */
const ES_NAME = /(^|[\s/])(Aeropuerto|Avenida|Calle|Plaza|Parque|Puente|Estación|Museo|Catedral|Lago|Río|Torre|Tren|Metro|Puerto|Barrio|Teatro|Casa|Jardín|Memorial|Universidad|Capitolio|Autopista|Interestatal|Ruta|Ferri|Tranvía|Cementerio|Biblioteca|Acuario|Festival|Desfile|Playa|Monte|Valle|Bosque|Volcanes|Gran|Isla|Islas|Cueva|Fuentes|Salón|Tiendas|Capilla|Letrero|Paseo|Estatua|Quinta|Instituto|Estudios|Distrito|Observatorio|Velódromo|Aérea|Estanque|Pantanos|Corte|Galería|Siete|Barcos|Carrozas|Muelle|Palacio|Monumento|Casino|Estadio|Mercado|Zoológico|Santa|Filadelfia|Malibú|Nueva|Salida|Cárcel|Impuesto|Suerte|Cofre)(?=[\s/,]|$)|\b(de|del|la|las|los|el|y)\b/;
const tileNames = () => { const s = new Set<string>(); for (const b of BOARDS) for (const x of b.cfg().board) s.add(x.name); return s; };

function catalog(): Map<string, string> {
  const out = new Map<string, string>(); const add = (s: unknown, src: string) => { if (typeof s === 'string' && s.trim() && !out.has(s.trim())) out.set(s.trim(), src); };
  for (const it of E.SHOP) { add(it.name, 'tienda'); if (it.type === 'title') add(it.value, 'título'); }
  for (const p of E.PIECES) { add(p.name, 'pieza'); add((p as { desc?: string }).desc, 'pieza (descripción)'); }
  for (const x of E.TRAILS) { add(x.name, 'estela'); add(x.desc, 'estela (descripción)'); }
  for (const x of E.WIN_FX) { add(x.name, 'efecto de victoria'); add(x.desc, 'efecto de victoria (descripción)'); }
  for (const x of E.ROLL_SONGS) { add(x.name, 'sonido'); add(x.desc, 'sonido (descripción)'); add(x.genre, 'género'); }
  for (const x of E.EMOTE_PACKS) { add(x.name, 'paquete de emotes'); add(x.desc, 'paquete de emotes (descripción)'); }
  for (const x of E.RANKS) add(x.name, 'rango');
  for (const x of E.STREAK_TIERS) add(x.title, 'racha');
  for (const x of E.ACHIEVEMENTS) { add(x.name, 'logro'); add(x.text, 'logro (texto)'); }
  for (const x of [...E.DAILY_POOL, ...E.WEEKLY_POOL]) add(x.text, 'misión');
  for (const x of Object.values(E.MODES)) { add(x.name, 'modo'); add(x.text, 'modo (texto)'); }
  for (const x of Object.values(E.EVENT_CONFIG)) { add(x.name, 'evento'); add(x.text, 'evento (texto)'); }
  for (const x of Object.values(E.SPECIALS)) { add(x.name, 'carta especial'); add(x.short, 'carta especial (corto)'); add(x.text, 'carta especial (texto)'); }
  for (const x of Object.values(E.THEMES)) { add(x.name, 'mapa'); add(x.desc, 'mapa (descripción)'); }
  for (const x of E.DIAMOND_PACKS) add(x.name, 'paquete de diamantes');
  const generic = new Set(['go', 'chest', 'chance', 'tax', 'jail', 'parking', 'gotojail']);
  for (const b of BOARDS) for (const x of b.cfg().board) { if (generic.has(x.type) || b.id === 'classic' || x.type === 'utility') add(x.name, 'casilla ' + b.id); }
  return out;
}

describe('idiomas · catálogo, mapas y cartas', () => {
  const cat = catalog();
  it('se enumeran los textos del catálogo (la prueba no está vacía)', () => { expect(cat.size).toBeGreaterThan(450); });
  for (const l of TRS) it(`${l}: cada nombre y descripción del catálogo tiene traducción`, () => {
    const missing = [...cat].filter(([k]) => DICTS[l][k] === undefined).map(([k, src]) => `${src}: ${k}`);
    expect(missing).toEqual([]);
  });
  for (const l of TRS) it(`${l}: los nombres de casilla con palabras genéricas en español tienen traducción (o se dejan iguales a propósito)`, () => {
    const missing = [...tileNames()].filter((n) => ES_NAME.test(n) && DICTS[l][n] === undefined);
    expect(missing).toEqual([]);
  });
  it('hay 14 mapas de 48 casillas con sus textos de cartas', () => {
    expect(E.THEME_ORDER).toHaveLength(14);
    for (const id of E.THEME_ORDER) { const c = E.themeConfig(id); expect(c.board).toHaveLength(48); expect(c.cards.length).toBeGreaterThan(20); }
  });
});

// ── Registro de la partida y errores del servidor ─────────────────────────────────────────────────────────────────────────────────────────
const L = '⟦', R = '⟧';
const wrapValue = (v: string) => v.split(/(\{[A-Za-z0-9_]+\})/).map((p) => (p === '' || /^\{[A-Za-z0-9_]+\}$/.test(p) ? p : L + p + R)).join('');
const marked = (d: Dict): Dict => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, wrapValue(v)]));
/** Lo que queda de una línea traducida fuera de las marcas, sin nombres de jugadores ni nombres propios permitidos: son letras que NO se tradujeron. */
function leftover(out: string, names: string[], proper: string[]): string {
  let s = out.replace(/⟦[^⟧]*⟧/g, ' ');
  for (const n of [...names, ...proper].sort((a, b) => b.length - a.length)) if (n) s = s.split(n).join(' ');
  return s.replace(/[^\p{L}]+/gu, ' ').trim();
}
function untranslated(lines: Iterable<string>, l: Tr, humans: string[], names: Set<string>): string[] {
  installDict(l, marked(DICTS[l])); protectNames(humans);
  const own = [...names].filter((n) => DICTS[l][n] === undefined); // nombres propios sin entrada en el diccionario (Times Square, Detroit…)
  const bad: string[] = [];
  for (const line of lines) { const out = tServer(line); const left = leftover(out, humans, own); if (left) bad.push(`${line}  ⇒  ${out.replace(/[⟦⟧]/g, '')}  [sin traducir: ${left}]`); }
  protectNames([]); installDict('es', {});
  return bad;
}

function mulberry(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
const pick = <X,>(r: () => number, a: readonly X[]): X => a[Math.floor(r() * a.length)];
const NAMES = ['Zed', 'Kim', 'Ola', 'Rex', 'Uma', 'Vic', 'Wes', 'Yan'];
interface Run { lines: Set<string>; errors: Set<string> }
interface Opt { humans: number; bots: E.BotLevel[]; rules: Partial<E.Rules>; steps: number }

/** Partida con jugadas buenas (los bots del motor) mezcladas con intentos al azar: cartas especiales, tratos, subastas, abandonos y órdenes inválidas. */
function playGame(base: E.Config, seed: number, o: Opt, into: Run): E.GameState {
  const cfg: E.Config = { ...base, rules: { ...base.rules, ...o.rules } };
  const rnd = mulberry(seed); const word = { easy: 'fácil', normal: 'normal', hard: 'difícil' } as const;
  let s = E.createGame([
    ...Array.from({ length: o.humans }, (_, i) => ({ id: 'h' + i, name: NAMES[i], token: 't', color: '#000' })),
    ...o.bots.map((lv, i) => ({ id: 'b' + i, name: `Bot ${i + 1} (${word[lv]})`, token: 't', color: '#000', bot: lv })),
  ], cfg, rnd);
  let clock = 0; const ids = s.players.map((p) => p.id); const size = s.size ?? 40;
  const grab = () => { for (const l of s.log) into.lines.add(l); };
  const attempt = (a: E.Action, who: string) => { try { s = E.applyAction(s, a, who, cfg, rnd, clock); grab(); } catch (e) { into.errors.add((e as Error).message); } };
  const owned = (id: string) => Object.entries(s.props).filter(([, p]) => p.owner === id).map(([k]) => +k);
  grab(); const over = () => s.phase === 'over';
  for (let step = 0; step < o.steps && !over(); step++) {
    clock += 1000;
    if (step % 25 === 0) for (const p of s.players) if (!p.bankrupt) { p.specials = Array.from({ length: 3 }, () => pick(rnd, E.SPECIAL_IDS)); if (rnd() < 0.3) p.jailCards = 1; }
    if (s.trade) { // un trato pendiente: se acepta, se rechaza, se contraoferta o se cancela
      const r = rnd(); const tr = s.trade;
      if (r < 0.35) attempt({ type: 'acceptTrade' }, tr.to); else if (r < 0.6) attempt({ type: 'rejectTrade' }, tr.to);
      else if (r < 0.75) attempt({ type: 'counterTrade', giveMoney: Math.floor(rnd() * 200), getMoney: Math.floor(rnd() * 200), give: owned(tr.to).slice(0, 1), get: owned(tr.from).slice(0, 1) }, tr.to);
      else attempt({ type: 'cancelTrade' }, tr.from);
      continue;
    }
    if (rnd() < 0.55) { // un intento raro (válido o no)
      const cur = s.players[s.turn]; const actor = rnd() < 0.75 ? cur.id : pick(rnd, ids); const other = pick(rnd, ids.filter((x) => x !== actor));
      const t1 = Math.floor(rnd() * size); const mine = owned(actor); const theirs = owned(other);
      const menu: E.Action[] = [
        { type: 'roll' }, { type: 'buy' }, { type: 'decline' }, { type: 'bid', amount: Math.floor(rnd() * 500) }, { type: 'pass' }, { type: 'payFine' }, { type: 'useCard' }, { type: 'payDebt' }, { type: 'endTurn' },
        { type: 'build', tile: t1 }, { type: 'sell', tile: t1 }, { type: 'mortgage', tile: t1 }, { type: 'unmortgage', tile: t1 }, { type: 'acceptTrade' }, { type: 'rejectTrade' }, { type: 'cancelTrade' },
        { type: 'build', tile: mine[0] ?? t1 }, { type: 'mortgage', tile: mine[0] ?? t1 }, { type: 'unmortgage', tile: mine[0] ?? t1 }, { type: 'sell', tile: mine[0] ?? t1 },
        { type: 'propose', to: other, giveMoney: Math.floor(rnd() * 300), getMoney: Math.floor(rnd() * 300), give: mine.slice(0, 1), get: theirs.slice(0, 1) },
        { type: 'propose', to: other, giveMoney: 0, getMoney: 0, give: mine.slice(0, 2), get: theirs.slice(0, 2) },
        { type: 'propose', to: 'nadie', giveMoney: 5, getMoney: 0, give: [], get: [] }, { type: 'propose', to: other, giveMoney: 99999, getMoney: 0, give: [], get: [] },
        { type: 'counterTrade', giveMoney: 10, getMoney: 10, give: [], get: [] },
        ...Array.from({ length: 6 }, (): E.Action => ({ type: 'useSpecial', card: pick(rnd, E.SPECIAL_IDS), targets: rnd() < 0.8 ? [other] : [other, pick(rnd, ids)], choice: pick(rnd, ['rent', 'jail', 'money'] as const), value: 1 + Math.floor(rnd() * 6), tile: t1 })),
        ...(rnd() < 0.04 ? [{ type: 'resign' } as E.Action] : []), ...(rnd() < 0.04 ? [{ type: 'bankrupt' } as E.Action] : []),
      ];
      attempt(pick(rnd, menu), actor);
      if (over()) break;
    }
    if (s.timer && rnd() < 0.07) { try { s = E.applyTimeout(s, cfg, rnd, s.timer.deadline + 1).state; grab(); } catch (e) { into.errors.add((e as Error).message); } continue; }
    const who = E.actorOf(s); if (!who) break; const p = s.players.find((x) => x.id === who)!;
    attempt(E.botStep(s, cfg, p.bot ?? 'normal', who) ?? { type: s.phase === 'auction' ? 'pass' : 'endTurn' }, who);
  }
  return s;
}

const VARIANTS: Opt[] = [
  { humans: 3, bots: ['normal'], steps: 700, rules: { specialCards: true, specialLevel: 'chaos', events: true, eventEvery: 1, startMoney: 800, rollSeconds: 15, manageSeconds: 20, botReplace: true, mode: 'chaos' } },
  { humans: 2, bots: ['easy', 'hard'], steps: 700, rules: { specialCards: true, specialLevel: 'normal', events: true, eventEvery: 2, survival: true, targetWealth: 2600, maxTurns: 14, startMoney: 700, mode: 'survival' } },
];
const run: Run = { lines: new Set(), errors: new Set() };
const humans = NAMES.slice(0, 3);
const played: { id: string; state: E.GameState }[] = [];

describe('idiomas · registro de la partida y errores (partidas simuladas en los 16 tableros)', () => {
  it('se juegan partidas completas con cartas especiales, eventos, tratos y órdenes inválidas', { timeout: 300000 }, () => {
    let seed = 1;
    for (const b of BOARDS) for (const v of VARIANTS) { const st = playGame(b.cfg(), seed++ * 7919, v, run); played.push({ id: b.id, state: st }); }
    for (const b of BOARDS) for (const c of b.cfg().cards) { run.lines.add(c.text); run.lines.add(`${NAMES[0]} saca una carta: ${c.text}`); }
    console.log(`idiomas: ${run.lines.size} líneas de registro distintas y ${run.errors.size} errores distintos`);
    expect(run.lines.size).toBeGreaterThan(300);
    expect(run.errors.size).toBeGreaterThan(40);
    expect(played.some((g) => g.state.phase === 'over')).toBe(true);
    expect([...run.lines].some((l) => /patrimonio objetivo/.test(l))).toBe(true);
  });
  const lines = () => [...run.lines, ...run.errors];
  for (const l of TRS) it(`${l}: ninguna línea del registro ni error del servidor queda sin traducir`, () => {
    expect(run.lines.size).toBeGreaterThan(0);
    expect(untranslated(lines(), l, humans, tileNames())).toEqual([]);
  });

  // textos del servidor leídos del código: cubren mensajes que las partidas simuladas no llegan a provocar
  const files = walk(join(ROOT, 'supabase', 'functions'), (p) => /\.ts$/.test(p) && !/profanity|stripe-webhook|api[\\/]lib\.ts|_shared[\\/]stripe\.ts/.test(p));
  const CALLS: [string, number][] = [['log', 1], ['warn', 1], ['need', 1], ['err', 0], ['must', 1], ['fail', 0], ['bad', 0]];
  const fromCode = new Map<string, string>();
  for (const f of files) { const src = readFileSync(f, 'utf8'); for (const [name, at] of CALLS) for (const k of callsTo(src, name, at, true)) if (hasWords(k) && !fromCode.has(k)) fromCode.set(k, relative(ROOT, f)); }
  it('se encuentran los mensajes del servidor en el código (la prueba no está vacía)', () => { expect(fromCode.size).toBeGreaterThan(200); });
  for (const l of TRS) it(`${l}: todos los mensajes escritos en el servidor tienen plantilla de traducción`, () => {
    const missing = [...fromCode].filter(([k]) => DICTS[l][k] === undefined).map(([k, f]) => `${k}  (${f})`);
    expect(missing).toEqual([]);
  });
});

// ── t(), tServer() y utilidades ───────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('idiomas · funciones de traducción', () => {
  it('t(): traduce, conserva espacios, sustituye marcadores y vuelve al español si falta la traducción', () => {
    installDict('en', en);
    expect(t('Comprar')).toBe('Buy');
    expect(t('  Comprar ')).toBe('  Buy ');
    expect(t('texto que no existe en ningún diccionario')).toBe('texto que no existe en ningún diccionario');
    expect(t('Patrimonio ${netWorth}', { netWorth: 1500 })).toBe('Net worth $1500');
    expect(t('Hola {name} {x}', { name: 'Ana', x: null })).toBe('Hola Ana ');
    expect(t('Hola {name} {falta}', { name: 'Ana' })).toBe('Hola Ana {falta}');
    expect(T('Comprar')).toBe('Comprar'); // T solo marca
    installDict('es', {}); expect(t('Comprar')).toBe('Comprar');
  });
  it('los nombres heredados del objeto («toString», «constructor», «__proto__») nunca se confunden con traducciones', () => {
    const odd = ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'valueOf'];
    installDict('fr', fr); protectNames(odd);
    for (const k of odd) { expect(t(k)).toBe(k); expect(tServer(k)).toBe(k); expect(tServer(`${k} compra ${k} por $5.`)).toBe(`${k} achète ${k} pour $5.`); }
    installDict('es', {});
  });
  it('tServer(): en español no cambia nada; en los demás traduce mensajes y plantillas con nombres y cifras', () => {
    expect(tServer('Estás eliminado')).toBe('Estás eliminado');
    installDict('en', en); protectNames(['Ana', 'Casa']);
    expect(tServer('Estás eliminado')).toBe(en['Estás eliminado']);
    expect(tServer('Ana compra Times Square por $200.')).toBe('Ana buys Times Square for $200.');
    expect(tServer('Casa compra Quinta Avenida por $200.')).toBe('Casa buys Fifth Avenue for $200.'); // «Casa» es un jugador: no se traduce como palabra
    expect(tServer('Ana saca una carta: Herencia: cobra $100')).toBe('Ana draws a card: Inheritance: collect $100');
    expect(tServer('Ana saca una carta: Paga $50 a cada jugador')).toBe('Ana draws a card: Pay $50 to each player');
    expect(tServer('Ana saca una carta: Avanza hasta Nueva York')).toBe('Ana draws a card: Advance to New York');
    expect(tServer('Avanza hasta la Avenida Illinois')).toBe('Advance to Illinois Avenue');
    expect(tServer('Hora pico: te roban la cartera, paga $100')).toBe('Rush hour: your wallet gets stolen, pay $100');
    expect(tServer('Multa por exceso de velocidad en la autopista: paga $15')).toBe('Speeding fine on the highway: pay $15');
    expect(tServer('Ana paga $75 de impuesto de lujo.')).toBe('Ana pays $75 in luxury tax.'); // el motor escribe el impuesto en minúscula
    protectNames([]); installDict('de', de);
    expect(tServer('Ana paga $75 de impuesto de lujo.')).toBe('Ana zahlt $75 für Luxussteuer.'); // en alemán los sustantivos conservan la mayúscula
    expect(tServer('Ana paga $200 de impuesto sat.')).toBe(`Ana zahlt $200 für ${de['Impuesto SAT']}.`);
    installDict('es', {});
  });
  it('tServer(): bots, duraciones con cifras y listas de nombres', () => {
    installDict('en', en);
    expect(displayName('Bot 2 (difícil)')).toBe('Bot 2 (hard)'); expect(displayName('Bot 1 (fácil)')).toBe('Bot 1 (easy)');
    expect(displayName('Ana')).toBe('Ana'); expect(displayName('Bot 3 (extraño)')).toBe('Bot 3 (extraño)');
    expect(tServer('{0} día(s)'.replace('{0}', '3'))).toBe('3 day(s)');
    expect(tServer('')).toBe(''); expect(tServer('   ')).toBe('   ');
    installDict('es', {});
  });
  it('errText(): traduce los mensajes del servidor y esconde cualquier otro error', () => {
    installDict('en', en);
    expect(errText(new Error('Estás eliminado'))).toBe(en['Estás eliminado']);
    expect(errText('algo raro')).toBe(t('Error')); expect(errText(undefined)).toBe(t('Error'));
    installDict('es', {});
  });
  it('detectLang(): usa el idioma del navegador si lo tenemos y si no, español', () => {
    expect(detectLang('en-US')).toBe('en'); expect(detectLang('pt-BR')).toBe('pt'); expect(detectLang('fr-CA')).toBe('fr');
    expect(detectLang('DE')).toBe('de'); expect(detectLang('it-IT')).toBe('it'); expect(detectLang('es-MX')).toBe('es');
    expect(detectLang('ja-JP')).toBe('es'); expect(detectLang('')).toBe('es');
  });
});
