import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { Pencil, Check, MapPin, Loader2, AlertTriangle } from 'lucide-react';
import { functions } from '../../config/firebase';

const callFlow = (data) => httpsCallable(functions, 'leadVisitFlow')(data).then((r) => r.data);

// «القائم بالجولة المدرسية»: typed by hand by reception / the principal (leadVisitFlow «tourGuide»).
// Required to finish a visit that includes the school tour — unless a reason for having no guide is written.
export default function TourGuideField({ v, onChanged, required = false }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(v.tourGuide || '');
  const [noGuide, setNoGuide] = useState(!!v.tourGuideSkip);
  const [reason, setReason] = useState(v.tourGuideSkip?.reason || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // The branch's list (platform settings); «another name» keeps typing by hand possible.
  const guides = v.guides || [];
  const [other, setOther] = useState(!!v.tourGuide && !guides.includes(v.tourGuide));
  const save = async (e) => {
    e.stopPropagation();
    setBusy(true);
    setError(null);
    try {
      await callFlow({ visitId: v.id, action: 'tourGuide', ...(noGuide ? { name: '', skipReason: reason.trim() } : { name: name.trim() }) });
      setEditing(false);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  if (!v.can?.manage && !v.tourGuide && !v.tourGuideSkip) return null;
  const missing = required && !v.tourGuide && !v.tourGuideSkip;
  return (
    <div className="text-xs mt-1" onClick={(e) => e.stopPropagation()}>
      {editing ? (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {!noGuide && guides.length > 0 && (
              <select value={other ? '__other' : name} autoFocus onChange={(e) => { const x = e.target.value; setOther(x === '__other'); setName(x === '__other' ? '' : x); }} className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white min-w-[12rem]">
                <option value="">{t('branchVisits.tourGuide.pick')}</option>
                {guides.map((g) => <option key={g} value={g}>{g}</option>)}
                <option value="__other">{t('branchVisits.tourGuide.other')}</option>
              </select>
            )}
            {!noGuide && (other || !guides.length) && <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus placeholder={t('branchVisits.tourGuide.placeholder')} className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white min-w-[12rem]" />}
            <label className="flex items-center gap-1.5 text-slate-600 cursor-pointer"><input type="checkbox" checked={noGuide} onChange={(e) => setNoGuide(e.target.checked)} />{t('branchVisits.tourGuide.noGuide')}</label>
          </div>
          {noGuide && <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} autoFocus placeholder={t('branchVisits.tourGuide.reasonPh')} className="w-full px-2.5 py-1.5 border border-amber-300 rounded-lg text-xs bg-amber-50/50" />}
          <div className="flex gap-1.5">
            <button type="button" disabled={busy || (noGuide ? reason.trim().length < 3 : !name.trim())} onClick={save} className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white flex items-center gap-1 disabled:opacity-50">{busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}{t('common.save')}</button>
            <button type="button" onClick={() => { setEditing(false); setName(v.tourGuide || ''); setNoGuide(!!v.tourGuideSkip); setReason(v.tourGuideSkip?.reason || ''); }} className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600">{t('common.cancel')}</button>
          </div>
        </div>
      ) : (
        <p className="flex flex-wrap items-center gap-1.5 text-slate-600">
          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
          {v.tourGuide ? <span>{t('branchVisits.tourGuide.label')}: <b className="text-slate-800">{v.tourGuide}</b></span>
            : v.tourGuideSkip ? <span className="text-amber-800">{t('branchVisits.tourGuide.skipped', { reason: v.tourGuideSkip.reason })}</span>
              : <span className={missing ? 'text-amber-700 font-medium flex items-center gap-1' : 'text-slate-400'}>{missing && <AlertTriangle className="w-3.5 h-3.5" />}{t(missing ? 'branchVisits.tourGuide.required' : 'branchVisits.tourGuide.none')}</span>}
          {v.can?.manage && <button type="button" onClick={() => setEditing(true)} className="px-2 py-0.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"><Pencil className="w-3 h-3" />{t(v.tourGuide || v.tourGuideSkip ? 'branchVisits.tourGuide.edit' : 'branchVisits.tourGuide.add')}</button>}
        </p>
      )}
      {error && <p className="text-red-600 mt-1">{error}</p>}
    </div>
  );
}
