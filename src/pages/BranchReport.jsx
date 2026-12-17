import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { Loader2, Printer, ClipboardList, AlertTriangle, CalendarClock, DoorOpen, Bus, BookOpen, Wrench, MessageSquareWarning, Monitor, Award, Star, AlertOctagon } from 'lucide-react';
import { functions } from '../config/firebase';
import PublicHeader from '../components/common/PublicHeader';

const card = 'w-full max-w-4xl bg-white p-4 md:p-5 rounded-2xl shadow-sm border border-slate-200 print:shadow-none print:break-inside-avoid';
const th = 'px-2 py-1.5 text-start font-medium text-slate-600 bg-slate-50 border-b border-slate-200 whitespace-nowrap';
const td = 'px-2 py-1.5 border-b border-slate-100 align-top';

// Gold, silver, bronze, then the school's blue.
const RANK_STYLE = ['bg-amber-400 text-amber-950', 'bg-slate-300 text-slate-800', 'bg-orange-300 text-orange-950', 'bg-sky-100 text-sky-800', 'bg-sky-100 text-sky-800'];

// «وسام التميّز» — the branch's five who solved the most feedback.
function Stars({ list, days, t }) {
  return (
    <section className="w-full max-w-4xl rounded-2xl border-2 border-amber-300 bg-gradient-to-b from-amber-50 to-white p-4 md:p-5 print:break-inside-avoid [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
      <div className="flex flex-col items-center text-center">
        <span className="w-16 h-16 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-white flex items-center justify-center ring-4 ring-amber-100 shadow-md"><Award className="w-9 h-9" /></span>
        <h2 className="mt-2 text-xl font-extrabold text-amber-800 flex items-center gap-1.5"><Star className="w-4 h-4 fill-amber-400 text-amber-400" />{t('branchReport.stars.title')}<Star className="w-4 h-4 fill-amber-400 text-amber-400" /></h2>
        <p className="text-sm text-slate-600">{t('branchReport.stars.subtitle', { n: days })}</p>
      </div>
      <ol className="mt-4 space-y-2">
        {list.map((p, i) => (
          <li key={`${p.name}-${i}`} className={`flex items-center gap-3 rounded-xl border p-3 bg-white ${i === 0 ? 'border-amber-300 shadow-sm' : 'border-slate-100'}`}>
            <span className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center font-extrabold ${RANK_STYLE[i]}`}>{i + 1}</span>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-slate-900">{p.name}</p>
              {p.title && <p className="text-xs text-slate-500">{p.title}</p>}
            </div>
            <div className="text-end shrink-0">
              <p className="text-sm font-bold text-emerald-700">{t('branchReport.stars.solved', { n: p.solved })}</p>
              <p className="text-xs text-slate-500">{t('branchReport.stars.onTime', { n: p.onTime })}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-sm font-medium text-amber-800 text-center mt-3">{t('branchReport.stars.thanks')}</p>
    </section>
  );
}

const dayLabel = (day, lang) => {
  try { return new Date(`${day}T12:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch { return day; }
};

function Section({ icon: Icon, title, count, tone = 'text-primary', children }) {
  return (
    <section className={card}>
      <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-3"><Icon className={`w-5 h-5 ${tone}`} />{title}{count != null && <span className="ms-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs">{count}</span>}</h2>
      {children}
    </section>
  );
}

const Empty = ({ text }) => <p className="text-sm text-slate-400">{text}</p>;
const More = ({ shown, total, t }) => (total > shown ? <p className="text-xs text-slate-500 mt-2">{t('branchReport.more', { shown, total })}</p> : null);

// «/branch-report/:token» — one branch's daily report (sent on WhatsApp at
// 8:00 on school days to the branch's numbers in Settings). Read-only; the
// link expires after two weeks. No phone numbers or IDs are kept in it.
export default function BranchReport() {
  const { t, i18n } = useTranslation();
  const { token } = useParams();
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    httpsCallable(functions, 'branchReport')({ token }).then((x) => setR(x.data)).catch((err) => setError(err.message));
  }, [token]);

  const cStatus = (s) => t(`statuses.complaint.${s}`, s);
  const tStatus = (s) => t(`statuses.techSupport.${s}`, s);
  const vStatus = (v) => (v.status === 'WAITING' ? t('branchReport.waiting') : v.kind === 'NEW' ? t(`platform.visits.statuses.${v.status}`, v.status) : t(`appointments.status.${v.status}`, v.status));
  const kindPill = (k) => <span className={`px-2 py-0.5 rounded-full text-xs whitespace-nowrap ${k === 'NEW' ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800'}`}>{t(`branchReport.kind.${k}`)}</span>;

  const ticketTable = (rows, total, status) => (rows.length ? (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr><th className={th}>{t('branchReport.no')}</th><th className={th}>{t('branchReport.student')}</th><th className={th}>{t('branchReport.type')}</th><th className={th}>{t('branchReport.status')}</th><th className={th}>{t('branchReport.age')}</th><th className={th}>{t('branchReport.staff')}</th></tr></thead>
          <tbody>{rows.map((x, i) => (
            <tr key={`${x.no}-${i}`}><td className={td}><span dir="ltr">{x.no}</span></td><td className={td}>{x.student || '—'}</td><td className={td}>{[x.type, x.subType].filter(Boolean).join(' — ') || '—'}</td><td className={td}>{status(x.status)}</td><td className={td}>{t('branchReport.days', { n: x.days })}</td><td className={td}>{x.staff || '—'}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <More shown={rows.length} total={total} t={t} />
    </>
  ) : <Empty text={t('branchReport.none')} />);

  const group = (block, status) => (
    <div className="space-y-4">
      {['late', 'escalated', 'reopened'].map((k) => (
        <div key={k}>
          <h3 className="text-sm font-bold text-slate-700 mb-1.5">{t(`branchReport.${k}`)} <span className="text-slate-500 font-normal">({block[`${k}N`] ?? block[k].length})</span></h3>
          {ticketTable(block[k], block[`${k}N`] ?? block[k].length, status)}
        </div>
      ))}
    </div>
  );

  // «حل غير موضح» — solved in the last week with a resolution that says nothing.
  const vagueTable = (rows, total, status) => (rows.length ? (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr><th className={th}>{t('branchReport.no')}</th><th className={th}>{t('branchReport.student')}</th><th className={th}>{t('branchReport.type')}</th><th className={th}>{t('branchReport.status')}</th><th className={th}>{t('branchReport.replyLabel')}</th><th className={th}>{t('branchReport.age')}</th><th className={th}>{t('branchReport.solver')}</th></tr></thead>
          <tbody>{rows.map((x, i) => (
            <tr key={`${x.no}-${i}`}><td className={td}><span dir="ltr">{x.no}</span></td><td className={td}>{x.student || '—'}</td><td className={td}>{x.type || '—'}</td><td className={td}>{status(x.status)}</td><td className={`${td} text-red-700 font-medium`}>«{x.reply}»</td><td className={td}>{t('branchReport.solvedBefore', { n: x.days })}</td><td className={`${td} font-medium`}>{x.solver || x.staff || '—'}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <More shown={rows.length} total={total} t={t} />
    </>
  ) : <Empty text={t('branchReport.none')} />);

  if (error) return <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6"><p className="bg-white border border-rose-200 text-rose-700 rounded-2xl p-6 text-center max-w-md flex items-center gap-2"><AlertTriangle className="w-5 h-5" />{error}</p></div>;
  if (!r) return <div className="min-h-screen bg-slate-50 flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;

  const f = r.feedback;
  const tk = r.tech;
  const vg = r.vague || { feedback: [], tech: [] };
  const vagueN = (vg.feedbackN ?? vg.feedback.length) + (vg.techN ?? vg.tech.length);
  const newN = r.visits.filter((v) => v.kind === 'NEW').length;
  const tiles = [
    [t('branchReport.tile.late'), (f.lateN || 0) + (tk.lateN || 0), 'text-rose-700'],
    [t('branchReport.tile.escalated'), (f.escalatedN || 0) + (tk.escalatedN || 0), 'text-amber-700'],
    [t('branchReport.tile.reopened'), (f.reopenedN || 0) + (tk.reopenedN || 0), 'text-violet-700'],
    [t('branchReport.tile.visits'), r.visits.length, 'text-sky-700'],
    [t('branchReport.tile.openVisits'), r.openVisitsN ?? r.openVisits.length, 'text-orange-700'],
    [t('branchReport.tile.trips'), r.trips.length, 'text-emerald-700'],
    [t('branchReport.tile.programmes'), r.programmes.reduce((n, p) => n + p.groups.length, 0), 'text-indigo-700'],
    [t('branchReport.tile.maintenance'), r.maintenance.open, 'text-slate-700'],
    ...(vagueN > 0 ? [[t('branchReport.tile.vague'), vagueN, 'text-red-600 font-extrabold']] : []),
  ];

  return (
    <div className="relative min-h-screen bg-slate-50 flex flex-col">
      <div className="print:hidden"><PublicHeader width="max-w-4xl" title={t('branchReport.title')} icon={ClipboardList} /></div>
      <main className="relative z-10 flex-1 flex flex-col items-center p-3 md:p-6 gap-4">
        <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">{t('branchReport.title')} — {r.branchName}</h1>
            <p className="text-sm text-slate-600 mt-1">{dayLabel(r.day, i18n.language)}{r.preview ? ` · ${t('branchReport.preview')}` : ''}</p>
          </div>
          <button type="button" onClick={() => window.print()} className="print:hidden px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"><Printer className="w-4 h-4" />{t('branchReport.print')}</button>
        </div>

        <div className="w-full max-w-4xl grid grid-cols-2 sm:grid-cols-4 gap-2">
          {tiles.map(([label, n, tone]) => (
            <div key={label} className="bg-white rounded-xl border border-slate-200 p-3 text-center">
              <p className={`text-2xl font-bold ${tone}`}>{n}</p>
              <p className="text-xs text-slate-600 mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        {r.stars?.length > 0 && <Stars list={r.stars} days={r.starsDays} t={t} />}

        <Section icon={MessageSquareWarning} title={t('branchReport.feedback')} tone="text-rose-600">{group(f, cStatus)}</Section>
        <Section icon={Monitor} title={t('branchReport.tech')} tone="text-amber-600">{group(tk, tStatus)}</Section>

        {vagueN > 0 && (
          <section className={`${card} !border-red-300 bg-red-50/40 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]`}>
            <h2 className="font-bold text-red-700 flex items-center gap-2 mb-1"><AlertOctagon className="w-5 h-5" />{t('branchReport.vague')}<span className="ms-1 px-2 py-0.5 rounded-full bg-red-600 text-white text-xs">{vagueN}</span></h2>
            <p className="text-xs text-slate-600 mb-3">{t('branchReport.vagueSub')}</p>
            <div className="space-y-4">
              {[['feedback', cStatus, 'branchReport.feedback'], ['tech', tStatus, 'branchReport.tech']].map(([k, st, title]) => (vg[k].length > 0 && (
                <div key={k}>
                  <h3 className="text-sm font-bold text-slate-700 mb-1.5">{t(title)} <span className="text-slate-500 font-normal">({vg[`${k}N`] ?? vg[k].length})</span></h3>
                  {vagueTable(vg[k], vg[`${k}N`] ?? vg[k].length, st)}
                </div>
              )))}
            </div>
          </section>
        )}

        <Section icon={CalendarClock} title={t('branchReport.visitsToday')} count={r.visits.length}>
          {r.visits.length ? (
            <>
              <p className="text-xs text-slate-600 mb-2">{t('branchReport.visitsSplit', { n: newN, c: r.visits.length - newN })}</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr><th className={th}>{t('branchReport.time')}</th><th className={th}>{t('branchReport.kindLabel')}</th><th className={th}>{t('branchReport.parent')}</th><th className={th}>{t('branchReport.students')}</th><th className={th}>{t('branchReport.purpose')}</th><th className={th}>{t('branchReport.status')}</th></tr></thead>
                  <tbody>{r.visits.map((v, i) => (
                    <tr key={i}><td className={td}><span dir="ltr">{v.time || '—'}</span></td><td className={td}>{kindPill(v.kind)}{v.enrollFor && <span className="block text-xs text-slate-500 mt-0.5">{t(`platform.enrollFor.${v.enrollFor}`)}</span>}</td><td className={td}>{v.name || '—'}</td><td className={td}>{v.students || '—'}</td><td className={td}>{v.purpose || '—'}</td><td className={td}>{vStatus(v)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </>
          ) : <Empty text={t('branchReport.noVisits')} />}
        </Section>

        <Section icon={DoorOpen} title={t('branchReport.openVisits')} count={r.openVisitsN ?? r.openVisits.length} tone="text-orange-600">
          {r.openVisits.length ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr><th className={th}>{t('branchReport.day')}</th><th className={th}>{t('branchReport.kindLabel')}</th><th className={th}>{t('branchReport.parent')}</th><th className={th}>{t('branchReport.students')}</th><th className={th}>{t('branchReport.status')}</th></tr></thead>
                  <tbody>{r.openVisits.map((v, i) => (
                    <tr key={i}><td className={td}><span dir="ltr">{v.day} {v.time}</span></td><td className={td}>{kindPill(v.kind)}{v.enrollFor && <span className="block text-xs text-slate-500 mt-0.5">{t(`platform.enrollFor.${v.enrollFor}`)}</span>}</td><td className={td}>{v.name || '—'}</td><td className={td}>{v.students || '—'}</td><td className={td}>{vStatus(v)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
              <More shown={r.openVisits.length} total={r.openVisitsN ?? r.openVisits.length} t={t} />
            </>
          ) : <Empty text={t('branchReport.none')} />}
        </Section>

        <Section icon={Bus} title={t('branchReport.trips')} count={r.trips.length} tone="text-emerald-600">
          {r.trips.length ? (
            <ul className="space-y-2 text-sm">{r.trips.map((x, i) => (
              <li key={i} className="border border-slate-100 rounded-lg p-2.5"><span className="font-medium">{x.title}</span>{x.destination ? ` — ${x.destination}` : ''}{(x.depart || x.back) && <span className="text-slate-600"> · {t('branchReport.tripTimes')} <span dir="ltr">{[x.depart, x.back].filter(Boolean).join(' – ')}</span></span>}</li>
            ))}</ul>
          ) : <Empty text={t('branchReport.noTrips')} />}
        </Section>

        <Section icon={BookOpen} title={t('branchReport.programmes')} count={r.programmes.reduce((n, p) => n + p.groups.length, 0)} tone="text-indigo-600">
          {r.programmes.length ? r.programmes.map((p, i) => (
            <div key={i} className="mb-3 last:mb-0">
              <h3 className="text-sm font-bold text-slate-700 mb-1.5">{p.cycle}{(p.start || p.end) && <span className="font-normal text-slate-600"> · <span dir="ltr">{[p.start, p.end].filter(Boolean).join(' – ')}</span></span>} <span className="font-normal text-slate-500">({t('branchReport.studentsN', { n: p.students })})</span></h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr><th className={th}>{t('branchReport.group')}</th><th className={th}>{t('branchReport.subject')}</th><th className={th}>{t('branchReport.teacher')}</th><th className={th}>{t('branchReport.room')}</th><th className={th}>{t('branchReport.students')}</th></tr></thead>
                  <tbody>{p.groups.map((g, j) => (
                    <tr key={j}><td className={td}>{g.name}</td><td className={td}>{g.subject || '—'}</td><td className={td}>{g.teacher || '—'}</td><td className={td}>{g.room || '—'}</td><td className={td}>{g.students}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          )) : <Empty text={t('branchReport.noProgrammes')} />}
        </Section>

        <Section icon={Wrench} title={t('branchReport.maintenance')} count={r.maintenance.open} tone="text-slate-600">
          <p className="text-sm text-slate-700 mb-2">{t('branchReport.mntSummary', { late: r.maintenance.late, urgent: r.maintenance.urgent, unassigned: r.maintenance.unassigned })}</p>
          {r.maintenance.list.length ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr><th className={th}>{t('branchReport.no')}</th><th className={th}>{t('branchReport.mntTitle')}</th><th className={th}>{t('branchReport.place')}</th><th className={th}>{t('branchReport.priority')}</th><th className={th}>{t('branchReport.status')}</th><th className={th}>{t('branchReport.age')}</th><th className={th}>{t('branchReport.tech')}</th></tr></thead>
                  <tbody>{r.maintenance.list.map((m, i) => (
                    <tr key={i} className={m.late ? 'bg-rose-50/60' : ''}><td className={td}><span dir="ltr">{m.no}</span></td><td className={td}>{m.title}{m.late && <span className="ms-1 text-xs text-rose-700">({t('branchReport.lateTag')})</span>}</td><td className={td}>{m.place || '—'}</td><td className={td}>{t(`mnt.priorities.${m.priority}`, m.priority)}</td><td className={td}>{t(`mnt.status.${m.status}`, m.status)}</td><td className={td}>{t('branchReport.days', { n: m.days })}</td><td className={td}>{m.tech || '—'}</td></tr>
                  ))}</tbody>
                </table>
              </div>
              <More shown={r.maintenance.list.length} total={r.maintenance.open} t={t} />
            </>
          ) : <Empty text={t('branchReport.none')} />}
        </Section>
        <p className="text-xs text-slate-400 pb-4">{r.school}</p>
      </main>
    </div>
  );
}
