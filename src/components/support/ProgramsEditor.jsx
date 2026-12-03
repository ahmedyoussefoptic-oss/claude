import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Loader2, Lock } from 'lucide-react';
import { callSupport, allPrograms, PROGRAM_COLORS, colorStyle } from '../../config/support';
import { Modal, Pill, inputCls, btn } from '../platform/ui';

const DOT = {
  violet: 'bg-violet-500', emerald: 'bg-emerald-500', rose: 'bg-rose-500', teal: 'bg-teal-500', orange: 'bg-orange-500',
  fuchsia: 'bg-fuchsia-500', lime: 'bg-lime-500', indigo: 'bg-indigo-500', slate: 'bg-slate-500',
};

// «البرامج الدراسية»: تقوية and إثرائي are built in; the administration adds
// others (name in Arabic and English, a colour). One no longer offered is
// switched off — the students and groups already in it keep it.
export default function ProgramsEditor({ onClose, onSaved }) {
  const { t } = useTranslation();
  const builtin = allPrograms().filter((p) => p.builtin);
  const [list, setList] = useState(() => allPrograms().filter((p) => !p.builtin).map((p) => ({ ...p })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (i, patch) => setList((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const add = () => setList((l) => [...l, { id: '', nameAr: '', nameEn: '', color: PROGRAM_COLORS[l.length % PROGRAM_COLORS.length], active: true }]);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await callSupport('supportSavePrograms', { list: list.filter((x) => x.id || x.nameAr.trim()).map(({ id, nameAr, nameEn, color, active }) => ({ id, nameAr: nameAr.trim(), nameEn: nameEn.trim(), color, active })) });
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title={t('support.progs.title')} subtitle={t('support.progs.hint')} onClose={onClose} size="max-w-2xl"
      footer={<>
        {error && <p className="text-sm text-red-600 me-auto">{error}</p>}
        <button type="button" onClick={onClose} className={btn.ghost}>{t('common.cancel')}</button>
        <button type="button" disabled={busy} onClick={save} className={btn.primary}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{t('common.save')}</button>
      </>}>
      <div className="space-y-2">
        {builtin.map((p) => (
          <div key={p.id} className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-100 bg-slate-50 text-sm">
            <Pill className={colorStyle(p.color)}>{t(`support.types.${p.id}`)}</Pill>
            <span className="text-slate-500" dir="ltr">{p.nameEn}</span>
            <span className="ms-auto text-xs text-slate-400 flex items-center gap-1"><Lock className="w-3.5 h-3.5" />{t('support.progs.builtin')}</span>
          </div>
        ))}
        {list.map((p, i) => (
          <div key={p.id || `new${i}`} className={`rounded-xl border p-3 space-y-2 ${p.active ? 'border-slate-200' : 'border-slate-100 bg-slate-50 opacity-75'}`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={p.nameAr} maxLength={40} onChange={(e) => set(i, { nameAr: e.target.value })} placeholder={t('support.progs.nameAr')} className={inputCls} />
              <input value={p.nameEn} maxLength={40} onChange={(e) => set(i, { nameEn: e.target.value })} placeholder={t('support.progs.nameEn')} className={inputCls} dir="ltr" />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {PROGRAM_COLORS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => set(i, { color: c })} className={`w-6 h-6 rounded-full ${DOT[c]} ${p.color === c ? 'ring-2 ring-offset-2 ring-slate-400' : ''}`} />)}
              {p.nameAr.trim() && <Pill className={`ms-2 ${colorStyle(p.color)}`}>{p.nameAr}</Pill>}
              <label className="ms-auto flex items-center gap-1.5 text-sm text-slate-700">
                <input type="checkbox" checked={p.active} onChange={(e) => set(i, { active: e.target.checked })} />{t('support.progs.active')}
              </label>
            </div>
          </div>
        ))}
        <button type="button" onClick={add} className={`${btn.ghost} w-full justify-center`}><Plus className="w-4 h-4" />{t('support.progs.add')}</button>
        <p className="text-xs text-slate-500">{t('support.progs.offNote')}</p>
      </div>
    </Modal>
  );
}
