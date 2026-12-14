import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { UserCheck, Loader2, X, ListOrdered, Trash2 } from 'lucide-react';
import { functions } from '../../config/firebase';
import { useUsers } from '../../hooks/useUsers';
import useAuthStore from '../../stores/useAuthStore';
import { canOverrideVisit } from '../../config/adminPermissions';
import { LEAD_STAGES } from '../../config/platform';
import { btn } from './ui';

// Hand the selected new-customer files to one customer-service employee.
export default function BulkAssignBar({ ids, onClear }) {
  const { t } = useTranslation();
  const users = useUsers();
  const staff = users.filter((u) => u.role === 'CUSTOMER_SERVICE' && u.active !== false).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
  const { userData } = useAuthStore();
  const canStage = canOverrideVisit(userData);
  const [uid, setUid] = useState('');
  const [stage, setStage] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => { if (ids.length) setMsg(null); }, [ids.length]);

  const run = async () => {
    const target = staff.find((u) => u.id === uid);
    if (!target || !window.confirm(t('platform.leads.bulk.confirm', { count: ids.length, name: target.name }))) return;
    setBusy(true);
    setMsg(null);
    try {
      const { data } = await httpsCallable(functions, 'assignLeads')({ leadIds: ids, userId: uid });
      setMsg({ ok: true, text: `${t('platform.leads.bulk.done', { assigned: data.assigned })}${data.skipped ? ` — ${t('platform.leads.bulk.skipped', { skipped: data.skipped })}` : ''}` });
      onClear();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const moveStage = async () => {
    if (!stage || !window.confirm(t('platform.leads.bulk.stageConfirm', { count: ids.length, stage: t(`platform.leads.stages.${stage}`) }))) return;
    setBusy(true);
    setMsg(null);
    try {
      const { data } = await httpsCallable(functions, 'bulkLeadStage')({ leadIds: ids, stage });
      setMsg({ ok: true, text: `${t('platform.leads.bulk.stageDone', { moved: data.moved })}${data.skipped ? ` — ${t('platform.leads.bulk.stageSkipped', { skipped: data.skipped })}` : ''}` });
      setStage('');
      onClear();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(t('platform.leads.bulk.deleteConfirm', { count: ids.length }))) return;
    setBusy(true);
    setMsg(null);
    try {
      const { data } = await httpsCallable(functions, 'bulkDeleteLeads')({ leadIds: ids });
      setMsg({ ok: !data.failed, text: `${t('platform.leads.bulk.deleteDone', { deleted: data.deleted })}${data.failed ? ` — ${t('platform.leads.bulk.deleteFailed', { failed: data.failed })}` : ''}` });
      onClear();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (!ids.length && !msg) return null;
  return (
    <div className="mx-4 mt-3 flex flex-wrap items-center gap-2 bg-primary/5 border border-primary/20 rounded-xl px-3 py-2 text-sm">
      {ids.length > 0 && <>
        <span className="font-medium text-slate-800">{t('platform.leads.bulk.selected', { count: ids.length })}</span>
        <select value={uid} onChange={(e) => setUid(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white">
          <option value="">{t('platform.leads.bulk.pick')}</option>
          {staff.map((u) => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
        </select>
        <button type="button" disabled={!uid || busy} onClick={run} className={btn.primary}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}{t('platform.leads.bulk.assign')}</button>
        {canStage && <>
          <span className="w-px h-6 bg-slate-200" />
          <select value={stage} onChange={(e) => setStage(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="">{t('platform.leads.bulk.stagePick')}</option>
            {LEAD_STAGES.map((s) => <option key={s} value={s}>{LEAD_STAGES.indexOf(s) + 1}. {t(`platform.leads.stages.${s}`)}</option>)}
          </select>
          <button type="button" disabled={!stage || busy} onClick={moveStage} className={btn.ghost}><ListOrdered className="w-4 h-4" />{t('platform.leads.bulk.stageApply')}</button>
        </>}
        {canStage && <button type="button" disabled={busy} onClick={remove} className={btn.danger}><Trash2 className="w-4 h-4" />{t('platform.leads.bulk.delete')}</button>}
        <button type="button" onClick={onClear} className={btn.ghost}><X className="w-4 h-4" />{t('platform.leads.bulk.clear')}</button>
      </>}
      {msg && <span className={msg.ok ? 'text-emerald-700' : 'text-rose-600'}>{msg.text}</span>}
    </div>
  );
}
