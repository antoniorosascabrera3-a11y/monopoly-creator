// Amigos, bloqueos, invitaciones, chat/emotes y cola competitiva.
import { admin, dbError, Fail, must, isUuid, rng } from './lib.ts';
import { createGame, modeConfig, sanitizeConfig, classicConfig, FREE_ITEMS, shopItem, RANK_CONFIG, packOfEmote, ownsEmote } from '../_shared/engine/index.ts';
import { ensureProfile } from './progress.ts';
import { cleanText } from './moderation.ts';
import { favoriteToken } from './lobby.ts';

export const MM_CONFIG = { size: 4, baseWindow: 150, growPerSec: 6, minWaitFor3: 60, minWaitFor2: 120, staleSec: 20, maxPairPerDay: 3, chatPerTenSec: 5, emoteCooldownMs: 3000 };
type Helpers = { getRoom: (id: unknown) => Promise<any>; members: (id: string) => Promise<any[]>; code: () => string; TOKENS: string[]; COLORS: string[] }; // deno-lint-ignore-line no-explicit-any

const isBlocked = async (a: string, b: string) => !!(await admin.from('blocks').select('user_id').or(`and(user_id.eq.${a},blocked_id.eq.${b}),and(user_id.eq.${b},blocked_id.eq.${a})`).limit(1)).data?.length;

// deno-lint-ignore no-explicit-any
export async function socialOps(uid: string, b: any, h: Helpers): Promise<unknown | undefined> {
  switch (b.op) {
    case 'friendRequest': {
      must(isUuid(b.userId) && b.userId !== uid, 'Jugador inválido'); must(!(await isBlocked(uid, b.userId)), 'No puedes enviar esta solicitud', 403);
      const { data: ex } = await admin.from('friends').select('*').or(`and(requester.eq.${uid},addressee.eq.${b.userId}),and(requester.eq.${b.userId},addressee.eq.${uid})`).limit(1);
      if (ex?.length) { if (ex[0].status === 'pending' && ex[0].requester === b.userId) { await admin.from('friends').update({ status: 'accepted' }).eq('requester', b.userId).eq('addressee', uid); return { ok: true, accepted: true }; } return { ok: true, already: true }; }
      const { count } = await admin.from('friends').select('*', { count: 'exact', head: true }).eq('requester', uid).eq('status', 'pending');
      must((count ?? 0) < 30, 'Tienes demasiadas solicitudes pendientes');
      await admin.from('friends').insert({ requester: uid, addressee: b.userId }); return { ok: true };
    }
    case 'friendAccept': { must(isUuid(b.userId), 'Jugador inválido'); const { data } = await admin.from('friends').update({ status: 'accepted' }).eq('requester', b.userId).eq('addressee', uid).eq('status', 'pending').select('requester'); must(data?.length, 'No hay solicitud'); return { ok: true }; }
    case 'friendRemove': { must(isUuid(b.userId), 'Jugador inválido'); await admin.from('friends').delete().or(`and(requester.eq.${uid},addressee.eq.${b.userId}),and(requester.eq.${b.userId},addressee.eq.${uid})`); return { ok: true }; }
    case 'block': {
      must(isUuid(b.userId) && b.userId !== uid, 'Jugador inválido');
      await admin.from('blocks').upsert({ user_id: uid, blocked_id: b.userId }, { onConflict: 'user_id,blocked_id', ignoreDuplicates: true });
      await admin.from('friends').delete().or(`and(requester.eq.${uid},addressee.eq.${b.userId}),and(requester.eq.${b.userId},addressee.eq.${uid})`);
      await admin.from('invites').delete().eq('from_user', b.userId).eq('to_user', uid); return { ok: true };
    }
    case 'unblock': { must(isUuid(b.userId), 'Jugador inválido'); await admin.from('blocks').delete().eq('user_id', uid).eq('blocked_id', b.userId); return { ok: true }; }
    case 'invite': {
      must(isUuid(b.userId) && isUuid(b.roomId), 'Datos inválidos'); const room = await h.getRoom(b.roomId); must(room.status === 'lobby' && !room.ranked, 'Solo puedes invitar a una sala en espera');
      must((await h.members(room.id)).some((m) => m.user_id === uid), 'No estás en la sala', 403); must(!(await isBlocked(uid, b.userId)), 'No puedes invitar a este jugador', 403);
      const { data: f } = await admin.from('friends').select('status').or(`and(requester.eq.${uid},addressee.eq.${b.userId}),and(requester.eq.${b.userId},addressee.eq.${uid})`).limit(1); must(f?.[0]?.status === 'accepted', 'Solo puedes invitar a tus amigos');
      await admin.from('invites').delete().eq('from_user', uid).eq('to_user', b.userId); await admin.from('invites').insert({ from_user: uid, to_user: b.userId, room_id: room.id }); return { ok: true };
    }
    case 'invites': {
      const { data } = await admin.from('invites').select('id, from_user, room_id, created_at').eq('to_user', uid).gt('created_at', new Date(Date.now() - 15 * 60000).toISOString()).order('created_at', { ascending: false }).limit(10);
      const ids = [...new Set((data ?? []).map((x) => x.from_user))]; const { data: ps } = ids.length ? await admin.rpc('get_profiles', { ids }) : { data: [] };
      const rooms = await admin.from('rooms').select('id, code, status, name').in('id', (data ?? []).map((x) => x.room_id));
      return { invites: (data ?? []).flatMap((x) => { const r = rooms.data?.find((q) => q.id === x.room_id); if (!r || r.status !== 'lobby') return []; return [{ id: x.id, from: ps?.find((p: { id: string }) => p.id === x.from_user)?.username ?? 'Alguien', code: r.code, room: r.name, role: ps?.find((p: { id: string }) => p.id === x.from_user)?.display_role ?? 'player', color: ps?.find((p: { id: string }) => p.id === x.from_user)?.name_color ?? null }]; }) };
    }
    case 'inviteDismiss': { await admin.from('invites').delete().eq('id', b.id).eq('to_user', uid); return { ok: true }; }
    case 'chat': {
      must(isUuid(b.roomId), 'Sala inválida'); const room = await h.getRoom(b.roomId); const me = (await h.members(room.id)).find((m) => m.user_id === uid); must(me, 'No estás en la sala', 403);
      const body = String(b.body ?? '').replace(/\s+/g, ' ').trim().slice(0, 200); must(body, 'Escribe un mensaje'); await cleanText(body, 'mensaje');
      const { count } = await admin.from('room_messages').select('*', { count: 'exact', head: true }).eq('room_id', room.id).eq('user_id', uid).eq('kind', 'chat').gt('created_at', new Date(Date.now() - 10000).toISOString());
      must((count ?? 0) < MM_CONFIG.chatPerTenSec, 'Estás escribiendo demasiado rápido', 429);
      await admin.from('room_messages').insert({ room_id: room.id, user_id: uid, name: me.name, kind: 'chat', body }); return { ok: true };
    }
    case 'emote': {
      must(isUuid(b.roomId), 'Sala inválida'); const room = await h.getRoom(b.roomId); const me = (await h.members(room.id)).find((m) => m.user_id === uid); must(me, 'No estás en la sala', 403);
      const emoteId = String(b.item); const pack = packOfEmote(emoteId); // emote de un paquete animado o emote suelto de la tienda básica
      must(pack || shopItem(emoteId)?.type === 'emote', 'Emote desconocido');
      const have = new Set<string>([...FREE_ITEMS, ...((await admin.from('inventory').select('item_id').eq('user_id', uid)).data ?? []).map((r) => r.item_id)]);
      must(ownsEmote(have, emoteId), pack ? `Necesitas el paquete ${pack.name}` : 'No tienes ese emote', 403);
      const { data: last } = await admin.from('room_messages').select('created_at').eq('room_id', room.id).eq('user_id', uid).eq('kind', 'emote').order('id', { ascending: false }).limit(1);
      must(!last?.length || Date.now() - new Date(last[0].created_at).getTime() >= MM_CONFIG.emoteCooldownMs, 'Espera un momento antes de otro emote', 429);
      await admin.from('room_messages').insert({ room_id: room.id, user_id: uid, name: me.name, kind: 'emote', body: emoteId }); return { ok: true };
    }
    case 'queueLeave': { await admin.from('mm_queue').delete().eq('user_id', uid); return { ok: true }; }
    case 'queueJoin': {
      const prof = await ensureProfile(uid); must(prof.username, 'Elige un nombre de usuario primero');
      await admin.from('mm_queue').upsert({ user_id: uid, rating: prof.rating, joined_at: new Date().toISOString(), seen_at: new Date().toISOString(), matched_room: null }, { onConflict: 'user_id' });
      return await queueStatus(uid, h);
    }
    case 'queueStatus': return await queueStatus(uid, h);
    default: return undefined;
  }
}

async function queueStatus(uid: string, h: Helpers) {
  const nowIso = new Date().toISOString();
  const { data: me } = await admin.from('mm_queue').update({ seen_at: nowIso }).eq('user_id', uid).select('*').maybeSingle();
  if (!me) return { status: 'idle' };
  if (me.matched_room) { const { data: r } = await admin.from('rooms').select('id, code').eq('id', me.matched_room).maybeSingle(); await admin.from('mm_queue').delete().eq('user_id', uid); return r ? { status: 'matched', roomId: r.id, code: r.code } : { status: 'idle' }; }
  const waited = (Date.now() - new Date(me.joined_at).getTime()) / 1000;
  const window = MM_CONFIG.baseWindow + MM_CONFIG.growPerSec * waited;
  const fresh = new Date(Date.now() - MM_CONFIG.staleSec * 1000).toISOString();
  const { data: q } = await admin.from('mm_queue').select('*').is('matched_room', null).gt('seen_at', fresh);
  const waiting = (q ?? []).filter((x) => x.user_id !== uid).sort((a, b) => Math.abs(a.rating - me.rating) - Math.abs(b.rating - me.rating));
  const target = waited >= MM_CONFIG.minWaitFor2 ? 2 : waited >= MM_CONFIG.minWaitFor3 ? 3 : MM_CONFIG.size;
  const group = [me]; const day = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  for (const c of waiting) {
    if (group.length >= target) break;
    if (Math.abs(c.rating - me.rating) > window) continue;
    // anti-colusión: no repetir los mismos rivales más de N veces al día en clasificatoria
    const { data: past } = await admin.from('match_players').select('room_id, match_results!inner(ranked, finished_at)').eq('user_id', uid).eq('match_results.ranked', true).gt('match_results.finished_at', day);
    let together = 0; if (past?.length) { const { count } = await admin.from('match_players').select('*', { count: 'exact', head: true }).eq('user_id', c.user_id).in('room_id', past.map((p) => p.room_id)); together = count ?? 0; }
    if (together >= MM_CONFIG.maxPairPerDay) continue;
    group.push(c);
  }
  if (group.length < target) return { status: 'searching', waited: Math.round(waited), found: group.length, need: target, window: Math.round(window) };
  // crear sala clasificatoria y reservar a los jugadores (si alguien ya fue tomado por otra búsqueda, se cancela)
  const cfg = sanitizeConfig(modeConfig('competitive', classicConfig()));
  let room: { id: string; code: string } | null = null;
  for (let i = 0; i < 6 && !room; i++) {
    const { data, error } = await admin.from('rooms').insert({ code: h.code(), host: group[0].user_id, config: cfg, status: 'lobby', ranked: true, mode: 'competitive', is_public: false, name: 'Clasificatoria' }).select('id, code').single();
    if (!error) room = data; else if (error.code !== '23505') throw new Fail('No se pudo crear la sala clasificatoria');
  }
  must(room, 'No se pudo crear la sala');
  const { data: taken } = await admin.from('mm_queue').update({ matched_room: room!.id }).in('user_id', group.map((g) => g.user_id)).is('matched_room', null).select('user_id');
  if ((taken?.length ?? 0) !== group.length) { // otra búsqueda ganó la carrera: se deshace y se sigue esperando
    await admin.from('mm_queue').update({ matched_room: null }).eq('matched_room', room!.id); await admin.from('rooms').delete().eq('id', room!.id); return { status: 'searching', waited: Math.round(waited), found: 1, need: target };
  }
  const profs = (await admin.from('profiles').select('id, username').in('id', group.map((g) => g.user_id))).data ?? [];
  const order = [...group].sort(() => rng() - 0.5);
  // cada quien lleva su ficha favorita (la última que eligió o equipó, incluidas las premium que compró) si nadie más la tiene; si no, una gratuita libre
  const usedTok = new Set<string>(); const favs = await Promise.all(order.map((g) => favoriteToken(g.user_id)));
  const picked = order.map((_, i) => { const f = favs[i]; const t = f && !usedTok.has(f) ? f : (h.TOKENS.find((x) => !usedTok.has(x)) ?? h.TOKENS[i % h.TOKENS.length]); usedTok.add(t); return t; });
  const rows = order.map((g, i) => ({ room_id: room!.id, user_id: g.user_id, name: profs.find((p) => p.id === g.user_id)?.username ?? 'Jugador', token: picked[i], color: h.COLORS[i % h.COLORS.length] }));
  // Jugadores + estado inicial + «playing»: si algo falla se deshace todo (sala y reserva en la cola) para que nadie quede atrapado en una sala a medias.
  const undo = async () => { await admin.from('mm_queue').update({ matched_room: null }).eq('matched_room', room!.id); await admin.from('rooms').delete().eq('id', room!.id); };
  const insPlayers = await admin.from('room_players').insert(rows);
  if (insPlayers.error) { await undo(); throw await dbError('queue', insPlayers.error, 'No se pudo crear la sala clasificatoria', { roomId: room!.id, userId: uid }); }
  const state = createGame(rows.map((r) => ({ id: r.user_id, name: r.name, token: r.token, color: r.color })), cfg, rng, Date.now());
  const started = await admin.rpc('room_start', { p_room: room!.id, p_host: group[0].user_id, p_expected: null, p_state: state, p_due_ms: state.timer?.deadline ?? null });
  if (started.error || !(started.data as { ok?: boolean } | null)?.ok) { await undo(); throw await dbError('queue', started.error ?? { message: `room_start: ${JSON.stringify(started.data)}` }, 'No se pudo iniciar la sala clasificatoria', { roomId: room!.id, userId: uid }); }
  await admin.from('mm_queue').delete().eq('user_id', uid);
  return { status: 'matched', roomId: room!.id, code: room!.code, players: rows.length, minRating: RANK_CONFIG.startRating };
}
