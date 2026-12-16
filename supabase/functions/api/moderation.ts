// Rangos de staff y moderación: expulsar, banear por tiempo, palabras prohibidas, registro de acciones.
// Todo se valida aquí con los permisos reales de la tabla `staff_roles` del que llama (nunca con lo que diga el cliente).
import { admin, Fail, must, isUuid } from './lib.ts';
import { findProfanity, PROFANITY_MESSAGE } from '../_shared/profanity.ts';
import { DIAMOND_CONFIG } from '../_shared/engine/index.ts';

type Role = { id: string; label: string; color: string; color2: string | null; icon: string; style: string; priority: number; can_moderate: boolean; can_manage: boolean; frame: boolean; glow: boolean; builtin: boolean };
type Helpers = { getRoom: (id: unknown) => Promise<any>; members: (id: string) => Promise<any[]>; play: (uid: string, roomId: string, actionId: string, a: any) => Promise<unknown> }; // deno-lint-ignore-line no-explicit-any

const BASE_ROLE: Role = { id: 'player', label: 'Jugador', color: '#98a0b0', color2: null, icon: 'none', style: 'plain', priority: 0, can_moderate: false, can_manage: false, frame: false, glow: false, builtin: true };
export async function permsOf(uid: string): Promise<Role> {
  const { data: p } = await admin.from('profiles').select('display_role').eq('id', uid).maybeSingle();
  const { data: r } = await admin.from('staff_roles').select('*').eq('id', p?.display_role ?? 'player').maybeSingle();
  return (r as Role) ?? BASE_ROLE;
}
const needMod = async (uid: string) => { const r = await permsOf(uid); must(r.can_moderate || r.can_manage, 'No tienes permisos de moderación', 403); return r; };
const needManage = async (uid: string) => { const r = await permsOf(uid); must(r.can_manage, 'Solo quien administra los rangos puede hacer esto', 403); return r; };
const log = (actor: string, action: string, target: string | null, detail: Record<string, unknown> = {}) => admin.from('mod_log').insert({ actor, action, target, detail });

// ── palabras prohibidas adicionales (las agrega el staff desde el panel); caché de 60 s
let wordCache: { at: number; list: string[] } = { at: 0, list: [] };
export async function extraWords() {
  if (Date.now() - wordCache.at < 60000) return wordCache.list;
  const { data } = await admin.from('banned_words').select('word'); wordCache = { at: Date.now(), list: (data ?? []).map((r) => r.word as string) }; return wordCache.list;
}
/** Rechaza el texto si tiene groserías. `what` describe el campo para el mensaje. */
export async function cleanText(text: unknown, what = 'texto') {
  const t = typeof text === 'string' ? text : ''; if (!t) return;
  if (findProfanity(t, await extraWords())) throw new Fail(`${PROFANITY_MESSAGE} (${what})`, 422);
}

// ── suspensiones
export async function activeBan(uid: string) {
  const { data } = await admin.from('user_bans').select('until, reason').eq('user_id', uid).eq('revoked', false).gt('until', new Date().toISOString()).order('until', { ascending: false }).limit(1);
  return data?.[0] ?? null;
}
export async function assertNotBanned(uid: string) {
  const b = await activeBan(uid); if (!b) return;
  const left = Math.max(1, Math.ceil((new Date(b.until).getTime() - Date.now()) / 60000));
  const txt = left >= 1440 ? `${Math.ceil(left / 1440)} día(s)` : left >= 60 ? `${Math.ceil(left / 60)} hora(s)` : `${left} minuto(s)`;
  throw new Fail(`Tu cuenta está suspendida (te quedan ${txt}).${b.reason ? ' Motivo: ' + b.reason : ''}`, 403);
}

async function kickFromRoom(target: string, room: any, h: Helpers) { // deno-lint-ignore-line no-explicit-any
  await admin.from('room_kicks').upsert({ room_id: room.id, user_id: target }, { onConflict: 'room_id,user_id', ignoreDuplicates: true });
  if (room.status === 'lobby') {
    await admin.from('room_players').delete().eq('room_id', room.id).eq('user_id', target);
    const left = await h.members(room.id);
    if (!left.length) await admin.from('rooms').delete().eq('id', room.id);
    else if (room.host === target) await admin.from('rooms').update({ host: left[0].user_id }).eq('id', room.id);
  } else if (room.status === 'playing') await h.play(target, room.id, crypto.randomUUID(), { type: 'resign' });
}
const roomsOf = async (uid: string) => {
  const { data } = await admin.from('room_players').select('room_id, rooms(id, host, status)').eq('user_id', uid);
  return ((data ?? []) as unknown as { rooms: { id: string; host: string; status: string } | null }[]).flatMap((r) => (r.rooms && r.rooms.status !== 'finished' ? [r.rooms] : []));
};
/** El que modera no puede actuar sobre alguien de igual o mayor rango (ni sobre sí mismo). */
async function assertAbove(actor: Role, actorId: string, target: string) {
  must(target !== actorId, 'No puedes moderarte a ti mismo');
  const t = await permsOf(target); must(actor.priority > t.priority, 'No puedes moderar a alguien de tu mismo rango o superior', 403);
}
const ROLE_RE = /^[a-z0-9_]{2,20}$/, HEX = /^#[0-9a-f]{6}$/i;

// deno-lint-ignore no-explicit-any
export async function moderationOps(uid: string, b: any, h: Helpers): Promise<unknown | undefined> {
  switch (b.op) {
    case 'modMe': { const r = await permsOf(uid); return { role: r.id, canModerate: r.can_moderate || r.can_manage, canManage: r.can_manage, priority: r.priority }; }

    // ── rangos
    case 'roleSave': {
      await needManage(uid);
      const id = String(b.id ?? '').trim().toLowerCase(); must(ROLE_RE.test(id), 'El identificador debe tener 2–20 letras minúsculas, números o _'); must(id !== 'player', 'El rango "player" no se puede editar');
      const label = String(b.label ?? '').trim().slice(0, 20); must(label.length >= 2, 'Escribe el nombre del rango'); await cleanText(label, 'nombre del rango');
      must(HEX.test(String(b.color)), 'Color inválido'); must(b.color2 == null || b.color2 === '' || HEX.test(String(b.color2)), 'Segundo color inválido');
      must(['none', 'crown', 'shield', 'star', 'heart', 'bolt', 'flame', 'diamond', 'wrench'].includes(b.icon), 'Icono inválido'); must(['plain', 'gradient', 'gold', 'ice', 'neon'].includes(b.style), 'Estilo inválido');
      const priority = Math.max(0, Math.min(99, Math.floor(Number(b.priority) || 0)));
      const { data: ex } = await admin.from('staff_roles').select('builtin').eq('id', id).maybeSingle();
      const row = { id, label, color: b.color, color2: b.color2 || null, icon: b.icon, style: b.style, priority: id === 'admin' ? 100 : priority, can_moderate: id === 'admin' ? true : !!b.canModerate, can_manage: id === 'admin' ? true : !!b.canManage, frame: !!b.frame, glow: !!b.glow, builtin: ex?.builtin ?? false };
      const { error } = await admin.from('staff_roles').upsert(row, { onConflict: 'id' }); must(!error, 'No se pudo guardar el rango');
      await log(uid, 'roleSave', null, { id }); return { ok: true };
    }
    case 'roleDelete': {
      await needManage(uid); const id = String(b.id ?? ''); const { data: r } = await admin.from('staff_roles').select('builtin').eq('id', id).maybeSingle();
      must(r, 'No existe ese rango', 404); must(!r!.builtin, 'Los rangos base no se pueden eliminar');
      await admin.from('profiles').update({ display_role: 'player', name_color: null }).eq('display_role', id); await admin.from('staff_roles').delete().eq('id', id);
      await log(uid, 'roleDelete', null, { id }); return { ok: true };
    }
    case 'roleAssign': {
      const me = await needManage(uid);
      let target = b.userId as string | undefined;
      if (!isUuid(target)) { const { data } = await admin.from('profiles').select('id').ilike('username', String(b.username ?? '').trim()).limit(1); target = data?.[0]?.id; }
      must(isUuid(target), 'No encontré a ese jugador', 404);
      const role = String(b.role ?? 'player'); const { data: rd } = await admin.from('staff_roles').select('priority').eq('id', role).maybeSingle(); must(rd, 'Ese rango no existe');
      must(target !== uid || role === me.id, 'No puedes cambiar tu propio rango');
      const color = b.nameColor ? String(b.nameColor) : null; must(color === null || HEX.test(color), 'Color inválido');
      const { error } = await admin.from('profiles').update({ display_role: role, name_color: role === 'player' ? null : color }).eq('id', target!); must(!error, 'No se pudo asignar el rango');
      await log(uid, 'roleAssign', target!, { role }); return { ok: true };
    }

    // ── buscar jugadores
    case 'modFind': {
      await needMod(uid); const q = String(b.q ?? '').trim().replace(/[%_]/g, ''); must(q.length >= 2, 'Escribe al menos 2 letras');
      const { data } = await admin.from('profiles').select('id, username, display_role, name_color, last_seen').ilike('username', `${q}%`).limit(10);
      const out = []; for (const p of data ?? []) out.push({ ...p, ban: await activeBan(p.id) }); return { users: out };
    }

    // ── regalar diamantes 💎 (solo quien administra rangos; queda en el registro y cada regalo es un movimiento distinto del libro de diamantes)
    case 'diamondGrant': {
      await needManage(uid); must(isUuid(b.userId), 'Jugador inválido');
      const amount = Number(b.amount); must(Number.isInteger(amount) && amount >= 1 && amount <= DIAMOND_CONFIG.staffMax, `La cantidad debe ser un número entero de 1 a ${DIAMOND_CONFIG.staffMax}`);
      const note = String(b.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
      const { data: target } = await admin.from('profiles').select('id').eq('id', b.userId).maybeSingle(); must(target, 'Ese jugador todavía no tiene perfil');
      const r = await admin.rpc('grant_diamonds', { p_user: b.userId, p_amount: amount, p_reason: 'staff', p_ref: crypto.randomUUID() });
      must(!r.error || r.error.code !== 'PGRST202', 'Los diamantes aún no están activados en la base de datos: falta ejecutar la migración 20261222000000_diamonds.sql');
      must(r.data === true, 'No se pudieron regalar los diamantes');
      await log(uid, 'diamond_grant', b.userId, { amount, note }); return { ok: true, amount };
    }
    // ── expulsar de una sala
    case 'modKick': {
      const me = await needMod(uid); must(isUuid(b.userId), 'Jugador inválido'); await assertAbove(me, uid, b.userId);
      const room = await h.getRoom(b.roomId); must((await h.members(room.id)).some((m) => m.user_id === b.userId), 'Ese jugador no está en la sala');
      await kickFromRoom(b.userId, room, h); await log(uid, 'kick', b.userId, { room: room.code }); return { ok: true };
    }
    // ── suspender la cuenta por un tiempo
    case 'modBan': {
      const me = await needMod(uid); must(isUuid(b.userId), 'Jugador inválido'); await assertAbove(me, uid, b.userId);
      const maxMin = me.can_manage ? 525600 : 10080; // moderadores: hasta 7 días; administración: hasta 1 año
      const minutes = Math.floor(Number(b.minutes)); must(minutes >= 1 && minutes <= maxMin, `La duración debe estar entre 1 minuto y ${maxMin >= 525600 ? '365 días' : '7 días'}`);
      const reason = String(b.reason ?? '').trim().slice(0, 100) || null;
      await admin.from('user_bans').insert({ user_id: b.userId, banned_by: uid, reason, until: new Date(Date.now() + minutes * 60000).toISOString() });
      await admin.from('mm_queue').delete().eq('user_id', b.userId);
      for (const r of await roomsOf(b.userId)) await kickFromRoom(b.userId, { ...r, id: r.id }, h);
      await log(uid, 'ban', b.userId, { minutes, reason }); return { ok: true };
    }
    case 'modUnban': { await needMod(uid); must(isUuid(b.userId), 'Jugador inválido'); await admin.from('user_bans').update({ revoked: true }).eq('user_id', b.userId).eq('revoked', false); await log(uid, 'unban', b.userId); return { ok: true }; }
    case 'modBans': {
      await needMod(uid);
      const { data } = await admin.from('user_bans').select('id, user_id, reason, until, created_at').eq('revoked', false).gt('until', new Date().toISOString()).order('until', { ascending: false }).limit(50);
      const ids = [...new Set((data ?? []).map((x) => x.user_id))]; const { data: ps } = ids.length ? await admin.from('profiles').select('id, username').in('id', ids) : { data: [] };
      return { bans: (data ?? []).map((x) => ({ ...x, username: ps?.find((p) => p.id === x.user_id)?.username ?? '—' })) };
    }
    case 'modLog': {
      await needMod(uid); const { data } = await admin.from('mod_log').select('*').order('id', { ascending: false }).limit(40);
      const ids = [...new Set((data ?? []).flatMap((x) => [x.actor, x.target].filter(Boolean)))]; const { data: ps } = ids.length ? await admin.from('profiles').select('id, username').in('id', ids as string[]) : { data: [] };
      const nm = (id: string | null) => ps?.find((p) => p.id === id)?.username ?? null;
      return { log: (data ?? []).map((x) => ({ ...x, actorName: nm(x.actor), targetName: nm(x.target) })) };
    }

    // ── palabras prohibidas
    case 'wordList': { await needMod(uid); const { data } = await admin.from('banned_words').select('word').order('word'); return { words: (data ?? []).map((x) => x.word) }; }
    case 'wordAdd': {
      await needMod(uid); const w = String(b.word ?? '').trim().toLowerCase(); must(/^[a-záéíóúüñ0-9]{2,30}$/.test(w), 'Escribe una sola palabra (2–30 letras)');
      await admin.from('banned_words').upsert({ word: w, added_by: uid }, { onConflict: 'word' }); wordCache.at = 0; await log(uid, 'wordAdd', null, { w }); return { ok: true };
    }
    case 'wordRemove': { await needMod(uid); await admin.from('banned_words').delete().eq('word', String(b.word ?? '')); wordCache.at = 0; return { ok: true }; }
    default: return undefined;
  }
}
