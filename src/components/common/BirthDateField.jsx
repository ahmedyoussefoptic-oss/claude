import { useTranslation } from 'react-i18next';
import { ageText } from '../../utils/leadStudents';
import AgeFit from './AgeFit';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// A student's birth date with the age worked out under it as soon as it is typed.
// With `grade` (and `enrollFor`), it also says whether the age fits that grade by the Ministry's admission ages.
export default function BirthDateField({ value, onChange, required = false, inputCls, labelCls = 'block text-xs text-slate-600 mb-1', label, grade, enrollFor }) {
  const { t } = useTranslation();
  const today = new Date();
  const age = ageText(t, value);
  return (
    <div>
      {label !== false && <label className={labelCls}>{label || t('platform.leads.form.birthDate')}{required ? ' *' : ''}</label>}
      <input type="date" required={required} value={value || ''} onChange={(e) => onChange(e.target.value)} min={iso(new Date(today.getFullYear() - 25, 0, 1))} max={iso(today)} className={inputCls} />
      {age && <p className="text-[11px] text-emerald-700 mt-1">{t('platform.age.label')}: <b>{age}</b></p>}
      {age && grade !== undefined && <AgeFit birthDate={value} grade={grade} enrollFor={enrollFor} />}
    </div>
  );
}
