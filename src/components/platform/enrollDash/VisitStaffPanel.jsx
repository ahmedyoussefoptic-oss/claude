import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, ChevronDown, ChevronUp, Users, MapPin, GraduationCap, Briefcase, Calculator } from 'lucide-react';
import { Panel } from './widgets';
import PhoneLink from '../../common/PhoneLink';
import { roleTables, STAFF_ROLES, ratePct } from '../../../utils/visitStaff';

const day = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '');
const ICONS = { tour: MapPin, academic: GraduationCap, admin: Briefcase, accounting: Calculator };

// «القائمون بالجولات والمقابلات»: the school tours, the academic meetings, the
// administrative meetings and the accounting meetings each in a section of its
// own, and inside it branch by branch — who did how many and how many of those
// families registered. `rows` = visitMeetingsReport's rows.
export function VisitStaffByRole({ rows, branchName, t }) {
  const [open, setOpen] = useState('');
  const tables = useMemo(() => roleTables(rows, branchName), [rows, branchName]);
  const th = 'px-2 py-2 text-center font-medium whitespace-nowrap';
  const td = 'px-2 py-2 text-center tabular-nums';
  const shown = STAFF_ROLES.filter((r) => tables[r].length);
  if (!shown.length) return <p className="text-sm text-slate-400 text-center py-8">{t('enrollDash.staff.none')}</p>;
  return (
    <div className="space-y-5">
      {shown.map((role) => {
        const Icon = ICONS[role];
        const total = tables[role].reduce((n, b) => n + b.count, 0);
        return (
          <section key={role} className="rounded-2xl border border-slate-100 overflow-hidden">
            <p className="px-4 py-2.5 bg-slate-50 text-sm font-bold text-slate-800 flex items-center gap-1.5"><Icon className="w-4 h-4 text-primary" />{t(`visitMeetings.kinds.${role}`)}<span className="text-xs font-normal text-slate-400">({total})</span></p>
            {tables[role].map((br) => (
              <div key={br.branch} className="border-t border-slate-100">
                <p className="px-4 pt-2 text-xs font-bold text-slate-600 flex flex-wrap items-center gap-x-3">
                  <span>{branchName(br.branch)}</span>
                  <span className="font-normal text-slate-400">{t('enrollDash.staff.branchSummary', { n: br.count, reg: br.registered })}</span>
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-slate-400 text-xs">
                      <tr>
                        <th className="px-4 py-1.5 text-start font-medium">{t('enrollDash.staff.person')}</th>
                        {['count', 'registered', 'notRegistered', 'rate'].map((k) => <th key={k} className={th}>{t(`enrollDash.staff.col.${k}`)}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {br.people.map((p) => {
                        const id = `${role}|${br.branch}|${p.name}`;
                        return [
                          <tr key={id} className="border-t border-slate-50 hover:bg-slate-50/60 cursor-pointer" onClick={() => setOpen(open === id ? '' : id)}>
                            <td className="px-4 py-2 text-slate-800 font-medium"><span className="flex items-center gap-1.5">{open === id ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}{p.name}</span></td>
                            <td className={`${td} font-bold text-slate-900`}>{p.count}</td>
                            <td className={`${td} text-emerald-700 font-medium`}>{p.registered}</td>
                            <td className={`${td} text-amber-700`}>{p.notRegistered}</td>
                            <td className={td}>{ratePct(p.registered, p.count)}</td>
                          </tr>,
                          open === id && (
                            <tr key={`${id}-list`}>
                              <td colSpan={5} className="px-4 pb-3">
                                <ul className="space-y-1.5">
                                  {p.rows.map((r) => (
                                    <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border border-slate-100 rounded-xl px-3 py-2 text-xs">
                                      <span className={`px-2 py-0.5 rounded-md border ${r.registered ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>{t(r.registered ? 'visitMeetings.registered' : 'visitMeetings.notRegistered')}{r.files > 1 && r.registered && r.enrolledFiles < r.files ? ` (${r.enrolledFiles}/${r.files})` : ''}</span>
                                      {r.tested && <span className={`px-2 py-0.5 rounded-md border ${r.tested === 'YES' ? 'bg-teal-50 text-teal-700 border-teal-200' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>{t('visitMeetings.admission')}: {t(`visitMeetings.tested.${r.tested}`)}</span>}
                                      {r.leadId ? <Link to={`/platform/leads?openId=${r.leadId}`} target="_blank" className="font-medium text-slate-900 underline">{r.parent}</Link> : <span className="font-medium text-slate-900">{r.parent}</span>}
                                      <span className="text-slate-500">{r.students}</span>
                                      {r.phone && <PhoneLink phone={r.phone} className="text-xs text-slate-500" />}
                                      <span className="text-slate-400 ms-auto"><span dir="ltr">{day(r.day)}</span></span>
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
                </div>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

export default function VisitStaffPanel({ data, error, branchName, t }) {
  const rows = data?.rows;
  return (
    <Panel title={t('enrollDash.staff.title')} icon={Users} accent="indigo" hint={t('enrollDash.staff.hint')}>
      {error ? <p className="text-xs text-amber-700 py-4">{error}</p> : !rows ? <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div> : (
        <div className="space-y-3">
          <p className="text-xs text-slate-500">{t('enrollDash.staff.summary', { visits: rows.length, registered: rows.filter((r) => r.registered).length, not: rows.filter((r) => !r.registered).length })}</p>
          <VisitStaffByRole rows={rows} branchName={branchName} t={t} />
        </div>
      )}
    </Panel>
  );
}
