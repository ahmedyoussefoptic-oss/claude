import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { Loader2, Printer, AlertTriangle, GaugeCircle, ChevronDown } from 'lucide-react';
import { functions } from '../config/firebase';
import PublicHeader from '../components/common/PublicHeader';
import { printEnrollReport } from '../utils/enrollReportPrint';

const th = 'px-2 py-2 text-center font-medium text-slate-600 bg-slate-50 border-b border-slate-200 whitespace-nowrap';
const td = 'px-2 py-2 border-b border-slate-100 text-center tabular-nums';
const TONE = { emerald: ['#059669', '#ecfdf5'], sky: ['#0284c7', '#f0f9ff'], amber: ['#d97706', '#fffbeb'], rose: ['#e11d48', '#fff1f2'], violet: ['#7c3aed', '#f5f3ff'], teal: ['#0d9488', '#f0fdfa'], slate: ['#475569', '#f8fafc'] };
const PALETTE = ['#0284c7', '#10b981', '#8b5cf6', '#f59e0b', '#f43f5e', '#14b8a6', '#6366f1', '#d946ef'];

function Bars({ group }) {
  const max = Math.max(1, ...group.rows.map((r) => r.value));
  if (!group.rows.some((r) => r.value)) return null;
  return (
    <div>
      <p className="text-sm font-bold text-slate-700 mb-3">{group.title}</p>
      <ul className="space-y-3">
        {group.rows.map((r, i) => (
          <li key={i}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-slate-700">{r.label}</span>
              <span className="tabular-nums"><b className="text-slate-900">{r.value}</b>{group.total ? <span className="text-xs text-slate-400 ms-1.5">{Math.round((100 * r.value) / group.total)}%</span> : null}</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 mt-1.5 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.max(3, (100 * r.value) / max)}%`, background: PALETTE[i % PALETTE.length] }} /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Table({ tb }) {
  if (!tb.rows.length) return null;
  return (
    <div className="overflow-x-auto">
      {tb.title && <p className="text-sm font-bold text-slate-700 mb-2">{tb.title}</p>}
      <table className="w-full text-sm">
        <thead><tr>{tb.head.map((h, i) => <th key={i} className={`${th} ${i === 0 ? 'text-start' : ''}`}>{h}</th>)}</tr></thead>
        <tbody>{tb.rows.map((row, i) => <tr key={i}>{row.map((v, j) => <td key={j} className={`${td} ${j === 0 ? 'text-start font-medium' : ''}`}>{v}</td>)}</tr>)}</tbody>
        {tb.foot && <tfoot><tr className="bg-slate-50 font-bold">{tb.foot.map((v, j) => <td key={j} className={`${td} ${j === 0 ? 'text-start' : ''}`}>{v}</td>)}</tr></tfoot>}
      </table>
    </div>
  );
}

// The tables of a section sit behind a dropdown when the section already shows figures or bars.
function Details({ label, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-slate-100 bg-slate-50/50">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full flex items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-slate-700">
        {label}<ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="px-4 pb-4 space-y-5">{children}</div>}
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
        <header className="relative overflow-hidden w-full max-w-5xl rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-900 text-white p-5 md:p-7 shadow-xl shadow-slate-300/40">
          <div aria-hidden className="absolute -top-20 -start-10 w-64 h-64 rounded-full bg-sky-500/20 blur-3xl" />
          <div aria-hidden className="absolute -bottom-24 -end-10 w-72 h-72 rounded-full bg-emerald-500/20 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl md:text-3xl font-extrabold">{r.title}</h1>
              <p className="text-sm text-white/80 mt-2">{t('enrollReport.page.period')}: <b>{r.period}</b></p>
              {r.filters?.length > 0 && <p className="text-sm text-white/60">{r.filters.join(' · ')}</p>}
              {made && <p className="text-xs text-white/50 mt-2">{t('enrollReport.page.issued', { at: made })}{r.createdByName ? ` — ${r.createdByName}` : ''}</p>}
            </div>
            <button type="button" onClick={() => printEnrollReport(r, { t, i18n })} className="print:hidden px-4 py-2 rounded-xl bg-white/10 border border-white/20 hover:bg-white/20 text-sm flex items-center gap-2"><Printer className="w-4 h-4" />{t('enrollReport.page.pdf')}</button>
          </div>
          {r.lines?.length > 0 && <ul className="relative mt-4 space-y-1.5 text-sm text-white/85 list-disc ms-5">{r.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
        </header>

        {r.sections.map((s, i) => {
          const hasFigures = (s.kpis || []).length > 0 || (s.bars || []).some((g) => g.rows.some((x) => x.value));
          const tables = (s.tables || []).filter((tb) => tb.rows.length);
          return (
            <section key={i} className="w-full max-w-5xl bg-white p-5 md:p-6 rounded-3xl shadow-sm border border-slate-100 print:shadow-none print:break-inside-avoid">
              <h2 className="font-bold text-lg text-slate-900 flex items-center gap-2"><span className="w-1.5 h-5 rounded-full bg-primary" />{s.title}</h2>
              {s.hint && <p className="text-xs text-slate-400 mt-1">{s.hint}</p>}
              <div className="space-y-5 mt-4">
                {(s.kpis || []).length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                    {s.kpis.map((k, j) => {
                      const [fg, bg] = TONE[k.tone] || TONE.slate;
                      return (
                        <div key={j} className="rounded-2xl p-3 text-center border-t-4" style={{ background: bg, borderColor: fg }}>
                          <p className="text-xl md:text-2xl font-extrabold tabular-nums" style={{ color: fg }}>{k.value}</p>
                          <p className="text-xs text-slate-600 mt-0.5">{k.label}</p>
                          {k.sub && <p className="text-[11px] text-slate-400 mt-0.5">{k.sub}</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
                {(s.bars || []).length > 0 && <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">{s.bars.map((g, j) => <Bars key={j} group={g} />)}</div>}
                {tables.length > 0 && (hasFigures
                  ? <Details label={`${t('enrollReport.page.details')} (${tables.length})`}>{tables.map((tb, j) => <Table key={j} tb={tb} />)}</Details>
                  : tables.map((tb, j) => <Table key={j} tb={tb} />))}
              </div>
            </section>
          );
        })}
        <p className="text-xs text-slate-400 print:hidden">{t('enrollReport.page.note')}</p>
      </main>
    </div>
  );
}
