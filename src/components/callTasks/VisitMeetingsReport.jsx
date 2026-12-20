import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { Loader2, FileDown, Printer } from 'lucide-react';
import { functions } from '../../config/firebase';
import { useBranches } from '../../hooks/useOrgData';
import { printPage, escapeHtml } from '../../utils/printPage';
import { Tile, inputCls, btn } from '../platform/ui';
import { VisitStaffByRole } from '../platform/enrollDash/VisitStaffPanel';
import { roleTables, STAFF_ROLES, ratePct } from '../../utils/visitStaff';

const riyadhDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const KINDS = STAFF_ROLES.map((k) => [k]);

// «المقابلات والجولة»: who did the academic meeting, the administrative meeting
// and the school tour of each visit, and which of those families registered.
export default function VisitMeetingsReport() {
  const { t, i18n } = useTranslation();
  const branches = useBranches();
  const today = riyadhDay();
  const [range, setRange] = useState([`${today.slice(0, 7)}-01`, today]);
  const [branch, setBranch] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const branchName = (id) => branches.find((b) => b.id === id)?.name || id || '—';

  useEffect(() => {
    if (!range[0] || !range[1] || range[1] < range[0]) return undefined;
    let live = true;
    setData(null);
    setError(null);
    httpsCallable(functions, 'visitMeetingsReport')({ from: range[0], to: range[1], branch })
      .then((r) => { if (live) setData(r.data); }).catch((err) => { if (live) setError(err.message); });
    return () => { live = false; };
  }, [range, branch]);

  const rows = useMemo(() => data?.rows || [], [data]);
  const byRole = useMemo(() => roleTables(rows, branchName), [rows]); // eslint-disable-line
  const registered = rows.filter((r) => r.registered).length;
  const status = (r) => t(r.registered ? 'visitMeetings.registered' : 'visitMeetings.notRegistered');

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(STAFF_ROLES.flatMap((k) => byRole[k].flatMap((br) => br.people.map((p) => ({
      [t('enrollDash.staff.kind')]: t(`visitMeetings.kinds.${k}`), [t('common.branch')]: branchName(br.branch), [t('visitMeetings.person')]: p.name, [t('enrollDash.staff.col.count')]: p.count,
      [t('visitMeetings.registered')]: p.registered, [t('visitMeetings.notRegistered')]: p.notRegistered, [t('visitMeetings.rate')]: ratePct(p.registered, p.count),
    })))), ), t('visitMeetings.sheetPeople').slice(0, 31));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.map((r) => ({
      [t('visitMeetings.date')]: r.day, [t('common.branch')]: branchName(r.branch), [t('visitMeetings.parent')]: r.parent, [t('visitMeetings.students')]: r.students,
      [t('visitMeetings.phone')]: r.phone, [t('platform.code')]: r.code, [t('visitMeetings.kinds.academic')]: [r.academic, ...(r.academicAlso || [])].filter(Boolean).join('، '), [t('visitMeetings.kinds.admin')]: r.admin,
      [t('visitMeetings.kinds.tour')]: r.tour, [t('visitMeetings.kinds.accounting')]: r.accounting, [t('visitMeetings.result')]: status(r), [t('visitMeetings.admission')]: r.tested ? t(`visitMeetings.tested.${r.tested}`) + (r.testedNames ? ` (${r.testedNames})` : '') : '', [t('visitMeetings.enrolledStudents')]: r.enrolled,
    }))), t('visitMeetings.sheetVisits').slice(0, 31));
    XLSX.writeFile(wb, `visit-meetings-${range[0]}-${range[1]}.xlsx`);
  };

  const printReport = () => {
    const e = escapeHtml;
    const head = (cols) => `<thead><tr>${cols.map((c) => `<th>${e(c)}</th>`).join('')}</tr></thead>`;
    const people = STAFF_ROLES.map((k) => (byRole[k].length ? `<h3>${e(t(`visitMeetings.kinds.${k}`))}</h3>${byRole[k].map((br) => `<p><b>${e(branchName(br.branch))}</b> — ${e(t('enrollDash.staff.branchSummary', { n: br.count, reg: br.registered }))}</p><table>${head([t('visitMeetings.person'), t('enrollDash.staff.col.count'), t('visitMeetings.registered'), t('visitMeetings.notRegistered'), t('visitMeetings.rate')])}<tbody>${br.people.map((p) => `<tr><td>${e(p.name)}</td><td>${p.count}</td><td>${p.registered}</td><td>${p.notRegistered}</td><td>${ratePct(p.registered, p.count)}</td></tr>`).join('')}</tbody></table>`).join('')}` : '')).join('');
    const list = `<h3>${e(t('visitMeetings.sheetVisits'))}</h3><table>${head([t('visitMeetings.date'), t('common.branch'), t('visitMeetings.parent'), t('visitMeetings.students'), ...KINDS.map(([k]) => t(`visitMeetings.kinds.${k}`)), t('visitMeetings.result')])}<tbody>${rows.map((r) => `<tr><td dir="ltr">${r.day}</td><td>${e(branchName(r.branch))}</td><td>${e(r.parent)}</td><td>${e(r.students)}</td>${KINDS.map(([k]) => `<td>${e([r[k], ...(r[`${k}Also`] || [])].filter(Boolean).join('، ') || '—')}</td>`).join('')}<td>${e(status(r))}</td></tr>`).join('')}</tbody></table>`;
    printPage({
      title: t('visitMeetings.title'), subtitle: `${range[0]} — ${range[1]}${branch ? ` · ${branchName(branch)}` : ''}`,
      school: t('trips.print.school'), dir: i18n.dir(), lang: i18n.language, landscape: true, body: `${people}${list}`,
      css: 'table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-bottom: 8px } th, td { border: 1px solid #cbd5e1; padding: 3px 5px; text-align: start } th { background: #f1f5f9 } h3 { margin: 10px 0 4px; font-size: 11pt; color: #0369a1 }',
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-wrap items-end gap-3">
        <label className="text-xs text-slate-500">{t('common.fromDate')}<input type="date" value={range[0]} max={range[1]} onChange={(e) => setRange([e.target.value, range[1]])} className={`${inputCls} mt-1`} /></label>
        <label className="text-xs text-slate-500">{t('common.toDate')}<input type="date" value={range[1]} min={range[0]} max={today} onChange={(e) => setRange([range[0], e.target.value])} className={`${inputCls} mt-1`} /></label>
        <label className="text-xs text-slate-500">{t('common.branch')}<select value={branch} onChange={(e) => setBranch(e.target.value)} className={`${inputCls} mt-1`}><option value="">{t('common.allBranches')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <div className="flex-1" />
        <button type="button" onClick={printReport} disabled={!data} className={btn.ghost}><Printer className="w-4 h-4" />{t('callTasks.perf.pdf')}</button>
        <button type="button" onClick={exportExcel} disabled={!data} className={btn.ghost}><FileDown className="w-4 h-4" />{t('platform.exportExcel')}</button>
      </div>

      {error && <div className="bg-red-50 text-red-600 text-sm rounded-xl p-3">{error}</div>}
      {!data && !error ? <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div> : data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Tile label={t('visitMeetings.visits')} value={rows.length} tone="text-slate-900" />
            <Tile label={t('visitMeetings.registered')} value={registered} sub={pct(registered, rows.length)} tone="text-emerald-700" />
            <Tile label={t('visitMeetings.notRegistered')} value={rows.length - registered} tone="text-amber-700" />
            <Tile label={t('visitMeetings.noTour')} value={rows.filter((r) => !r.tour).length} tone="text-slate-600" />
          </div>
          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
            <p className="text-sm font-bold text-slate-800">{t('enrollDash.staff.title')}</p>
            <p className="text-xs text-slate-400 mb-3">{t('enrollDash.staff.hint')}</p>
            <VisitStaffByRole rows={rows} branchName={branchName} t={t} />
          </section>
          <p className="text-xs text-slate-400 leading-relaxed">{t('visitMeetings.note')}</p>
        </>
      )}
    </div>
  );
}
