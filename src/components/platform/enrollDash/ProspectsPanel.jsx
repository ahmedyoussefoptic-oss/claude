import { useTranslation } from 'react-i18next';
import { Target, Loader2, Headset, Gauge } from 'lucide-react';
import { Panel, Collapse, Stat, Ring, Info, num } from './widgets';
import { SERIOUS_LEVELS, SERIOUS_STYLE } from '../../../utils/leadSerious';
import { studentCount as cnt } from '../../../utils/leadStudents';
import { tileSub } from '../../../utils/leadCounts';

const pctOf = (a, b) => (b ? Math.round((100 * a) / b) : 0);

// «مؤشرات العملاء المحتملين»: the open files — visited or not (booked / not
// booked), how the customer service follows them up, and how serious each looks
// about registering (utils/leadSerious.js). Every figure opens its files.
// P = prospectStats(...) · error = the server reading failed · onShow(title, rows, hint)
export default function ProspectsPanel({ P, error, onShow }) {
  const { t } = useTranslation();
  const k = (x) => t(`enrollDash.serious.${x}`);
  const lvl = (x) => t(`enrollDash.serious.level.${x}`);
  const show = (title, rows, hint) => () => onShow(title, rows, hint || k('drillHint'));
  const F = P.follow;
  const notVisitedSub = t('enrollDash.serious.notVisitedSub', { a: cnt(P.booked), b: cnt(P.unbooked) });
  const rings = [
    ['contacted', F.pct.contacted, '#0ea5e9', F.contacted],
    ['reached', F.pct.reached, '#10b981', F.reached],
    ['recent', F.pct.recent, '#8b5cf6', F.recent],
    ['onTime', F.pct.onTime, '#f59e0b', F.onTime],
  ];
  const loading = !P.ready && !error;
  return (
    <Panel title={k('title')} icon={Target} accent="indigo" hint={k('hint')}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mb-6">
        <Stat label={k('open')} value={num(P.n)} tone="text-indigo-700" sub={tileSub(t, P.head)} onClick={show(k('open'), P.open)} />
        <Stat label={k('visited')} value={num(cnt(P.visited))} tone="text-teal-700" sub={t('enrollDash.serious.ofOpen', { pct: pctOf(cnt(P.visited), P.n) })} onClick={show(k('visited'), P.visited)} />
        <Stat label={k('notVisited')} value={num(cnt(P.notVisited))} tone="text-amber-700" sub={notVisitedSub} onClick={show(k('notVisited'), P.notVisited)} />
        <Stat label={k('likely')} value={loading ? '…' : num(cnt(P.levels.HIGH))} tone="text-emerald-700" sub={k('likelySub')} onClick={P.ready ? show(k('likely'), P.levels.HIGH) : undefined} />
      </div>

      <p className="text-xs font-bold text-slate-500 mb-3 flex items-center gap-1.5"><Headset className="w-4 h-4 text-sky-500" />{k('followTitle')} <Info text={k('followHint')} /></p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        {rings.map(([key, v, color, rows]) => (
          <button key={key} type="button" onClick={show(k(`follow.${key}`), rows, k(`follow.${key}Hint`))} className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/60 p-3 text-start hover:border-primary/40 hover:bg-white transition">
            <Ring value={v ?? 0} size={64} stroke={7} color={color} label={v == null ? '—' : `${v}%`} />
            <span className="min-w-0">
              <span className="block text-sm font-bold text-slate-800">{k(`follow.${key}`)}</span>
              <span className="block text-[11px] text-slate-500 leading-snug">{t('enrollDash.serious.followOf', { n: cnt(rows), total: P.n })}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
        <Stat label={k('comms.wa')} value={loading ? '…' : num(P.comms.messages)} tone="text-emerald-700"
          sub={loading ? '' : t('enrollDash.serious.comms.waSub', { families: P.comms.waHead.families, students: P.comms.waHead.students, total: P.comms.families })}
          onClick={P.ready ? show(k('comms.wa'), P.comms.waRows, k('comms.waHint')) : undefined} />
        <Stat label={k('comms.perCustomer')} value={loading ? '…' : P.comms.perCustomer} tone="text-sky-700"
          sub={loading ? '' : t('enrollDash.serious.comms.perCustomerSub', { calls: P.comms.callsPer, messages: P.comms.messagesPer, n: P.comms.families })} />
        <Stat label={k('comms.avgGap')} value={loading ? '…' : P.comms.avgGap == null ? '—' : t('enrollDash.serious.comms.days', { n: P.comms.avgGap })} tone="text-violet-700"
          sub={loading ? '' : t('enrollDash.serious.comms.avgGapSub', { n: P.comms.gapFiles })} />
      </div>
      <p className="text-xs text-slate-600 mb-6 flex flex-wrap gap-x-4 gap-y-1">
        <span>{t('enrollDash.serious.perFamily', { n: loading ? '…' : F.perFamily })}</span>
        {F.never.length > 0 && <button type="button" onClick={show(k('never'), F.never)} className="text-rose-600 underline decoration-dotted underline-offset-4">{t('enrollDash.serious.neverN', { n: cnt(F.never) })}</button>}
      </p>

      <p className="text-xs font-bold text-slate-500 mb-3 flex items-center gap-1.5"><Gauge className="w-4 h-4 text-emerald-500" />{k('seriousTitle')} <Info text={k('seriousHint')} /></p>
      {error && <p className="text-sm text-rose-600 mb-2">{k('error')}: {error}</p>}
      {loading ? <p className="text-sm text-slate-400 flex items-center gap-2 py-4"><Loader2 className="w-4 h-4 animate-spin" />{k('reading')}</p> : (
        <>
          <div className="flex h-4 rounded-full overflow-hidden bg-slate-100 mb-2">
            {SERIOUS_LEVELS.map((x) => {
              const n = cnt(P.levels[x]);
              return n ? <button key={x} type="button" title={`${lvl(x)}: ${n}`} onClick={show(lvl(x), P.levels[x])} style={{ width: `${pctOf(n, P.n)}%`, background: SERIOUS_STYLE[x].hex }} className="h-full hover:opacity-80" /> : null;
            })}
          </div>
          <div className="flex flex-wrap gap-2 mb-4">
            {SERIOUS_LEVELS.map((x) => (
              <button key={x} type="button" onClick={show(lvl(x), P.levels[x])} className={`px-2.5 py-1 rounded-lg border text-xs ${SERIOUS_STYLE[x].pill}`}>
                {lvl(x)}: <b className="tabular-nums">{num(cnt(P.levels[x]))}</b> <span className="opacity-70">({pctOf(cnt(P.levels[x]), P.n)}%)</span>
              </button>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500"><tr>
                <th className="text-start font-medium pb-2">{k('col.group')}</th>
                <th className="font-medium pb-2 px-2 text-center">{k('col.count')}</th>
                <th className="font-medium pb-2 px-2 text-center">{k('col.contacted')}</th>
                <th className="font-medium pb-2 px-2 text-center">{k('col.reached')}</th>
                {SERIOUS_LEVELS.map((x) => <th key={x} className="font-medium pb-2 px-2 text-center whitespace-nowrap"><i className="inline-block w-2 h-2 rounded-full me-1" style={{ background: SERIOUS_STYLE[x].hex }} />{lvl(x)}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {P.groups.map((g) => {
                  const name = k(`group.${g.key}`);
                  const cell = (rows, label) => (cnt(rows) ? <button type="button" onClick={show(`${name} — ${label}`, rows)} className="underline decoration-dotted underline-offset-4 hover:text-primary">{num(cnt(rows))}</button> : <span className="text-slate-300">0</span>);
                  return (
                    <tr key={g.key}>
                      <td className="py-2 text-slate-800 whitespace-nowrap">{name}</td>
                      <td className="py-2 px-2 text-center tabular-nums font-bold">{cell(g.rows, k('col.count'))}</td>
                      <td className="py-2 px-2 text-center tabular-nums">{cell(g.contacted, k('col.contacted'))} <span className="text-[11px] text-slate-400">{pctOf(cnt(g.contacted), g.n)}%</span></td>
                      <td className="py-2 px-2 text-center tabular-nums">{cell(g.reached, k('col.reached'))} <span className="text-[11px] text-slate-400">{pctOf(cnt(g.reached), g.n)}%</span></td>
                      {SERIOUS_LEVELS.map((x) => <td key={x} className="py-2 px-2 text-center tabular-nums">{cell(g.levels[x], lvl(x))}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Collapse title={k('how.title')} className="mt-4">
        <ul className="text-xs text-slate-600 space-y-1.5 list-disc ps-5 leading-relaxed">
          {t('enrollDash.serious.how.items', { returnObjects: true }).map((x) => <li key={x}>{x}</li>)}
        </ul>
      </Collapse>
    </Panel>
  );
}
