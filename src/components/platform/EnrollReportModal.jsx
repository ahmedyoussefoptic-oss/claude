import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { FileText, X, Send, Link2, Copy, Check, ExternalLink, Loader2, Search, AlertTriangle, Printer } from 'lucide-react';
import { functions } from '../../config/firebase';
import { useUsers } from '../../hooks/useUsers';
import { printEnrollReport } from '../../utils/enrollReportPrint';

// «إصدار تقرير» on the registration dashboard (owner and system admins): keeps
// the report of what is on screen and gives its link, and — only when asked —
// sends it now on WhatsApp to the system accounts ticked here (the mobile on
// their profile), the way the daily reports go out but by hand
// (functions/enrollReport.js, template «enrollReport»).
export default function EnrollReportModal({ report: full, onClose }) {
  const { t, i18n } = useTranslation();
  const [chosen, setChosen] = useState(() => (full.sections || []).map((x) => x.id));
  const report = useMemo(() => ({ ...full, sections: full.sections.filter((x) => chosen.includes(x.id)) }), [full, chosen]);
  const users = useUsers();
  const [term, setTerm] = useState('');
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  const people = useMemo(() => users.filter((u) => u.active !== false)
    .filter((u) => !term.trim() || `${u.name || ''} ${u.email || ''}`.toLowerCase().includes(term.trim().toLowerCase()))
    .sort((a, b) => (!!b.phone - !!a.phone) || String(a.name || '').localeCompare(String(b.name || ''), 'ar')), [users, term]);

  const run = async (userIds) => {
    if (!report.sections.length) { setError(t('enrollReport.modal.needOne')); return; }
    if (userIds.length && !window.confirm(t('enrollReport.modal.confirm', { n: userIds.length }))) return;
    setBusy(true);
    setError(null);
    setRes(null);
    try {
      const { data } = await httpsCallable(functions, 'enrollReport')({ action: 'create', report, userIds });
      setRes({ ...data, asked: userIds.length });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(res.link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* the link is shown anyway */ }
  };
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4 border-b border-slate-100">
          <h3 className="font-bold text-slate-900 flex items-center gap-2"><FileText className="w-5 h-5 text-primary" />{t('enrollReport.modal.title')}</h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-500" /></button>
        </div>

        <div className="p-4 space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 text-sm space-y-1">
            <p><span className="text-slate-500">{t('enrollReport.modal.period')}: </span><b className="text-slate-900">{report.period}</b></p>
            {report.filters.length > 0 && <p className="text-slate-600">{report.filters.join(' · ')}</p>}
            <ul className="text-xs text-slate-500 list-disc ms-4 pt-1">{report.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-sm font-medium text-slate-700">{t('enrollReport.modal.sections')} <span className="text-xs text-slate-400">({chosen.length}/{full.sections.length})</span></p>
              <span className="text-xs flex gap-3"><button type="button" onClick={() => setChosen(full.sections.map((x) => x.id))} className="text-primary hover:underline">{t('enrollReport.modal.selectAll')}</button><button type="button" onClick={() => setChosen([])} className="text-slate-500 hover:underline">{t('enrollReport.modal.selectNone')}</button></span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {full.sections.map((x) => (
                <label key={x.id} className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm cursor-pointer transition ${chosen.includes(x.id) ? 'border-primary/40 bg-primary/5 text-slate-900' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}>
                  <input type="checkbox" checked={chosen.includes(x.id)} onChange={() => setChosen((c) => (c.includes(x.id) ? c.filter((y) => y !== x.id) : [...c, x.id]))} />
                  <span className="truncate">{x.title}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <p className="text-sm font-medium text-slate-700 mb-1.5">{t('enrollReport.modal.recipients')}</p>
            <div className="relative mb-2">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-2.5" />
              <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('enrollReport.modal.search')} className="w-full pr-8 pl-3 py-1.5 border border-slate-200 rounded-lg text-sm" />
            </div>
            <ul className="max-h-48 overflow-y-auto border border-slate-100 rounded-xl divide-y divide-slate-50">
              {people.map((u) => (
                <li key={u.id}>
                  <label className={`flex items-center gap-2 px-3 py-1.5 text-sm ${u.phone ? 'cursor-pointer hover:bg-slate-50' : 'opacity-50'}`}>
                    <input type="checkbox" disabled={!u.phone} checked={picked.includes(u.id)} onChange={() => toggle(u.id)} />
                    <span className="text-slate-800">{u.name || u.email}</span>
                    {!u.phone && <span className="text-xs text-slate-400">({t('enrollReport.modal.noPhone')})</span>}
                  </label>
                </li>
              ))}
              {!people.length && <li className="px-3 py-4 text-center text-sm text-slate-400">{t('enrollReport.modal.noUsers')}</li>}
            </ul>
            <p className="text-xs text-slate-500 mt-1.5">{t('enrollReport.modal.hint')}</p>
          </div>

          {error && <p className="text-sm text-rose-600 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" />{error}</p>}

          {res && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm space-y-2">
              <p className="font-medium text-emerald-800">{t('enrollReport.modal.issued')}</p>
              <div className="flex items-center gap-2">
                <input readOnly value={res.link} dir="ltr" onFocus={(e) => e.target.select()} className="flex-1 min-w-0 px-2 py-1 border border-emerald-200 rounded-lg bg-white text-xs" />
                <button type="button" onClick={copy} className="px-2.5 py-1 rounded-lg border border-emerald-300 bg-white text-emerald-700 text-xs flex items-center gap-1">{copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}{copied ? t('enrollReport.modal.copied') : t('enrollReport.modal.copy')}</button>
                <a href={res.link} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-lg border border-emerald-300 bg-white text-emerald-700 text-xs flex items-center gap-1"><ExternalLink className="w-3.5 h-3.5" />{t('enrollReport.modal.open')}</a>
              </div>
              {res.asked > 0 && (res.noTemplate
                ? <p className="text-amber-700">{t('enrollReport.modal.noTemplate')}</p>
                : <p className="text-slate-700">{t('enrollReport.modal.sent', { sent: res.sent, failed: res.failed })}</p>)}
              {res.skipped?.length > 0 && <p className="text-xs text-amber-700">{t('enrollReport.modal.skipped', { names: res.skipped.join('، ') })}</p>}
              {res.errors?.length > 0 && <ul className="text-xs text-rose-600 list-disc ms-4">{res.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-100 flex flex-wrap gap-2 justify-end">
          <button type="button" disabled={!report.sections.length} onClick={() => printEnrollReport(report, { t, i18n })} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2 disabled:opacity-50"><Printer className="w-4 h-4" />{t('enrollReport.modal.pdf')}</button>
          <button type="button" disabled={busy || !report.sections.length} onClick={() => run([])} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2 disabled:opacity-50">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}{t('enrollReport.modal.linkOnly')}
          </button>
          <button type="button" disabled={busy || !picked.length || !report.sections.length} onClick={() => run(picked)} className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium flex items-center gap-2 disabled:opacity-50">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}{t('enrollReport.modal.send', { n: picked.length })}
          </button>
        </div>
      </div>
    </div>
  );
}
