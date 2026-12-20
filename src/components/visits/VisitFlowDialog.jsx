import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { format } from 'date-fns';
import { GraduationCap, Briefcase, Calculator, BellRing, CheckCircle2, Loader2, Flag, RotateCcw, ClipboardCheck, AlertTriangle, UserPlus, X, HeartHandshake } from 'lucide-react';
import { functions } from '../../config/firebase';
import useAuthStore from '../../stores/useAuthStore';
import PhoneLink from '../common/PhoneLink';
import TourGuideField from './TourGuideField';
import AccountingForm from './AccountingForm';
import { FLOW_REASONS, FLOW_TRACKS, REASON_TRACKS, TOUR_REASONS, checksOf, requiredTracks, trackState } from './visitFlow';

const call = (data) => httpsCallable(functions, 'leadVisitFlow')(data).then((r) => r.data);
// Isolated (LRI … PDI) so the time keeps its order inside Arabic text.
const time = (ms) => (ms ? `\u2066${format(new Date(ms), 'h:mm a')}\u2069` : '');
const RATINGS = ['EXCELLENT', 'GOOD', 'FAIR', 'WEAK', 'ABSENT']; // functions/visitFlow.js
const TRACK_ICON = { academic: GraduationCap, admin: Briefcase, accounting: Calculator };
const TRACK_TONE = {
  academic: { box: 'border-indigo-200 bg-indigo-50/40', head: 'text-indigo-900', btn: 'bg-indigo-600' },
  admin: { box: 'border-sky-200 bg-sky-50/40', head: 'text-sky-900', btn: 'bg-sky-600' },
  accounting: { box: 'border-amber-200 bg-amber-50/40', head: 'text-amber-900', btn: 'bg-amber-600' },
};
const STATE_PILL = {
  SENT: 'bg-amber-50 text-amber-700 border-amber-200', ACK: 'bg-sky-50 text-sky-700 border-sky-200', DONE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

// One officer's part of the visit: who was notified, their confirmation, the
// meeting checklist, the comment and «finish my meeting».
function TrackCard({ track, v, staff, onRun, busy, onChanged }) {
  const { t } = useTranslation();
  const x = v.flow.tracks[track];
  const state = trackState(x);
  const Icon = TRACK_ICON[track];
  const tone = TRACK_TONE[track];
  const required = requiredTracks(v.flow).includes(track) || !!x;
  const [pick, setPick] = useState('');
  const [comment, setComment] = useState(x?.comment || '');
  const list = checksOf(track, v.flow.needsCerts);
  const doneCount = list.filter((k) => x?.checks?.[k]).length;
  const mine = v.can[track];
  const waText = x?.wa ? t(`branchVisits.flow.wa.${x.wa}`, x.wa) : '';
  const kids = track === 'academic' ? v.kids || [] : [];
  // More academic officers may join the academic meeting (optional).
  const { user } = useAuthStore();
  const also = track === 'academic' ? x?.also || [] : [];
  const myAlso = also.find((a) => a.userId === user?.uid);
  const [alsoPick, setAlsoPick] = useState('');
  const alsoFree = staff.filter((s) => s.id !== x?.userId && !also.some((a) => a.userId === s.id));
  const unrated = kids.filter((k) => !x?.evals?.[k.key]?.rating).length;
  const [kidNotes, setKidNotes] = useState({});
  const kidNote = (k) => kidNotes[k.key] ?? x?.evals?.[k.key]?.note ?? '';
  const evaluate = (k, patch) => onRun({ action: 'evaluate', track, key: k.key, rating: x?.evals?.[k.key]?.rating || '', note: kidNote(k), ...patch }, `eval-${k.key}`);

  return (
    <div className={`rounded-2xl border p-3.5 space-y-2.5 ${tone.box}`}>
      <div className="flex flex-wrap items-center gap-2">
        <p className={`font-bold text-sm flex items-center gap-1.5 ${tone.head}`}><Icon className="w-4 h-4" />{t(`branchVisits.flow.tracks.${track}`)}</p>
        <span className={`px-2 py-0.5 rounded-md text-[11px] border ${required ? 'bg-white text-slate-700 border-slate-300' : 'bg-white/60 text-slate-400 border-slate-200'}`}>{t(required ? 'branchVisits.flow.required' : 'branchVisits.flow.optional')}</span>
        {state !== 'NONE' && <span className={`px-2 py-0.5 rounded-md text-[11px] border ${STATE_PILL[state]}`}>{t(`branchVisits.flow.state.${state}`)}</span>}
      </div>

      {(!x || (v.can.manage && state !== 'DONE')) && v.can.manage && v.flow.reason && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-2">
            <select value={pick} onChange={(e) => setPick(e.target.value)} className="flex-1 min-w-[10rem] px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm">
              <option value="">{staff.length ? t('branchVisits.flow.pickStaff') : t('branchVisits.flow.noStaff')}</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}{s.jobTitle ? ` — ${s.jobTitle}` : ''}{s.other ? ` (${t('branchVisits.flow.otherBranch')})` : ''}</option>)}
            </select>
            <button type="button" disabled={!!busy || !(pick || x?.userId)} onClick={() => onRun({ action: 'notify', track, userId: pick || x?.userId }, `notify-${track}`)} className={`px-4 py-2 rounded-xl text-sm font-medium text-white flex items-center gap-1.5 disabled:opacity-50 ${tone.btn}`}>
              {busy === `notify-${track}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}{t(x ? (pick && pick !== x.userId ? 'branchVisits.flow.change' : 'branchVisits.flow.renotify') : 'branchVisits.flow.notify')}
            </button>
          </div>
          {!x && <p className="text-[11px] text-slate-500">{t('branchVisits.flow.notifyHint')}</p>}
        </div>
      )}
      {!x && !v.can.manage && <p className="text-xs text-slate-400">{t('branchVisits.flow.notNotified')}</p>}
      {!x && v.can.manage && !v.flow.reason && <p className="text-xs text-amber-700">{t('branchVisits.flow.pickReasonFirst')}</p>}

      {x && (
        <div className="text-xs text-slate-600 space-y-0.5">
          <p><b>{x.userName}</b> — {t('branchVisits.flow.notifiedAt', { time: time(x.notifiedAt), by: x.notifiedByName })}{x.notifyCount > 1 ? ` (×${x.notifyCount})` : ''}</p>
          {waText && <p className={x.wa === 'failed' ? 'text-rose-600' : 'text-slate-500'}>{waText}{x.wa === 'failed' && x.waError ? ` — ${x.waError}` : ''}{x.wa === 'skipped' && x.waWhy ? ` — ${t(`branchVisits.flow.waWhy.${x.waWhy}`, '')}` : ''}</p>}
          {x.ackAt && <p className="text-sky-700">{t('branchVisits.flow.ackedAt', { name: x.ackByName || x.userName, time: time(x.ackAt) })}</p>}
          {x.doneAt && <p className="text-emerald-700">{t('branchVisits.flow.doneAt', { name: x.doneByName || x.userName, time: time(x.doneAt) })}</p>}
        </div>
      )}

      {track === 'academic' && x && (also.length > 0 || (v.can.manage && state !== 'DONE')) && (
        <div className="rounded-xl bg-white/70 border border-indigo-100 p-2.5 space-y-1.5">
          <p className="text-xs font-bold text-indigo-900 flex items-center gap-1.5"><UserPlus className="w-3.5 h-3.5" />{t('branchVisits.flow.also.title')}<span className="font-normal text-slate-500">{t('branchVisits.flow.also.optional')}</span></p>
          {also.map((a) => (
            <div key={a.userId} className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
              <b>{a.userName}</b>
              <span className="text-slate-500">{t('branchVisits.flow.notifiedAt', { time: time(a.notifiedAt), by: a.notifiedByName })}</span>
              <span className={`px-1.5 py-0.5 rounded border ${a.ackAt ? STATE_PILL.ACK : STATE_PILL.SENT}`}>{a.ackAt ? t('branchVisits.flow.also.acked', { time: time(a.ackAt) }) : t('branchVisits.flow.state.SENT')}</span>
              {v.can.manage && state !== 'DONE' && <button type="button" disabled={!!busy} onClick={() => onRun({ action: 'removeAlso', userId: a.userId }, `rm-${a.userId}`)} className="text-rose-600 hover:underline flex items-center gap-0.5"><X className="w-3 h-3" />{t('branchVisits.flow.also.remove')}</button>}
            </div>
          ))}
          {myAlso && !myAlso.ackAt && (
            <button type="button" disabled={!!busy} onClick={() => onRun({ action: 'ack', track }, `ack-${track}`)} className={`w-full py-2 rounded-xl text-sm font-medium text-white flex items-center justify-center gap-1.5 disabled:opacity-50 ${tone.btn}`}>
              {busy === `ack-${track}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}{t('branchVisits.flow.ack')}
            </button>
          )}
          {v.can.manage && state !== 'DONE' && also.length < 3 && alsoFree.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <select value={alsoPick} onChange={(e) => setAlsoPick(e.target.value)} className="flex-1 min-w-[10rem] px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-sm">
                <option value="">{t('branchVisits.flow.also.pick')}</option>
                {alsoFree.map((s) => <option key={s.id} value={s.id}>{s.name}{s.jobTitle ? ` — ${s.jobTitle}` : ''}{s.other ? ` (${t('branchVisits.flow.otherBranch')})` : ''}</option>)}
              </select>
              <button type="button" disabled={!!busy || !alsoPick} onClick={() => { onRun({ action: 'addAlso', userId: alsoPick }, 'addAlso'); setAlsoPick(''); }} className={`px-3 py-1.5 rounded-xl text-sm font-medium text-white flex items-center gap-1.5 disabled:opacity-50 ${tone.btn}`}>
                {busy === 'addAlso' ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}{t('branchVisits.flow.also.add')}
              </button>
            </div>
          )}
          {also.length === 0 && <p className="text-[11px] text-slate-500">{t('branchVisits.flow.also.hint')}</p>}
        </div>
      )}

      {x && mine && !x.ackAt && (
        <button type="button" disabled={!!busy} onClick={() => onRun({ action: 'ack', track }, `ack-${track}`)} className={`w-full py-2.5 rounded-xl text-sm font-medium text-white flex items-center justify-center gap-1.5 disabled:opacity-50 ${tone.btn}`}>
          {busy === `ack-${track}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}{t('branchVisits.flow.ack')}
        </button>
      )}

      {x && track === 'accounting' && (mine || x.ackAt || x.doneAt) && (
        mine
          ? <AccountingForm visitId={v.id} acc={x} onSaved={onChanged} />
          : x.doneAt && <p className="text-xs text-slate-600">{t(`accounting.payReasons.${x.payReason}`)}{x.exceptionNote ? ` (${x.exceptionNote})` : ''} — {t(`accounting.results.${x.result}`)}{x.comment ? ` — ${x.comment}` : ''}</p>
      )}

      {x && track !== 'accounting' && (mine || x.ackAt) && (
        <div className="bg-white/80 rounded-xl border border-white p-3 space-y-2">
          <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5"><ClipboardCheck className="w-4 h-4" />{t('branchVisits.flow.checklist')}<span className="font-normal text-slate-400">{t('branchVisits.flow.checklistOptional')} · {t('branchVisits.flow.progress', { n: doneCount, total: list.length })}</span></p>
          {list.map((k) => (
            <label key={k} className={`flex items-start gap-2 text-sm py-0.5 ${mine && state !== 'DONE' ? 'cursor-pointer' : ''} ${k === 'certs' ? 'text-amber-800 font-medium' : 'text-slate-700'}`}>
              <input type="checkbox" className="mt-1" checked={!!x.checks?.[k]} disabled={!mine || state === 'DONE' || !!busy} onChange={(e) => onRun({ action: 'check', track, key: k, value: e.target.checked }, `check-${track}-${k}`)} />
              <span>{t(`branchVisits.flow.checks.${track}.${k}`)}</span>
            </label>
          ))}
          {kids.length > 0 && (
            <div className="space-y-1.5 border-t border-indigo-100 pt-2">
              <p className="text-xs font-bold text-indigo-900 flex items-center gap-1.5"><GraduationCap className="w-4 h-4" />{t('branchVisits.flow.eval.title')}<span className="text-red-500">*</span></p>
              {kids.map((k) => (
                <div key={k.key} className="rounded-xl border border-indigo-100 bg-white p-2 space-y-1.5">
                  <p className="text-sm font-medium text-slate-900">{k.name || t('branchVisits.flow.eval.noName')}{k.grade && <span dir="ltr" className="mx-2 text-xs text-slate-500">{k.grade}</span>}</p>
                  <div className="flex flex-wrap items-center gap-1">
                    {RATINGS.map((r) => (
                      <button key={r} type="button" disabled={!mine || state === 'DONE' || !!busy} aria-pressed={x.evals?.[k.key]?.rating === r} onClick={() => evaluate(k, { rating: r })}
                        className={`px-2.5 py-1 rounded-lg text-xs border disabled:cursor-default ${x.evals?.[k.key]?.rating === r ? 'bg-indigo-600 text-white border-indigo-600 font-medium' : 'bg-white text-slate-600 border-slate-200 disabled:opacity-60'}`}>
                        {t(`branchVisits.flow.eval.ratings.${r}`)}
                      </button>
                    ))}
                    {busy === `eval-${k.key}` && <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />}
                  </div>
                  {(mine || x.evals?.[k.key]?.note) && (
                    <input value={kidNote(k)} maxLength={300} readOnly={!mine || state === 'DONE'} placeholder={t('branchVisits.flow.eval.notePh')}
                      onChange={(e) => setKidNotes((m) => ({ ...m, [k.key]: e.target.value }))}
                      onBlur={() => { if (mine && state !== 'DONE' && kidNote(k) !== (x.evals?.[k.key]?.note || '')) evaluate(k, { note: kidNote(k) }); }}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs read-only:bg-slate-50" />
                  )}
                </div>
              ))}
              {mine && state !== 'DONE' && unrated > 0 && <p className="text-[11px] text-amber-700">{t('branchVisits.flow.eval.left', { n: unrated })}</p>}
            </div>
          )}
          {track === 'academic' && (
            <p className={`text-xs flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 ${v.flow.needsCerts ? 'bg-amber-50 border border-amber-200 text-amber-800' : 'text-slate-500'}`}>
              {v.flow.needsCerts && <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />}{t('branchVisits.flow.certsNote')}
            </p>
          )}
          <div>
            <label className="block text-xs text-slate-600 mb-1">{t(`branchVisits.flow.comment.${track}`)}{track === 'academic' && <span className="text-red-500"> *</span>}</label>
            <textarea rows={2} maxLength={1000} value={comment} readOnly={!mine || state === 'DONE'} onChange={(e) => setComment(e.target.value)}
              onBlur={() => { if (mine && state !== 'DONE' && comment !== (x.comment || '')) onRun({ action: 'comment', track, text: comment }, `comment-${track}`); }}
              placeholder={t('branchVisits.flow.commentPh')} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm read-only:bg-slate-50" />
          </div>
          {mine && state !== 'DONE' && (
            <button type="button" disabled={!!busy || (track === 'academic' && (comment.trim().length < 3 || unrated > 0))} onClick={() => onRun({ action: 'done', track, text: comment }, `done-${track}`)} className={`w-full py-2.5 rounded-xl text-sm font-medium text-white flex items-center justify-center gap-1.5 disabled:opacity-50 ${tone.btn}`}>
              {busy === `done-${track}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Flag className="w-4 h-4" />}{t('branchVisits.flow.done')}
            </button>
          )}
          {mine && state === 'DONE' && (
            <button type="button" disabled={!!busy} onClick={() => onRun({ action: 'reopen', track }, `reopen-${track}`)} className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5" />{t('branchVisits.flow.reopen')}</button>
          )}
        </div>
      )}
    </div>
  );
}

// The new-customer visit, step by step (see functions/visitFlow.js): reason,
// the academic and administrative officers, their meetings, and finishing.
export default function VisitFlowDialog({ v, staff, onClose, onChanged }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [skipAcademic, setSkipAcademic] = useState(false);
  const flow = v.flow;
  const canSkip = v.can.override && requiredTracks(flow).includes('academic') && !flow.tracks.academic?.doneAt;
  const skipping = canSkip && skipAcademic;
  const need = requiredTracks(flow).filter((tr) => !(skipping && tr === 'academic'));

  const run = async (data, key) => {
    setBusy(key);
    setError(null);
    setInfo(null);
    try {
      const res = await call({ visitId: v.id, ...data });
      if (data.action === 'notify' || data.action === 'addAlso') setInfo(res.wa === 'sent' ? t('branchVisits.flow.notifySent') : t('branchVisits.flow.notifyInApp', { why: t(`branchVisits.flow.waWhy.${res.why || 'template'}`, '') }));
      onChanged();
      if (data.action === 'finish') onClose();
      // The last meeting ended the visit by itself.
      else if (res?.finished) { window.alert(t('branchVisits.flow.autoFinished')); onClose(); }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const blocker = !flow.reason ? t('branchVisits.flow.pickReasonFirst')
    : need.some((tr) => !flow.tracks[tr]?.userId) ? t('branchVisits.flow.finishNeedNotify', { track: t(`branchVisits.flow.tracks.${need.find((tr) => !flow.tracks[tr]?.userId)}`) })
      : !need.every((tr) => flow.tracks[tr]?.doneAt) ? t('branchVisits.flow.finishNeedDone')
        : TOUR_REASONS.includes(flow.reason) && !v.tourGuide && !v.tourGuideSkip ? t('branchVisits.tourGuide.finishNeeds') : '';

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-[100] flex items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
      <div className="w-full max-w-2xl max-h-full overflow-y-auto bg-white rounded-2xl shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900 flex flex-wrap items-center gap-2"><UserPlus className="w-5 h-5 text-emerald-600" />{t('branchVisits.flow.title')}<span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-600 text-white">{t('branchVisits.flow.newCustomer')}</span>{v.queueNo && <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-600 text-white">{t('branchVisits.queue.badge', { n: v.queueNo })}</span>}</h3>
            <p className="text-sm text-slate-700 mt-1">{v.parentName}{v.phone && <PhoneLink phone={v.phone} className="text-sm text-slate-500 mr-2" />}</p>
            <p className="text-xs text-slate-500">{v.students}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"><X className="w-5 h-5" /></button>
        </div>

        <section className="space-y-2">
          <p className="text-sm font-bold text-slate-800">{t('branchVisits.flow.reasonTitle')}</p>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            {FLOW_REASONS.map((k) => (
              <button key={k} type="button" disabled={!v.can.manage || !!busy} onClick={() => run({ action: 'reason', reason: k }, `reason-${k}`)}
                className={`py-2.5 px-2 rounded-xl text-sm border text-center transition-colors disabled:cursor-default ${flow.reason === k ? 'bg-emerald-600 text-white border-emerald-600 font-medium' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 disabled:hover:bg-white'}`}>
                {busy === `reason-${k}` ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : t(`branchVisits.flow.reasons.${k}`)}
              </button>
            ))}
          </div>
          {flow.reason && <p className="text-[11px] text-slate-500">{REASON_TRACKS[flow.reason].length ? t('branchVisits.flow.reasonNeeds', { tracks: REASON_TRACKS[flow.reason].map((tr) => t(`branchVisits.flow.tracks.${tr}`)).join(' + ') }) : t('branchVisits.flow.reasonNeedsNone')}</p>}
        </section>

        {(v.can.manage || v.tourGuide || v.tourGuideSkip) && (
          <section className="rounded-2xl border border-slate-200 p-3.5">
            <TourGuideField v={v} onChanged={onChanged} required={TOUR_REASONS.includes(flow.reason)} />
          </section>
        )}

        <section className="space-y-3">
          {FLOW_TRACKS.map((track) => <TrackCard key={`${track}-${flow.tracks[track]?.userId || ''}`} track={track} v={v} staff={staff?.[track] || []} onRun={run} busy={busy} onChanged={onChanged} />)}
        </section>

        {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl p-2.5">{error}</p>}
        {info && <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl p-2.5">{info}</p>}

        {v.can.manage && (
          <section className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-sky-50 p-3.5 space-y-2">
            <p className="text-sm font-bold text-violet-900 flex items-center gap-1.5"><HeartHandshake className="w-4 h-4" />{t('branchVisits.flow.feedback.title')}</p>
            <p className="text-xs text-slate-700 leading-6 bg-white/80 rounded-xl p-2.5">{t('branchVisits.flow.feedback.preview')}</p>
            <p className="text-[11px] text-slate-500">{t('branchVisits.flow.feedback.autoHint')}</p>
          </section>
        )}

        <div className="border-t border-slate-100 pt-3 space-y-2">
          {canSkip && (
            <label className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 cursor-pointer">
              <input type="checkbox" checked={skipAcademic} onChange={(e) => setSkipAcademic(e.target.checked)} />{t('academicMeet.skip')}
            </label>
          )}
          {v.can.manage && blocker && <p className="text-xs text-amber-700 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" />{blocker}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-xl border border-slate-300 bg-white">{t('common.close')}</button>
            {v.can.manage && (
              <button type="button" disabled={!!busy || !!blocker} onClick={() => { if (window.confirm(t('branchVisits.flow.finishConfirm'))) run({ action: 'finish', ...(skipping ? { skipAcademic: true } : {}) }, 'finish'); }} className="px-5 py-2 text-sm rounded-xl bg-teal-600 text-white font-medium flex items-center gap-2 disabled:opacity-50">
                {busy === 'finish' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Flag className="w-4 h-4" />}{t('branchVisits.flow.finish')}
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-400 text-end">{t('branchVisits.flow.finishHint')}</p>
        </div>
      </div>
    </div>
  );
}
