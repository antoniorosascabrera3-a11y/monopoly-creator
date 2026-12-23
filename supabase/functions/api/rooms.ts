// Salas de espera: crear, entrar, salir, ficha/color, bots, iniciar y revancha.
//
// Todo cambio que toca varias filas o depende del contenido actual de la sala pasa por una función SQL que BLOQUEA la fila de la sala
// (supabase/migrations/20261226000000_bots_reliability.sql). Así:
//   · dos solicitudes simultáneas (doble clic, dos pestañas) nunca se pisan ni pierden un bot;
//   · el cupo (jugadores + bots), las fichas y los colores únicos se validan en el servidor, no en el navegador;
//   · una respuesta «ok» significa que el cambio ya quedó guardado (antes se respondía «ok» sin comprobar el resultado de la escritura);
//   · los reintentos con el mismo `reqId` devuelven lo mismo en lugar de repetir el cambio.
import { admin, dbError, fail, Fail, isUuid, must, rng, rpc, sleep, UUID } from './lib.ts';
import { classicConfig, createGame, dedupePieces, FREE_PIECE_TOKENS, maxPlayersFor, modeConfig, pieceOfToken, planClaim, sanitizeConfig, type BotLevel, type Config } from '../_shared/engine/index.ts';
import { assertCanUsePiece, favoriteToken, holdersOf, insertPlayer, rememberPiece, usedColors, type BotRow, type RPRow } from './lobby.ts';

export const TOKENS = [...FREE_PIECE_TOKENS]; // por defecto cada jugador recibe una pieza 3D libre (las de pago solo si las eligió y las posee)
export const COLORS = ['#e11d48', '#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#0891b2', '#db2777', '#475569'];
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const code = () => Array.from({ length: 5 }, () => ALPHABET[Math.floor(rng() * ALPHABET.length)]).join('');

export interface RoomRow {
  id: string; code: string; host: string; status: 'lobby' | 'playing' | 'finished'; config: Config; ranked: boolean; mode: string;
  bots: BotRow[] | null; max_players: number | null; lobby_version?: number | null; is_public: boolean; name: string; next_room: string | null; created_at: string;
}
interface LobbyRes { ok: boolean; error?: string; cap?: number; bot?: BotRow; bots?: BotRow[]; lobby_version?: number; removed?: boolean; added?: number; duplicate?: boolean }

const cleanName = (v: unknown) => { const n = typeof v === 'string' ? v.trim().slice(0, 20) : ''; must(n, 'Escribe un nombre de jugador'); return n; };
const cleanToken = (v: unknown) => {
  must(typeof v === 'string' && v.length > 0, 'Ficha inválida');
  const t = v as string;
  if (t.startsWith('3d:')) { must(pieceOfToken(t), 'Pieza 3D desconocida'); return t; }
  must(t.length <= 8 || (t.startsWith('data:image/') && t.length < 30000), 'Ficha inválida'); return t;
};
const cleanRoomName = (v: unknown, host: string) => { const n = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, 30) : ''; return n || `Sala de ${host}`; };
const cleanColor = (v: unknown) => { must(typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v), 'Color inválido'); return v as string; };

export async function getRoom(roomId: unknown): Promise<RoomRow> {
  must(typeof roomId === 'string' && UUID.test(roomId), 'Sala inválida');
  const id = roomId as string;
  const { data, error } = await admin.from('rooms').select('*').eq('id', id).maybeSingle();
  if (error) throw await dbError('getRoom', error, 'No se pudo consultar la sala, inténtalo de nuevo', { roomId: id });
  must(data, 'La sala no existe', 404);
  return data as RoomRow;
}
/** Jugadores humanos de la sala. Si la base falla LANZA el error (antes devolvía una lista vacía y eso podía cerrar salas por error). */
export async function members(roomId: string) {
  const { data, error } = await admin.from('room_players').select('*').eq('room_id', roomId).order('joined_at');
  if (error) throw await dbError('members', error, 'No se pudo consultar a los jugadores, inténtalo de nuevo', { roomId });
  return data ?? [];
}

/** Traduce el código de error de las funciones SQL de la sala a un mensaje para la persona. */
export function lobbyFail(code: string | undefined, ctx: 'bot' | 'join' = 'bot'): never {
  switch (code) {
    case 'room_not_found': return fail('La sala no existe', 404);
    case 'not_host': return fail('Solo el anfitrión', 403);
    case 'not_lobby': return fail('La partida ya empezó');
    case 'ranked': return ctx === 'join' ? fail('Las partidas clasificatorias solo se entran por la cola', 403) : fail('No hay bots en clasificatorias');
    case 'full': return fail('La sala está llena');
    case 'kicked': return fail('Fuiste expulsado de esta sala', 403);
    case 'not_member': return fail('No estás en esta sala', 403);
    case 'bot_not_found': return fail('Ese bot ya no está en la sala', 404);
    case 'color_taken': return fail('Ese color ya está en uso');
    case 'token_taken': return fail('Esa ficha ya está en uso');
    case 'stale': return fail('La sala cambió mientras lo hacías, inténtalo otra vez', 409);
    default: return fail('No se pudo completar la acción en la sala');
  }
}

const LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard'];
const LEVEL_NAME: Record<BotLevel, string> = { easy: 'fácil', normal: 'normal', hard: 'difícil' };
const botLevel = (v: unknown): BotLevel => (LEVELS.includes(v as BotLevel) ? (v as BotLevel) : 'normal');
const botFmt = (l: BotLevel) => `Bot {n} (${LEVEL_NAME[l]})`;
const reqOf = (v: unknown) => (isUuid(v) ? v : null);
const roomIdOf = (v: unknown) => { must(isUuid(v), 'Sala inválida'); return v as string; };

// deno-lint-ignore no-explicit-any
type Body = Record<string, any>;

/** Operaciones de la sala de espera. Devuelve `undefined` si la operación no es de este módulo. */
export async function roomOps(uid: string, b: Body): Promise<unknown> {
  switch (b.op) {
    case 'create': {
      const name = cleanName(b.name);
      const mode = typeof b.mode === 'string' && /^[a-z]{3,12}$/.test(b.mode) ? b.mode : 'classic';
      let config = b.config ? sanitizeConfig(b.config) : classicConfig();
      if (mode !== 'custom' && mode !== 'classic') config = sanitizeConfig(modeConfig(mode as never, config));
      const cap = maxPlayersFor(config.board.length); const maxPlayers = Math.max(2, Math.min(cap, Math.floor(Number(b.maxPlayers)) || cap));
      for (let i = 0; i < 8; i++) {
        const { data, error } = await admin.from('rooms').insert({ code: code(), host: uid, config, mode, max_players: maxPlayers, is_public: b.isPublic === true, name: cleanRoomName(b.roomName, name) }).select('id, code').single();
        if (error) { if (error.code === '23505') continue; throw await dbError('create', error, 'No se pudo crear la sala', { userId: uid }); }
        const fav = await favoriteToken(uid);
        const ins = await insertPlayer({ room_id: data.id, user_id: uid, name, token: fav ?? TOKENS[0], color: COLORS[0], token_set: !!fav });
        if (ins.error) { await admin.from('rooms').delete().eq('id', data.id); throw await dbError('create', ins.error, 'No se pudo crear la sala', { roomId: data.id, userId: uid }); } // sin anfitrión dentro la sala no sirve
        return { roomId: data.id, code: data.code };
      }
      throw new Fail('No se pudo generar un código único, inténtalo de nuevo');
    }

    case 'join': {
      const c = String(b.code ?? '').trim().toUpperCase();
      must(/^[A-Z0-9]{5}$/.test(c), 'El código debe tener 5 caracteres');
      const { data: room, error } = await admin.from('rooms').select('id').eq('code', c).maybeSingle();
      if (error) throw await dbError('join', error, 'No se pudo consultar la sala, inténtalo de nuevo', { userId: uid });
      must(room, 'No existe una sala con ese código', 404);
      if ((await members(room!.id)).some((m) => m.user_id === uid)) return { roomId: room!.id, code: c }; // reconexión
      const name = cleanName(b.name); const fav = await favoriteToken(uid);
      const res = await rpc<LobbyRes>('lobby_join', { p_room: room!.id, p_user: uid, p_name: name, p_prefer: fav, p_tokens: TOKENS, p_colors: COLORS }, 'join', 'No se pudo entrar a la sala', { roomId: room!.id, userId: uid });
      if (!res.ok) { if (res.error === 'full') fail(`La sala está llena (máximo ${res.cap} jugadores)`); lobbyFail(res.error, 'join'); }
      return { roomId: room!.id, code: c };
    }

    case 'setPlayer': {
      for (let attempt = 0; attempt < 5; attempt++) {
        const room = await getRoom(b.roomId); must(room.status === 'lobby', 'La partida ya empezó');
        const list = (await members(room.id)) as RPRow[]; must(list.some((m) => m.user_id === uid), 'No estás en esta sala', 403);
        const bots = room.bots ?? [];
        const patch: Record<string, unknown> = {}; const botMoves: { id: string; token: string }[] = []; const humanMoves: { id: string; token: string; token_set: boolean }[] = [];
        if (b.name !== undefined) patch.name = cleanName(b.name);
        if (b.token !== undefined) {
          const tok = cleanToken(b.token);
          if (pieceOfToken(tok)) { // pieza 3D: libre, o de alguien a quien se le asignó sola (recibe otra), o de un bot (recibe otra)
            await assertCanUsePiece(uid, tok); // las premium solo si las compró
            const plan = planClaim(holdersOf(list, bots), uid, tok, TOKENS); must(plan.ok, plan.ok ? '' : plan.error);
            if (plan.ok) for (const mv of plan.moves) { if (mv.bot) botMoves.push({ id: mv.id, token: mv.token }); else humanMoves.push({ id: mv.id, token: mv.token, token_set: false }); }
          } else must(!list.some((m) => m.user_id !== uid && m.token === tok), 'Esa ficha ya está en uso'); // emoji o imagen
          patch.token = tok; patch.token_set = true;
        }
        if (b.color !== undefined) { const c = cleanColor(b.color); must(!usedColors(list, bots, uid).has(c), 'Ese color ya está en uso'); patch.color = c; }
        const res = await rpc<LobbyRes>('lobby_set_player', { p_room: room.id, p_user: uid, p_expected: room.lobby_version ?? null, p_patch: patch, p_bot_moves: botMoves, p_human_moves: humanMoves }, 'setPlayer', 'No se pudo guardar el cambio', { roomId: room.id, userId: uid });
        if (!res.ok && res.error === 'stale') { await sleep(40 * (attempt + 1)); continue; } // la sala cambió mientras se calculaba el plan: se vuelve a calcular con lo vigente
        if (!res.ok) lobbyFail(res.error);
        if (typeof patch.token === 'string') await rememberPiece(uid, patch.token);
        return { ok: true };
      }
      throw new Fail('La sala está muy activa en este momento, inténtalo otra vez', 409);
    }

    case 'start': {
      for (let attempt = 0; attempt < 3; attempt++) {
        const room = await getRoom(b.roomId);
        must(room.host === uid, 'Solo el anfitrión puede iniciar', 403);
        must(room.status === 'lobby', 'La partida ya empezó');
        const list = await members(room.id); const bots = room.bots ?? [];
        must(list.length + bots.length >= 2, 'Se necesitan al menos 2 jugadores');
        must(!(room.ranked && bots.length), 'No hay bots en partidas clasificatorias');
        const roster = dedupePieces([...list.map((m) => ({ id: m.user_id as string, name: m.name as string, token: m.token as string, color: m.color as string })), ...bots.map((x) => ({ id: x.id, name: x.name, token: x.token, color: x.color, bot: x.level as BotLevel }))], TOKENS); // sin fichas 3D repetidas
        const state = createGame(roster, room.config, rng, Date.now());
        // El estado inicial y el cambio a «playing» se guardan juntos: antes eran dos escrituras sueltas y, si la segunda fallaba, la sala quedaba trabada.
        const res = await rpc<LobbyRes>('room_start', { p_room: room.id, p_host: uid, p_expected: room.lobby_version ?? null, p_state: state, p_due_ms: state.timer?.deadline ?? null }, 'start', 'No se pudo iniciar la partida', { roomId: room.id, userId: uid });
        if (!res.ok && res.error === 'stale') { await sleep(40 * (attempt + 1)); continue; } // alguien entró o salió justo ahora: se rehace la lista de jugadores
        if (!res.ok) lobbyFail(res.error);
        return { ok: true };
      }
      throw new Fail('La sala está muy activa en este momento, inténtalo otra vez', 409);
    }

    case 'addBot': {
      const roomId = roomIdOf(b.roomId); const level = botLevel(b.level);
      const res = await rpc<LobbyRes>('lobby_add_bot', { p_room: roomId, p_host: uid, p_bot: { level }, p_names: [], p_name_fmt: botFmt(level), p_tokens: TOKENS, p_colors: COLORS, p_req: reqOf(b.reqId) }, 'addBot', 'No se pudo añadir el bot, inténtalo otra vez', { roomId, userId: uid });
      if (!res.ok) lobbyFail(res.error);
      return { ok: true, bot: res.bot, bots: res.bots, lobbyVersion: res.lobby_version };
    }
    case 'fillBots': { // completa los lugares libres con bots del nivel pedido (o los que se pidan)
      const roomId = roomIdOf(b.roomId); const level = botLevel(b.level);
      const count = Number.isFinite(Number(b.count)) && Number(b.count) > 0 ? Math.min(7, Math.floor(Number(b.count))) : null;
      const res = await rpc<LobbyRes>('lobby_fill_bots', { p_room: roomId, p_host: uid, p_count: count, p_bot: { level }, p_names: [], p_name_fmt: botFmt(level), p_tokens: TOKENS, p_colors: COLORS }, 'fillBots', 'No se pudieron añadir los bots, inténtalo otra vez', { roomId, userId: uid });
      if (!res.ok) lobbyFail(res.error);
      return { ok: true, added: res.added ?? 0, bots: res.bots, lobbyVersion: res.lobby_version };
    }
    case 'removeBot': {
      const roomId = roomIdOf(b.roomId); must(typeof b.botId === 'string' && b.botId.length <= 40, 'Bot inválido');
      const res = await rpc<LobbyRes>('lobby_remove_bot', { p_room: roomId, p_host: uid, p_bot_id: b.botId }, 'removeBot', 'No se pudo quitar el bot, inténtalo otra vez', { roomId, userId: uid });
      if (!res.ok) lobbyFail(res.error);
      return { ok: true, bots: res.bots, lobbyVersion: res.lobby_version };
    }
    case 'clearBots': {
      const roomId = roomIdOf(b.roomId);
      const res = await rpc<LobbyRes>('lobby_clear_bots', { p_room: roomId, p_host: uid }, 'clearBots', 'No se pudieron quitar los bots, inténtalo otra vez', { roomId, userId: uid });
      if (!res.ok) lobbyFail(res.error);
      return { ok: true, bots: [], lobbyVersion: res.lobby_version };
    }
    case 'setBot': { // cambia la dificultad de un bot SIN recrearlo: conserva su identidad, su ficha y su color
      const room = await getRoom(b.roomId); const level = botLevel(b.level);
      const cur = (room.bots ?? []).find((x) => x.id === b.botId); must(cur, 'Ese bot ya no está en la sala', 404);
      const name = cur!.name.replace(/\((fácil|normal|difícil)\)\s*$/, `(${LEVEL_NAME[level]})`);
      const res = await rpc<LobbyRes>('lobby_update_bot', { p_room: room.id, p_host: uid, p_bot_id: cur!.id, p_patch: { level, name } }, 'setBot', 'No se pudo cambiar el bot, inténtalo otra vez', { roomId: room.id, userId: uid });
      if (!res.ok) lobbyFail(res.error);
      return { ok: true, bots: res.bots, lobbyVersion: res.lobby_version };
    }
    case 'setBotReplace': {
      const roomId = roomIdOf(b.roomId);
      const res = await rpc<LobbyRes>('lobby_set_replace', { p_room: roomId, p_host: uid, p_value: b.value === true }, 'setBotReplace', 'No se pudo guardar el cambio', { roomId, userId: uid });
      if (!res.ok) lobbyFail(res.error);
      return { ok: true, lobbyVersion: res.lobby_version };
    }

    case 'rematch': { // revancha: la primera persona crea la sala nueva con la misma configuración; las demás aceptan entrando
      const room = await getRoom(b.roomId); must(room.status === 'finished', 'La partida aún no terminó'); must(!room.ranked, 'No hay revancha en clasificatorias');
      const list = await members(room.id); const me = list.find((m) => m.user_id === uid); must(me, 'No participaste en esta partida', 403);
      let next = room.next_room;
      if (!next) {
        for (let i = 0; i < 8 && !next; i++) {
          const { data, error } = await admin.from('rooms').insert({ code: code(), host: uid, config: room.config, mode: room.mode, name: room.name, is_public: false, bots: room.bots ?? [], max_players: room.max_players ?? 8 }).select('id').single();
          if (error) { if (error.code === '23505') continue; throw await dbError('rematch', error, 'No se pudo crear la revancha', { roomId: room.id, userId: uid }); }
          const { data: set } = await admin.from('rooms').update({ next_room: data.id }).eq('id', room.id).is('next_room', null).select('id');
          if (!set?.length) { await admin.from('rooms').delete().eq('id', data.id); next = (await getRoom(room.id)).next_room; } else next = data.id; // otra persona se adelantó: se usa su sala
        }
      }
      must(next, 'No se pudo crear la revancha');
      const nl = await members(next!);
      if (!nl.some((m) => m.user_id === uid)) {
        if (!nl.length) await admin.from('rooms').update({ host: uid }).eq('id', next!); // la primera persona en entrar es la anfitriona
        const keep = pieceOfToken(me!.token) && (me as RPRow).token_set !== false ? me!.token : null; // conserva la pieza que ELIGIÓ si sigue libre
        const res = await rpc<LobbyRes>('lobby_join', { p_room: next, p_user: uid, p_name: me!.name, p_prefer: keep, p_tokens: TOKENS, p_colors: COLORS }, 'rematch', 'No se pudo entrar a la revancha', { roomId: next!, userId: uid });
        if (!res.ok) { if (res.error === 'full') fail(`La sala está llena (máximo ${res.cap} jugadores)`); lobbyFail(res.error, 'join'); }
      }
      const { data: nroom, error: nerr } = await admin.from('rooms').select('code').eq('id', next!).single();
      if (nerr) throw await dbError('rematch', nerr, 'No se pudo consultar la sala, inténtalo de nuevo', { roomId: next! });
      return { roomId: next, code: nroom?.code };
    }
    default: return undefined;
  }
}

/** Salir de la sala de espera (si ya empezó la partida, salir es abandonarla y lo decide el módulo de partida). */
export async function leaveLobby(uid: string, roomId: string) {
  await rpc('lobby_leave', { p_room: roomId, p_user: uid }, 'leave', 'No se pudo salir de la sala, inténtalo otra vez', { roomId, userId: uid });
  return { ok: true };
}
