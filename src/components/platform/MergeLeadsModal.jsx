import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { Loader2, Combine, AlertTriangle } from 'lucide-react';
import { functions } from '../../config/firebase';
import { LEAD_STAGES, STAGE_COLORS } from '../../config/platform';
import { Modal, Field, inputCls, btn } from './ui';
import PhoneLink from '../common/PhoneLink';

// Merging two files of the same new customer (functions/index.js mergeLeads): one file
// stays, the other's mobiles, students, timeline, visits and calls move into it, and the
// other file is archived. `other` = the file to merge with (a possible duplicate), or
// none: then it is found by its code among `allLeads`.
export default function MergeLeadsModal({ lead, other: given = null, allLeads = [], onClose, onDone }) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const found = useMemo(() => {
    const c = code.trim().toUpperCase();
    return c ? allLeads.find((l) => l.id !== lead.id && String(l.code || '').toUpperCase() === c) || null : null;
  }, [code, allLeads, lead.id]);
  const other = given || found;
  // The file that stays: the registered one, else the one further along, else this one.
  const rank = (l) => (l.stage === 'ENROLLED' ? 99 : LEAD_STAGES.indexOf(l.stage));
  const [keep, setKeep] = useState(null);
  const keepId = keep || (other && rank(other) > rank(lead) ? other.id : lead.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const files = other ? [lead, other] : [lead];
  const drop = other ? files.find((f) => f.id !== keepId) : null;
  const blocked = drop?.stage === 'ENROLLED';
  const go = async () => {
    if (!other || blocked) return;
    if (!window.confirm(t('platform.leads.merge.confirm', { keep: files.find((f) => f.id === keepId).code, drop: drop.code }))) return;
    setBusy(true);
    setError(null);
    try {
      const r = await httpsCallable(functions, 'mergeLeads')({ keepId, dropId: drop.id });
      onDone(r.data.keepId);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  const card = (f) => (
    <label key={f.id} className={`block border rounded-xl p-3 cursor-pointer ${keepId === f.id ? 'border-primary ring-2 ring-primary/20 bg-primary/5' : 'border-slate-200'}`}>
      <span className="flex items-center gap-2 font-bold text-slate-900">
        <input type="radio" checked={keepId === f.id} onChange={() => setKeep(f.id)} />
        <span className="font-mono text-xs" dir="ltr">{f.code}</span>
        <span className={`text-[11px] px-1.5 py-0.5 rounded-md ${keepId === f.id ? 'bg-primary text-white' : 'bg-slate-100 text-slate-500'}`}>{t(keepId === f.id ? 'platform.leads.merge.stays' : 'platform.leads.merge.goes')}</span>
      </span>
      <span className="block text-sm text-slate-800 mt-1">{f.parentName}</span>
      <span className="block text-xs"><PhoneLink phone={f.phone} /></span>
      <span className="block text-xs text-slate-500 mt-1">{(f.students || []).map((s) => `${s.name || ''} ${s.grade || ''}`.trim()).join('، ') || '—'}</span>
      <span className="flex items-center gap-1.5 text-xs text-slate-600 mt-1"><i className={`w-2 h-2 rounded-full ${STAGE_COLORS[f.stage] || 'bg-slate-300'}`} />{t(`platform.leads.stages.${f.stage}`, f.stage)}{f.assignedToName ? ` · ${f.assignedToName}` : ''}</span>
    </label>
  );
  return (
    <Modal title={t('platform.leads.merge.title')} subtitle={lead.code} onClose={onClose} size="max-w-2xl"
      footer={<><button type="button" onClick={onClose} className={btn.ghost}>{t('common.cancel')}</button><button type="button" disabled={busy || !other || blocked} onClick={go} className={btn.primary}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Combine className="w-4 h-4" />}{t('platform.leads.merge.go')}</button></>}>
      {!given && (
        <Field label={t('platform.leads.merge.codeLabel')}>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="LD-2026-00000" dir="ltr" className={`${inputCls} font-mono`} />
          {code.trim() && !found && <p className="text-xs text-rose-600 mt-1">{t('platform.leads.merge.notFound')}</p>}
        </Field>
      )}
      {other && (
        <>
          <p className="text-sm text-slate-600">{t('platform.leads.merge.pick')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{files.map(card)}</div>
          {blocked && <p className="text-sm text-rose-600 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" />{t('platform.leads.merge.enrolledDrop')}</p>}
          <ul className="text-xs text-slate-600 list-disc ps-5 space-y-1 leading-relaxed">
            {t('platform.leads.merge.what', { returnObjects: true }).map((x) => <li key={x}>{x}</li>)}
          </ul>
        </>
      )}
      {error && <p className="text-sm text-rose-600">{error}</p>}
    </Modal>
  );
}
