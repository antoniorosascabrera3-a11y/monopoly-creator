// Fase 2 · SQL de salas, bots y jugadas contra PostgreSQL real (PGlite) con TODAS las migraciones.
// Aquí se prueba la lógica de cada función. Las carreras entre conexiones simultáneas se prueban en tests/integration (PostgreSQL + PostgREST + Deno).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { freshDb, newUser } from './helpers/pg';

let db: PGlite;
beforeAll(async () => { db = await freshDb(); }, 120_000);
afterAll(async () => { await db?.close(); });

const TOKENS = ['3d:a', '3d:b', '3d:c', '3d:d', '3d:e', '3d:f', '3d:g', '3d:h'];
const COLORS = ['#e11d48', '#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#0891b2', '#db2777', '#475569'];
const j = (x: unknown) => JSON.stringify(x);
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

let n = 0;
async function room(host: string, opts: { board?: number; max?: number; ranked?: boolean; status?: string } = {}) {
  const board = opts.board ?? 40;
  const r = await db.query<{ id: string }>(
    `insert into public.rooms(code, host, config, max_players, ranked, status) values ($1, $2, jsonb_build_object('board', (select jsonb_agg('{}'::jsonb) from generate_series(1, $3::int)), 'rules', '{}'::jsonb), $4, $5, $6) returning id`,
    [`T${String(++n).padStart(4, '0')}`, host, board, opts.max ?? 8, !!opts.ranked, opts.status ?? 'lobby']);
  const id = r.rows[0].id;
  await db.query(`insert into public.room_players(room_id, user_id, name, token, color) values ($1, $2, 'Anfitrión', '3d:a', '#e11d48')`, [id, host]);
  return id;
}
const call = async (sql: string, params: unknown[]): Promise<R> => (await db.query<{ r: R }>(`select ${sql} as r`, params)).rows[0].r;
const addBot = (rid: string, host: string, level = 'normal', req: string | null = null) =>
  call('public.lobby_add_bot($1, $2, $3::jsonb, $4::text[], $5, $6::text[], $7::text[], $8)', [rid, host, j({ level }), '{}', `Bot {n} (${level})`, `{${TOKENS.join(',')}}`, `{${COLORS.join(',')}}`, req]);
const bots = async (rid: string) => (await db.query<{ bots: R[] }>('select bots from public.rooms where id = $1', [rid])).rows[0].bots;
const ver = async (rid: string) => (await db.query<{ v: number }>('select lobby_version as v from public.rooms where id = $1', [rid])).rows[0].v;
const join = async (rid: string, uid: string, name = 'Jugador', prefer: string | null = null) =>
  call('public.lobby_join($1, $2, $3, $4, $5::text[], $6::text[])', [rid, uid, name, prefer, `{${TOKENS.join(',')}}`, `{${COLORS.join(',')}}`]);

describe('migración 20261226 (bots y turnos)', () => {
  it('se aplica sobre todas las anteriores y se puede volver a ejecutar sin errores', async () => {
    const sql = readFileSync(resolve(__dirname, '../supabase/migrations/20261226000000_bots_reliability.sql'), 'utf8');
    await db.exec(sql); await db.exec(sql);
    const c = await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'game_actions' and column_name in ('actor_id', 'actor_type') order by 1");
    expect(c.rows.map((x) => (x as R).column_name)).toEqual(['actor_id', 'actor_type']);
  });
});

describe('causa raíz: game_actions y los identificadores de bots', () => {
  it('un id de bot (bot-xxxxxxxx) NO cabe en una columna uuid: así fallaba cada jugada de bot', async () => {
    const u = await newUser(db); const rid = await room(u);
    await expect(db.query(`select 'bot-1a2b3c4d'::uuid`)).rejects.toThrow(/uuid/i);
    await expect(db.query(`insert into public.game_actions(room_id, action_id, user_id, action, version) values ($1, gen_random_uuid(), 'bot-1a2b3c4d', '{}', 1)`, [rid])).rejects.toThrow(/uuid/i);
  });
  it('ahora se guarda como actor_id de texto con actor_type bot y sin cuenta humana', async () => {
    const u = await newUser(db); const rid = await room(u);
    await db.query(`insert into public.game_actions(room_id, action_id, user_id, actor_id, actor_type, action, version) values ($1, gen_random_uuid(), null, 'bot-1a2b3c4d', 'bot', '{"type":"roll"}', 1)`, [rid]);
    const r = (await db.query<R>('select user_id, actor_id, actor_type from public.game_actions where room_id = $1', [rid])).rows[0];
    expect(r).toEqual({ user_id: null, actor_id: 'bot-1a2b3c4d', actor_type: 'bot' });
  });
  it('la versión anterior de la Edge Function (inserta solo user_id) sigue funcionando: el disparador completa el actor', async () => {
    const u = await newUser(db); const rid = await room(u);
    await db.query(`insert into public.game_actions(room_id, action_id, user_id, action, version) values ($1, gen_random_uuid(), $2, '{"type":"roll"}', 1)`, [rid, u]);
    const r = (await db.query<R>('select actor_id, actor_type from public.game_actions where room_id = $1', [rid])).rows[0];
    expect(r).toEqual({ actor_id: u, actor_type: 'human' });
  });
  it('las restricciones impiden atribuir un bot a un humano o dejar una acción humana sin cuenta', async () => {
    const u = await newUser(db); const rid = await room(u);
    const ins = (uid: string | null, aid: string, type: string) => db.query(`insert into public.game_actions(room_id, action_id, user_id, actor_id, actor_type, action, version) values ($1, gen_random_uuid(), $2, $3, $4, '{}', 1)`, [rid, uid, aid, type]);
    await expect(ins(u, 'bot-1a2b3c4d', 'bot')).rejects.toThrow(/game_actions_actor_chk/);
    await expect(ins(u, u, 'system')).rejects.toThrow(/game_actions_actor_chk/);
    await expect(ins(null, 'x', 'human')).rejects.toThrow(/game_actions_actor_chk/);
    await expect(ins(null, 'bot-1a2b3c4d', 'robot')).rejects.toThrow(/game_actions_actor_chk/);
    await expect(ins(u, 'otro-id', 'human')).rejects.toThrow(/game_actions_actor_chk/);
  });
});

describe('lobby_add_bot', () => {
  it('solo el anfitrión, solo en la sala de espera y nunca en clasificatorias', async () => {
    const h = await newUser(db), o = await newUser(db); const rid = await room(h);
    expect((await addBot(rid, o)).error).toBe('not_host');
    expect((await addBot(rid, h, 'normal')).ok).toBe(true);
    await db.query("update public.rooms set status = 'playing' where id = $1", [rid]);
    expect((await addBot(rid, h)).error).toBe('not_lobby');
    const rk = await room(await newUser(db), { ranked: true });
    const host2 = (await db.query<R>('select host from public.rooms where id = $1', [rk])).rows[0].host;
    expect((await addBot(rk, host2)).error).toBe('ranked');
    expect((await addBot('00000000-0000-0000-0000-000000000000', h)).error).toBe('room_not_found');
  });
  it('guarda de verdad el bot, con id, nombre, ficha y color únicos, y sube la versión', async () => {
    const h = await newUser(db); const rid = await room(h);
    const v0 = await ver(rid);
    const a = await addBot(rid, h, 'easy'), b = await addBot(rid, h, 'hard'), c = await addBot(rid, h, 'normal');
    for (const x of [a, b, c]) expect(x.ok).toBe(true);
    const list = await bots(rid);
    expect(list).toHaveLength(3);
    expect(new Set(list.map((x) => x.id)).size).toBe(3);
    expect(new Set(list.map((x) => x.name)).size).toBe(3);
    expect(new Set(list.map((x) => x.token)).size).toBe(3);
    expect(new Set(list.map((x) => x.color)).size).toBe(3);
    expect(list.map((x) => x.token)).not.toContain('3d:a'); // la del anfitrión está ocupada
    expect(list.every((x) => /^bot-[0-9a-f]{8}$/.test(x.id))).toBe(true);
    expect(list.map((x) => x.level)).toEqual(['easy', 'hard', 'normal']);
    expect(await ver(rid)).toBe(v0 + 3);
    expect(c.bots).toHaveLength(3); // la respuesta ya trae la lista guardada: la pantalla puede mostrarla sin esperar
  });
  it('reutiliza el menor número libre del nombre al quitar un bot del medio', async () => {
    const h = await newUser(db); const rid = await room(h);
    const a = await addBot(rid, h), b = await addBot(rid, h), c = await addBot(rid, h);
    expect([a.bot.name, b.bot.name, c.bot.name]).toEqual(['Bot 1 (normal)', 'Bot 2 (normal)', 'Bot 3 (normal)']);
    await call('public.lobby_remove_bot($1, $2, $3)', [rid, h, b.bot.id]);
    expect((await addBot(rid, h)).bot.name).toBe('Bot 2 (normal)');
  });
  it('el número del nombre no se repite aunque el nivel sea distinto', async () => {
    const h = await newUser(db); const rid = await room(h);
    const add = (lvl: string, label: string) => call('public.lobby_add_bot($1, $2, $3::jsonb, $4::text[], $5, $6::text[], $7::text[], null)', [rid, h, j({ level: lvl }), '{}', `Bot {n} (${label})`, `{${TOKENS.join(',')}}`, `{${COLORS.join(',')}}`]);
    const names = [(await add('easy', 'fácil')).bot.name, (await add('hard', 'difícil')).bot.name, (await add('normal', 'normal')).bot.name];
    expect(names).toEqual(['Bot 1 (fácil)', 'Bot 2 (difícil)', 'Bot 3 (normal)']);
  });
  it('respeta el cupo (jugadores + bots) y el máximo de 6 en tableros grandes', async () => {
    const h = await newUser(db); const rid = await room(h);
    for (let i = 0; i < 7; i++) expect((await addBot(rid, h)).ok).toBe(true);
    expect((await addBot(rid, h)).error).toBe('full');
    expect(await bots(rid)).toHaveLength(7);
    const big = await room(await newUser(db), { board: 48 });
    const bh = (await db.query<R>('select host from public.rooms where id = $1', [big])).rows[0].host;
    for (let i = 0; i < 5; i++) expect((await addBot(big, bh)).ok).toBe(true);
    expect((await addBot(big, bh)).error).toBe('full'); // 1 humano + 5 bots = 6
    const small = await room(await newUser(db), { max: 3 });
    const sh = (await db.query<R>('select host from public.rooms where id = $1', [small])).rows[0].host;
    expect((await addBot(small, sh)).ok).toBe(true); expect((await addBot(small, sh)).ok).toBe(true);
    expect((await addBot(small, sh)).error).toBe('full');
  });
  it('un reintento con la misma solicitud no crea otro bot (idempotente)', async () => {
    const h = await newUser(db); const rid = await room(h);
    const req = 'c0ffee11-2222-4333-8444-555566667777';
    const a = await addBot(rid, h, 'normal', req), b = await addBot(rid, h, 'normal', req);
    expect(a.ok && b.ok).toBe(true); expect(b.duplicate).toBe(true);
    expect(b.bot.id).toBe(a.bot.id); expect(a.bot.id).toBe('bot-c0ffee11');
    expect(await bots(rid)).toHaveLength(1);
  });
  it('evita colores y fichas repetidos aunque ya los tengan los jugadores', async () => {
    const h = await newUser(db), g = await newUser(db); const rid = await room(h);
    await join(rid, g, 'Invitado');
    for (let i = 0; i < 6; i++) await addBot(rid, h);
    const players = (await db.query<R>('select token, color from public.room_players where room_id = $1', [rid])).rows;
    const all = [...players, ...(await bots(rid))];
    expect(new Set(all.map((x) => x.token)).size).toBe(8); expect(new Set(all.map((x) => x.color)).size).toBe(8);
  });
});

describe('lobby_fill_bots, lobby_remove_bot, lobby_update_bot y lobby_clear_bots', () => {
  it('llenar completa los lugares libres en una sola operación y respeta el cupo', async () => {
    const h = await newUser(db); const rid = await room(h, { max: 5 });
    const r = await call('public.lobby_fill_bots($1, $2, null, $3::jsonb, $4::text[], $5, $6::text[], $7::text[])', [rid, h, j({ level: 'hard' }), '{}', 'Bot {n} (difícil)', `{${TOKENS.join(',')}}`, `{${COLORS.join(',')}}`]);
    expect(r.ok).toBe(true); expect(r.added).toBe(4); expect(await bots(rid)).toHaveLength(4);
    const again = await call('public.lobby_fill_bots($1, $2, null, $3::jsonb, $4::text[], $5, $6::text[], $7::text[])', [rid, h, j({ level: 'hard' }), '{}', 'Bot {n} (difícil)', `{${TOKENS.join(',')}}`, `{${COLORS.join(',')}}`]);
    expect(again.error).toBe('full'); expect(await bots(rid)).toHaveLength(4);
  });
  it('llenar con una cantidad pide solo esa cantidad', async () => {
    const h = await newUser(db); const rid = await room(h);
    const r = await call('public.lobby_fill_bots($1, $2, 2, $3::jsonb, $4::text[], $5, $6::text[], $7::text[])', [rid, h, j({ level: 'easy' }), '{}', 'Bot {n} (fácil)', `{${TOKENS.join(',')}}`, `{${COLORS.join(',')}}`]);
    expect(r.added).toBe(2); expect(await bots(rid)).toHaveLength(2);
  });
  it('quitar es idempotente y solo del anfitrión; quitar todos vacía la lista', async () => {
    const h = await newUser(db), o = await newUser(db); const rid = await room(h);
    const a = await addBot(rid, h), b = await addBot(rid, h);
    expect((await call('public.lobby_remove_bot($1, $2, $3)', [rid, o, a.bot.id])).error).toBe('not_host');
    const r1 = await call('public.lobby_remove_bot($1, $2, $3)', [rid, h, a.bot.id]);
    expect(r1.removed).toBe(true); expect(r1.bots.map((x: R) => x.id)).toEqual([b.bot.id]);
    const r2 = await call('public.lobby_remove_bot($1, $2, $3)', [rid, h, a.bot.id]);
    expect(r2.ok).toBe(true); expect(r2.removed).toBe(false);
    const v = await ver(rid);
    expect((await call('public.lobby_clear_bots($1, $2)', [rid, h])).ok).toBe(true);
    expect(await bots(rid)).toEqual([]); expect(await ver(rid)).toBe(v + 1);
    await call('public.lobby_clear_bots($1, $2)', [rid, h]); expect(await ver(rid)).toBe(v + 1); // sin cambios, sin versión nueva
  });
  it('cambiar la dificultad no recrea el bot ni toca su identidad', async () => {
    const h = await newUser(db); const rid = await room(h);
    const a = await addBot(rid, h, 'easy');
    const r = await call('public.lobby_update_bot($1, $2, $3, $4::jsonb)', [rid, h, a.bot.id, j({ level: 'hard', id: 'bot-hack', token: 'y', color: '#000000', personality: 'agresivo' })]);
    expect(r.ok).toBe(true);
    const b = (await bots(rid))[0];
    expect(b).toMatchObject({ id: a.bot.id, name: a.bot.name, token: a.bot.token, color: a.bot.color, level: 'hard', personality: 'agresivo' });
    // el nombre solo se acepta si sigue siendo único; si choca con otro, se conserva el anterior
    const c2 = await addBot(rid, h, 'normal');
    await call('public.lobby_update_bot($1, $2, $3, $4::jsonb)', [rid, h, a.bot.id, j({ name: 'Bot 1 (difícil)' })]);
    expect((await bots(rid))[0].name).toBe('Bot 1 (difícil)');
    await call('public.lobby_update_bot($1, $2, $3, $4::jsonb)', [rid, h, c2.bot.id, j({ name: 'bot 1 (DIFÍCIL)' })]);
    expect((await bots(rid))[1].name).toBe(c2.bot.name);
    expect((await call('public.lobby_update_bot($1, $2, $3, $4::jsonb)', [rid, h, 'bot-noexiste', j({ level: 'easy' })])).error).toBe('bot_not_found');
  });
  it('«reemplazar por bot» cambia solo esa regla sin reescribir el resto de la configuración', async () => {
    const h = await newUser(db); const rid = await room(h);
    await db.query(`update public.rooms set config = jsonb_set(config, '{rules}', '{"startMoney": 1500, "auctions": true}') where id = $1`, [rid]);
    const r = await call('public.lobby_set_replace($1, $2, true)', [rid, h]); expect(r.ok).toBe(true);
    const c = (await db.query<R>('select config from public.rooms where id = $1', [rid])).rows[0].config;
    expect(c.rules).toEqual({ startMoney: 1500, auctions: true, botReplace: true });
  });
});

describe('lobby_join y lobby_leave', () => {
  it('cuenta los bots en el cupo: nadie entra por encima del máximo', async () => {
    const h = await newUser(db); const rid = await room(h, { max: 3 });
    await addBot(rid, h); await addBot(rid, h);
    const g = await newUser(db);
    const r = await join(rid, g); expect(r.error).toBe('full');
    expect((await db.query('select 1 from public.room_players where room_id = $1', [rid])).rows).toHaveLength(1);
  });
  it('entra con la ficha preferida si está libre; si no, con la primera libre; reconectar no duplica', async () => {
    const h = await newUser(db), g = await newUser(db), k = await newUser(db); const rid = await room(h);
    await addBot(rid, h); // toma 3d:b
    expect((await join(rid, g, 'Ana', '3d:b')).ok).toBe(true); // preferida ocupada por el bot
    const ana = (await db.query<R>('select token, token_set, color from public.room_players where user_id = $1', [g])).rows[0];
    expect(ana.token).not.toBe('3d:b'); expect(ana.token_set).toBe(false);
    expect((await join(rid, k, 'Luis', '3d:h')).ok).toBe(true);
    const luis = (await db.query<R>('select token, token_set from public.room_players where user_id = $1', [k])).rows[0];
    expect(luis).toEqual({ token: '3d:h', token_set: true });
    const again = await join(rid, g, 'Ana'); expect(again.existing).toBe(true);
    expect((await db.query('select 1 from public.room_players where room_id = $1', [rid])).rows).toHaveLength(3);
  });
  it('expulsados, salas iniciadas y clasificatorias rechazan la entrada; quien ya estaba puede volver', async () => {
    const h = await newUser(db), g = await newUser(db), k = await newUser(db); const rid = await room(h);
    await join(rid, g);
    await db.query('insert into public.room_kicks(room_id, user_id, by_user) values ($1, $2, $3)', [rid, k, h]).catch(async () => { await db.query('insert into public.room_kicks(room_id, user_id) values ($1, $2)', [rid, k]); });
    expect((await join(rid, k)).error).toBe('kicked');
    await db.query("update public.rooms set status = 'playing' where id = $1", [rid]);
    expect((await join(rid, await newUser(db))).error).toBe('not_lobby');
    expect((await join(rid, g)).existing).toBe(true);
  });
  it('al salir el anfitrión pasa al más antiguo y si la sala queda vacía se cierra', async () => {
    const h = await newUser(db), g = await newUser(db), k = await newUser(db); const rid = await room(h);
    await join(rid, g); await join(rid, k);
    await call('public.lobby_leave($1, $2)', [rid, h]);
    expect((await db.query<R>('select host from public.rooms where id = $1', [rid])).rows[0].host).toBe(g);
    await call('public.lobby_leave($1, $2)', [rid, g]); const last = await call('public.lobby_leave($1, $2)', [rid, k]);
    expect(last.closed).toBe(true); expect((await db.query('select 1 from public.rooms where id = $1', [rid])).rows).toHaveLength(0);
    expect((await call('public.lobby_leave($1, $2)', [rid, k])).gone).toBe(true); // salir otra vez es inofensivo
  });
});

describe('lobby_set_player', () => {
  it('rechaza una versión vieja (stale) sin cambiar nada y acepta la vigente', async () => {
    const h = await newUser(db); const rid = await room(h);
    const v = await ver(rid); await addBot(rid, h);
    const stale = await call('public.lobby_set_player($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb)', [rid, h, v, j({ color: '#2563eb' }), '[]', '[]']);
    expect(stale.error).toBe('stale');
    expect((await db.query<R>('select color from public.room_players where user_id = $1', [h])).rows[0].color).toBe('#e11d48');
    const ok = await call('public.lobby_set_player($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb)', [rid, h, v + 1, j({ name: 'Nuevo', color: '#0891b2' }), '[]', '[]']);
    expect(ok.ok).toBe(true);
    expect((await db.query<R>('select name, color from public.room_players where user_id = $1', [h])).rows[0]).toEqual({ name: 'Nuevo', color: '#0891b2' });
  });
  it('no deja tomar un color ocupado por otro jugador o por un bot', async () => {
    const h = await newUser(db), g = await newUser(db); const rid = await room(h);
    await join(rid, g); const b = await addBot(rid, h);
    const byBot = await call('public.lobby_set_player($1, $2, null, $3::jsonb, $4::jsonb, $5::jsonb)', [rid, g, j({ color: b.bot.color }), '[]', '[]']);
    expect(byBot.error).toBe('color_taken');
    const byHuman = await call('public.lobby_set_player($1, $2, null, $3::jsonb, $4::jsonb, $5::jsonb)', [rid, g, j({ color: '#e11d48' }), '[]', '[]']);
    expect(byHuman.error).toBe('color_taken');
  });
  it('aplica juntos el cambio propio y las fichas que se mueven a bots y a otros jugadores', async () => {
    const h = await newUser(db), g = await newUser(db); const rid = await room(h);
    await join(rid, g); const b = await addBot(rid, h);
    const botTok = b.bot.token;
    const r = await call('public.lobby_set_player($1, $2, null, $3::jsonb, $4::jsonb, $5::jsonb)', [rid, g, j({ token: botTok, token_set: true }), j([{ id: b.bot.id, token: '3d:h' }]), '[]']);
    expect(r.ok).toBe(true);
    expect((await bots(rid))[0].token).toBe('3d:h');
    expect((await db.query<R>('select token, token_set from public.room_players where user_id = $1', [g])).rows[0]).toEqual({ token: botTok, token_set: true });
  });
  it('un emoji ya usado por otro jugador se rechaza', async () => {
    const h = await newUser(db), g = await newUser(db); const rid = await room(h);
    await join(rid, g);
    await call('public.lobby_set_player($1, $2, null, $3::jsonb, $4::jsonb, $5::jsonb)', [rid, h, j({ token: '🎩', token_set: true }), '[]', '[]']);
    const r = await call('public.lobby_set_player($1, $2, null, $3::jsonb, $4::jsonb, $5::jsonb)', [rid, g, j({ token: '🎩', token_set: true }), '[]', '[]']);
    expect(r.error).toBe('token_taken');
  });
});

const STATE = { phase: 'roll', players: [], timer: { deadline: Date.now() + 5000 } };
describe('room_start', () => {
  it('crea el estado y pasa a «playing» juntos; con versión vieja no cambia nada', async () => {
    const h = await newUser(db); const rid = await room(h);
    const v = await ver(rid); await addBot(rid, h);
    const stale = await call('public.room_start($1, $2, $3, $4::jsonb, $5)', [rid, h, v, j(STATE), Date.now() + 5000]);
    expect(stale.error).toBe('stale');
    expect((await db.query('select 1 from public.game_states where room_id = $1', [rid])).rows).toHaveLength(0);
    expect((await db.query<R>('select status from public.rooms where id = $1', [rid])).rows[0].status).toBe('lobby');
    const ok = await call('public.room_start($1, $2, $3, $4::jsonb, $5)', [rid, h, v + 1, j(STATE), Date.now() + 5000]);
    expect(ok.ok).toBe(true);
    expect((await db.query<R>('select status from public.rooms where id = $1', [rid])).rows[0].status).toBe('playing');
    const gs = (await db.query<R>('select version, due_at from public.game_states where room_id = $1', [rid])).rows[0];
    expect(gs.version).toBe(0); expect(gs.due_at).not.toBeNull();
    expect((await call('public.room_start($1, $2, null, $3::jsonb, null)', [rid, h, j(STATE)])).error).toBe('not_lobby'); // no se inicia dos veces
  });
  it('solo el anfitrión inicia, y un estado huérfano de un intento anterior se reemplaza', async () => {
    const h = await newUser(db), o = await newUser(db); const rid = await room(h);
    expect((await call('public.room_start($1, $2, null, $3::jsonb, null)', [rid, o, j(STATE)])).error).toBe('not_host');
    await db.query(`insert into public.game_states(room_id, state, version) values ($1, '{"viejo":true}', 7)`, [rid]); // lo que dejaba el arranque a medias
    expect((await call('public.room_start($1, $2, null, $3::jsonb, null)', [rid, h, j(STATE)])).ok).toBe(true);
    expect((await db.query<R>('select state, version from public.game_states where room_id = $1', [rid])).rows[0]).toMatchObject({ version: 0, state: { phase: 'roll' } });
  });
});

describe('game_apply (jugada + versión + historial en una transacción)', () => {
  const apply = (rid: string, expected: number, action: string, actor: string, type: string, user: string | null, state: unknown, due: number | null = null, over = false) =>
    call('public.game_apply($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)', [rid, expected, action, actor, type, user, j({ type: 'roll' }), j(state), due, over]);
  async function started() {
    const h = await newUser(db); const rid = await room(h);
    await call('public.room_start($1, $2, null, $3::jsonb, null)', [rid, h, j(STATE)]); return { h, rid };
  }
  const counts = async (rid: string) => ({
    actions: (await db.query('select 1 from public.game_actions where room_id = $1', [rid])).rows.length,
    version: (await db.query<R>('select version from public.game_states where room_id = $1', [rid])).rows[0].version as number,
  });
  it('aplica una jugada humana, sube la versión y la deja en el historial con su autor', async () => {
    const { h, rid } = await started();
    const r = await apply(rid, 0, crypto.randomUUID(), h, 'human', h, { phase: 'buy' }, Date.now() + 9000);
    expect(r).toMatchObject({ ok: true, version: 1 });
    expect(await counts(rid)).toEqual({ actions: 1, version: 1 });
    expect((await db.query<R>('select actor_id, actor_type, user_id, version from public.game_actions where room_id = $1', [rid])).rows[0]).toEqual({ actor_id: h, actor_type: 'human', user_id: h, version: 1 });
  });
  it('guarda la jugada de un bot (la causa raíz) y la de un vencimiento del servidor sin atribuirlas a una cuenta', async () => {
    const { rid } = await started();
    expect(await apply(rid, 0, crypto.randomUUID(), 'bot-1a2b3c4d', 'bot', null, { phase: 'buy' })).toMatchObject({ ok: true, version: 1 });
    expect(await apply(rid, 1, crypto.randomUUID(), crypto.randomUUID(), 'system', null, { phase: 'end' })).toMatchObject({ ok: true, version: 2 });
    const rows = (await db.query<R>('select actor_id, actor_type, user_id from public.game_actions where room_id = $1 order by version', [rid])).rows;
    expect(rows.map((x) => [x.actor_type, x.user_id])).toEqual([['bot', null], ['system', null]]);
    expect(rows[0].actor_id).toBe('bot-1a2b3c4d');
  });
  it('un reintento con el mismo action_id es «duplicate» y no cambia nada', async () => {
    const { h, rid } = await started(); const id = crypto.randomUUID();
    await apply(rid, 0, id, h, 'human', h, { phase: 'buy' });
    expect(await apply(rid, 0, id, h, 'human', h, { phase: 'otra' })).toMatchObject({ ok: true, duplicate: true });
    expect(await counts(rid)).toEqual({ actions: 1, version: 1 });
  });
  it('con una versión vieja responde «stale» y no escribe ni estado ni historial', async () => {
    const { h, rid } = await started();
    await apply(rid, 0, crypto.randomUUID(), h, 'human', h, { phase: 'buy' });
    const r = await apply(rid, 0, crypto.randomUUID(), h, 'human', h, { phase: 'zzz' });
    expect(r).toMatchObject({ ok: false, error: 'stale', version: 1 });
    expect(await counts(rid)).toEqual({ actions: 1, version: 1 });
    expect((await db.query<R>("select state ->> 'phase' as p from public.game_states where room_id = $1", [rid])).rows[0].p).toBe('buy');
  });
  it('si el historial no puede guardarse, el estado TAMPOCO cambia (todo o nada)', async () => {
    const { h, rid } = await started();
    await expect(apply(rid, 0, crypto.randomUUID(), 'bot-1a2b3c4d', 'bot', h, { phase: 'buy' })).rejects.toThrow(/game_actions_actor_chk/); // un bot atribuido a un humano
    expect(await counts(rid)).toEqual({ actions: 0, version: 0 });
    expect((await db.query<R>("select state ->> 'phase' as p from public.game_states where room_id = $1", [rid])).rows[0].p).toBe('roll');
  });
  it('al terminar la partida cierra la sala y limpia el vencimiento', async () => {
    const { h, rid } = await started();
    await apply(rid, 0, crypto.randomUUID(), h, 'human', h, { phase: 'over' }, Date.now() + 9000, true);
    expect((await db.query<R>('select status from public.rooms where id = $1', [rid])).rows[0].status).toBe('finished');
    expect((await db.query<R>('select due_at from public.game_states where room_id = $1', [rid])).rows[0].due_at).toBeNull();
  });
});

describe('recuperación de turnos: due_rooms, stale_playing_rooms y pending_finalize', () => {
  it('due_rooms devuelve solo las partidas en curso con vencimiento pasado más allá de la gracia', async () => {
    const h = await newUser(db); const rid = await room(h);
    await call('public.room_start($1, $2, null, $3::jsonb, $4)', [rid, h, j(STATE), Date.now() - 20_000]);
    const rows = async (g: number) => (await db.query<R>('select room_id from public.due_rooms($1, 100)', [g])).rows.map((x) => x.room_id);
    expect(await rows(8)).toContain(rid); expect(await rows(60)).not.toContain(rid);
    await db.query("update public.rooms set status = 'finished' where id = $1", [rid]);
    expect(await rows(8)).not.toContain(rid);
  });
  it('stale_playing_rooms detecta salas sin humanos recientes y respeta a quien dio señales de vida', async () => {
    const h = await newUser(db); const rid = await room(h);
    await call('public.room_start($1, $2, null, $3::jsonb, null)', [rid, h, j(STATE)]);
    await db.query("update public.rooms set created_at = now() - interval '3 hours' where id = $1", [rid]);
    await db.query("update public.room_players set seen_at = now() - interval '2 hours' where room_id = $1", [rid]);
    const stale = async () => (await db.query<R>('select room_id from public.stale_playing_rooms(45, 100)')).rows.map((x) => x.room_id);
    expect(await stale()).toContain(rid);
    await db.query("update public.room_players set seen_at = now() where room_id = $1", [rid]);
    expect(await stale()).not.toContain(rid);
  });
  it('pending_finalize lista las partidas terminadas sin resultados guardados', async () => {
    const h = await newUser(db); const rid = await room(h);
    await call('public.room_start($1, $2, null, $3::jsonb, null)', [rid, h, j({ ...STATE, phase: 'over' })]);
    await db.query("update public.rooms set status = 'finished' where id = $1", [rid]);
    const list = async () => (await db.query<R>('select room_id from public.pending_finalize(50)')).rows.map((x) => x.room_id);
    expect(await list()).toContain(rid);
    await db.query('insert into public.match_results(room_id, ranked, mode, turns, rounds, valid, winner, summary) values ($1, false, $2, 0, 0, false, null, $3::jsonb)', [rid, 'classic', '{}']);
    expect(await list()).not.toContain(rid);
  });
});

describe('reap_stale_room: partidas abandonadas se cierran sin premios', () => {
  it('cierra la partida como resultado inválido, sin ganador y sin tocar a nadie; es idempotente', async () => {
    const h = await newUser(db); const rid = await room(h);
    await call('public.room_start($1, $2, null, $3::jsonb, null)', [rid, h, j(STATE)]);
    await db.query("update public.rooms set created_at = now() - interval '3 hours' where id = $1", [rid]);
    await db.query("update public.room_players set seen_at = now() - interval '2 hours' where room_id = $1", [rid]);
    const r1 = await call('public.reap_stale_room($1, 45)', [rid]); expect(r1.reaped).toBe(true);
    expect((await db.query<R>('select status from public.rooms where id = $1', [rid])).rows[0].status).toBe('finished');
    const mr = (await db.query<R>('select valid, winner, summary from public.match_results where room_id = $1', [rid])).rows[0];
    expect(mr).toMatchObject({ valid: false, winner: null, summary: { reaped: true } });
    expect((await db.query<R>("select state ->> 'phase' as p, state -> 'timer' as t from public.game_states where room_id = $1", [rid])).rows[0]).toEqual({ p: 'over', t: null });
    expect((await db.query('select 1 from public.match_players where room_id = $1', [rid])).rows).toHaveLength(0); // nadie recibe premios ni estadísticas
    expect((await call('public.reap_stale_room($1, 45)', [rid])).skipped).toBe(true);
    expect((await db.query('select 1 from public.pending_finalize(50) where room_id = $1', [rid])).rows).toHaveLength(0); // y la recuperación de premios no lo toma
  });
  it('no cierra una partida con un jugador presente ni una de otro estado', async () => {
    const h = await newUser(db); const rid = await room(h);
    await call('public.room_start($1, $2, null, $3::jsonb, null)', [rid, h, j(STATE)]);
    await db.query("update public.rooms set created_at = now() - interval '3 hours' where id = $1", [rid]);
    await db.query("update public.room_players set seen_at = now() - interval '1 minute' where room_id = $1", [rid]);
    expect((await call('public.reap_stale_room($1, 45)', [rid])).skipped).toBe(true);
    expect((await db.query<R>('select status from public.rooms where id = $1', [rid])).rows[0].status).toBe('playing');
    const lobby = await room(await newUser(db)); expect((await call('public.reap_stale_room($1, 45)', [lobby])).skipped).toBe(true);
  });
});

describe('touch_room y permisos', () => {
  it('un miembro registra su latido con touch_room, limitado a una vez cada 20 s; un ajeno no cambia nada', async () => {
    const h = await newUser(db), x = await newUser(db); const rid = await room(h);
    await db.query('update public.room_players set seen_at = null where room_id = $1', [rid]);
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [x]); await db.query('select public.touch_room($1)', [rid]);
    expect((await db.query<R>('select seen_at from public.room_players where room_id = $1', [rid])).rows[0].seen_at).toBeNull();
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [h]); await db.query('select public.touch_room($1)', [rid]);
    const t1 = (await db.query<R>('select seen_at from public.room_players where room_id = $1', [rid])).rows[0].seen_at;
    expect(t1).not.toBeNull();
    await db.query('select public.touch_room($1)', [rid]);
    expect((await db.query<R>('select seen_at from public.room_players where room_id = $1', [rid])).rows[0].seen_at).toEqual(t1);
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  });
  it('los jugadores no pueden ejecutar las funciones de escritura directamente (solo service_role)', async () => {
    const q = async (role: string, fn: string) => (await db.query<R>('select has_function_privilege($1, $2, $3) as ok', [role, fn, 'execute'])).rows[0].ok as boolean;
    for (const fn of ['public.lobby_add_bot(uuid, uuid, jsonb, text[], text, text[], text[], text)', 'public.game_apply(uuid, integer, uuid, text, text, uuid, jsonb, jsonb, bigint, boolean)', 'public.room_start(uuid, uuid, integer, jsonb, bigint)', 'public.due_rooms(numeric, integer)']) {
      expect(await q('authenticated', fn)).toBe(false); expect(await q('anon', fn)).toBe(false); expect(await q('service_role', fn)).toBe(true);
    }
    expect(await q('authenticated', 'public.touch_room(uuid)')).toBe(true); expect(await q('anon', 'public.touch_room(uuid)')).toBe(false);
  });
  it('server_log existe y los jugadores no pueden leerlo ni escribirlo', async () => {
    const t = await db.query("select has_table_privilege('authenticated', 'public.server_log', 'select') as s, has_table_privilege('authenticated', 'public.server_log', 'insert') as i, has_table_privilege('service_role', 'public.server_log', 'insert') as w");
    expect(t.rows[0]).toEqual({ s: false, i: false, w: true });
  });
});
