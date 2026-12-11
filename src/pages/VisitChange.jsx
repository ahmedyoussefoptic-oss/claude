import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { CalendarClock, CheckCircle2, AlertTriangle, Loader2, MessageCircle } from 'lucide-react';
import { functions } from '../config/firebase';
import PublicHeader from '../components/common/PublicHeader';
import AppointmentPicker, { formatAppointment } from '../components/appointments/AppointmentPicker';

const call = (data) => httpsCallable(functions, 'visitChange')(data).then((r) => r.data);

// «/visit-change/:id» — from the visit reminder: the family sees their
// appointment and picks another free slot of the branch (functions/visitChange.js).
export default function VisitChange() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const [visit, setVisit] = useState(null);
  const [slot, setSlot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const [picker, setPicker] = useState(0); // remounts the picker to re-read the free slots

  useEffect(() => {
    document.title = t('visitChange.title');
  }, [t]);
  useEffect(() => { call({ visitId: id }).then(setVisit).catch((e) => setError(e.message)); }, [id]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      setVisit(await call({ visitId: id, action: 'change', slot }));
      setDone(true);
    } catch (e) {
      setError(e.message);
      setSlot(null);
      setPicker((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  const branch = visit && t(`tripConsent.branchNames.${visit.branch}`, { defaultValue: visit.branchName });
  const contact = visit?.branch && (
    <a href={`/contact/VR-${visit.branch}`} className="inline-flex items-center gap-1.5 text-sm text-primary">
      <MessageCircle className="w-4 h-4" />{t('visitChange.contact')}
    </a>
  );

  return (
    <div className="relative min-h-screen bg-slate-50 flex flex-col">
      <PublicHeader width="max-w-xl" title={t('visitChange.title')} icon={CalendarClock} />
      <main className="relative z-10 flex-1 flex flex-col items-center p-4 md:p-6 gap-4">
        <h1 className="public-title text-2xl font-bold text-primary mt-2 text-center">{t('visitChange.title')}</h1>
        <div className="w-full max-w-xl bg-white p-6 rounded-2xl shadow-xl shadow-slate-200/50 border border-slate-100 space-y-4">
          {!visit ? (
            error ? <p className="text-sm text-red-600 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" />{error}</p>
              : <p className="text-sm text-slate-500 flex items-center justify-center gap-2"><Loader2 className="w-5 h-5 animate-spin" /></p>
          ) : (
            <>
              {done && (
                <div className="text-center">
                  <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-2"><CheckCircle2 className="w-7 h-7" /></div>
                  <h2 className="text-lg font-bold text-slate-900">{t('visitChange.done')}</h2>
                  {visit.pending && <p className="text-sm text-slate-600 mt-1">{t('visitChange.pending')}</p>}
                </div>
              )}
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 text-center">
                <p className="text-xs text-slate-500">{done ? t('visitChange.newTime') : t('visitChange.current')} — {branch}</p>
                <p className="text-lg font-bold text-slate-900 mt-1">{formatAppointment(visit.at, i18n.language)}</p>
              </div>
              {!done && visit.canChange && (
                <>
                  <AppointmentPicker key={picker} branch={visit.branch} value={slot} onChange={setSlot} />
                  <button type="button" disabled={busy || !slot} onClick={save} className="w-full py-3 bg-primary text-white rounded-xl font-medium flex items-center justify-center gap-2 disabled:opacity-60">
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}{t('visitChange.save')}
                  </button>
                </>
              )}
              {!done && !visit.canChange && <p className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-xl p-3">{visit.closed ? t('visitChange.closed') : t('visitChange.limit')}</p>}
              {error && <p className="text-sm text-red-600 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" />{error}</p>}
              <div className="text-center">{contact}</div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
