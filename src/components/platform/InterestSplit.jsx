import { useTranslation } from 'react-i18next';
import { INTEREST_KEYS, interestOf } from '../../config/platform';

const TONE = {
  HIGH: ['text-emerald-700', 'bg-emerald-500', 'ring-emerald-400 bg-emerald-50'],
  MEDIUM: ['text-sky-700', 'bg-sky-500', 'ring-sky-400 bg-sky-50'],
  HESITANT: ['text-amber-700', 'bg-amber-500', 'ring-amber-400 bg-amber-50'],
  LOW: ['text-rose-700', 'bg-rose-500', 'ring-rose-400 bg-rose-50'],
  NONE: ['text-slate-600', 'bg-slate-400', 'ring-slate-400 bg-slate-100'],
};

// How a set of files splits by the family's interest: one box per level (and
// the files with none yet). `active` marks the level filtered on; onPick(key).
export default function InterestSplit({ rows, active = '', onPick }) {
  const { t } = useTranslation();
  const count = Object.fromEntries(INTEREST_KEYS.map((k) => [k, 0]));
  rows.forEach((l) => { count[interestOf(l)] += 1; });
  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
      {INTEREST_KEYS.map((k) => {
        const [text, bar, on] = TONE[k];
        const share = rows.length ? Math.round((100 * count[k]) / rows.length) : 0;
        return (
          <button key={k} type="button" aria-pressed={active === k} onClick={() => onPick(k)}
            className={`text-start rounded-xl border p-3 transition hover:shadow-sm ${active === k ? `ring-2 border-transparent ${on}` : 'bg-white border-slate-100'}`}>
            <p className="text-xs font-medium text-slate-600 leading-snug">{k === 'NONE' ? t('platform.leads.interestSplit.none') : t(`platform.leads.interest.${k}`)}</p>
            <p className="flex items-baseline justify-between gap-2 mt-1">
              <span className={`text-2xl font-extrabold tabular-nums ${text}`}>{count[k]}</span>
              <span className="text-xs text-slate-400 tabular-nums" dir="ltr">{share}%</span>
            </p>
            <span className="block h-1.5 rounded-full bg-slate-100 mt-2 overflow-hidden"><span className={`block h-full rounded-full ${bar}`} style={{ width: `${share}%` }} /></span>
          </button>
        );
      })}
    </div>
  );
}
