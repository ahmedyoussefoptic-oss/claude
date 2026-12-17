import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileMinus2, ShieldCheck, Loader2, CheckCircle2, AlertTriangle, Plus, X, FileText, Printer, Paperclip, CalendarClock, RefreshCw } from 'lucide-react';
import { fileToBase64, MAX_PUBLIC_FILE_BYTES } from '../utils/publicSubmission';
import { callW, W_REASONS, W_RELATIONS, W_CONTACT_TIMES, isTravel } from '../config/withdrawals';
import { withdrawalFormHtml, openPrint, W_ACK_TEXTS } from '../utils/withdrawalForm';
import PublicHeader from '../components/common/PublicHeader';
import SignaturePad from '../components/common/SignaturePad';
import logo from '../assets/logo.png';

const inputCls = 'w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary';
const card = 'w-full max-w-xl bg-white rounded-2xl border border-slate-100 shadow-sm p-5';
const digits = (v) => String(v || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/\D/g, '');
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const logoUrl = () => new URL(logo, window.location.origin).href;
const ACKS = ['data', 'contact', 'letter', 'clearance', 'handover'];

function Label({ children, required }) {
  return <label className="block text-sm font-medium text-slate-700 mb-1">{children}{required && <span className="text-red-500"> *</span>}</label>;
}
function Step({ n, children }) {
  return <h2 className="font-bold text-slate-900 flex items-center gap-2"><span className="w-6 h-6 rounded-full bg-primary text-white text-xs flex items-center justify-center">{n}</span>{children}</h2>;
}

// «طلب سحب ملف طالب» (/withdraw, also by QR): the student's national ID
// brings their data from the school's records; brothers and sisters can be
// added to the same request; the parent signs on screen. The copy sent is the
// official form (printable). With a request still open, its progress shows.
export default function WithdrawalRequest() {
  const { t } = useTranslation();
  const [studentId, setStudentId] = useState('');
  const [students, setStudents] = useState([]);
  const [track, setTrack] = useState(null);
  const [adding, setAdding] = useState(false);
  const [moreId, setMoreId] = useState('');
  const [form, setForm] = useState({ name: '', relation: 'FATHER', nationalId: '', phone: '', altPhone: '', reasons: [], reasonNote: '', newSchool: '', destination: '', expectedDate: '', contactTime: 'ANY' });
  const [acks, setAcks] = useState({});
  const [letter, setLetter] = useState(null);
  const [signed, setSigned] = useState(false);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const pad = useRef(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const run = async (fn) => { setBusy(true); setError(null); try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); } };

  const lookup = (id) => callW('withdrawalLookup', { studentId: digits(id) });
  const verify = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await lookup(studentId);
      if (r.active) { setTrack({ ...r.active, studentId: r.student.id }); return; }
      setStudents([r.student]);
    });
  };
  const addStudent = () => run(async () => {
    const id = digits(moreId);
    if (students.some((s) => s.id === id)) { setError(t('withdraw.alreadyAdded')); return; }
    const r = await lookup(id);
    if (r.active) { setError(t('withdraw.hasActive', { name: r.student.name, code: r.active.code })); return; }
    setStudents((l) => [...l, r.student]);
    setMoreId('');
    setAdding(false);
  });
  const toggleReason = (k) => setForm((f) => ({ ...f, reasons: f.reasons.includes(k) ? f.reasons.filter((x) => x !== k) : [...f.reasons, k] }));
  const pickLetter = (e) => { const f = e.target.files?.[0]; if (f && f.size > MAX_PUBLIC_FILE_BYTES) setError(t('tripConsent.fileTooBig')); else setLetter(f || null); };

  const submit = (e) => {
    e.preventDefault();
    if (!form.reasons.length) { setError(t('withdraw.reasonRequired')); return; }
    if (isTravel(form.reasons) && form.destination.trim().length < 2) { setError(t('withdraw.destinationRequired')); return; }
    if (!isTravel(form.reasons) && !form.newSchool.trim()) { setError(t('withdraw.newSchoolRequired')); return; }
    if (!ACKS.every((k) => acks[k])) { setError(t('withdraw.ackRequired')); return; }
    if (pad.current?.isEmpty()) { setError(t('withdraw.signRequired')); return; }
    run(async () => {
      const r = await callW('withdrawalSubmit', {
        students: students.map((s) => s.id),
        parent: { name: form.name, relation: form.relation, nationalId: digits(form.nationalId), phone: digits(form.phone), altPhone: digits(form.altPhone) },
        reasons: form.reasons, reasonNote: form.reasonNote, newSchool: form.newSchool, destination: isTravel(form.reasons) ? form.destination : '', expectedDate: form.expectedDate, contactTime: form.contactTime,
        ack: Object.fromEntries(ACKS.map((k) => [k, true])),
        signature: { mimeType: 'image/png', base64Data: pad.current.toPng() },
        letter: letter ? { fileName: letter.name, mimeType: letter.type || 'application/octet-stream', base64Data: await fileToBase64(letter) } : null,
      });
      setDone(r);
      window.scrollTo(0, 0);
    });
  };
  const printForm = (f) => openPrint(withdrawalFormHtml(f, { logoUrl: logoUrl() }));
  const printTracked = () => run(async () => printForm(await callW('withdrawalParentForm', { studentId: track.studentId, code: track.code })));
  const refreshTrack = () => run(async () => { const r = await lookup(track.studentId); setTrack(r.active ? { ...r.active, studentId: r.student.id } : null); if (!r.active) setStudents([r.student]); });
  const when = (ms) => (ms ? new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }).format(ms) : '');

  const studentCard = (s, i) => (
    <div key={s.id} className="flex items-start gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
      <div className="flex-1 min-w-0">
        <p className="font-bold text-slate-900 text-sm">{s.name} <span className="text-[11px] font-normal text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">✓ {t('withdraw.fromRecords')}</span></p>
        <p className="text-xs text-slate-600 mt-0.5"><span dir="ltr">{s.id}</span> · <span dir="ltr">{[s.gradeName, s.className].filter(Boolean).join(' / ')}</span>{s.branchName ? ` · ${s.branchName}` : ''}{s.section ? ` · ${t(`withdraw.sections.${s.section}`, s.section)}` : ''}</p>
      </div>
      {i > 0 && <button type="button" onClick={() => setStudents((l) => l.filter((x) => x.id !== s.id))} className="p-1 text-slate-400 hover:text-rose-600"><X className="w-4 h-4" /></button>}
    </div>
  );

  return (
    <div className="relative min-h-screen bg-slate-50 flex flex-col">
      <PublicHeader width="max-w-xl" title={t('withdraw.title')} icon={FileMinus2} />
      <main className="relative z-10 flex-1 flex flex-col items-center p-4 md:p-6 gap-4">
        <h1 className="public-title text-2xl font-bold text-slate-900 mt-4 flex items-center gap-2"><FileMinus2 className="w-7 h-7 text-primary" />{t('withdraw.title')}</h1>
        <p className="text-sm text-slate-500 text-center max-w-md">{t('withdraw.subtitle')}</p>
        <a href="/withdrawal-example.pdf" target="_blank" rel="noreferrer" className="text-sm text-primary inline-flex items-center gap-1.5 border border-primary/30 bg-white rounded-xl px-3 py-1.5"><FileText className="w-4 h-4" />{t('withdraw.example')}</a>

        {done ? (
          <div className={`${card} space-y-4 text-center`}>
            <CheckCircle2 className="w-14 h-14 text-emerald-500 mx-auto" />
            <h2 className="text-xl font-bold text-slate-900">{t('withdraw.doneTitle')}</h2>
            <p className="text-sm text-slate-600">{t('withdraw.doneCodes')} <b dir="ltr">{done.codes.join('، ')}</b></p>
            <p className="text-sm text-slate-500">{t('withdraw.doneBody')}</p>
            <button type="button" onClick={() => printForm(done.form)} className="w-full py-2.5 rounded-xl border border-primary text-primary text-sm font-medium flex items-center justify-center gap-2"><Printer className="w-4 h-4" />{t('withdraw.printCopy')}</button>
          </div>
        ) : track ? (
          <div className={`${card} space-y-3`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs text-slate-500">{t('withdraw.track.title')}</p>
                <p className="font-bold text-slate-900">{track.studentName}</p>
                <p className="text-xs text-slate-500" dir="ltr">{track.code}</p>
              </div>
              <button type="button" onClick={refreshTrack} disabled={busy} className="text-sm text-primary flex items-center gap-1"><RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />{t('leaveRequest.track.refresh')}</button>
            </div>
            <p className="text-sm bg-sky-50 border border-sky-100 text-sky-900 rounded-xl p-3">{t(`withdraw.track.status.${track.status}`)}</p>
            {track.meetingAt > 0 && <p className="text-sm text-slate-700 flex items-center gap-1.5"><CalendarClock className="w-4 h-4 text-primary" />{t('withdraw.track.meeting')} <span dir="ltr">{when(track.meetingAt)}</span>{track.meetingNote ? ` — ${track.meetingNote}` : ''}</p>}
            <p className="text-xs text-slate-500">{t('withdraw.track.sent', { when: when(track.createdAt) })}</p>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button type="button" onClick={printTracked} disabled={busy} className="w-full py-2.5 rounded-xl border border-primary text-primary text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-50"><Printer className="w-4 h-4" />{t('withdraw.printCopy')}</button>
          </div>
        ) : !students.length ? (
          <>
            <form onSubmit={verify} className={`${card} space-y-4`}>
              <Step n="1">{t('withdraw.verifyTitle')}</Step>
              <div><Label required>{t('tripConsent.studentId')}</Label><input required inputMode="numeric" dir="ltr" value={studentId} onChange={(e) => setStudentId(e.target.value)} className={inputCls} /></div>
              <p className="text-xs text-slate-500">{t('withdraw.verifyHint')}</p>
              {error && <p className="text-sm text-red-600">{error}</p>}
              <button disabled={busy} className="w-full py-3 bg-primary text-white rounded-xl font-medium flex items-center justify-center gap-2 disabled:opacity-60">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}{t('withdraw.continue')}</button>
            </form>
            <div className={`${card} text-sm text-slate-600 space-y-1`}>
              <p className="font-bold text-slate-800">{t('withdraw.needTitle')}</p>
              {[1, 2, 3, 4].map((i) => <p key={i}>• {t(`withdraw.need${i}`)}</p>)}
            </div>
          </>
        ) : (
          <form onSubmit={submit} className="w-full max-w-xl space-y-4">
            <div className={`${card} space-y-3`}>
              <Step n="2">{t('withdraw.studentsTitle')}</Step>
              {students.map(studentCard)}
              {adding ? (
                <div className="flex gap-2">
                  <input inputMode="numeric" dir="ltr" value={moreId} onChange={(e) => setMoreId(e.target.value)} placeholder={t('tripConsent.studentId')} className={inputCls} />
                  <button type="button" disabled={busy || !moreId} onClick={addStudent} className="px-4 rounded-xl bg-primary text-white text-sm disabled:opacity-50">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : t('withdraw.add')}</button>
                  <button type="button" onClick={() => { setAdding(false); setMoreId(''); }} className="px-2 text-slate-500"><X className="w-4 h-4" /></button>
                </div>
              ) : students.length < 6 && (
                <button type="button" onClick={() => setAdding(true)} className="w-full py-2.5 rounded-xl border-2 border-dashed border-slate-300 text-primary text-sm font-medium flex items-center justify-center gap-1.5"><Plus className="w-4 h-4" />{t('withdraw.addStudent')}</button>
              )}
            </div>

            <div className={`${card} space-y-3`}>
              <Step n="3">{t('withdraw.parentTitle')}</Step>
              <div><Label required>{t('withdraw.parentName')}</Label><input required value={form.name} onChange={set('name')} className={inputCls} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label required>{t('withdraw.relation')}</Label><select value={form.relation} onChange={set('relation')} className={inputCls}>{W_RELATIONS.map((r) => <option key={r} value={r}>{t(`withdraw.relations.${r}`)}</option>)}</select></div>
                <div><Label required>{t('withdraw.parentId')}</Label><input required inputMode="numeric" maxLength={10} dir="ltr" value={form.nationalId} onChange={set('nationalId')} className={inputCls} /></div>
                <div><Label required>{t('withdraw.phone')}</Label><input required inputMode="tel" dir="ltr" placeholder="05xxxxxxxx" value={form.phone} onChange={set('phone')} className={inputCls} /></div>
                <div><Label>{t('withdraw.altPhone')}</Label><input inputMode="tel" dir="ltr" placeholder="05xxxxxxxx" value={form.altPhone} onChange={set('altPhone')} className={inputCls} /></div>
              </div>
            </div>

            <div className={`${card} space-y-3`}>
              <Step n="4">{t('withdraw.dataTitle')}</Step>
              <div>
                <Label required>{t('withdraw.reasons')}</Label>
                <div className="flex flex-wrap gap-1.5">
                  {W_REASONS.map((k) => <button type="button" key={k} onClick={() => toggleReason(k)} className={`px-3 py-1.5 rounded-full text-xs border ${form.reasons.includes(k) ? 'bg-primary text-white border-primary' : 'bg-white text-slate-700 border-slate-300'}`}>{t(`withdraw.reasonsList.${k}`)}</button>)}
                </div>
              </div>
              <div><Label required={form.reasons.includes('OTHER')}>{t('withdraw.reasonNote')}</Label><textarea rows={2} value={form.reasonNote} onChange={set('reasonNote')} className={inputCls} /></div>
              {isTravel(form.reasons) && <div><Label required>{t('withdraw.destination')}</Label><input required value={form.destination} onChange={set('destination')} placeholder={t('withdraw.destinationPh')} className={inputCls} /></div>}
              <div><Label required={!isTravel(form.reasons)}>{t('withdraw.newSchool')}</Label><input required={!isTravel(form.reasons)} value={form.newSchool} onChange={set('newSchool')} placeholder={t('withdraw.newSchoolPh')} className={inputCls} /></div>
              <div><Label required>{t('withdraw.expectedDate')}</Label><input required type="date" min={today()} value={form.expectedDate} onChange={set('expectedDate')} className={inputCls} dir="ltr" /></div>
              <div>
                <Label>{t('withdraw.contactTime')}</Label>
                <div className="grid grid-cols-3 gap-2">{W_CONTACT_TIMES.map((k) => <button type="button" key={k} onClick={() => setForm((f) => ({ ...f, contactTime: k }))} className={`py-2 rounded-xl text-sm border ${form.contactTime === k ? 'bg-primary text-white border-primary' : 'bg-white text-slate-700 border-slate-300'}`}>{t(`withdraw.contactTimes.${k}`)}</button>)}</div>
              </div>
              <label className={`flex items-center gap-2 text-sm cursor-pointer rounded-xl border border-dashed p-3 ${letter ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-primary/40 text-primary'}`}>
                <Paperclip className="w-5 h-5 shrink-0" /><span className="flex-1">{letter ? letter.name : t('withdraw.letter')}</span>
                <input type="file" accept="image/*,application/pdf" className="hidden" onChange={pickLetter} />
              </label>
            </div>

            <div className={`${card} space-y-3`}>
              <Step n="5">{t('withdraw.ackTitle')}</Step>
              {ACKS.map((k, i) => (
                <label key={k} className="flex items-start gap-2 text-sm text-slate-700 leading-relaxed cursor-pointer">
                  <input type="checkbox" className="mt-1 accent-primary" checked={!!acks[k]} onChange={(e) => setAcks((a) => ({ ...a, [k]: e.target.checked }))} />{W_ACK_TEXTS[i]}
                </label>
              ))}
              <div><Label required>{t('withdraw.signature')}</Label><SignaturePad ref={pad} onChange={(empty) => setSigned(!empty)} /></div>
              {error && <p className="text-sm text-red-600 flex items-center gap-1"><AlertTriangle className="w-4 h-4 shrink-0" />{error}</p>}
              <button disabled={busy || !signed} className="w-full py-3 bg-primary text-white rounded-xl font-medium flex items-center justify-center gap-2 disabled:opacity-60">{busy && <Loader2 className="w-4 h-4 animate-spin" />}{t('withdraw.submit')}</button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
