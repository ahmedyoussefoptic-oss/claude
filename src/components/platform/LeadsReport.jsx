import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { FileDown, Loader2 } from 'lucide-react';
import { functions } from '../../config/firebase';
import { LEAD_STAGES, STAGE_COLORS, ENROLL_FOR } from '../../config/platform';
import { reached, leadOpen, stageOverdue, followUpOverdue, docsIncomplete, missingDocs, tsMs } from './leadUtils';
import { btn } from './ui';
import HeadcountPanel from './HeadcountPanel';
import { breakdown, headOf, headcountRows, studentsIn, isLost, isUnqualified, groupHead, reasonKey } from '../../utils/leadCounts';

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');
const avg = (list) => (list.length ? list.reduce((s, v) => s + v, 0) / list.length : null);

// Enrollment follow-up report: funnel, conversion, response and journey
// times, loss reasons, sources, staff and seats.
export default function LeadsReport({ leads, settings, slaCfg, branchName }) {
  const { t } = useTranslation();
  // Counted in students, with the customers (families) beside them — see utils/leadCounts.js.
  const S = (list) => list.reduce((a, l) => a + studentsIn(l), 0);
  const enrolled = leads.filter((l) => l.stage === 'ENROLLED');
  const lost = leads.filter(isLost);
  const unq = leads.filter(isUnqualified);
  const open = leads.filter(leadOpen);
  // Registered, with documents still missing.
  const docsOpen = enrolled.filter(docsIncomplete);
  const docsText = (l) => missingDocs(l).map((k) => t(`platform.leads.docs.${k}`)).join('، ');
  const overdue = open.filter((l) => stageOverdue(l, settings, slaCfg) || followUpOverdue(l));
  const firstResp = leads.filter((l) => l.firstResponseAt).map((l) => (tsMs(l.firstResponseAt) - tsMs(l.createdAt)) / 3600e3);
  const journey = enrolled.filter((l) => l.enrolledAt).map((l) => (tsMs(l.enrolledAt) - tsMs(l.createdAt)) / 86400e3);
  const funnel = LEAD_STAGES.map((s) => ({ s, n: S(leads.filter((l) => reached(l, s))) }));
  const maxN = Math.max(1, funnel[0]?.n || 0);
  const lossRows = groupHead(lost, reasonKey);
  const unqRows = groupHead(unq, reasonKey);
  const group = (key) => {
    const m = {};
    leads.forEach((l) => {
      const k = key(l) || '—';
      m[k] = m[k] || { total: 0, enrolled: 0, lost: 0, overdue: 0, rows: [] };
      const w = studentsIn(l);
      m[k].rows.push(l);
      m[k].total += w;
      if (l.stage === 'ENROLLED') m[k].enrolled += w;
      if (isLost(l)) m[k].lost += w;
      if (leadOpen(l) && (stageOverdue(l, settings, slaCfg) || followUpOverdue(l))) m[k].overdue += w;
    });
    Object.values(m).forEach((v) => { v.families = headOf(v.rows).families; });
    return Object.entries(m).sort((a, b) => b[1].total - a[1].total);
  };
  const bySource = group((l) => l.source);
  const heardLabel = (l) => (l.heardFrom ? `${l.heardFrom}${l.heardFromSub ? ` — ${l.heardFromSub}` : ''}` : '');
  const byHeardFrom = group(heardLabel);
  const byStaff = group((l) => l.assignedToName);
  const byBranch = group((l) => l.branch);
  const enrollKeys = [...ENROLL_FOR, 'NONE'];
  const enrollLabel = (k) => t(`platform.enrollFor.${k}`);
  const byEnrollFor = group((l) => l.enrollFor || 'NONE');
  const branchEnroll = byBranch.map(([b, v]) => [b, v.total, enrollKeys.map((k) => {
    const list = leads.filter((l) => (l.branch || '—') === b && (l.enrollFor || 'NONE') === k);
    return { total: S(list), enrolled: S(list.filter((l) => l.stage === 'ENROLLED')) };
  })]);

  // Seats: enrolled students per branch+grade vs capacity in settings.
  const seats = {};
  enrolled.forEach((l) => (l.students || []).forEach((s) => {
    const k = `${l.branch}|${s.grade}`;
    seats[k] = (seats[k] || 0) + 1;
  }));
  const capRows = Object.entries(settings.capacity || {}).flatMap(([b, grades]) => Object.entries(grades || {}).filter(([, c]) => Number(c) > 0).map(([g, c]) => [b, g, Number(c), seats[`${b}|${g}`] || 0]));

  // Calls and messages of each customer (counted on the server from the files' timelines).
  const [counts, setCounts] = useState(null);
  const [countsError, setCountsError] = useState(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    let live = true;
    httpsCallable(functions, 'leadContactCounts')().then(({ data }) => { if (live) setCounts(data.counts || {}); }).catch((err) => { if (live) setCountsError(err.message); });
    return () => { live = false; };
  }, []);
  const none = { calls: 0, answered: 0, noAnswer: 0, callback: 0, messages: 0, lastAt: 0 };
  const COLS = ['calls', 'answered', 'noAnswer', 'callback', 'messages'];
  const contactRows = leads.map((l) => ({ l, c: counts?.[l.id] || none })).sort((a, b) => (b.c.calls + b.c.messages) - (a.c.calls + a.c.messages));
  const contactTotals = contactRows.reduce((m, { c }) => Object.fromEntries(COLS.map((k) => [k, m[k] + c[k]])), none);
  const contacted = contactRows.filter(({ c }) => c.calls + c.messages > 0).length;

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(leads.map((l) => ({
      [t('platform.code')]: l.code, [t('platform.leads.form.parentName')]: l.parentName, [t('platform.leads.form.phone')]: `0${String(l.phone).slice(3)}`, [t('join.emailShort')]: l.email || '',
      [t('platform.leads.form.students')]: (l.students || []).map((s) => `${s.name} ${s.grade}`).join('، '), [t('headcount.col.students')]: studentsIn(l), [t('common.branch')]: branchName(l.branch), [t('platform.enrollFor.title')]: enrollLabel(l.enrollFor || 'NONE'),
      [t('platform.leads.form.source')]: t(`platform.leads.sources.${l.source}`, l.source), [t('join.heardFrom')]: heardLabel(l), [t('platform.leads.stage')]: t(`platform.leads.stages.${l.stage}`),
      [t('platform.leads.sideTitle')]: l.sideStatus ? t(`platform.leads.side.${l.sideStatus}`) : '', [t('platform.leads.form.assignedTo')]: l.assignedToName || '',
      ...(l.stage === 'ENROLLED' ? { [t('platform.leads.docsMissing')]: docsText(l) || t('platform.leads.docsComplete') } : {}),
      [t('platform.leads.nextFollowUp')]: l.nextFollowUp?.toDate ? l.nextFollowUp.toDate().toISOString().slice(0, 16).replace('T', ' ') : '',
      [t('platform.createdAt')]: l.createdAt?.toDate ? l.createdAt.toDate().toISOString().slice(0, 10) : '',
      ...(counts ? Object.fromEntries(COLS.map((k) => [t(`platform.leads.contacts.${k}`), (counts[l.id] || none)[k]])) : {}),
    }))), 'Leads');
    const { main, extra } = headcountRows(t, breakdown(leads));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...main, ...extra].map((r) => ({
      [t('headcount.col.item')]: r.label, [t('headcount.col.families')]: r.families, [t('headcount.col.students')]: r.students, [t('headcount.col.note')]: r.note,
    }))), 'Headcount');
    XLSX.writeFile(wb, 'leads.xlsx');
  };

  const th = 'text-start py-2 px-2 font-medium text-slate-500 text-xs';
  const td = 'py-2 px-2 tabular-nums';
  const table = (title, rows, label) => (
    <section className="border border-slate-100 rounded-2xl p-4">
      <h3 className="font-bold text-slate-800 mb-2">{title}</h3>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-slate-100"><th className={th}>{label}</th><th className={th}>{t('platform.leads.report.total')}</th><th className={th}>{t('platform.leads.stages.ENROLLED')}</th><th className={th}>{t('platform.leads.report.conversion')}</th><th className={th}>{t('platform.leads.side.LOST')}</th><th className={th}>{t('platform.leads.report.overdue')}</th></tr></thead>
        <tbody>{rows.map(([k, v]) => (
          <tr key={k} className="border-b border-slate-50"><td className="py-2 px-2 text-slate-800">{k}</td><td className={td}>{v.total}<span className="block text-[10px] text-slate-400">{t('headcount.reasons.families', { n: v.families })}</span></td><td className={`${td} text-emerald-700`}>{v.enrolled}</td><td className={td}>{pct(v.enrolled, v.total)}</td><td className={`${td} text-rose-600`}>{v.lost}</td><td className={`${td} text-amber-700`}>{v.overdue}</td></tr>
        ))}</tbody>
      </table>
    </section>
  );

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><button onClick={exportExcel} className={btn.ghost}><FileDown className="w-4 h-4" />{t('platform.exportExcel')}</button></div>
      <div className="grid grid-cols-2 lg:grid-cols-7 gap-3">
        {[
          [t('platform.leads.report.total'), S(leads), '', t('headcount.tileSub', { families: headOf(leads).families })],
          [t('platform.leads.stages.ENROLLED'), S(enrolled), 'text-emerald-700', t('headcount.tileSub', { families: headOf(enrolled).families })],
          [t('platform.leads.report.conversion'), pct(S(enrolled), S(leads)), 'text-emerald-700'],
          [t('platform.leads.report.firstResponse'), firstResp.length ? t('platform.hours', { n: avg(firstResp).toFixed(1) }) : '—', 'text-sky-700'],
          [t('platform.leads.report.journey'), journey.length ? t('platform.days', { n: avg(journey).toFixed(1) }) : '—', 'text-indigo-700'],
          [t('platform.leads.report.overdue'), S(overdue), 'text-rose-600', t('headcount.tileSub', { families: headOf(overdue).families })],
          [t('platform.leads.docsMissingKpi'), `${docsOpen.length} / ${enrolled.length}`, 'text-amber-700'],
        ].map(([label, value, tone, sub]) => (
          <div key={label} className="bg-white border border-slate-100 rounded-2xl p-4"><p className="text-xs text-slate-500">{label}</p><p className={`text-2xl font-bold mt-1 ${tone}`}>{value}</p>{sub && <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>}</div>
        ))}
      </div>
      <HeadcountPanel leads={leads} />

      {docsOpen.length > 0 && (
        <section className="border border-amber-200 bg-amber-50/40 rounded-2xl p-4 overflow-x-auto">
          <h3 className="font-bold text-slate-800">{t('platform.leads.docsReportTitle')}</h3>
          <p className="text-xs text-slate-500 mb-3">{t('platform.leads.docsReportHint', { n: docsOpen.length, total: enrolled.length })}</p>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-amber-100"><th className={th}>{t('platform.leads.form.students')}</th><th className={th}>{t('platform.leads.form.parentName')}</th><th className={th}>{t('common.branch')}</th><th className={th}>{t('platform.leads.docsMissing')}</th></tr></thead>
            <tbody>{docsOpen.map((l) => (
              <tr key={l.id} className="border-b border-amber-100/60">
                <td className="py-2 px-2 text-slate-800">{(l.students || []).map((s) => [s.name, s.grade].filter(Boolean).join(' ')).filter(Boolean).join('، ') || '—'}</td>
                <td className="py-2 px-2"><a href={`/platform/leads?openId=${l.id}`} className="text-slate-700 hover:underline">{l.parentName}</a> <span className="text-[11px] text-slate-400 font-mono" dir="ltr">{l.code}</span></td>
                <td className="py-2 px-2">{branchName(l.branch)}</td>
                <td className="py-2 px-2 text-amber-800">{docsText(l)}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      )}

      <section className="border border-slate-100 rounded-2xl p-4 overflow-x-auto">
        <h3 className="font-bold text-slate-800">{t('platform.leads.contacts.title')}</h3>
        <p className="text-xs text-slate-400 mb-3">{t('platform.leads.contacts.hint')}</p>
        {countsError ? <p className="text-sm text-rose-600">{countsError}</p> : !counts ? <Loader2 className="w-5 h-5 animate-spin text-primary" /> : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-3">
              {[['contacted', `${contacted} / ${leads.length}`], ...COLS.map((k) => [k, contactTotals[k]])].map(([k, value]) => (
                <div key={k} className="rounded-xl border border-slate-100 bg-slate-50 p-2 text-center"><p className="text-xl font-bold text-slate-900 tabular-nums">{value}</p><p className="text-[11px] text-slate-500">{t(`platform.leads.contacts.${k}`)}</p></div>
              ))}
            </div>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-100"><th className={th}>{t('platform.leads.form.parentName')}</th><th className={th}>{t('common.branch')}</th>{COLS.map((k) => <th key={k} className={th}>{t(`platform.leads.contacts.${k}`)}</th>)}<th className={th}>{t('platform.leads.contacts.last')}</th></tr></thead>
              <tbody>{contactRows.slice(0, showAll ? undefined : 20).map(({ l, c }) => (
                <tr key={l.id} className="border-b border-slate-50">
                  <td className="py-2 px-2"><a href={`/platform/leads?openId=${l.id}`} className="text-slate-800 hover:underline">{l.parentName}</a> <span className="text-[11px] text-slate-400 font-mono" dir="ltr">{l.code}</span></td>
                  <td className={td}>{branchName(l.branch)}</td>
                  {COLS.map((k) => <td key={k} className={td}>{c[k]}</td>)}
                  <td className={td} dir="ltr">{c.lastAt ? new Date(c.lastAt).toISOString().slice(0, 10) : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
            {contactRows.length > 20 && <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-2 text-sm text-primary">{showAll ? t('platform.leads.contacts.less') : t('platform.leads.contacts.all', { n: contactRows.length })}</button>}
          </>
        )}
      </section>

      <section className="border border-slate-100 rounded-2xl p-4">
        <h3 className="font-bold text-slate-800">{t('platform.leads.report.funnel')}</h3>
        <p className="text-xs text-slate-400 mb-3">{t('enrollDash.funnel.hint')}</p>
        <div className="space-y-1.5">
          {funnel.map(({ s, n }, i) => (
            <div key={s} className="flex items-center gap-2 text-xs">
              <span className="w-28 text-slate-600">{t(`platform.leads.stages.${s}`)}</span>
              <div className="flex-1 h-5 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${STAGE_COLORS[s]}`} style={{ width: `${(100 * n) / maxN}%` }} /></div>
              <span className="w-24 text-slate-700 tabular-nums">{n}{i > 0 && <span className="text-slate-400"> ({pct(n, maxN)})</span>}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {table(t('platform.enrollFor.byType'), byEnrollFor.map(([k, v]) => [enrollLabel(k), v]), t('platform.enrollFor.title'))}
        <section className="border border-slate-100 rounded-2xl p-4 overflow-x-auto">
          <h3 className="font-bold text-slate-800 mb-1">{t('platform.enrollFor.byBranch')}</h3>
          <p className="text-xs text-slate-400 mb-2">{t('platform.enrollFor.byBranchHint')}</p>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-100"><th className={th}>{t('common.branch')}</th>{enrollKeys.map((k) => <th key={k} className={th}>{enrollLabel(k)}</th>)}<th className={th}>{t('platform.leads.report.total')}</th></tr></thead>
            <tbody>{branchEnroll.map(([b, total, cells]) => (
              <tr key={b} className="border-b border-slate-50"><td className="py-2 px-2 text-slate-800">{branchName(b)}</td>{cells.map((c, i) => <td key={enrollKeys[i]} className={td}>{c.total}{c.enrolled > 0 && <span className="text-emerald-700"> ({c.enrolled})</span>}</td>)}<td className={`${td} font-bold`}>{total}</td></tr>
            ))}</tbody>
          </table>
        </section>
        {table(t('platform.leads.report.bySource'), bySource.map(([k, v]) => [t(`platform.leads.sources.${k}`, k), v]), t('platform.leads.form.source'))}
        {table(t('platform.leads.report.byHeardFrom'), byHeardFrom, t('join.heardFrom'))}
        {table(t('platform.leads.report.byBranch'), byBranch.map(([k, v]) => [branchName(k), v]), t('common.branch'))}
        {table(t('platform.leads.report.byStaff'), byStaff, t('platform.leads.form.assignedTo'))}
        <section className="border border-slate-100 rounded-2xl p-4">
          {[[t('headcount.reasons.lost'), lossRows, lost, (r) => (r ? t(`platform.leads.loss.${r}`, r) : t('enrollDash.lost.noReason'))], [t('headcount.reasons.unq'), unqRows, unq, (r) => r || t('headcount.reasons.none')]].map(([title, rows, all, name], i) => (
            <div key={title} className={i ? 'mt-5' : ''}>
              <h3 className="font-bold text-slate-800">{title}</h3>
              <p className="text-[11px] text-slate-400 mb-2">{t('headcount.pair', headOf(all))}</p>
              {rows.length === 0 ? <p className="text-sm text-slate-400">—</p> : (
                <ul className="text-sm space-y-1">{rows.map(([r, h]) => <li key={r || 'none'} className="flex justify-between gap-3 border-b border-slate-50 py-1"><span>{name(r)}</span><span className="tabular-nums whitespace-nowrap">{t('headcount.pair', h)} ({pct(h.students, S(all))})</span></li>)}</ul>
              )}
            </div>
          ))}
        </section>
      </div>

      {capRows.length > 0 && (
        <section className="border border-slate-100 rounded-2xl p-4">
          <h3 className="font-bold text-slate-800 mb-2">{t('platform.leads.report.seats')}</h3>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-100"><th className={th}>{t('common.branch')}</th><th className={th}>{t('platform.grade')}</th><th className={th}>{t('platform.leads.report.capacity')}</th><th className={th}>{t('platform.leads.stages.ENROLLED')}</th><th className={th}>{t('platform.leads.report.remaining')}</th></tr></thead>
            <tbody>{capRows.map(([b, g, c, n]) => <tr key={`${b}${g}`} className="border-b border-slate-50"><td className="py-2 px-2">{branchName(b)}</td><td className={td} dir="ltr">{g}</td><td className={td}>{c}</td><td className={td}>{n}</td><td className={`${td} ${c - n <= 0 ? 'text-rose-600 font-bold' : ''}`}>{c - n}</td></tr>)}</tbody>
          </table>
        </section>
      )}
    </div>
  );
}
