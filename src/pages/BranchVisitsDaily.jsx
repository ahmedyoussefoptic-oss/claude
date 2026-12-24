import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { Loader2, Printer, DoorOpen, AlertTriangle, Trophy, Star, CalendarClock, UserPlus, Users, CheckCircle2, XCircle, Hourglass, ConciergeBell } from 'lucide-react';
import { functions } from '../config/firebase';
import PublicHeader from '../components/common/PublicHeader';

const card = 'w-full max-w-5xl bg-white p-4 md:p-5 rounded-2xl shadow-sm border border-slate-200 print:shadow-none print:break-inside-avoid';
const th = 'px-2 py-1.5 text-start font-medium text-slate-600 bg-slate-50 border-b border-slate-200 whitespace-nowrap';
const td = 'px-2 py-1.5 border-b border-slate-100 align-top';

// Gold, silver, bronze, then the school's blue.
const RANK_STYLE = ['bg-amber-400 text-amber-950', 'bg-slate-300 text-slate-800', 'bg-orange-300 text-orange-950'];
const STATE_STYLE = {
  closed: 'bg-emerald-50 text-emerald-700', open: 'bg-amber-50 text-amber-800', notCame: 'bg-rose-50 text-rose-700',
  notMet: 'bg-violet-50 text-violet-700', later: 'bg-sky-50 text-sky-700',
};

const dayLabel = (day, lang) => {
  try { return new Date(`${day}T12:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch { return day; }
};
const shortDay = (day, lang) => {
  try { return new Date(`${day}T12:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' }); } catch { return day; }
};
const Time = ({ v }) => <span dir="ltr">{v || '—'}</span>;
const stars = (n) => (n == null ? '—' : <span className="whitespace-nowrap"><Star className="inline w-3.5 h-3.5 fill-amber-400 text-amber-400 -mt-0.5" /> <span dir="ltr">{n}</span></span>);

function Tile({ label, value, tone = 'text-slate-800', icon: Icon }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3 text-center">
      <p className={`text-2xl font-bold ${tone}`}>{Icon && <Icon className="inline w-4 h-4 -mt-1 me-1 opacity-70" />}{value}</p>
      <p className="text-xs text-slate-600 mt-0.5">{label}</p>
    </div>
  );
}

// The six figures of one kind of visit.
function Figures({ f, t, cur }) {
  return (
    <div className={`grid grid-cols-3 ${cur ? 'sm:grid-cols-7' : 'sm:grid-cols-6'} gap-2`}>
      <Tile label={t('visitsDaily.f.total')} value={f.total} tone="text-sky-700" />
      <Tile label={t('visitsDaily.f.came')} value={f.came} tone="text-emerald-700" />
      <Tile label={t('visitsDaily.f.notCame')} value={f.notCame} tone="text-rose-700" />
      <Tile label={t('visitsDaily.f.closed')} value={f.closed} tone="text-emerald-700" />
      <Tile label={t('visitsDaily.f.open')} value={f.open} tone="text-amber-700" />
      {cur && <Tile label={t('visitsDaily.f.notMet')} value={f.notMet} tone="text-violet-700" />}
      <Tile label={t('visitsDaily.f.later')} value={f.later} tone="text-sky-700" />
    </div>
  );
}

function Visits({ list, total, t, lang, weekly }) {
  if (!list.length) return <p className="text-sm text-slate-400">{t(weekly ? 'visitsDaily.week.none' : 'visitsDaily.noneToday')}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr><th className={th}>{t('visitsDaily.col.time')}</th><th className={th}>{t('visitsDaily.col.parent')}</th><th className={th}>{t('visitsDaily.col.students')}</th><th className={th}>{t('visitsDaily.col.state')}</th><th className={th}>{t('visitsDaily.col.detail')}</th><th className={th}>{t('visitsDaily.col.wait')}</th><th className={th}>{t('visitsDaily.col.rating')}</th></tr></thead>
        <tbody>{list.map((v, i) => (
          <tr key={i}>
            <td className={`${td} whitespace-nowrap`}>{weekly && v.day && <span className="text-xs text-slate-500">{shortDay(v.day, lang)} </span>}<Time v={v.time} />{v.queueNo ? <span className="ms-1 px-1.5 rounded bg-slate-100 text-xs" title={t('visitsDaily.queue')}>#{v.queueNo}</span> : null}</td>
            <td className={`${td} font-medium`}>{v.name || '—'}</td>
            <td className={td}>{v.students || '—'}</td>
            <td className={td}><span className={`px-2 py-0.5 rounded-full text-xs whitespace-nowrap ${STATE_STYLE[v.state] || 'bg-slate-100 text-slate-700'}`}>{t(`visitsDaily.state.${v.state}`)}</span>{v.walkIn && v.state !== 'notCame' && <span className="ms-1 text-xs text-slate-500">{t('visitsDaily.walkIn')}</span>}</td>
            <td className={`${td} text-xs text-slate-600`}>{[v.purpose, v.recv && t('visitsDaily.recvBy', { name: v.recv }), v.metBy && t('visitsDaily.metBy', { name: v.metBy })].filter(Boolean).join(' — ') || '—'}</td>
            <td className={td}>{v.wait == null ? '—' : t('visitsDaily.minutes', { n: v.wait })}</td>
            <td className={td}>{stars(v.rating)}</td>
          </tr>
        ))}</tbody>
      </table>
      {total > list.length && <p className="text-xs text-slate-500 mt-2">{t('visitsDaily.more', { shown: list.length, total })}</p>}
    </div>
  );
}

function Mini({ title, rows, total, t, lang, withDay }) {
  return (
    <div>
      <p className="text-sm font-medium text-slate-700 mb-1">{title} <span className="px-1.5 rounded-full bg-slate-100 text-xs text-slate-700">{total}</span></p>
      {rows.length ? (
        <ul className="text-sm divide-y divide-slate-100 border border-slate-100 rounded-lg">
          {rows.map((x, i) => (
            <li key={i} className="px-2.5 py-1.5 flex flex-wrap items-center gap-x-2">
              <span className="text-xs text-slate-500 whitespace-nowrap">{withDay && <>{shortDay(x.day, lang)} </>}<Time v={x.time} /></span>
              <span className={`text-[11px] px-1.5 rounded ${x.kind === 'NEW' ? 'bg-teal-50 text-teal-700' : 'bg-indigo-50 text-indigo-700'}`}>{t(`visitsDaily.kind.${x.kind}`)}</span>
              <span className="font-medium">{x.name || '—'}</span>
              {x.students && <span className="text-slate-500">— {x.students}</span>}
              {x.pending && <span className="text-[11px] px-1.5 rounded bg-amber-50 text-amber-800">{t('visitsDaily.pending')}</span>}
              {x.queueNo ? <span className="text-xs px-1.5 rounded bg-slate-100">#{x.queueNo}</span> : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-400">{t('visitsDaily.noneHere')}</p>}
      {total > rows.length && <p className="text-xs text-slate-500 mt-1">{t('visitsDaily.more', { shown: rows.length, total })}</p>}
    </div>
  );
}

// ▲/▼ against last week (green = better).
function Change({ cur, prev, better = 'up' }) {
  if (cur == null || prev == null) return <span className="text-slate-400">—</span>;
  const d = Math.round((cur - prev) * 10) / 10;
  if (!d) return <span className="text-slate-500">=</span>;
  const good = better === 'up' ? d > 0 : d < 0;
  return <span className={`font-semibold whitespace-nowrap ${better === 'none' ? 'text-slate-500' : good ? 'text-emerald-600' : 'text-rose-600'}`}>{d > 0 ? '▲' : '▼'} <span dir="ltr">{Math.abs(d)}</span></span>;
}

// The weekly report's extra parts: the week against the one before, the branches
// side by side, and the days of the week.
function WeekCompare({ r, t, lang }) {
  const N = r.totals.new;
  const C = r.totals.cur;
  const pN = r.prev?.totals?.new || {};
  const pC = r.prev?.totals?.cur || {};
  const rows = [
    [t('visitsDaily.week.m.newTotal'), N.total, pN.total, 'up'], [t('visitsDaily.week.m.newCame'), N.came, pN.came, 'up'],
    [t('visitsDaily.week.m.newNotCame'), N.notCame, pN.notCame, 'down'], [t('visitsDaily.week.m.newClosed'), N.closed, pN.closed, 'up'],
    [t('visitsDaily.week.m.curTotal'), C.total, pC.total, ''], [t('visitsDaily.week.m.curCame'), C.came, pC.came, ''],
    [t('visitsDaily.week.m.curNotCame'), C.notCame, pC.notCame, 'down'], [t('visitsDaily.week.m.curClosed'), C.closed, pC.closed, 'up'],
    [t('visitsDaily.week.m.rating'), r.totals.rating.avg, r.prev?.totals?.rating?.avg, 'up'],
  ];
  const busy = r.branches.filter((b) => b.new.total || b.cur.total || b.prev?.newTotal || b.prev?.curTotal);
  return (
    <>
      <section className={card}>
        <h2 className="font-bold text-slate-900 mb-1">{t('visitsDaily.week.vsPrev')}</h2>
        <p className="text-xs text-slate-500 mb-3">{t('visitsDaily.week.prevPeriod', { from: shortDay(r.prev.period.from, lang), to: shortDay(r.prev.period.to, lang) })}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className={th}>{t('visitsDaily.week.metric')}</th><th className={th}>{t('visitsDaily.week.thisWeek')}</th><th className={th}>{t('visitsDaily.week.lastWeek')}</th><th className={th}>{t('visitsDaily.week.change')}</th></tr></thead>
            <tbody>{rows.map(([k, a, b, better]) => <tr key={k}><td className={td}>{k}</td><td className={`${td} font-bold`}>{a ?? '—'}</td><td className={td}>{b ?? '—'}</td><td className={td}>{better ? <Change cur={a} prev={b} better={better} /> : <Change cur={a} prev={b} better="none" />}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className={card}>
        <h2 className="font-bold text-slate-900 mb-3">{t('visitsDaily.week.branches')}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>{['branch', 'newTotal', 'newCame', 'newNotCame', 'newClosed', 'registered', 'curCame', 'curNotCame', 'score', 'rating'].map((k) => <th key={k} className={th}>{t(`visitsDaily.week.col.${k}`)}</th>)}</tr></thead>
            <tbody>{busy.map((b) => {
              const reg = (r.visited?.rows || []).filter((x) => x.branch === b.branch && x.registered === 'YES').length;
              return (
                <tr key={b.branch}>
                  <td className={`${td} font-bold whitespace-nowrap`}>{b.branchName}</td>
                  <td className={td}>{b.new.total} <Change cur={b.new.total} prev={b.prev?.newTotal} /></td>
                  <td className={td}>{b.new.came} <Change cur={b.new.came} prev={b.prev?.newCame} /></td>
                  <td className={td}>{b.new.notCame} <Change cur={b.new.notCame} prev={b.prev?.newNotCame} better="down" /></td>
                  <td className={td}>{b.new.closed}</td>
                  <td className={td}>{reg}</td>
                  <td className={td}>{b.cur.came} <Change cur={b.cur.came} prev={b.prev?.curCame} better="none" /></td>
                  <td className={td}>{b.cur.notCame}</td>
                  <td className={td}>{b.perf.score == null ? '—' : <><span dir="ltr">{b.perf.score}%</span> <Change cur={b.perf.score} prev={b.prev?.score} /></>}</td>
                  <td className={td}>{stars(b.rate.weekAvg)}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </section>
      <section className={card}>
        <h2 className="font-bold text-slate-900 mb-1">{t('visitsDaily.week.byDay')}</h2>
        <p className="text-xs text-slate-500 mb-3">{t('visitsDaily.week.byDayHint')}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className={th}>{t('visitsDaily.col.branch')}</th>{r.days.map((d) => <th key={d} className={th}>{shortDay(d, lang)}</th>)}</tr></thead>
            <tbody>{busy.map((b) => (
              <tr key={b.branch}>
                <td className={`${td} font-bold whitespace-nowrap`}>{b.branchName}</td>
                {r.days.map((d) => { const x = b.byDay?.[d]; return <td key={d} className={`${td} whitespace-nowrap`}>{x ? <><span className="text-teal-700 font-semibold">{x.newCame}</span><span className="text-slate-400"> / </span><span className="text-indigo-700 font-semibold">{x.curCame}</span>{x.newNotCame + x.curNotCame > 0 && <span className="text-rose-600 text-xs"> ({x.newNotCame + x.curNotCame}✕)</span>}</> : <span className="text-slate-300">—</span>}</td>; })}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>
    </>
  );
}

// «/visits-report/:token» — every branch's visits of the day, sent on WhatsApp at
// 15:00 from Saturday to Thursday to the accounts picked in Settings. Read-only;
// the link expires after two weeks. Parent and student names, no phones or IDs.
export default function BranchVisitsDaily() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { token } = useParams();
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => { if (r?.weekly) document.title = t('visitsDaily.week.title'); }, [r, t]);
  useEffect(() => {
    httpsCallable(functions, 'visitsReport')({ token }).then((x) => setR(x.data)).catch((err) => setError(err.message));
  }, [token]);

  if (error) return <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6"><p className="bg-white border border-rose-200 text-rose-700 rounded-2xl p-6 text-center max-w-md flex items-center gap-2"><AlertTriangle className="w-5 h-5 shrink-0" />{error}</p></div>;
  if (!r) return <div className="min-h-screen bg-slate-50 flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;

  const TN = r.totals.new;
  const TC = r.totals.cur;
  const sum = (k) => TN[k] + TC[k];
  const best = r.ranking[0];

  return (
    <div className="relative min-h-screen bg-slate-50 flex flex-col">
      <div className="print:hidden"><PublicHeader width="max-w-5xl" title={t(r.weekly ? 'visitsDaily.week.title' : 'visitsDaily.title')} icon={DoorOpen} /></div>
      <main className="relative z-10 flex-1 flex flex-col items-center p-3 md:p-6 gap-4">
        <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">{t(r.weekly ? 'visitsDaily.week.title' : 'visitsDaily.title')}</h1>
            <p className="text-sm text-slate-600 mt-1">{r.weekly ? t('visitsDaily.week.period', { from: dayLabel(r.period.from, lang), to: dayLabel(r.period.to, lang) }) : dayLabel(r.day, lang)}{r.preview ? ` · ${t('visitsDaily.preview')}` : ''}</p>
          </div>
          <button type="button" onClick={() => window.print()} className="print:hidden px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"><Printer className="w-4 h-4" />{t('visitsDaily.print')}</button>
        </div>

        <div className="w-full max-w-5xl grid grid-cols-2 sm:grid-cols-6 gap-2">
          <Tile label={t('visitsDaily.f.total')} value={sum('total')} tone="text-sky-700" icon={DoorOpen} />
          <Tile label={t('visitsDaily.f.came')} value={sum('came')} tone="text-emerald-700" icon={CheckCircle2} />
          <Tile label={t('visitsDaily.f.notCame')} value={sum('notCame')} tone="text-rose-700" icon={XCircle} />
          <Tile label={t('visitsDaily.f.closed')} value={sum('closed')} tone="text-emerald-700" />
          <Tile label={t('visitsDaily.f.open')} value={sum('open')} tone="text-amber-700" icon={Hourglass} />
          <Tile label={t('visitsDaily.f.upcoming', { n: r.aheadDays })} value={r.totals.upcoming} tone="text-indigo-700" icon={CalendarClock} />
        </div>

        {r.weekly && <WeekCompare r={r} t={t} lang={lang} />}

        <section className="w-full max-w-5xl rounded-2xl border-2 border-amber-300 bg-gradient-to-b from-amber-50 to-white p-4 md:p-5 print:break-inside-avoid [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
          <div className="flex flex-col items-center text-center">
            <span className="w-14 h-14 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-white flex items-center justify-center ring-4 ring-amber-100 shadow-md"><Trophy className="w-8 h-8" /></span>
            <h2 className="mt-2 text-xl font-extrabold text-amber-800">{t('visitsDaily.rank.title')}</h2>
            <p className="text-sm text-slate-600 max-w-2xl">{t('visitsDaily.rank.subtitle', { n: r.window.days })}</p>
          </div>
          {r.ranking.length ? (
            <>
              {best && <p className="text-center text-sm font-bold text-amber-900 mt-3">{t('visitsDaily.rank.best', { name: best.branchName, score: best.score })}</p>}
              <div className="overflow-x-auto mt-3">
                <table className="w-full text-sm bg-white rounded-xl">
                  <thead><tr><th className={th}>#</th><th className={th}>{t('visitsDaily.col.branch')}</th><th className={th}>{t('visitsDaily.rank.score')}</th><th className={th}>{t('visitsDaily.rank.closeRate')}</th><th className={th}>{t('visitsDaily.rank.wait')}</th><th className={th}>{t('visitsDaily.rank.rating')}</th><th className={th}>{t('visitsDaily.rank.arrived')}</th></tr></thead>
                  <tbody>{r.ranking.map((x) => (
                    <tr key={x.branch}>
                      <td className={td}><span className={`w-7 h-7 rounded-full inline-flex items-center justify-center font-extrabold text-sm ${RANK_STYLE[x.rank - 1] || 'bg-sky-100 text-sky-800'}`}>{x.rank}</span></td>
                      <td className={`${td} font-bold`}>{x.branchName}</td>
                      <td className={td}>
                        <div className="flex items-center gap-2 min-w-[8rem]"><div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full ${x.score >= 75 ? 'bg-emerald-500' : x.score >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${x.score}%` }} /></div><span className="font-bold" dir="ltr">{x.score}%</span></div>
                      </td>
                      <td className={td}>{x.closeRate == null ? '—' : <span dir="ltr">{x.closeRate}%</span>} <span className="text-xs text-slate-500">({x.closed}/{x.arrived})</span></td>
                      <td className={td}>{x.waitAvg == null ? '—' : t('visitsDaily.minutes', { n: x.waitAvg })}</td>
                      <td className={td}>{stars(x.ratingAvg)}{x.ratingN ? <span className="text-xs text-slate-500"> ({x.ratingN})</span> : null}</td>
                      <td className={td}>{x.arrived}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </>
          ) : <p className="text-sm text-slate-500 text-center mt-3">{t('visitsDaily.rank.none')}</p>}
          <p className="text-xs text-slate-500 text-center mt-3">{t('visitsDaily.rank.how')}</p>
        </section>

        <section className={card}>
          <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-3"><Star className="w-5 h-5 text-amber-500" />{t('visitsDaily.rating.title')}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Tile label={t('visitsDaily.rating.avg', { n: r.window.days })} value={r.totals.rating.avg == null ? '—' : `${r.totals.rating.avg} / 5`} tone="text-amber-700" />
            <Tile label={t('visitsDaily.rating.count', { n: r.window.days })} value={r.totals.rating.n} tone="text-sky-700" />
            <Tile label={t(r.weekly ? 'visitsDaily.week.ratedWeek' : 'visitsDaily.rating.today')} value={r.totals.rating.todayN} tone="text-emerald-700" />
            <Tile label={t('visitsDaily.rating.low')} value={r.branches.reduce((n, b) => n + b.rate.weekLow, 0)} tone="text-rose-700" />
          </div>
          <p className="text-xs text-slate-500 mt-2">{t('visitsDaily.rating.note')}</p>
        </section>

        {r.branches.map((b) => {
          const quiet = !b.new.total && !b.cur.total && !b.unclosedN && !b.upcomingN;
          return (
            <section key={b.branch} className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="font-bold text-slate-900 text-lg">{b.branchName}</h2>
                <div className="flex items-center gap-3 text-sm text-slate-600">
                  {b.perf.score != null && <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold">{t('visitsDaily.rank.score')}: <span dir="ltr">{b.perf.score}%</span></span>}
                  <span>{t('visitsDaily.rating.week')}: {stars(b.rate.weekAvg)}{b.rate.weekN ? ` (${b.rate.weekN})` : ''}</span>
                </div>
              </div>
              {quiet ? <p className="text-sm text-slate-400">{t('visitsDaily.quiet')}</p> : (
                <div className="space-y-5">
                  {b.reception?.length > 0 && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                      <h3 className="text-sm font-bold text-slate-700 flex items-center gap-1.5 mb-2"><ConciergeBell className="w-4 h-4" />{t('visitsDaily.reception.title')}</h3>
                      <div className="flex flex-wrap gap-2">
                        {b.reception.map((x) => (
                          <span key={x.name} className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-700">
                            <span className="font-bold">{x.name}</span> — {t('visitsDaily.reception.count', { n: x.n })}
                            {x.new > 0 && x.cur > 0 && <span className="text-slate-500"> ({t('visitsDaily.reception.split', { a: x.new, b: x.cur })})</span>}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  <div>
                    <h3 className="text-sm font-bold text-teal-700 flex items-center gap-1.5 mb-2"><UserPlus className="w-4 h-4" />{t('visitsDaily.new')}</h3>
                    <Figures f={b.new} t={t} />
                    <div className="mt-3"><Visits list={b.new.rows} total={b.new.rowsN} t={t} lang={lang} weekly={r.weekly} /></div>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-indigo-700 flex items-center gap-1.5 mb-2"><Users className="w-4 h-4" />{t('visitsDaily.cur')}</h3>
                    <Figures f={b.cur} t={t} cur />
                    <div className="mt-3"><Visits list={b.cur.rows} total={b.cur.rowsN} t={t} lang={lang} weekly={r.weekly} /></div>
                  </div>
                  <div className="grid md:grid-cols-2 gap-4">
                    <Mini title={t('visitsDaily.unclosed', { n: r.window.days })} rows={b.unclosed} total={b.unclosedN} t={t} lang={lang} withDay />
                    <Mini title={t('visitsDaily.upcoming', { n: r.aheadDays })} rows={b.upcoming} total={b.upcomingN} t={t} lang={lang} withDay />
                  </div>
                </div>
              )}
            </section>
          );
        })}
        {r.visited && (
          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="font-bold text-slate-900 flex items-center gap-2"><UserPlus className="w-5 h-5 text-primary" />{t('visitsDaily.visited.title')} ({r.visited.total})</h2>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-medium">{t('visitsDaily.visited.registered')}: {r.visited.registered}</span>
                {r.visited.partial > 0 && <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 font-medium">{t('visitsDaily.visited.partial')}: {r.visited.partial}</span>}
                <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-medium">{t('visitsDaily.visited.notRegistered')}: {r.visited.notRegistered}</span>
                {(r.visited.tested > 0 || r.visited.notTested > 0) && <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-700 font-medium">{t('visitsDaily.visited.testSummary', { yes: r.visited.tested || 0, no: r.visited.notTested || 0 })}</span>}
              </div>
            </div>
            {r.visited.rows.length === 0 ? <p className="text-sm text-slate-400 py-3">{t('visitsDaily.visited.none')}</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr>{['branch', 'time', 'family', 'purpose', 'test', 'registered', 'result'].map((k) => <th key={k} className={th}>{t(`visitsDaily.visited.col.${k}`)}</th>)}</tr></thead>
                  <tbody>
                    {r.visited.rows.map((x, i) => (
                      <tr key={i} className="print:break-inside-avoid">
                        <td className={`${td} whitespace-nowrap`}>{x.branchName}</td>
                        <td className={`${td} whitespace-nowrap`}>{r.weekly && x.day && <span className="text-xs text-slate-500">{shortDay(x.day, lang)} </span>}<Time v={x.time} /></td>
                        <td className={td}><p className="font-medium text-slate-800">{x.name || '—'}</p>{x.students && <p className="text-xs text-slate-500">{x.students}</p>}</td>
                        <td className={td}>{x.purpose || '—'}{x.recv && <p className="text-xs text-slate-500">{t('visitsDaily.recvBy', { name: x.recv })}</p>}{x.metBy && <p className="text-xs text-slate-500">{x.metBy}</p>}</td>
                        <td className={td}>{x.tested ? <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap ${x.tested === 'YES' ? 'bg-teal-50 text-teal-700' : 'bg-slate-100 text-slate-600'}`}>{t(`visitsDaily.visited.test.${x.tested}`)}</span> : <span className="text-slate-400">—</span>}</td>
                        <td className={td}>
                          <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap ${x.registered === 'YES' ? 'bg-emerald-50 text-emerald-700' : x.registered === 'PART' ? 'bg-sky-50 text-sky-700' : 'bg-rose-50 text-rose-700'}`}>{t(`visitsDaily.visited.reg.${x.registered}`)}</span>
                          {x.status && <p className="text-xs text-slate-500 mt-0.5">{x.status}</p>}
                          {x.interest && <p className="text-xs text-slate-500">{t('visitsDaily.visited.interest')}: {x.interest}</p>}
                        </td>
                        <td className={`${td} text-xs text-slate-700 min-w-[14rem]`}>
                          {x.state === 'open' && <p className="text-amber-700 font-medium">{t('visitsDaily.visited.openMeeting')}</p>}
                          {x.result ? x.result.split(' | ').map((line, j) => <p key={j}>{line}</p>) : (x.state === 'open' ? null : <span className="text-slate-400">—</span>)}
                          {x.rating != null && <p className="mt-0.5">{t('visitsDaily.visited.rating')}: {stars(x.rating)}</p>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {r.visited.total > r.visited.rows.length && <p className="text-xs text-slate-400 mt-2">{t('visitsDaily.visited.cut', { n: r.visited.total - r.visited.rows.length })}</p>}
              </div>
            )}
          </section>
        )}
        <p className="text-xs text-slate-400 pb-4">{r.school}</p>
      </main>
    </div>
  );
}
