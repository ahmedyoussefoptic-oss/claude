import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { Trash2, UserPlus, Armchair, Handshake, UserX, DoorOpen, Loader2, FolderOpen, MapPin, User, CalendarClock, GraduationCap, Briefcase, Calculator, Link2, Hash, Repeat, ClipboardList, Star, HeartHandshake, Copy, Send, Undo2 } from 'lucide-react';
import { functions } from '../../config/firebase';
import { formatMinutes } from '../../utils/duration';
import PhoneLink from '../common/PhoneLink';
import { ENROLL_FOR_STYLES } from '../../config/platform';
import VisitFlowDialog from './VisitFlowDialog';
import TourGuideField from './TourGuideField';
import AdmissionTest from './AdmissionTest';
import { FLOW_TRACKS, TOUR_REASONS, trackState, inMeetingNow, officersInMeeting } from './visitFlow';

// A new-registration visit (leadVisits) on «زيارات الفروع», as returned by
// listBranchLeadVisits: the family's appointment, arrival, who received
// them, or that they did not come (leadVisitAction).
export const LEAD_OPEN = ['REQUESTED', 'SCHEDULED', 'CONFIRMED'];
const minutesBetween = (a, b) => Math.max(0, Math.round((b - a) / 60000));
const call = (data) => httpsCallable(functions, 'leadVisitAction')(data);
const callFlow = (data) => httpsCallable(functions, 'leadVisitFlow')(data).then((r) => r.data);

export default function LeadVisitRow({ v, branchName, now, todayKey, platform, staff, onChanged }) {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'ar' ? ar : enUS;
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const [flowOpen, setFlowOpen] = useState(false);
  const waiting = v.status === 'ARRIVED';
  // The officer confirmed receipt: the family is in the meeting now, no longer waiting.
  const inMeeting = waiting && inMeetingNow(v.flow);
  const open = LEAD_OPEN.includes(v.status);
  const due = v.dayKey <= todayKey; // today's (or a past day's) appointment
  const time = (ms) => format(new Date(ms), 'h:mm a', { locale: dateLocale });

  const run = (action, confirmText) => async (e) => {
    e.stopPropagation();
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(action);
    setError(null);
    try {
      await call({ visitId: v.id, action });
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const remove = async (e) => {
    e.stopPropagation();
    if (!window.confirm(t('branchVisits.deleteVisit.confirm', { name: v.parentName }))) return;
    setBusy('delete');
    setError(null);
    try {
      await httpsCallable(functions, 'deleteLeadVisit')({ visitId: v.id });
      onChanged();
    } catch (err) {
      setError(err.message);
      setBusy('');
    }
  };

  // The parent's thank-you + rating message after the visit: send it again or copy its link.
  const [note, setNote] = useState('');
  const feedbackRun = (action) => async (e) => {
    e.stopPropagation();
    setBusy(action);
    setError(null);
    setNote('');
    try {
      const r = await callFlow({ visitId: v.id, action });
      if (action === 'link') { await navigator.clipboard.writeText(r.link); setNote(t('branchVisits.flow.feedback.copied')); }
      else setNote(r.wa === 'sent' ? t('branchVisits.flow.feedback.resent') : t('branchVisits.flow.feedback.resentNo', { why: '' }));
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };
  const flow = v.flow || { tracks: {} };
  const fb = v.status === 'ATTENDED' ? flow.feedback : null;
  const awaitingArrival = v.walkIn && open; // registered at the branch; reception has not confirmed yet
  const tone = inMeeting ? 'indigo' : waiting ? 'rose' : v.status === 'ATTENDED' ? 'teal' : v.status === 'NO_SHOW' ? 'slate' : v.status === 'REQUESTED' || awaitingArrival ? 'amber' : 'emerald';
  const pill = {
    rose: 'bg-rose-100 text-rose-700 border-rose-200', teal: 'bg-teal-100 text-teal-700 border-teal-200', slate: 'bg-slate-100 text-slate-600 border-slate-200',
    indigo: 'bg-indigo-100 text-indigo-700 border-indigo-200', amber: 'bg-amber-50 text-amber-700 border-amber-200', emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  }[tone];
  const Icon = waiting ? Armchair : v.status === 'ATTENDED' ? Handshake : v.status === 'NO_SHOW' ? UserX : UserPlus;
  const btn = 'px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 disabled:opacity-50';

  return (
    <li className={`p-4 flex flex-col md:flex-row md:items-center gap-3 border-s-4 border-emerald-500 ${inMeeting ? 'bg-indigo-50/50' : waiting ? 'bg-rose-50/40' : awaitingArrival ? 'bg-amber-50/40' : 'bg-emerald-50/30'}`}>
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${inMeeting ? 'bg-indigo-100 text-indigo-600' : waiting ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-700'}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0 space-y-0.5">
        <p className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
          {v.parentName}
          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-600 text-white inline-flex items-center gap-1"><UserPlus className="w-3 h-3" />{t('branchVisits.lead.badge')}</span>
          {v.queueNo && <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-600 text-white inline-flex items-center gap-1"><Hash className="w-3 h-3" />{t('branchVisits.queue.badge', { n: v.queueNo })}</span>}
          {v.walkIn && <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-emerald-700 border border-emerald-300 inline-flex items-center gap-1"><Link2 className="w-3 h-3" />{t('branchVisits.flow.walkInBadge')}</span>}
          {v.prior && (v.prior.count > 0
            ? <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-violet-50 text-violet-700 border border-violet-200 inline-flex items-center gap-1" title={v.prior.lastAt ? format(new Date(v.prior.lastAt), 'yyyy-MM-dd') : ''}><Repeat className="w-3 h-3" />{t('branchVisits.prior.before', { n: v.prior.count })}{v.prior.lastAt ? <> · <span dir="ltr">{format(new Date(v.prior.lastAt), 'dd/MM/yyyy')}</span></> : null}</span>
            : <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-sky-50 text-sky-700 border border-sky-200">{t('branchVisits.prior.first')}</span>)}
          {v.flow?.reason === 'INQUIRY' && <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-sky-50 text-sky-700 border border-sky-200">{t('branchVisits.flow.reasons.INQUIRY')}</span>}
          {v.enrollFor && <span className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${ENROLL_FOR_STYLES[v.enrollFor]}`}>{t(`platform.enrollFor.${v.enrollFor}`)}</span>}
          {v.phone && <PhoneLink phone={v.phone} className="text-sm font-normal text-slate-500" />}
        </p>
        <p className="text-sm text-slate-600">{t('branchVisits.lead.studentsLine', { students: v.students || '—', branch: branchName(v.branch) })}</p>
        <p className="text-sm text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
          <span className="flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" />{t(`platform.visits.types.${v.type}`, v.type)} — {v.at ? <>{format(new Date(v.at), 'EEEE d MMMM', { locale: dateLocale })} <span dir="ltr">{time(v.at)}</span></> : '—'}</span>
          {v.host && <span className="flex items-center gap-1"><User className="w-3.5 h-3.5" />{t('branchVisits.lead.host')}: {v.host}</span>}
          {v.assignedToName && <span>{t('branchVisits.lead.officer')}: {v.assignedToName}</span>}
          {v.leadCode && <span dir="ltr" className="font-mono text-xs">{v.leadCode}</span>}
        </p>
        {v.notes && <p className="text-xs text-slate-500">{v.notes}</p>}
        {v.status === 'ATTENDED' && v.metByName && <p className="text-sm font-medium text-teal-700 mt-1">{t('branchVisits.lead.receivedBy')}: {v.metByName}</p>}
        {v.academicMet && <p className="text-xs text-indigo-800 mt-0.5">{t('academicMeet.line', { name: v.academicMet.name })}: {v.academicMet.note}</p>}
        {v.academicSkipped && <p className="text-xs text-amber-800 mt-0.5">{t('academicMeet.skippedBy', { name: v.academicSkipped.byName })}</p>}
        {!['NO_SHOW'].includes(v.status) && <TourGuideField v={v} onChanged={onChanged} required={waiting && TOUR_REASONS.includes(flow.reason)} />}
        {(flow.reason || FLOW_TRACKS.some((tr) => flow.tracks?.[tr])) && (
          <p className="text-xs flex flex-wrap items-center gap-1.5 pt-1">
            {flow.reason && <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-emerald-800 inline-flex items-center gap-1"><ClipboardList className="w-3 h-3" />{t(`branchVisits.flow.reasons.${flow.reason}`)}</span>}
            {FLOW_TRACKS.filter((tr) => flow.tracks?.[tr]).map((tr) => {
              const st = trackState(flow.tracks[tr]);
              const Icon = tr === 'academic' ? GraduationCap : tr === 'accounting' ? Calculator : Briefcase;
              return <span key={tr} className={`px-2 py-0.5 rounded-md border inline-flex items-center gap-1 ${st === 'DONE' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : st === 'ACK' ? 'bg-sky-50 border-sky-200 text-sky-700' : 'bg-amber-50 border-amber-200 text-amber-700'}`}><Icon className="w-3 h-3" />{[flow.tracks[tr].userName, ...(tr === 'academic' ? (flow.tracks[tr].also || []).map((a) => a.userName) : [])].filter(Boolean).join('، ')} · {t(`branchVisits.flow.state.${st}`)}</span>;
            })}
          </p>
        )}
        <AdmissionTest v={v} onChanged={onChanged} />
        {fb && (
          <div className={`mt-1.5 rounded-xl border p-2.5 text-xs space-y-1 ${fb.submittedAt ? 'bg-amber-50/70 border-amber-200' : 'bg-violet-50 border-violet-200'}`}>
            {fb.submittedAt ? (
              <>
                <p className="font-bold text-amber-900 flex items-center gap-1"><Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />{t('branchVisits.flow.feedback.rated', { avg: fb.avg })}{fb.intent && <span className="font-normal text-slate-600"> · {t('branchVisits.flow.feedback.intent')}: {t(`visitFeedback.intents.${fb.intent}`)}</span>}</p>
                {fb.comment && <p className="text-slate-700">{t('branchVisits.flow.feedback.comment')}: {fb.comment}</p>}
              </>
            ) : (
              <>
                <p className="text-violet-900 flex items-center gap-1"><HeartHandshake className="w-3.5 h-3.5" />{t(`branchVisits.flow.feedback.wa.${fb.wa || 'skipped'}`)} · {t('branchVisits.flow.feedback.waiting')}</p>
                {v.can?.manage && (
                  <div className="flex flex-wrap gap-1.5">
                    <button disabled={!!busy} onClick={feedbackRun('resend')} className={`${btn} bg-violet-600 text-white`}>{busy === 'resend' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}{t('branchVisits.flow.feedback.resend')}</button>
                    <button disabled={!!busy} onClick={feedbackRun('link')} className={`${btn} bg-white border border-violet-300 text-violet-700`}>{busy === 'link' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}{t('branchVisits.flow.feedback.copyLink')}</button>
                  </div>
                )}
              </>
            )}
            {note && <p className="text-emerald-700">{note}</p>}
          </div>
        )}
      </div>
      <div className="md:text-left shrink-0 space-y-1">
        <span className={`inline-block px-2.5 py-1 rounded-md text-xs font-medium border ${pill}`}>{inMeeting ? t('branchVisits.flow.inMeeting') : awaitingArrival ? t('branchVisits.flow.waitingArrival') : t(`branchVisits.lead.status.${v.status}`, v.status)}</span>
        {v.status === 'REQUESTED' && <p className="text-[11px] text-amber-700 max-w-xs">{t('branchVisits.lead.requestedHint')}</p>}
        {v.arrivedAt && (
          <p className="text-xs text-slate-500">{t('branchVisits.lead.arrivedAt')} <span dir="ltr">{time(v.arrivedAt)}</span>{v.arrivedByName && ` · ${t('branchVisits.receivedBy', { name: v.arrivedByName })}`}</p>
        )}
        {waiting && !inMeeting && v.arrivedAt && <p className="text-xs font-bold text-rose-600">{t('branchVisits.waitingForText', { time: formatMinutes(minutesBetween(v.arrivedAt, now), t) })}</p>}
        {inMeeting && (() => {
          const started = Math.min(...FLOW_TRACKS.filter((tr) => flow.tracks?.[tr]?.ackAt && !flow.tracks[tr].doneAt).map((tr) => flow.tracks[tr].ackAt));
          return (
            <>
              <p className="text-xs font-bold text-indigo-700">{t('branchVisits.flow.inMeeting')}{officersInMeeting(flow).length > 0 && ` — ${officersInMeeting(flow).join('، ')}`}</p>
              <p className="text-[11px] text-slate-500">{t('branchVisits.flow.meetingSince', { time: formatMinutes(minutesBetween(started, now), t) })}{v.arrivedAt && ` · ${t('branchVisits.waitedText', { time: formatMinutes(minutesBetween(v.arrivedAt, started), t) })}`}</p>
            </>
          );
        })()}
        {v.status === 'ATTENDED' && v.metAt && (
          <p className="text-xs text-teal-700">
            {t('branchVisits.lead.receivedAt')} <span dir="ltr">{time(v.metAt)}</span>
            {v.arrivedAt && ` · ${t('branchVisits.waitedText', { time: formatMinutes(minutesBetween(v.arrivedAt, v.metAt), t) })}`}
          </p>
        )}
        {['ATTENDED', 'NO_SHOW'].includes(v.status) && v.statusByName && <p className="text-[11px] text-slate-400">{t('branchVisits.lead.recordedBy', { name: v.statusByName })}</p>}
        <div className="flex flex-wrap gap-1.5 md:justify-end">
          {((open && due) || v.status === 'NO_SHOW') && (
            <button disabled={!!busy} onClick={run('arrived')} className={`${btn} bg-rose-600 text-white`}>
              {busy === 'arrived' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <DoorOpen className="w-3.5 h-3.5" />}{t(v.walkIn ? 'branchVisits.flow.confirmArrival' : 'branchVisits.lead.arrived')}
            </button>
          )}
          {waiting && (
            <button disabled={!!busy} onClick={(e) => { e.stopPropagation(); setFlowOpen(true); }} className={`${btn} bg-teal-600 text-white`}>
              <ClipboardList className="w-3.5 h-3.5" />{t(v.can?.manage ? 'branchVisits.flow.manage' : 'branchVisits.flow.open')}
            </button>
          )}
          {waiting && !v.flow?.doneAt && !Object.keys(v.flow?.tracks || {}).length && (
            <button disabled={!!busy} onClick={run('undoArrived', t('branchVisits.lead.undoArrivedConfirm'))} className={`${btn} bg-white border border-amber-300 text-amber-800 hover:bg-amber-50`}>
              {busy === 'undoArrived' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Undo2 className="w-3.5 h-3.5" />}{t('branchVisits.lead.undoArrived')}
            </button>
          )}
          {open && v.at && v.at < now && (
            <button disabled={!!busy} onClick={run('noShow', t('branchVisits.lead.noShowConfirm'))} className={`${btn} bg-white border border-slate-300 text-slate-600 hover:bg-slate-50`}>
              {busy === 'noShow' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserX className="w-3.5 h-3.5" />}{t('branchVisits.lead.noShow')}
            </button>
          )}
          {v.can?.override && (
            <button disabled={!!busy} onClick={remove} className={`${btn} bg-white border border-rose-300 text-rose-700 hover:bg-rose-50`}>
              {busy === 'delete' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}{t('branchVisits.deleteVisit.button')}
            </button>
          )}
          {platform && v.leadId && (
            <Link to={`/platform/leads?openId=${v.leadId}`} onClick={(e) => e.stopPropagation()} className={`${btn} bg-white border border-primary/30 text-primary`}>
              <FolderOpen className="w-3.5 h-3.5" />{t('branchVisits.lead.openFile')}
            </Link>
          )}
        </div>
        {open && !due && (
          <p className="text-[11px] text-slate-400 flex items-center gap-1 md:justify-end"><MapPin className="w-3 h-3" />{t('branchVisits.lead.upcoming')}</p>
        )}
        {error && <p className="text-xs text-red-600 max-w-xs">{error}</p>}
      </div>
      {flowOpen && <VisitFlowDialog v={v} staff={staff} onClose={() => setFlowOpen(false)} onChanged={onChanged} />}
    </li>
  );
}
