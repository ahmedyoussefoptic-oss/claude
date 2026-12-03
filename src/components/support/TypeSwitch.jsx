import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, Loader2 } from 'lucide-react';
import { otherTypes, typeLabel } from '../../config/support';

// Moving one student to another programme: a button when there is only one
// other, else a short list of the others.
export default function TypeSwitch({ type, disabled, busy, onPick }) {
  const { t } = useTranslation();
  const others = otherTypes(type);
  if (!others.length) return null;
  const cls = 'p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-60';
  if (others.length === 1) {
    return <button type="button" disabled={disabled} title={t('support.act.toType', { type: typeLabel(others[0]) })} onClick={() => onPick(others[0])} className={cls}>{busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowLeftRight className="w-3.5 h-3.5" />}</button>;
  }
  return (
    <span className={`relative inline-flex ${cls}`} title={t('support.act.toTypeAny')}>
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowLeftRight className="w-3.5 h-3.5" />}
      <select value="" disabled={disabled} onChange={(e) => e.target.value && onPick(e.target.value)} aria-label={t('support.act.toTypeAny')} className="absolute inset-0 opacity-0 cursor-pointer">
        <option value="">{t('support.act.toTypeAny')}</option>
        {others.map((x) => <option key={x} value={x}>{typeLabel(x)}</option>)}
      </select>
    </span>
  );
}
