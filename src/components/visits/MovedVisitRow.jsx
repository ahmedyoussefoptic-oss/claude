import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { CalendarClock, ArrowLeft } from 'lucide-react';
import PhoneLink from '../common/PhoneLink';

// An appointment that was moved to another time (listBranchLeadVisits → moved): kept on «زيارات الفروع»
// as a postponed appointment, read-only — the live appointment is the family's own row.
export default function MovedVisitRow({ v, branchName }) {
  const { t, i18n } = useTranslation();
  const loc = i18n.language === 'ar' ? ar : enUS;
  const when = (ms) => format(new Date(ms), 'd MMM yyyy — h:mm a', { locale: loc });
  return (
    <li className="px-4 py-3 bg-slate-50/70 flex items-start gap-3 opacity-90">
      <span className="mt-0.5 w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0"><CalendarClock className="w-4 h-4" /></span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium text-slate-700 flex flex-wrap items-center gap-x-2">
          {v.parentName || '—'}
          <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-medium">{t('branchVisits.moved.badge')}</span>
          {v.leadCode && <span className="text-[11px] font-mono text-slate-400" dir="ltr">{v.leadCode}</span>}
        </p>
        {v.students && <p className="text-sm text-slate-500">{v.students}</p>}
        <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span dir="ltr" className="line-through decoration-slate-400">{when(v.at)}</span>
          <ArrowLeft className="w-3.5 h-3.5 text-slate-400" />
          <span dir="ltr" className="font-medium text-slate-800">{when(v.movedTo)}</span>
          <span className="text-slate-400">{branchName(v.branch)}</span>
        </p>
        <p className="text-[11px] text-slate-500">{t(`branchVisits.moved.now.${['ATTENDED', 'ARRIVED', 'NO_SHOW'].includes(v.currentStatus) ? v.currentStatus : 'OPEN'}`)}{v.movedByName ? ` — ${t('branchVisits.moved.by', { name: v.movedByName })}` : ''}</p>
        {v.phone && <PhoneLink phone={v.phone} className="text-xs text-slate-500" />}
      </div>
    </li>
  );
}
