// Compra de diamantes 💎 con dinero real (Stripe Checkout). Aquí solo se elige el paquete y se abre la página de pago de Stripe:
// el importe lo calcula el servidor y los diamantes los acredita el servidor cuando Stripe confirma el cobro. Si los pagos no están
// configurados en el servidor, los botones lo dicen con claridad y no simulan ninguna compra.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { DIAMOND_PACKS, DIAMOND_CONFIG, diamondPackById, diamondPackTotal, formatMoney, payPrice, suggestCurrency, isPayCurrency, shopItem, type DiamondPack, type PayCurrency, type PaymentRow } from '@engine/index.ts';
import { api } from '../../lib/api';
import { useApp } from '../../lib/ctx';
import { getLang, langInfo, t } from '../../lib/i18n';

const msg = (e: unknown) => (e instanceof Error ? e.message : t('Error'));
interface PackInfo { restricted?: boolean; enabled: boolean; mode: 'test' | 'live' | null; registered: boolean; packs: readonly DiamondPack[]; currencies: readonly PayCurrency[] }
interface LedgerRow { delta: number; reason: string; ref: string; balance_after: number | null; created_at: string }

const REASON = (): Record<string, string> => ({
  partida: t('Partida'), mision: t('Misión'), logro: t('Logro'), temporada: t('Premio de temporada'), compra: t('Compra'), staff: t('Regalo del equipo'),
  compra_dinero: t('Compra de diamantes'), reembolso: t('Reembolso'), contracargo: t('Disputa de un pago'), disputa_ganada: t('Disputa resuelta a tu favor'),
});
const STATUS = (): Record<PaymentRow['status'], { text: string; color: string }> => ({
  paid: { text: t('Pagado'), color: 'var(--good, #16a34a)' }, pending: { text: t('Pendiente'), color: 'var(--gold, #d97706)' }, failed: { text: t('Fallido'), color: 'var(--bad, #e11d48)' },
  expired: { text: t('Vencido'), color: '#9ca3af' }, refunded: { text: t('Reembolsado'), color: '#9ca3af' }, disputed: { text: t('En disputa'), color: 'var(--bad, #e11d48)' },
});
const PACK_ICON = ['💎', '👝', '🧰', '🪙', '🏆'];

/** Resultado al volver de la página de pago (`?pago=ok&session_id=…`): confirma con el servidor y avisa. */
export function PaymentReturn({ result, sessionId, onDone }: { result: 'ok' | 'cancelado'; sessionId?: string; onDone: () => void }) {
  const { refreshMe } = useApp();
  const [state, setState] = useState<{ kind: 'wait' | 'paid' | 'pending' | 'bad' | 'cancel'; text: string }>(result === 'cancelado' ? { kind: 'cancel', text: t('Cancelaste el pago. No se cobró nada.') } : { kind: 'wait', text: t('Confirmando tu pago con Stripe…') });
  useEffect(() => {
    if (result !== 'ok') return;
    if (!sessionId) { setState({ kind: 'bad', text: t('No encontramos el número de tu pago. Revisa tu historial de compras más abajo.') }); return; }
    let off = false;
    (async () => {
      for (let i = 0; i < 12 && !off; i++) {
        try {
          const r = await api<{ status: string; diamonds: number; balance: number }>({ op: 'checkPayment', sessionId });
          if (off) return;
          if (r.status === 'test_blocked') { setState({ kind: 'cancel', text: t('Prueba sin cargo. Solo la cuenta autorizada puede recibir diamantes de prueba.') }); return; }
          if (r.status === 'paid') { await refreshMe(); setState({ kind: 'paid', text: t('¡Listo! Se acreditaron {n} 💎 a tu cuenta. Ahora tienes {b} 💎.', { n: r.diamonds, b: r.balance }) }); return; }
          if (r.status === 'failed' || r.status === 'expired') { setState({ kind: 'bad', text: t('El pago no se completó y no se cobró. Puedes intentarlo de nuevo.') }); return; }
          if (r.status === 'review') { setState({ kind: 'bad', text: t('Recibimos tu pago pero hay que revisarlo a mano antes de acreditarlo. Escríbele al soporte del juego con tu historial de compras.') }); return; }
        } catch (e) { if (i === 11) { setState({ kind: 'bad', text: msg(e) }); return; } }
        await new Promise((r) => setTimeout(r, 2500));
      }
      if (!off) setState({ kind: 'pending', text: t('Stripe todavía está confirmando tu pago. Tus 💎 aparecerán solos en cuanto lo confirme (suele tardar segundos; con algunos medios de pago, horas). Puedes cerrar esta pantalla.') });
    })();
    return () => { off = true; };
  }, [result, sessionId, refreshMe]);
  const color = state.kind === 'paid' ? 'var(--good, #16a34a)' : state.kind === 'bad' ? 'var(--bad, #e11d48)' : 'var(--gold, #d97706)';
  return (
    <div className="panel mb-3 flex items-start gap-2 p-3 text-sm" role="status" aria-live="polite" style={{ borderColor: color }}>
      {state.kind === 'wait' && <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin" />}
      <span className="min-w-0 flex-1">{state.text}</span>
      {state.kind !== 'wait' && <button className="btn !px-2 !py-0.5 text-xs" onClick={onDone}>{t('Cerrar')}</button>}
    </div>
  );
}

/** Pantalla "Comprar 💎": paquetes, moneda, confirmación de edad, historial de pagos y de diamantes. */
export function DiamondShop() {
  const { go, toast, guest, refreshMe } = useApp();
  const [info, setInfo] = useState<PackInfo | null>(null); const [err, setErr] = useState('');
  const [cur, setCur] = useState<PayCurrency>(() => { try { const v = localStorage.getItem('mc.cur'); if (isPayCurrency(v)) return v; } catch { /* sin almacenamiento */ } return suggestCurrency(langInfo().locale === 'es-MX' ? (navigator.language || 'es-MX') : langInfo().locale); });
  const [terms, setTerms] = useState(false); const [busy, setBusy] = useState<string | null>(null);
  const [pays, setPays] = useState<PaymentRow[] | null>(null); const [ledger, setLedger] = useState<LedgerRow[] | null>(null); const [showLedger, setShowLedger] = useState(false);
  const load = useCallback(() => {
    api<PackInfo>({ op: 'listPacks' }).then(setInfo).catch((e) => { setErr(msg(e)); setInfo({ enabled: false, mode: null, registered: !guest, packs: DIAMOND_PACKS, currencies: ['mxn', 'usd'] }); });
    api<{ rows: PaymentRow[] }>({ op: 'paymentHistory' }).then((r) => setPays(r.rows)).catch(() => setPays([]));
  }, [guest]);
  useEffect(load, [load]);
  useEffect(() => { if (showLedger && !ledger) api<{ rows: LedgerRow[] }>({ op: 'diamondHistory' }).then((r) => setLedger(r.rows)).catch(() => setLedger([])); }, [showLedger, ledger]);
  const setCurrency = (c: PayCurrency) => { setCur(c); try { localStorage.setItem('mc.cur', c); } catch { /* sin almacenamiento */ } };

  const packs = info?.packs ?? DIAMOND_PACKS; const ready = !!info?.enabled && !!info?.registered && terms;
  const buy = async (p: DiamondPack) => {
    setBusy(p.id);
    try {
      const r = await api<{ url: string }>({ op: 'createCheckout', packId: p.id, currency: cur, terms: true, locale: langInfo().stripe });
      toast(t('Abriendo la página de pago segura de Stripe…'), 'ok'); window.location.assign(r.url);
    } catch (e) { toast(msg(e), 'err'); setBusy(null); }
  };
  const verify = async (row: PaymentRow) => { try { const r = await api<{ status: string }>({ op: 'checkPayment', sessionId: row.provider_ref }); if (r.status === 'paid') await refreshMe(); toast(r.status === 'test_blocked' ? t('Prueba sin cargo ni acreditación.') : r.status === 'paid' ? t('Pago confirmado') : t('Todavía pendiente'), r.status === 'paid' ? 'ok' : 'err'); load(); } catch (e) { toast(msg(e), 'err'); } };
  const why = useMemo(() => !info ? '' : !info.enabled ? t('Las compras con dinero todavía no están activadas en este servidor.') : !info.registered ? t('Crea tu cuenta con correo y contraseña para poder comprar.') : !terms ? t('Marca la confirmación de abajo para continuar.') : '', [info, terms]);
  const C = DIAMOND_CONFIG; const lang = getLang();

  if (!info) return <p className="muted p-4 text-sm">{t('Cargando…')}</p>;
  return (
    <div className="space-y-3">
      {info.mode === 'test' && info.enabled && <div className="panel p-2.5 text-sm" style={{ borderColor: 'var(--gold)' }}>🧪 <b>{t('Modo de prueba')}</b>: {t('los cobros son de mentira y no se cobra dinero real. Con la tarjeta 4242 4242 4242 4242 (cualquier fecha futura y CVC) puedes ver cómo funciona.')}</div>}
      {info.restricted && <div className="panel p-2.5 text-sm">{t('Las compras de prueba están reservadas al administrador. Puedes seguir ganando diamantes jugando.')}</div>}
      {!info.restricted && !info.enabled && <div className="panel p-2.5 text-sm" style={{ borderColor: 'var(--gold)' }}><b>{t('Compra de diamantes no disponible todavía')}</b>. {t('Estos son los paquetes y precios previstos. Por ahora no se puede comprar nada y no se cobra nada; los botones se activarán cuando el juego tenga activados los pagos.')}{err && <span className="muted block text-xs">{err}</span>}</div>}
      {info.enabled && !info.registered && <div className="panel flex flex-wrap items-center gap-2 p-2.5 text-sm" style={{ borderColor: 'var(--gold)' }}><span className="min-w-0 flex-1">{t('Para comprar necesitas una cuenta con correo y contraseña: así no pierdes tus diamantes si se borran los datos del navegador.')}</span><button className="btn btn-gold !py-1 text-sm" onClick={() => go({ name: 'auth', mode: 'register' })}>{t('Crear mi cuenta')}</button></div>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="display text-lg">💎 {t('Paquetes de diamantes')}</h2>
        <div className="flex gap-1" role="group" aria-label={t('Moneda')}>{(info.currencies.length ? info.currencies : (['mxn', 'usd'] as const)).map((c) => <button key={c} className={`btn !px-2.5 !py-1 text-xs ${cur === c ? 'btn-gold' : ''}`} aria-pressed={cur === c} onClick={() => setCurrency(c)}>{c.toUpperCase()}</button>)}</div>
      </div>

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {packs.map((p, i) => (
          <li key={p.id} className="panel relative flex flex-col items-center gap-1 p-3 text-center" style={p.tag ? { borderColor: 'var(--gold)' } : undefined}>
            {p.tag && <span className="absolute -top-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase" style={{ background: 'var(--gold)', color: '#1a1206' }}>{p.tag === 'popular' ? t('Más popular') : t('Mejor valor')}</span>}
            <span className="text-3xl" aria-hidden>{PACK_ICON[i] ?? '💎'}</span>
            <b className="display text-base">{t(p.name)}</b>
            <span className="text-lg font-extrabold tabular-nums">{diamondPackTotal(p).toLocaleString(langInfo().locale)} 💎</span>
            <span className="muted min-h-4 text-[11px]">{p.bonus ? t('{n} base + {b} de regalo', { n: p.diamonds, b: p.bonus }) : t('Sin bono')}</span>
            <button className="btn btn-gold mt-1 w-full !py-1.5 text-sm" disabled={!ready || !!busy} title={why} onClick={() => buy(p)} aria-label={`${t('Comprar')} ${t(p.name)} · ${formatMoney(payPrice(p, cur), cur, langInfo().locale)}`}>
              {busy === p.id ? <Loader2 size={14} className="animate-spin" /> : formatMoney(payPrice(p, cur), cur, langInfo().locale)}
            </button>
          </li>
        ))}
      </ul>
      {why && <p className="muted text-xs" role="status">{why}</p>}

      <label className="flex items-start gap-2 text-xs">
        <input type="checkbox" className="mt-0.5" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
        <span>{t('Confirmo que soy mayor de edad o que quien paga me autoriza, y entiendo que los diamantes son virtuales: se usan solo dentro del juego, no se canjean por dinero ni se transfieren a otras cuentas.')}</span>
      </label>
      <p className="muted flex items-start gap-1.5 text-[11px]"><ShieldCheck size={13} className="mt-px shrink-0" />{t('El pago se hace en la página segura de Stripe: TOÑOPOLY nunca ve ni guarda los datos de tu tarjeta. Los diamantes se acreditan cuando Stripe confirma el cobro. Los diamantes no dan ventajas en la partida: solo sirven para cosméticos.')}</p>

      <section className="panel space-y-1 p-3">
        <h3 className="text-sm font-extrabold">{t('Mis compras')}</h3>
        {pays === null && <p className="muted text-xs">{t('Cargando…')}</p>}
        {pays?.length === 0 && <p className="muted text-xs">{t('Todavía no has comprado diamantes.')}</p>}
        {!!pays?.length && <ul className="max-h-56 divide-y overflow-y-auto text-sm" style={{ borderColor: 'var(--line)' }}>{pays.map((r) => { const st = STATUS()[r.status] ?? STATUS().pending; const pk = diamondPackById(r.pack_id); return (
          <li key={r.id} className="flex items-center gap-2 py-1.5">
            <span className="min-w-0 flex-1"><span className="block truncate">{pk ? t(pk.name) : r.pack_id} · {r.diamonds} 💎</span><span className="muted block text-[11px]">{new Date(r.created_at).toLocaleString(langInfo().locale)} · {formatMoney(r.amount, r.currency, langInfo().locale)}</span></span>
            {r.status === 'pending' && <button className="btn !px-2 !py-0.5 text-xs" onClick={() => verify(r)}>{t('Verificar')}</button>}
            <b className="text-xs" style={{ color: st.color }}>{r.provider_ref.startsWith('cs_test_') ? t('Prueba') + ' · ' : ''}{st.text}</b>
          </li>); })}</ul>}
      </section>

      <section className="panel space-y-2 p-3 text-sm">
        <button className="btn !py-1 text-xs" aria-expanded={showLedger} onClick={() => setShowLedger((v) => !v)}>{showLedger ? t('Ocultar') : t('Ver')} {t('historial de 💎')}</button>
        <p className="muted text-xs">{t('Cómo se ganan los 💎 jugando: {g} por partida válida, +{w} si ganas, +{f} por la primera victoria del día, {d} por misión diaria, {k} por misión semanal, {a} por logro y un premio al cerrar cada temporada. Si abandonas o pasas el tope casual no se suman.', { g: C.game, w: C.win, f: C.firstWinOfDay, d: C.daily, k: C.weekly, a: C.achievement })}</p>
        {showLedger && ledger === null && <p className="muted text-xs">{t('Cargando…')}</p>}
        {showLedger && ledger?.length === 0 && <p className="muted text-xs">{t('Todavía no tienes movimientos. Juega una partida para ganar tus primeros 💎.')}</p>}
        {showLedger && !!ledger?.length && <ul className="max-h-52 divide-y overflow-y-auto" style={{ borderColor: 'var(--line)' }}>{ledger.map((r, i) => (
          <li key={i} className="flex items-center gap-2 py-1.5"><span className="min-w-0 flex-1"><span className="block truncate">{r.reason === 'compra' ? `${t('Compra')}: ${shopItem(r.ref)?.name ?? r.ref}` : REASON()[r.reason] ?? r.reason}</span><span className="muted block text-[11px]">{new Date(r.created_at).toLocaleString(lang === 'es' ? undefined : langInfo().locale)}</span></span><b className="tabular-nums" style={{ color: r.delta >= 0 ? 'var(--good, #16a34a)' : 'var(--bad, #e11d48)' }}>{r.delta >= 0 ? '+' : ''}{r.delta} 💎</b>{r.balance_after !== null && <span className="muted w-14 text-right text-[11px] tabular-nums">{r.balance_after}</span>}</li>))}</ul>}
      </section>
    </div>
  );
}
