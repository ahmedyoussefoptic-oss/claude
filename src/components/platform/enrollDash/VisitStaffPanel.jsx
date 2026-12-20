import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, ChevronDown, ChevronUp, Users } from 'lucide-react';
import { Panel } from './widgets';
import PhoneLink from '../../common/PhoneLink';
import { staffTable, ratePct } from '../../../utils/visitStaff';

const day = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '');

// «القائمون بالجولات والمقابلات»: for each employee, the school tours and the
// academic / administrative meetings they ran, and how many of those families
// registered. `data` = visitMeetingsReport's answer (null while loading).
export function VisitStaffTable({ rows, branchName, t }) {
  const [open, setOpen] = useState('');
  const table = useMemo(() => staffTable(rows), [rows]);
  const th = 'px-2 py-2 text-center font-medium whitespace-nowrap';
  const td = 'px-2 py-2 text-center tabular-nums';
  if (!table.length) return <p className="text-sm text-slate-400 text-center py-8">{t('enrollDash.staff.none')}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-slate-500 text-xs">
          <tr>
            <th className="px-3 py-2 text-start font-medium">{t('enrollDash.staff.person')}</th>
            {['tour', 'academic', 'admin', 'meetings', 'registered', 'notRegistered', 'rate'].map((k) => <th key={k} className={th}>{t(`enrollDash.staff.col.${k}`)}</th>)}
          </tr>
        </thead>
        <tbody>
          {table.map((p) => [
            <tr key={p.name} className="border-t border-slate-50 hover:bg-slate-50/60 cursor-pointer" onClick={() => setOpen(open === p.name ? '' : p.name)}>
              <td className="px-3 py-2 text-slate-800 font-medium"><span className="flex items-center gap-1.5">{open === p.name ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}{p.name}</span></td>
              <td className={td}>{p.tour}</td><td className={td}>{p.academic}</td><td className={td}>{p.admin}</td>
              <td className={`${td} font-bold text-slate-900`}>{p.meetings}</td>
              <td className={`${td} text-emerald-700 font-medium`}>{p.registered}</td>
              <td className={`${td} text-amber-700`}>{p.notRegistered}</td>
              <td className={td}>{ratePct(p.registered, p.families)}</td>
            </tr>,
            open === p.name && (
              <tr key={`${p.name}-list`}>
                <td colSpan={8} className="px-3 pb-3">
                  <ul className="space-y-1.5">
                    {p.rows.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border border-slate-100 rounded-xl px-3 py-2 text-xs">
                        <span className={`px-2 py-0.5 rounded-md border ${r.registered ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>{t(r.registered ? 'visitMeetings.registered' : 'visitMeetings.notRegistered')}</span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">{r.roles.map((k) => t(`visitMeetings.kinds.${k}`)).join(' + ')}</span>
                        {r.tested && <span className={`px-2 py-0.5 rounded-md border ${r.tested === 'YES' ? 'bg-teal-50 text-teal-700 border-teal-200' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>{t('visitMeetings.admission')}: {t(`visitMeetings.tested.${r.tested}`)}</span>}
                        {r.leadId ? <Link to={`/platform/leads?openId=${r.leadId}`} target="_blank" className="font-medium text-slate-900 underline">{r.parent}</Link> : <span className="font-medium text-slate-900">{r.parent}</span>}
                        <span className="text-slate-500">{r.students}</span>
                        {r.phone && <PhoneLink phone={r.phone} className="text-xs text-slate-500" />}
                        <span className="text-slate-400 ms-auto">{branchName(r.branch)} · <span dir="ltr">{day(r.day)}</span></span>
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ),
          ])}
        </tbody>
      </table>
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
          <VisitStaffTable rows={rows} branchName={branchName} t={t} />
        </div>
      )}
    </Panel>
  );
}
