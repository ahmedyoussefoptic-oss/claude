import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Users, ChevronDown, Info } from 'lucide-react';
import { breakdown, headcountRows } from '../../utils/leadCounts';

// «أعداد العملاء الجدد» — the one place that spells out how the new customers are counted: customers
// (families) and students side by side for the total and for every state, with what each line means
// and how the numbers add up. See utils/leadCounts.js.
const TONE = {
  total: 'bg-slate-900 text-white', open: 'bg-indigo-50 text-indigo-800', enrolled: 'bg-emerald-50 text-emerald-800', lost: 'bg-rose-50 text-rose-700', unq: 'bg-slate-100 text-slate-700',
};

function Num({ n, unit, onClick, light }) {
  const body = (<><b className="text-base tabular-nums">{n}</b> <span className={`text-[11px] ${light ? 'text-white/70' : 'text-slate-500'}`}>{unit}</span></>);
  return onClick && n ? <button type="button" onClick={onClick} className="underline decoration-dotted underline-offset-4 hover:opacity-80">{body}</button> : <span>{body}</span>;
}

// leads = the files of the filters on screen · sched = { visits, families, students, rows } of the booked visits ahead (optional)
// onShow(title, rows) opens the files behind a figure (optional).
export default function HeadcountPanel({ leads, sched, onShow, defaultOpen = true, collapsible = false, className = '' }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultOpen);
  const B = useMemo(() => breakdown(leads), [leads]);
  const { main, extra } = useMemo(() => headcountRows(t, B, sched), [B, sched, t]);
  const sumFam = B.open.families + B.enrolled.families + B.lost.families + B.unq.families;
  const shared = sumFam - B.total.families;
  const row = (r) => {
    const light = r.k === 'total';
    const tone = TONE[r.k] || 'bg-white text-slate-700 border border-slate-100';
    const show = onShow ? (rows) => () => onShow(r.label, rows, r.note) : () => undefined;
    const rows = r.k === 'scheduled' ? sched?.rows : B[r.k]?.rows;
    return (
      <li key={r.k} className={`rounded-xl px-3.5 py-2.5 ${tone}`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span className={`font-bold text-sm ${r.strong ? 'text-base' : ''}`}>{r.label}</span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
            <Num n={r.families} unit={t('headcount.unitFam')} light={light} onClick={rows ? show(rows) : undefined} />
            <span className={light ? 'text-white/40' : 'text-slate-300'}>—</span>
            <Num n={r.students} unit={t('headcount.unitStu')} light={light} onClick={rows ? show(rows) : undefined} />
          </span>
        </div>
        <p className={`text-[11px] mt-0.5 leading-relaxed ${light ? 'text-white/70' : 'opacity-70'}`}>{r.note}</p>
      </li>
    );
  };

  return (
    <section className={`bg-white rounded-2xl border border-slate-100 shadow-sm ${className}`}>
      <button type="button" onClick={() => collapsible && setOpen((v) => !v)} className={`w-full flex items-center gap-3 px-4 py-3 text-start ${collapsible ? 'cursor-pointer' : 'cursor-default'}`}>
        <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0"><Users className="w-5 h-5" /></span>
        <span className="flex-1 min-w-0">
          <span className="block font-bold text-slate-900 text-sm">{t('headcount.title')}</span>
          <span className="block text-xs text-slate-500">{t('headcount.headline', { families: B.total.families, students: B.total.students })}</span>
        </span>
        {collapsible && <ChevronDown className={`w-5 h-5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />}
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3">
          <p className="text-[11px] text-slate-400 leading-relaxed">{t('headcount.subtitle')}</p>
          <ul className="space-y-2">{main.map(row)}</ul>
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-xl px-3 py-2 leading-relaxed">
            {t('headcount.sumOk', { open: B.open.students, enrolled: B.enrolled.students, lost: B.lost.students, unq: B.unq.students, total: B.total.students })}
            {shared > 0 && <span className="block text-amber-700 mt-1">{t('headcount.diff', { sum: sumFam, total: B.total.families, n: shared })}</span>}
          </p>
          <ul className="space-y-2 pt-1">{extra.map(row)}</ul>
          <details className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-xs text-slate-600">
            <summary className="cursor-pointer font-bold text-slate-700 flex items-center gap-1.5 select-none"><Info className="w-3.5 h-3.5" />{t('headcount.how.title')}</summary>
            <ol className="list-decimal ms-5 mt-2 space-y-1.5 leading-relaxed">{t('headcount.how.items', { returnObjects: true }).map((x) => <li key={x}>{x}</li>)}</ol>
          </details>
        </div>
      )}
    </section>
  );
}
