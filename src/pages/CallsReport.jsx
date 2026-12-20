import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { Loader2, Printer, PhoneCall, PhoneIncoming, AlertTriangle, Users, Megaphone, Building2, UserX, UserPlus } from 'lucide-react';
import { functions } from '../config/firebase';
import PublicHeader from '../components/common/PublicHeader';

const card = 'w-full max-w-5xl bg-white p-4 md:p-5 rounded-2xl shadow-sm border border-slate-200 print:shadow-none print:break-inside-avoid';
const th = 'px-2 py-1.5 text-start font-medium text-slate-600 bg-slate-50 border-b border-slate-200 whitespace-nowrap';
const td = 'px-2 py-1.5 border-b border-slate-100 align-top';

const dayLabel = (day, lang) => {
  try { return new Date(`${day}T12:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch { return day; }
};

const mmss = (sec) => (sec == null ? '—' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
function AnTable({ title, head, rows }) {
  if (!rows.length) return null;
  return (
    <div>
      <p className="text-sm font-medium text-slate-700 mb-1">{title}</p>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{head.map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}>{row.map((v, j) => <td key={j} className={`${td} ${j === 0 ? 'font-medium' : ''}`}>{v}</td>)}</tr>)}</tbody></table></div>
    </div>
  );
}

function Section({ icon: Icon, title, count, tone = 'text-primary', children }) {
  return (
    <section className={card}>
      <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-3"><Icon className={`w-5 h-5 ${tone}`} />{title}{count != null && <span className="ms-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs">{count}</span>}</h2>
      {children}
    </section>
  );
}

// «/calls-report/:token» — the call centre's end-of-day report (sent on
// WhatsApp at 15:00 on school days to the accounts picked in Settings).
// Read-only counts; the link expires after two weeks. No parent names,
// phones or IDs are kept in it.
export default function CallsReport() {
  const { t, i18n } = useTranslation();
  const { token } = useParams();
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    httpsCallable(functions, 'callsReport')({ token }).then((x) => setR(x.data)).catch((err) => setError(err.message));
  }, [token]);

  if (error) return <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6"><p className="bg-white border border-rose-200 text-rose-700 rounded-2xl p-6 text-center max-w-md flex items-center gap-2"><AlertTriangle className="w-5 h-5" />{error}</p></div>;
  if (!r) return <div className="min-h-screen bg-slate-50 flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;

  const T = r.totals;
  const C = r.calls || {};
  const N = r.newCustomers; // reports made before this section have none
  const maxHour = Math.max(1, ...(C.hours || []).map((h) => h.inbound));
  const tiles = [
    [t('callsReport.tile.attempts'), T.attempts, 'text-sky-700'],
    [t('callsReport.tile.answered'), `${T.answered} (${T.rate}%)`, 'text-emerald-700'],
    [t('callsReport.tile.noAnswer'), T.noAnswer, 'text-amber-700'],
    [t('callsReport.tile.callback'), T.callback, 'text-violet-700'],
    [t('callsReport.tile.wrong'), T.wrong, 'text-rose-700'],
    [t('callsReport.tile.done'), T.done, 'text-emerald-700'],
    [t('callsReport.tile.whatsapp'), T.whatsapp, 'text-green-700'],
    [t('callsReport.tile.talk'), t('callsReport.minutes', { n: T.talkMin }), 'text-slate-700'],
    [t('callsReport.tile.pending'), T.pending, 'text-slate-700'],
    [t('callsReport.tile.dueToday'), T.dueToday, 'text-orange-700'],
    [t('callsReport.tile.late'), T.late, 'text-rose-700'],
    [t('callsReport.tile.unassigned'), T.unassigned, 'text-rose-700'],
  ];
  const num = (n, warn) => <span className={warn && n ? 'font-bold text-rose-700' : ''}>{n}</span>;

  return (
    <div className="relative min-h-screen bg-slate-50 flex flex-col">
      <div className="print:hidden"><PublicHeader width="max-w-5xl" title={t('callsReport.title')} icon={PhoneCall} /></div>
      <main className="relative z-10 flex-1 flex flex-col items-center p-3 md:p-6 gap-4">
        <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">{t('callsReport.title')}</h1>
            <p className="text-sm text-slate-600 mt-1">{dayLabel(r.day, i18n.language)}{r.preview ? ` · ${t('callsReport.preview')}` : ''}</p>
          </div>
          <button type="button" onClick={() => window.print()} className="print:hidden px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"><Printer className="w-4 h-4" />{t('callsReport.print')}</button>
        </div>

        <div className="w-full max-w-5xl grid grid-cols-2 sm:grid-cols-4 gap-2">
          {tiles.map(([label, n, tone]) => (
            <div key={label} className="bg-white rounded-xl border border-slate-200 p-3 text-center">
              <p className={`text-xl md:text-2xl font-bold ${tone}`}>{n}</p>
              <p className="text-xs text-slate-600 mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        {N && (
          <Section icon={UserPlus} title={t('callsReport.leads.title')} tone="text-teal-600">
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  [t('callsReport.leads.customers'), N.customers, 'text-teal-700', N.students],
                  [t('callsReport.tile.attempts'), N.attempts, 'text-sky-700'],
                  [t('callsReport.tile.answered'), N.answered, 'text-emerald-700'],
                  [t('callsReport.tile.noAnswer'), N.noAnswer, 'text-amber-700'],
                  [t('callsReport.leads.unlogged'), N.unlogged, 'text-rose-700'],
                  [t('callsReport.tile.whatsapp'), N.whatsapp, 'text-green-700'],
                  [t('callsReport.leads.newToday'), N.newToday, 'text-violet-700', N.newTodayStudents],
                  [t('callsReport.leads.waiting'), N.waiting, 'text-rose-700', N.waitingStudents],
                ].map(([label, n, tone, students]) => (
                  <div key={label} className="rounded-xl border border-slate-200 p-3 text-center"><p className={`text-xl font-bold ${tone}`}>{n}</p><p className="text-xs text-slate-600 mt-0.5">{label}</p>{students != null && <p className="text-[11px] text-slate-400">{t('callsReport.leads.students', { n: students })}</p>}</div>
                ))}
              </div>
              {[[t('callsReport.agent'), N.agents], [t('callsReport.branch'), N.branches]].map(([first, list]) => (
                <AnTable key={first} title={first} head={[first, t('callsReport.leads.customers'), t('callsReport.col.attempts'), t('callsReport.col.answered'), t('callsReport.col.noAnswer'), t('callsReport.leads.unlogged'), t('callsReport.col.whatsapp')]}
                  rows={list.map((x) => [x.name || '—', x.students != null ? `${x.customers} (${t('callsReport.leads.students', { n: x.students })})` : x.customers, x.attempts, x.answered, x.noAnswer, x.unlogged, x.whatsapp])} />
              ))}
              {!N.agents.length && <p className="text-sm text-slate-400">{t('callsReport.leads.none')}</p>}
              <p className="text-xs text-slate-500">{t('callsReport.leads.note')}</p>
            </div>
          </Section>
        )}

        <Section icon={PhoneIncoming} title={t('callsReport.an.title')} tone="text-sky-600">
          {r.calls?.available ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  [t('callsReport.an.inbound'), C.inbound, 'text-sky-700'],
                  [t('callsReport.an.answered'), `${C.answered} (${C.rate}%)`, 'text-emerald-700'],
                  [t('callsReport.an.missed'), C.missed, 'text-rose-700'],
                  [t('callsReport.an.notReturned'), C.notReturned, 'text-rose-700'],
                  [t('callsReport.an.outbound'), C.outbound, 'text-violet-700'],
                  [t('callsReport.an.wait'), mmss(C.wait), 'text-slate-700'],
                  [t('callsReport.an.talk'), mmss(C.talk), 'text-slate-700'],
                  [t('callsReport.an.peak'), C.peakHour != null ? `${C.peakHour}:00` : '—', 'text-amber-700'],
                ].map(([label, n, tone]) => (
                  <div key={label} className="rounded-xl border border-slate-200 p-3 text-center"><p className={`text-xl font-bold ${tone}`}>{n}</p><p className="text-xs text-slate-600 mt-0.5">{label}</p></div>
                ))}
              </div>
              {C.repeat > 0 && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg p-2">{t('callsReport.an.repeat', { n: C.repeat })}</p>}
              {C.hours.length > 0 && (
                <div>
                  <p className="text-sm font-medium text-slate-700 mb-1">{t('callsReport.an.hours')}</p>
                  <div className="flex items-end gap-1 h-24">
                    {C.hours.map((h) => (
                      <div key={h.hour} className="flex-1 flex flex-col items-center justify-end h-full" title={`${h.hour}:00 — ${h.inbound} (${t('callsReport.an.missed')}: ${h.missed})`}>
                        <div className="w-full flex flex-col justify-end" style={{ height: `${(h.inbound / maxHour) * 100}%` }}><div className="bg-rose-400" style={{ height: `${h.inbound ? (h.missed / h.inbound) * 100 : 0}%` }} /><div className="bg-sky-500 flex-1" /></div>
                        <span className="text-[10px] text-slate-500 mt-0.5">{h.hour}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <AnTable title={t('callsReport.an.trend')} head={[t('callsReport.an.day'), t('callsReport.an.inbound'), t('callsReport.an.answered'), t('callsReport.an.rate'), t('callsReport.an.missed'), t('callsReport.an.outbound')]}
                rows={C.trend.map((x) => [x.day, x.inbound, x.answered, x.inbound ? `${x.rate}%` : '—', x.missed, x.outbound])} />
              <AnTable title={t('callsReport.branches')} head={[t('callsReport.branch'), t('callsReport.an.inbound'), t('callsReport.an.answered'), t('callsReport.an.rate'), t('callsReport.an.missed'), t('callsReport.an.notReturned'), t('callsReport.an.outbound'), t('callsReport.an.wait')]}
                rows={C.branches.map((x) => [x.name, x.inbound, x.answered, x.inbound ? `${x.rate}%` : '—', x.missed, x.notReturned, x.outbound, mmss(x.wait)])} />
              <AnTable title={t('callsReport.an.agents')} head={[t('callsReport.agent'), t('callsReport.an.answeredCalls'), t('callsReport.an.outbound'), t('callsReport.an.talk')]}
                rows={C.agents.map((x) => [x.name, x.answered, x.outbound, mmss(x.talk)])} />
              <AnTable title={t('callsReport.an.queues')} head={[t('callsReport.an.queue'), t('callsReport.an.inbound'), t('callsReport.an.answered'), t('callsReport.an.rate'), t('callsReport.an.missed'), t('callsReport.an.wait'), t('callsReport.an.talk')]}
                rows={C.queues.map((x) => [x.name, x.inbound, x.answered, x.inbound ? `${x.rate}%` : '—', x.missed, mmss(x.wait), mmss(x.talk)])} />
              {(C.untimed > 0 || !C.connected) && <p className="text-xs text-slate-500">{!C.connected ? t('callsReport.an.webhookNote') : ''} {C.untimed > 0 ? t('callsReport.an.untimed', { n: C.untimed }) : ''}</p>}
            </div>
          ) : <p className="text-sm text-slate-400">{t('callsReport.an.none')}</p>}
        </Section>

        <Section icon={Users} title={t('callsReport.agents')} count={r.agents.length}>
          {r.agents.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr><th className={th}>{t('callsReport.agent')}</th><th className={th}>{t('callsReport.col.attempts')}</th><th className={th}>{t('callsReport.col.answered')}</th><th className={th}>{t('callsReport.col.rate')}</th><th className={th}>{t('callsReport.col.noAnswer')}</th><th className={th}>{t('callsReport.col.done')}</th><th className={th}>{t('callsReport.col.whatsapp')}</th><th className={th}>{t('callsReport.col.talk')}</th><th className={th}>{t('callsReport.col.pending')}</th><th className={th}>{t('callsReport.col.dueToday')}</th><th className={th}>{t('callsReport.col.late')}</th></tr></thead>
                <tbody>{r.agents.map((a) => (
                  <tr key={a.id}><td className={`${td} font-medium`}>{a.name || '—'}</td><td className={td}>{a.attempts}</td><td className={td}>{a.answered}</td><td className={td}>{a.attempts ? `${a.rate}%` : '—'}</td><td className={td}>{a.noAnswer}</td><td className={td}>{a.done}</td><td className={td}>{a.whatsapp}</td><td className={td}>{a.talkMin || '—'}</td><td className={td}>{a.pending}</td><td className={td}>{a.dueToday}</td><td className={td}>{num(a.late, true)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="text-sm text-slate-400">{t('callsReport.none')}</p>}
        </Section>

        {r.idle.length > 0 && (
          <Section icon={UserX} title={t('callsReport.idle')} count={r.idle.length} tone="text-rose-600">
            <p className="text-xs text-slate-600 mb-2">{t('callsReport.idleHint')}</p>
            <ul className="flex flex-wrap gap-2 text-sm">{r.idle.map((a) => <li key={a.name} className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800">{a.name} <span className="text-xs text-rose-600">({t('callsReport.leftN', { n: a.pending })})</span></li>)}</ul>
          </Section>
        )}

        <Section icon={Megaphone} title={t('callsReport.campaigns')} count={r.campaigns.length} tone="text-indigo-600">
          {r.campaigns.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr><th className={th}>{t('callsReport.campaign')}</th><th className={th}>{t('callsReport.col.progress')}</th><th className={th}>{t('callsReport.col.total')}</th><th className={th}>{t('callsReport.col.pending')}</th><th className={th}>{t('callsReport.col.late')}</th><th className={th}>{t('callsReport.col.unassigned')}</th><th className={th}>{t('callsReport.col.attemptsToday')}</th><th className={th}>{t('callsReport.col.rate')}</th><th className={th}>{t('callsReport.col.daysLeft')}</th></tr></thead>
                <tbody>{r.campaigns.map((c) => (
                  <tr key={c.id}>
                    <td className={`${td} font-medium`}>{c.title || '—'}{!c.active && <span className="ms-1 text-xs text-slate-400">({t('callsReport.closed')})</span>}</td>
                    <td className={td}>{c.active ? (
                      <div className="flex items-center gap-2 min-w-[7rem]"><div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${c.donePct}%` }} /></div><span className="text-xs">{c.donePct}%</span></div>
                    ) : '—'}</td>
                    <td className={td}>{c.active ? c.total : '—'}</td><td className={td}>{c.active ? c.pending : '—'}</td><td className={td}>{c.active ? num(c.late, true) : '—'}</td><td className={td}>{c.active ? num(c.unassigned, true) : '—'}</td><td className={td}>{c.attempts}</td><td className={td}>{c.attempts ? `${c.rate}%` : '—'}</td>
                    <td className={td}>{c.active && c.daysLeft != null ? (c.daysLeft < 0 ? <span className="text-rose-700">{t('callsReport.overdue', { n: -c.daysLeft })}</span> : t('callsReport.days', { n: c.daysLeft })) : '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="text-sm text-slate-400">{t('callsReport.noCampaigns')}</p>}
        </Section>

        <Section icon={Building2} title={t('callsReport.branches')} count={r.branches.length} tone="text-emerald-600">
          {r.branches.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr><th className={th}>{t('callsReport.branch')}</th><th className={th}>{t('callsReport.col.attempts')}</th><th className={th}>{t('callsReport.col.answered')}</th><th className={th}>{t('callsReport.col.rate')}</th><th className={th}>{t('callsReport.col.done')}</th><th className={th}>{t('callsReport.col.pending')}</th><th className={th}>{t('callsReport.col.late')}</th></tr></thead>
                <tbody>{r.branches.map((b) => (
                  <tr key={b.id || 'x'}><td className={`${td} font-medium`}>{b.name}</td><td className={td}>{b.attempts}</td><td className={td}>{b.answered}</td><td className={td}>{b.attempts ? `${b.rate}%` : '—'}</td><td className={td}>{b.done}</td><td className={td}>{b.pending}</td><td className={td}>{num(b.late, true)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="text-sm text-slate-400">{t('callsReport.none')}</p>}
        </Section>
        <p className="text-xs text-slate-400 pb-4">{r.school}</p>
      </main>
    </div>
  );
}
