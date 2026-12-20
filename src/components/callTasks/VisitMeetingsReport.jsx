import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { Loader2, FileDown, Printer, GraduationCap, Briefcase, MapPin, ChevronDown, ChevronUp } from 'lucide-react';
import { functions } from '../../config/firebase';
import { useBranches } from '../../hooks/useOrgData';
import { printPage, escapeHtml } from '../../utils/printPage';
import PhoneLink from '../common/PhoneLink';
import { Tile, inputCls, btn } from '../platform/ui';
import { VisitStaffTable } from '../platform/enrollDash/VisitStaffPanel';
import { staffTable, ratePct } from '../../utils/visitStaff';

const riyadhDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const KINDS = [['academic', GraduationCap], ['admin', Briefcase], ['tour', MapPin]];

// One row per person who did this kind of meeting: how many families they met
// and how many of those registered.
function byPerson(rows, kind) {
  const map = new Map();
  rows.forEach((r) => {
    if (!r[kind]) return;
    if (!map.has(r[kind])) map.set(r[kind], { name: r[kind], rows: [] });
    map.get(r[kind]).rows.push(r);
  });
  return [...map.values()].map((p) => ({ ...p, met: p.rows.length, registered: p.rows.filter((r) => r.registered).length }))
    .sort((a, b) => b.met - a.met || a.name.localeCompare(b.name, 'ar'));
}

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
  const [open, setOpen] = useState('');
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
  const staff = useMemo(() => staffTable(rows), [rows]);
  const groups = useMemo(() => Object.fromEntries(KINDS.map(([k]) => [k, byPerson(rows, k)])), [rows]);
  const registered = rows.filter((r) => r.registered).length;
  const status = (r) => t(r.registered ? 'visitMeetings.registered' : 'visitMeetings.notRegistered');

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(staff.map((p) => ({
      [t('visitMeetings.person')]: p.name, [t('enrollDash.staff.col.tour')]: p.tour, [t('enrollDash.staff.col.academic')]: p.academic, [t('enrollDash.staff.col.admin')]: p.admin,
      [t('enrollDash.staff.col.meetings')]: p.meetings, [t('visitMeetings.registered')]: p.registered, [t('visitMeetings.notRegistered')]: p.notRegistered, [t('visitMeetings.rate')]: ratePct(p.registered, p.families),
    }))), t('enrollDash.staff.sheet').slice(0, 31));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(KINDS.flatMap(([k]) => groups[k].map((p) => ({
      [t('visitMeetings.kind')]: t(`visitMeetings.kinds.${k}`), [t('visitMeetings.person')]: p.name, [t('visitMeetings.met')]: p.met,
      [t('visitMeetings.registered')]: p.registered, [t('visitMeetings.notRegistered')]: p.met - p.registered, [t('visitMeetings.rate')]: pct(p.registered, p.met),
    })))), t('visitMeetings.sheetPeople').slice(0, 31));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.map((r) => ({
      [t('visitMeetings.date')]: r.day, [t('common.branch')]: branchName(r.branch), [t('visitMeetings.parent')]: r.parent, [t('visitMeetings.students')]: r.students,
      [t('visitMeetings.phone')]: r.phone, [t('platform.code')]: r.code, [t('visitMeetings.kinds.academic')]: r.academic, [t('visitMeetings.kinds.admin')]: r.admin,
      [t('visitMeetings.kinds.tour')]: r.tour, [t('visitMeetings.result')]: status(r), [t('visitMeetings.admission')]: r.tested ? t(`visitMeetings.tested.${r.tested}`) + (r.testedNames ? ` (${r.testedNames})` : '') : '', [t('visitMeetings.enrolledStudents')]: r.enrolled,
    }))), t('visitMeetings.sheetVisits').slice(0, 31));
    XLSX.writeFile(wb, `visit-meetings-${range[0]}-${range[1]}.xlsx`);
  };

  const printReport = () => {
    const e = escapeHtml;
    const head = (cols) => `<thead><tr>${cols.map((c) => `<th>${e(c)}</th>`).join('')}</tr></thead>`;
    const summary = staff.length ? `<h3>${e(t('enrollDash.staff.title'))}</h3><table>${head([t('visitMeetings.person'), ...['tour', 'academic', 'admin', 'meetings', 'registered', 'notRegistered', 'rate'].map((k) => t(`enrollDash.staff.col.${k}`))])}<tbody>${staff.map((p) => `<tr><td>${e(p.name)}</td><td>${p.tour}</td><td>${p.academic}</td><td>${p.admin}</td><td>${p.meetings}</td><td>${p.registered}</td><td>${p.notRegistered}</td><td>${ratePct(p.registered, p.families)}</td></tr>`).join('')}</tbody></table>` : '';
    const people = KINDS.map(([k]) => (groups[k].length ? `<h3>${e(t(`visitMeetings.kinds.${k}`))}</h3><table>${head([t('visitMeetings.person'), t('visitMeetings.met'), t('visitMeetings.registered'), t('visitMeetings.notRegistered'), t('visitMeetings.rate')])}<tbody>${groups[k].map((p) => `<tr><td>${e(p.name)}</td><td>${p.met}</td><td>${p.registered}</td><td>${p.met - p.registered}</td><td>${pct(p.registered, p.met)}</td></tr>`).join('')}</tbody></table>` : '')).join('');
    const list = `<h3>${e(t('visitMeetings.sheetVisits'))}</h3><table>${head([t('visitMeetings.date'), t('common.branch'), t('visitMeetings.parent'), t('visitMeetings.students'), ...KINDS.map(([k]) => t(`visitMeetings.kinds.${k}`)), t('visitMeetings.result')])}<tbody>${rows.map((r) => `<tr><td dir="ltr">${r.day}</td><td>${e(branchName(r.branch))}</td><td>${e(r.parent)}</td><td>${e(r.students)}</td>${KINDS.map(([k]) => `<td>${e(r[k] || '—')}</td>`).join('')}<td>${e(status(r))}</td></tr>`).join('')}</tbody></table>`;
    printPage({
      title: t('visitMeetings.title'), subtitle: `${range[0]} — ${range[1]}${branch ? ` · ${branchName(branch)}` : ''}`,
      school: t('trips.print.school'), dir: i18n.dir(), lang: i18n.language, landscape: true, body: `${summary}${people}${list}`,
      css: 'table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-bottom: 8px } th, td { border: 1px solid #cbd5e1; padding: 3px 5px; text-align: start } th { background: #f1f5f9 } h3 { margin: 10px 0 4px; font-size: 11pt; color: #0369a1 }',
    });
  };

  const th = 'px-2 py-2 text-center font-medium whitespace-nowrap';
  const td = 'px-2 py-2 text-center tabular-nums';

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
          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm">
            <p className="px-4 pt-3 text-sm font-bold text-slate-800">{t('enrollDash.staff.title')}</p>
            <p className="px-4 text-xs text-slate-400 mb-2">{t('enrollDash.staff.hint')}</p>
            <VisitStaffTable rows={rows} branchName={branchName} t={t} />
          </section>
          {KINDS.map(([kind, Icon]) => (
            <section key={kind} className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
              <p className="px-4 pt-3 text-sm font-bold text-slate-800 flex items-center gap-1.5"><Icon className="w-4 h-4 text-primary" />{t(`visitMeetings.kinds.${kind}`)}</p>
              {!groups[kind].length ? <p className="text-sm text-slate-400 text-center py-6">{t('visitMeetings.empty')}</p> : (
                <table className="w-full text-sm mt-2">
                  <thead className="bg-slate-50 text-slate-500 text-xs"><tr><th className="px-4 py-2 text-start font-medium">{t('visitMeetings.person')}</th><th className={th}>{t('visitMeetings.met')}</th><th className={th}>{t('visitMeetings.registered')}</th><th className={th}>{t('visitMeetings.notRegistered')}</th><th className={th}>{t('visitMeetings.rate')}</th></tr></thead>
                  <tbody>
                    {groups[kind].map((p) => {
                      const id = `${kind}|${p.name}`;
                      return [
                        <tr key={id} className="border-t border-slate-50 hover:bg-slate-50/60 cursor-pointer" onClick={() => setOpen(open === id ? '' : id)}>
                          <td className="px-4 py-2 text-slate-800"><span className="flex items-center gap-1.5">{open === id ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}{p.name}</span></td>
                          <td className={td}>{p.met}</td><td className={`${td} text-emerald-700 font-medium`}>{p.registered}</td><td className={`${td} text-amber-700`}>{p.met - p.registered}</td><td className={td}>{pct(p.registered, p.met)}</td>
                        </tr>,
                        open === id && (
                          <tr key={`${id}-list`}>
                            <td colSpan={5} className="px-4 pb-3">
                              <ul className="space-y-1.5">
                                {p.rows.map((r) => (
                                  <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border border-slate-100 rounded-xl px-3 py-2 text-xs">
                                    <span className={`px-2 py-0.5 rounded-md border ${r.registered ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>{status(r)}{r.files > 1 && r.registered && r.enrolledFiles < r.files ? ` (${r.enrolledFiles}/${r.files})` : ''}</span>
                                    {r.tested && <span className={`px-2 py-0.5 rounded-md border ${r.tested === 'YES' ? 'bg-teal-50 text-teal-700 border-teal-200' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>{t('visitMeetings.admission')}: {t(`visitMeetings.tested.${r.tested}`)}</span>}
                                    {r.leadId ? <a href={`/platform/leads?openId=${r.leadId}`} className="font-medium text-slate-900 underline">{r.parent}</a> : <span className="font-medium text-slate-900">{r.parent}</span>}
                                    <span className="text-slate-500">{r.students}</span>
                                    {r.phone && <PhoneLink phone={r.phone} className="text-xs text-slate-500" />}
                                    <span className="text-slate-400 ms-auto">{branchName(r.branch)} · <span dir="ltr">{r.day}</span></span>
                                  </li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        ),
                      ];
                    })}
                  </tbody>
                </table>
              )}
            </section>
          ))}
          <p className="text-xs text-slate-400 leading-relaxed">{t('visitMeetings.note')}</p>
        </>
      )}
    </div>
  );
}
