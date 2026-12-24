import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { Gauge, Save, Check, Loader2, Eye, Send, X, AlertTriangle } from 'lucide-react';
import { db, functions } from '../../config/firebase';
import { useUsers } from '../../hooks/useUsers';

const inputCls = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-primary bg-white';

// The weekly response-quality report (functions/qualityReport.js): one report
// for all branches (comparison + each branch in full), sent on WhatsApp every
// Thursday at 15:00 to the accounts picked here (the mobile on their profile).
// settings/qualityReport { enabled, recipients: [uid], lastRun } (older saves: users.ALL).
export default function QualityReportSettings() {
  const { t } = useTranslation();
  const allUsers = useUsers();
  const active = allUsers.filter((u) => u.active !== false).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
  const byId = new Map(allUsers.map((u) => [u.id, u]));
  const [enabled, setEnabled] = useState(false);
  const [picked, setPicked] = useState([]);
  const [lastRun, setLastRun] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => onSnapshot(doc(db, 'settings', 'qualityReport'), (snap) => {
    const d = snap.exists() ? snap.data() : {};
    setEnabled(d.enabled === true);
    setPicked(Array.isArray(d.recipients) ? d.recipients : d.users?.ALL || []);
    setLastRun(d.lastRun || null);
  }, () => {}), []);

  const add = (uid) => { if (uid) setPicked((x) => [...new Set([...x, uid])]); };
  const drop = (uid) => setPicked((x) => x.filter((y) => y !== uid));
  // Admins and the owner first, then everyone else.
  const has = new Set(picked);
  const free = active.filter((u) => !has.has(u.id));
  const own = free.filter((u) => u.role === 'ADMIN' || u.isOwner);
  const options = [own, free.filter((u) => !own.includes(u))];

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await setDoc(doc(db, 'settings', 'qualityReport'), { enabled, recipients: picked.filter((id) => byId.has(id)) }, { merge: true });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  };

  const preview = async () => {
    setBusy('p');
    setError(null);
    const win = window.open('', '_blank');
    try {
      const { data } = await httpsCallable(functions, 'qualityReport')({ action: 'preview' });
      (win || window).location.assign(data.link);
    } catch (err) { if (win) win.close(); setError(err.message); } finally { setBusy(''); }
  };
  const sendNow = async () => {
    if (!window.confirm(t('qualityReportSettings.sendConfirm'))) return;
    setBusy('s');
    setError(null);
    setMsg(null);
    try {
      const { data } = await httpsCallable(functions, 'qualityReport')({ action: 'send' });
      setMsg(data.noTemplate ? t('qualityReportSettings.noTemplate') : t('qualityReportSettings.sentResult', { sent: data.sent, failed: data.failed }));
    } catch (err) { setError(err.message); } finally { setBusy(''); }
  };

  const at = lastRun?.at?.toDate ? lastRun.at.toDate() : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-5">
      <div>
        <h3 className="font-bold text-slate-900 flex items-center gap-2"><Gauge className="w-5 h-5 text-primary" />{t('qualityReportSettings.title')}</h3>
        <p className="text-sm text-slate-500 mt-1">{t('qualityReportSettings.subtitle')}</p>
      </div>
      {error && <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm">{error}</div>}
      {msg && <div className="bg-emerald-50 text-emerald-700 p-3 rounded-lg text-sm">{msg}</div>}
      <label className="flex items-center gap-2 text-sm text-slate-800">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="w-4 h-4 accent-primary" />
        {t('qualityReportSettings.enabled')}
      </label>
      <div className="border border-slate-100 rounded-xl p-3">
        <p className="font-medium text-slate-800 mb-2">{t('qualityReportSettings.recipients')}</p>
        <div className="flex flex-wrap gap-1.5 mb-2">
          {picked.map((id) => {
            const u = byId.get(id);
            const noPhone = u && !u.phone;
            const off = u && u.active === false;
            return (
              <span key={id} className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs ${noPhone || off || !u ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
                {(noPhone || off || !u) && <AlertTriangle className="w-3 h-3" />}
                {u ? u.name || u.email : t('qualityReportSettings.deletedUser')}
                {noPhone && <span>({t('qualityReportSettings.noPhone')})</span>}
                {off && <span>({t('qualityReportSettings.inactive')})</span>}
                <button type="button" onClick={() => drop(id)} className="text-slate-400 hover:text-rose-600"><X className="w-3 h-3" /></button>
              </span>
            );
          })}
          {!picked.length && <span className="text-xs text-slate-400">{t('qualityReportSettings.noUsers')}</span>}
        </div>
        <select value="" onChange={(e) => add(e.target.value)} className={inputCls}>
          <option value="">{t('qualityReportSettings.addUser')}</option>
          {options.map((list, i) => list.length > 0 && (
            <optgroup key={i} label={i === 0 ? t('qualityReportSettings.branchStaff') : t('qualityReportSettings.otherStaff')}>
              {list.map((u) => <option key={u.id} value={u.id}>{u.name || u.email}{u.phone ? '' : ` — ${t('qualityReportSettings.noPhone')}`}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      <p className="text-xs text-slate-500">{t('qualityReportSettings.hint')}</p>
      {lastRun && (
        <p className="text-xs text-slate-600">
          {t('qualityReportSettings.lastRun', { day: lastRun.day, sent: lastRun.sent, failed: lastRun.failed })}
          {at && <> · <span dir="ltr">{at.toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</span></>}
          {lastRun.noTemplate && <span className="text-amber-700"> · {t('qualityReportSettings.noTemplate')}</span>}
        </p>
      )}
      {lastRun?.errors?.length > 0 && <ul className="text-xs text-rose-600 list-disc ps-5">{lastRun.errors.slice(0, 5).map((e, i) => <li key={i}>{e}</li>)}</ul>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={saving} className="px-4 py-2 bg-primary text-white rounded-lg text-sm font-medium flex items-center gap-2 disabled:opacity-60">{saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}{saved ? t('qualityReportSettings.saved') : t('qualityReportSettings.save')}</button>
        <button type="button" onClick={preview} disabled={!!busy} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2 disabled:opacity-50">{busy === 'p' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}{t('qualityReportSettings.preview')}</button>
        <button type="button" onClick={sendNow} disabled={!!busy || !picked.length} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2 disabled:opacity-50">{busy === 's' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}{t('qualityReportSettings.sendNow')}</button>
      </div>
    </div>
  );
}
