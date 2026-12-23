import { useEffect, useState } from 'react';
import { classicConfig, sanitizeConfig, type Card, type CardEffect, type Config } from '@engine/index.ts';
import { useApp } from '../lib/ctx';
import { supabase } from '../lib/supabase';
import { imageToToken } from '../lib/img';
import { loadTokens, saveTokens, type SavedToken } from '../lib/tokens';
import { Num, Page, Toggle, TokenIcon } from '../components/ui';
import { t, errText, T } from '../lib/i18n';

const EFFECTS: [CardEffect, string][] = [['money', T('Recibir / pagar al banco')], ['moveTo', T('Avanzar a una casilla')], ['moveBack', T('Retroceder casillas')], ['goToJail', T('Ir a la cárcel')], ['jailFree', T('Salir de la cárcel gratis')], ['collectFromAll', T('Cobrar a cada jugador')], ['payAll', T('Pagar a cada jugador')]];
const TABS = [T('Reglas'), T('Tablero'), T('Cartas'), T('Fichas')] as const;
const msg = errText;

export function Creator() {
  const { draft, setDraft, go, uid, toast } = useApp();
  const [cfg, setCfg] = useState<Config>(() => draft?.config ?? classicConfig());
  const [name, setName] = useState(draft?.name ?? t('Mi Toñopoly'));
  const [id, setId] = useState(draft?.id);
  const [tab, setTab] = useState<(typeof TABS)[number]>('Reglas');
  const edit = (fn: (c: Config) => void) => setCfg((c) => { const n = structuredClone(c); fn(n); return n; });
  const rules = cfg.rules;

  const save = async () => {
    if (!name.trim()) return toast(t('Ponle un nombre a tu configuración'), 'err');
    const clean = sanitizeConfig(cfg);
    const row = { owner: uid, name: name.trim().slice(0, 40), config: clean };
    const q = id ? supabase.from('rule_configs').update(row).eq('id', id).select('id').single() : supabase.from('rule_configs').insert(row).select('id').single();
    const { data, error } = await q;
    if (error) return toast(error.message, 'err');
    setId(data.id); setCfg(clean); toast(t('Configuración guardada'), 'ok');
  };

  return (
    <Page title={t('Personalizar Toñopoly')} wide>
      <div className="panel mb-4 flex flex-wrap items-end gap-3 p-3">
        <div className="min-w-48 flex-1"><label className="lbl" htmlFor="cn">{t('Nombre de la configuración')}</label><input id="cn" className="field" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <button className="btn btn-brand" onClick={save}>{id ? t('Guardar cambios') : t('Guardar')}</button>
        <button className="btn btn-gold" onClick={() => { setDraft({ id, name, config: sanitizeConfig(cfg) }); go({ name: 'create' }); }}>{t('Usar en una sala nueva')}</button>
        <button className="btn" onClick={() => { if (confirm(t('¿Volver a los valores del Toñopoly clásico? Se perderán los cambios no guardados.'))) { setCfg(classicConfig()); toast(t('Valores clásicos restaurados'), 'ok'); } }}>{t('Restaurar clásico')}</button>
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto" role="tablist">
        {TABS.map((tl) => <button key={tl} role="tab" aria-selected={tab === tl} className={`btn ${tab === tl ? 'btn-gold' : ''}`} onClick={() => setTab(tl)}>{t(tl)}</button>)}
      </div>

      {tab === 'Reglas' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="panel space-y-3 p-4">
            <h2 className="display text-lg">{t('Economía')}</h2>
            {([['startMoney', t('Dinero inicial')], ['goSalary', t('Dinero al pasar por la Salida')], ['goLandBonus', t('Dinero extra al caer en la Salida')]] as const).map(([k, l]) => (
              <div key={k}><label className="lbl">{l}</label><Num value={rules[k]} onChange={(n) => edit((c) => { c.rules[k] = n; })} /></div>
            ))}
            <p className="muted text-xs">{t('Precios, alquileres, construcción e impuestos se editan en la pestaña Tablero.')}</p>
          </div>
          <div className="panel space-y-3 p-4">
            <h2 className="display text-lg">{t('Reglas')}</h2>
            <Toggle on={rules.auctions} onChange={(b) => edit((c) => { c.rules.auctions = b; })} label={t('Subastas')} />
            <Toggle on={rules.mortgages} onChange={(b) => edit((c) => { c.rules.mortgages = b; })} label={t('Hipotecas')} />
            <div><label className="lbl">{t('Fianza de la cárcel')}</label><Num value={rules.jailFine} onChange={(n) => edit((c) => { c.rules.jailFine = n; })} /></div>
            <div><label className="lbl">{t('Turnos máximos en la cárcel (2 a 10)')}</label><Num min={1} max={10} value={rules.maxJailTurns} onChange={(n) => edit((c) => { c.rules.maxJailTurns = n; })} /></div>
            <div><label className="lbl">{t('Dobles seguidos que mandan a la cárcel (2 a 10)')}</label><Num min={2} max={10} value={rules.maxDoubles} onChange={(n) => edit((c) => { c.rules.maxDoubles = n; })} /></div>
            <Toggle on={rules.specialCards} onChange={(b) => edit((c) => { c.rules.specialCards = b; })} label={t('Cartas especiales en el Cofre de Comunidad')} />
            <div><label className="lbl">{t('Segundos para lanzar los dados (0 = sin límite; 5 a 600)')}</label><Num min={0} max={600} value={rules.rollSeconds} onChange={(n) => edit((c) => { c.rules.rollSeconds = n; })} /></div>
            <div><label className="lbl">{t('Segundos para gestionar el turno (0 = sin límite; 5 a 600)')}</label><Num min={0} max={600} value={rules.manageSeconds} onChange={(n) => edit((c) => { c.rules.manageSeconds = n; })} /></div>
            <div><label className="lbl">{t('Duración máxima en rondas (0 = sin límite; gana quien tenga más patrimonio)')}</label><Num max={1000} value={rules.maxTurns} onChange={(n) => edit((c) => { c.rules.maxTurns = n; })} /></div>
          </div>
        </div>
      )}

      {tab === 'Tablero' && (
        <div className="space-y-2">
          <p className="muted text-sm">{t('Edita nombres, precios y alquileres. La posición y el tipo de cada casilla son fijos (40 casillas clásicas).')}</p>
          {cfg.board.map((tl, i) => (
            <div key={i} className="panel flex flex-wrap items-center gap-2 p-2 text-sm">
              <span className="muted w-6 text-right text-xs">{i}</span>
              {tl.type === 'property' ? <input type="color" aria-label={t('Color')} value={tl.color} onChange={(e) => edit((c) => { c.board[i].color = e.target.value; })} className="h-8 w-8 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0" /> : <span className="w-8 shrink-0 text-center">{({ go: '⬅', jail: '🔒', parking: '🅿️', gotojail: '👮', chance: '❓', chest: '🎁', tax: '💸', station: '🚂', utility: '💡' } as Record<string, string>)[tl.type]}</span>}
              <input className="field !w-52" maxLength={30} value={tl.name} aria-label={t('Nombre casilla {i}', { i })} onChange={(e) => edit((c) => { c.board[i].name = e.target.value; })} />
              {tl.price !== undefined && <label className="flex items-center gap-1">{t('Precio')}<Num className="!w-24" value={tl.price} onChange={(n) => edit((c) => { c.board[i].price = n; })} /></label>}
              {tl.type === 'tax' && <label className="flex items-center gap-1">{t('Impuesto')}<Num className="!w-24" value={tl.amount ?? 0} onChange={(n) => edit((c) => { c.board[i].amount = n; })} /></label>}
              {tl.type === 'property' && <label className="flex items-center gap-1">{t('Casa')}<Num className="!w-20" value={tl.houseCost ?? 0} onChange={(n) => edit((c) => { c.board[i].houseCost = n; })} /></label>}
              {tl.rent && (
                <span className="flex flex-wrap items-center gap-1">
                  <span className="muted text-xs">{tl.type === 'property' ? t('Alquiler: base, 1–4 casas, hotel') : tl.type === 'station' ? t('Alquiler con 1–4 estaciones') : t('Multiplicador con 1–2 servicios')}</span>
                  {tl.rent.map((r, k) => <Num key={k} className="!w-20" value={r} onChange={(n) => edit((c) => { c.board[i].rent![k] = n; })} />)}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'Cartas' && (['chance', 'chest'] as const).map((deck) => (
        <section key={deck} className="mb-5">
          <div className="mb-2 flex items-center gap-3"><h2 className="display text-lg">{deck === 'chance' ? t('Suerte') : t('Caja de comunidad')}</h2>
            <button className="btn !py-1" onClick={() => edit((c) => { c.cards.push({ id: `${deck}-new-${Date.now()}`, deck, text: t('Nueva carta'), effect: 'money', amount: 50, to: 0 } as Card); })}>{t('Añadir carta')}</button></div>
          <div className="space-y-2">
            {cfg.cards.map((k, idx) => k.deck !== deck ? null : (
              <div key={k.id + idx} className="panel flex flex-wrap items-center gap-2 p-2 text-sm">
                <input className="field min-w-48 flex-1" maxLength={120} value={k.text} aria-label={t('Texto de la carta')} onChange={(e) => edit((c) => { c.cards[idx].text = e.target.value; })} />
                <select className="field !w-56" value={k.effect} aria-label={t('Efecto')} onChange={(e) => edit((c) => { c.cards[idx].effect = e.target.value as CardEffect; })}>{EFFECTS.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select>
                {['money', 'moveBack', 'collectFromAll', 'payAll'].includes(k.effect) && <label className="flex items-center gap-1">{k.effect === 'moveBack' ? t('Casillas') : '$'}<Num min={k.effect === 'money' ? -100000 : 0} max={k.effect === 'moveBack' ? 39 : 100000} className="!w-24" value={k.amount ?? 0} onChange={(n) => edit((c) => { c.cards[idx].amount = n; })} /></label>}
                {k.effect === 'moveTo' && <select className="field !w-52" value={k.to ?? 0} aria-label={t('Casilla destino')} onChange={(e) => edit((c) => { c.cards[idx].to = Number(e.target.value); })}>{cfg.board.map((tl, i) => <option key={i} value={i}>{i} · {tl.name}</option>)}</select>}
                <button className="btn !px-2 !py-1" aria-label={t('Eliminar carta')} disabled={cfg.cards.filter((x) => x.deck === deck).length <= 1} onClick={() => edit((c) => { c.cards.splice(idx, 1); })}>🗑</button>
              </div>
            ))}
          </div>
        </section>
      ))}

      {tab === 'Fichas' && <TokenEditor uid={uid} toast={toast} />}
    </Page>
  );
}

function TokenEditor({ uid, toast }: { uid: string; toast: (m: string, k?: 'ok' | 'err') => void }) {
  const [list, setList] = useState<SavedToken[] | null>(null);
  const [name, setName] = useState(t('Mi ficha')); const [emoji, setEmoji] = useState('🦊'); const [color, setColor] = useState('#2563eb'); const [img, setImg] = useState<string | null>(null);
  useEffect(() => { loadTokens(uid).then(setList).catch(() => setList([])); }, [uid]);
  const persist = async (next: SavedToken[]) => { try { await saveTokens(uid, next); setList(next); } catch (e) { toast(msg(e), 'err'); } };
  const token = img ?? emoji;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="panel space-y-3 p-4">
        <h2 className="display text-lg">{t('Crear ficha')}</h2>
        <div className="flex items-center gap-3"><TokenIcon token={token} color={color} size={56} /><div className="muted text-sm">{t('Vista previa')}</div></div>
        <div><label className="lbl">{t('Nombre')}</label><input className="field" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="flex items-end gap-3">
          <div className="flex-1"><label className="lbl">{t('Emoji o icono')}</label><input className="field" maxLength={4} value={emoji} onChange={(e) => { setEmoji(e.target.value); setImg(null); }} /></div>
          <div><label className="lbl">{t('Color')}</label><input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 w-14 cursor-pointer rounded border-0 bg-transparent p-0" /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="btn cursor-pointer">{t('Subir imagen')}<input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setImg(await imageToToken(f)); } catch (er) { toast(msg(er), 'err'); } e.target.value = ''; }} /></label>
          {img && <button className="btn" onClick={() => setImg(null)}>{t('Quitar imagen')}</button>}
          <button className="btn btn-brand" disabled={!token.trim() || (list?.length ?? 0) >= 12} onClick={() => persist([...(list ?? []), { name: name.trim() || t('Ficha'), token, color }])}>{t('Guardar ficha')}</button>
        </div>
      </div>
      <div className="panel p-4">
        <h2 className="display mb-2 text-lg">{t('Mis fichas guardadas')}</h2>
        {list?.length === 0 && <p className="muted text-sm">{t('Todavía no tienes fichas propias. Aparecerán en la sala de espera para elegirlas.')}</p>}
        <ul className="space-y-2">{list?.map((s, i) => <li key={i} className="flex items-center gap-3"><TokenIcon token={s.token} color={s.color} size={36} /><span className="flex-1 truncate font-semibold">{s.name}</span><button className="btn !py-1" onClick={() => persist(list.filter((_, k) => k !== i))}>{t('Eliminar')}</button></li>)}</ul>
      </div>
    </div>
  );
}
