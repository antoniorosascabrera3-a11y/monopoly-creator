import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Save, Search, Ban, ShieldCheck } from 'lucide-react';
import { useApp } from '../lib/ctx';
import { api } from '../lib/api';
import { allRoles, loadRoles, roleDef, useRoles, type RoleDef, roleLabel } from '../lib/roles';
import { Page } from '../components/ui';
import { ICONS, StyledName, PlayerName, staffOf } from '../components/AdminName';
import { DIAMOND_CONFIG } from '@engine/index.ts';
import { t, errText, T, fmtDateTime } from '../lib/i18n';

const msg = errText;
const ICON_LIST = ['none', 'crown', 'shield', 'star', 'heart', 'bolt', 'flame', 'diamond', 'wrench'] as const;
const STYLES: [string, string][] = [['gradient', T('Degradado animado')], ['gold', T('Oro')], ['ice', T('Hielo')], ['neon', T('Neón')], ['plain', T('Color sólido')]];
const EMPTY: RoleDef = { id: '', label: '', color: '#38bdf8', color2: '#7dd3fc', icon: 'star', style: 'gradient', priority: 50, can_moderate: false, can_manage: false, frame: false, glow: false, builtin: false };
type Tab = 'roles' | 'players' | 'bans' | 'words' | 'log';

/** Panel de staff: crear rangos, asignarlos, suspender jugadores, palabras prohibidas y registro de acciones. */
export function AdminPanel() {
  const { me, go } = useApp(); useRoles();
  const mine = roleDef(me?.profile.display_role);
  const [tab, setTab] = useState<Tab>('players');
  const canManage = !!mine?.can_manage; const canMod = !!mine && (mine.can_moderate || mine.can_manage);
  useEffect(() => { loadRoles(true); }, []);
  if (!canMod) return <Page title={t('Staff')}><p className="muted text-sm">{t('Esta sección es solo para el staff.')}</p><button className="btn mt-3" onClick={() => go({ name: 'menu' })}>{t('Volver')}</button></Page>;
  const tabs: [Tab, string][] = [['players', t('Jugadores')], ...(canManage ? ([['roles', t('Rangos')]] as [Tab, string][]) : []), ['bans', t('Suspensiones')], ['words', t('Palabras')], ['log', t('Registro')]];
  return (
    <Page title={t('Panel de staff')} wide>
      <div className="mb-3 flex flex-wrap gap-1">{tabs.map(([k, l]) => <button key={k} className={`btn !py-1 text-sm ${tab === k ? 'btn-gold' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'players' && <Players canManage={canManage} />}
      {tab === 'roles' && canManage && <Roles />}
      {tab === 'bans' && <Bans />}
      {tab === 'words' && <Words />}
      {tab === 'log' && <Log />}
    </Page>
  );
}

function Roles() {
  const { toast } = useApp(); useRoles();
  const [d, setD] = useState<RoleDef>(EMPTY); const [busy, setBusy] = useState(false);
  const set = <K extends keyof RoleDef>(k: K, v: RoleDef[K]) => setD((x) => ({ ...x, [k]: v }));
  const save = async () => {
    setBusy(true);
    try { await api({ op: 'roleSave', id: d.id, label: d.label, color: d.color, color2: d.color2, icon: d.icon, style: d.style, priority: d.priority, canModerate: d.can_moderate, canManage: d.can_manage, frame: d.frame, glow: d.glow }); toast(t('Rango guardado'), 'ok'); await loadRoles(true); }
    catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); }
  };
  const del = async (r: RoleDef) => { if (!confirm(t('¿Eliminar el rango {label}? Quienes lo tengan volverán a Jugador.', { label: r.label }))) return; try { await api({ op: 'roleDelete', id: r.id }); toast(t('Rango eliminado'), 'ok'); setD(EMPTY); await loadRoles(true); } catch (e) { toast(msg(e), 'err'); } };
  const Chk = ({ k, label, hint }: { k: 'can_moderate' | 'can_manage' | 'frame' | 'glow'; label: string; hint: string }) => <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={d[k]} disabled={d.id === 'admin' && (k === 'can_moderate' || k === 'can_manage')} onChange={(e) => set(k, e.target.checked)} /><span><b>{label}</b><span className="muted block text-xs">{hint}</span></span></label>;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
      <section className="panel p-3"><div className="mb-2 flex items-center"><h2 className="display text-lg">{t('Rangos')}</h2><button className="btn btn-gold ml-auto !py-1 text-sm" onClick={() => setD(EMPTY)}><Plus size={14} />{t('Nuevo rango')}</button></div>
        <ul className="space-y-1.5">{allRoles().map((r) => <li key={r.id}><button className={`pick w-full justify-between ${d.id === r.id ? 'pick-on' : ''}`} onClick={() => setD(r)}><StyledName def={r} name="Jugador" /><span className="muted text-xs">{t('prioridad {priority}', { priority: r.priority })}</span></button></li>)}</ul>
        <p className="muted mt-2 text-xs">{t('La prioridad decide quién puede moderar a quién: solo se modera a rangos con prioridad menor a la tuya.')}</p></section>
      <section className="panel space-y-3 p-3">
        <h2 className="display text-lg">{d.id && roleDef(d.id) ? t('Editar: {label}', { label: d.label }) : t('Nuevo rango')}</h2>
        <div className="rounded-lg p-3 text-center text-lg" style={{ background: '#0b0f17' }}><StyledName def={{ ...d, label: d.label || t('Rango') }} name="NombreDeJugador" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="lbl" htmlFor="rid">{t('Identificador')}</label><input id="rid" className="field" maxLength={20} value={d.id} disabled={!!roleDef(d.id)} onChange={(e) => set('id', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} placeholder={t('ej. patrocinador')} /></div>
          <div><label className="lbl" htmlFor="rl">{t('Nombre visible')}</label><input id="rl" className="field" maxLength={20} value={d.label} onChange={(e) => set('label', e.target.value)} placeholder={t('Patrocinador')} /></div>
          <div><label className="lbl" htmlFor="rc">{t('Color')}</label><input id="rc" type="color" className="field !p-1" value={d.color} onChange={(e) => set('color', e.target.value)} /></div>
          <div><label className="lbl" htmlFor="rc2">{t('Segundo color (degradado)')}</label><input id="rc2" type="color" className="field !p-1" value={d.color2 ?? d.color} onChange={(e) => set('color2', e.target.value)} /></div>
          <div><label className="lbl" htmlFor="rs">{t('Estilo del nombre')}</label><select id="rs" className="field" value={d.style} onChange={(e) => set('style', e.target.value)}>{STYLES.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></div>
          <div><label className="lbl" htmlFor="rp">{t('Prioridad (0–99)')}</label><input id="rp" type="number" min={0} max={99} className="field" value={d.priority} onChange={(e) => set('priority', Math.max(0, Math.min(99, Number(e.target.value) || 0)))} /></div>
        </div>
        <div><div className="lbl">{t('Icono')}</div><div className="flex flex-wrap gap-1">{ICON_LIST.map((i) => { const I = ICONS[i]; return <button key={i} type="button" className={`btn !p-2 ${d.icon === i ? 'btn-gold' : ''}`} onClick={() => set('icon', i)} aria-label={i} aria-pressed={d.icon === i}>{I ? <I size={16} /> : t('Ninguno')}</button>; })}</div></div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Chk k="can_moderate" label={t('Puede moderar')} hint={t('Expulsar, suspender y ver el registro')} />
          <Chk k="can_manage" label={t('Administra rangos')} hint={t('Crear rangos y asignarlos')} />
          <Chk k="frame" label={t('Marco especial')} hint={t('Marco negro con borde dorado y partículas')} />
          <Chk k="glow" label={t('Resplandor 3D')} hint={t('Brillo del color del rango en su ficha')} />
        </div>
        <div className="flex gap-2"><button className="btn btn-brand flex-1" disabled={busy || !d.id || !d.label} onClick={save}><Save size={16} />{t('Guardar rango')}</button>{roleDef(d.id) && !d.builtin && <button className="btn" onClick={() => del(d)}><Trash2 size={16} /></button>}</div>
      </section>
    </div>
  );
}

interface U { id: string; username: string; display_role: string; name_color: string | null; ban: { until: string; reason: string | null } | null }
/** Regalar diamantes a un jugador (solo quien puede administrar). Queda anotado en el registro de acciones y en el historial del jugador. */
function GiveDiamonds({ userId, name }: { userId: string; name: string }) {
  const { toast } = useApp(); const [n, setN] = useState(100); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const ok = Number.isInteger(n) && n >= 1 && n <= DIAMOND_CONFIG.staffMax;
  const give = async () => {
    if (!ok || !confirm(t('¿Regalar {n} 💎 a {name}?', { n, name }))) return; setBusy(true);
    try { const r = await api<{ amount: number }>({ op: 'diamondGrant', userId, amount: n, note }); toast(t('Regalaste {amount} 💎 a {name}', { amount: r.amount, name }), 'ok'); setNote(''); } catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); }
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <input type="number" inputMode="numeric" min={1} max={DIAMOND_CONFIG.staffMax} step={1} className="field !w-24 !py-1 text-sm" value={Number.isFinite(n) ? n : ''} onChange={(e) => setN(Math.floor(Number(e.target.value)))} aria-label={t('Diamantes para {name}', { name })} />
      <input className="field !w-auto min-w-0 flex-1 !py-1 text-sm" maxLength={80} placeholder={t('Motivo (opcional; queda en el registro)')} value={note} onChange={(e) => setNote(e.target.value)} aria-label={t('Motivo del regalo')} />
      <button className="btn btn-gold !py-1 text-xs" disabled={!ok || busy} onClick={give}>{t('💎 Regalar')}</button>
    </div>
  );
}

function Players({ canManage }: { canManage: boolean }) {
  const { toast } = useApp(); useRoles();
  const [q, setQ] = useState(''); const [list, setList] = useState<U[]>([]); const [reason, setReason] = useState('');
  const search = useCallback(async () => { try { setList((await api<{ users: U[] }>({ op: 'modFind', q })).users); } catch (e) { toast(msg(e), 'err'); } }, [q, toast]);
  const run = async (body: Record<string, unknown>, ok: string) => { try { await api(body); toast(ok, 'ok'); search(); } catch (e) { toast(msg(e), 'err'); } };
  return (
    <section className="panel space-y-3 p-3">
      <div className="flex gap-2"><div className="relative flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-60" /><input className="field !pl-9" placeholder={t('Buscar jugador por nombre (mín. 2 letras)')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} /></div><button className="btn btn-brand" onClick={search}>{t('Buscar')}</button></div>
      <input className="field" maxLength={100} placeholder={t('Motivo de la suspensión (opcional)')} value={reason} onChange={(e) => setReason(e.target.value)} />
      <ul className="space-y-2">{list.map((u) => (
        <li key={u.id} className="rounded-lg border p-2" style={{ borderColor: 'var(--line)' }}>
          <div className="flex flex-wrap items-center gap-2"><b className="min-w-0 flex-1"><PlayerName name={u.username} staff={staffOf(u)} /></b>
            {u.ban && <span className="chip chip-bad text-xs">{t('Suspendido hasta {v}', { v: fmtDateTime(u.ban.until) })}</span>}</div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {canManage && <select className="field !w-auto !py-1 text-sm" value={u.display_role} onChange={(e) => run({ op: 'roleAssign', userId: u.id, role: e.target.value }, t('Rango asignado'))} aria-label={t('Rango')}>{allRoles().map((r) => <option key={r.id} value={r.id}>{roleLabel(r)}</option>)}</select>}
            {[['10 min', 10], ['1 h', 60], ['1 día', 1440], ['7 días', 10080]].map(([l, m]) => <button key={m} className="btn !py-1 text-xs" onClick={() => confirm(t('¿Suspender a {username} por {l}?', { username: u.username, l })) && run({ op: 'modBan', userId: u.id, minutes: m, reason }, t('Suspendido'))}><Ban size={12} />{l}</button>)}
            {u.ban && <button className="btn btn-gold !py-1 text-xs" onClick={() => run({ op: 'modUnban', userId: u.id }, t('Suspensión levantada'))}><ShieldCheck size={12} />{t('Levantar')}</button>}
          </div>
          {canManage && <GiveDiamonds userId={u.id} name={u.username} />}</li>))}
        {list.length === 0 && <li className="muted text-sm">{t('Busca a un jugador para asignarle un rango o suspenderlo. Para expulsar a alguien de una sala usa el martillo junto a su nombre dentro de la sala.')}</li>}</ul>
    </section>
  );
}

interface B { id: number; user_id: string; username: string; until: string; reason: string | null }
function Bans() {
  const { toast } = useApp(); const [bans, setBans] = useState<B[] | null>(null);
  const load = useCallback(() => { api<{ bans: B[] }>({ op: 'modBans' }).then((r) => setBans(r.bans)).catch((e) => toast(msg(e), 'err')); }, [toast]);
  useEffect(() => { load(); }, [load]);
  return <section className="panel p-3"><h2 className="display mb-2 text-lg">{t('Suspensiones activas')}</h2>{bans?.length === 0 && <p className="muted text-sm">{t('No hay suspensiones activas.')}</p>}
    <ul className="space-y-1.5">{bans?.map((b) => <li key={b.id} className="flex flex-wrap items-center gap-2 text-sm"><b>{b.username}</b><span className="muted flex-1 text-xs">{t('hasta {v}{v2}', { v: fmtDateTime(b.until), v2: b.reason ? ` · ${b.reason}` : '' })}</span><button className="btn !py-1 text-xs" onClick={async () => { try { await api({ op: 'modUnban', userId: b.user_id }); toast(t('Suspensión levantada'), 'ok'); load(); } catch (e) { toast(msg(e), 'err'); } }}>{t('Levantar')}</button></li>)}</ul></section>;
}

function Words() {
  const { toast } = useApp(); const [words, setWords] = useState<string[]>([]); const [w, setW] = useState('');
  const load = useCallback(() => { api<{ words: string[] }>({ op: 'wordList' }).then((r) => setWords(r.words)).catch((e) => toast(msg(e), 'err')); }, [toast]);
  useEffect(() => { load(); }, [load]);
  return <section className="panel space-y-3 p-3"><h2 className="display text-lg">{t('Palabras prohibidas')}</h2>
    <p className="muted text-xs">{t('El filtro ya incluye una lista base de groserías en español (también detecta variantes como “p1t0” o “p i t o”). Aquí puedes agregar palabras extra; aplican a chat, nombres de jugador y nombres de sala.')}</p>
    <div className="flex gap-2"><input className="field" maxLength={30} value={w} onChange={(e) => setW(e.target.value)} placeholder={t('Una palabra')} onKeyDown={(e) => e.key === 'Enter' && document.getElementById('addw')?.click()} /><button id="addw" className="btn btn-brand" onClick={async () => { try { await api({ op: 'wordAdd', word: w }); setW(''); load(); } catch (e) { toast(msg(e), 'err'); } }}>{t('Agregar')}</button></div>
    <div className="flex flex-wrap gap-1.5">{words.map((x) => <button key={x} className="chip" title={t('Quitar')} onClick={async () => { await api({ op: 'wordRemove', word: x }).catch(() => {}); load(); }}>{x} ✕</button>)}{words.length === 0 && <span className="muted text-sm">{t('Sin palabras extra.')}</span>}</div></section>;
}

interface L { id: number; action: string; created_at: string; actorName: string | null; targetName: string | null; detail: Record<string, unknown> }
const ACT: Record<string, string> = { kick: T('expulsó a'), ban: T('suspendió a'), unban: T('levantó la suspensión de'), roleSave: T('guardó el rango'), roleDelete: T('eliminó el rango'), roleAssign: T('asignó rango a'), wordAdd: T('agregó la palabra'), diamond_grant: T('regaló diamantes a') };
function Log() {
  const [log, setLog] = useState<L[]>([]); const { toast } = useApp();
  useEffect(() => { api<{ log: L[] }>({ op: 'modLog' }).then((r) => setLog(r.log)).catch((e) => toast(msg(e), 'err')); }, [toast]);
  return <section className="panel p-3"><h2 className="display mb-2 text-lg">{t('Registro de acciones')}</h2><ul className="space-y-1 text-sm">{log.map((x) => <li key={x.id}><span className="muted text-xs">{fmtDateTime(x.created_at)} · </span><b>{x.actorName ?? '—'}</b> {ACT[x.action] ? t(ACT[x.action]) : x.action} {x.targetName ?? ''} {x.detail?.role ? `(${String(x.detail.role)})` : ''}{x.detail?.minutes ? t('({minutes} min)', { minutes: String(x.detail.minutes) }) : ''}{x.detail?.amount ? `(${String(x.detail.amount)} 💎${x.detail?.note ? ` · ${String(x.detail.note)}` : ''})` : ''}{x.detail?.id ? `(${String(x.detail.id)})` : ''}</li>)}{log.length === 0 && <li className="muted">{t('Sin acciones registradas.')}</li>}</ul></section>;
}
