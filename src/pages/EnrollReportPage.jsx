import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { Loader2, Printer, AlertTriangle, GaugeCircle } from 'lucide-react';
import { functions } from '../config/firebase';
import PublicHeader from '../components/common/PublicHeader';

const card = 'w-full max-w-5xl bg-white p-4 md:p-5 rounded-2xl shadow-sm border border-slate-200 print:shadow-none print:break-inside-avoid';
const th = 'px-2 py-1.5 text-center font-medium text-slate-600 bg-slate-50 border-b border-slate-200 whitespace-nowrap';
const td = 'px-2 py-1.5 border-b border-slate-100 text-center tabular-nums';
const TONE = { emerald: 'text-emerald-700', sky: 'text-sky-700', amber: 'text-amber-700', rose: 'text-rose-700', violet: 'text-violet-700', teal: 'text-teal-700', slate: 'text-slate-700' };

function Bars({ group }) {
  const max = Math.max(1, ...group.rows.map((r) => r.value));
  if (!group.rows.some((r) => r.value)) return null;
  return (
    <div>
      <p className="text-sm font-medium text-slate-700 mb-2">{group.title}</p>
      <ul className="space-y-2">
        {group.rows.map((r, i) => (
          <li key={i}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-slate-700">{r.label}</span>
              <span className="tabular-nums"><b className="text-slate-900">{r.value}</b>{group.total ? <span className="text-xs text-slate-400 ms-1.5">{Math.round((100 * r.value) / group.total)}%</span> : null}</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 mt-1 overflow-hidden"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, (100 * r.value) / max)}%` }} /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Table({ tb }) {
  if (!tb.rows.length) return null;
  return (
    <div>
      {tb.title && <p className="text-sm font-medium text-slate-700 mb-1">{tb.title}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr>{tb.head.map((h, i) => <th key={i} className={`${th} ${i === 0 ? 'text-start' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{tb.rows.map((row, i) => <tr key={i}>{row.map((v, j) => <td key={j} className={`${td} ${j === 0 ? 'text-start font-medium' : ''}`}>{v}</td>)}</tr>)}</tbody>
          {tb.foot && <tfoot><tr className="bg-slate-50 font-bold">{tb.foot.map((v, j) => <td key={j} className={`${td} ${j === 0 ? 'text-start' : ''}`}>{v}</td>)}</tr></tfoot>}
        </table>
      </div>
    </div>
  );
}

// «/enrollment-report/:token» — the registration-follow-up report the owner or
// a system admin issued by hand (and may have sent on WhatsApp). Read-only
// counts; the link expires after 30 days. No parent names, phones or IDs.
export default function EnrollReportPage() {
  const { t, i18n } = useTranslation();
  const { token } = useParams();
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    httpsCallable(functions, 'enrollReport')({ token }).then((x) => setR(x.data)).catch((err) => setError(err.message));
  }, [token]);

  if (error) return <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6"><p className="bg-white border border-rose-200 text-rose-700 rounded-2xl p-6 text-center max-w-md flex items-center gap-2"><AlertTriangle className="w-5 h-5 shrink-0" />{error}</p></div>;
  if (!r) return <div className="min-h-screen bg-slate-50 flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;

  const made = r.createdAt ? new Date(r.createdAt).toLocaleString(i18n.language === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }) : '';

  return (
    <div className="relative min-h-screen bg-slate-50 flex flex-col">
      <div className="print:hidden"><PublicHeader width="max-w-5xl" title={r.title} icon={GaugeCircle} /></div>
      <main className="relative z-10 flex-1 flex flex-col items-center p-3 md:p-6 gap-4">
        <div className={`${card} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">{r.title}</h1>
            <p className="text-sm text-slate-600 mt-1">{t('enrollReport.page.period')}: <b>{r.period}</b></p>
            {r.filters?.length > 0 && <p className="text-sm text-slate-500">{r.filters.join(' · ')}</p>}
            {made && <p className="text-xs text-slate-400 mt-1">{t('enrollReport.page.issued', { at: made })}{r.createdByName ? ` — ${r.createdByName}` : ''}</p>}
          </div>
          <button type="button" onClick={() => window.print()} className="print:hidden px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"><Printer className="w-4 h-4" />{t('enrollReport.page.print')}</button>
        </div>

        {r.sections.map((s, i) => (
          <section key={i} className={card}>
            <h2 className="font-bold text-slate-900 mb-1">{s.title}</h2>
            {s.hint && <p className="text-xs text-slate-500 mb-3">{s.hint}</p>}
            <div className="space-y-5 mt-2">
              {(s.kpis || []).length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                  {(s.kpis || []).map((k, j) => (
                    <div key={j} className="rounded-xl border border-slate-200 p-3 text-center">
                      <p className={`text-xl md:text-2xl font-bold tabular-nums ${TONE[k.tone] || TONE.slate}`}>{k.value}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{k.label}</p>
                      {k.sub && <p className="text-[11px] text-slate-400 mt-0.5">{k.sub}</p>}
                    </div>
                  ))}
                </div>
              )}
              {(s.bars || []).length > 0 && <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">{s.bars.map((g, j) => <Bars key={j} group={g} />)}</div>}
              {(s.tables || []).map((tb, j) => <Table key={j} tb={tb} />)}
            </div>
          </section>
        ))}
        <p className="text-xs text-slate-400 print:hidden">{t('enrollReport.page.note')}</p>
      </main>
    </div>
  );
}
