// Perfil, progreso, misiones, tienda y cierre de partidas. Todo valida y escribe en el servidor.
import { cleanText } from './moderation.ts';
import { admin, Fail, must, isUuid } from './lib.ts';
import {
  summarize, ratingChanges, RANK_CONFIG, XP_CONFIG, COIN_CONFIG, SEASON_CONFIG, rankOf, pickMissions, dayKey, weekKey, missionDelta,
  achievementsFor, ACHIEVEMENTS, SHOP, shopItem, FREE_ITEMS, DEFAULT_EQUIP, DAILY_POOL, WEEKLY_POOL, currencyOf, DIAMOND_CONFIG, diamondsForMatch,
  type MatchSummary, type GameState, type Config,
} from '../_shared/engine/index.ts';

const CASUAL_DAILY_CAP = 10; // partidas casuales por día que dan XP/monedas (evita cultivar con amigos)
const BAD = /(admin|moderador|soporte|fuck|puta|mierda|nazi)/i;
const rewardOf = { daily: { xp: XP_CONFIG.daily, coins: COIN_CONFIG.daily }, weekly: { xp: XP_CONFIG.weekly, coins: COIN_CONFIG.weekly } };

export async function ensureProfile(uid: string) {
  const { data } = await admin.from('profiles').select('*').eq('id', uid).maybeSingle();
  if (data) return data;
  for (let i = 0; i < 10; i++) {
    const username = `Jugador${Math.floor(1000 + Math.random() * 9000)}`;
    const { data: ins, error } = await admin.from('profiles').insert({ id: uid, name: username, username }).select('*').single();
    if (!error) return ins;
    if (error.code !== '23505') { const { data: again } = await admin.from('profiles').select('*').eq('id', uid).maybeSingle(); if (again) return again; }
  }
  throw new Fail('No se pudo crear el perfil');
}
async function ensureMissions(uid: string) {
  const now = new Date(); const rows = [
    ...pickMissions('daily', dayKey(now), uid).map((m) => ({ user_id: uid, mission_id: m.id, period_key: dayKey(now), target: m.target })),
    ...pickMissions('weekly', weekKey(now), uid).map((m) => ({ user_id: uid, mission_id: m.id, period_key: weekKey(now), target: m.target })),
  ];
  await admin.from('user_missions').upsert(rows, { onConflict: 'user_id,mission_id,period_key', ignoreDuplicates: true });
}
export const owned = async (uid: string) => new Set<string>([...FREE_ITEMS, ...((await admin.from('inventory').select('item_id').eq('user_id', uid)).data ?? []).map((r) => r.item_id)]);
/** Otorga diamantes una sola vez por (jugador, motivo, referencia). Devuelve cuántos se otorgaron (0 si ya estaban pagados o si falta la migración). */
export async function grantDiamonds(uid: string, amount: number, reason: string, ref: string): Promise<number> {
  if (!(amount > 0)) return 0;
  const r = await admin.rpc('grant_diamonds', { p_user: uid, p_amount: Math.floor(amount), p_reason: reason, p_ref: ref });
  return r.data === true ? Math.floor(amount) : 0;
}

// deno-lint-ignore no-explicit-any
export async function progressOps(uid: string, b: any): Promise<unknown | undefined> {
  switch (b.op) {
    case 'me': {
      const season = await admin.rpc('ensure_season');
      const prof = await ensureProfile(uid); await ensureMissions(uid);
      await admin.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', uid);
      // recompensa de temporadas cerradas (una sola vez por temporada)
      const { data: hist } = await admin.from('season_history').select('*').eq('user_id', uid).eq('rewarded', false);
      const seasonRewards: { season: number; rank: string; coins: number; diamonds: number }[] = [];
      for (const h of hist ?? []) {
        const { data: ok } = await admin.from('season_history').update({ rewarded: true }).eq('season', h.season).eq('user_id', uid).eq('rewarded', false).select('season');
        if (ok?.length) { const coins = SEASON_CONFIG.rewards[h.rank_id as keyof typeof SEASON_CONFIG.rewards] ?? 0; await admin.rpc('grant_reward', { p_user: uid, p_xp: 0, p_coins: coins }); const diamonds = await grantDiamonds(uid, DIAMOND_CONFIG.season[h.rank_id as string] ?? 0, 'temporada', String(h.season)); seasonRewards.push({ season: h.season, rank: h.rank_id, coins, diamonds }); }
      }
      const [{ data: fresh }, { data: missions }, { data: ach }, { data: inv }, { data: seasons }, { data: past }] = await Promise.all([
        admin.from('profiles').select('*').eq('id', uid).single(),
        admin.from('user_missions').select('*').eq('user_id', uid).in('period_key', [dayKey(new Date()), weekKey(new Date())]),
        admin.from('user_achievements').select('achievement_id, unlocked_at').eq('user_id', uid),
        admin.from('inventory').select('item_id').eq('user_id', uid),
        admin.from('seasons').select('*').order('id', { ascending: false }).limit(1),
        admin.from('season_history').select('season, final_rating, rank_id, wins, games').eq('user_id', uid).order('season', { ascending: false }).limit(10),
      ]);
      return { profile: { ...(fresh ?? prof), equipped: { ...DEFAULT_EQUIP, avatar: fresh?.avatar, frame: fresh?.frame, title: fresh?.title, ...(fresh?.equipped ?? {}) } }, missions: missions ?? [], achievements: ach ?? [], inventory: [...FREE_ITEMS, ...(inv ?? []).map((r) => r.item_id)], season: seasons?.[0] ?? { id: season }, seasonHistory: past ?? [], seasonRewards };
    }
    case 'setName': {
      const prof = await ensureProfile(uid);
      const n = typeof b.name === 'string' ? b.name.trim() : '';
      must(/^[A-Za-z0-9_]{3,16}$/.test(n), 'El nombre debe tener de 3 a 16 caracteres: letras, números o guion bajo');
      must(!BAD.test(n), 'Ese nombre no está permitido'); await cleanText(n, 'nombre');
      if (prof.username === n) return { ok: true, username: n };
      if (prof.last_name_change) must(Date.now() - new Date(prof.last_name_change).getTime() > 24 * 3600 * 1000 || /^Jugador\d{4}$/.test(prof.username ?? ''), 'Solo puedes cambiar el nombre una vez al día');
      const { error } = await admin.from('profiles').update({ username: n, name: n, last_name_change: new Date().toISOString() }).eq('id', uid);
      if (error) { if (error.code === '23505') throw new Fail('Ese nombre ya está en uso'); throw new Fail('No se pudo guardar el nombre'); }
      return { ok: true, username: n };
    }
    case 'equip': {
      const item = shopItem(String(b.item)); must(item, 'Objeto desconocido'); must((await owned(uid)).has(item!.id), 'No tienes ese objeto', 403);
      must(item!.type !== 'emotePack', 'Los paquetes de emoticones se usan desde el chat de la partida');
      await ensureProfile(uid);
      if (item!.type === 'avatar' || item!.type === 'frame' || item!.type === 'title') await admin.from('profiles').update({ [item!.type]: item!.id }).eq('id', uid);
      else { // la ficha se guarda con el id de la pieza (`equipped.piece`); lo demás, con el id del objeto
        const { data } = await admin.from('profiles').select('equipped').eq('id', uid).single();
        await admin.from('profiles').update({ equipped: { ...(data?.equipped ?? {}), [item!.type]: item!.type === 'piece' ? item!.value : item!.id } }).eq('id', uid);
      }
      return { ok: true };
    }
    case 'setLook': { // ajuste visual de la ficha RGB: 'cycle' (cambia sola de color) o un matiz fijo 0–359. Es solo estética; no necesita tienda.
      const hue = b.hue === 'cycle' ? 'cycle' : Number.isInteger(b.hue) && b.hue >= 0 && b.hue <= 359 ? String(b.hue) : null; must(hue !== null, 'Color inválido');
      await ensureProfile(uid); const { data } = await admin.from('profiles').select('equipped').eq('id', uid).single();
      await admin.from('profiles').update({ equipped: { ...(data?.equipped ?? {}), pieceHue: hue } }).eq('id', uid); return { ok: true };
    }
    case 'diamondHistory': {
      const { data } = await admin.from('diamond_ledger').select('delta, reason, ref, balance_after, created_at').eq('user_id', uid).order('id', { ascending: false }).limit(30);
      return { rows: data ?? [] };
    }
    case 'buy': {
      const item = shopItem(String(b.item)); must(item, 'Objeto desconocido'); must(!item!.free, 'Ese objeto ya es tuyo');
      await ensureProfile(uid);
      const dia = currencyOf(item!) === 'diamonds';
      const ok = await admin.rpc(dia ? 'buy_item_diamonds' : 'buy_item', { p_user: uid, p_item: item!.id, p_price: item!.price });
      must(!ok.error || ok.error.code !== 'PGRST202', 'Los diamantes aún no están activados en la base de datos: falta ejecutar la migración 20261222000000_diamonds.sql');
      must(ok.data === true, ok.data === false ? `No tienes ${dia ? 'diamantes' : 'monedas'} suficientes o ya lo posees` : 'No se pudo comprar');
      const { data: inv } = await admin.from('inventory').select('item_id').eq('user_id', uid);
      if ((inv?.length ?? 0) >= 10) await unlock(uid, ['collector']);
      return { ok: true };
    }
    case 'claimMission': {
      const id = String(b.id); const period = String(b.period);
      const def = [...DAILY_POOL, ...WEEKLY_POOL].find((m) => m.id === id); must(def, 'Misión desconocida');
      must(period === dayKey(new Date()) || period === weekKey(new Date()), 'Esa misión ya no está vigente');
      const { data } = await admin.from('user_missions').update({ claimed: true }).eq('user_id', uid).eq('mission_id', id).eq('period_key', period).eq('claimed', false).gte('progress', def!.target).select('mission_id');
      must(data?.length, 'La misión no está completada o ya la reclamaste');
      const r = rewardOf[def!.kind]; await admin.rpc('grant_reward', { p_user: uid, p_xp: r.xp, p_coins: r.coins });
      const diamonds = await grantDiamonds(uid, def!.kind === 'weekly' ? DIAMOND_CONFIG.weekly : DIAMOND_CONFIG.daily, 'mision', `${id}|${period}`);
      return { ok: true, xp: r.xp, coins: r.coins, diamonds };
    }
    case 'matchResult': {
      must(isUuid(b.roomId), 'Sala inválida');
      const { data: mem } = await admin.from('room_players').select('user_id').eq('room_id', b.roomId).eq('user_id', uid).maybeSingle(); must(mem, 'No participaste', 403);
      const { data } = await admin.from('match_results').select('*').eq('room_id', b.roomId).maybeSingle();
      return { result: data ?? null };
    }
    case 'publicProfile': {
      must(isUuid(b.userId), 'Jugador inválido');
      const { data: p } = await admin.rpc('public_profile', { uid: b.userId });
      const { data: hist } = await admin.from('season_history').select('season, rank_id, final_rating').eq('user_id', b.userId).order('season', { ascending: false }).limit(5);
      return { profile: p?.[0] ?? null, seasons: hist ?? [] };
    }
    default: return undefined;
  }
}

async function unlock(uid: string, ids: string[]) {
  if (!ids.length) return [] as string[];
  const { data } = await admin.from('user_achievements').upsert(ids.map((achievement_id) => ({ user_id: uid, achievement_id })), { onConflict: 'user_id,achievement_id', ignoreDuplicates: true }).select('achievement_id');
  const fresh = (data ?? []).map((r) => r.achievement_id);
  for (const id of fresh) { const a = ACHIEVEMENTS.find((x) => x.id === id); if (a) { await admin.rpc('grant_reward', { p_user: uid, p_xp: 0, p_coins: a.coins }); await grantDiamonds(uid, DIAMOND_CONFIG.achievement, 'logro', id); } }
  return fresh;
}

/** Cierra una partida terminada: resultados, puntos, XP, monedas, rachas, misiones y logros. Es idempotente (una fila por sala). */
export async function finalizeIfOver(room: { id: string; config: unknown; ranked?: boolean; mode?: string }, state: unknown) {
  const s = state as GameState; if (s.phase !== 'over') return;
  const cfg = room.config as Config; const sum: MatchSummary = summarize(s, cfg);
  const ranked = !!room.ranked && sum.valid;
  const seasonId = ranked ? ((await admin.rpc('ensure_season')).data as number) : null;
  const ins = await admin.from('match_results').insert({ room_id: room.id, ranked: !!room.ranked, mode: room.mode ?? cfg.rules.mode ?? 'classic', season: seasonId, turns: sum.turns, rounds: sum.rounds, valid: sum.valid, winner: sum.players.find((p) => p.place === 1 && !p.bot)?.id ?? null, summary: { players: sum.players, hist: sum.hist, humans: sum.humans } });
  if (ins.error) { if (ins.error.code === '23505') return; throw new Error(ins.error.message); }
  if (!sum.valid) return; // partidas con <2 humanos o demasiado cortas no dan nada
  const humans = sum.players.filter((p) => !p.bot);
  const { data: profs } = await admin.from('profiles').select('*').in('id', humans.map((h) => h.id));
  const pr = new Map((profs ?? []).map((p) => [p.id, p])); const today = dayKey(new Date());
  const deltas = ranked ? ratingChanges(humans.map((h, i) => ({ id: h.id, place: i + 1, rating: pr.get(h.id)?.rating ?? RANK_CONFIG.startRating, abandoned: h.abandoned }))) : {};
  const extras: Record<string, unknown> = {};
  for (const [i, h] of humans.entries()) {
    const p = pr.get(h.id) ?? (await ensureProfile(h.id)); const win = i === 0 && !h.abandoned;
    const capped = !ranked && p.rewarded_day === today && p.rewarded_today >= CASUAL_DAILY_CAP;
    const firstWin = win && p.last_win_day !== today;
    let xp = h.abandoned || capped ? 0 : XP_CONFIG.game + (win ? XP_CONFIG.win : 0) + (firstWin ? XP_CONFIG.firstWinOfDay : 0);
    let coins = h.abandoned || capped ? 0 : COIN_CONFIG.game + (win ? COIN_CONFIG.win : i === 1 ? COIN_CONFIG.place2 : i === 2 ? COIN_CONFIG.place3 : 0) + (firstWin ? COIN_CONFIG.firstWinOfDay : 0);
    xp = Math.max(0, xp); coins = Math.max(0, coins);
    await admin.rpc('apply_match_result', { p_user: h.id, p_room: room.id, p_place: i + 1, p_rating_before: p.rating, p_delta: deltas[h.id] ?? 0, p_xp: xp, p_coins: coins, p_win: win, p_ranked: ranked, p_abandoned: h.abandoned, p_stats: h.stats, p_season: seasonId, p_count_streak: ranked });
    const diamonds = await grantDiamonds(h.id, diamondsForMatch({ abandoned: h.abandoned, capped, win, firstWin }), 'partida', room.id); // idempotente por sala
    // misiones (diarias y semanales vigentes)
    if (!h.abandoned) {
      const d = missionDelta({ ...h, place: i + 1 }, humans.length); const now = new Date();
      for (const [kind, key] of [['daily', dayKey(now)], ['weekly', weekKey(now)]] as const) for (const m of pickMissions(kind, key, h.id)) { const amt = Math.floor(d[m.metric] ?? 0); if (amt > 0) await admin.rpc('bump_mission', { p_user: h.id, p_id: m.id, p_period: key, p_amount: amt, p_target: m.target }); }
    }
    const { data: after } = await admin.from('profiles').select('streak, rating').eq('id', h.id).single();
    const inv = (await admin.from('inventory').select('item_id', { count: 'exact', head: true }).eq('user_id', h.id)).count ?? 0;
    const newAch = await unlock(h.id, h.abandoned ? [] : achievementsFor({ ...h, place: i + 1 }, win, after?.streak ?? 0, inv));
    extras[h.id] = { xp, coins, diamonds, capped, firstWin, ratingBefore: p.rating, ratingAfter: after?.rating ?? p.rating, delta: deltas[h.id] ?? 0, streak: after?.streak ?? 0, newAch, rankBefore: rankOf(p.rating).label, rankAfter: rankOf(after?.rating ?? p.rating).label };
  }
  await admin.from('match_results').update({ summary: { players: sum.players, hist: sum.hist, humans: sum.humans, extras } }).eq('room_id', room.id);
}
export { SHOP };
