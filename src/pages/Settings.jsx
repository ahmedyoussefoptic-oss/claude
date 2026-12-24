import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { doc, updateDoc, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../config/firebase';
import {
  useBranches,
  useDepartments,
  useComplaintTypes,
  useSubTypes,
  useProblemTypes,
  usePlatforms,
  useItemCategories,
  ensureSeeded,
} from '../hooks/useOrgData';
import { useMessageTemplates } from '../hooks/useMessageTemplates';
import WhatsAppApiSettings from '../components/settings/WhatsAppApiSettings';
import SlaSettings from '../components/settings/SlaSettings';
import PublicDesignSettings from '../components/settings/PublicDesignSettings';
import AppointmentSettings from '../components/settings/AppointmentSettings';
import BranchDailyReportSettings from '../components/settings/BranchDailyReportSettings';
import QualityReportSettings from '../components/settings/QualityReportSettings';
import CallDailyReportSettings from '../components/settings/CallDailyReportSettings';
import VisitsDailyReportSettings from '../components/settings/VisitsDailyReportSettings';
import VisitsWeeklyReportSettings from '../components/settings/VisitsWeeklyReportSettings';
import SettingsGate from '../components/settings/SettingsGate';
import OwnerSettings from '../components/settings/OwnerSettings';
import useAuthStore from '../stores/useAuthStore';
import { isOwner } from '../config/adminPermissions';
import { parseStudentRows, upsertStudents, listStudentIds } from '../utils/students';
import { parseAccountsWorkbook, importStudentAccounts } from '../utils/studentAccounts';
import { DEFAULT_TEMPLATES, TEMPLATE_PLACEHOLDERS } from '../utils/whatsapp';
import { Settings as SettingsIcon, Pencil, Check, X, Plus, Trash2, Building2, GraduationCap, Upload, Users as UsersIcon, Loader2, MessageCircle, RotateCcw, Tag, Tags, Wrench, Monitor, Package, ChevronUp, ChevronDown, GripVertical } from 'lucide-react';
import PageHero from '../components/common/PageHero';

function MessageTemplatesEditor() {
  const { t, i18n } = useTranslation();
  const listSep = i18n.language === 'ar' ? '، ' : ', ';
  const liveTemplates = useMessageTemplates();
  const [drafts, setDrafts] = useState(null); // null until first touched, then { receipt, resolution, credential }
  const [savingKey, setSavingKey] = useState(null);
  const [savedKey, setSavedKey] = useState(null);
  const [error, setError] = useState(null);

  const valueFor = (key) => drafts?.[key] ?? liveTemplates[key];

  const handleChange = (key, value) => {
    setDrafts((prev) => ({ ...(prev ?? liveTemplates), [key]: value }));
    setSavedKey(null);
  };

  const handleSave = async (key) => {
    setSavingKey(key);
    setError(null);
    try {
      await setDoc(doc(db, 'settings', 'messageTemplates'), { [key]: valueFor(key) }, { merge: true });
      setSavedKey(key);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingKey(null);
    }
  };

  const handleReset = (key) => {
    setDrafts((prev) => ({ ...(prev ?? liveTemplates), [key]: DEFAULT_TEMPLATES[key] }));
    setSavedKey(null);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
      <h3 className="font-bold text-slate-900 flex items-center gap-2 mb-2">
        <MessageCircle className="w-5 h-5 text-primary" />
        {t('settings.templatesTitle')}
      </h3>
      <p className="text-sm text-slate-500 mb-4">
        {t('settings.templatesDescriptionPre')}
        (<code dir="ltr" className="bg-slate-100 px-1 rounded">{'{{parentName}}'}</code>) {t('settings.templatesDescriptionPost')}
      </p>

      {error && <div className="bg-red-50 text-red-600 p-3 rounded-lg mb-4 text-sm">{error}</div>}

      <div className="space-y-6">
        {Object.keys(DEFAULT_TEMPLATES).map((key) => (
          <div key={key} className="border border-slate-100 rounded-xl p-4 bg-slate-50/50">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-bold text-slate-800">{t(`settings.templateLabels.${key}`)}</p>
              <button
                onClick={() => handleReset(key)}
                className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1"
                title={t('settings.restoreDefault')}
              >
                <RotateCcw className="w-3 h-3" />
                {t('settings.restoreDefault')}
              </button>
            </div>
            <textarea
              value={valueFor(key)}
              onChange={(e) => handleChange(key, e.target.value)}
              rows={7}
              dir="rtl"
              className="w-full border border-slate-200 rounded-xl p-3 text-sm font-mono outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white resize-y"
            />
            <div className="flex items-center justify-between mt-2">
              <p className="text-xs text-slate-400">
                {t('settings.availableVariables')} {TEMPLATE_PLACEHOLDERS[key].map((p) => `{{${p}}}`).join(listSep)}
              </p>
              <div className="flex items-center gap-2">
                {savedKey === key && <span className="text-xs text-emerald-600">{t('settings.savedCheck')}</span>}
                <button
                  onClick={() => handleSave(key)}
                  disabled={savingKey === key}
                  className="px-4 py-1.5 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary-dark disabled:opacity-60 flex items-center gap-2"
                >
                  {savingKey === key && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {t('common.save')}
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Classera + MIS portal logins (studentAccounts) — counts only are shown
// here; the logins themselves are read only through the tech-support tool.
function StudentAccountsImport() {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const [parsed, setParsed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setResult(null); setParsed(null);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const out = parseAccountsWorkbook(XLSX, wb);
      if (!out.records.length) throw new Error(t('settings.accountsNone'));
      setParsed({ ...out, fileName: file.name });
    } catch (err) {
      setResult({ error: err.message || t('settings.fileReadError') });
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };
  const run = async () => {
    setBusy(true); setResult(null);
    try {
      const count = await importStudentAccounts(parsed.records, (done, total) => setProgress({ done, total }));
      setResult({ count }); setParsed(null);
    } catch (err) {
      setResult({ error: err.message });
    } finally {
      setBusy(false); setProgress(null);
    }
  };
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
      <h3 className="font-bold text-slate-900 flex items-center gap-2 mb-2"><UsersIcon className="w-5 h-5 text-primary" />{t('settings.accountsTitle')}</h3>
      <p className="text-sm text-slate-500 mb-4">{t('settings.accountsDescription')}</p>
      <input ref={inputRef} type="file" accept=".xlsx,.xls" onChange={onFile} className="hidden" id="accounts-file-input" />
      <label htmlFor="accounts-file-input" className="inline-flex items-center gap-2 px-4 py-2.5 border border-dashed border-slate-300 rounded-xl text-sm text-slate-600 hover:border-primary hover:text-primary cursor-pointer"><Upload className="w-4 h-4" />{t('settings.chooseExcelFile')}</label>
      {parsed && (
        <div className="mt-4 bg-slate-50 border border-slate-100 rounded-xl p-4 text-sm space-y-2">
          <p><b>{parsed.fileName}</b> — {t('settings.accountsFound', { count: parsed.records.length, sheets: parsed.stats.sheets })}</p>
          <p className="text-xs text-slate-600">{t('settings.accountsStats', { both: parsed.stats.both, classera: parsed.stats.classeraOnly, portal: parsed.stats.portalOnly, noPortalPw: parsed.stats.noPortalPassword })}</p>
          <div className="flex gap-2">
            <button onClick={run} disabled={busy} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-60">{busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? t('settings.importingProgress', { progress: progress ? `(${progress.done}/${progress.total})` : '' }) : t('settings.confirmImportMerge')}</button>
            <button onClick={() => setParsed(null)} disabled={busy} className="px-4 py-2 text-slate-500 text-sm hover:bg-slate-100 rounded-lg">{t('common.cancel')}</button>
          </div>
        </div>
      )}
      {result?.count != null && <div className="mt-4 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-xl p-3 text-sm">{t('settings.accountsDone', { count: result.count })}</div>}
      {result?.error && <div className="mt-4 bg-red-50 text-red-600 border border-red-100 rounded-xl p-3 text-sm">{result.error}</div>}
    </div>
  );
}

function StudentImport() {
  const { t } = useTranslation();
  const branches = useBranches();
  const fileInputRef = useRef(null);
  const [parsed, setParsed] = useState(null); // { records, skipped, fileName }
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(null); // { done, total }
  const [result, setResult] = useState(null); // { count } | { error }
  const [deactivateMissing, setDeactivateMissing] = useState(false);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setResult(null);
    setParsed(null);
    try {
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      // CSV (the school's export) is read as UTF-8 text, every cell as text
      // (IDs and mobiles keep their digits as written).
      const workbook = /\.csv$/i.test(file.name)
        ? XLSX.read(new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, ''), { type: 'string', raw: true })
        : XLSX.read(buffer, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const parsedRows = parseStudentRows(rows, branches);
      // Who is in the roster now but not in this file (moved / graduated).
      const inFile = new Set(parsedRows.records.map((r) => r.nationalId));
      const current = await listStudentIds();
      const missing = current.filter((id) => !inFile.has(id));
      const newCount = parsedRows.records.filter((r) => !current.includes(r.nationalId)).length;
      setParsed({ ...parsedRows, fileName: file.name, missing, newCount });
    } catch {
      setResult({ error: t('settings.fileReadError') });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleImport = async () => {
    if (!parsed?.records?.length) return;
    setImporting(true);
    setResult(null);
    try {
      const count = await upsertStudents(parsed.records, (done, total) => setProgress({ done, total }), deactivateMissing ? parsed.missing : []);
      setResult({ count });
      setParsed(null);
    } catch (err) {
      setResult({ error: err.message });
    } finally {
      setImporting(false);
      setProgress(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-bold text-slate-900 flex items-center gap-2">
          <UsersIcon className="w-5 h-5 text-primary" />
          {t('settings.studentImportTitle')}
        </h3>
      </div>
      <p className="text-sm text-slate-500 mb-4">
        {t('settings.studentImportDescription')}
      </p>

      <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleFile} className="hidden" id="student-file-input" />
      <label
        htmlFor="student-file-input"
        className="inline-flex items-center gap-2 px-4 py-2.5 border border-dashed border-slate-300 rounded-xl text-sm text-slate-600 hover:border-primary hover:text-primary cursor-pointer transition-colors"
      >
        <Upload className="w-4 h-4" />
        {t('settings.chooseExcelFile')}
      </label>

      {parsed && (
        <div className="mt-4 bg-slate-50 border border-slate-100 rounded-xl p-4 text-sm">
          <p className="text-slate-700">
            <span className="font-medium">{parsed.fileName}</span> — {t('settings.foundRecords', { count: parsed.records.length })}
          </p>
          <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-slate-600">
            <li>{t('settings.importNew', { count: parsed.newCount })}</li>
            <li>{t('settings.importUpdated', { count: parsed.records.length - parsed.newCount })}</li>
            <li>{t('settings.importWithParentId', { count: parsed.records.length - parsed.missingParentId })}</li>
            <li className={parsed.missingMobile ? 'text-amber-600' : ''}>{t('settings.importNoMobile', { count: parsed.missingMobile })}</li>
            {Object.keys(parsed.unmatchedBranches).length > 0 && (
              <li className="text-red-600 sm:col-span-2">{t('settings.importUnmatchedBranches', { list: Object.entries(parsed.unmatchedBranches).map(([n, c]) => `${n} (${c})`).join('، ') })}</li>
            )}
          </ul>
          <p className="mt-2 text-xs text-emerald-700">{t('settings.importKeepsSaved')}</p>
          {parsed.missing.length > 0 && (
            <label className="flex items-start gap-2 mt-3 text-xs text-slate-700">
              <input type="checkbox" checked={deactivateMissing} onChange={(e) => setDeactivateMissing(e.target.checked)} className="mt-0.5" />
              <span>{t('settings.importDeactivateMissing', { count: parsed.missing.length })}</span>
            </label>
          )}
          {parsed.skipped.length > 0 && (
            <p className="text-amber-600 mt-1">
              {t('settings.skippedRows', { count: parsed.skipped.length, rows: parsed.skipped.slice(0, 10).join(', ') + (parsed.skipped.length > 10 ? '...' : '') })}
            </p>
          )}
          <div className="flex gap-2 mt-3">
            <button
              onClick={handleImport}
              disabled={importing || parsed.records.length === 0}
              className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary-dark disabled:opacity-60 flex items-center gap-2"
            >
              {importing && <Loader2 className="w-4 h-4 animate-spin" />}
              {importing ? t('settings.importingProgress', { progress: progress ? `(${progress.done}/${progress.total})` : '' }) : t('settings.confirmImportMerge')}
            </button>
            <button onClick={() => setParsed(null)} disabled={importing} className="px-4 py-2 text-slate-500 text-sm hover:bg-slate-100 rounded-lg disabled:opacity-60">
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}

      {result?.count != null && (
        <div className="mt-4 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-xl p-3 text-sm">
          {t('settings.importSuccess', { count: result.count })}
        </div>
      )}
      {result?.error && (
        <div className="mt-4 bg-red-50 text-red-600 border border-red-100 rounded-xl p-3 text-sm">{result.error}</div>
      )}
    </div>
  );
}

// Re-numbers a list after the admin moves an item (arrows or drag): every
// item gets order = its new position, in one batch. Seeds the collection
// first in case it is still showing the built-in fallback (ensureSeeded).
// Every dropdown reading these lists (useOrgData) sorts by `order`.
async function saveOrder(collectionName, list, from, to) {
  if (to < 0 || to >= list.length || from === to) return;
  await ensureSeeded(collectionName);
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  const batch = writeBatch(db);
  next.forEach((item, index) => batch.set(doc(db, collectionName, item.id), { order: index + 1 }, { merge: true }));
  await batch.commit();
}

// Up / down arrows plus a drag handle for one row of an orderable list.
function useReorder(collectionName, list, setError) {
  const [dragIndex, setDragIndex] = useState(null);
  const [overIndex, setOverIndex] = useState(null);
  const move = async (from, to) => {
    try { await saveOrder(collectionName, list, from, to); } catch (err) { setError(err.message); }
  };
  const rowProps = (index) => ({
    draggable: true,
    onDragStart: (e) => { setDragIndex(index); e.dataTransfer.effectAllowed = 'move'; },
    onDragOver: (e) => { e.preventDefault(); if (overIndex !== index) setOverIndex(index); },
    onDragLeave: () => setOverIndex((v) => (v === index ? null : v)),
    onDrop: (e) => { e.preventDefault(); const from = dragIndex; setDragIndex(null); setOverIndex(null); if (from != null) move(from, index); },
    onDragEnd: () => { setDragIndex(null); setOverIndex(null); },
    className: `${dragIndex === index ? 'opacity-40' : ''} ${overIndex === index && dragIndex !== index ? 'bg-primary/5 ring-1 ring-primary/30 rounded-lg' : ''}`,
  });
  return { move, rowProps };
}

function ReorderControls({ index, count, move }) {
  const { t } = useTranslation();
  return (
    <span className="flex items-center gap-0.5 shrink-0">
      <GripVertical className="w-4 h-4 text-slate-300 cursor-grab" title={t('settings.dragToReorder')} />
      <button type="button" disabled={index === 0} onClick={() => move(index, index - 1)} className="p-1 text-slate-400 hover:text-primary hover:bg-primary/10 rounded disabled:opacity-25" title={t('settings.moveUp')}><ChevronUp className="w-4 h-4" /></button>
      <button type="button" disabled={index === count - 1} onClick={() => move(index, index + 1)} className="p-1 text-slate-400 hover:text-primary hover:bg-primary/10 rounded disabled:opacity-25" title={t('settings.moveDown')}><ChevronDown className="w-4 h-4" /></button>
    </span>
  );
}

function EditableList({ title, icon: Icon, items, collectionName, flags = [] }) {
  const { t } = useTranslation();
  const [editingId, setEditingId] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [adding, setAdding] = useState(false);
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [error, setError] = useState(null);
  const { move, rowProps } = useReorder(collectionName, items, setError);

  const startEdit = (item) => {
    setEditingId(item.id);
    setDraftName(item.name);
    setError(null);
  };

  const saveEdit = async (id) => {
    if (!draftName.trim()) return;
    try {
      // A built-in entry (e.g. the financial category) may not be saved yet.
      await ensureSeeded(collectionName);
      await updateDoc(doc(db, collectionName, id), { name: draftName.trim() });
      setEditingId(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAdd = async () => {
    if (!newId.trim() || !newName.trim()) {
      setError(t('settings.codeAndNameRequired'));
      return;
    }
    try {
      // Must run before the write below — see ensureSeeded()'s comment in
      // useOrgData.js: adding the first-ever real document to a collection
      // that's still showing the hardcoded fallback instantly hides every
      // other fallback-only entry, since nothing backs them in Firestore.
      await ensureSeeded(collectionName);
      await setDoc(doc(db, collectionName, newId.trim().toUpperCase().replace(/\s+/g, '_')), {
        name: newName.trim(),
        order: items.length + 1,
        active: true,
      });
      setAdding(false);
      setNewId('');
      setNewName('');
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  };

  // Optional per-item booleans (e.g. problem types / platforms "يخص ولي
  // الأمر"). Seeds the collection first in case it's still the fallback.
  const toggleFlag = async (item, flag) => {
    try {
      await ensureSeeded(collectionName);
      await setDoc(doc(db, collectionName, item.id), { [flag.key]: !item[flag.key] }, { merge: true });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeactivate = async (item) => {
    if (!confirm(t('settings.hideConfirm', { name: item.name }))) return;
    try {
      await ensureSeeded(collectionName);
      await updateDoc(doc(db, collectionName, item.id), { active: false });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-slate-900 flex items-center gap-2">
          <Icon className="w-5 h-5 text-primary" />
          {title}
        </h3>
        <button onClick={() => setAdding((v) => !v)} className="text-sm text-primary hover:text-primary-dark font-medium flex items-center gap-1">
          <Plus className="w-4 h-4" />
          {t('common.add')}
        </button>
      </div>

      <p className="text-xs text-slate-400 mb-3">{t('settings.reorderHint')}</p>
      {error && <div className="bg-red-50 text-red-600 p-3 rounded-lg mb-4 text-sm">{error}</div>}

      {adding && (
        <div className="flex flex-wrap gap-2 mb-4 bg-slate-50 p-3 rounded-xl border border-slate-100">
          <input
            type="text"
            value={newId}
            onChange={(e) => setNewId(e.target.value)}
            placeholder={t('settings.codePlaceholder')}
            dir="ltr"
            className="flex-1 min-w-[160px] border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t('settings.displayNamePlaceholder')}
            className="flex-1 min-w-[160px] border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <button onClick={handleAdd} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary-dark">{t('common.save')}</button>
        </div>
      )}

      <ul className="divide-y divide-slate-100">
        {items.map((item, index) => (
          <li key={item.id} {...(editingId === item.id ? {} : rowProps(index))} className={`py-3 flex items-center gap-3 ${editingId === item.id ? '' : rowProps(index).className}`}>
            {editingId === item.id ? (
              <>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  autoFocus
                  className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-primary"
                />
                <button onClick={() => saveEdit(item.id)} className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg">
                  <Check className="w-4 h-4" />
                </button>
                <button onClick={() => setEditingId(null)} className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-lg">
                  <X className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <ReorderControls index={index} count={items.length} move={move} />
                <span className="flex-1 text-sm text-slate-800">{item.name}</span>
                {flags.map((flag) => (
                  <button
                    key={flag.key}
                    type="button"
                    onClick={() => toggleFlag(item, flag)}
                    title={flag.hint}
                    className={`text-xs px-2 py-1 rounded-full border transition-colors ${item[flag.key] ? 'bg-amber-100 text-amber-800 border-amber-200' : 'bg-white text-slate-400 border-slate-200 hover:text-slate-600'}`}
                  >
                    {item[flag.key] ? '✓ ' : ''}{flag.label}
                  </button>
                ))}
                <span className="text-xs text-slate-400 font-mono" dir="ltr">{item.id}</span>
                <button onClick={() => startEdit(item)} className="p-1.5 text-slate-500 hover:text-primary hover:bg-primary/10 rounded-lg" title={t('settings.editNameTitle')}>
                  <Pencil className="w-4 h-4" />
                </button>
                <button onClick={() => handleDeactivate(item)} className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg" title={t('settings.hideTitle')}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </li>
        ))}
        {items.length === 0 && (
          <li className="py-6 text-center text-sm text-slate-400">{t('settings.noItems')}</li>
        )}
      </ul>
    </div>
  );
}

function SubTypesEditor({ complaintTypes, subTypes }) {
  const { t } = useTranslation();
  const [activeType, setActiveType] = useState(complaintTypes[0]?.id || '');
  const [editingId, setEditingId] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState(null);

  const filtered = subTypes.filter((s) => s.parentType === activeType);
  const { move, rowProps } = useReorder('complaintSubTypes', filtered, setError);

  const startEdit = (item) => {
    setEditingId(item.id);
    setDraftName(item.name);
    setError(null);
  };

  const saveEdit = async (id) => {
    if (!draftName.trim()) return;
    try {
      await ensureSeeded('complaintSubTypes');
      await updateDoc(doc(db, 'complaintSubTypes', id), { name: draftName.trim() });
      setEditingId(null);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAdd = async () => {
    if (!newName.trim()) {
      setError(t('settings.subTypeNameRequired'));
      return;
    }
    try {
      // See ensureSeeded()'s comment in useOrgData.js — must run before the
      // write below, or the first real sub-type ever added hides every
      // other fallback-only sub-type across all three parent types at once.
      await ensureSeeded('complaintSubTypes');
      const id = `${activeType}_${Date.now()}`;
      await setDoc(doc(db, 'complaintSubTypes', id), {
        name: newName.trim(),
        parentType: activeType,
        order: filtered.length + 1,
        active: true,
      });
      setAdding(false);
      setNewName('');
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  };

  // "Visit appointment" sub-types show the slot picker on the forms.
  const toggleAppointment = async (item) => {
    try {
      await ensureSeeded('complaintSubTypes');
      await setDoc(doc(db, 'complaintSubTypes', item.id), { appointment: !item.appointment }, { merge: true });
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeactivate = async (item) => {
    if (!confirm(t('settings.hideConfirm', { name: item.name }))) return;
    try {
      await ensureSeeded('complaintSubTypes');
      await updateDoc(doc(db, 'complaintSubTypes', item.id), { active: false });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-slate-900 flex items-center gap-2">
          <Tags className="w-5 h-5 text-primary" />
          {t('settings.subTypesTitle')}
        </h3>
        <button onClick={() => setAdding((v) => !v)} className="text-sm text-primary hover:text-primary-dark font-medium flex items-center gap-1">
          <Plus className="w-4 h-4" />
          {t('common.add')}
        </button>
      </div>

      <p className="text-sm text-slate-500 mb-4">{t('settings.subTypesHint')}</p>

      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1">
        {complaintTypes.map((ct) => (
          <button
            key={ct.id}
            onClick={() => { setActiveType(ct.id); setAdding(false); setEditingId(null); }}
            className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors ${activeType === ct.id ? 'bg-primary text-white font-medium' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {ct.name}
          </button>
        ))}
      </div>

      {error && <div className="bg-red-50 text-red-600 p-3 rounded-lg mb-4 text-sm">{error}</div>}

      {adding && (
        <div className="flex flex-wrap gap-2 mb-4 bg-slate-50 p-3 rounded-xl border border-slate-100">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t('settings.subTypeNamePlaceholder')}
            className="flex-1 min-w-[200px] border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <button onClick={handleAdd} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary-dark">{t('common.save')}</button>
        </div>
      )}

      <ul className="divide-y divide-slate-100">
        {filtered.map((item, index) => (
          <li key={item.id} {...(editingId === item.id ? {} : rowProps(index))} className={`py-3 flex items-center gap-3 ${editingId === item.id ? '' : rowProps(index).className}`}>
            {editingId === item.id ? (
              <>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  autoFocus
                  className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-primary"
                />
                <button onClick={() => saveEdit(item.id)} className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg">
                  <Check className="w-4 h-4" />
                </button>
                <button onClick={() => setEditingId(null)} className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-lg">
                  <X className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <ReorderControls index={index} count={filtered.length} move={move} />
                <span className="flex-1 text-sm text-slate-800">{item.name}</span>
                <button
                  type="button"
                  onClick={() => toggleAppointment(item)}
                  className={`text-xs px-2 py-1 rounded-full border transition-colors ${item.appointment ? 'bg-sky-100 text-sky-800 border-sky-200' : 'bg-white text-slate-400 border-slate-200 hover:text-slate-600'}`}
                >
                  {item.appointment ? '✓ ' : ''}{t('settings.appointmentFlag')}
                </button>
                <button onClick={() => startEdit(item)} className="p-1.5 text-slate-500 hover:text-primary hover:bg-primary/10 rounded-lg" title={t('settings.editNameTitle')}>
                  <Pencil className="w-4 h-4" />
                </button>
                <button onClick={() => handleDeactivate(item)} className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg" title={t('settings.hideTitle')}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="py-6 text-center text-sm text-slate-400">{t('settings.noSubTypesYet')}</li>
        )}
      </ul>
    </div>
  );
}

export default function Settings() {
  const { t } = useTranslation();
  const branches = useBranches();
  const departments = useDepartments();
  const complaintTypes = useComplaintTypes();
  const subTypes = useSubTypes();
  const problemTypes = useProblemTypes();
  const platforms = usePlatforms();
  const itemCategories = useItemCategories();
  const { userData } = useAuthStore();

  return (
    <SettingsGate>
    <div className="max-w-4xl mx-auto space-y-6">
      <PageHero
        icon={SettingsIcon}
        title={t('nav.settings')}
        subtitle={t('settings.pageSubtitle')}
      />

      {isOwner(userData) && <OwnerSettings />}

      <EditableList title={t('settings.branchesTitle')} icon={Building2} items={branches} collectionName="branches" />
      <EditableList title={t('settings.departmentsTitle')} icon={GraduationCap} items={departments} collectionName="departments" />
      <EditableList title={t('settings.complaintTypesTitle')} icon={Tag} items={complaintTypes} collectionName="complaintTypes" flags={[{ key: 'appointment', label: t('settings.appointmentFlag') }, { key: 'adminQuality', label: t('settings.adminQualityFlag'), hint: t('settings.adminQualityHint') }]} />
      <SubTypesEditor complaintTypes={complaintTypes} subTypes={subTypes} />
      <EditableList title={t('settings.problemTypesTitle')} icon={Wrench} items={problemTypes} collectionName="problemTypes" flags={[{ key: 'parentRelated', label: t('settings.parentRelatedFlag') }]} />
      <EditableList title={t('settings.platformsTitle')} icon={Monitor} items={platforms} collectionName="platforms" flags={[{ key: 'parentRelated', label: t('settings.parentRelatedFlag') }]} />
      <EditableList title={t('settings.itemCategoriesTitle')} icon={Package} items={itemCategories} collectionName="itemCategories" />
      <StudentImport />
      <StudentAccountsImport />
      <PublicDesignSettings />
      <SlaSettings />
      <AppointmentSettings />
      <MessageTemplatesEditor />
      <WhatsAppApiSettings />
      <BranchDailyReportSettings />
      <QualityReportSettings />
      <CallDailyReportSettings />
      <VisitsDailyReportSettings />
      <VisitsWeeklyReportSettings />
    </div>
    </SettingsGate>
  );
}
