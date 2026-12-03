import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { RotateCcw, Loader2, Search, X } from 'lucide-react';
import { functions } from '../../config/firebase';
import { inputCls, btn } from '../platform/ui';

export function CallSearch({ value, onChange, count, className = '' }) {
  const { t } = useTranslation();
  return (
    <div className={`relative ${className}`}>
      <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={t('callTasks.search.placeholder')} className={`${inputCls} ps-9 pe-20`} />
      {value && (
        <span className="absolute top-1/2 -translate-y-1/2 end-2 flex items-center gap-1">
          {count != null && <span className="text-xs text-slate-400">{t('callTasks.search.count', { n: count })}</span>}
          <button type="button" onClick={() => onChange('')} className="p-1 text-slate-400 hover:text-slate-600" aria-label={t('common.close')}><X className="w-3.5 h-3.5" /></button>
        </span>
      )}
    </div>
  );
}

// «إعادة فتح»: a finished call back to pending, with an optional reason.
export function ReopenCall({ task, onDone }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await httpsCallable(functions, 'reopenCallTask')({ taskId: task.id, note: note.trim() });
      setOpen(false);
      setNote('');
      onDone?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  if (!open) {
    return <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }} className={`${btn.small} border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50`}><RotateCcw className="w-3.5 h-3.5" />{t('callTasks.reopen.button')}</button>;
  }
  return (
    <div className="mt-2 bg-indigo-50/60 border border-indigo-100 rounded-xl p-3 space-y-2 text-start whitespace-normal min-w-64" onClick={(e) => e.stopPropagation()}>
      <p className="text-sm font-bold text-slate-800">{t('callTasks.reopen.title')}</p>
      <p className="text-xs text-slate-500">{t('callTasks.reopen.hint')}</p>
      <textarea rows={2} autoFocus maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('callTasks.reopen.note')} className={inputCls} />
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex gap-1.5">
        <button type="button" disabled={busy} onClick={save} className={`${btn.small} bg-indigo-600 text-white`}>{busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}{t('callTasks.reopen.confirm')}</button>
        <button type="button" onClick={() => { setOpen(false); setError(null); }} className={`${btn.small} border border-slate-300 bg-white text-slate-700`}>{t('common.cancel')}</button>
      </div>
    </div>
  );
}
