import { useTranslation } from 'react-i18next';
import { ENROLL_FOR } from '../../config/platform';

// «التسجيل لـ»: the second term of the current year, or the new academic year.
export default function EnrollForField({ value, onChange, required }) {
  const { t } = useTranslation();
  return (
    <fieldset>
      <legend className="block text-sm font-medium text-slate-700 mb-1">{t('platform.enrollFor.title')}{required && ' *'}</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {ENROLL_FOR.map((k) => (
          <label key={k} className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm cursor-pointer ${value === k ? 'border-primary bg-primary/5 text-primary font-medium' : 'border-slate-200 bg-white text-slate-700'}`}>
            <input type="radio" name="enrollFor" value={k} required={required} checked={value === k} onChange={() => onChange(k)} className="accent-primary" />
            {t(`platform.enrollFor.${k}`)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
