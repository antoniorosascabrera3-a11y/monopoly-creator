import { useEffect, useState } from 'react';
import { Bot, X } from 'lucide-react';
import { SHOP, maxPlayersFor } from '@engine/index.ts';
import { useApp } from '../lib/ctx';
import { api } from '../lib/api';
import { useRoom, type Room as RoomT, type RP } from '../lib/useRoom';
import { PRESET_COLORS, loadTokens, type SavedToken } from '../lib/tokens';
import { imageToToken } from '../lib/img';
import { TokenIcon } from '../components/ui';
import { PIECES, pieceAssignments, pieceName, pieceOfToken, pieceToken } from '@engine/index.ts';
import { thumbUrl } from '../utils/vehicles3d';
import { Game } from './Game';
import { PlayerName, AdminJoinBanner, useStaff } from '../components/AdminName';
import { ModMenu, useCanModerate } from '../components/ModMenu';
import { ChatDock } from '../components/ChatDock';

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Error');

export function Lobby({ room, players, online, reload }: { room: Room_; players: RP[]; online: Set<string>; reload: () => Promise<void> }) {
  const { uid, go, toast, me: prof } = useApp();
  const me = players.find((p) => p.user_id === uid);
  const isHost = room.host === uid;
  const [saved, setSaved] = useState<SavedToken[]>([]);
  const [name, setName] = useState(me?.name ?? '');
  const [emoji, setEmoji] = useState('');
  useEffect(() => { loadTokens(uid).then(setSaved).catch(() => {}); }, [uid]);
  useEffect(() => { if (me && !name) setName(me.name); }, [me, name]);

  const patch = async (p: Record<string, string>) => { try { await api({ op: 'setPlayer', roomId: room.id, ...p }); await reload(); } catch (e) { toast(msg(e), 'err'); } };
  const takenTok = (t: string) => players.some((p) => p.user_id !== uid && p.token === t);
  const owner = (id: string) => players.find((p) => pieceOfToken(p.token) === id);
  const assigned = pieceAssignments(players.map((p) => ({ id: p.user_id, token: p.token })));
  const takenCol = (c: string) => players.some((p) => p.user_id !== uid && p.color === c);
  const link = `${location.origin}${location.pathname}?sala=${room.code}`;
  const r = room.config.rules;
  const staff = useStaff(players.map((p) => p.user_id));
  const canMod = useCanModerate();
  const bots = (room.bots ?? []) as { id: string; name: string; token: string; color: string; level: string }[];
  const total = players.length + bots.length;
  const maxP = Math.min(room.max_players ?? 8, maxPlayersFor(room.config.board.length));
  const ownedColors = SHOP.filter((i) => i.type === 'tokenColor' && (prof?.inventory ?? []).includes(i.id)).map((i) => i.value!).filter((c) => !PRESET_COLORS.includes(c));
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
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold"><PlayerName name={p.name} staff={staff(p.user_id)} />{p.user_id === uid && ' (tú)'}{p.user_id === room.host && ' · anfitrión'}</span><span className="muted block truncate text-xs">{pieceName(assigned.get(p.user_id)!)}{pieceOfToken(p.token) ? '' : ' (asignada)'}</span></span>
                {canMod(staff(p.user_id), p.user_id) && <ModMenu roomId={room.id} userId={p.user_id} name={p.name} />}
                <span title={online.has(p.user_id) ? 'Conectado' : 'Desconectado'} className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: online.has(p.user_id) ? 'var(--ok)' : '#9ca3af' }} />
              </li>
            ))}
            {bots.map((b) => <li key={b.id} className="flex items-center gap-2"><TokenIcon token={b.token} color={b.color} size={34} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold"><Bot size={13} className="mr-1 inline" />{b.name}</span><span className="muted block text-xs">Bot controlado por el servidor</span></span>{isHost && <button className="btn !p-1.5" aria-label="Quitar bot" onClick={() => botOp({ op: 'removeBot', botId: b.id })}><X size={14} /></button>}</li>)}
          </ul>
          {isHost && !room.ranked && <div className="mt-3 space-y-2 border-t pt-3" style={{ borderColor: 'var(--line)' }}><div className="flex flex-wrap items-center gap-1.5"><span className="text-xs font-bold">Añadir bot:</span>{(['easy', 'normal', 'hard'] as const).map((l) => <button key={l} className="btn !py-1 text-xs" disabled={total >= maxP} onClick={() => botOp({ op: 'addBot', level: l })}>{l === 'easy' ? 'Fácil' : l === 'normal' ? 'Normal' : 'Difícil'}</button>)}</div><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!r.botReplace} onChange={(e) => botOp({ op: 'setBotReplace', value: e.target.checked })} />Reemplazar por un bot a quien se ausente (3 turnos sin actuar)</label><p className="muted text-[11px]">Los bots son jugadores automáticos, siempre identificados. Las partidas con bots no dan puntos competitivos.</p></div>}
          <p className="muted mt-3 text-xs">Dinero inicial ${r.startMoney} · Salida ${r.goSalary} · {r.auctions ? 'con' : 'sin'} subastas · {r.mortgages ? 'con' : 'sin'} hipotecas{r.maxTurns ? ` · máx. ${r.maxTurns} rondas` : ''} · lanzar {r.rollSeconds ? `${r.rollSeconds} s` : 'sin límite'} · gestionar {r.manageSeconds ? `${r.manageSeconds} s` : 'sin límite'}{r.specialCards ? ' · cartas especiales' : ''}</p>
        </div>

        <div className="panel p-4">
          <h2 className="display mb-2 text-lg">Tu ficha</h2>
          <label className="lbl" htmlFor="pname">Nombre</label>
          <div className="mb-3 flex gap-2"><input id="pname" className="field" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn" onClick={() => patch({ name })}>Guardar</button></div>
          <div className="mb-1 text-sm font-semibold">Pieza 3D</div>
          <ul className="mb-3 grid grid-cols-5 gap-1.5" aria-label="Elegir ficha">
            {PIECES.map((pc) => {
              const o = owner(pc.id); const mine = o?.user_id === uid; const taken = !!o && !mine;
              return (
                <li key={pc.id}>
                  <button disabled={taken} onClick={() => patch({ token: pieceToken(pc.id) })} aria-pressed={mine} aria-label={`${pc.name}${taken ? ` (elegida por ${o!.name})` : ''}`}
                    className="relative flex w-full flex-col items-center rounded-lg border p-1 disabled:cursor-not-allowed" style={{ borderColor: mine ? 'var(--gold)' : 'var(--line)', outline: mine ? '2px solid var(--gold)' : undefined, background: 'var(--bg)' }}>
                    <img src={thumbUrl(pc.id)} alt="" className="aspect-square w-full object-contain" style={{ opacity: taken ? 0.3 : 1 }} draggable={false} />
                    <span className="w-full truncate text-center text-[10px] font-bold leading-tight">{pc.name}</span>
                    <span className="muted w-full truncate text-center text-[9px] leading-tight">{taken ? o!.name : mine ? 'tuya' : 'libre'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {[...PRESET_COLORS, ...ownedColors].map((c) => <button key={c} disabled={takenCol(c)} onClick={() => patch({ color: c })} aria-label={`Color ${c}`} className="h-7 w-7 rounded-full ring-1 ring-black/30 disabled:opacity-25" style={{ background: c, outline: me?.color === c ? '3px solid var(--gold)' : undefined, outlineOffset: 1 }} />)}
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
