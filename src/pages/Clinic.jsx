import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HeartPulse, Search, Loader2, AlertTriangle, Pill, Stethoscope, Send, Printer, ClipboardList, BarChart3, ShieldCheck, Link2, CheckCircle2, Thermometer, UserRound, RefreshCw } from 'lucide-react';
import useAuthStore from '../stores/useAuthStore';
import { useBranches } from '../hooks/useOrgData';
import { searchStudents, studentDisplayName } from '../utils/students';
import { callClinic, C_KINDS, C_OUTCOMES, C_BLOOD, C_RELATIONS, C_QUICK_COMPLAINTS, C_OUTCOME_STYLE, clinicLink } from '../config/clinic';
import { printPage, escapeHtml } from '../utils/printPage';
import PhoneLink from '../components/common/PhoneLink';
import { Field, inputCls } from '../components/platform/ui';

const cardCls = 'bg-white rounded-2xl border border-slate-100 shadow-sm p-4 md:p-5';
const btn = 'px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-1.5 disabled:opacity-50 transition-colors';
const when = (ms) => (ms ? new Intl.DateTimeFormat('ar-SA-u-nu-latn', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms)) : '');
const dayStr = (off = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(Date.now() + off * 86400e3));
const digits = (v) => String(v || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/\D/g, '');
const EMPTY_VISIT = { kind: 'ILLNESS', complaint: '', temperature: '', action: '', medication: '', consentByPhone: false, outcome: '', notes: '', notifyParent: true };

function Chip({ tone, children }) {
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border ${tone}`}>{children}</span>;
}

function NoticeBadge({ n, t }) {
  if (!n) return <span className="text-xs text-slate-400">{t('clinic.notice.none')}</span>;
  const tone = n.status === 'sent' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : n.status === 'failed' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-slate-50 text-slate-600 border-slate-200';
  return <Chip tone={tone}>{t(`clinic.notice.${n.status}`)}{n.at ? <span dir="ltr"> {when(n.at)}</span> : null}</Chip>;
}

// The visits in one student's file and in the log: one card each.
function VisitCard({ v, t, onResend, busy, showStudent }) {
  return (
    <div className="rounded-xl border border-slate-100 p-3 space-y-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {showStudent && <b className="text-slate-900">{v.studentName}</b>}
          <span className="text-xs text-slate-500" dir="ltr">{when(v.at)}</span>
          <Chip tone="bg-slate-50 text-slate-700 border-slate-200">{t(`clinic.kinds.${v.kind}`)}</Chip>
          <Chip tone={C_OUTCOME_STYLE[v.outcome]}>{t(`clinic.outcomes.${v.outcome}`)}</Chip>
        </div>
        <div className="flex items-center gap-2">
          <NoticeBadge n={v.parentNotice} t={t} />
          {onResend && <button type="button" disabled={busy} onClick={() => onResend(v)} className="text-xs text-primary flex items-center gap-1 disabled:opacity-50"><Send className="w-3.5 h-3.5" />{t('clinic.notice.resend')}</button>}
        </div>
      </div>
      <p className="text-slate-800">{v.complaint}{v.temperature != null && <span className="text-xs text-slate-500" dir="ltr"> · {v.temperature}°C</span>}</p>
      {v.action && <p className="text-xs text-slate-600">{t('clinic.action')}: {v.action}</p>}
      {v.medication && <p className="text-xs text-slate-600">{t('clinic.medication')}: {v.medication} <span className="text-slate-400">({t(`clinic.consentSrc.${v.medConsent || 'PROFILE'}`)})</span></p>}
      {v.notes && <p className="text-xs text-slate-500">{v.notes}</p>}
      <p className="text-[11px] text-slate-400">{[showStudent ? [v.gradeName, v.className, v.branchName].filter(Boolean).join(' • ') : '', v.nurseName && `${t('clinic.doctor')}: ${v.nurseName}`].filter(Boolean).join(' — ')}</p>
    </div>
  );
}

function StudentFile({ studentId, onClose, t }) {
  const [data, setData] = useState(null);
  const [profile, setProfile] = useState(null);
  const [visit, setVisit] = useState(EMPTY_VISIT);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const apply = (d) => {
    setData(d);
    const p = d.profile;
    setProfile({ allergies: p.allergies, chronic: p.chronic, medications: p.medications, bloodType: p.bloodType, staffNotes: p.staffNotes || '', emergency: { ...p.emergency } });
  };
  const load = async () => { try { setError(null); apply(await callClinic('clinicStudentFile', { studentId })); } catch (err) { setError(err.message); } };
  useEffect(() => { setData(null); setVisit(EMPTY_VISIT); setMsg(null); load(); }, [studentId]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn) => { setBusy(true); setError(null); setMsg(null); try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); } };

  if (error && !data) return <div className={cardCls}><p className="text-sm text-red-600 flex items-center gap-1"><AlertTriangle className="w-4 h-4" />{error}</p><button className="mt-2 text-sm text-primary" onClick={onClose}>{t('common.back')}</button></div>;
  if (!data) return <div className={`${cardCls} flex justify-center`}><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>;
  const { student, profile: p } = data;
  const hasAlert = p.allergies || p.chronic || p.medications;
  const setP = (k) => (e) => setProfile((x) => ({ ...x, [k]: e.target.value }));
  const setEm = (k) => (e) => setProfile((x) => ({ ...x, emergency: { ...x.emergency, [k]: e.target.value } }));
  const setV = (k) => (e) => setVisit((x) => ({ ...x, [k]: e.target.value }));

  const saveProfile = () => run(async () => { await callClinic('clinicSaveProfile', { studentId, profile }); setMsg(t('clinic.profile.saved')); await load(); });
  const requestProfile = () => run(async () => { const r = await callClinic('clinicRequestProfile', { studentId }); setMsg(t(`clinic.profile.request.${r.status}`)); await load(); });
  const record = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await callClinic('clinicRecordVisit', { studentId, ...visit });
      setVisit(EMPTY_VISIT);
      setMsg(t('clinic.visit.saved', { notice: r.visit.parentNotice ? t(`clinic.notice.${r.visit.parentNotice.status}`) : t('clinic.notice.none') }));
      await load();
    });
  };
  const resend = (v) => run(async () => { await callClinic('clinicResendNotice', { visitId: v.id }); await load(); });

  return (
    <div className="space-y-4">
      <div className={`${cardCls} flex flex-wrap items-start justify-between gap-3`}>
        <div>
          <button type="button" onClick={onClose} className="text-xs text-primary mb-1">← {t('clinic.backToSearch')}</button>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><UserRound className="w-5 h-5 text-primary" />{student.name}</h2>
          <p className="text-xs text-slate-500">{[student.gradeName, student.className, student.branchName].filter(Boolean).join(' • ')}</p>
          <p className="text-xs text-slate-500 mt-1 flex items-center gap-2">{t('clinic.parentMobile')}: <PhoneLink phone={student.mobile} /></p>
        </div>
        <button type="button" onClick={load} className="text-slate-400 hover:text-primary" title={t('common.refresh')}><RefreshCw className="w-4 h-4" /></button>
      </div>

      {/* The alerts first: what the doctor must know before anything else. */}
      <div className={`rounded-2xl border p-4 ${hasAlert ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'}`}>
        <p className={`text-sm font-bold flex items-center gap-1.5 mb-2 ${hasAlert ? 'text-red-800' : 'text-slate-600'}`}><AlertTriangle className="w-4 h-4" />{t('clinic.alerts')}</p>
        {!p.exists ? <p className="text-sm text-slate-600">{t('clinic.noProfile')}</p> : (
          <div className="grid sm:grid-cols-2 gap-2 text-sm">
            <p><b>{t('clinic.profile.allergies')}:</b> {p.allergies || t('clinic.none')}</p>
            <p><b>{t('clinic.profile.chronic')}:</b> {p.chronic || t('clinic.none')}</p>
            <p><b>{t('clinic.profile.medications')}:</b> {p.medications || t('clinic.none')}</p>
            <p><b>{t('clinic.profile.bloodType')}:</b> <span dir="ltr">{p.bloodType || '—'}</span></p>
            <p className="flex items-center gap-2 flex-wrap"><b>{t('clinic.profile.emergency')}:</b> {p.emergency.name ? `${p.emergency.name}${p.emergency.relation ? ` (${t(`clinic.relations.${p.emergency.relation}`)})` : ''}` : '—'} <PhoneLink phone={p.emergency.phone} /></p>
            <p><b>{t('clinic.profile.medConsent')}:</b> {p.medConsent ? <span className="text-emerald-700">{t('clinic.profile.consentYes')}</span> : <span className="text-amber-700">{t('clinic.profile.consentNo')}</span>}</p>
          </div>
        )}
        {p.exists && <p className="text-[11px] text-slate-500 mt-2">{t('clinic.profile.updated', { when: when(p.updatedAt), by: p.source === 'PARENT' ? t('clinic.profile.byParent') : (p.updatedByName || t('clinic.profile.byStaff')) })}</p>}
      </div>

      {(msg || error) && <p className={`text-sm flex items-center gap-1.5 rounded-xl p-3 ${error ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>{error ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}{error || msg}</p>}

      <form onSubmit={record} className={`${cardCls} space-y-3`}>
        <h3 className="font-bold text-slate-900 flex items-center gap-2"><Stethoscope className="w-5 h-5 text-primary" />{t('clinic.visit.title')}</h3>
        <div className="flex flex-wrap gap-1.5">
          {C_KINDS.map((k) => <button type="button" key={k} onClick={() => setVisit((v) => ({ ...v, kind: k, notifyParent: k !== 'CHECKUP' }))} className={`px-3 py-1.5 rounded-full text-xs border ${visit.kind === k ? 'bg-primary text-white border-primary' : 'bg-white text-slate-700 border-slate-300'}`}>{t(`clinic.kinds.${k}`)}</button>)}
        </div>
        <Field label={t('clinic.complaint')} required>
          <input value={visit.complaint} onChange={setV('complaint')} maxLength={300} className={inputCls} />
          <div className="flex flex-wrap gap-1.5 mt-2">
            {C_QUICK_COMPLAINTS.map((k) => <button type="button" key={k} onClick={() => setVisit((v) => ({ ...v, complaint: t(`clinic.quick.${k}`) }))} className="px-2.5 py-1 rounded-full text-xs border border-slate-200 text-slate-600 hover:bg-slate-50">{t(`clinic.quick.${k}`)}</button>)}
          </div>
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={<span className="flex items-center gap-1"><Thermometer className="w-3.5 h-3.5" />{t('clinic.temperature')}</span>}><input inputMode="decimal" dir="ltr" placeholder="36.8" value={visit.temperature} onChange={setV('temperature')} className={inputCls} /></Field>
          <Field label={t('clinic.action')}><input value={visit.action} onChange={setV('action')} maxLength={400} className={inputCls} /></Field>
        </div>
        <Field label={<span className="flex items-center gap-1"><Pill className="w-3.5 h-3.5" />{t('clinic.medication')}</span>}>
          <input value={visit.medication} onChange={setV('medication')} maxLength={300} placeholder={t('clinic.medicationPh')} className={inputCls} />
          {visit.medication && !p.medConsent && (
            <label className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2 mt-2 cursor-pointer">
              <input type="checkbox" className="mt-0.5 accent-primary" checked={visit.consentByPhone} onChange={(e) => setVisit((v) => ({ ...v, consentByPhone: e.target.checked }))} />{t('clinic.consentByPhone')}
            </label>
          )}
        </Field>
        <Field label={t('clinic.outcome')} required>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {C_OUTCOMES.map((k) => <button type="button" key={k} onClick={() => setVisit((v) => ({ ...v, outcome: k }))} className={`py-2 px-2 rounded-xl text-xs border ${visit.outcome === k ? 'ring-2 ring-primary/30 ' : ''}${C_OUTCOME_STYLE[k]}`}>{t(`clinic.outcomes.${k}`)}</button>)}
          </div>
        </Field>
        <Field label={t('clinic.notes')}><textarea rows={2} value={visit.notes} onChange={setV('notes')} maxLength={1000} className={inputCls} /></Field>
        <label className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer">
          <input type="checkbox" className="mt-1 accent-primary" checked={visit.notifyParent} onChange={(e) => setVisit((v) => ({ ...v, notifyParent: e.target.checked }))} />
          <span>{t('clinic.notifyParent')}<span className="block text-xs text-slate-500">{t('clinic.notifyHint')}</span></span>
        </label>
        <button disabled={busy || !visit.complaint.trim() || !visit.outcome} className={`${btn} bg-primary text-white w-full justify-center`}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}{t('clinic.visit.save')}</button>
      </form>

      <div className={`${cardCls} space-y-3`}>
        <h3 className="font-bold text-slate-900 flex items-center gap-2"><HeartPulse className="w-5 h-5 text-primary" />{t('clinic.profile.title')}</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={t('clinic.profile.allergies')}><textarea rows={2} value={profile.allergies} onChange={setP('allergies')} className={inputCls} /></Field>
          <Field label={t('clinic.profile.chronic')}><textarea rows={2} value={profile.chronic} onChange={setP('chronic')} className={inputCls} /></Field>
          <Field label={t('clinic.profile.medications')}><textarea rows={2} value={profile.medications} onChange={setP('medications')} className={inputCls} /></Field>
          <Field label={t('clinic.profile.bloodType')}><select value={profile.bloodType} onChange={setP('bloodType')} className={inputCls} dir="ltr"><option value="">—</option>{C_BLOOD.map((b) => <option key={b} value={b}>{b}</option>)}</select></Field>
          <Field label={t('clinic.profile.emergencyName')}><input value={profile.emergency.name} onChange={setEm('name')} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('clinic.profile.emergencyRelation')}><select value={profile.emergency.relation} onChange={setEm('relation')} className={inputCls}><option value="">—</option>{C_RELATIONS.map((r) => <option key={r} value={r}>{t(`clinic.relations.${r}`)}</option>)}</select></Field>
            <Field label={t('clinic.profile.emergencyPhone')}><input dir="ltr" inputMode="tel" placeholder="05xxxxxxxx" value={profile.emergency.phone} onChange={setEm('phone')} className={inputCls} /></Field>
          </div>
        </div>
        <Field label={t('clinic.profile.staffNotes')}><textarea rows={2} value={profile.staffNotes} onChange={setP('staffNotes')} className={inputCls} /></Field>
        <p className="text-xs text-slate-500">{t('clinic.profile.consentOnlyParent')}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={saveProfile} className={`${btn} bg-slate-800 text-white`}>{t('clinic.profile.save')}</button>
          <button type="button" disabled={busy} onClick={requestProfile} className={`${btn} border border-primary text-primary`}><Send className="w-4 h-4" />{t('clinic.profile.requestParent')}</button>
        </div>
      </div>

      <div className={`${cardCls} space-y-2`}>
        <h3 className="font-bold text-slate-900 flex items-center gap-2"><ClipboardList className="w-5 h-5 text-primary" />{t('clinic.history')}</h3>
        {!data.visits.length ? <p className="text-sm text-slate-500">{t('clinic.noVisits')}</p> : data.visits.map((v) => <VisitCard key={v.id} v={v} t={t} onResend={resend} busy={busy} />)}
      </div>
    </div>
  );
}

function Finder({ onOpen, t }) {
  const [term, setTerm] = useState('');
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault();
    const id = digits(term);
    if (/^\d{9,15}$/.test(id)) { onOpen(id); return; }
    setBusy(true);
    try { setResults(await searchStudents(term, 12)); } catch { setResults([]); } finally { setBusy(false); }
  };
  return (
    <div className={`${cardCls} space-y-3`}>
      <form onSubmit={go} className="flex gap-2">
        <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('clinic.searchPh')} className={inputCls} />
        <button disabled={busy || term.trim().length < 2} className={`${btn} bg-primary text-white`}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}{t('clinic.search')}</button>
      </form>
      <p className="text-xs text-slate-500">{t('clinic.searchHint')}</p>
      {results.map((s) => (
        <button key={s.nationalId} type="button" onClick={() => onOpen(s.nationalId)} className="w-full text-start rounded-xl border border-slate-100 hover:border-primary/40 p-3 text-sm">
          <b className="text-slate-900">{studentDisplayName(s)}</b>
          <span className="block text-xs text-slate-500">{[s.gradeName, s.className, s.branchName].filter(Boolean).join(' • ')}</span>
        </button>
      ))}
    </div>
  );
}

function VisitsTab({ t, branches }) {
  const [f, setF] = useState({ from: dayStr(-6), to: dayStr(), branch: '', q: '' });
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const load = async () => { setBusy(true); setError(null); try { setRows((await callClinic('clinicVisits', f)).visits); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const resend = async (v) => { setBusy(true); try { await callClinic('clinicResendNotice', { visitId: v.id }); await load(); } catch (e) { setError(e.message); setBusy(false); } };
  return (
    <div className="space-y-3">
      <Filters f={f} setF={setF} branches={branches} t={t} onGo={load} busy={busy} withQ />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className={`${cardCls} space-y-2`}>
        {rows === null ? <Loader2 className="w-5 h-5 animate-spin text-primary mx-auto" /> : !rows.length ? <p className="text-sm text-slate-500">{t('clinic.noVisits')}</p> : rows.map((v) => <VisitCard key={v.id} v={v} t={t} onResend={resend} busy={busy} showStudent />)}
      </div>
    </div>
  );
}

function Filters({ f, setF, branches, t, onGo, busy, withQ }) {
  return (
    <div className={`${cardCls} grid grid-cols-2 md:grid-cols-5 gap-3 items-end`}>
      <Field label={t('clinic.from')}><input type="date" dir="ltr" value={f.from} onChange={(e) => setF((x) => ({ ...x, from: e.target.value }))} className={inputCls} /></Field>
      <Field label={t('clinic.to')}><input type="date" dir="ltr" value={f.to} onChange={(e) => setF((x) => ({ ...x, to: e.target.value }))} className={inputCls} /></Field>
      <Field label={t('clinic.branch')}><select value={f.branch} onChange={(e) => setF((x) => ({ ...x, branch: e.target.value }))} className={inputCls}><option value="">{t('clinic.allBranches')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
      {withQ ? <Field label={t('clinic.searchShort')}><input value={f.q} onChange={(e) => setF((x) => ({ ...x, q: e.target.value }))} className={inputCls} /></Field> : <div />}
      <button type="button" disabled={busy} onClick={onGo} className={`${btn} bg-primary text-white justify-center`}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}{t('clinic.show')}</button>
    </div>
  );
}

function Box({ title, rows }) {
  return (
    <div className={cardCls}>
      <h4 className="font-bold text-slate-900 text-sm mb-2">{title}</h4>
      {!rows.length ? <p className="text-xs text-slate-400">—</p> : rows.map(([a, n]) => <div key={a} className="flex justify-between text-sm py-1 border-b border-slate-50 last:border-0"><span className="text-slate-700">{a}</span><b className="tabular-nums">{n}</b></div>)}
    </div>
  );
}

function ReportTab({ t, branches, i18n }) {
  const [f, setF] = useState({ from: dayStr(-29), to: dayStr(), branch: '' });
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const load = async () => { setBusy(true); setError(null); try { setR(await callClinic('clinicReport', f)); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const list = (obj, ns) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => [t(`clinic.${ns}.${k}`), n]);
  const print = () => {
    if (!r) return;
    const tbl = (title, rows) => `<h3>${escapeHtml(title)}</h3><table><tbody>${rows.map(([a, n]) => `<tr><td>${escapeHtml(a)}</td><td style="width:60px"><b>${n}</b></td></tr>`).join('') || '<tr><td>—</td></tr>'}</tbody></table>`;
    printPage({
      title: t('clinic.report.title'), subtitle: `${r.from} → ${r.to}`, school: t('trips.print.school'), dir: i18n.dir(), lang: i18n.language,
      css: 'table{width:100%;border-collapse:collapse;margin-bottom:10px}td{border:1px solid #cbd5e1;padding:4px 8px}h3{color:#0369a1;margin:12px 0 4px}',
      body: `<p>${escapeHtml(t('clinic.report.total'))}: <b>${r.total}</b> — ${escapeHtml(t('clinic.report.students'))}: <b>${r.students}</b></p>`
        + tbl(t('clinic.report.byKind'), list(r.byKind, 'kinds')) + tbl(t('clinic.report.byOutcome'), list(r.byOutcome, 'outcomes'))
        + tbl(t('clinic.report.byBranch'), r.byBranch.map((x) => [x.name, x.count])) + tbl(t('clinic.report.topComplaints'), r.topComplaints.map((x) => [x.name, x.count]))
        + tbl(t('clinic.report.repeated'), r.repeated.map((x) => [`${x.name} — ${x.branchName}`, x.count])),
    });
  };
  return (
    <div className="space-y-3">
      <Filters f={f} setF={setF} branches={branches} t={t} onGo={load} busy={busy} />
      {error && <p className="text-sm text-red-600">{error}</p>}
      {r && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className={cardCls}><p className="text-xs text-slate-500">{t('clinic.report.total')}</p><p className="text-2xl font-bold tabular-nums">{r.total}</p></div>
            <div className={cardCls}><p className="text-xs text-slate-500">{t('clinic.report.students')}</p><p className="text-2xl font-bold tabular-nums">{r.students}</p></div>
            <div className={cardCls}><p className="text-xs text-slate-500">{t('clinic.report.noticesFailed')}</p><p className={`text-2xl font-bold tabular-nums ${r.noticesFailed ? 'text-red-600' : ''}`}>{r.noticesFailed}</p></div>
            <button type="button" onClick={print} className={`${btn} border border-primary text-primary ms-auto`}><Printer className="w-4 h-4" />{t('clinic.report.print')}</button>
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            <Box title={t('clinic.report.byKind')} rows={list(r.byKind, 'kinds')} />
            <Box title={t('clinic.report.byOutcome')} rows={list(r.byOutcome, 'outcomes')} />
            <Box title={t('clinic.report.byBranch')} rows={r.byBranch.map((x) => [x.name, x.count])} />
            <Box title={t('clinic.report.topComplaints')} rows={r.topComplaints.map((x) => [x.name, x.count])} />
            <Box title={t('clinic.report.repeated')} rows={r.repeated.map((x) => [`${x.name} — ${x.branchName}`, x.count])} />
          </div>
        </>
      )}
    </div>
  );
}

function LogTab({ t }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { callClinic('clinicAccessLog').then((r) => setItems(r.items)).catch((e) => setError(e.message)); }, []);
  return (
    <div className={`${cardCls} space-y-1`}>
      <p className="text-xs text-slate-500 mb-2">{t('clinic.log.hint')}</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {items === null && !error ? <Loader2 className="w-5 h-5 animate-spin text-primary mx-auto" /> : (items || []).map((x) => (
        <div key={x.id} className="flex flex-wrap items-center gap-2 text-sm py-1 border-b border-slate-50 last:border-0">
          <span className="text-xs text-slate-400" dir="ltr">{when(x.at)}</span>
          <b className="text-slate-800">{x.byName || t('clinic.log.parent')}</b>
          <span className="text-slate-500">{t(`clinic.log.actions.${x.action}`)}</span>
          <span className="text-slate-700">{x.studentName}</span>
        </div>
      ))}
    </div>
  );
}

// «عيادة المدرسة»: the doctor finds a student, reads the health alerts, records
// the visit and tells the parent on WhatsApp; visits, reports and (for the
// admins) who opened which file.
export default function Clinic() {
  const { t, i18n } = useTranslation();
  const { userData } = useAuthStore();
  const branches = useBranches();
  const admin = userData?.role === 'ADMIN' || userData?.isOwner === true;
  const [tab, setTab] = useState('file');
  const [studentId, setStudentId] = useState(null);
  const [copied, setCopied] = useState(false);
  const tabs = [['file', Stethoscope, 'clinic.tabs.file'], ['visits', ClipboardList, 'clinic.tabs.visits'], ['report', BarChart3, 'clinic.tabs.report'], ...(admin ? [['log', ShieldCheck, 'clinic.tabs.log']] : [])];
  const copyLink = async () => { try { await navigator.clipboard.writeText(clinicLink()); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard unavailable */ } };

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><HeartPulse className="w-7 h-7 text-primary" />{t('clinic.title')}</h1>
          <p className="text-sm text-slate-500">{t('clinic.subtitle')}</p>
        </div>
        <button type="button" onClick={copyLink} className={`${btn} border border-slate-200 text-slate-600`}><Link2 className="w-4 h-4" />{copied ? t('clinic.copied') : t('clinic.copyParentLink')}</button>
      </div>
      <div className="flex gap-1 border-b border-slate-200 overflow-x-auto">
        {tabs.map(([k, Icon, label]) => <button key={k} type="button" onClick={() => setTab(k)} className={`px-4 py-2 text-sm flex items-center gap-1.5 border-b-2 whitespace-nowrap ${tab === k ? 'border-primary text-primary font-bold' : 'border-transparent text-slate-500'}`}><Icon className="w-4 h-4" />{t(label)}</button>)}
      </div>
      {tab === 'file' && (studentId ? <StudentFile studentId={studentId} onClose={() => setStudentId(null)} t={t} /> : <Finder onOpen={setStudentId} t={t} />)}
      {tab === 'visits' && <VisitsTab t={t} branches={branches} />}
      {tab === 'report' && <ReportTab t={t} branches={branches} i18n={i18n} />}
      {tab === 'log' && admin && <LogTab t={t} />}
    </div>
  );
}
