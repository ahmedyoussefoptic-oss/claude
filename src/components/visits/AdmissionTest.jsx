import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { FlaskConical, Check, X, Loader2 } from 'lucide-react';
import { functions } from '../../config/firebase';

// After a new customer's visit is finished: «هل تم اختبار القبول؟». «نعم» moves
// the children's files to «نتيجة القبول» (leadVisitAction → admissionTest);
// with more than one child the receptionist ticks who sat the test.
export default function AdmissionTest({ v, onChanged }) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const kids = v.kids || [];
  const [keys, setKeys] = useState(() => kids.map((k) => k.key));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const at = v.admissionTest;
  if (v.status !== 'ATTENDED') return null;
  if (!at && !kids.length) return null; // too old to ask (the children are only listed for the last two days)

  const send = async (taken, chosen) => {
    setBusy(taken ? 'yes' : 'no');
    setError(null);
    try {
      await httpsCallable(functions, 'leadVisitAction')({ visitId: v.id, action: 'admissionTest', taken, keys: chosen });
      setPicking(false);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };
  const yes = () => (kids.length > 1 && !picking ? setPicking(true) : send(true, picking ? keys : kids.map((k) => k.key)));
  const btn = 'px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 disabled:opacity-50';

  return (
    <div className={`mt-1.5 rounded-xl border p-2.5 text-xs space-y-1.5 ${at?.taken ? 'bg-emerald-50 border-emerald-200' : at ? 'bg-slate-50 border-slate-200' : 'bg-sky-50 border-sky-200'}`} onClick={(e) => e.stopPropagation()}>
      <p className={`font-bold flex items-center gap-1 ${at?.taken ? 'text-emerald-800' : at ? 'text-slate-700' : 'text-sky-900'}`}>
        <FlaskConical className="w-3.5 h-3.5" />
        {at ? (at.taken ? t('branchVisits.admission.done', { names: at.names?.length ? ` (${at.names.join('، ')})` : '' }) : t('branchVisits.admission.notTaken')) : t('branchVisits.admission.question')}
        {at?.byName && <span className="font-normal text-slate-500"> — {at.byName}</span>}
      </p>
      {(!at || !at.taken) && !picking && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={!!busy} onClick={yes} className={`${btn} bg-emerald-600 text-white`}>{busy === 'yes' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}{t('branchVisits.admission.yes')}</button>
          {!at && <button type="button" disabled={!!busy} onClick={() => send(false, [])} className={`${btn} bg-white border border-slate-300 text-slate-700`}>{busy === 'no' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}{t('branchVisits.admission.no')}</button>}
        </div>
      )}
      {picking && (
        <div className="space-y-1.5">
          <p className="text-slate-600">{t('branchVisits.admission.who')}</p>
          {kids.map((k) => (
            <label key={k.key} className="flex items-center gap-2 text-slate-800">
              <input type="checkbox" checked={keys.includes(k.key)} onChange={(e) => setKeys((l) => (e.target.checked ? [...l, k.key] : l.filter((x) => x !== k.key)))} />
              {k.name || '—'}{k.grade ? ` · ${k.grade}` : ''}
            </label>
          ))}
          <div className="flex gap-1.5">
            <button type="button" disabled={!!busy || !keys.length} onClick={() => send(true, keys)} className={`${btn} bg-emerald-600 text-white`}>{busy === 'yes' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}{t('branchVisits.admission.confirm')}</button>
            <button type="button" onClick={() => setPicking(false)} className={`${btn} bg-white border border-slate-300 text-slate-700`}>{t('common.cancel')}</button>
          </div>
        </div>
      )}
      {error && <p className="text-red-600">{error}</p>}
    </div>
  );
}
