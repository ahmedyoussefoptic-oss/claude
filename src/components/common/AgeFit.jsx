import { useTranslation } from 'react-i18next';
import { CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { ageCheck } from '../../utils/ageRules';

const TONE = {
  OK: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  CONDITIONAL: 'bg-amber-50 border-amber-200 text-amber-900',
  YOUNG: 'bg-rose-50 border-rose-200 text-rose-800',
  OLD: 'bg-rose-50 border-rose-200 text-rose-800',
  INFO: 'bg-sky-50 border-sky-200 text-sky-900',
};

// Does the child's age fit the grade asked for, by the Ministry's admission
// ages («المراحل العمرية»)? Shown under the birth date as soon as it is typed.
export default function AgeFit({ birthDate, grade, enrollFor, compact = false }) {
  const { t } = useTranslation();
  const r = ageCheck(birthDate, grade, enrollFor);
  if (!r) return null;
  const fitsText = r.fits.length
    ? r.fits.map((g) => (g === 'G1' && r.olderThanG1 ? t('ageFit.g1Up') : t(`ageFit.grade.${g}`))).join(t('ageFit.or'))
    : r.condG1 ? t('ageFit.grade.G1') : '';
  const lines = [];
  let tone = 'INFO';
  if (r.verdict) {
    tone = r.verdict;
    lines.push(t(`ageFit.verdict.${r.verdict}`, { grade: t(`ageFit.grade.${grade}`) }));
    if (r.verdict === 'CONDITIONAL') lines.push(t('ageFit.condition'));
    if ((r.verdict === 'YOUNG' || r.verdict === 'OLD') && fitsText) lines.push(t('ageFit.suits', { grades: fitsText }));
    if (r.verdict === 'YOUNG' && r.tooYoung) lines.push(t('ageFit.tooYoung'));
  } else if (fitsText && !r.olderThanG1) {
    lines.push(t('ageFit.suits', { grades: fitsText }));
    if (r.condG1) lines.push(t('ageFit.condG1'));
  } else if (r.tooYoung) {
    lines.push(t('ageFit.tooYoung'));
  }
  if (!lines.length) return null;
  const Icon = tone === 'OK' ? CheckCircle2 : tone === 'INFO' ? Info : AlertTriangle;
  const source = r.official ? t('ageFit.source', { h: r.hijri, y: r.year }) : t('ageFit.estimate', { h: r.hijri, y: r.year });
  if (compact) return <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 text-xs leading-5 ${TONE[tone]}`} title={`${lines.join(' — ')} (${source})`}><Icon className="w-3 h-3" />{lines[0]}</span>;
  return (
    <div className={`mt-1.5 rounded-lg border px-2 py-1.5 text-[11px] leading-relaxed ${TONE[tone]}`}>
      <p className="flex items-start gap-1 font-medium"><Icon className="w-3.5 h-3.5 mt-0.5 shrink-0" />{lines[0]}</p>
      {lines.slice(1).map((x) => <p key={x} className="ps-4">{x}</p>)}
      <p className="ps-4 opacity-70">{source}</p>
    </div>
  );
}
