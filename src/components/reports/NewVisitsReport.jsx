import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../../config/firebase';
import { Loader2, UserPlus, Handshake, Hourglass, CalendarX, Clock, Star, DoorOpen, CalendarClock } from 'lucide-react';
import { formatMinutes } from '../../utils/duration';

// «زيارات عملاء التسجيل الجديد» in the branch visits report: the new customers'
// visits (leadVisits, read through listBranchLeadVisits), dated by the visit's
// day. The branch / date filters of the reports page apply; with no dates the
// last 90 days up to today.
const DAY_MS = 86400000;
const riyadhDay = (ms) => new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
const avg = (list) => (list.length ? Math.round(list.reduce((s, v) => s + v, 0) / list.length) : null);
const avg1 = (list) => (list.length ? Math.round((list.reduce((s, v) => s + v, 0) / list.length) * 10) / 10 : null);
const pctOf = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');
const SCHEDULED = ['SCHEDULED', 'CONFIRMED'];

export function newVisitsPeriod(filters) {
  const today = riyadhDay(Date.now());
  const to = filters.to || today;
  let from = filters.from || riyadhDay(Date.parse(`${to}T12:00:00+03:00`) - 90 * DAY_MS);
  if (Date.parse(to) - Date.parse(from) > 365 * DAY_MS) from = riyadhDay(Date.parse(`${to}T12:00:00+03:00`) - 365 * DAY_MS);
  return { from, to };
}

// One row per visit with its state: closed (the visit was finished), open (came, not finished),
// notCame, later (booked, still ahead), pending (waiting for the branch's confirmation).
export function newVisitRows(visits, filters) {
  const { from, to } = newVisitsPeriod(filters);
  const now = Date.now();
  return visits
    .filter((v) => v.dayKey >= from && v.dayKey <= to && (!filters.branch || v.branch === filters.branch))
    .map((v) => {
      let state;
      if (v.status === 'ATTENDED') state = 'closed';
      else if (v.status === 'ARRIVED' || v.arrivedAt) state = 'open';
      else if (v.status === 'NO_SHOW') state = 'notCame';
      else if (SCHEDULED.includes(v.status)) state = v.at && v.at < now ? 'notCame' : 'later';
      else state = 'pending';
      const wait = v.arrivedAt && v.metAt && v.metAt >= v.arrivedAt ? Math.round((v.metAt - v.arrivedAt) / 60000) : null;
      const fb = v.flow?.feedback;
      return {
        v, state, came: state === 'closed' || state === 'open', wait: wait != null && wait <= 480 ? wait : null,
        rating: fb?.submittedAt && typeof fb.avg === 'number' ? fb.avg : null,
        metBy: v.metByName || v.academicMet?.name || v.flow?.tracks?.academic?.userName || '',
        when: v.arrivedAt || v.at || 0,
      };
    })
    .sort((a, b) => b.when - a.when);
}

function Box({ title, value, sub, icon: Icon, gradient }) {
  return (
    <div className="relative overflow-hidden bg-white rounded-xl p-4 border border-slate-200 break-inside-avoid">
      <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${gradient}`} />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 mb-1">{title}</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">{value}</p>
          {sub && <p className="text-[11px] text-slate-400 mt-1">{sub}</p>}
        </div>
        <div className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center bg-gradient-to-br ${gradient} text-white`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
    </div>
  );
}

function SectionTitle({ children, sub }) {
  return (
    <div className="mb-3 border-r-4 border-indigo-500 pr-3">
      <h3 className="text-base font-bold text-slate-900">{children}</h3>
      {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
    </div>
  );
}

export default function NewVisitsReport({ filters, branches, showDetails, onData }) {
  const { t } = useTranslation();
  const { from, to } = newVisitsPeriod(filters);
  const key = `${from}|${to}`;
  // the answer for one period; another period shows «loading» until its answer comes
  const [res, setRes] = useState({ key: '', visits: null, error: '' });
  const visits = res.key === key ? res.visits : null;
  const error = res.key === key ? res.error : '';

  useEffect(() => {
    let live = true;
    httpsCallable(functions, 'listBranchLeadVisits')({ from, to })
      .then(({ data }) => { if (live) setRes({ key: `${from}|${to}`, visits: data.visits || [], error: '' }); })
      .catch((err) => { if (live) setRes({ key: `${from}|${to}`, visits: [], error: err.message }); });
    return () => { live = false; };
  }, [from, to]);

  const rows = visits ? newVisitRows(visits, filters) : [];
  useEffect(() => { onData?.(visits ? rows : null); }, [visits, filters.branch, from, to]); // eslint-disable-line react-hooks/exhaustive-deps

  const branchName = (id) => branches.find((b) => b.id === id)?.name || id;
  const mins = (v) => formatMinutes(v, t);
  const th = 'text-right py-2 px-2 font-medium text-slate-500 text-xs whitespace-nowrap';
  const td = 'py-2 px-2 tabular-nums text-slate-800';
  const stars = (x) => (x == null ? '—' : `${x} / 5`);

  if (!visits) return <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" />{t('newVisitsReport.loading')}</div>;
  if (error) return <p className="text-sm text-rose-600">{t('newVisitsReport.error', { msg: error })}</p>;

  const counted = rows.filter((r) => r.state !== 'pending');
  const n = (s) => counted.filter((r) => r.state === s).length;
  const came = counted.filter((r) => r.came);
  const waits = came.map((r) => r.wait).filter((w) => w != null);
  const ratings = rows.map((r) => r.rating).filter((x) => x != null);

  const branchRows = branches.map((b) => {
    const list = counted.filter((r) => r.v.branch === b.id);
    const c = list.filter((r) => r.came);
    return {
      id: b.id, name: b.name, total: list.length, came: c.length, closed: list.filter((r) => r.state === 'closed').length, open: list.filter((r) => r.state === 'open').length,
      notCame: list.filter((r) => r.state === 'notCame').length, later: list.filter((r) => r.state === 'later').length, walkIn: c.filter((r) => r.v.walkIn).length,
      avgWait: avg(c.map((r) => r.wait).filter((w) => w != null)), rating: avg1(list.map((r) => r.rating).filter((x) => x != null)),
    };
  }).filter((r) => r.total > 0).sort((a, b) => b.total - a.total);

  const tally = (list, key) => {
    const m = {};
    list.forEach((r) => { const k = key(r); if (k) m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  };
  const reasonRows = tally(came, (r) => (r.v.flow?.reason ? t(`branchVisits.flow.reasons.${r.v.flow.reason}`) : t('newVisitsReport.noReason')));
  const receptionRows = tally(came, (r) => r.v.arrivedByName || '');
  const staffRows = tally(came, (r) => r.metBy);

  return (
    <div className="space-y-8">
      <section>
        <SectionTitle sub={t('newVisitsReport.sub', { from, to })}>{t('newVisitsReport.title')}</SectionTitle>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Box title={t('newVisitsReport.total')} value={counted.length} sub={t('newVisitsReport.pendingSub', { count: rows.length - counted.length })} icon={UserPlus} gradient="from-indigo-500 to-violet-600" />
          <Box title={t('newVisitsReport.came')} value={came.length} sub={`${pctOf(came.length, came.length + n('notCame'))} · ${t('newVisitsReport.walkInSub', { count: came.filter((r) => r.v.walkIn).length })}`} icon={DoorOpen} gradient="from-emerald-500 to-green-600" />
          <Box title={t('newVisitsReport.closed')} value={n('closed')} sub={t('newVisitsReport.openSub', { count: n('open') })} icon={Handshake} gradient="from-teal-500 to-emerald-600" />
          <Box title={t('newVisitsReport.notCame')} value={n('notCame')} icon={CalendarX} gradient="from-rose-500 to-red-600" />
          <Box title={t('newVisitsReport.later')} value={n('later')} icon={CalendarClock} gradient="from-sky-500 to-blue-600" />
          <Box title={t('visitsReport.avgWait')} value={mins(avg(waits))} icon={Clock} gradient="from-amber-400 to-orange-500" />
          <Box title={t('visitsReport.over30')} value={waits.filter((w) => w > 30).length} sub={pctOf(waits.filter((w) => w > 30).length, waits.length)} icon={Hourglass} gradient="from-orange-500 to-red-500" />
          <Box title={t('newVisitsReport.rating')} value={stars(avg1(ratings))} sub={t('newVisitsReport.ratingSub', { count: ratings.length })} icon={Star} gradient="from-amber-400 to-yellow-500" />
        </div>
      </section>

      {!filters.branch && branchRows.length > 0 && (
        <section className="break-inside-avoid">
          <SectionTitle>{t('newVisitsReport.byBranch')}</SectionTitle>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200">
                <th className={th}>{t('common.branch')}</th>
                <th className={th}>{t('newVisitsReport.total')}</th>
                <th className={th}>{t('newVisitsReport.came')}</th>
                <th className={th}>{t('newVisitsReport.closed')}</th>
                <th className={th}>{t('newVisitsReport.open')}</th>
                <th className={th}>{t('newVisitsReport.notCame')}</th>
                <th className={th}>{t('newVisitsReport.later')}</th>
                <th className={th}>{t('newVisitsReport.walkIn')}</th>
                <th className={th}>{t('visitsReport.avgWait')}</th>
                <th className={th}>{t('newVisitsReport.rating')}</th>
              </tr>
            </thead>
            <tbody>
              {branchRows.map((r) => (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="py-2 px-2 font-medium text-slate-800">{r.name}</td>
                  <td className={td}>{r.total}</td>
                  <td className={`${td} text-emerald-700`}>{r.came} <span className="text-slate-400 text-xs">({pctOf(r.came, r.came + r.notCame)})</span></td>
                  <td className={td}>{r.closed}</td>
                  <td className={`${td} ${r.open ? 'text-amber-600' : ''}`}>{r.open}</td>
                  <td className={`${td} ${r.notCame ? 'text-rose-600' : ''}`}>{r.notCame}</td>
                  <td className={td}>{r.later}</td>
                  <td className={td}>{r.walkIn}</td>
                  <td className={td}>{mins(r.avgWait)}</td>
                  <td className={td}>{stars(r.rating)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {came.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {[[t('newVisitsReport.byReason'), reasonRows], [t('newVisitsReport.byReception'), receptionRows], [t('newVisitsReport.byStaff'), staffRows]].map(([title, list]) => list.length > 0 && (
            <section key={title} className="break-inside-avoid">
              <SectionTitle>{title}</SectionTitle>
              <table className="w-full text-sm border-collapse">
                <tbody>
                  {list.map(([name, c]) => (
                    <tr key={name} className="border-b border-slate-100"><td className="py-2 px-2 text-slate-800">{name}</td><td className={td}>{c}</td><td className={`${td} text-slate-500`}>{pctOf(c, came.length)}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </div>
      )}

      {showDetails && rows.length > 0 && (
        <section>
          <SectionTitle>{t('newVisitsReport.detailsTitle')} ({rows.length})</SectionTitle>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200">
                <th className={th}>{t('newVisitsReport.when')}</th>
                <th className={th}>{t('common.branch')}</th>
                <th className={th}>{t('common.parent')}</th>
                <th className={th}>{t('newVisitsReport.students')}</th>
                <th className={th}>{t('visitsReport.reason')}</th>
                <th className={th}>{t('newVisitsReport.reception')}</th>
                <th className={th}>{t('visitsReport.metBy')}</th>
                <th className={th}>{t('visitsReport.wait')}</th>
                <th className={th}>{t('common.status')}</th>
                <th className={th}>{t('newVisitsReport.rating')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.v.id} className="border-b border-slate-100">
                  <td className="py-1.5 px-2 text-slate-600 whitespace-nowrap" dir="ltr">{r.when ? format(r.when, 'yyyy-MM-dd HH:mm') : r.v.dayKey}</td>
                  <td className="py-1.5 px-2 text-slate-600">{branchName(r.v.branch)}</td>
                  <td className="py-1.5 px-2 text-slate-600">{r.v.parentName || '—'}</td>
                  <td className="py-1.5 px-2 text-slate-600">{r.v.students || '—'}</td>
                  <td className="py-1.5 px-2 text-slate-600">{r.v.flow?.reason ? t(`branchVisits.flow.reasons.${r.v.flow.reason}`) : '—'}{r.v.walkIn && <span className="text-indigo-600"> · {t('newVisitsReport.walkIn')}</span>}</td>
                  <td className="py-1.5 px-2 text-slate-600">{r.v.arrivedByName || '—'}</td>
                  <td className="py-1.5 px-2 text-slate-600">{r.metBy || '—'}</td>
                  <td className={`py-1.5 px-2 ${r.wait > 30 ? 'text-rose-600 font-medium' : 'text-slate-600'}`}>{r.wait == null ? '—' : mins(r.wait)}</td>
                  <td className="py-1.5 px-2 text-slate-600">{t(`newVisitsReport.state.${r.state}`)}</td>
                  <td className="py-1.5 px-2 text-slate-600">{stars(r.rating)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
