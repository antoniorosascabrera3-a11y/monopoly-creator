import { useState } from 'react';
import { Gavel } from 'lucide-react';
import { useApp } from '../lib/ctx';
import { api } from '../lib/api';
import { allRoles, roleDef, useRoles } from '../lib/roles';
import { Modal } from './ui';
import { StyledName, type Staff } from './AdminName';

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Error');
const DURATIONS: [string, number][] = [['10 minutos', 10], ['1 hora', 60], ['1 día', 1440], ['7 días', 10080], ['30 días', 43200]];

/** ¿Puede el usuario actual moderar a `target`? (el servidor lo vuelve a comprobar). */
export function useCanModerate() {
  const { me, uid } = useApp(); useRoles();
  const mine = roleDef(me?.profile.display_role);
  return (target: Staff | undefined, targetId: string) => !!mine && (mine.can_moderate || mine.can_manage) && targetId !== uid && mine.priority > (roleDef(target?.role)?.priority ?? 0);
}

/** Botón de moderación: expulsar de la sala o suspender la cuenta un tiempo. Solo aparece para quien tiene permisos y rango superior. */
export function ModMenu({ roomId, userId, name }: { roomId?: string; userId: string; name: string }) {
  const { toast, me } = useApp(); useRoles();
  const [open, setOpen] = useState(false); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false);
  const mine = roleDef(me?.profile.display_role); const max = mine?.can_manage ? 525600 : 10080;
  const assignable = mine?.can_manage ? allRoles().filter((r) => r.priority < mine.priority) : [];
  const run = async (body: Record<string, unknown>, ok: string) => { setBusy(true); try { await api(body); toast(ok, 'ok'); setOpen(false); } catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); } };
  return (
    <>
      <button className="btn !p-1.5" onClick={() => setOpen(true)} aria-label={`Moderar a ${name}`} title="Moderar"><Gavel size={14} /></button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Moderar a ${name}`}>
        <div className="space-y-3">
          {assignable.length > 0 && (
            <div><div className="lbl">Dar un rango (se ve para todos al instante)</div>
              <div className="flex flex-wrap gap-1.5">{assignable.map((r) => <button key={r.id} className="pick !w-auto !py-1" disabled={busy} onClick={() => run({ op: 'roleAssign', userId, role: r.id }, `${name} ahora es ${r.label}`)}><StyledName def={r} name={r.label} /></button>)}</div></div>
          )}
          {roomId && <button className="btn w-full" disabled={busy} onClick={() => run({ op: 'modKick', roomId, userId }, `${name} fue expulsado de la sala`)}>Expulsar de esta sala</button>}
          <div><label className="lbl" htmlFor="mr">Motivo (opcional)</label><input id="mr" className="field" maxLength={100} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: lenguaje ofensivo" /></div>
          <div className="lbl">Suspender la cuenta (no podrá crear ni unirse a salas, jugar ni chatear)</div>
          <div className="grid grid-cols-2 gap-2">{DURATIONS.filter(([, m]) => m <= max).map(([l, m]) => <button key={m} className="btn" disabled={busy} onClick={() => confirm(`¿Suspender a ${name} por ${l}?`) && run({ op: 'modBan', userId, minutes: m, reason }, `${name} suspendido por ${l}`)}>{l}</button>)}</div>
        </div>
      </Modal>
    </>
  );
}
