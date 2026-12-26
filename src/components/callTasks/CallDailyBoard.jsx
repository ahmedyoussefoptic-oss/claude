import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { format } from 'date-fns';
import { Loader2, FileDown, RefreshCw, AlertTriangle, CheckCircle2, ListChecks, Hourglass, PhoneCall, Clock } from 'lucide-react';
import { functions } from '../../config/firebase';
import { Tile, inputCls, btn } from '../platform/ui';
import PhoneLink from '../common/PhoneLink';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const hm = (ms) => (ms ? new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' }) : '—');

// «مهام اليوم»: today's call tasks for every agent in one table — what was due
// (left from earlier days included), what was done and attempted, what is still
// waiting and what is late — then the list of the waiting calls, the late first
// (callDailyBoard).
export default function CallDailyBoard() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState('late');
  const [agent, setAgent] = useState('');
  const [q, setQ] = useState('');

  const fetchBoard = useCallback(() => httpsCallable(functions, 'callDailyBoard')({})
    .then((r) => { setData(r.data); setError(null); })
    .catch((err) => setError(err.message)), []);
  useEffect(() => { fetchBoard(); }, [fetchBoard]);
  const load = () => { setBusy(true); fetchBoard().finally(() => setBusy(false)); };

  const agents = useMemo(() => data?.agents || [], [data]);
  const total = useMemo(() => Object.fromEntries(['total', 'dueToday', 'carried', 'waiting', 'doneToday', 'failedToday', 'attemptsToday', 'answeredToday', 'late', 'callbacksOverdue']
    .map((k) => [k, agents.reduce((n, a) => n + (a[k] || 0), 0)])), [agents]);
  const nameOf = (a) => (a.unassigned ? t('callTasks.daily.unassigned') : a.name || '—');

  const tasks = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data?.tasks || []).filter((x) => (show === 'all' || (show === 'late' ? x.late : show === 'overdue' ? x.overdue : !x.late))
      && (!agent || (agent === '_' ? !x.agentId : x.agentId === agent))
      && (!s || `${x.studentName} ${x.phone} ${x.campaign} ${x.agent}`.toLowerCase().includes(s)));
  }, [data, show, agent, q]);
  const lateN = (data?.tasks || []).filter((x) => x.late).length;

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const c = (k) => t(`callTasks.daily.col.${k}`);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(agents.map((a) => ({
      [c('agent')]: nameOf(a), [c('total')]: a.total, [c('dueToday')]: a.dueToday, [c('carried')]: a.carried, [c('done')]: a.doneToday, [c('failed')]: a.failedToday,
      [c('progress')]: `${pct(a.doneToday + a.failedToday, a.total)}%`, [c('attempts')]: a.attemptsToday, [c('answered')]: a.answeredToday, [c('waiting')]: a.waiting,
      [c('late')]: a.late, [c('oldest')]: a.oldestLateDays, [c('overdue')]: a.callbacksOverdue, [c('firstLast')]: `${hm(a.firstAt)} – ${hm(a.lastAt)}`,
    }))), t('callTasks.daily.sheetAgents').slice(0, 31));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((data?.tasks || []).map((x) => ({
      [c('agent')]: x.agentId ? x.agent : t('callTasks.daily.unassigned'), [c('student')]: x.studentName, [c('phone')]: x.phone, [c('campaign')]: x.campaign,
      [c('due')]: x.dueAt ? format(new Date(x.dueAt), 'yyyy-MM-dd HH:mm') : x.dueDay, [c('attemptsN')]: x.attempts,
      [c('state')]: x.late ? t('callTasks.daily.lateDays', { n: x.lateDays }) : x.overdue ? t('callTasks.daily.overdue') : t('callTasks.daily.onTime'),
    }))), t('callTasks.daily.sheetTasks').slice(0, 31));
    XLSX.writeFile(wb, `call-tasks-${data?.today || 'today'}.xlsx`);
  };

  const th = 'px-2 py-2 text-start font-medium whitespace-nowrap';
  const td = 'px-2 py-2 whitespace-nowrap tabular-nums';
  const chip = (k, n) => (
    <button key={k} type="button" onClick={() => setShow(k)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${show === k ? 'bg-primary text-white border-primary' : 'bg-white text-slate-600 border-slate-200 hover:border-primary/40'}`}>
      {t(`callTasks.daily.show.${k}`)} <span className="tabular-nums">({n})</span>
    </button>
  );

  if (error && !data) return <div className="bg-red-50 text-red-600 text-sm rounded-xl p-3">{error}</div>;
  if (!data) return <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-wrap items-center gap-3">
        <div>
          <h2 className="font-bold text-slate-900">{t('callTasks.daily.title')}</h2>
          <p className="text-xs text-slate-500 mt-0.5"><span dir="ltr">{data.today}</span> · {t('callTasks.daily.asOf')} <span dir="ltr">{hm(data.now)}</span> · {t('callTasks.daily.lateRule')}</p>
        </div>
        <div className="flex-1" />
        <button type="button" onClick={load} disabled={busy} className={btn.ghost}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}{t('callTasks.daily.refresh')}</button>
        <button type="button" onClick={exportExcel} className={btn.ghost}><FileDown className="w-4 h-4" />{t('platform.exportExcel')}</button>
      </div>
      {error && <div className="bg-red-50 text-red-600 text-sm rounded-xl p-3">{error}</div>}

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Tile label={t('callTasks.daily.col.total')} value={total.total} sub={t('callTasks.daily.totalSub', { today: total.dueToday, carried: total.carried })} icon={ListChecks} tone="text-slate-900" />
        <Tile label={t('callTasks.daily.col.done')} value={total.doneToday + total.failedToday} sub={`${pct(total.doneToday + total.failedToday, total.total)}%`} icon={CheckCircle2} tone="text-emerald-700" />
        <Tile label={t('callTasks.daily.col.attempts')} value={total.attemptsToday} sub={t('callTasks.daily.answeredSub', { n: total.answeredToday })} icon={PhoneCall} tone="text-sky-700" />
        <Tile label={t('callTasks.daily.col.waiting')} value={total.waiting} icon={Hourglass} tone="text-amber-700" />
        <Tile label={t('callTasks.daily.col.late')} value={total.late} icon={AlertTriangle} tone={total.late ? 'text-rose-700' : 'text-slate-900'} />
        <Tile label={t('callTasks.daily.col.overdue')} value={total.callbacksOverdue} icon={Clock} tone={total.callbacksOverdue ? 'text-rose-700' : 'text-slate-900'} />
      </div>

      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs">
            <tr>
              {['agent', 'total', 'dueToday', 'carried', 'done', 'progress', 'attempts', 'answered', 'waiting', 'late', 'oldest', 'overdue', 'firstLast'].map((k) => <th key={k} className={th}>{t(`callTasks.daily.col.${k}`)}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {agents.map((a) => {
              const fin = a.doneToday + a.failedToday;
              const p = pct(fin, a.total);
              return (
                <tr key={a.id || '_'} onClick={() => { setAgent(a.id || '_'); setShow(a.late ? 'late' : 'all'); }} className={`cursor-pointer hover:bg-slate-50 ${a.late ? 'bg-rose-50/40' : ''}`}>
                  <td className={`${td} font-medium ${a.unassigned ? 'text-amber-700' : 'text-slate-800'}`}>{nameOf(a)}</td>
                  <td className={`${td} font-bold`}>{a.total}</td>
                  <td className={td}>{a.dueToday}</td>
                  <td className={`${td} ${a.carried ? 'text-amber-700' : 'text-slate-400'}`}>{a.carried}</td>
                  <td className={`${td} text-emerald-700`}>{a.doneToday}{a.failedToday ? <span className="text-slate-400 text-xs"> +{a.failedToday}</span> : null}</td>
                  <td className={td}>
                    <div className="flex items-center gap-2 min-w-[7rem]"><div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full ${p >= 80 ? 'bg-emerald-500' : p >= 40 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${p}%` }} /></div><span className="text-xs" dir="ltr">{p}%</span></div>
                  </td>
                  <td className={td}>{a.attemptsToday}</td>
                  <td className={td}>{a.answeredToday}</td>
                  <td className={`${td} font-medium`}>{a.waiting}</td>
                  <td className={`${td} ${a.late ? 'text-rose-700 font-bold' : 'text-slate-400'}`}>{a.late}</td>
                  <td className={`${td} ${a.oldestLateDays ? 'text-rose-700' : 'text-slate-400'}`}>{a.oldestLateDays ? t('callTasks.daily.daysN', { n: a.oldestLateDays }) : '—'}</td>
                  <td className={`${td} ${a.callbacksOverdue ? 'text-rose-700 font-bold' : 'text-slate-400'}`}>{a.callbacksOverdue}</td>
                  <td className={`${td} text-xs text-slate-500`} dir="ltr">{a.firstAt ? `${hm(a.firstAt)} – ${hm(a.lastAt)}` : '—'}</td>
                </tr>
              );
            })}
            {agents.length > 0 && (
              <tr className="bg-slate-50 font-bold">
                <td className={td}>{t('callTasks.daily.totalRow')}</td>
                <td className={td}>{total.total}</td>
                <td className={td}>{total.dueToday}</td>
                <td className={td}>{total.carried}</td>
                <td className={td}>{total.doneToday}{total.failedToday ? <span className="text-slate-400 text-xs"> +{total.failedToday}</span> : null}</td>
                <td className={td} dir="ltr">{pct(total.doneToday + total.failedToday, total.total)}%</td>
                <td className={td}>{total.attemptsToday}</td>
                <td className={td}>{total.answeredToday}</td>
                <td className={td}>{total.waiting}</td>
                <td className={`${td} ${total.late ? 'text-rose-700' : ''}`}>{total.late}</td>
                <td className={td} />
                <td className={`${td} ${total.callbacksOverdue ? 'text-rose-700' : ''}`}>{total.callbacksOverdue}</td>
                <td className={td} />
              </tr>
            )}
          </tbody>
        </table>
        {!agents.length && <p className="text-sm text-slate-400 py-8 text-center">{t('callTasks.daily.empty')}</p>}
        <p className="text-[11px] text-slate-400 px-3 py-2">{t('callTasks.daily.hint')}</p>
      </section>

      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-bold text-slate-900 me-2">{t('callTasks.daily.listTitle')}</h3>
          {chip('late', lateN)}
          {chip('overdue', (data.tasks || []).filter((x) => x.overdue).length)}
          {chip('onTime', (data.tasks || []).length - lateN)}
          {chip('all', (data.tasks || []).length)}
          <div className="flex-1" />
          <select value={agent} onChange={(e) => setAgent(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="">{t('callTasks.daily.allAgents')}</option>
            {agents.map((a) => <option key={a.id || '_'} value={a.id || '_'}>{nameOf(a)}</option>)}
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('callTasks.daily.search')} className={`${inputCls} w-56`} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-slate-500 text-xs border-b border-slate-100">
              <tr>{['agent', 'student', 'phone', 'campaign', 'due', 'attemptsN', 'lastAttempt', 'state'].map((k) => <th key={k} className={th}>{t(`callTasks.daily.col.${k}`)}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {tasks.slice(0, 500).map((x) => (
                <tr key={x.id} className={x.late ? 'bg-rose-50/30' : ''}>
                  <td className={`${td} ${x.agentId ? 'text-slate-700' : 'text-amber-700'}`}>{x.agentId ? x.agent : t('callTasks.daily.unassigned')}</td>
                  <td className="px-2 py-2 text-slate-800">{x.studentName || '—'}</td>
                  <td className={td}><PhoneLink phone={x.phone} numberClassName="text-primary font-medium" /></td>
                  <td className="px-2 py-2 text-xs text-slate-600">{x.campaign || '—'}</td>
                  <td className={`${td} text-xs`} dir="ltr">{x.dueAt ? format(new Date(x.dueAt), 'yyyy-MM-dd HH:mm') : x.dueDay}</td>
                  <td className={td}>{x.attempts}</td>
                  <td className={`${td} text-xs text-slate-500`} dir="ltr">{x.lastAttemptAt ? format(new Date(x.lastAttemptAt), 'MM-dd HH:mm') : '—'}</td>
                  <td className={td}>
                    {x.late ? <span className="px-2 py-0.5 rounded-lg text-[11px] font-medium bg-rose-100 text-rose-700">{t('callTasks.daily.lateDays', { n: x.lateDays })}</span>
                      : x.overdue ? <span className="px-2 py-0.5 rounded-lg text-[11px] font-medium bg-amber-100 text-amber-800">{t('callTasks.daily.overdue')}</span>
                        : <span className="px-2 py-0.5 rounded-lg text-[11px] bg-emerald-50 text-emerald-700">{t('callTasks.daily.onTime')}</span>}
                    {x.late && x.overdue && <span className="ms-1 px-2 py-0.5 rounded-lg text-[11px] font-medium bg-amber-100 text-amber-800">{t('callTasks.daily.overdue')}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!tasks.length && <p className="text-sm text-slate-400 py-6 text-center">{t('callTasks.daily.noTasks')}</p>}
          {tasks.length > 500 && <p className="text-xs text-slate-400 mt-2">{t('callTasks.daily.more', { shown: 500, total: tasks.length })}</p>}
          {data.tasksN > (data.tasks || []).length && <p className="text-xs text-slate-400 mt-1">{t('callTasks.daily.cut', { n: data.tasksN })}</p>}
        </div>
      </section>
    </div>
  );
}
