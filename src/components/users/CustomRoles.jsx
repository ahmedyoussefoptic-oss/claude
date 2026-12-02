import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { doc, updateDoc } from 'firebase/firestore';
import { X, Save, RefreshCw, Trash2, Pencil, Loader2 } from 'lucide-react';
import { db } from '../../config/firebase';
import { ROLES } from '../../config/roles';
import { moduleOverrides } from './ModuleAccessEditor';
import { templateOf, applyTemplate, saveCustomRoles, newRoleId } from '../../config/customRoles';

// The fields a custom role writes on a user (as the Users page saves them).
function roleFields(role) {
  const f = { ...role.template };
  const department = f.role === ROLES.SPECIALIST ? (f.department || null) : null;
  const restricted = f.role === ROLES.ADMIN || f.role === ROLES.RECEPTIONIST;
  return {
    role: f.role, department, perms: f.perms || {}, leaveRoles: f.leaveRoles || {}, callRoles: f.callRoles || {}, attendanceAccess: !!f.attendanceAccess,
    isPrincipal: !!f.isPrincipal, isQuality: !!f.isQuality, isCounselor: !!f.isCounselor, tripsAccess: f.tripsAccess || 'all',
    modules: restricted ? {} : moduleOverrides({ ...f, department }), recordScope: restricted ? 'branch' : (f.recordScope === 'assigned' ? 'assigned' : 'branch'),
    customRoleId: role.id, customRoleName: role.name,
  };
}
const holders = (users, id, except) => users.filter((u) => u.customRoleId === id && u.id !== except && u.role !== ROLES.ADMIN && u.isOwner !== true);

// In the user form: give a custom role (fills the sections and permissions
// below), save the form's permissions as a new role, or update the role from them.
export function CustomRolePicker({ form, setForm, roles, users, editingId, canManage }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const current = roles.find((r) => r.id === form.customRoleId);
  const isAdmin = form.role === ROLES.ADMIN;
  const run = async (fn) => { setBusy(true); setMsg(''); try { await fn(); } catch (err) { setMsg(err.message); } finally { setBusy(false); } };

  const saveNew = () => run(async () => {
    const name = window.prompt(t('users.customRoles.namePrompt'))?.trim();
    if (!name) return;
    if (roles.some((r) => r.name === name)) { setMsg(t('users.customRoles.exists')); return; }
    const role = { id: newRoleId(), name, template: templateOf(form), createdAt: Date.now() };
    await saveCustomRoles([...roles, role]);
    setForm((f) => ({ ...f, customRoleId: role.id }));
    setMsg(t('users.customRoles.saved', { name }));
  });
  const updateRole = () => run(async () => {
    const others = holders(users, current.id, editingId);
    if (!window.confirm(t('users.customRoles.updateConfirm', { name: current.name, n: others.length }))) return;
    const role = { ...current, template: templateOf(form), updatedAt: Date.now() };
    await saveCustomRoles(roles.map((r) => (r.id === role.id ? role : r)));
    const fields = roleFields(role);
    for (const u of others) await updateDoc(doc(db, 'users', u.id), fields);
    setMsg(t('users.customRoles.updated', { n: others.length }));
  });

  if (!roles.length && !canManage) return null;
  return (
    <div className="md:col-span-2 rounded-xl border border-violet-200 bg-violet-50/50 p-3 space-y-2">
      <label className="block text-sm font-medium text-violet-900">{t('users.customRoles.label')}</label>
      <select
        value={form.customRoleId || ''}
        disabled={isAdmin}
        onChange={(e) => { const r = roles.find((x) => x.id === e.target.value); setForm((f) => (r ? applyTemplate(f, r) : { ...f, customRoleId: '' })); }}
        className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-primary bg-white disabled:opacity-60"
      >
        <option value="">{t('users.customRoles.none')}</option>
        {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
      <p className="text-xs text-violet-800/80">{isAdmin ? t('users.customRoles.adminHint') : t('users.customRoles.pickHint')}</p>
      {canManage && !isAdmin && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={saveNew} className="px-3 py-1.5 rounded-lg text-xs font-medium border border-violet-300 bg-white text-violet-800 flex items-center gap-1 disabled:opacity-50"><Save className="w-3.5 h-3.5" />{t('users.customRoles.saveNew')}</button>
          {current && <button type="button" disabled={busy} onClick={updateRole} className="px-3 py-1.5 rounded-lg text-xs font-medium border border-violet-300 bg-white text-violet-800 flex items-center gap-1 disabled:opacity-50">{busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}{t('users.customRoles.update', { name: current.name })}</button>}
        </div>
      )}
      {msg && <p className="text-xs text-violet-900">{msg}</p>}
    </div>
  );
}

// The list of custom roles: how many staff have each, rename, delete.
export default function CustomRolesManager({ roles, users, canManage, roleName, onClose }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const count = (id) => users.filter((u) => u.customRoleId === id).length;
  const run = (key, fn) => async () => { setBusy(key); setError(null); try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(''); } };

  const rename = (r) => run(r.id, async () => {
    const name = window.prompt(t('users.customRoles.namePrompt'), r.name)?.trim();
    if (!name || name === r.name) return;
    if (roles.some((x) => x.name === name)) { setError(t('users.customRoles.exists')); return; }
    await saveCustomRoles(roles.map((x) => (x.id === r.id ? { ...x, name } : x)));
    for (const u of users.filter((x) => x.customRoleId === r.id && x.role !== ROLES.ADMIN && x.isOwner !== true)) await updateDoc(doc(db, 'users', u.id), { customRoleName: name });
  })();
  // Deleting a role leaves its staff with the permissions they have now.
  const remove = (r) => run(r.id, async () => {
    if (!window.confirm(t('users.customRoles.deleteConfirm', { name: r.name, n: count(r.id) }))) return;
    await saveCustomRoles(roles.filter((x) => x.id !== r.id));
    for (const u of users.filter((x) => x.customRoleId === r.id && x.role !== ROLES.ADMIN && x.isOwner !== true)) await updateDoc(doc(db, 'users', u.id), { customRoleId: null, customRoleName: null });
  })();

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{t('users.customRoles.title')}</h2>
            <p className="text-sm text-slate-500 mt-1">{t('users.customRoles.howTo')}</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-xl"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-2">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!roles.length ? <p className="py-10 text-center text-sm text-slate-400">{t('users.customRoles.empty')}</p> : roles.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-3 border border-slate-100 rounded-xl p-3">
              <div className="flex-1 min-w-0">
                <p className="font-medium text-slate-900">🏷️ {r.name}</p>
                <p className="text-xs text-slate-500">{t('users.customRoles.base', { role: roleName(r.template?.role) })} · {t('users.customRoles.holders', { n: count(r.id) })}</p>
              </div>
              {canManage && (
                <div className="flex gap-1.5">
                  <button type="button" disabled={!!busy} onClick={() => rename(r)} className="px-2.5 py-1 rounded-lg text-xs border border-slate-200 flex items-center gap-1 disabled:opacity-50"><Pencil className="w-3.5 h-3.5" />{t('users.customRoles.rename')}</button>
                  <button type="button" disabled={!!busy} onClick={() => remove(r)} className="px-2.5 py-1 rounded-lg text-xs border border-rose-200 text-rose-700 flex items-center gap-1 disabled:opacity-50">{busy === r.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}{t('users.customRoles.delete')}</button>
                </div>
              )}
            </div>
          ))}
          {!canManage && <p className="text-xs text-slate-500">{t('users.customRoles.manageOnly')}</p>}
        </div>
      </div>
    </div>
  );
}
