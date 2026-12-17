import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { Loader2, Save } from 'lucide-react';
import { functions } from '../../config/firebase';
import { PAY_REASONS, PAY_RESULTS } from './visitFlow';

const call = (data) => httpsCallable(functions, 'leadVisitFlow')(data).then((r) => r.data);

// The accountant's record of a finance meeting: why the family came, how it ended
// («تم التسجيل» moves the file to «تم التسجيل» at once), a note.
// Used in the visit dialog and on the accounting page (leadVisitFlow «accountingMeet»).
export default function AccountingForm({ visitId, acc, onSaved }) {
  const { t } = useTranslation();
  const [payReason, setPayReason] = useState(acc?.payReason || '');
  const [result, setResult] = useState(acc?.result || '');
  const [text, setText] = useState(acc?.comment || '');
  const [exceptionNote, setExceptionNote] = useState(acc?.exceptionNote || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const done = !!acc?.doneAt;
  const save = async () => {
    if (result === 'REGISTERED' && !window.confirm(t('accounting.registeredConfirm'))) return;
    setBusy(true);
    setError(null);
    try {
      const r = await call({ visitId, action: 'accountingMeet', payReason, result, text, exceptionNote });
      onSaved?.(r);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="bg-white/80 rounded-xl border border-white p-3 space-y-2.5" onClick={(e) => e.stopPropagation()}>
      <div>
        <p className="text-xs font-bold text-slate-700 mb-1.5">{t('accounting.reasonTitle')} <span className="text-red-500">*</span></p>
        <div className="flex flex-wrap gap-1.5">
          {PAY_REASONS.map((k) => (
            <button key={k} type="button" onClick={() => setPayReason(k)} className={`px-3 py-1.5 rounded-lg text-xs border ${payReason === k ? 'bg-amber-600 text-white border-amber-600 font-medium' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}>{t(`accounting.payReasons.${k}`)}</button>
          ))}
        </div>
      </div>
      {payReason === 'EXCEPTION' && (
        <div>
          <p className="text-xs font-bold text-slate-700 mb-1.5">{t('accounting.exceptionTitle')} <span className="text-red-500">*</span></p>
          <textarea rows={2} maxLength={1000} value={exceptionNote} onChange={(e) => setExceptionNote(e.target.value)} placeholder={t('accounting.exceptionPh')} className="w-full px-3 py-2 bg-white border border-amber-300 rounded-xl text-sm" />
        </div>
      )}
      <div>
        <p className="text-xs font-bold text-slate-700 mb-1.5">{t('accounting.resultTitle')} <span className="text-red-500">*</span></p>
        <div className="flex flex-wrap gap-1.5">
          {PAY_RESULTS.map((k) => (
            <button key={k} type="button" onClick={() => setResult(k)} className={`px-3 py-1.5 rounded-lg text-xs border ${result === k ? (k === 'REGISTERED' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-700 text-white border-slate-700') + ' font-medium' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}>{t(`accounting.results.${k}`)}</button>
          ))}
        </div>
        {result === 'REGISTERED' && <p className="text-[11px] text-emerald-700 mt-1">{t('accounting.registeredHint')}</p>}
      </div>
      <textarea rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('accounting.notePh')} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm" />
      {error && <p className="text-xs text-red-600">{error}</p>}
      <button type="button" disabled={busy || !payReason || !result || (payReason === 'EXCEPTION' && exceptionNote.trim().length < 3)} onClick={save} className="w-full py-2.5 rounded-xl text-sm font-medium text-white bg-amber-600 flex items-center justify-center gap-1.5 disabled:opacity-50">
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}{t(done ? 'accounting.update' : 'accounting.save')}
      </button>
    </div>
  );
}
