import { useEffect, useState } from 'react';
import { Bot, X } from 'lucide-react';
import { maxPlayersFor } from '@engine/index.ts';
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

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Error');

/** Casilla de una pieza en la sala: libre, tuya, asignada sola a otro (se puede quitar), elegida por otro (bloqueada) o premium sin comprar. */
function PieceButton({ pc, holders, uid, owned, price, onPick }: { pc: { id: string; name: string }; holders: Holder[]; uid: string; owned: boolean; price?: number; onPick: () => void }) {
  const h = holderOfPiece(holders, pc.id as never); const mine = h?.id === uid; const soft = !!h && !mine && !h.set; const blocked = !!h && !mine && h.set;
  const hn = h ? h.name.replace(/\s*\(.*\)$/, '') : ''; // "Bot 1 (normal)" → "Bot 1" para que quepa en la casilla
  const locked = !owned;
  const who = locked ? `🔒 ${price} 💎` : !h ? 'libre' : mine ? 'tuya' : soft ? `↔ ${hn}` : hn;
  return (
    <li>
      <button disabled={blocked} onClick={onPick} aria-pressed={mine} data-piece={pc.id} data-locked={locked || undefined}
        aria-label={locked ? `${pc.name}: ficha premium sin comprar, cuesta ${price} diamantes` : `${pc.name}: ${!h ? 'libre' : mine ? 'es tu ficha' : blocked ? `elegida por ${h.name}` : `asignada automáticamente a ${h.name}; si la eliges, a esa persona se le dará otra`}`}
        title={locked ? `Premium · ${price} 💎. Se compra en la Tienda.` : soft ? `Se le asignó sola a ${h!.name}. Si la eliges, a esa persona se le dará otra pieza libre.` : blocked ? `La eligió ${h!.name}` : undefined}
        className="relative flex w-full flex-col items-center rounded-lg border p-1 disabled:cursor-not-allowed" style={{ borderColor: mine ? 'var(--gold)' : 'var(--line)', outline: mine ? '2px solid var(--gold)' : undefined, background: 'var(--bg)' }}>
        <img src={thumbUrl(pc.id)} alt="" className={`aspect-square w-full object-contain${rgbThumb(pc.id) ? ' rgb-thumb' : ''}`} style={{ opacity: blocked ? 0.3 : locked ? 0.55 : soft ? 0.75 : 1, filter: locked ? 'saturate(0.6)' : undefined }} draggable={false} />
        <span className="w-full truncate text-center text-[10px] font-bold leading-tight">{pc.name}</span>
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
  useEffect(() => { loadTokens(uid).then(setSaved).catch(() => {}); }, [uid]);
  useEffect(() => { if (me && !name) setName(me.name); }, [me, name]);

  // Siempre se vuelve a leer la sala, también cuando el servidor rechaza el cambio (p. ej. porque otro jugador acaba de tomar esa ficha): el menú nunca se queda con datos viejos.
  const patch = async (p: Record<string, string>) => { try { await api({ op: 'setPlayer', roomId: room.id, ...p }); } catch (e) { toast(msg(e), 'err'); } finally { await reload().catch(() => {}); } };
  const bots = (room.bots ?? []) as { id: string; name: string; token: string; color: string; level: string }[];
  const takenTok = (t: string) => players.some((p) => p.user_id !== uid && p.token === t);
  // Quién tiene cada ficha: jugadores y bots. `set` = la eligió él mismo; si no, se le asignó sola y se la puede quedar otro (recibirá una libre).
  const holders: Holder[] = [...players.map((p) => ({ id: p.user_id, name: p.name, token: p.token, bot: false, set: p.token_set !== false })), ...bots.map((b) => ({ id: b.id, name: b.name, token: b.token, bot: true, set: false }))];
  const assigned = pieceAssignments(holders.map((h) => ({ id: h.id, token: h.token })));
  const takenCol = (c: string) => players.some((p) => p.user_id !== uid && p.color === c) || bots.some((b) => b.color === c);
  const link = `${location.origin}${location.pathname}?sala=${room.code}`;
  const r = room.config.rules;
  const staff = useStaff(players.map((p) => p.user_id));
  const canMod = useCanModerate();
  const total = players.length + bots.length;
  const maxP = Math.min(room.max_players ?? 8, maxPlayersFor(room.config.board.length));
  const botOp = async (body: Record<string, unknown>) => { try { await api({ roomId: room.id, ...body }); await reload(); } catch (e) { toast(msg(e), 'err'); } };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-4">
      <div className="mb-4 flex items-center gap-3">
        <button className="btn !px-3 !py-1.5" onClick={() => go({ name: 'menu' })}>← Menú</button>
        <h1 className="display text-2xl">{room.name || 'Sala de espera'}</h1>
        <span className="chip">{room.ranked ? 'Clasificatoria' : room.is_public ? 'Pública' : 'Privada'}</span>{room.mode && room.mode !== 'classic' && <span className="chip">{room.mode}</span>}
      </div>

      <div className="panel mb-4 p-4 text-center">
        <div className="muted text-sm">Comparte este código con tus amigos</div>
        <div className="display my-1 text-5xl tracking-[0.25em]" aria-label={`Código ${room.code.split('').join(' ')}`}>{room.code}</div>
        <div className="flex justify-center gap-2">
          <button className="btn !py-1.5" onClick={() => { navigator.clipboard?.writeText(room.code); toast('Código copiado', 'ok'); }}>Copiar código</button>
          <button className="btn !py-1.5" onClick={() => { navigator.clipboard?.writeText(link); toast('Enlace copiado', 'ok'); }}>Copiar enlace</button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="panel p-4">
          <h2 className="display mb-2 text-lg">Jugadores ({total}/{maxP})</h2>
          <ul className="space-y-2">
            {players.map((p) => (
              <li key={p.user_id} className="flex items-center gap-2">
                <TokenIcon token={p.token} color={p.color} size={34} />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold"><PlayerName name={p.name} staff={staff(p.user_id)} />{p.user_id === uid && ' (tú)'}{p.user_id === room.host && ' · anfitrión'}</span><span className="muted block truncate text-xs">{pieceName(assigned.get(p.user_id)!)}{pieceOfToken(p.token) ? (p.token_set === false ? ' · asignada' : '') : ' (asignada)'}</span></span>
                {canMod(staff(p.user_id), p.user_id) && <ModMenu roomId={room.id} userId={p.user_id} name={p.name} />}
                <span title={online.has(p.user_id) ? 'Conectado' : 'Desconectado'} className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: online.has(p.user_id) ? 'var(--ok)' : '#9ca3af' }} />
              </li>
            ))}
            {bots.map((b) => <li key={b.id} className="flex items-center gap-2"><TokenIcon token={b.token} color={b.color} size={34} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold"><Bot size={13} className="mr-1 inline" />{b.name}</span><span className="muted block truncate text-xs">{pieceName(assigned.get(b.id)!)} · bot controlado por el servidor</span></span>{isHost && <button className="btn !p-1.5" aria-label="Quitar bot" onClick={() => botOp({ op: 'removeBot', botId: b.id })}><X size={14} /></button>}</li>)}
          </ul>
          {isHost && !room.ranked && <div className="mt-3 space-y-2 border-t pt-3" style={{ borderColor: 'var(--line)' }}><div className="flex flex-wrap items-center gap-1.5"><span className="text-xs font-bold">Añadir bot:</span>{(['easy', 'normal', 'hard'] as const).map((l) => <button key={l} className="btn !py-1 text-xs" disabled={total >= maxP} onClick={() => botOp({ op: 'addBot', level: l })}>{l === 'easy' ? 'Fácil' : l === 'normal' ? 'Normal' : 'Difícil'}</button>)}</div><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!r.botReplace} onChange={(e) => botOp({ op: 'setBotReplace', value: e.target.checked })} />Reemplazar por un bot a quien se ausente (3 turnos sin actuar)</label><p className="muted text-[11px]">Los bots son jugadores automáticos, siempre identificados. Las partidas con bots no dan puntos competitivos.</p></div>}
          <p className="muted mt-3 text-xs">Dinero inicial ${r.startMoney} · Salida ${r.goSalary} · {r.auctions ? 'con' : 'sin'} subastas · {r.mortgages ? 'con' : 'sin'} hipotecas{r.maxTurns ? ` · máx. ${r.maxTurns} rondas` : ''} · lanzar {r.rollSeconds ? `${r.rollSeconds} s` : 'sin límite'} · gestionar {r.manageSeconds ? `${r.manageSeconds} s` : 'sin límite'}{r.specialCards ? ' · cartas especiales' : ''}</p>
        </div>

        <div className="panel p-4">
          <h2 className="display mb-2 text-lg">Tu ficha</h2>
          <label className="lbl" htmlFor="pname">Nombre</label>
          <div className="mb-3 flex gap-2"><input id="pname" className="field" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn" onClick={() => patch({ name })}>Guardar</button></div>
          <div className="mb-1 text-sm font-semibold">Pieza 3D</div>
          <ul className="mb-1 grid grid-cols-5 gap-1.5" aria-label="Elegir ficha">
            {FREE_PIECES.map((pc) => <PieceButton key={pc.id} pc={pc} holders={holders} uid={uid} owned onPick={() => patch({ token: pieceToken(pc.id) })} />)}
          </ul>
          <div className="mb-1 mt-3 flex items-center justify-between gap-2 text-sm font-semibold">
            <span>Fichas premium RGB <span aria-hidden>💎</span></span>
            <button className="muted text-xs underline" onClick={() => go({ name: 'shop' })}>Ir a la tienda</button>
          </div>
          <ul className="mb-1 grid grid-cols-5 gap-1.5" aria-label="Fichas premium">
            {PREMIUM_PIECES.map((pc) => {
              const owned = ownsPiece(new Set(prof?.inventory ?? []), pc.id);
              return <PieceButton key={pc.id} pc={pc} holders={holders} uid={uid} owned={owned} price={DIAMOND_PRICE[pc.rarity]}
                onPick={() => (owned ? patch({ token: pieceToken(pc.id) }) : toast(`${pc.name} es premium: cuesta ${DIAMOND_PRICE[pc.rarity]} 💎. Cómprala en la Tienda y vuelve a elegirla aquí.`, 'err'))} />;
            })}
          </ul>
          <p className="muted mb-3 text-[11px]">Las piezas con “↔ nombre” se le asignaron solas a esa persona: si la eliges, recibe otra. Las que dicen solo un nombre ya las eligió él o ella. Tu última elección se guarda para la próxima sala.</p>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {PRESET_COLORS.map((c) => <button key={c} disabled={takenCol(c)} onClick={() => patch({ color: c })} aria-label={`Color ${c}`} className="h-7 w-7 rounded-full ring-1 ring-black/30 disabled:opacity-25" style={{ background: c, outline: me?.color === c ? '3px solid var(--gold)' : undefined, outlineOffset: 1 }} />)}
            <label className="flex items-center gap-1 text-xs" title="Elige cualquier color"><input type="color" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Color personalizado" className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent p-0" /><button className="btn !px-2 !py-1 text-xs" disabled={takenCol(custom)} onClick={() => patch({ color: custom })}>Usar este color</button></label>
          </div>
          <details className="text-sm"><summary className="muted cursor-pointer">Usar emoji o imagen propia (en 3D se te asignará una pieza libre)</summary>
          {saved.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{saved.map((sv, i) => <button key={i} disabled={takenTok(sv.token)} onClick={() => patch({ token: sv.token })} aria-label="Usar ficha guardada" className="rounded-full p-0.5 disabled:opacity-30"><TokenIcon token={sv.token} color={me?.color ?? '#475569'} size={30} /></button>)}</div>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input className="field !w-24" placeholder="Emoji" maxLength={4} value={emoji} onChange={(e) => setEmoji(e.target.value)} aria-label="Emoji propio" />
            <button className="btn !py-1.5" disabled={!emoji.trim()} onClick={() => { patch({ token: emoji.trim() }); setEmoji(''); }}>Usar emoji</button>
            <label className="btn !py-1.5 cursor-pointer">Subir imagen
              <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { patch({ token: await imageToToken(f) }); } catch (er) { toast(msg(er), 'err'); } e.target.value = ''; }} />
            </label>
          </div>
          </details>
        </div>
      </div>

      <div className="panel mt-4 p-4">
        <h2 className="display mb-0.5 text-lg">Mapa 3D</h2>
        <p className="muted mb-2 text-xs">Elige dónde quieres ver la partida. Es solo para ti: cada jugador escoge su propio mapa y no cambia ninguna regla. Dentro de la partida ya no se cambia; si quieres otro, vuelve a elegirlo aquí o en Ajustes.</p>
        <SceneryPicker />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {isHost ? (
          <button className="btn btn-brand" disabled={total < 2} onClick={async () => { try { await api({ op: 'start', roomId: room.id }); await reload(); } catch (e) { toast(msg(e), 'err'); } }}>Iniciar partida</button>
        ) : <span className="muted text-sm">Esperando a que el anfitrión inicie la partida…</span>}
        {isHost && total < 2 && <span className="muted text-sm">Necesitas al menos 2 jugadores.</span>}
        <span className="flex-1" />
        <button className="btn" onClick={async () => { try { await api({ op: 'leave', roomId: room.id }); go({ name: 'menu' }); } catch (e) { toast(msg(e), 'err'); } }}>Salir de la sala</button>
      </div>
      <ChatDock roomId={room.id} uid={uid} />
      <AdminJoinBanner roomId={room.id} ids={players.map((p) => p.user_id)} names={Object.fromEntries(players.map((p) => [p.user_id, p.name]))} />
    </div>
  );
}
type Room_ = RoomT;

function Kicked() {
  const { go, toast } = useApp();
  useEffect(() => { toast('Ya no estás en esta sala (te expulsaron o la sala cambió).', 'err'); go({ name: 'menu' }); }, [go, toast]);
  return <div className="p-8 text-center muted">Saliendo de la sala…</div>;
}

export function RoomScreen({ roomId }: { roomId: string }) {
  const { uid, go } = useApp();
  const { room, players, gs, online, connected, missing, reload } = useRoom(roomId, uid);
  if (missing) return <div className="p-8 text-center"><p className="mb-3">Esta sala ya no existe.</p><button className="btn" onClick={() => go({ name: 'menu' })}>Volver al menú</button></div>;
  if (!room) return <div className="p-8 text-center muted">Cargando sala…</div>;
  if (room.status === 'lobby' && players.length > 0 && !players.some((p) => p.user_id === uid)) return <Kicked />;
  if (room.status === 'lobby' || !gs) {
    if (room.status !== 'lobby') return <div className="p-8 text-center muted">Cargando partida…</div>;
    return <Lobby room={room} players={players} online={online} reload={reload} />;
  }
  return <Game room={room} players={players} state={gs.state} online={online} connected={connected} reload={reload} />;
}
