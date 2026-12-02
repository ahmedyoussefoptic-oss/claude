import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { GraduationCap } from 'lucide-react';
import { useUsers } from '../../hooks/useUsers';

// The academic affairs staff of a branch (department ACADEMIC); those of
// every branch when the branch has none. Mirrors academicOfBranch on the server.
export function useAcademicStaff(branch) {
  const users = useUsers();
  return useMemo(() => {
    const academic = users.filter((u) => u.active !== false && u.department === 'ACADEMIC');
    const inBranch = academic.filter((u) => u.access === 'all' || (u.branches || []).includes(branch) || u.branch === branch);
    return (inBranch.length ? inBranch : academic).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
  }, [users, branch]);
}

// On the day of a new-registration visit the family must meet someone from
// the branch's academic affairs: who (drop-down) and their notes (required).
// `value` = { id, note }.
export default function AcademicMeeting({ branch, value, onChange, compact = false }) {
  const { t } = useTranslation();
  const staff = useAcademicStaff(branch);
  const cls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm';
  return (
    <div className={`rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 space-y-2 ${compact ? '' : ''}`}>
      <p className="text-xs font-bold text-indigo-900 flex items-center gap-1.5"><GraduationCap className="w-4 h-4" />{t('academicMeet.title')}</p>
      <div>
        <label className="block text-xs text-slate-600 mb-1">{t('academicMeet.who')} <span className="text-red-500">*</span></label>
        <select value={value.id} onChange={(e) => onChange({ ...value, id: e.target.value })} className={cls}>
          <option value="">{staff.length ? t('academicMeet.choose') : t('academicMeet.none')}</option>
          {staff.map((u) => <option key={u.id} value={u.id}>{u.name}{u.jobTitle ? ` — ${u.jobTitle}` : ''}</option>)}
        </select>
      </div>
      <div>
        <label className="block text-xs text-slate-600 mb-1">{t('academicMeet.note')} <span className="text-red-500">*</span></label>
        <textarea rows={2} maxLength={1000} value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} placeholder={t('academicMeet.notePh')} className={cls} />
      </div>
    </div>
  );
}

export const academicReady = (v) => !!v.id && v.note.trim().length >= 3;
