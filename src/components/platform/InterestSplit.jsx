import { useTranslation } from 'react-i18next';
import { INTEREST_KEYS, interestOf, ENROLL_FOR } from '../../config/platform';
import { headOf } from '../../utils/leadCounts';

const TONE = {
  HIGH: ['text-emerald-700', 'bg-emerald-500', 'ring-emerald-400 bg-emerald-50'],
  MEDIUM: ['text-sky-700', 'bg-sky-500', 'ring-sky-400 bg-sky-50'],
  HESITANT: ['text-amber-700', 'bg-amber-500', 'ring-amber-400 bg-amber-50'],
  LOW: ['text-rose-700', 'bg-rose-500', 'ring-rose-400 bg-rose-50'],
  NONE: ['text-slate-600', 'bg-slate-400', 'ring-slate-400 bg-slate-100'],
};
const ENROLL_KEYS = [...ENROLL_FOR, 'NONE'];
const enrollOf = (l) => (ENROLL_FOR.includes(l.enrollFor) ? l.enrollFor : 'NONE');

// How a set of files splits by the family's interest: one box per level (and
// the files with none yet). `active` marks the level filtered on; onPick(key).
// `byEnroll` (the enrollment dashboard): the boxes count students (families
// below), each split by what they register for — current year, second term,
// new year — and onPick(key, enrollKey) opens one part.
export default function InterestSplit({ rows, active = '', onPick, byEnroll = false }) {
  const { t } = useTranslation();
  const lists = Object.fromEntries(INTEREST_KEYS.map((k) => [k, []]));
  rows.forEach((l) => { lists[interestOf(l)].push(l); });
  const heads = byEnroll ? Object.fromEntries(INTEREST_KEYS.map((k) => [k, headOf(lists[k])])) : null;
  const countOf = (k) => (byEnroll ? heads[k].students : lists[k].length);
  const total = byEnroll ? headOf(rows).students : rows.length;
  const totals = byEnroll ? ENROLL_KEYS.map((e) => [e, headOf(rows.filter((l) => enrollOf(l) === e)).students]).filter(([e, n]) => n || e !== 'NONE') : [];
  return (
    <div>
      {byEnroll && (
        <p className="text-xs text-slate-600 mb-3 flex flex-wrap gap-x-4 gap-y-1">
          <b>{t('platform.leads.interestSplit.studentsBy')}</b>
          {totals.map(([e, n]) => <span key={e}>{t(`platform.enrollFor.short.${e}`)}: <b className="tabular-nums">{n}</b></span>)}
        </p>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {INTEREST_KEYS.map((k) => {
          const [text, bar, on] = TONE[k];
          const share = total ? Math.round((100 * countOf(k)) / total) : 0;
          return (
            <div key={k} className={`rounded-xl border transition hover:shadow-sm ${active === k ? `ring-2 border-transparent ${on}` : 'bg-white border-slate-100'}`}>
              <button type="button" aria-pressed={active === k} onClick={() => onPick(k)} className="w-full text-start p-3 pb-2">
                <p className="text-xs font-medium text-slate-600 leading-snug">{k === 'NONE' ? t('platform.leads.interestSplit.none') : t(`platform.leads.interest.${k}`)}</p>
                <p className="flex items-baseline justify-between gap-2 mt-1">
                  <span className={`text-2xl font-extrabold tabular-nums ${text}`}>{countOf(k)}</span>
                  <span className="text-xs text-slate-400 tabular-nums" dir="ltr">{share}%</span>
                </p>
                {byEnroll && <span className="block text-[11px] text-slate-400">{t('platform.leads.interestSplit.studentsOf', { families: heads[k].families })}</span>}
                <span className="block h-1.5 rounded-full bg-slate-100 mt-2 overflow-hidden"><span className={`block h-full rounded-full ${bar}`} style={{ width: `${share}%` }} /></span>
              </button>
              {byEnroll && (
                <div className="px-3 pb-3 space-y-0.5">
                  {ENROLL_KEYS.map((e) => {
                    const part = lists[k].filter((l) => enrollOf(l) === e);
                    if (e === 'NONE' && !part.length) return null;
                    return (
                      <button key={e} type="button" disabled={!part.length} onClick={() => onPick(k, e)} className="w-full flex items-center justify-between gap-2 rounded-md px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 disabled:opacity-50 disabled:hover:bg-transparent">
                        <span>{t(`platform.enrollFor.short.${e}`)}</span><b className="tabular-nums text-slate-800">{headOf(part).students}</b>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
