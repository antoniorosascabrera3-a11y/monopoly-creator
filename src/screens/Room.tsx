import { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, X } from 'lucide-react';
import { maxPlayersFor, themeIdOfBoard, THEMES, pieceStyle } from '@engine/index.ts';
import { t, errText, displayName } from '../lib/i18n';
import { useApp } from '../lib/ctx';
import { api } from '../lib/api';
import { useRoom, type Room as RoomT, type RP } from '../lib/useRoom';
import { PRESET_COLORS, loadTokens, type SavedToken } from '../lib/tokens';
import { imageToToken } from '../lib/img';
import { TokenIcon } from '../components/ui';
import { DIAMOND_PRICE, FREE_PIECES, PREMIUM_PIECES, holderOfPiece, ownsPiece, pieceAssignments, pieceName, pieceOfToken, pieceToken, type Holder } from '@engine/index.ts';
import { rgbThumb, thumbUrl } from '../utils/vehicles3d';
import { Game } from './Game';
import { PlayerName, AdminJoinBanner, useStaff } from '../components/AdminName';
import { ModMenu, useCanModerate } from '../components/ModMenu';
import { ChatDock } from '../components/ChatDock';
import { SceneryPicker } from '../components/SceneryPicker';

const msg = errText;

/** Casilla de una pieza en la sala: libre, tuya, asignada sola a otro (se puede quitar), elegida por otro (bloqueada) o premium sin comprar. */
function PieceButton({ pc, holders, uid, owned, price, onPick }: { pc: { id: string; name: string }; holders: Holder[]; uid: string; owned: boolean; price?: number; onPick: () => void }) {
  const h = holderOfPiece(holders, pc.id as never); const mine = h?.id === uid; const soft = !!h && !mine && !h.set; const blocked = !!h && !mine && h.set;
  const hn = h ? displayName(h.name).replace(/\s*\(.*\)$/, '') : ''; // "Bot 1 (normal)" → "Bot 1" para que quepa en la casilla
  const locked = !owned;
  const who = locked ? `🔒 ${price} 💎` : !h ? t('libre') : mine ? t('tuya') : soft ? `↔ ${hn}` : hn;
  return (
    <li>
      <button disabled={blocked} onClick={onPick} aria-pressed={mine} data-piece={pc.id} data-locked={locked || undefined}
        aria-label={locked ? t('{name}: ficha premium sin comprar, cuesta {price} diamantes', { name: pc.name, price }) : `${t(pc.name)}: ${!h ? t('libre') : mine ? t('es tu ficha') : blocked ? t('elegida por {holder}', { holder: h.name }) : t('asignada automáticamente a {holder}; si la eliges, a esa persona se le dará otra', { holder: h.name })}`}
        title={locked ? t('Premium · {price} 💎. Se compra en la Tienda.', { price }) : soft ? t('Se le asignó sola a {name}. Si la eliges, a esa persona se le dará otra pieza libre.', { name: h!.name }) : blocked ? t('La eligió {name}', { name: h!.name }) : undefined}
        className="relative flex w-full flex-col items-center rounded-lg border p-1 disabled:cursor-not-allowed" style={{ borderColor: mine ? 'var(--gold)' : 'var(--line)', outline: mine ? '2px solid var(--gold)' : undefined, background: 'var(--bg)' }}>
        <img src={thumbUrl(pc.id)} alt="" className={`aspect-square w-full object-contain${rgbThumb(pc.id) ? ' rgb-thumb' : ''}`} style={{ opacity: blocked ? 0.3 : locked ? 0.55 : soft ? 0.75 : 1, filter: locked ? 'saturate(0.6)' : undefined }} draggable={false} />
        <span className="w-full truncate text-center text-[10px] font-bold leading-tight">{t(pc.name)}</span>
        <span className="muted w-full truncate text-center text-[9px] leading-tight" style={{ color: soft ? 'var(--gold)' : undefined }}>{who}</span>
      </button>
    </li>
  );
}

export function Lobby({ room, players, online, reload }: { room: Room_; players: RP[]; online: Set<string>; reload: () => Promise<void> }) {
  const { uid, go, toast, me: prof } = useApp();
  const me = players.find((p) => p.user_id === uid);
  const isHost = room.host === uid;
  const [saved, setSaved] = useState<SavedToken[]>([]);
  const [name, setName] = useState(me?.name ?? '');
  const [emoji, setEmoji] = useState(''); const [custom, setCustom] = useState('#ff4d6d');
  const [pstyle, setPstyle] = useState<'all' | 'rgb' | 'normal'>('all');
  useEffect(() => { loadTokens(uid).then(setSaved).catch((e) => console.warn('No se pudieron leer las fichas guardadas', e)); }, [uid]);
  useEffect(() => { if (me && !name) setName(me.name); }, [me, name]);

  // Siempre se vuelve a leer la sala, también cuando el servidor rechaza el cambio (p. ej. porque otro jugador acaba de tomar esa ficha): el menú nunca se queda con datos viejos.
  const patch = async (p: Record<string, string>) => { try { await api({ op: 'setPlayer', roomId: room.id, ...p }); } catch (e) { toast(msg(e), 'err'); } finally { await reload().catch(() => {}); } };
  const bots = (room.bots ?? []) as { id: string; name: string; token: string; color: string; level: string }[];
  const takenTok = (tl: string) => players.some((p) => p.user_id !== uid && p.token === tl);
  // Quién tiene cada ficha: jugadores y bots. `set` = la eligió él mismo; si no, se le asignó sola y se la puede quedar otro (recibirá una libre).
  const holders: Holder[] = [...players.map((p) => ({ id: p.user_id, name: p.name, token: p.token, bot: false, set: p.token_set !== false })), ...bots.map((b) => ({ id: b.id, name: b.name, token: b.token, bot: true, set: false }))];
  const assigned = pieceAssignments(holders.map((h) => ({ id: h.id, token: h.token })));
  const takenCol = (c: string) => players.some((p) => p.user_id !== uid && p.color === c) || bots.some((b) => b.color === c);
  const link = `${location.origin}${location.pathname}?sala=${room.code}`;
  const r = room.config.rules;
  const mapId = themeIdOfBoard(room.config.board);
  const staff = useStaff(players.map((p) => p.user_id));
  const canMod = useCanModerate();
  const total = players.length + bots.length;
  const maxP = Math.min(room.max_players ?? 8, maxPlayersFor(room.config.board.length));
  // Una sola operación de bots a la vez: los botones se desactivan mientras se guarda (antes un doble clic enviaba dos solicitudes que se pisaban).
  // Siempre se vuelve a leer la sala al terminar, salga bien o mal, para no quedarse con una lista vieja.
  const gate = useRef(false); const [pending, setPending] = useState<string | null>(null); const [fillLevel, setFillLevel] = useState<'easy' | 'normal' | 'hard'>('normal');
  const botOp = async (key: string, body: Record<string, unknown>, done?: (r: { added?: number }) => string | null) => {
    if (gate.current) return; gate.current = true; setPending(key);
    try { const r = await api<{ added?: number }>({ roomId: room.id, reqId: crypto.randomUUID(), ...body }); const m = done?.(r); if (m) toast(m, 'ok'); }
    catch (e) { toast(msg(e), 'err'); }
    finally { await reload().catch((er) => console.warn('No se pudo releer la sala', er)); gate.current = false; setPending(null); }
  };
  const [starting, setStarting] = useState(false);
  const freeSlots = Math.max(0, maxP - total);
  const lvlName = (l: string) => (l === 'easy' ? t('Fácil') : l === 'hard' ? t('Difícil') : t('Normal'));

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-4">
      <div className="mb-4 flex items-center gap-3">
        <button className="btn !px-3 !py-1.5" onClick={() => go({ name: 'menu' })}>{t('← Menú')}</button>
        <h1 className="display text-2xl">{room.name || t('Sala de espera')}</h1>
        <span className="chip">{room.ranked ? t('Clasificatoria') : room.is_public ? t('Pública') : t('Privada')}</span>{room.mode && room.mode !== 'classic' && <span className="chip">{room.mode}</span>}
        {mapId && <span className="chip" title={t(THEMES[mapId].desc)}>{THEMES[mapId].icon} {t(THEMES[mapId].name)}</span>}
      </div>

      <div className="panel mb-4 p-4 text-center">
        <div className="muted text-sm">{t('Comparte este código con tus amigos')}</div>
        <div className="display my-1 text-5xl tracking-[0.25em]" aria-label={t('Código {v}', { v: room.code.split('').join(' ') })}>{room.code}</div>
        <div className="flex justify-center gap-2">
          <button className="btn !py-1.5" onClick={() => { navigator.clipboard?.writeText(room.code); toast(t('Código copiado'), 'ok'); }}>{t('Copiar código')}</button>
          <button className="btn !py-1.5" onClick={() => { navigator.clipboard?.writeText(link); toast(t('Enlace copiado'), 'ok'); }}>{t('Copiar enlace')}</button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="panel p-4">
          <h2 className="display mb-2 text-lg">{t('Jugadores ({total}/{maxP})', { total, maxP })}</h2>
          <ul className="space-y-2">
            {players.map((p) => (
              <li key={p.user_id} className="flex items-center gap-2">
                <TokenIcon token={p.token} color={p.color} size={34} />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold"><PlayerName name={p.name} staff={staff(p.user_id)} />{p.user_id === uid && t(' (tú)')}{p.user_id === room.host && t(' · anfitrión')}</span><span className="muted block truncate text-xs">{t(pieceName(assigned.get(p.user_id)!))}{pieceOfToken(p.token) ? (p.token_set === false ? ' · ' + t('asignada') : '') : ' (' + t('asignada') + ')'}</span></span>
                {canMod(staff(p.user_id), p.user_id) && <ModMenu roomId={room.id} userId={p.user_id} name={p.name} />}
                <span title={online.has(p.user_id) ? t('Conectado') : t('Desconectado')} className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: online.has(p.user_id) ? 'var(--ok)' : '#9ca3af' }} />
              </li>
            ))}
            {bots.map((b) => <li key={b.id} className="flex items-center gap-2" data-bot={b.id}><TokenIcon token={b.token} color={b.color} size={34} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold"><Bot size={13} className="mr-1 inline" />{displayName(b.name)}</span><span className="muted block truncate text-xs">{t('{pieceName} · bot controlado por el servidor', { pieceName: t(pieceName(assigned.get(b.id)!)) })}</span></span>
              {isHost && !room.ranked && <select className="field !w-auto !py-0.5 text-xs" aria-label={t('Dificultad del bot')} value={b.level} disabled={!!pending} onChange={(e) => botOp(`lvl:${b.id}`, { op: 'setBot', botId: b.id, level: e.target.value })}>{(['easy', 'normal', 'hard'] as const).map((l) => <option key={l} value={l}>{lvlName(l)}</option>)}</select>}
              {isHost && <button className="btn !p-1.5" aria-label={t('Quitar bot')} disabled={!!pending} onClick={() => botOp(`rm:${b.id}`, { op: 'removeBot', botId: b.id })}>{pending === `rm:${b.id}` ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />}</button>}</li>)}
          </ul>
          {isHost && !room.ranked && <div className="mt-3 space-y-2 border-t pt-3" style={{ borderColor: 'var(--line)' }}>
            <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs font-bold">{t('Añadir bot:')}</span>{(['easy', 'normal', 'hard'] as const).map((l) => <button key={l} className="btn !py-1 text-xs" disabled={freeSlots === 0 || !!pending} data-add-bot={l} onClick={() => botOp(`add:${l}`, { op: 'addBot', level: l })}>{pending === `add:${l}` ? <><Loader2 size={12} className="mr-1 inline animate-spin" />{t('Añadiendo…')}</> : lvlName(l)}</button>)}</div>
            <div className="flex flex-wrap items-center gap-1.5">
              <select className="field !w-auto !py-1 text-xs" aria-label={t('Dificultad de los bots')} value={fillLevel} disabled={!!pending} onChange={(e) => setFillLevel(e.target.value as 'easy' | 'normal' | 'hard')}>{(['easy', 'normal', 'hard'] as const).map((l) => <option key={l} value={l}>{lvlName(l)}</option>)}</select>
              <button className="btn !py-1 text-xs" disabled={freeSlots === 0 || !!pending} data-fill-bots onClick={() => botOp('fill', { op: 'fillBots', level: fillLevel }, (r) => (r.added ? t('Bots añadidos: {n}', { n: r.added }) : null))}>{pending === 'fill' ? <><Loader2 size={12} className="mr-1 inline animate-spin" />{t('Añadiendo…')}</> : t('Llenar con bots')}</button>
              {bots.length > 0 && <button className="btn !py-1 text-xs" disabled={!!pending} data-clear-bots onClick={() => botOp('clear', { op: 'clearBots' })}>{pending === 'clear' ? <><Loader2 size={12} className="mr-1 inline animate-spin" />{t('Quitando…')}</> : t('Quitar todos')}</button>}
            </div>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!r.botReplace} disabled={!!pending} onChange={(e) => botOp('replace', { op: 'setBotReplace', value: e.target.checked })} />{t('Reemplazar por un bot a quien se ausente (3 turnos sin actuar)')}</label>
            <p className="muted text-[11px]">{t('Los bots son jugadores automáticos, siempre identificados. Las partidas con bots no dan puntos competitivos.')}</p></div>}
          <p className="muted mt-3 text-xs">{t('Dinero inicial ${startMoney} · Salida ${goSalary} · {v} subastas · {v2} hipotecas{v3} · lanzar {v4} · gestionar {v5}{v6}', { startMoney: r.startMoney, goSalary: r.goSalary, v: r.auctions ? t('con') : t('sin'), v2: r.mortgages ? t('con') : t('sin'), v3: r.maxTurns ? t(' · máx. {maxTurns} rondas', { maxTurns: r.maxTurns }) : '', v4: r.rollSeconds ? `${r.rollSeconds} s` : t('sin límite'), v5: r.manageSeconds ? `${r.manageSeconds} s` : t('sin límite'), v6: r.specialCards ? ' · ' + t('cartas especiales') : '' })}</p>
        </div>

        <div className="panel p-4">
          <h2 className="display mb-2 text-lg">{t('Tu ficha')}</h2>
          <label className="lbl" htmlFor="pname">{t('Nombre')}</label>
          <div className="mb-3 flex gap-2"><input id="pname" className="field" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn" onClick={() => patch({ name })}>{t('Guardar')}</button></div>
          <div className="mb-1 text-sm font-semibold">{t('Pieza 3D')}</div>
          <ul className="mb-1 grid grid-cols-5 gap-1.5" aria-label={t('Elegir ficha')}>
            {FREE_PIECES.map((pc) => <PieceButton key={pc.id} pc={pc} holders={holders} uid={uid} owned onPick={() => patch({ token: pieceToken(pc.id) })} />)}
          </ul>
          <div className="mb-1 mt-3 flex items-center justify-between gap-2 text-sm font-semibold">
            <span>{t('Fichas premium')} <span aria-hidden>💎</span></span>
            <button className="muted text-xs underline" onClick={() => go({ name: 'shop' })}>{t('Ir a la tienda')}</button>
          </div>
          <div className="mb-1.5 flex gap-1" role="group" aria-label={t('Estilo de ficha')}>
            {([['all', t('Todas')], ['rgb', 'RGB'], ['normal', t('Normales')]] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={pstyle === k} onClick={() => setPstyle(k)} className={`chip cursor-pointer ${pstyle === k ? 'chip-gold' : ''}`}>{k === 'rgb' ? label : t(label)}</button>
            ))}
          </div>
          <ul className="mb-1 grid max-h-[22rem] grid-cols-5 gap-1.5 overflow-y-auto pr-0.5" aria-label={t('Fichas premium')}>
            {[...PREMIUM_PIECES].filter((pc) => pstyle === 'all' || pieceStyle(pc.id) === pstyle).map((pc) => ({ pc, own: ownsPiece(new Set(prof?.inventory ?? []), pc.id) })).sort((a, b) => Number(b.own) - Number(a.own)).map(({ pc, own: owned }) => (
              <PieceButton key={pc.id} pc={pc} holders={holders} uid={uid} owned={owned} price={DIAMOND_PRICE[pc.rarity]}
                onPick={() => (owned ? patch({ token: pieceToken(pc.id) }) : toast(t('{name} es premium: cuesta {v} 💎. Cómprala en la Tienda y vuelve a elegirla aquí.', { name: t(pc.name), v: DIAMOND_PRICE[pc.rarity] }), 'err'))} />
            ))}
          </ul>
          <p className="muted mb-3 text-[11px]">{t('Las piezas con “↔ nombre” se le asignaron solas a esa persona: si la eliges, recibe otra. Las que dicen solo un nombre ya las eligió él o ella. Tu última elección se guarda para la próxima sala.')}</p>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {PRESET_COLORS.map((c) => <button key={c} disabled={takenCol(c)} onClick={() => patch({ color: c })} aria-label={t('Color {c}', { c })} className="h-7 w-7 rounded-full ring-1 ring-black/30 disabled:opacity-25" style={{ background: c, outline: me?.color === c ? '3px solid var(--gold)' : undefined, outlineOffset: 1 }} />)}
            <label className="flex items-center gap-1 text-xs" title={t('Elige cualquier color')}><input type="color" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label={t('Color personalizado')} className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent p-0" /><button className="btn !px-2 !py-1 text-xs" disabled={takenCol(custom)} onClick={() => patch({ color: custom })}>{t('Usar este color')}</button></label>
          </div>
          <details className="text-sm"><summary className="muted cursor-pointer">{t('Usar emoji o imagen propia (en 3D se te asignará una pieza libre)')}</summary>
          {saved.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{saved.map((sv, i) => <button key={i} disabled={takenTok(sv.token)} onClick={() => patch({ token: sv.token })} aria-label={t('Usar ficha guardada')} className="rounded-full p-0.5 disabled:opacity-30"><TokenIcon token={sv.token} color={me?.color ?? '#475569'} size={30} /></button>)}</div>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input className="field !w-24" placeholder={t('Emoji')} maxLength={4} value={emoji} onChange={(e) => setEmoji(e.target.value)} aria-label={t('Emoji propio')} />
            <button className="btn !py-1.5" disabled={!emoji.trim()} onClick={() => { patch({ token: emoji.trim() }); setEmoji(''); }}>{t('Usar emoji')}</button>
            <label className="btn !py-1.5 cursor-pointer">{t('Subir imagen')}<input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { patch({ token: await imageToToken(f) }); } catch (er) { toast(msg(er), 'err'); } e.target.value = ''; }} />
            </label>
          </div>
          </details>
        </div>
      </div>

      <div className="panel mt-4 p-4">
        <h2 className="display mb-0.5 text-lg">{t('Mapa 3D')}</h2>
        <p className="muted mb-2 text-xs">{t('Elige dónde quieres ver la partida. Es solo para ti: cada jugador escoge su propio mapa y no cambia ninguna regla. Dentro de la partida ya no se cambia; si quieres otro, vuelve a elegirlo aquí o en Ajustes.')}</p>
        <SceneryPicker />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {isHost ? (
          <button className="btn btn-brand" disabled={total < 2 || starting || !!pending} data-start onClick={async () => { if (starting) return; setStarting(true); try { await api({ op: 'start', roomId: room.id }); } catch (e) { toast(msg(e), 'err'); } finally { await reload().catch((er) => console.warn('No se pudo releer la sala', er)); setStarting(false); } }}>{starting ? t('Iniciando…') : t('Iniciar partida')}</button>
        ) : <span className="muted text-sm">{t('Esperando a que el anfitrión inicie la partida…')}</span>}
        {isHost && total < 2 && <span className="muted text-sm">{t('Necesitas al menos 2 jugadores.')}</span>}
        <span className="flex-1" />
        <button className="btn" onClick={async () => { try { await api({ op: 'leave', roomId: room.id }); go({ name: 'menu' }); } catch (e) { toast(msg(e), 'err'); } }}>{t('Salir de la sala')}</button>
      </div>
      <ChatDock roomId={room.id} uid={uid} />
      <AdminJoinBanner roomId={room.id} ids={players.map((p) => p.user_id)} names={Object.fromEntries(players.map((p) => [p.user_id, p.name]))} />
    </div>
  );
}
type Room_ = RoomT;

function Kicked() {
  const { go, toast } = useApp();
  useEffect(() => { toast(t('Ya no estás en esta sala (te expulsaron o la sala cambió).'), 'err'); go({ name: 'menu' }); }, [go, toast]);
  return <div className="p-8 text-center muted">{t('Saliendo de la sala…')}</div>;
}

export function RoomScreen({ roomId }: { roomId: string }) {
  const { uid, go } = useApp();
  const { room, players, gs, online, connected, missing, reload } = useRoom(roomId, uid);
  if (missing) return <div className="p-8 text-center"><p className="mb-3">{t('Esta sala ya no existe.')}</p><button className="btn" onClick={() => go({ name: 'menu' })}>{t('Volver al menú')}</button></div>;
  if (!room) return <div className="p-8 text-center muted">{t('Cargando sala…')}</div>;
  if (room.status === 'lobby' && players.length > 0 && !players.some((p) => p.user_id === uid)) return <Kicked />;
  if (room.status === 'lobby' || !gs) {
    if (room.status !== 'lobby') return <div className="p-8 text-center muted">{t('Cargando partida…')}</div>;
    return <Lobby room={room} players={players} online={online} reload={reload} />;
  }
  return <Game room={room} players={players} state={gs.state} online={online} connected={connected} reload={reload} />;
}
