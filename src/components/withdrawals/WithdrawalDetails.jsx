import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { PenLine, Loader2, Printer, Phone, CalendarClock, CheckCircle2, PauseCircle, Crown, UserCheck, FolderCheck, Handshake, XCircle, Paperclip, MessageCircle, FileText, Trash2 } from 'lucide-react';
import { Modal, Field, Pill, inputCls, btn } from '../platform/ui';
import PhoneLink from '../common/PhoneLink';
import SignaturePad from '../common/SignaturePad';
import { callW, W_STATUS_STYLE, W_RELATIONS } from '../../config/withdrawals';
import { withdrawalFormHtml, execMemoHtml, openPrint, W_REASON_AR } from '../../utils/withdrawalForm';
import { fileToBase64, MAX_PUBLIC_FILE_BYTES } from '../../utils/publicSubmission';
import logo from '../../assets/logo.png';

const logoUrl = () => new URL(logo, window.location.origin).href;
const dt = (ms) => (ms ? format(ms, 'yyyy-MM-dd HH:mm') : '');
const local = (ms) => format(ms, "yyyy-MM-dd'T'HH:mm");
const fileOf = async (f) => (f ? { fileName: f.name, mimeType: f.type || 'application/octet-stream', base64Data: await fileToBase64(f) } : null);

// The school's copy of the official form: the request plus its part filled in.
export const printRequest = (r, siblings = []) => openPrint(withdrawalFormHtml({
  code: r.code, createdAt: r.createdAt, branchName: r.branchName, academicYear: r.academicYear, source: 'LINK', parent: r.parent,
  students: [r, ...siblings].map((x) => ({ code: x.code, name: x.student.name, id: x.student.id, gradeName: x.student.gradeName, className: x.student.className, section: x.student.section })),
  reasons: r.reasons, reasonNote: r.reasonNote, newSchool: r.newSchool, destination: r.destination, expectedDate: r.expectedDate, contactTime: r.contactTime, signatureUrl: r.signatureUrl, signedAt: r.signedAt,
}, { logoUrl: logoUrl(), office: r }));

// The branch's administrative manager and academic manager sign the request by
// hand (and write the comment after contacting the parent) before it can go to
// upper management for approval.
function SignoffFields({ sign, setSign, adminPad, acadPad, t }) {
  const nameCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm';
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-3">
      <p className="text-sm font-bold text-emerald-900 flex items-center gap-1.5"><PenLine className="w-4 h-4" />{t('withdrawals.signoff.title')}</p>
      <p className="text-xs text-slate-600">{t('withdrawals.signoff.hint')}</p>
      <div className="grid md:grid-cols-2 gap-3">
        {[['admin', adminPad], ['academic', acadPad]].map(([k, pad]) => (
          <div key={k} className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">{t(`withdrawals.signoff.${k}`)} <span className="text-red-500">*</span></label>
            <input value={sign[k]} onChange={(e) => setSign((s) => ({ ...s, [k]: e.target.value }))} placeholder={t('withdrawals.signoff.namePh')} className={nameCls} />
            <SignaturePad ref={pad} height={110} />
          </div>
        ))}
      </div>
    </div>
  );
}

// One request: the parent's form, every contact and decision, and what the
// viewer can do now (call / meet, decide, the CEO's decision, the file).
export default function WithdrawalDetails({ request: r, all = [], onClose, onChanged, onDeleted }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const [contact, setContact] = useState({ type: 'CALL', result: '', prevSchool: r.inquiry?.prevSchool || '', joinYear: r.inquiry?.joinYear || '' });
  const [meeting, setMeeting] = useState({ at: '', note: '' });
  const [dec, setDec] = useState({ decision: '', note: '', followUpAt: local(Date.now() + 2 * 86400e3), requests: '' });
  const [exec, setExec] = useState({ decision: '', note: '', followUpAt: local(Date.now() + 86400e3) });
  const [prepNote, setPrepNote] = useState('');
  const [prep, setPrep] = useState({ formReceived: false, clearanceReceived: false });
  const [sign, setSign] = useState({ admin: '', academic: '' });
  const adminPad = useRef(null);
  const acadPad = useRef(null);
  const [hand, setHand] = useState({ receiverName: r.parent?.name || '', relation: r.parent?.relation || 'FATHER', receiverId: '', hasLetter: !!r.letter, note: '' });
  const [handLetter, setHandLetter] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [retractNote, setRetractNote] = useState('');
  const pad = useRef(null);
  const siblings = all.filter((x) => x.id !== r.id && (r.siblings || []).some((s) => s.id === x.id));

  const act = (key, data) => async () => {
    setBusy(key);
    setError(null);
    try {
      const res = await callW('withdrawalAction', { id: r.id, ...data });
      onChanged?.(res.request);
      return true;
    } catch (err) { setError(err.message); return false; } finally { setBusy(''); }
  };
  const spin = (k) => busy === k && <Loader2 className="w-4 h-4 animate-spin" />;
  const ts = (v) => (v ? new Date(v).getTime() : 0);
  const execText = () => `${t('withdrawals.exec.shareTitle')}\n${r.code} — ${r.student.name} (${r.branchName})\n${t('withdrawals.parent')}: ${r.parent.name}\n${t('withdrawals.reasons')}: ${(r.reasons || []).map((k) => W_REASON_AR[k]).join('، ')}\n${t('withdrawals.exec.requests')}: ${r.decision?.requests || ''}`;

  const can = r.can || {};
  const signoffData = () => {
    if (adminPad.current?.isEmpty() || acadPad.current?.isEmpty()) { setError(t('withdrawals.signoff.signRequired')); return null; }
    return { admin: { name: sign.admin, signature: { mimeType: 'image/png', base64Data: adminPad.current.toPng() } }, academic: { name: sign.academic, signature: { mimeType: 'image/png', base64Data: acadPad.current.toPng() } } };
  };
  const signNamed = sign.admin.trim().length >= 3 && sign.academic.trim().length >= 3;
  const section = 'border border-slate-100 rounded-2xl p-4 space-y-2';

  return (
    <Modal
      title={<span className="flex flex-wrap items-center gap-2">{r.student.name}<Pill className={W_STATUS_STYLE[r.status]}>{t(`withdrawals.status.${r.status}`)}</Pill></span>}
      subtitle={<span><span dir="ltr">{r.code}</span> · {r.branchName} · <span dir="ltr">{[r.student.gradeName, r.student.className].filter(Boolean).join(' / ')}</span></span>}
      onClose={onClose}
      size="max-w-4xl"
      footer={(
        <>
          {r.status === 'EXEC' && <button type="button" onClick={() => openPrint(execMemoHtml(r, { logoUrl: logoUrl() }))} className={btn.ghost}><Crown className="w-4 h-4" />{t('withdrawals.exec.print')}</button>}
          {r.status === 'EXEC' && <a href={`https://wa.me/?text=${encodeURIComponent(execText())}`} target="_blank" rel="noreferrer" className={btn.ghost}><MessageCircle className="w-4 h-4" />{t('withdrawals.exec.send')}</a>}
          <button type="button" onClick={() => printRequest(r, siblings)} className={btn.ghost}><Printer className="w-4 h-4" />{t('withdrawals.printForm')}</button>
          <button type="button" onClick={onClose} className={btn.primary}>{t('common.close')}</button>
        </>
      )}
    >
      {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl p-3">{error}</p>}

      <div className="grid md:grid-cols-2 gap-3">
        <div className={section}>
          <p className="font-bold text-slate-800 text-sm">{t('withdrawals.parent')}</p>
          <p className="text-sm">{r.parent.name} <span className="text-slate-500">({t(`withdraw.relations.${r.parent.relation}`, r.parent.relation)})</span></p>
          <p className="text-sm flex flex-wrap items-center gap-2"><PhoneLink phone={r.parent.phone} />{r.parent.altPhone && <PhoneLink phone={r.parent.altPhone} />}</p>
          {r.registeredPhone && r.registeredPhone !== r.parent.phone && <p className="text-xs text-amber-700 flex flex-wrap items-center gap-1">{t('withdrawals.registeredPhone')} <PhoneLink phone={r.registeredPhone} /></p>}
          <p className="text-xs text-slate-500">{t('withdraw.parentId')}: <span dir="ltr">{r.parent.nationalId}</span> · {t('withdraw.contactTime')}: {t(`withdraw.contactTimes.${r.contactTime}`, '')}</p>
          {siblings.length > 0 && <p className="text-xs text-indigo-700">{t('withdrawals.siblings')}: {siblings.map((s) => s.student.name).join('، ')}</p>}
        </div>
        <div className={section}>
          <p className="font-bold text-slate-800 text-sm">{t('withdrawals.reasons')}</p>
          <div className="flex flex-wrap gap-1">{(r.reasons || []).map((k) => <Pill key={k} className="bg-slate-50 border-slate-200 text-slate-700">{W_REASON_AR[k]}</Pill>)}</div>
          {r.reasonNote && <p className="text-sm text-slate-700">{r.reasonNote}</p>}
          {r.destination && <p className="text-xs text-slate-700 font-medium">{t('withdraw.destination')}: {r.destination}</p>}
          <p className="text-xs text-slate-500">{t('withdraw.newSchool')}: {r.newSchool || '—'}</p>
          {r.inquiry ? <p className="text-xs text-slate-500">{t('withdrawals.inquiry.prevSchool')}: <b>{r.inquiry.prevSchool}</b> · {t('withdrawals.inquiry.joinYear')}: <b dir="ltr">{r.inquiry.joinYear}</b></p> : <p className="text-xs text-amber-700">{t('withdrawals.inquiry.missing')}</p>}
          <p className="text-xs text-slate-500">{t('withdraw.expectedDate')}: <span dir="ltr">{r.expectedDate}</span></p>
          <p className="text-xs flex flex-wrap gap-3">
            {r.letter?.fileUrl ? <a href={r.letter.fileUrl} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1"><Paperclip className="w-3.5 h-3.5" />{t('withdrawals.letter')}</a> : <span className="text-amber-700">{t('withdrawals.noLetter')}</span>}
            {r.signatureUrl && <a href={r.signatureUrl} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1"><FileText className="w-3.5 h-3.5" />{t('withdrawals.signature')}</a>}
          </p>
        </div>
      </div>

      <div className={section}>
        <p className="font-bold text-slate-800 text-sm">{t('withdrawals.assigned')}: <span className="font-normal">{r.assignedToNames.join('، ') || '—'}</span></p>
        {r.meeting && <p className="text-sm text-indigo-700 flex items-center gap-1.5"><CalendarClock className="w-4 h-4" />{t('withdrawals.meetingAt')} <span dir="ltr">{dt(r.meeting.at)}</span>{r.meeting.note ? ` — ${r.meeting.note}` : ''} <span className="text-slate-400">({r.meeting.byName})</span></p>}
        {r.contacts.length === 0 ? <p className="text-sm text-rose-600">{t('withdrawals.noContactYet')}</p> : (
          <ul className="space-y-1.5">
            {r.contacts.map((c) => (
              <li key={c.at} className="text-sm bg-slate-50 rounded-xl p-2.5">
                <p className="text-xs text-slate-500 flex items-center gap-1.5">{c.type === 'MEETING' ? <Handshake className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}{t(`withdrawals.contactTypes.${c.type}`)} · <span dir="ltr">{dt(c.at)}</span> · {c.byName}</p>
                <p className="text-slate-800 whitespace-pre-wrap">{c.result}</p>
              </li>
            ))}
          </ul>
        )}
        {r.decision && <p className="text-sm"><b>{t('withdrawals.decisionLabel')}:</b> {t(`withdrawals.decisions.${r.decision.type}`)}{r.decision.followUpAt ? <> — <span dir="ltr">{dt(r.decision.followUpAt)}</span></> : ''} <span className="text-slate-400">({r.decision.byName}, <span dir="ltr">{dt(r.decision.at)}</span>)</span>{(r.decision.requests || r.decision.note) && <span className="block text-slate-700 whitespace-pre-wrap">{r.decision.requests || r.decision.note}</span>}</p>}
        {r.signoff && (
          <div className="text-sm bg-emerald-50/60 border border-emerald-100 rounded-xl p-2.5 space-y-1.5">
            <p className="font-bold text-emerald-900 flex items-center gap-1.5"><PenLine className="w-4 h-4" />{t('withdrawals.signoff.done')} <span className="font-normal text-slate-400 text-xs">({r.signoff.byName}, <span dir="ltr">{dt(r.signoff.at)}</span>)</span></p>
            <p className="text-slate-800 whitespace-pre-wrap">{r.signoff.comment}</p>
            <div className="grid grid-cols-2 gap-2">{['admin', 'academic'].map((k) => (
              <div key={k} className="bg-white rounded-lg border border-emerald-100 p-1.5 text-center">
                <p className="text-[11px] text-slate-500">{t(`withdrawals.signoff.${k}`)}: <b className="text-slate-800">{r.signoff[k].name}</b></p>
                {r.signoff[k].signatureUrl && <img src={r.signoff[k].signatureUrl} alt="" className="h-12 mx-auto" />}
              </div>
            ))}</div>
          </div>
        )}
        {r.exec && <p className="text-sm text-violet-800"><b>{t('withdrawals.exec.title')}:</b> {t(`withdrawals.exec.decisions.${r.exec.decision}`)} — {r.exec.note} <span className="text-slate-400">({r.exec.byName})</span></p>}
        {r.file && <p className="text-sm text-teal-700"><b>{t('withdrawals.fileReady')}</b> <span dir="ltr">{dt(r.file.readyAt)}</span> — {r.file.preparedByName}{r.file.note ? ` · ${r.file.note}` : ''}</p>}
        {r.handover && <p className="text-sm text-slate-700"><b>{t('withdrawals.handedTo')}</b> {r.handover.receiverName} · <span dir="ltr">{dt(r.handover.at)}</span> · {r.handover.byName}{r.handover.signature?.fileUrl && <a href={r.handover.signature.fileUrl} target="_blank" rel="noreferrer" className="text-primary ms-2">{t('withdrawals.signature')}</a>}</p>}
        {r.retract && <p className="text-sm text-emerald-700"><b>{t('withdrawals.retract.done')}</b> <span dir="ltr">{dt(r.retract.at)}</span> — {r.retract.note} <span className="text-slate-400">({r.retract.byName})</span></p>}
        {r.cancel && <p className="text-sm text-slate-500">{t('withdrawals.cancelled')}: {r.cancel.reason} ({r.cancel.byName})</p>}
        {Object.entries(r.wa || {}).length > 0 && <p className="text-[11px] text-slate-400">{Object.entries(r.wa).map(([k, v]) => `${t(`withdrawals.wa.${k}`)}: ${t(`withdrawals.waState.${v.status}`, v.status)}`).join(' · ')}</p>}
      </div>

      {can.contact && (
        <div className="grid md:grid-cols-2 gap-3">
          <div className={section}>
            <p className="font-bold text-slate-800 text-sm">{t('withdrawals.logContact')}</p>
            <div className="grid grid-cols-2 gap-2">{['CALL', 'MEETING'].map((k) => <button key={k} type="button" onClick={() => setContact((c) => ({ ...c, type: k }))} className={`py-2 rounded-xl text-sm border ${contact.type === k ? 'bg-primary text-white border-primary' : 'bg-white border-slate-300'}`}>{t(`withdrawals.contactTypes.${k}`)}</button>)}</div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 space-y-2">
              <p className="text-xs font-bold text-amber-900">{t('withdrawals.inquiry.title')}</p>
              <label className="block text-xs text-slate-600">{t('withdrawals.inquiry.prevSchool')}
                <input value={contact.prevSchool} onChange={(e) => setContact((c) => ({ ...c, prevSchool: e.target.value }))} placeholder={t('withdrawals.inquiry.prevSchoolPh')} className={inputCls} />
              </label>
              <label className="block text-xs text-slate-600">{t('withdrawals.inquiry.joinYear')}
                <input value={contact.joinYear} onChange={(e) => setContact((c) => ({ ...c, joinYear: e.target.value }))} placeholder={t('withdrawals.inquiry.joinYearPh')} className={inputCls} dir="ltr" inputMode="numeric" />
              </label>
            </div>
            <textarea rows={3} value={contact.result} onChange={(e) => setContact((c) => ({ ...c, result: e.target.value }))} placeholder={t('withdrawals.resultPh')} className={inputCls} />
            <button type="button" disabled={!!busy || !contact.result.trim() || contact.prevSchool.trim().length < 2 || !/\d{4}/.test(contact.joinYear)} onClick={async () => { if (await act('contact', { action: 'contact', ...contact })()) setContact((c) => ({ type: 'CALL', result: '', prevSchool: c.prevSchool, joinYear: c.joinYear })); }} className={btn.primary}>{spin('contact')}{t('withdrawals.saveResult')}</button>
          </div>
          <div className={section}>
            <p className="font-bold text-slate-800 text-sm">{t('withdrawals.setMeeting')}</p>
            <input type="datetime-local" value={meeting.at} onChange={(e) => setMeeting((m) => ({ ...m, at: e.target.value }))} className={inputCls} dir="ltr" />
            <input value={meeting.note} onChange={(e) => setMeeting((m) => ({ ...m, note: e.target.value }))} placeholder={t('withdrawals.meetingNotePh')} className={inputCls} />
            <button type="button" disabled={!!busy || !meeting.at} onClick={act('meeting', { action: 'meeting', at: ts(meeting.at), note: meeting.note })} className={btn.ghost}>{spin('meeting')}<CalendarClock className="w-4 h-4" />{t('withdrawals.saveMeeting')}</button>
          </div>
        </div>
      )}

      {['NEW', 'THINKING'].includes(r.status) && (r.can && (can.contact || can.decide)) && (
        <div className={section}>
          <p className="font-bold text-slate-800 text-sm">{t('withdrawals.decideTitle')}</p>
          {!can.decide ? <p className="text-sm text-amber-700">{t('withdrawals.decideAfterContact')}</p> : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {[['APPROVE', CheckCircle2, 'bg-emerald-50 border-emerald-400 text-emerald-800 ring-2 ring-emerald-200'], ['THINK', PauseCircle, 'bg-amber-50 border-amber-400 text-amber-800 ring-2 ring-amber-200'], ['EXEC', Crown, 'bg-violet-50 border-violet-400 text-violet-800 ring-2 ring-violet-200'], ['RETAIN', UserCheck, 'bg-sky-50 border-sky-400 text-sky-800 ring-2 ring-sky-200']].map(([k, Icon, on]) => (
                  <button key={k} type="button" onClick={() => setDec((d) => ({ ...d, decision: k }))} className={`p-2.5 rounded-xl text-sm border flex flex-col items-center gap-1 text-center ${dec.decision === k ? on : 'bg-white border-slate-200 text-slate-700'}`}><Icon className="w-5 h-5" />{t(`withdrawals.decisions.${k}`)}</button>
                ))}
              </div>
              {dec.decision === 'THINK' && <Field label={t('withdrawals.followUpAt')} required><input type="datetime-local" value={dec.followUpAt} onChange={(e) => setDec((d) => ({ ...d, followUpAt: e.target.value }))} className={inputCls} dir="ltr" /></Field>}
              {dec.decision === 'EXEC' && <Field label={t('withdrawals.exec.requests')} required hint={t('withdrawals.exec.requestsHint')}><textarea rows={4} value={dec.requests} onChange={(e) => setDec((d) => ({ ...d, requests: e.target.value }))} className={inputCls} /></Field>}
              {dec.decision && dec.decision !== 'EXEC' && <Field label={t(dec.decision === 'RETAIN' ? 'withdrawals.retainNote' : dec.decision === 'APPROVE' ? 'withdrawals.signoff.comment' : 'withdrawals.decisionNote')} required={dec.decision === 'RETAIN' || dec.decision === 'APPROVE'}><textarea rows={2} value={dec.note} onChange={(e) => setDec((d) => ({ ...d, note: e.target.value }))} className={inputCls} /></Field>}
              {(dec.decision === 'APPROVE' || dec.decision === 'EXEC') && <SignoffFields sign={sign} setSign={setSign} adminPad={adminPad} acadPad={acadPad} t={t} />}
              {dec.decision === 'APPROVE' && <p className="text-xs text-slate-500">{t('withdrawals.approveHint')}</p>}
              <button type="button" disabled={!!busy || !dec.decision || ((dec.decision === 'APPROVE' || dec.decision === 'EXEC') && (!signNamed || (dec.decision === 'APPROVE' && dec.note.trim().length < 3)))} onClick={async () => {
                const needs = dec.decision === 'APPROVE' || dec.decision === 'EXEC';
                const signoff = needs ? signoffData() : undefined;
                if (needs && !signoff) return;
                await act('decide', { action: 'decide', decision: dec.decision, note: dec.note, requests: dec.requests, followUpAt: ts(dec.followUpAt), signoff })();
              }} className={btn.primary}>{spin('decide')}{t(dec.decision === 'APPROVE' || dec.decision === 'EXEC' ? 'withdrawals.signoff.submit' : 'withdrawals.saveDecision')}</button>
            </>
          )}
        </div>
      )}

      {can.exec && (
        <div className={`${section} border-violet-200 bg-violet-50/40`}>
          <p className="font-bold text-violet-900 text-sm flex items-center gap-1.5"><Crown className="w-4 h-4" />{t('withdrawals.exec.title')}</p>
          <p className="text-xs text-slate-500">{t('withdrawals.exec.onlyUpper')}</p>
          {r.decision?.requests && <p className="text-sm whitespace-pre-wrap text-slate-800 bg-white rounded-xl p-2.5 border border-violet-100">{r.decision.requests}</p>}
          {!r.signoff && <p className="text-sm text-amber-700">{t('withdrawals.exec.needSignoff')}</p>}
          <div className="grid grid-cols-3 gap-2">{['RETAIN', 'APPROVE', 'THINK'].filter((k) => k !== 'APPROVE' || r.signoff).map((k) => <button key={k} type="button" onClick={() => setExec((x) => ({ ...x, decision: k }))} className={`py-2 rounded-xl text-sm border ${exec.decision === k ? 'bg-violet-700 text-white border-violet-700' : 'bg-white border-slate-300'}`}>{t(`withdrawals.exec.decisions.${k}`)}</button>)}</div>
          {exec.decision === 'THINK' && <input type="datetime-local" value={exec.followUpAt} onChange={(e) => setExec((x) => ({ ...x, followUpAt: e.target.value }))} className={inputCls} dir="ltr" />}
          <textarea rows={2} value={exec.note} onChange={(e) => setExec((x) => ({ ...x, note: e.target.value }))} placeholder={t('withdrawals.exec.notePh')} className={inputCls} />
          <button type="button" disabled={!!busy || !exec.decision || !exec.note.trim()} onClick={act('exec', { action: 'exec', decision: exec.decision, note: exec.note, followUpAt: ts(exec.followUpAt) })} className={btn.primary}>{spin('exec')}{t('withdrawals.exec.save')}</button>
        </div>
      )}

      {can.signoff && (
        <div className={`${section} border-emerald-200`}>
          <p className="text-sm text-amber-700">{t('withdrawals.exec.needSignoff')}</p>
          <Field label={t('withdrawals.signoff.comment')} required><textarea rows={2} value={dec.note} onChange={(e) => setDec((d) => ({ ...d, note: e.target.value }))} className={inputCls} /></Field>
          <SignoffFields sign={sign} setSign={setSign} adminPad={adminPad} acadPad={acadPad} t={t} />
          <button type="button" disabled={!!busy || !signNamed || dec.note.trim().length < 3} onClick={async () => { const signoff = signoffData(); if (signoff) await act('signoff', { action: 'signoff', note: dec.note, signoff })(); }} className={btn.primary}>{spin('signoff')}{t('withdrawals.signoff.submitOnly')}</button>
        </div>
      )}

      {can.prepare && (
        <div className={`${section} border-teal-200`}>
          <p className="font-bold text-teal-900 text-sm flex items-center gap-1.5"><FolderCheck className="w-4 h-4" />{t('withdrawals.prepareTitle')}</p>
          <p className="text-xs text-slate-500">{t('withdrawals.prepareHint')}</p>
          <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-2.5">{t('withdrawals.noteBranch')}</p>
          {['formReceived', 'clearanceReceived'].map((k) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={prep[k]} onChange={(e) => setPrep((p) => ({ ...p, [k]: e.target.checked }))} />{t(`withdrawals.${k}`)}</label>)}
          <input value={prepNote} onChange={(e) => setPrepNote(e.target.value)} placeholder={t('withdrawals.prepareNotePh')} className={inputCls} />
          <button type="button" disabled={!!busy || !prep.formReceived || !prep.clearanceReceived} onClick={act('prepared', { action: 'prepared', note: prepNote, ...prep })} className={btn.primary}>{spin('prepared')}{t('withdrawals.fileIsReady')}</button>
        </div>
      )}

      {can.handover && (
        <div className={`${section} border-slate-300`}>
          <p className="font-bold text-slate-900 text-sm flex items-center gap-1.5"><Handshake className="w-4 h-4" />{t('withdrawals.handoverTitle')}</p>
          <div className="grid md:grid-cols-3 gap-2">
            <Field label={t('withdrawals.receiverName')} required><input value={hand.receiverName} onChange={(e) => setHand((h) => ({ ...h, receiverName: e.target.value }))} className={inputCls} /></Field>
            <Field label={t('withdraw.relation')}><select value={hand.relation} onChange={(e) => setHand((h) => ({ ...h, relation: e.target.value }))} className={inputCls}>{W_RELATIONS.map((k) => <option key={k} value={k}>{t(`withdraw.relations.${k}`)}</option>)}</select></Field>
            <Field label={t('withdrawals.receiverId')}><input inputMode="numeric" dir="ltr" value={hand.receiverId} onChange={(e) => setHand((h) => ({ ...h, receiverId: e.target.value }))} className={inputCls} /></Field>
          </div>
          {r.letter ? <p className="text-sm text-emerald-700">✓ {t('withdrawals.letterAttached')}</p> : (
            <div className="space-y-1">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hand.hasLetter} onChange={(e) => setHand((h) => ({ ...h, hasLetter: e.target.checked }))} />{t('withdrawals.letterBrought')}</label>
              <label className="flex items-center gap-2 text-sm text-primary cursor-pointer"><Paperclip className="w-4 h-4" />{handLetter ? handLetter.name : t('withdrawals.attachLetter')}<input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f && f.size > MAX_PUBLIC_FILE_BYTES) setError(t('tripConsent.fileTooBig')); else setHandLetter(f || null); }} /></label>
            </div>
          )}
          <p className="text-xs text-slate-600 bg-slate-50 rounded-xl p-2.5">{t('withdrawals.receiptText', { name: r.student.name })}</p>
          <SignaturePad ref={pad} height={130} />
          <button type="button" disabled={!!busy || !hand.receiverName.trim() || !(hand.hasLetter || handLetter || r.letter)} onClick={async () => {
            if (pad.current?.isEmpty()) { setError(t('withdraw.signRequired')); return; }
            await act('handover', { action: 'handover', ...hand, hasLetter: hand.hasLetter || !!r.letter, letter: await fileOf(handLetter), signature: { mimeType: 'image/png', base64Data: pad.current.toPng() } })();
          }} className={btn.primary}>{spin('handover')}{t('withdrawals.handoverSave')}</button>
        </div>
      )}

      {can.retract && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2">
          <p className="text-sm font-bold text-emerald-800 flex items-center gap-1.5"><UserCheck className="w-4 h-4" />{t('withdrawals.retract.title')}</p>
          <p className="text-xs text-slate-600">{t(r.status === 'EXEC' ? 'withdrawals.retract.hintExec' : 'withdrawals.retract.hint')}</p>
          <textarea value={retractNote} onChange={(e) => setRetractNote(e.target.value)} rows={2} placeholder={t('withdrawals.retract.ph')} className={inputCls} />
          <button type="button" disabled={!!busy || retractNote.trim().length < 3} onClick={() => { if (window.confirm(t('withdrawals.retract.confirm', { name: r.student.name }))) act('retract', { action: 'retract', note: retractNote })(); }} className={btn.primary}>{spin('retract')}<UserCheck className="w-4 h-4" />{t('withdrawals.retract.btn')}</button>
        </div>
      )}

      {can.cancel && (
        <div className="flex flex-wrap items-end gap-2">
          <input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder={t('withdrawals.cancelPh')} className={`${inputCls} flex-1`} />
          <button type="button" disabled={!!busy || !cancelReason.trim()} onClick={() => { if (window.confirm(t('withdrawals.cancelConfirm'))) act('cancel', { action: 'cancel', reason: cancelReason })(); }} className={btn.danger}>{spin('cancel')}<XCircle className="w-4 h-4" />{t('withdrawals.cancel')}</button>
        </div>
      )}

      {can.delete && (
        <div className="flex justify-end">
          <button type="button" disabled={!!busy} onClick={async () => {
            if (!window.confirm(t(r.status === 'HANDED' ? 'withdrawals.deleteConfirmHanded' : 'withdrawals.deleteConfirm', { name: r.student.name }))) return;
            setBusy('delete');
            setError(null);
            try { await callW('withdrawalDelete', { id: r.id }); onDeleted?.(r.id); onClose(); } catch (err) { setError(err.message); setBusy(''); }
          }} className={btn.danger}>{spin('delete')}<Trash2 className="w-4 h-4" />{t('withdrawals.deleteRequest')}</button>
        </div>
      )}

      <details className="text-xs text-slate-500">
        <summary className="cursor-pointer">{t('withdrawals.log')}</summary>
        <ul className="mt-2 space-y-0.5">{r.log.map((l, i) => <li key={i}><span dir="ltr">{dt(l.at)}</span> — {t(`withdrawals.logActions.${l.action}`, l.action)}{l.byName ? ` · ${l.byName}` : ''}{l.note ? ` — ${l.note}` : ''}</li>)}</ul>
      </details>
    </Modal>
  );
}
