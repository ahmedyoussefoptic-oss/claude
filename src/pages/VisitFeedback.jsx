import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { Loader2, Star, HeartHandshake, CheckCircle2, AlertTriangle, Smile, GraduationCap, Briefcase, DoorOpen, Lightbulb, Sparkles, ThumbsUp, Clock3, ThumbsDown } from 'lucide-react';
import { functions } from '../config/firebase';
import PublicHeader from '../components/common/PublicHeader';

const callF = (name, data) => httpsCallable(functions, name)(data).then((r) => r.data);
const CRITERIA_ICON = { reception: DoorOpen, academic: GraduationCap, admin: Briefcase, clarity: Lightbulb, overall: Sparkles };
const INTENTS = [
  { key: 'YES', icon: ThumbsUp, tone: 'border-emerald-300 bg-emerald-50 text-emerald-800', on: 'border-emerald-600 bg-emerald-600 text-white' },
  { key: 'THINKING', icon: Clock3, tone: 'border-amber-300 bg-amber-50 text-amber-800', on: 'border-amber-500 bg-amber-500 text-white' },
  { key: 'NO', icon: ThumbsDown, tone: 'border-slate-300 bg-slate-50 text-slate-700', on: 'border-slate-600 bg-slate-600 text-white' },
];
const STAR_TONE = ['', 'text-rose-500', 'text-orange-500', 'text-amber-400', 'text-lime-500', 'text-emerald-500'];

function Stars({ value, onChange, label }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-2" role="radiogroup" aria-label={label}>
      <div className="flex gap-1" dir="ltr">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n}`} onClick={() => onChange(n)} className="p-0.5 transition-transform active:scale-90">
            <Star className={`w-8 h-8 sm:w-9 sm:h-9 ${n <= value ? `${STAR_TONE[value]} fill-current` : 'text-slate-300'}`} />
          </button>
        ))}
      </div>
      <span className={`text-xs font-bold min-w-[3.5rem] text-end ${value ? STAR_TONE[value] : 'text-slate-300'}`}>{value ? t(`visitFeedback.scale.${value}`) : '—'}</span>
    </div>
  );
}

// «/visit-feedback/:token» — what the parent gets by WhatsApp after the
// visit: stars for the reception and the meetings they had, whether they mean
// to register, a comment. Stored on the visit and on the lead's timeline
// (functions/visitFlow.js).
export default function VisitFeedback() {
  const { token } = useParams();
  const { t } = useTranslation();
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [ratings, setRatings] = useState({});
  const [intent, setIntent] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  useEffect(() => { callF('visitFeedbackGet', { token }).then(setInfo).catch((err) => setLoadError(err.message)); }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await callF('visitFeedbackSubmit', { token, ratings, intent, comment });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const shell = (children) => (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-amber-50/40 relative">
      <PublicHeader width="max-w-xl" title={t('visitFeedback.title')} subtitle={info?.branch || undefined} icon={HeartHandshake} />
      <main className="relative z-10 px-4 py-6 flex flex-col items-center gap-4">{children}</main>
    </div>
  );

  if (loadError) return shell(<div className="w-full max-w-xl bg-white rounded-2xl border border-rose-100 shadow-sm p-6 text-center space-y-2"><AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" /><p className="text-slate-700 text-sm">{loadError}</p></div>);
  if (!info) return shell(<Loader2 className="w-7 h-7 animate-spin text-primary mt-10" />);

  if (done || info.submitted) {
    return shell(
      <div className="w-full max-w-xl bg-white rounded-3xl border border-emerald-100 shadow-lg shadow-emerald-100/50 p-8 text-center space-y-3">
        <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center"><CheckCircle2 className="w-9 h-9" /></div>
        <h2 className="text-xl font-extrabold text-slate-900">{t('visitFeedback.thanksTitle')}</h2>
        <p className="text-sm text-slate-600 leading-7">{t(done ? 'visitFeedback.thanksBody' : 'visitFeedback.already')}</p>
        <p className="text-sm font-bold text-primary">{t('visitFeedback.signature')}</p>
      </div>,
    );
  }

  return shell(
    <>
      <div className="w-full max-w-xl bg-white rounded-2xl border border-sky-100 shadow-sm p-5 space-y-2">
        <p className="font-bold text-slate-900 flex items-center gap-2"><Smile className="w-5 h-5 text-amber-500" />{t('visitFeedback.hello', { name: info.parent || t('visitFeedback.dearParent') })}</p>
        <p className="text-sm text-slate-600 leading-7">{t('visitFeedback.intro', { branch: info.branch })}</p>
        {info.reason && <p className="text-xs text-slate-500">{t('visitFeedback.visitLine', { reason: t(`branchVisits.flow.reasons.${info.reason}`) })}</p>}
      </div>

      <form onSubmit={submit} className="w-full max-w-xl space-y-4">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
          <p className="font-bold text-slate-900 text-sm">{t('visitFeedback.ratingsTitle')}</p>
          {info.criteria.map((k) => {
            const Icon = CRITERIA_ICON[k];
            const who = info.officers?.[k];
            return (
              <div key={k} className="space-y-1.5 pb-3 border-b border-slate-100 last:border-0 last:pb-0">
                <p className="text-sm text-slate-800 flex items-center gap-2"><span className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center"><Icon className="w-4 h-4" /></span><span className="font-medium">{t(`visitFeedback.criteria.${k}`)}</span>{who && <span className="text-xs text-slate-400">— {who}</span>}{k === 'overall' && <span className="text-red-500">*</span>}</p>
                <Stars value={ratings[k] || 0} onChange={(n) => setRatings((r) => ({ ...r, [k]: n }))} label={t(`visitFeedback.criteria.${k}`)} />
              </div>
            );
          })}
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-3">
          <p className="font-bold text-slate-900 text-sm">{t('visitFeedback.intentTitle')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {INTENTS.map(({ key, icon: Icon, tone, on }) => (
              <button key={key} type="button" onClick={() => setIntent(intent === key ? '' : key)} className={`py-3 px-2 rounded-xl border text-sm font-medium flex sm:flex-col items-center justify-center gap-2 transition-colors ${intent === key ? on : tone}`}>
                <Icon className="w-5 h-5" />{t(`visitFeedback.intents.${key}`)}
              </button>
            ))}
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">{t('visitFeedback.commentLabel')}</label>
            <textarea rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t('visitFeedback.commentPh')} className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" />
          </div>
        </div>

        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl p-2.5">{error}</p>}
        <button type="submit" disabled={busy || !ratings.overall} className="w-full py-3 rounded-2xl bg-gradient-to-l from-[#1f3c64] to-sky-600 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg shadow-sky-200/60">
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <HeartHandshake className="w-5 h-5" />}{t('visitFeedback.submit')}
        </button>
        <p className="text-[11px] text-slate-400 text-center">{t('visitFeedback.privacy')}</p>
      </form>
    </>,
  );
}
