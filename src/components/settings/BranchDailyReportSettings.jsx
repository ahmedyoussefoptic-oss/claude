import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { doc, onSnapshot, setDoc, deleteField } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { ClipboardList, Save, Check, Loader2, Eye, Send, X, AlertTriangle } from 'lucide-react';
import { db, functions } from '../../config/firebase';
import { useBranches } from '../../hooks/useOrgData';
import { useUsers } from '../../hooks/useUsers';
import { userBranches } from '../../utils/scope';

const inputCls = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-primary bg-white';

// The branches' daily report (functions/branchReport.js): sent on WhatsApp
// at 8:00 Sunday–Thursday to the system accounts picked for each branch (the
// mobile on their profile), kept in settings/branchDailyReport
// { enabled, users: { branchId: [uid] }, lastRun }.
export default function BranchDailyReportSettings() {
  const { t } = useTranslation();
  const branches = useBranches();
  const allUsers = useUsers();
  const active = allUsers.filter((u) => u.active !== false).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
  const byId = new Map(allUsers.map((u) => [u.id, u]));
  const [enabled, setEnabled] = useState(false);
  const [picked, setPicked] = useState({});
  const [lastRun, setLastRun] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => onSnapshot(doc(db, 'settings', 'branchDailyReport'), (snap) => {
    const d = snap.exists() ? snap.data() : {};
    setEnabled(d.enabled === true);
    setPicked(d.users || {});
    setLastRun(d.lastRun || null);
  }, () => {}), []);

  const add = (b, uid) => { if (uid) setPicked((x) => ({ ...x, [b]: [...new Set([...(x[b] || []), uid])] })); };
  const drop = (b, uid) => setPicked((x) => ({ ...x, [b]: (x[b] || []).filter((y) => y !== uid) }));
  // The branch's own staff first, then everyone else.
  const options = (b) => {
    const has = new Set(picked[b] || []);
    const free = active.filter((u) => !has.has(u.id));
    const own = free.filter((u) => userBranches(u).includes(b));
    return [own, free.filter((u) => !userBranches(u).includes(b))];
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const users = Object.fromEntries(branches.map((b) => [b.id, (picked[b.id] || []).filter((id) => byId.has(id))]));
      await setDoc(doc(db, 'settings', 'branchDailyReport'), { enabled, users, phones: deleteField() }, { merge: true });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  };

  const preview = async (b) => {
    setBusy(`p-${b}`);
    setError(null);
    const win = window.open('', '_blank');
    try {
      const { data } = await httpsCallable(functions, 'branchReport')({ action: 'preview', branch: b });
      (win || window).location.assign(data.link);
    } catch (err) { if (win) win.close(); setError(err.message); } finally { setBusy(''); }
  };
  const sendNow = async (b) => {
    const name = b ? branches.find((x) => x.id === b)?.name : t('branchReportSettings.allBranches');
    if (!window.confirm(t('branchReportSettings.sendConfirm', { name }))) return;
    setBusy(`s-${b}`);
    setError(null);
    setMsg(null);
    try {
      const { data } = await httpsCallable(functions, 'branchReport')({ action: 'send', branch: b });
      setMsg(data.noTemplate ? t('branchReportSettings.noTemplate') : t('branchReportSettings.sentResult', { branches: data.branches, sent: data.sent, failed: data.failed }));
    } catch (err) { setError(err.message); } finally { setBusy(''); }
  };

  const at = lastRun?.at?.toDate ? lastRun.at.toDate() : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-5">
      <div>
        <h3 className="font-bold text-slate-900 flex items-center gap-2"><ClipboardList className="w-5 h-5 text-primary" />{t('branchReportSettings.title')}</h3>
        <p className="text-sm text-slate-500 mt-1">{t('branchReportSettings.subtitle')}</p>
      </div>
      {error && <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm">{error}</div>}
      {msg && <div className="bg-emerald-50 text-emerald-700 p-3 rounded-lg text-sm">{msg}</div>}
      <label className="flex items-center gap-2 text-sm text-slate-800">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="w-4 h-4 accent-primary" />
        {t('branchReportSettings.enabled')}
      </label>
      <div className="space-y-3">
        {branches.map((b) => (
          <div key={b.id} className="border border-slate-100 rounded-xl p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <p className="font-medium text-slate-800">{b.name}</p>
              <div className="flex gap-1.5">
                <button type="button" disabled={!!busy} onClick={() => preview(b.id)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-1 disabled:opacity-50">{busy === `p-${b.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}{t('branchReportSettings.preview')}</button>
                <button type="button" disabled={!!busy || !(picked[b.id] || []).length} onClick={() => sendNow(b.id)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-1 disabled:opacity-50">{busy === `s-${b.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}{t('branchReportSettings.sendNow')}</button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {(picked[b.id] || []).map((id) => {
                const u = byId.get(id);
                const noPhone = u && !u.phone;
                const off = u && u.active === false;
                return (
                  <span key={id} className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs ${noPhone || off || !u ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
                    {(noPhone || off || !u) && <AlertTriangle className="w-3 h-3" />}
                    {u ? u.name || u.email : t('branchReportSettings.deletedUser')}
                    {noPhone && <span>({t('branchReportSettings.noPhone')})</span>}
                    {off && <span>({t('branchReportSettings.inactive')})</span>}
                    <button type="button" onClick={() => drop(b.id, id)} className="text-slate-400 hover:text-rose-600"><X className="w-3 h-3" /></button>
                  </span>
                );
              })}
              {!(picked[b.id] || []).length && <span className="text-xs text-slate-400">{t('branchReportSettings.noUsers')}</span>}
            </div>
            <select value="" onChange={(e) => add(b.id, e.target.value)} className={inputCls}>
              <option value="">{t('branchReportSettings.addUser')}</option>
              {options(b.id).map((list, i) => list.length > 0 && (
                <optgroup key={i} label={i === 0 ? t('branchReportSettings.branchStaff') : t('branchReportSettings.otherStaff')}>
                  {list.map((u) => <option key={u.id} value={u.id}>{u.name || u.email}{u.phone ? '' : ` — ${t('branchReportSettings.noPhone')}`}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">{t('branchReportSettings.hint')}</p>
      {lastRun && (
        <p className="text-xs text-slate-600">
          {t('branchReportSettings.lastRun', { day: lastRun.day, branches: lastRun.branches, sent: lastRun.sent, failed: lastRun.failed })}
          {at && <> · <span dir="ltr">{at.toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</span></>}
          {lastRun.noTemplate && <span className="text-amber-700"> · {t('branchReportSettings.noTemplate')}</span>}
        </p>
      )}
      {lastRun?.errors?.length > 0 && <ul className="text-xs text-rose-600 list-disc ps-5">{lastRun.errors.slice(0, 5).map((e, i) => <li key={i}>{e}</li>)}</ul>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={saving} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-60">{saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}{saved ? t('branchReportSettings.saved') : t('branchReportSettings.save')}</button>
        <button type="button" onClick={() => sendNow('')} disabled={!!busy} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2 disabled:opacity-50">{busy === 's-' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}{t('branchReportSettings.sendAll')}</button>
      </div>
    </div>
  );
}
