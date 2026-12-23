import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Loader2, Trash2, FolderOpen, CalendarDays, Users, CheckCircle2 } from 'lucide-react';
import { callSupport } from '../../config/support';
import { Modal, inputCls, btn } from '../platform/ui';

// The figures of a set of cycles (from their counts), for a folder's card and page.
export function foldTotals(cycles) {
  const sum = (k) => cycles.reduce((n, c) => n + (c.counts?.[k] || 0), 0);
  const days = cycles.flatMap((c) => [c.startDay, c.endDay]).filter(Boolean).sort();
  return {
    cycles: cycles.length,
    active: cycles.filter((c) => c.status === 'ACTIVE').length,
    students: sum('total'),
    consented: sum('CONSENTED'),
    withdrawn: sum('WITHDRAWN'),
    notConsented: sum('DECLINED') + sum('PLEDGE_SENT') + sum('PLEDGE_SIGNED'),
    from: days[0] || '',
    to: days[days.length - 1] || '',
  };
}

// One folder on the programmes page: its name, how many cycles and students.
export function FolderCard({ folder, cycles, onOpen }) {
  const { t } = useTranslation();
  const s = foldTotals(cycles);
  return (
    <button type="button" onClick={onOpen} className="text-start bg-gradient-to-br from-amber-50 to-white border border-amber-200 rounded-2xl p-4 hover:border-amber-400 hover:shadow-sm transition">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0"><FolderOpen className="w-5 h-5" /></span>
        <div className="min-w-0">
          <p className="font-bold text-slate-900">{folder.name}</p>
          {folder.note && <p className="text-xs text-slate-500 mt-0.5">{folder.note}</p>}
          <p className="text-xs text-amber-800 mt-1">{t('support.folders.cyclesN', { count: s.cycles })}{s.active ? ` · ${t('support.folders.activeN', { n: s.active })}` : ''}</p>
        </div>
      </div>
      {s.cycles > 0 && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 mt-3">
          {s.from && <span className="flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5 text-amber-600" /><span dir="ltr">{s.from} → {s.to}</span></span>}
          <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5 text-amber-600" />{t('support.folders.studentsN', { n: s.students })}</span>
          <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />{t('support.status.CONSENTED')}: {s.consented}</span>
        </div>
      )}
    </button>
  );
}

// Make, rename and remove folders. A removed folder's cycles stay, outside any folder.
export function FoldersEditor({ folders, cycles, onClose, onSaved }) {
  const { t } = useTranslation();
  const [list, setList] = useState(() => folders.map((f) => ({ ...f })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (i, patch) => setList((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const inside = (id) => cycles.filter((c) => c.folderId === id).length;
  const remove = (i) => {
    const f = list[i];
    if (f.id && inside(f.id) && !window.confirm(t('support.folders.removeConfirm', { name: f.name, n: inside(f.id) }))) return;
    setList((l) => l.filter((_, j) => j !== i));
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await callSupport('supportSaveFolders', { list: list.filter((x) => x.id || x.name.trim()).map(({ id, name, note }) => ({ id, name: name.trim(), note: (note || '').trim() })) });
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal title={t('support.folders.title')} subtitle={t('support.folders.hint')} onClose={onClose} size="max-w-2xl"
      footer={<>
        {error && <p className="text-sm text-red-600 me-auto">{error}</p>}
        <button type="button" onClick={onClose} className={btn.ghost}>{t('common.cancel')}</button>
        <button type="button" disabled={busy} onClick={save} className={btn.primary}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{t('common.save')}</button>
      </>}>
      <div className="space-y-2">
        {list.map((f, i) => (
          <div key={f.id || `new${i}`} className="rounded-xl border border-slate-200 p-3 flex items-start gap-2">
            <FolderOpen className="w-5 h-5 text-amber-600 mt-2 shrink-0" />
            <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={f.name} maxLength={80} onChange={(e) => set(i, { name: e.target.value })} placeholder={t('support.folders.name')} className={inputCls} />
              <input value={f.note || ''} maxLength={200} onChange={(e) => set(i, { note: e.target.value })} placeholder={t('support.folders.note')} className={inputCls} />
              {f.id && <p className="text-[11px] text-slate-400 sm:col-span-2">{t('support.folders.cyclesN', { count: inside(f.id) })}</p>}
            </div>
            <button type="button" onClick={() => remove(i)} className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg" aria-label={t('common.delete')}><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
        <button type="button" onClick={() => setList((l) => [...l, { id: '', name: '', note: '' }])} className={`${btn.ghost} w-full justify-center`}><Plus className="w-4 h-4" />{t('support.folders.add')}</button>
        <p className="text-xs text-slate-500">{t('support.folders.removeNote')}</p>
      </div>
    </Modal>
  );
}

// Put cycles in a folder: the cycles the user runs that are not in it already.
export function AddToFolder({ folder, cycles, folders, onClose, onSaved }) {
  const { t } = useTranslation();
  const choices = cycles.filter((c) => c.canManage && c.folderId !== folder.id);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const folderName = (id) => folders.find((f) => f.id === id)?.name;
  const save = async () => {
    setBusy(true);
    setError(null);
    try { await callSupport('supportSetFolder', { folderId: folder.id, cycleIds: picked }); onSaved(); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Modal title={t('support.folders.addTitle', { name: folder.name })} subtitle={t('support.folders.addHint')} onClose={onClose} size="max-w-xl"
      footer={<>
        {error && <p className="text-sm text-red-600 me-auto">{error}</p>}
        <button type="button" onClick={onClose} className={btn.ghost}>{t('common.cancel')}</button>
        <button type="button" disabled={busy || !picked.length} onClick={save} className={btn.primary}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{t('support.folders.addN', { n: picked.length })}</button>
      </>}>
      {!choices.length ? <p className="text-sm text-slate-500 text-center py-6">{t('support.folders.noChoices')}</p> : (
        <div className="space-y-1.5">
          {choices.map((c) => (
            <label key={c.id} className={`flex items-start gap-2 rounded-xl border p-2.5 text-sm cursor-pointer ${picked.includes(c.id) ? 'border-primary bg-primary/5' : 'border-slate-200'}`}>
              <input type="checkbox" className="mt-1" checked={picked.includes(c.id)} onChange={(e) => setPicked((l) => (e.target.checked ? [...l, c.id] : l.filter((x) => x !== c.id)))} />
              <span className="min-w-0">
                <span className="font-medium text-slate-900">{c.title}</span>
                <span className="block text-xs text-slate-500"><span dir="ltr">{c.startDay} → {c.endDay}</span> · {t('support.folders.studentsN', { n: c.counts?.total || 0 })}{c.folderId && folderName(c.folderId) ? ` · ${t('support.folders.nowIn', { name: folderName(c.folderId) })}` : ''}</span>
              </span>
            </label>
          ))}
        </div>
      )}
    </Modal>
  );
}
