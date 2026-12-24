import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { FileSpreadsheet, Download, Upload, Loader2, RefreshCw, Send, ChevronLeft, FileDown, ClipboardX } from 'lucide-react';
import { btn, inputCls, Pill } from '../components/platform/ui';
import PhoneLink from '../components/common/PhoneLink';
import { callExam, EXAM_STATUS_STYLES, WA_STATUS_STYLES, WA_FAILED } from '../config/examAbsence';
import { downloadExamTemplate, readExamSheet } from '../utils/examAbsenceExcel';
import { exportXlsx } from '../utils/exportXlsx';

const DEFAULT_TITLE = 'غياب الاختبارات النهائية — الفصل الدراسي الأول';
const ROW_STYLES = { READY: 'bg-emerald-50 text-emerald-700 border-emerald-200', NO_PHONE: 'bg-amber-50 text-amber-800 border-amber-200', OUT_OF_SCOPE: 'bg-slate-100 text-slate-600 border-slate-200' };
const dm = (day) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}` : '—');

function Tile({ value, label, tone = 'text-slate-900' }) {
  return (
    <div className="border border-slate-200 rounded-xl p-3 bg-white">
      <b className={`text-xl block ${tone}`}>{value}</b>
      <span className="text-xs text-slate-500">{label}</span>
    </div>
  );
}

function Subjects({ list }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
      {list.map((x) => (
        <span key={x.subject} className={x.attended ? 'text-violet-700 line-through decoration-violet-400' : ''}>
          {x.subject} <span dir="ltr" className="text-slate-500">{dm(x.retakeDay)}</span>
        </span>
      ))}
    </div>
  );
}

// Upload → preview (matched with the roster) → send WhatsApp + create the calls.
function Importer({ onDone }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState(null);
  const [title, setTitle] = useState(DEFAULT_TITLE);
  const [agents, setAgents] = useState([]);
  const [show, setShow] = useState('ALL');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const pick = async (file) => {
    if (!file) return;
    setError(null);
    setResult(null);
    setPreview(null);
    setBusy(true);
    try {
      const sheet = await readExamSheet(file);
      setRows(sheet.rows);
      setFileName(file.name);
      const p = await callExam('examAbsenceImport', { rows: sheet.rows, preview: true });
      setPreview(p);
      setAgents([]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await callExam('examAbsenceImport', { rows, title: title.trim(), agents });
      setResult(r);
      setPreview(null);
      setRows(null);
      onDone(r.batchId);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const shown = (preview?.list || []).filter((x) => show === 'ALL' || (show === 'READY' ? x.status === 'READY' : x.status !== 'READY'));
  const c = preview?.counts || {};
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={downloadExamTemplate} className={btn.ghost}><Download className="w-4 h-4" />{t('examAbsence.template')}</button>
        <label className={`${btn.primary} cursor-pointer`}>
          {busy && !preview ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}{t('examAbsence.upload')}
          <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {fileName && preview && <span className="text-xs text-slate-500 inline-flex items-center gap-1"><FileSpreadsheet className="w-4 h-4" />{fileName}</span>}
      </div>
      <p className="text-xs text-slate-500">{t('examAbsence.templateHint')}</p>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {result && (
        <p className="text-sm bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3 py-2">
          {t('examAbsence.done', { created: result.created, sent: result.sent, failed: result.failed })}
          {!result.waReady && <span className="block text-amber-700">{t('examAbsence.waNotReady')}</span>}
        </p>
      )}

      {preview && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <Tile value={preview.rows} label={t('examAbsence.p.rows')} />
            <Tile value={preview.students} label={t('examAbsence.p.students', { subjects: preview.subjects })} />
            <Tile value={preview.ready} label={t('examAbsence.p.ready')} tone="text-emerald-700" />
            <Tile value={c.NO_PHONE || 0} label={t('examAbsence.p.noPhone')} tone="text-amber-700" />
            <Tile value={(c.NOT_FOUND || 0) + (c.BAD_DATE || 0) + (c.PAST_DATE || 0) + (c.OUT_OF_SCOPE || 0)} label={t('examAbsence.p.problems')} tone="text-rose-700" />
          </div>
          {(preview.rowIssues?.noSubject > 0 || preview.rowIssues?.badDate > 0) && (
            <p className="text-xs text-amber-700">{t('examAbsence.p.rowIssues', { noSubject: preview.rowIssues.noSubject, badDate: preview.rowIssues.badDate })}</p>
          )}
          {!preview.waReady && <p className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">{t('examAbsence.waNotReady')}</p>}
          <div className="flex gap-1.5 text-xs">
            {['ALL', 'READY', 'PROBLEM'].map((k) => (
              <button key={k} type="button" onClick={() => setShow(k)} className={`px-2.5 py-1 rounded-lg border ${show === k ? 'bg-primary text-white border-primary' : 'bg-white border-slate-200 text-slate-600'}`}>{t(`examAbsence.p.show.${k}`)}</button>
            ))}
          </div>
          <div className="overflow-x-auto max-h-96 overflow-y-auto border border-slate-100 rounded-xl">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs sticky top-0"><tr>
                <th className="text-start px-3 py-2">{t('examAbsence.col.student')}</th>
                <th className="text-start px-3 py-2">{t('examAbsence.col.branch')}</th>
                <th className="text-start px-3 py-2">{t('examAbsence.col.subjects')}</th>
                <th className="text-start px-3 py-2">{t('examAbsence.col.parent')}</th>
                <th className="text-start px-3 py-2">{t('examAbsence.col.state')}</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-50">
                {shown.map((x) => (
                  <tr key={x.key}>
                    <td className="px-3 py-2"><span className="font-medium text-slate-900">{x.name || x.studentId}</span>{x.grade && <span className="block text-xs text-slate-500">{x.grade}</span>}</td>
                    <td className="px-3 py-2 text-xs text-slate-600">{[x.branchName, x.curriculum && t(`examAbsence.curriculum.${x.curriculum}`)].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="px-3 py-2 text-xs"><Subjects list={x.subjects} /></td>
                    <td className="px-3 py-2 text-xs" dir="ltr">{x.phoneTail ? `…${x.phoneTail}` : '—'}</td>
                    <td className="px-3 py-2"><Pill className={ROW_STYLES[x.status] || 'bg-rose-50 text-rose-700 border-rose-200'}>{t(`examAbsence.rowStatus.${x.status}`)}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">{t('examAbsence.title')}</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className={inputCls} />
              <p className="text-xs text-slate-500">{t('examAbsence.sendHint')}</p>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">{t('examAbsence.agents')}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 max-h-36 overflow-y-auto">
                {(preview.agents || []).map((a) => (
                  <label key={a.id} className="flex items-center gap-1.5 text-sm text-slate-700">
                    <input type="checkbox" checked={agents.includes(a.id)} onChange={(e) => setAgents((p) => (e.target.checked ? [...p, a.id] : p.filter((x) => x !== a.id)))} />{a.name}
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-500">{t('examAbsence.agentsHint')}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={busy || !preview.ready} onClick={submit} className={btn.primary}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}{t('examAbsence.submit', { n: preview.ready })}</button>
            <button type="button" disabled={busy} onClick={() => { setPreview(null); setRows(null); }} className={btn.ghost}>{t('common.cancel')}</button>
          </div>
          {busy && <p className="text-xs text-slate-500">{t('examAbsence.sending')}</p>}
        </div>
      )}
    </div>
  );
}

// One batch: the students, their WhatsApp message, their call and their state.
function BatchView({ batchId, onBack }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ branch: '', curriculum: '', subject: '', status: '' });

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setData(await callExam('examAbsenceStudents', { batchId }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }, [batchId]);
  useEffect(() => { load(); }, [load]);

  const students = useMemo(() => data?.students || [], [data]);
  const opts = useMemo(() => ({
    branches: [...new Map(students.map((x) => [x.branch, x.branchName])).entries()],
    subjects: [...new Set(students.flatMap((x) => x.subjects.map((s) => s.subject)))].sort((a, b) => a.localeCompare(b, 'ar')),
    statuses: [...new Set(students.map((x) => x.status))],
  }), [students]);
  const list = students.filter((x) => (!f.branch || x.branch === f.branch) && (!f.curriculum || x.curriculum === f.curriculum)
    && (!f.subject || x.subjects.some((s) => s.subject === f.subject)) && (!f.status || x.status === f.status));

  const k = {
    sent: list.filter((x) => x.wa && !WA_FAILED.includes(x.wa.status)).length,
    seen: list.filter((x) => ['delivered', 'read'].includes(x.wa?.status)).length,
    failed: list.filter((x) => WA_FAILED.includes(x.wa?.status)).length,
    calls: list.filter((x) => ['DONE', 'FAILED', 'CLOSED'].includes(x.call.status)).length,
    attended: list.filter((x) => ['ATTENDED_ORIGINAL', 'PARTIAL_ATTENDED'].includes(x.status)).length,
  };
  const callLabel = (c) => (c.status === 'PENDING' || !c.status ? t('examAbsence.call.PENDING') : t(`callTasks.results.${c.result}`, c.result || c.status));
  const callTone = (c) => (c.status === 'DONE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : c.status === 'FAILED' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-amber-50 text-amber-800 border-amber-200');

  const exportAll = () => exportXlsx(`${data.batch.title}.xlsx`, t('examAbsence.page'), [
    t('examAbsence.col.student'), t('examAbsence.col.grade'), t('examAbsence.col.branchOnly'), t('examAbsence.col.curriculum'), t('examAbsence.col.subjects'), t('examAbsence.col.retake'),
    t('examAbsence.col.wa'), t('examAbsence.col.call'), t('examAbsence.col.agent'), t('examAbsence.col.state'), t('examAbsence.col.note'),
  ], list.map((x) => [
    x.name, x.grade, x.branchName, x.curriculum ? t(`examAbsence.curriculum.${x.curriculum}`) : '', x.subjects.map((s) => s.subject + (s.attended ? ` (${t('examAbsence.attendedShort')})` : '')).join('، '),
    x.subjects.map((s) => `${s.subject}: ${s.retakeDay}`).join(' — '), x.wa ? t(`waDiag.status.${x.wa.status}`, x.wa.status) : '', callLabel(x.call), x.call.agent, t(`examAbsence.status.${x.status}`), x.call.note,
  ]));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onBack} className={btn.ghost}><ChevronLeft className="w-4 h-4 rotate-180" />{t('examAbsence.back')}</button>
        <h2 className="font-bold text-slate-900 flex-1">{data?.batch?.title}</h2>
        <button type="button" onClick={load} disabled={busy} className={btn.ghost}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}{t('examAbsence.refresh')}</button>
        {data && <button type="button" onClick={exportAll} className={btn.ghost}><FileDown className="w-4 h-4" />{t('examAbsence.export')}</button>}
      </div>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
            <Tile value={list.length} label={t('examAbsence.k.students')} />
            <Tile value={k.sent} label={t('examAbsence.k.sent')} />
            <Tile value={k.seen} label={t('examAbsence.k.seen')} tone="text-emerald-700" />
            <Tile value={k.failed} label={t('examAbsence.k.failed')} tone="text-rose-700" />
            <Tile value={`${k.calls} / ${list.length}`} label={t('examAbsence.k.calls')} />
            <Tile value={k.attended} label={t('examAbsence.k.attended')} tone="text-violet-700" />
          </div>
          <div className="flex flex-wrap gap-2">
            <select value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })} className={`${inputCls} w-auto`}><option value="">{t('examAbsence.f.branch')}</option>{opts.branches.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
            <select value={f.curriculum} onChange={(e) => setF({ ...f, curriculum: e.target.value })} className={`${inputCls} w-auto`}><option value="">{t('examAbsence.f.curriculum')}</option>{['AMERICAN', 'BRITISH'].map((c) => <option key={c} value={c}>{t(`examAbsence.curriculum.${c}`)}</option>)}</select>
            <select value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} className={`${inputCls} w-auto`}><option value="">{t('examAbsence.f.subject')}</option>{opts.subjects.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={`${inputCls} w-auto`}><option value="">{t('examAbsence.f.status')}</option>{opts.statuses.map((s) => <option key={s} value={s}>{t(`examAbsence.status.${s}`)}</option>)}</select>
          </div>
          <div className="overflow-x-auto bg-white border border-slate-200 rounded-2xl">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs"><tr>
                <th className="text-start px-3 py-2">{t('examAbsence.col.student')}</th>
                <th className="text-start px-3 py-2">{t('examAbsence.col.branch')}</th>
                <th className="text-start px-3 py-2">{t('examAbsence.col.subjects')}</th>
                <th className="text-start px-3 py-2">{t('examAbsence.col.parent')}</th>
                <th className="text-start px-3 py-2">{t('examAbsence.col.wa')}</th>
                <th className="text-start px-3 py-2">{t('examAbsence.col.call')}</th>
                <th className="text-start px-3 py-2">{t('examAbsence.col.state')}</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((x) => (
                  <tr key={x.id} className={x.status === 'ATTENDED_ORIGINAL' ? 'bg-violet-50' : x.status === 'PARTIAL_ATTENDED' ? 'bg-violet-50/50' : ''}>
                    <td className="px-3 py-2"><span className="font-medium text-slate-900">{x.name}</span><span className="block text-xs text-slate-500">{x.grade}</span></td>
                    <td className="px-3 py-2 text-xs text-slate-600">{[x.branchName, x.curriculum && t(`examAbsence.curriculum.${x.curriculum}`)].filter(Boolean).join(' · ')}</td>
                    <td className="px-3 py-2 text-xs"><Subjects list={x.subjects} /></td>
                    <td className="px-3 py-2"><PhoneLink phone={x.phone} className="text-xs" /></td>
                    <td className="px-3 py-2">{x.wa ? <span title={[x.wa.at ? format(x.wa.at, 'MM-dd HH:mm') : '', x.wa.details].filter(Boolean).join(' — ')}><Pill className={WA_STATUS_STYLES[x.wa.status] || 'bg-slate-100 text-slate-600 border-slate-200'}>{t(`waDiag.status.${x.wa.status}`, x.wa.status)}</Pill></span> : <span className="text-xs text-slate-400">—</span>}</td>
                    <td className="px-3 py-2"><Pill className={callTone(x.call)}>{callLabel(x.call)}</Pill>{x.call.agent && <span className="block text-[11px] text-slate-500 mt-0.5">{x.call.agent}</span>}</td>
                    <td className="px-3 py-2"><Pill className={EXAM_STATUS_STYLES[x.status] || ''}>{t(`examAbsence.status.${x.status}`)}</Pill>{x.call.note && <span className="block text-[11px] text-slate-500 mt-0.5 max-w-[14rem] truncate" title={x.call.note}>{x.call.note}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.length && <p className="text-sm text-slate-400 p-4">{t('examAbsence.empty')}</p>}
          </div>
        </>
      )}
    </div>
  );
}

// «غياب الاختبارات النهائية»: upload the absentees' file, then follow each batch.
export default function ExamAbsence() {
  const { t } = useTranslation();
  const [batches, setBatches] = useState(null);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => callExam('examAbsenceBatches', {}).then((r) => setBatches(r.batches)).catch((err) => setError(err.message)), []);
  useEffect(() => { load(); }, [load]);

  if (open) return <div className="p-4 sm:p-6 max-w-7xl mx-auto"><BatchView batchId={open} onBack={() => { setOpen(null); load(); }} /></div>;
  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><ClipboardX className="w-6 h-6 text-primary" />{t('examAbsence.page')}</h1>
        <p className="text-sm text-slate-500">{t('examAbsence.subtitle')}</p>
      </div>
      <Importer onDone={(id) => { load(); setOpen(id); }} />
      <div className="space-y-2">
        <h2 className="font-bold text-slate-800">{t('examAbsence.batches')}</h2>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        {batches === null && !error && <Loader2 className="w-5 h-5 animate-spin text-slate-400" />}
        {batches?.length === 0 && <p className="text-sm text-slate-400">{t('examAbsence.noBatches')}</p>}
        <ul className="space-y-2">
          {(batches || []).map((b) => (
            <li key={b.id}>
              <button type="button" onClick={() => setOpen(b.id)} className="w-full text-start bg-white border border-slate-200 rounded-xl px-4 py-3 hover:border-primary/40 flex flex-wrap items-center gap-3">
                <span className="font-medium text-slate-900 flex-1 min-w-[12rem]">{b.title}</span>
                <span className="text-xs text-slate-500">{t('examAbsence.batchLine', { students: b.students, subjects: b.subjects, sent: b.waSent || 0, failed: b.waFailed || 0 })}</span>
                <span className="text-xs text-slate-400" dir="ltr">{b.createdAt ? format(b.createdAt, 'yyyy-MM-dd HH:mm') : ''}</span>
                <span className="text-xs text-slate-500">{b.createdByName}</span>
                <ChevronLeft className="w-4 h-4 text-slate-400" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
