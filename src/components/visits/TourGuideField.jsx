import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { Pencil, Check, MapPin, Loader2 } from 'lucide-react';
import { functions } from '../../config/firebase';

const callFlow = (data) => httpsCallable(functions, 'leadVisitFlow')(data).then((r) => r.data);

// «القائم بالجولة المدرسية»: typed by hand by reception / the principal (leadVisitFlow «tourGuide»).
export default function TourGuideField({ v, onChanged }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(v.tourGuide || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const save = async (e) => {
    e.stopPropagation();
    setBusy(true);
    setError(null);
    try {
      await callFlow({ visitId: v.id, action: 'tourGuide', name: name.trim() });
      setEditing(false);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  if (!v.can?.manage && !v.tourGuide) return null;
  return (
    <div className="text-xs mt-1" onClick={(e) => e.stopPropagation()}>
      {editing ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus placeholder={t('branchVisits.tourGuide.placeholder')} className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white min-w-[12rem]" />
          <button type="button" disabled={busy} onClick={save} className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white flex items-center gap-1 disabled:opacity-50">{busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}{t('common.save')}</button>
          <button type="button" onClick={() => { setEditing(false); setName(v.tourGuide || ''); }} className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600">{t('common.cancel')}</button>
        </div>
      ) : (
        <p className="flex flex-wrap items-center gap-1.5 text-slate-600">
          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
          {v.tourGuide ? <span>{t('branchVisits.tourGuide.label')}: <b className="text-slate-800">{v.tourGuide}</b></span> : <span className="text-slate-400">{t('branchVisits.tourGuide.none')}</span>}
          {v.can?.manage && <button type="button" onClick={() => setEditing(true)} className="px-2 py-0.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"><Pencil className="w-3 h-3" />{t(v.tourGuide ? 'branchVisits.tourGuide.edit' : 'branchVisits.tourGuide.add')}</button>}
        </p>
      )}
      {error && <p className="text-red-600 mt-1">{error}</p>}
    </div>
  );
}
