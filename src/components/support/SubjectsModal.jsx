import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, BookOpen } from 'lucide-react';
import { callSupport, SUBJECTS } from '../../config/support';
import { Modal, Field, inputCls, btn } from '../platform/ui';

const chip = (on) => `px-3 py-1.5 rounded-lg border text-sm ${on ? 'bg-primary text-white border-primary' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`;

// A student's subject(s) changed — one student or many picked together
// (supportAction setSubjects). Their groups stay as they are.
export default function SubjectsModal({ cycleId, students, onClose, onDone }) {
  const { t } = useTranslation();
  const first = students[0]?.subjects || [];
  const same = students.every((s) => (s.subjects || []).join('|') === first.join('|'));
  const [picked, setPicked] = useState(same ? first.filter((x) => SUBJECTS.includes(x)) : []);
  const [other, setOther] = useState(same ? first.filter((x) => !SUBJECTS.includes(x)).join('، ') : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const subjects = [...picked, ...other.split(/[،,]/).map((x) => x.trim()).filter(Boolean)];
  const save = async () => {
    setBusy(true);
    setError(null);
    try { await callSupport('supportAction', { id: cycleId, action: 'setSubjects', studentIds: students.map((s) => s.id), subjects }); onDone(); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Modal title={t('support.subj.title')} subtitle={students.length === 1 ? students[0].name : t('support.selectedN', { n: students.length })} onClose={onClose} size="max-w-xl"
      footer={<button type="button" disabled={busy || !subjects.length} onClick={save} className={btn.primary}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookOpen className="w-4 h-4" />}{t('support.subj.save')}</button>}>
      <div className="space-y-3">
        <Field label={t('support.nom.subjects')}>
          <div className="flex flex-wrap gap-1.5">{SUBJECTS.map((s) => <button key={s} type="button" onClick={() => setPicked((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]))} className={chip(picked.includes(s))}>{s}</button>)}</div>
        </Field>
        <Field label={t('support.subj.other')} hint={t('support.subj.otherHint')}><input value={other} onChange={(e) => setOther(e.target.value)} className={inputCls} /></Field>
        <p className="text-xs text-slate-500">{t('support.subj.hint')}</p>
        {error && <p className="text-sm text-rose-600">{error}</p>}
      </div>
    </Modal>
  );
}
