import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HeartPulse, ShieldCheck, Loader2, CheckCircle2, AlertTriangle, Pill, Stethoscope, Phone } from 'lucide-react';
import { callClinic, C_BLOOD, C_RELATIONS } from '../config/clinic';
import PublicHeader from '../components/common/PublicHeader';

const inputCls = 'w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary';
const card = 'w-full max-w-xl bg-white rounded-2xl border border-slate-100 shadow-sm p-5';
const digits = (v) => String(v || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/\D/g, '');
const when = (ms) => new Intl.DateTimeFormat('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));

function Label({ children, required }) {
  return <label className="block text-sm font-medium text-slate-700 mb-1">{children}{required && <span className="text-red-500"> *</span>}</label>;
}

// «الملف الصحي للطالب» (/health, also from the clinic's WhatsApp notice): the
// parent proves the student's ID and the last 4 digits of the mobile number
// registered at the school, then updates the health profile, gives (or
// withdraws) the consent to basic medicine, and sees the clinic visits.
export default function ClinicParent() {
  const { t } = useTranslation();
  const [creds, setCreds] = useState({ studentId: '', last4: '' });
  const [view, setView] = useState(null);
  const [form, setForm] = useState(null);
  const [ack, setAck] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = async (fn) => { setBusy(true); setError(null); try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  const load = (v) => {
    setView(v);
    const p = v.profile;
    setForm({ allergies: p.allergies, chronic: p.chronic, medications: p.medications, bloodType: p.bloodType, medConsent: p.medConsent, emergency: { ...p.emergency } });
  };
  const verify = (e) => {
    e.preventDefault();
    run(async () => load(await callClinic('clinicParentLookup', { studentId: digits(creds.studentId), last4: digits(creds.last4) })));
  };
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      load(await callClinic('clinicParentSave', { studentId: digits(creds.studentId), last4: digits(creds.last4), profile: form, ack }));
      setSaved(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };
  const set = (k) => (e) => { setSaved(false); setForm((f) => ({ ...f, [k]: e.target.value })); };
  const setEm = (k) => (e) => { setSaved(false); setForm((f) => ({ ...f, emergency: { ...f.emergency, [k]: e.target.value } })); };

  return (
    <div className="relative min-h-screen bg-slate-50 flex flex-col">
      <PublicHeader width="max-w-xl" title={t('health.title')} icon={HeartPulse} />
      <main className="relative z-10 flex-1 flex flex-col items-center p-4 md:p-6 gap-4">
        <h1 className="public-title text-2xl font-bold text-slate-900 mt-4 flex items-center gap-2"><HeartPulse className="w-7 h-7 text-primary" />{t('health.title')}</h1>
        <p className="text-sm text-slate-500 text-center max-w-md">{t('health.subtitle')}</p>

        {!view ? (
          <>
            <form onSubmit={verify} className={`${card} space-y-4`}>
              <h2 className="font-bold text-slate-900 flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-primary" />{t('health.verifyTitle')}</h2>
              <div><Label required>{t('health.studentId')}</Label><input required inputMode="numeric" dir="ltr" value={creds.studentId} onChange={(e) => setCreds((c) => ({ ...c, studentId: e.target.value }))} className={inputCls} /></div>
              <div><Label required>{t('health.last4')}</Label><input required inputMode="numeric" maxLength={4} dir="ltr" placeholder="••••" value={creds.last4} onChange={(e) => setCreds((c) => ({ ...c, last4: e.target.value }))} className={inputCls} /></div>
              <p className="text-xs text-slate-500">{t('health.verifyHint')}</p>
              {error && <p className="text-sm text-red-600 flex items-center gap-1"><AlertTriangle className="w-4 h-4 shrink-0" />{error}</p>}
              <button disabled={busy} className="w-full py-3 bg-primary text-white rounded-xl font-medium flex items-center justify-center gap-2 disabled:opacity-60">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}{t('health.continue')}</button>
            </form>
            <div className={`${card} text-xs text-slate-500 leading-relaxed`}>{t('health.privacy')}</div>
          </>
        ) : (
          <form onSubmit={save} className="w-full max-w-xl space-y-4">
            <div className={card}>
              <p className="text-xs text-slate-500">{t('health.student')}</p>
              <p className="font-bold text-slate-900">{view.student.name}</p>
              <p className="text-xs text-slate-500">{[view.student.gradeName, view.student.className, view.student.branchName].filter(Boolean).join(' • ')}</p>
              {saved && <p className="mt-3 text-sm bg-emerald-50 border border-emerald-100 text-emerald-800 rounded-xl p-3 flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" />{t('health.saved')}</p>}
              {!view.profile.exists && <p className="mt-3 text-sm bg-amber-50 border border-amber-100 text-amber-800 rounded-xl p-3">{t('health.noProfile')}</p>}
            </div>

            <div className={`${card} space-y-3`}>
              <h2 className="font-bold text-slate-900 flex items-center gap-2"><Stethoscope className="w-5 h-5 text-primary" />{t('health.profileTitle')}</h2>
              <div><Label>{t('health.allergies')}</Label><textarea rows={2} value={form.allergies} onChange={set('allergies')} placeholder={t('health.allergiesPh')} className={inputCls} /></div>
              <div><Label>{t('health.chronic')}</Label><textarea rows={2} value={form.chronic} onChange={set('chronic')} placeholder={t('health.chronicPh')} className={inputCls} /></div>
              <div><Label>{t('health.medications')}</Label><textarea rows={2} value={form.medications} onChange={set('medications')} placeholder={t('health.medicationsPh')} className={inputCls} /></div>
              <div>
                <Label>{t('health.bloodType')}</Label>
                <select value={form.bloodType} onChange={set('bloodType')} className={inputCls} dir="ltr"><option value="">—</option>{C_BLOOD.map((b) => <option key={b} value={b}>{b}</option>)}</select>
              </div>
            </div>

            <div className={`${card} space-y-3`}>
              <h2 className="font-bold text-slate-900 flex items-center gap-2"><Phone className="w-5 h-5 text-primary" />{t('health.emergencyTitle')}</h2>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2"><Label>{t('health.emergencyName')}</Label><input value={form.emergency.name} onChange={setEm('name')} className={inputCls} /></div>
                <div><Label>{t('health.emergencyRelation')}</Label><select value={form.emergency.relation} onChange={setEm('relation')} className={inputCls}><option value="">—</option>{C_RELATIONS.map((r) => <option key={r} value={r}>{t(`clinic.relations.${r}`)}</option>)}</select></div>
                <div><Label>{t('health.emergencyPhone')}</Label><input inputMode="tel" dir="ltr" placeholder="05xxxxxxxx" value={form.emergency.phone} onChange={setEm('phone')} className={inputCls} /></div>
              </div>
            </div>

            <div className={`${card} space-y-3`}>
              <h2 className="font-bold text-slate-900 flex items-center gap-2"><Pill className="w-5 h-5 text-primary" />{t('health.consentTitle')}</h2>
              <label className="flex items-start gap-2 text-sm text-slate-700 leading-relaxed cursor-pointer">
                <input type="checkbox" className="mt-1 accent-primary" checked={form.medConsent} onChange={(e) => { setSaved(false); setForm((f) => ({ ...f, medConsent: e.target.checked })); }} />{t('health.consentText')}
              </label>
              <label className="flex items-start gap-2 text-sm text-slate-700 leading-relaxed cursor-pointer border-t border-slate-100 pt-3">
                <input type="checkbox" className="mt-1 accent-primary" checked={ack} onChange={(e) => setAck(e.target.checked)} />{t('health.ack')}
              </label>
              {error && <p className="text-sm text-red-600 flex items-center gap-1"><AlertTriangle className="w-4 h-4 shrink-0" />{error}</p>}
              <button disabled={busy || !ack} className="w-full py-3 bg-primary text-white rounded-xl font-medium flex items-center justify-center gap-2 disabled:opacity-60">{busy && <Loader2 className="w-4 h-4 animate-spin" />}{t('health.save')}</button>
            </div>

            <div className={`${card} space-y-2`}>
              <h2 className="font-bold text-slate-900">{t('health.visitsTitle')}</h2>
              {!view.visits.length ? <p className="text-sm text-slate-500">{t('health.noVisits')}</p> : view.visits.map((v) => (
                <div key={`${v.at}`} className="rounded-xl border border-slate-100 p-3 text-sm space-y-1">
                  <p className="text-xs text-slate-500"><span dir="ltr">{when(v.at)}</span> • {t(`clinic.kinds.${v.kind}`)}</p>
                  <p className="text-slate-800">{v.complaint}</p>
                  {v.temperature != null && <p className="text-xs text-slate-600">{t('clinic.temperature')}: <span dir="ltr">{v.temperature}°</span></p>}
                  {v.action && <p className="text-xs text-slate-600">{t('clinic.action')}: {v.action}</p>}
                  {v.medication && <p className="text-xs text-slate-600">{t('clinic.medication')}: {v.medication}</p>}
                  <p className="text-xs font-medium text-primary">{t(`clinic.outcomes.${v.outcome}`)}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-400 text-center">{t('health.privacy')}</p>
          </form>
        )}
      </main>
    </div>
  );
}
