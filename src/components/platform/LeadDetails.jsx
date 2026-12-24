import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { collection, addDoc, doc, updateDoc, onSnapshot, query, orderBy, Timestamp, increment, arrayUnion } from 'firebase/firestore';
import { MessageCircle, Pencil, Loader2, ChevronLeft, PauseCircle, XCircle, ListOrdered, RotateCcw, CheckCircle2, AlertTriangle, Paperclip, Upload, CalendarPlus, Trash2, Combine, Printer } from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { db, functions } from '../../config/firebase';
import useAuthStore from '../../stores/useAuthStore';
import { useBranches, useDepartments } from '../../hooks/useOrgData';
import { waLink } from '../../utils/whatsapp';
import { uploadStaffFile } from '../../utils/uploadStaffFile';
import { useSlaSettings } from '../../utils/businessTime';
import {
  LEAD_STAGES, LEAD_SIDE, lossReasonList, lossLabel, INTEREST_LEVELS, INTEREST_STYLES, ACTIVITY_TYPES, TEST_RESULTS, LEAD_DOCUMENTS, STAGE_COLORS, SIDE_STYLES, usePlatformSettings, branchLabel, ENROLL_FOR_STYLES,
} from '../../config/platform';
import { Modal, Field, Pill, inputCls, btn } from './ui';
import LeadForm from './LeadForm';
import MergeLeadsModal from './MergeLeadsModal';
import { RecordingPlayer, PullRecordingsButton } from './LeadRecordings';
import { printLeadFile } from '../../utils/leadPrint';
import { LeadVisitsSection, VisitForm } from './LeadVisits';
import { leadOpen, stageOverdue, followUpOverdue, onSiteNow, docsIncomplete, missingDocs, tsMs } from './leadUtils';
import PhoneLink from '../common/PhoneLink';
import NoAnswerWaButton from './NoAnswerWaButton';
import { schoolStageOf, ageText } from '../../utils/leadStudents';
import AgeFit from '../common/AgeFit';
import { contactCounts } from '../../utils/contactCounts';
import { logLeadTouch } from '../../utils/leadContact';
import { canOverrideVisit, isOwner } from '../../config/adminPermissions';
import AcademicMeeting, { academicReady, useAcademicStaff } from '../visits/AcademicMeeting';

const dtLocal = (ms) => format(new Date(ms), "yyyy-MM-dd'T'HH:mm");
const IDX = (s) => LEAD_STAGES.indexOf(s);
// The usual next stage. Fees may be paid before the documents come in:
// paid first → documents next; documents after paying → enrolment.
const nextStageOf = (l) => {
  const h = l.stageHistory || {};
  if (l.stage === 'PAYMENT' && !h.DOCUMENTS) return 'DOCUMENTS';
  if (l.stage === 'DOCUMENTS' && h.PAYMENT) return 'ENROLLED';
  return LEAD_STAGES[IDX(l.stage) + 1];
};

// One prospective family's file: stage progress, the next step with what it
// needs, side statuses, follow-up log and timeline.
// `family`: this family's files (same parent mobile), this one included — for the children count and the siblings.
export default function LeadDetails({ lead, family = null, dupes = [], allLeads = [], onOpenLead = null, onClose }) {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'ar' ? ar : enUS;
  const { user, userData } = useAuthStore();
  const branches = useBranches();
  const departments = useDepartments();
  const settings = usePlatformSettings();
  const slaCfg = useSlaSettings();
  const branchName = (id) => branchLabel(id, branches.find((b) => b.id === id)?.name);
  const deptName = (id) => departments.find((d) => d.id === id)?.name || id || '';
  const [activity, setActivity] = useState([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [panel, setPanel] = useState(null); // 'advance' | 'side' | null
  const [booking, setBooking] = useState(false);
  const nextStage = nextStageOf(lead);
  // The family's children: the count beside the parent's name, and the siblings in the other files
  // (this file's own students are listed under «الطلاب»).
  const famFiles = family && family.length ? family : [lead];
  const kids = famFiles.reduce((n, f) => n + Math.max(1, (f.students || []).length), 0);
  const sibRows = famFiles.filter((f) => f.id !== lead.id).flatMap((f) => ((f.students || []).length ? f.students : [{}]).map((st) => ({ s: st, f, same: false })));
  const [target, setTarget] = useState(nextStage);
  const academicStaff = useAcademicStaff(lead.branch);
  const [academic, setAcademic] = useState({ id: '', note: '' });
  const [skipAcademic, setSkipAcademic] = useState(false);
  // Reaching «visited» (or beyond it) without a recorded academic meeting needs one.
  const needsAcademic = !lead.academicMet && IDX(lead.stage) < IDX('VISITED') && IDX(target) >= IDX('VISITED');
  const openAdvance = (s) => { setTarget(s); setError(null); setPanel('advance'); };
  const open = leadOpen(lead);
  const defaultFollow = dtLocal(Math.max(Date.now() + 86400e3, tsMs(lead.nextFollowUp)));
  const [adv, setAdv] = useState({ visitAt: '', interest: lead.interest || '', testAt: '', testResult: '', academicNumber: '', amount: '', receipt: null, followUp: defaultFollow, note: '' });
  const [side, setSide] = useState({ status: 'POSTPONED', reason: 'PRICE', followUp: defaultFollow, note: '' });
  const [log, setLog] = useState({ type: 'CALL', text: '', followUp: defaultFollow });

  useEffect(() => onSnapshot(query(collection(db, 'leads', lead.id, 'activity'), orderBy('at', 'desc')), (snap) => {
    setActivity(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }, () => {}), [lead.id]);

  const removeLead = async () => {
    if (!window.confirm(t('platform.leads.deleteLead.confirm', { name: lead.parentName }))) return;
    setBusy(true);
    setError(null);
    try {
      await httpsCallable(functions, 'deleteLead')({ leadId: lead.id });
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  const by = () => ({ byName: userData?.name || '', byId: user.uid });
  const touch = (type) => logLeadTouch(lead.id, type, { ...by(), text: t(`platform.leads.touchText.${type}`) });
  // A possible duplicate (the same student in another family's file): not a duplicate, or close this file as one.
  const [merging, setMerging] = useState(null); // { other } | {} (find by code)
  const notDuplicate = (o) => write({ notDup: arrayUnion(o.id) }, { type: 'NOTE', text: t('platform.leads.dup.notDupLog', { code: o.code }) });
  const write = async (patch, act) => {
    setBusy(true);
    setError(null);
    try {
      const now = Timestamp.now();
      await updateDoc(doc(db, 'leads', lead.id), { ...patch, updatedAt: now });
      if (act) await addDoc(collection(db, 'leads', lead.id, 'activity'), { ...act, ...by(), at: now });
      setPanel(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // The family's interest, changed in one click from the file (kept in the timeline).
  const changeInterest = async (x) => {
    if (x === lead.interest) return;
    const name = (v) => (v ? t(`platform.leads.interest.${v}`) : '—');
    setAdv((a) => ({ ...a, interest: x }));
    await write({ interest: x }, { type: 'EDITED', text: `${t('platform.leads.form.interest')}: ${name(lead.interest)} ← ${name(x)}` });
  };

  const advance = async () => {
    const need = {
      VISIT_BOOKED: adv.visitAt, VISITED: adv.interest, TEST: adv.testAt, RESULT: adv.testResult,
    }[target];
    if (target === 'ENROLLED' && !canOverrideVisit(userData)) { setError(t('platform.leads.enrolledOwnerOnly')); return; }
    if (need === '' || (target !== 'ENROLLED' && !adv.followUp)) { setError(t('platform.leads.advanceMissing')); return; }
    if (needsAcademic && !skipAcademic && !academicReady(academic)) { setError(t('academicMeet.required')); return; }
    const manual = target !== nextStage;
    const met = needsAcademic && !skipAcademic ? { id: academic.id, name: academicStaff.find((u) => u.id === academic.id)?.name || '', note: academic.note.trim(), at: Timestamp.now(), byName: userData?.name || '', byId: user.uid } : null;
    const now = Timestamp.now();
    let receipt = null;
    if (adv.receipt) receipt = await uploadStaffFile('leads', lead.code, adv.receipt);
    const patch = {
      stage: target, stageEnteredAt: now, [`stageHistory.${target}`]: now, sideStatus: null, sideReason: '',
      ...(target !== 'ENROLLED' ? { nextFollowUp: Timestamp.fromDate(new Date(adv.followUp)), ...(lead.stage === 'ENROLLED' ? { enrolledAt: null } : {}) } : { nextFollowUp: null, enrolledAt: now }),
      ...(target === 'VISIT_BOOKED' ? { visitAt: Timestamp.fromDate(new Date(adv.visitAt)) } : {}),
      ...(target === 'VISITED' ? { interest: adv.interest, visitedAt: now } : {}),
      ...(target === 'TEST' ? { testAt: Timestamp.fromDate(new Date(adv.testAt)) } : {}),
      ...(target === 'RESULT' ? { testResult: adv.testResult } : {}),
      ...(met ? { academicMet: met } : {}),
      ...(needsAcademic && !lead.visitedAt ? { visitedAt: now } : {}),
      ...(receipt ? { paymentReceipt: receipt } : {}),
      ...(adv.amount ? { paidAmount: Number(adv.amount) || 0 } : {}),
    };
    const text = [t(`platform.leads.stages.${target}`), manual ? t('platform.leads.manualTag') : '', met ? `${t('academicMeet.line', { name: met.name })}: ${met.note}` : '', needsAcademic && skipAcademic ? t('academicMeet.skippedBy', { name: userData?.name || '' }) : '', adv.note.trim()].filter(Boolean).join(' — ');
    await write(patch, { type: 'STAGE', stage: target, text });
  };

  const setSideStatus = async () => {
    if (side.status !== 'LOST' && side.status !== 'UNQUALIFIED' && !side.followUp) { setError(t('platform.leads.advanceMissing')); return; }
    await write({
      sideStatus: side.status, sideReason: side.status === 'LOST' ? side.reason : side.note.trim(), sideAt: Timestamp.now(),
      nextFollowUp: ['POSTPONED', 'WAITLIST'].includes(side.status) ? Timestamp.fromDate(new Date(side.followUp)) : null,
    }, { type: 'SIDE', side: side.status, text: [t(`platform.leads.side.${side.status}`), side.status === 'LOST' ? lossLabel(t, side.reason) : '', side.note.trim()].filter(Boolean).join(' — ') });
  };

  const addLog = async () => {
    if (!log.text.trim() && !['NO_ANSWER', 'CALLBACK'].includes(log.type)) { setError(t('platform.leads.logMissing')); return; }
    if (open && !log.followUp) { setError(t('platform.leads.followUpRequired')); return; }
    const first = !lead.firstResponseAt && ['CALL', 'CALLBACK', 'WHATSAPP', 'VISIT'].includes(log.type);
    await write({
      ...(open ? { nextFollowUp: Timestamp.fromDate(new Date(log.followUp)) } : {}),
      ...(first ? { firstResponseAt: Timestamp.now() } : {}),
      ...(log.type === 'NO_ANSWER' ? { noAnswerCount: increment(1) } : {}),
      lastContactAt: Timestamp.now(),
      callActivityAt: Timestamp.now(),
    }, { type: log.type, text: log.text.trim() || t(`platform.leads.activityTypes.${log.type}`) });
    setLog((l) => ({ ...l, text: '' }));
  };

  const toggleDoc = (k) => write({ [`documents.${k}`]: !(lead.documents || {})[k] });
  const contacts = contactCounts(activity);
  const stageIdx = LEAD_STAGES.indexOf(lead.stage);
  const overdue = stageOverdue(lead, settings, slaCfg);
  const followLate = followUpOverdue(lead);
  const msg = t('platform.leads.waGreeting', { name: lead.parentName });

  return (
    <Modal
      title={<span className="flex flex-wrap items-center gap-2">{lead.parentName}<span className="text-xs font-mono font-normal text-slate-400" dir="ltr">{lead.code}</span>{kids > 1 && <Pill className="bg-violet-50 text-violet-700 border-violet-200" title={t('platform.leads.sibling.kidsHint')}>{t('platform.leads.sibling.kids', { count: kids })}</Pill>}{lead.sideStatus && <Pill className={`${SIDE_STYLES[lead.sideStatus]} border-transparent`}>{t(`platform.leads.side.${lead.sideStatus}`)}</Pill>}</span>}
      subtitle={<span className="flex flex-wrap items-center gap-3">
        <PhoneLink phone={lead.phone} onCall={() => touch('DIAL')} />{lead.altPhone && <PhoneLink phone={lead.altPhone} onCall={() => touch('DIAL')} />}{(lead.extraPhones || []).map((x) => <PhoneLink key={x} phone={x} onCall={() => touch('DIAL')} />)}
        <a href={waLink(lead.phone, msg)} target="_blank" rel="noreferrer" onClick={() => touch('WA_OPEN')} className="flex items-center gap-1 text-emerald-700"><MessageCircle className="w-4 h-4" />WhatsApp</a>
        <span>{branchName(lead.branch)} · {t(`platform.leads.sources.${lead.source}`, lead.source)}{lead.assignedToName && ` · ${lead.assignedToName}`}</span>
      </span>}
      onClose={onClose} size="max-w-5xl"
      footer={canOverrideVisit(userData) ? <button disabled={busy} onClick={removeLead} className={btn.danger}><Trash2 className="w-4 h-4" />{t('platform.leads.deleteLead.button')}</button> : null}
    >
      {error && <div className="bg-red-50 text-red-600 text-sm rounded-xl p-3">{error}</div>}

      {/* Stage progress */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {LEAD_STAGES.map((s, i) => (
          <div key={s} className="flex items-center gap-1 shrink-0">
            <span className={`px-2 py-1 rounded-lg text-[11px] font-medium ${i < stageIdx && !(s === 'DOCUMENTS' && lead.stage === 'PAYMENT' && !(lead.stageHistory || {}).DOCUMENTS) ? 'bg-emerald-100 text-emerald-700' : i === stageIdx ? `${STAGE_COLORS[s]} text-white` : 'bg-slate-100 text-slate-400'}`}>{i + 1}. {t(`platform.leads.stages.${s}`)}</span>
            {i < LEAD_STAGES.length - 1 && <ChevronLeft className="w-3 h-3 text-slate-300" />}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {lead.enrollFor && <Pill className={ENROLL_FOR_STYLES[lead.enrollFor]}>{t(`platform.enrollFor.${lead.enrollFor}`)}</Pill>}
        {onSiteNow(lead) && <Pill className="bg-emerald-100 text-emerald-800 border-emerald-200">{t('platform.leads.onSite')}</Pill>}
        {overdue && <Pill className="bg-rose-100 text-rose-700 border-rose-200"><AlertTriangle className="w-3 h-3 ml-1" />{t('platform.leads.stageOverdue')}</Pill>}
        {followLate && <Pill className="bg-amber-100 text-amber-800 border-amber-200">{t('platform.leads.followUpLate')}</Pill>}
        {lead.nextFollowUp && <span className="text-slate-500">{t('platform.leads.nextFollowUp')}: <b dir="ltr">{format(lead.nextFollowUp.toDate(), 'yyyy-MM-dd HH:mm')}</b></span>}
        {lead.noAnswerCount > 0 && <span className="text-slate-500">{t('platform.leads.noAnswerCount', { n: lead.noAnswerCount })}</span>}
        {lead.stageEnteredAt && <span className="text-slate-400">{t('platform.leads.inStageSince', { ago: formatDistanceToNow(lead.stageEnteredAt.toDate(), { locale: dateLocale }) })}</span>}
      </div>
      {sibRows.length > 0 && (
        <div className="text-sm bg-violet-50/60 border border-violet-100 rounded-xl px-3 py-2.5">
          <p className="font-bold text-violet-900">{t('platform.leads.sibling.title')} <span className="font-normal text-violet-700">({sibRows.length})</span></p>
          <p className="text-[11px] text-violet-600 mb-2">{t('platform.leads.sibling.sectionHint')}</p>
          <ul className="space-y-1.5">
            {sibRows.map(({ s, f, same }, i) => (
              <li key={`${f.id}_${i}`} className="bg-white border border-violet-100 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="font-medium text-slate-900">{s.name || '—'}</span>
                {s.grade && <span dir="ltr" className="text-slate-600">{s.grade}</span>}
                {s.grade && <span className="text-slate-500">{t(`platform.leads.schoolStage.${schoolStageOf(s.grade)}`)}</span>}
                {s.curriculum && <span className="text-slate-500">{deptName(s.curriculum)}</span>}
                {s.gender && <span className="text-slate-500">{t(`platform.gender.${s.gender}`)}</span>}
                {s.birthDate && <span className="text-slate-500">{t('platform.age.label')}: <b className="text-slate-700">{ageText(t, s.birthDate)}</b> <span dir="ltr" className="text-slate-400">({s.birthDate})</span></span>}
                {s.nationalId && <span className="text-slate-500">{t('platform.leads.nationalId')}: <b dir="ltr" className="font-mono">{s.nationalId}</b></span>}
                {s.currentSchool && <span className="text-slate-400">{t('platform.leads.from')} {s.currentSchool}</span>}
                {same ? <span className="text-xs text-violet-700">{t('platform.leads.sibling.sameFile')}</span> : (
                  <span className="text-xs flex items-center gap-1.5">
                    <a href={`/platform/leads?openId=${f.id}`} className="text-violet-700 underline font-mono" dir="ltr">{f.code || t('platform.leads.sibling.openFile')}</a>
                    <span className={`w-2 h-2 rounded-full ${STAGE_COLORS[f.stage] || 'bg-slate-300'}`} />{t(`platform.leads.stages.${f.stage}`, f.stage)}
                    {f.sideStatus && <Pill className={`${SIDE_STYLES[f.sideStatus]} border-transparent`}>{t(`platform.leads.side.${f.sideStatus}`)}</Pill>}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {dupes.length > 0 && (
        <div className="text-sm bg-amber-50 border border-amber-300 rounded-xl px-3 py-2.5 space-y-2">
          <p className="font-bold text-amber-900 flex items-center gap-2"><AlertTriangle className="w-4 h-4" />{t('platform.leads.dup.title')}</p>
          <p className="text-[11px] text-amber-800">{t('platform.leads.dup.sectionHint')}</p>
          {dupes.map(({ lead: o, by: why, name }) => (
            <div key={o.id} className="bg-white border border-amber-200 rounded-lg px-2.5 py-2 space-y-1.5">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-amber-900 font-medium">{t(`platform.leads.dup.by_${why}`, { name })}</span>
                <a href={`/platform/leads?openId=${o.id}`} className="text-amber-800 underline font-mono" dir="ltr">{o.code}</a>
                <span className="text-slate-700">{o.parentName}</span>
                <PhoneLink phone={o.phone} />
                <span className="text-slate-500">{branchName(o.branch)}</span>
                <span className="text-xs flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${STAGE_COLORS[o.stage] || 'bg-slate-300'}`} />{t(`platform.leads.stages.${o.stage}`, o.stage)}</span>
                {o.sideStatus && <Pill className={`${SIDE_STYLES[o.sideStatus]} border-transparent`}>{t(`platform.leads.side.${o.sideStatus}`)}</Pill>}
                {o.assignedToName && <span className="text-xs text-slate-500">{o.assignedToName}</span>}
              </p>
              <p className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => notDuplicate(o)} className={`${btn.small} border border-slate-200 bg-white text-slate-700`}>{t('platform.leads.dup.notDup')}</button>
                <button type="button" disabled={busy} onClick={() => setMerging({ other: o })} className={`${btn.small} bg-amber-600 text-white`}><Combine className="w-3.5 h-3.5" />{t('platform.leads.merge.withThis', { code: o.code })}</button>
              </p>
            </div>
          ))}
        </div>
      )}
      {docsIncomplete(lead) && <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2"><b>{t('platform.leads.docsMissing')}:</b> {missingDocs(lead).map((k) => t(`platform.leads.docs.${k}`)).join('، ')} — {(lead.students || []).map((s) => s.name).filter(Boolean).join('، ')}</p>}
      {lead.academicMet && <p className="text-sm text-indigo-800 bg-indigo-50 border border-indigo-100 rounded-xl px-3 py-2">{t('academicMeet.line', { name: lead.academicMet.name })}: {lead.academicMet.note}</p>}

      <div className="flex flex-wrap gap-2">
        <button onClick={() => setEditing(true)} className={btn.ghost}><Pencil className="w-4 h-4" />{t('common.edit')}</button>
        <button type="button" onClick={() => setMerging({})} className={btn.ghost}><Combine className="w-4 h-4" />{t('platform.leads.merge.button')}</button>
        <button type="button" onClick={() => printLeadFile({ t, i18n, lead, activity, branchName, deptName })} className={btn.ghost}><Printer className="w-4 h-4" />{t('leadPrint.button')}</button>
        <NoAnswerWaButton lead={lead} />
        {open && !lead.sideStatus && nextStage === 'DOCUMENTS' && !(lead.stageHistory || {}).PAYMENT && <button onClick={() => openAdvance('PAYMENT')} className={btn.ghost}><CheckCircle2 className="w-4 h-4" />{t('platform.leads.payFirst')}</button>}
        {open && !lead.sideStatus && <button onClick={() => (panel === 'advance' && target !== nextStage ? setPanel(null) : openAdvance(nextStage || LEAD_STAGES[0]))} className={btn.ghost}><ListOrdered className="w-4 h-4" />{t('platform.leads.setStage')}</button>}
        {open && !lead.sideStatus && nextStage && <button onClick={() => (nextStage === 'VISIT_BOOKED' ? setBooking(true) : panel === 'advance' ? setPanel(null) : openAdvance(nextStage))} className={btn.primary}><CheckCircle2 className="w-4 h-4" />{t('platform.leads.moveTo', { stage: t(`platform.leads.stages.${nextStage}`) })}</button>}
        <button onClick={() => setBooking(true)} className={btn.ghost}><CalendarPlus className="w-4 h-4" />{t('platform.visits.book')}</button>
        {open && <button onClick={() => setPanel(panel === 'side' ? null : 'side')} className={btn.ghost}><PauseCircle className="w-4 h-4" />{t('platform.leads.setSide')}</button>}
        {lead.sideStatus && <button disabled={busy} onClick={() => write({ sideStatus: null, sideReason: '', nextFollowUp: Timestamp.fromMillis(Date.now() + 86400e3) }, { type: 'SIDE', side: 'RESUMED', text: t('platform.leads.resumed') })} className={btn.ghost}><RotateCcw className="w-4 h-4" />{t('platform.leads.resume')}</button>}
        {open && lead.noAnswerCount >= 3 && lead.sideStatus !== 'LOST' && <button disabled={busy} onClick={() => write({ sideStatus: 'LOST', sideReason: 'NO_ANSWER', sideAt: Timestamp.now(), nextFollowUp: null }, { type: 'SIDE', side: 'LOST', text: t('platform.leads.loss.NO_ANSWER') })} className={btn.danger}><XCircle className="w-4 h-4" />{t('platform.leads.markNoAnswer')}</button>}
      </div>

      {panel === 'advance' && (
        <div className="border border-primary/20 bg-primary/5 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t('platform.leads.targetStage')}>
              <select value={target} onChange={(e) => setTarget(e.target.value)} className={inputCls}>
                {LEAD_STAGES.filter((s) => s !== lead.stage).map((s) => <option key={s} value={s}>{IDX(s) + 1}. {t(`platform.leads.stages.${s}`)}{s === nextStage ? ` — ${t('platform.leads.usualNext')}` : ''}</option>)}
              </select>
            </Field>
            {target !== nextStage && <p className="text-xs text-amber-700 pb-2">{t('platform.leads.manualHint')}</p>}
          </div>
          <p className="text-xs text-slate-500">{t(`platform.leads.stageHint.${target}`)}</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {target === 'VISIT_BOOKED' && <Field label={t('platform.leads.visitAt')} required><input type="datetime-local" value={adv.visitAt} onChange={(e) => setAdv((a) => ({ ...a, visitAt: e.target.value }))} className={inputCls} dir="ltr" /></Field>}
            {target === 'VISITED' && <Field label={t('platform.leads.form.interest')} required><select value={adv.interest} onChange={(e) => setAdv((a) => ({ ...a, interest: e.target.value }))} className={inputCls}><option value="">—</option>{INTEREST_LEVELS.map((x) => <option key={x} value={x}>{t(`platform.leads.interest.${x}`)}</option>)}</select></Field>}
            {target === 'TEST' && <Field label={t('platform.leads.testAt')} required><input type="datetime-local" value={adv.testAt} onChange={(e) => setAdv((a) => ({ ...a, testAt: e.target.value }))} className={inputCls} dir="ltr" /></Field>}
            {target === 'RESULT' && <Field label={t('platform.leads.testResult')} required><select value={adv.testResult} onChange={(e) => setAdv((a) => ({ ...a, testResult: e.target.value }))} className={inputCls}><option value="">—</option>{TEST_RESULTS.map((x) => <option key={x} value={x}>{t(`platform.leads.results.${x}`)}</option>)}</select></Field>}
            {target === 'PAYMENT' && (
              <Field label={t('platform.leads.receipt')}>
                <label className="flex items-center gap-2 px-3 py-2 border-2 border-dashed border-slate-200 rounded-xl text-sm text-slate-600 cursor-pointer bg-white">
                  <Upload className="w-4 h-4" />{adv.receipt ? adv.receipt.name : t('platform.chooseFile')}
                  <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setAdv((a) => ({ ...a, receipt: e.target.files?.[0] || null }))} />
                </label>
              </Field>
            )}
            {target !== 'ENROLLED' && <Field label={t('platform.leads.nextFollowUp')} required><input type="datetime-local" value={adv.followUp} onChange={(e) => setAdv((a) => ({ ...a, followUp: e.target.value }))} className={inputCls} dir="ltr" /></Field>}
            {needsAcademic && (
              <div className="md:col-span-3 space-y-2">
                {!skipAcademic && <AcademicMeeting branch={lead.branch} value={academic} onChange={setAcademic} />}
                {canOverrideVisit(userData) && (
                  <label className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 cursor-pointer">
                    <input type="checkbox" checked={skipAcademic} onChange={(e) => setSkipAcademic(e.target.checked)} />{t('academicMeet.skip')}
                  </label>
                )}
              </div>
            )}
            {target !== 'ENROLLED' && <Field label={t('platform.notes')} className="md:col-span-3"><input value={adv.note} onChange={(e) => setAdv((a) => ({ ...a, note: e.target.value }))} className={inputCls} /></Field>}
          </div>
          {target === 'ENROLLED' && <p className={`text-sm rounded-xl px-3 py-2 ${canOverrideVisit(userData) ? 'bg-emerald-50 text-emerald-800 border border-emerald-100' : 'bg-amber-50 text-amber-800 border border-amber-200'}`}>{canOverrideVisit(userData) ? t('platform.leads.enrolledConfirm') : t('platform.leads.enrolledOwnerOnly')}</p>}
          <div className="flex justify-end gap-2"><button onClick={() => setPanel(null)} className={btn.ghost}>{t('common.cancel')}</button><button disabled={busy || (target === 'ENROLLED' && !canOverrideVisit(userData))} onClick={advance} className={btn.primary}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{t('common.confirm')}</button></div>
        </div>
      )}

      {panel === 'side' && (
        <div className="border border-amber-200 bg-amber-50/50 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {LEAD_SIDE.map((s) => <button key={s} onClick={() => setSide((x) => ({ ...x, status: s }))} className={`px-3 py-1.5 rounded-lg text-sm border ${side.status === s ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-slate-600 border-slate-200'}`}>{t(`platform.leads.side.${s}`)}</button>)}
          </div>
          <p className="text-xs text-slate-500">{t(`platform.leads.sideHint.${side.status}`)}</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {side.status === 'LOST' && <Field label={t('platform.leads.lossReason')} required hint={isOwner(userData) ? <a href="/platform/settings" target="_blank" rel="noreferrer" className="text-primary hover:underline">{t('platform.settings.editReasons')}</a> : null}><select value={side.reason} onChange={(e) => setSide((x) => ({ ...x, reason: e.target.value }))} className={inputCls}>{lossReasonList(settings, t).filter((r) => !r.hidden || r.id === side.reason).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></Field>}
            {['POSTPONED', 'WAITLIST'].includes(side.status) && <Field label={t('platform.leads.nextFollowUp')} required><input type="datetime-local" value={side.followUp} onChange={(e) => setSide((x) => ({ ...x, followUp: e.target.value }))} className={inputCls} dir="ltr" /></Field>}
            <Field label={t('platform.notes')} className="md:col-span-2"><input value={side.note} onChange={(e) => setSide((x) => ({ ...x, note: e.target.value }))} className={inputCls} /></Field>
          </div>
          <div className="flex justify-end gap-2"><button onClick={() => setPanel(null)} className={btn.ghost}>{t('common.cancel')}</button><button disabled={busy} onClick={setSideStatus} className={btn.primary}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{t('common.confirm')}</button></div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <div className="border border-slate-100 rounded-2xl p-4">
            <p className="text-sm font-bold text-slate-800 mb-2">{t('platform.leads.form.students')}</p>
            <ul className="space-y-1.5 text-sm">
              {(lead.students || []).map((s, i) => (
                <li key={i} className="flex flex-wrap gap-x-3 gap-y-0.5">
                  <span className="font-medium text-slate-900">{s.name || '—'}</span>
                  {s.grade && <span dir="ltr" className="text-slate-600">{s.grade}</span>}
                  {s.grade && <span className="text-slate-500">{t(`platform.leads.schoolStage.${schoolStageOf(s.grade)}`)}</span>}
                  {s.curriculum && <span className="text-slate-500">{deptName(s.curriculum)}</span>}
                  {s.nationalId && <span className="text-slate-500">{t('platform.leads.nationalId')}: <b dir="ltr" className="font-mono">{s.nationalId}</b></span>}
                  {s.gender && <span className="text-slate-500">{t(`platform.gender.${s.gender}`)}</span>}
                  {s.birthDate && <span className="text-slate-500">{t('platform.leads.form.birthDate')}: <span dir="ltr">{s.birthDate}</span> · {t('platform.age.label')}: <b className="text-slate-700">{ageText(t, s.birthDate)}</b></span>}
                  {s.birthDate && <AgeFit compact birthDate={s.birthDate} grade={s.grade} enrollFor={lead.enrollFor} />}
                  {s.currentSchool && <span className="text-slate-400">{t('platform.leads.from')} {s.currentSchool}</span>}
                  {s.evaluation?.rating && <span className="text-indigo-800 bg-indigo-50 border border-indigo-100 rounded-md px-2 text-xs leading-5">{t('branchVisits.flow.eval.label')}: <b>{t(`branchVisits.flow.eval.ratings.${s.evaluation.rating}`)}</b>{s.evaluation.note && ` — ${s.evaluation.note}`}{s.evaluation.byName && ` (${s.evaluation.byName})`}</span>}
                </li>
              ))}
            </ul>
            <div className="mt-3 text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
              {lead.branch && <span>{t('platform.leads.registeredBranch')}: <b className="text-slate-700">{branchName(lead.branch)}</b></span>}
              {lead.parentNationalId && <span>{t('join.parentId')}: <b dir="ltr" className="font-mono">{lead.parentNationalId}</b></span>}
              {lead.district && <span>{t('platform.leads.form.district')}: {lead.district}</span>}
              {lead.email && <span>{t('join.emailShort')}: <a href={`mailto:${lead.email}`} className="text-primary" dir="ltr">{lead.email}</a></span>}
              {lead.campaign && <span>{t('platform.leads.form.campaign')}: {lead.campaign}</span>}
              {lead.referrer && <span>{t('platform.leads.form.referrer')}: {lead.referrer}</span>}
              {lead.heardFrom && <span>{t('join.heardFrom')}: <b className="text-slate-700">{lead.heardFrom}{lead.heardFromSub && ` — ${lead.heardFromSub}`}</b></span>}
              {lead.visitAt && <span>{t('platform.leads.visitAt')}: <b dir="ltr">{format(lead.visitAt.toDate(), 'yyyy-MM-dd HH:mm')}</b></span>}
              {lead.testAt && <span>{t('platform.leads.testAt')}: <b dir="ltr">{format(lead.testAt.toDate(), 'yyyy-MM-dd HH:mm')}</b></span>}
              {lead.testResult && <span>{t('platform.leads.testResult')}: {t(`platform.leads.results.${lead.testResult}`)}</span>}
              {lead.academicNumber && <span>{t('platform.leads.academicNumber')}: <b dir="ltr">{lead.academicNumber}</b></span>}
              {lead.paymentReceipt?.fileUrl && <a href={lead.paymentReceipt.fileUrl} target="_blank" rel="noreferrer" className="text-primary flex items-center gap-1"><Paperclip className="w-3.5 h-3.5" />{t('platform.leads.receipt')}</a>}
              {lead.sideReason && <span className="text-rose-600">{lead.sideStatus === 'LOST' ? lossLabel(t, lead.sideReason) : lead.sideReason}</span>}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-slate-700 me-1">{t('platform.leads.form.interest')}:</span>
              {INTEREST_LEVELS.map((x) => (
                <button key={x} type="button" disabled={busy} aria-pressed={lead.interest === x} onClick={() => changeInterest(x)}
                  className={`px-2.5 py-1 rounded-lg text-xs border transition disabled:opacity-60 ${lead.interest === x ? `${INTEREST_STYLES[x]} font-bold shadow-sm` : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'}`}>
                  {lead.interest === x && '✓ '}{t(`platform.leads.interest.${x}`)}
                </button>
              ))}
            </div>
            {lead.meta?.answers?.length > 0 && (
              <div className="mt-3 rounded-xl border border-sky-100 bg-sky-50/50 p-3">
                <p className="text-xs font-bold text-sky-900">{t('platform.meta.answers')} — {lead.meta.formName}</p>
                <dl className="mt-1.5 space-y-1 text-xs">
                  {lead.meta.answers.map((x) => <div key={x.q} className="flex flex-wrap gap-x-2"><dt className="text-slate-500">{x.q}:</dt><dd className="text-slate-800 font-medium" dir="auto">{x.a}</dd></div>)}
                </dl>
              </div>
            )}
          </div>

          <LeadVisitsSection lead={lead} />

          {open && (
            <div className="border border-slate-100 rounded-2xl p-4 space-y-3">
              <p className="text-sm font-bold text-slate-800">{t('platform.leads.logTitle')}</p>
              <p className="text-xs text-slate-500">{t('platform.leads.logReportHint')}</p>
              <div className="flex flex-wrap gap-1.5">
                {ACTIVITY_TYPES.map((x) => <button key={x} onClick={() => setLog((l) => ({ ...l, type: x }))} className={`px-2.5 py-1 rounded-lg text-xs border ${log.type === x ? 'bg-primary text-white border-primary' : 'bg-white text-slate-600 border-slate-200'}`}>{t(`platform.leads.activityTypes.${x}`)}</button>)}
              </div>
              <textarea rows={2} value={log.text} onChange={(e) => setLog((l) => ({ ...l, text: e.target.value }))} placeholder={t('platform.leads.logPlaceholder')} className={inputCls} />
              <div className="flex flex-wrap items-end gap-3">
                <Field label={t('platform.leads.nextFollowUp')} required><input type="datetime-local" value={log.followUp} onChange={(e) => setLog((l) => ({ ...l, followUp: e.target.value }))} className={inputCls} dir="ltr" /></Field>
                <button disabled={busy} onClick={addLog} className={btn.primary}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{t('platform.leads.addLog')}</button>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          {reachedDocs(lead) && (
            <div className="border border-slate-100 rounded-2xl p-4">
              <p className="text-sm font-bold text-slate-800 mb-2 flex items-center gap-1"><ListOrdered className="w-4 h-4" />{t('platform.leads.documents')}</p>
              {LEAD_DOCUMENTS.map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm text-slate-700 py-0.5"><input type="checkbox" checked={!!(lead.documents || {})[k]} onChange={() => toggleDoc(k)} disabled={busy} />{t(`platform.leads.docs.${k}`)}</label>
              ))}
            </div>
          )}
          <div className="border border-slate-100 rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2"><p className="text-sm font-bold text-slate-800">{t('platform.leads.timeline')}</p><PullRecordingsButton leadId={lead.id} /></div>
            <div className="grid grid-cols-2 gap-2 mb-3 text-center">
              <div className="rounded-xl bg-sky-50 border border-sky-100 py-1.5"><p className="text-xl font-bold text-sky-800 tabular-nums">{contacts.calls}</p><p className="text-[11px] text-slate-500">{t('platform.leads.contacts.calls')}</p></div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-100 py-1.5"><p className="text-xl font-bold text-emerald-800 tabular-nums">{contacts.messages}</p><p className="text-[11px] text-slate-500">{t('platform.leads.contacts.messages')}</p></div>
              <p className="col-span-2 text-[11px] text-slate-500">{t('platform.leads.contacts.split', { answered: contacts.answered, noAnswer: contacts.noAnswer, callback: contacts.callback })}</p>
            </div>
            <ul className="space-y-2 text-xs max-h-96 overflow-y-auto">
              {activity.map((a) => <ActivityItem key={a.id} lead={lead} a={a} />)}
            </ul>
          </div>
        </div>
      </div>

      {booking && <VisitForm lead={lead} onClose={() => setBooking(false)} />}
      {merging && <MergeLeadsModal lead={lead} other={merging.other || null} allLeads={allLeads} onClose={() => setMerging(null)} onDone={(keepId) => { setMerging(null); if (keepId !== lead.id && onOpenLead) onOpenLead(keepId); }} />}
      {editing && <LeadForm lead={lead} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
    </Modal>
  );
}

// One line of the file's timeline. The comments staff wrote (call, WhatsApp,
// visit, note, no answer, callback) are editable by their author, the owner
// and the system admins; the first wording is kept (originalText) and the
// edit is marked with who made it and when.
function ActivityItem({ lead, a }) {
  const { t } = useTranslation();
  const { user, userData } = useAuthStore();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const canEdit = ACTIVITY_TYPES.includes(a.type) && (a.byId === user?.uid || isOwner(userData) || userData?.role === 'ADMIN');
  const save = async () => {
    if (!text.trim()) { setError(t('platform.leads.commentEdit.empty')); return; }
    setBusy(true);
    setError(null);
    try {
      await updateDoc(doc(db, 'leads', lead.id, 'activity', a.id), { text: text.trim(), originalText: a.originalText ?? a.text ?? '', editedAt: Timestamp.now(), editedByName: userData?.name || '', editedById: user.uid });
      setEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="border-r-2 border-slate-200 pr-2">
      <p className="text-slate-400" dir="ltr">{a.at?.toDate ? format(a.at.toDate(), 'yyyy-MM-dd HH:mm') : ''}</p>
      {editing ? (
        <div className="space-y-1 mt-0.5">
          <textarea rows={2} autoFocus maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className={inputCls} />
          {error && <p className="text-red-600">{error}</p>}
          <div className="flex gap-1.5">
            <button type="button" disabled={busy} onClick={save} className={`${btn.small} bg-primary text-white`}>{busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{t('common.save')}</button>
            <button type="button" onClick={() => { setEditing(false); setError(null); }} className={`${btn.small} border border-slate-300 bg-white text-slate-700`}>{t('common.cancel')}</button>
          </div>
        </div>
      ) : (
        <p className="text-slate-700 whitespace-pre-line">
          <b>{t(`platform.leads.activityTypes.${a.type}`, a.type)}</b> — {a.text}
          {a.editedAt && <span className="text-slate-400" title={t('platform.leads.commentEdit.was', { text: a.originalText || '', name: a.editedByName || '', at: a.editedAt?.toDate ? format(a.editedAt.toDate(), 'yyyy-MM-dd HH:mm') : '' })}> ({t('platform.leads.commentEdit.edited')})</span>}
          {canEdit && <button type="button" title={t('platform.leads.commentEdit.edit')} aria-label={t('platform.leads.commentEdit.edit')} onClick={() => { setText(a.text || ''); setEditing(true); }} className="ms-1 p-0.5 align-middle text-slate-400 hover:text-primary"><Pencil className="w-3 h-3" /></button>}
        </p>
      )}
      {a.type === 'CALL_REC' && <RecordingPlayer leadId={lead.id} actId={a.id} />}
      <p className="text-slate-400">{a.byName}</p>
    </li>
  );
}

function reachedDocs(lead) {
  return LEAD_STAGES.indexOf(lead.stage) >= LEAD_STAGES.indexOf('RESULT');
}
