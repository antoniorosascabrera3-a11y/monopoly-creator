import { useMemo, useState } from 'react';
import { Gift, Target } from 'lucide-react';
import { DAILY_POOL, WEEKLY_POOL, XP_CONFIG, COIN_CONFIG, levelOf, dayKey, weekKey } from '@engine/index.ts';
import { useApp } from '../lib/ctx';
import { api } from '../lib/api';
import { sfx } from '../lib/sfx';
import { Page } from '../components/ui';
import { LevelBadge } from '../components/Rank';
import { t, errText } from '../lib/i18n';

const msg = errText;
/** Misiones diarias (3) y semanales (5). El servidor suma el progreso al terminar cada partida válida y valida cada reclamo (una sola vez). */
export function Missions() {
  const { me, refreshMe, toast, sound } = useApp(); const [busy, setBusy] = useState(false);
  const day = dayKey(new Date()), week = weekKey(new Date());
  const rows = useMemo(() => (me?.missions ?? []).map((m) => ({ m, def: [...DAILY_POOL, ...WEEKLY_POOL].find((d) => d.id === m.mission_id) })).filter((x) => x.def), [me]);
  const claim = async (id: string, period: string) => { setBusy(true); try { const r = await api<{ xp: number; coins: number }>({ op: 'claimMission', id, period }); sfx('cash', sound, { i: 0.4 }); toast(t('+{xp} XP · +{coins} monedas', { xp: r.xp, coins: r.coins }), 'ok'); await refreshMe(); } catch (e) { toast(msg(e), 'err'); } finally { setBusy(false); } };
  const Block = ({ title, period, reward }: { title: string; period: string; reward: string }) => (
    <section className="panel mb-4 p-4"><h2 className="display mb-2 flex items-center gap-2 text-lg"><Target size={18} />{title}<span className="muted ml-auto text-xs font-semibold">{reward}</span></h2>
      <ul className="space-y-2">{rows.filter((x) => x.m.period_key === period).map(({ m, def }) => { const done = m.progress >= m.target;
        return <li key={m.mission_id} className="flex items-center gap-3"><div className="min-w-0 flex-1"><div className="text-sm font-bold">{t(def!.text)}</div>
          <div className="mt-1 h-2 overflow-hidden rounded-full" style={{ background: 'color-mix(in srgb, var(--ink) 15%, transparent)' }}><div className="h-full rounded-full" style={{ width: `${Math.round((100 * m.progress) / m.target)}%`, background: done ? 'var(--ok)' : 'var(--gold)' }} /></div>
          <div className="muted text-[11px]">{m.progress}/{m.target}</div></div>
          <button className="btn btn-gold !py-1 text-sm" disabled={busy || !done || m.claimed} onClick={() => claim(m.mission_id, period)}><Gift size={14} />{m.claimed ? t('Reclamada') : t('Reclamar')}</button></li>; })}
        {rows.filter((x) => x.m.period_key === period).length === 0 && <li className="muted text-sm">{t('Cargando misiones…')}</li>}</ul></section>);
  const lv = me ? levelOf(me.profile.xp) : null;
  return (
    <Page title={t('Misiones y progreso')}>
      {lv && <div className="panel mb-4 flex items-center gap-3 p-3"><LevelBadge xp={me!.profile.xp} /><div className="flex-1 text-sm"><b>{t('Nivel {level}', { level: lv.level })}</b><div className="muted text-xs">{t('{into}/{need} XP · +{game} por partida, +{win} por victoria, +{firstWinOfDay} la primera victoria del día', { into: lv.into, need: lv.need, game: XP_CONFIG.game, win: XP_CONFIG.win, firstWinOfDay: XP_CONFIG.firstWinOfDay })}</div></div></div>}
      <Block title={t('Diarias')} period={day} reward={t('+{xp} XP · +{coins} monedas', { xp: XP_CONFIG.daily, coins: COIN_CONFIG.daily })} />
      <Block title={t('Semanales')} period={week} reward={t('+{xp} XP · +{coins} monedas', { xp: XP_CONFIG.weekly, coins: COIN_CONFIG.weekly })} />
      <p className="muted text-xs">{t('El progreso solo cuenta en partidas válidas (2+ humanos y duración mínima). Las partidas casuales dan recompensas hasta 10 por día.')}</p>
    </Page>
  );
}
