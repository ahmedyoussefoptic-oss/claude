import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { collection, onSnapshot, doc, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../config/firebase';
import { ROLES, ROLE_LABELS } from '../config/roles';
import { useAdminPermissions, adminCan, isOwner, PLATFORM_PAGES } from '../config/adminPermissions';
import { useBranches, useDepartments } from '../hooks/useOrgData';
import useAuthStore from '../stores/useAuthStore';
import { userBranches, MODULE_KEYS, canSeeModule } from '../utils/scope';
import ModuleAccessEditor, { moduleOverrides } from '../components/users/ModuleAccessEditor';
import { STAGES } from '../config/complaintTypes';
import NotificationPrefsEditor from '../components/common/NotificationPrefsEditor';
import { Users as UsersIcon, Plus, Loader2, Mail, Lock, Phone, Briefcase, User as UserIcon, Pencil, Trash2, KeyRound, X, SlidersHorizontal, RotateCcw, FileDown, ShieldCheck, Search } from 'lucide-react';
import PageHero from '../components/common/PageHero';
import PhoneLink from '../components/common/PhoneLink';
import CustomRolesManager, { CustomRolePicker } from '../components/users/CustomRoles';
import { useCustomRoles } from '../config/customRoles';

// Specialist departments — the same ids as complaint categories (auto-
// assignment matches them); FINANCE pairs with a category coded FINANCE.
const DEPARTMENT_IDS = ['ADMINISTRATIVE', 'ACADEMIC', 'BEHAVIORAL', 'FINANCE', 'IT', 'FACILITIES', 'PROCUREMENT'];

// Collapses a user's grade list into ranges in STAGES order for display,
// e.g. [G1, G2, G3, G4, G5, G9] -> "G1–G5، G9".
function formatStages(stages, sep) {
  const idx = [...new Set(stages)].map((st) => STAGES.indexOf(st)).filter((i) => i >= 0).sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < idx.length; i++) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++;
    parts.push(j > i ? `${STAGES[idx[i]]}–${STAGES[idx[j]]}` : STAGES[idx[i]]);
    i = j;
  }
  return parts.join(sep);
}

const emptyForm = {
  name: '',
  email: '',
  password: '',
  phone: '',
  jobTitle: '',
  department: '',
  active: true,
  role: ROLES.CUSTOMER_SERVICE,
  branches: [],
  access: 'branch',
  perms: { edit: false, delete: false, users: false, trips: false, tripFinance: false, supportManage: false, mntManage: false, procOfficer: false, procFinance: false, procReceive: false, withdrawFiles: false, withdrawExec: false, clinic: false, examAbsence: false, tripEdit: false, tripDelete: false, tripStudents: false, tripPayments: false, tripAccounts: false },
  isPrincipal: false,
  isQuality: false,
  isCounselor: false,
  platformAccess: false,
  platformPages: { leads: false, withdrawals: false, leaves: false, students: false, sped: false, accounting: false },
  activityAccess: false,
  leaveRoles: { approve: false, call: false, exit: false },
  callRoles: { agent: false, supervisor: false },
  attendanceAccess: false,
  tripsAccess: 'all',
  modules: {},
  recordScope: 'branch',
  notificationPrefs: {},
  notificationChannels: {},
  stages: [],
  curricula: [],
  customRoleId: '',
};

// Trip permissions as the role allowed them before they could be set per
// user (mirrors tripCan in functions/index.js).
function tripPermDefaults(u) {
  const manage = !!u.perms?.trips || u.isPrincipal === true;
  const legacy = { tripEdit: manage, tripDelete: manage, tripStudents: manage || !!u.perms?.tripFinance, tripPayments: !!u.perms?.tripFinance, tripAccounts: false };
  return Object.fromEntries(Object.entries(legacy).map(([k, v]) => [k, typeof u.perms?.[k] === 'boolean' ? u.perms[k] : v]));
}

export default function Users() {
  const { t, i18n } = useTranslation();
  const listSep = i18n.language === 'ar' ? '، ' : ', ';
  const roleName = (r) => t(`roles.${r}`, ROLE_LABELS[r] || r);
  const departmentName = (id) => t(`users.departments.${id}`, id);
  const { user: currentUser, userData: me } = useAuthStore();
  const caps = useAdminPermissions();
  // Only the system owner (or admins the owner allows) manage admin
  // accounts; nobody but the owner touches the owner's account.
  const canManageAdmins = adminCan(me, caps, 'manageAdmins');
  const canActOn = (u) => (isOwner(u) ? isOwner(me) && u.id === currentUser?.uid : u.role !== ROLES.ADMIN || canManageAdmins || u.id === currentUser?.uid);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const branches = useBranches();
  const curriculumOptions = useDepartments();
  const curriculumName = (id) => curriculumOptions.find((d) => d.id === id)?.name || id;

  const [form, setForm] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState(null);

  const [branchFilter, setBranchFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [curriculumFilter, setCurriculumFilter] = useState('');
  const [nameQuery, setNameQuery] = useState('');
  const customRoles = useCustomRoles();
  const [rolesOpen, setRolesOpen] = useState(false);
  const customRoleOf = (u) => customRoles.find((r) => r.id === u.customRoleId);
  const canManageRoles = adminCan(me, caps, 'users');

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'users'), (snapshot) => {
      setUsers(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const openAddForm = () => {
    setEditingId(null);
    setForm(emptyForm);
    setError(null);
    setShowForm(true);
  };

  const openEditForm = (u) => {
    setEditingId(u.id);
    setForm({
      name: u.name || '',
      email: u.email || '',
      password: '',
      phone: u.phone || '',
      jobTitle: u.jobTitle || '',
      department: u.department || '',
      active: u.active !== false,
      role: u.role || ROLES.CUSTOMER_SERVICE,
      branches: userBranches(u),
      access: u.access === 'all' ? 'all' : 'branch',
      perms: {
        edit: !!u.perms?.edit, delete: !!u.perms?.delete, users: !!u.perms?.users, trips: !!u.perms?.trips, tripFinance: !!u.perms?.tripFinance, supportManage: !!u.perms?.supportManage, mntManage: !!u.perms?.mntManage, procOfficer: !!u.perms?.procOfficer, procFinance: !!u.perms?.procFinance, procReceive: !!u.perms?.procReceive, withdrawFiles: !!u.perms?.withdrawFiles, withdrawExec: !!u.perms?.withdrawExec, clinic: !!u.perms?.clinic, examAbsence: !!u.perms?.examAbsence,
        // Trip permissions never set yet show what the role already allowed.
        ...tripPermDefaults(u),
      },
      isPrincipal: u.isPrincipal === true,
      isQuality: u.isQuality === true,
      isCounselor: u.isCounselor === true,
      platformAccess: u.platformAccess === true,
      platformPages: Object.fromEntries(PLATFORM_PAGES.map((k) => [k, u.platformPages?.[k] === true])),
      activityAccess: u.activityAccess === true,
      leaveRoles: { approve: u.leaveRoles?.approve === true, call: u.leaveRoles?.call === true, exit: u.leaveRoles?.exit === true },
      callRoles: { agent: u.callRoles?.agent === true, supervisor: u.callRoles?.supervisor === true },
      attendanceAccess: u.attendanceAccess === true,
      tripsAccess: ['tripsOnly', 'none'].includes(u.tripsAccess) ? u.tripsAccess : 'all',
      modules: u.modules && typeof u.modules === 'object' ? u.modules : {},
      recordScope: u.recordScope === 'assigned' ? 'assigned' : 'branch',
      notificationPrefs: u.notificationPrefs || {},
      notificationChannels: u.notificationChannels || {},
      stages: Array.isArray(u.stages) ? u.stages : [],
      curricula: Array.isArray(u.curricula) ? u.curricula : [],
      customRoleId: u.customRoleId || '',
    });
    setError(null);
    setShowForm(true);
  };

  const handleRoleChange = (role) => {
    setForm((prev) => ({
      ...prev,
      role,
      ...(role === ROLES.ADMIN
        ? { access: 'all', perms: { edit: true, delete: true, users: true, trips: true, tripFinance: true, tripEdit: true, tripDelete: true, tripStudents: true, tripPayments: true, tripAccounts: true } }
        : {}),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const department = form.role === ROLES.SPECIALIST ? (form.department || null) : null;
      const branches = form.access === 'all' ? [] : form.branches;
      // Sections and record scope (ModuleAccessEditor); admins and
      // reception keep their fixed views.
      const restricted = form.role === ROLES.ADMIN || form.role === ROLES.RECEPTIONIST;
      const modules = restricted ? {} : moduleOverrides({ ...form, department });
      const recordScope = restricted ? 'branch' : (form.recordScope === 'assigned' ? 'assigned' : 'branch');
      if (editingId) {
        // A corrected login email changes the sign-in too (updateStaffEmail).
        const before = users.find((u) => u.id === editingId)?.email || '';
        if (form.email.trim().toLowerCase() !== before.toLowerCase()) {
          await httpsCallable(functions, 'updateStaffEmail')({ uid: editingId, email: form.email.trim() });
        }
        await updateDoc(doc(db, 'users', editingId), {
          // منصة المكتشف is shared by the owner only (firestore.rules).
          ...(isOwner(me) ? { platformAccess: form.platformAccess, platformPages: form.platformPages, activityAccess: form.activityAccess } : {}),
          name: form.name,
          phone: form.phone || null,
          jobTitle: form.jobTitle || null,
          department,
          active: form.active,
          role: form.role,
          branches,
          access: form.access,
          perms: form.perms,
          leaveRoles: form.leaveRoles,
          callRoles: form.callRoles,
          attendanceAccess: form.attendanceAccess,
          isPrincipal: form.isPrincipal,
          isQuality: form.isQuality,
          isCounselor: form.isCounselor,
          tripsAccess: form.role === ROLES.ADMIN ? 'all' : form.tripsAccess,
          modules,
          recordScope,
          notificationPrefs: form.notificationPrefs,
          notificationChannels: form.notificationChannels,
          stages: form.stages,
          curricula: form.curricula,
          customRoleId: form.customRoleId || null,
          customRoleName: customRoles.find((r) => r.id === form.customRoleId)?.name || null,
        });
      } else {
        // Delegates to a Cloud Function (Admin SDK) so creating a new staff
        // account no longer signs the current admin out of their own session.
        const createStaffUser = httpsCallable(functions, 'createStaffUser');
        await createStaffUser({
          name: form.name,
          email: form.email,
          password: form.password,
          phone: form.phone || null,
          jobTitle: form.jobTitle || null,
          department,
          active: form.active,
          role: form.role,
          branches,
          access: form.access,
          perms: form.perms,
          leaveRoles: form.leaveRoles,
          callRoles: form.callRoles,
          attendanceAccess: form.attendanceAccess,
          isPrincipal: form.isPrincipal,
          isQuality: form.isQuality,
          isCounselor: form.isCounselor,
          tripsAccess: form.role === ROLES.ADMIN ? 'all' : form.tripsAccess,
          modules,
          recordScope,
          platformAccess: isOwner(me) && form.platformAccess,
          platformPages: isOwner(me) ? form.platformPages : {},
          activityAccess: isOwner(me) && form.activityAccess,
          notificationPrefs: form.notificationPrefs,
          notificationChannels: form.notificationChannels,
          stages: form.stages,
          curricula: form.curricula,
          customRoleId: form.customRoleId || null,
          customRoleName: customRoles.find((r) => r.id === form.customRoleId)?.name || null,
        });
      }
      setShowForm(false);
      setForm(emptyForm);
      setEditingId(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (u) => {
    if (u.id === currentUser?.uid) {
      alert(t('users.cannotDeleteSelf'));
      return;
    }
    if (!confirm(t('users.deleteConfirm', { name: u.name }))) return;
    try {
      const deleteStaffUser = httpsCallable(functions, 'deleteStaffUser');
      await deleteStaffUser({ uid: u.id });
    } catch (err) {
      alert(err.message);
    }
  };

  const openResetPassword = (u) => {
    setResetTarget(u);
    setNewPassword('');
    setResetError(null);
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setResetError(t('users.passwordTooShort'));
      return;
    }
    setResetSubmitting(true);
    setResetError(null);
    try {
      const resetStaffPassword = httpsCallable(functions, 'resetStaffPassword');
      await resetStaffPassword({ uid: resetTarget.id, newPassword });
      setResetTarget(null);
    } catch (err) {
      setResetError(err.message);
    } finally {
      setResetSubmitting(false);
    }
  };

  const isAdminRole = form.role === ROLES.ADMIN;
  const [showExport, setShowExport] = useState(false);

  const nameNeedle = nameQuery.trim().toLowerCase();
  const filteredUsers = users.filter((u) => {
    if (nameNeedle && !String(u.name || '').toLowerCase().includes(nameNeedle)) return false;
    if (branchFilter && u.access !== 'all' && !userBranches(u).includes(branchFilter)) return false;
    if (roleFilter && u.role !== roleFilter) return false;
    if (deptFilter && (deptFilter === '__NONE__' ? !!u.department : u.department !== deptFilter)) return false;
    // A user with no curricula limit covers every section.
    if (curriculumFilter && Array.isArray(u.curricula) && u.curricula.length && !u.curricula.includes(curriculumFilter)) return false;
    return true;
  });
  const filtersActive = nameQuery || branchFilter || roleFilter || deptFilter || curriculumFilter;
  const resetFilters = () => { setNameQuery(''); setBranchFilter(''); setRoleFilter(''); setDeptFilter(''); setCurriculumFilter(''); };

  return (
    <div className="p-8">
      <div className="mb-8">
        <PageHero
          icon={UsersIcon}
          title={t('users.pageTitle')}
          subtitle={t('users.pageSubtitle')}
          actions={(
          <>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowExport(true)}
            className="flex items-center gap-2 bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-xl hover:bg-slate-50 transition-colors"
          >
            <FileDown className="w-5 h-5" />
            {t('users.exportLogins.button')}
          </button>
          <button
            onClick={() => setRolesOpen(true)}
            className="flex items-center gap-2 bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-xl hover:bg-slate-50 transition-colors"
          >
            <ShieldCheck className="w-5 h-5" />
            {t('users.customRoles.button')}
          </button>
          <button
            onClick={openAddForm}
            className="flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-xl hover:bg-primary-dark transition-colors"
          >
            <Plus className="w-5 h-5" />
            {t('users.addUser')}
          </button>
        </div>
          </>
        )}
        />
      </div>
      {showExport && (
        <ExportLoginsDialog
          users={filteredUsers}
          canReset={me?.role === ROLES.ADMIN}
          filtersActive={!!filtersActive}
          describe={(u) => ({ department: u.department ? departmentName(u.department) : '', role: roleName(u.role), branches: u.access === 'all' ? t('common.allBranches') : userBranches(u).map((id) => branches.find((b) => b.id === id)?.name || id).join('، ') })}
          onClose={() => setShowExport(false)}
        />
      )}

      {/* Add / edit form as a modal, so editing a user far down the list
          doesn't jump the page back to the top. */}
      {showForm && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[100] flex items-center justify-center p-4 md:p-6">
        <div className="w-full max-w-4xl max-h-full overflow-y-auto bg-white p-6 rounded-2xl shadow-2xl border border-slate-100">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold">{editingId ? t('users.editUserTitle') : t('users.addNewUserTitle')}</h2>
            <button type="button" onClick={() => { setShowForm(false); setEditingId(null); }} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl" aria-label={t('common.close')}>
              <X className="w-5 h-5" />
            </button>
          </div>
          {error && <div className="bg-red-50 text-red-600 p-3 rounded-lg mb-4 text-sm">{error}</div>}
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {!editingId && <p className="md:col-span-2 text-xs text-slate-500 -mb-1">{t('users.typingHint')}</p>}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('common.name')}</label>
              <div className="relative">
                <UserIcon className="absolute right-3 top-2.5 w-5 h-5 text-slate-400" />
                <input
                  type="text"
                  dir="auto"
                  lang="ar"
                  autoComplete="off"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full pl-3 pr-10 py-2 border border-slate-200 rounded-xl outline-none focus:border-primary"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('users.jobTitleLabel')}</label>
              <div className="relative">
                <Briefcase className="absolute right-3 top-2.5 w-5 h-5 text-slate-400" />
                <input
                  type="text"
                  dir="auto"
                  lang="ar"
                  value={form.jobTitle}
                  onChange={(e) => setForm((p) => ({ ...p, jobTitle: e.target.value }))}
                  placeholder={t('users.jobTitlePlaceholder')}
                  className="w-full pl-3 pr-10 py-2 border border-slate-200 rounded-xl outline-none focus:border-primary"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('complaintForm.emailLabel')}</label>
              <div className="relative">
                <Mail className="absolute right-3 top-2.5 w-5 h-5 text-slate-400" />
                <input
                  type="email"
                  dir="ltr"
                  lang="en"
                  autoComplete="off"
                  inputMode="email"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full pl-3 pr-10 py-2 border border-slate-200 rounded-xl outline-none focus:border-primary disabled:bg-slate-50 disabled:text-slate-400"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('users.staffPhoneLabel')}</label>
              <div className="relative">
                <Phone className="absolute right-3 top-2.5 w-5 h-5 text-slate-400" />
                <input
                  type="tel"
                  dir="ltr"
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="05xxxxxxxx"
                  className="w-full pl-3 pr-10 py-2 border border-slate-200 rounded-xl outline-none focus:border-primary"
                />
              </div>
            {!editingId && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('users.passwordLabel')}</label>
                {/* A plain text field on purpose: a password field makes macOS lock
                    the keyboard to English, which then sticks in Chrome. */}
                <div className="relative flex gap-2">
                  <div className="relative flex-1">
                    <Lock className="absolute right-3 top-2.5 w-5 h-5 text-slate-400" />
                    <input
                      type="text"
                      dir="ltr"
                      lang="en"
                      autoComplete="off"
                      spellCheck={false}
                      value={form.password}
                      onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                      className="w-full pl-3 pr-10 py-2 border border-slate-200 rounded-xl outline-none focus:border-primary font-mono"
                      required
                      minLength={6}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, password: `Mis${Math.random().toString(36).slice(2, 7)}${Math.floor(10 + Math.random() * 89)}` }))}
                    className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {t('users.generatePassword')}
                  </button>
                </div>
              </div>
            )}
            </div>
            <CustomRolePicker form={form} setForm={setForm} roles={customRoles} users={users} editingId={editingId} canManage={canManageRoles} />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('users.roleLabel')}</label>
              <select
                value={form.role}
                onChange={(e) => handleRoleChange(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-primary bg-white"
              >
                {Object.values(ROLES).filter((r) => r !== ROLES.ADMIN || canManageAdmins || form.role === ROLES.ADMIN).map((r) => (
                  <option key={r} value={r}>{roleName(r)}</option>
                ))}
              </select>
              {form.role === ROLES.RECEPTIONIST && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg p-2 mt-1.5">{t('users.receptionistHint')}</p>
              )}
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('common.branch')}</label>
              <div className={`flex flex-wrap gap-x-5 gap-y-2 border border-slate-200 rounded-xl p-3 ${form.access === 'all' ? 'bg-slate-50 opacity-60' : 'bg-white'}`}>
                {branches.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.branches.includes(b.id)}
                      disabled={form.access === 'all'}
                      onChange={(e) => setForm((p) => ({
                        ...p,
                        branches: e.target.checked ? [...p.branches, b.id] : p.branches.filter((id) => id !== b.id),
                      }))}
                    />
                    {b.name}
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-500 mt-1">{t('users.multiBranchHint')}</p>
            </div>
            {form.role === ROLES.SPECIALIST && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('users.departmentSpecialtyLabel')}</label>
                <select
                  value={form.department}
                  onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-primary bg-white"
                >
                  <option value="">{t('users.selectDepartment')}</option>
                  {DEPARTMENT_IDS.map((id) => <option key={id} value={id}>{departmentName(id)}</option>)}
                </select>
                <p className="text-xs text-slate-500 mt-1">
                  {t('users.departmentHint')}
                </p>
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('common.status')}</label>
              <select
                value={form.active ? '1' : '0'}
                onChange={(e) => setForm((p) => ({ ...p, active: e.target.value === '1' }))}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:border-primary bg-white"
              >
                <option value="1">{t('users.activeStatus')}</option>
                <option value="0">{t('users.suspendedStatus')}</option>
              </select>
            </div>

            <div className="md:col-span-2 bg-slate-50 border border-slate-100 rounded-xl p-4">
              <p className="text-sm font-bold text-slate-800 mb-3">{t('users.accessPermsTitle')}</p>
              <div className="flex flex-wrap gap-x-6 gap-y-3">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.access === 'all'}
                    disabled={isAdminRole}
                    onChange={(e) => setForm((p) => ({ ...p, access: e.target.checked ? 'all' : 'branch' }))}
                  />
                  🌐 {t('users.accessAllBranches')}
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.perms.edit}
                    disabled={isAdminRole}
                    onChange={(e) => setForm((p) => ({ ...p, perms: { ...p.perms, edit: e.target.checked } }))}
                  />
                  ✏️ {t('users.permEditComplaints')}
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.perms.delete}
                    disabled={isAdminRole}
                    onChange={(e) => setForm((p) => ({ ...p, perms: { ...p.perms, delete: e.target.checked } }))}
                  />
                  🗑️ {t('users.permDeleteComplaints')}
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.perms.users}
                    disabled={isAdminRole}
                    onChange={(e) => setForm((p) => ({ ...p, perms: { ...p.perms, users: e.target.checked } }))}
                  />
                  👥 {t('users.permManageUsers')}
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={!!form.perms.trips}
                    disabled={isAdminRole}
                    onChange={(e) => setForm((p) => ({ ...p, perms: { ...p.perms, trips: e.target.checked } }))}
                  />
                  🚌 {t('users.permTrips')}
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={!!form.perms.tripFinance}
                    disabled={isAdminRole}
                    onChange={(e) => setForm((p) => ({ ...p, perms: { ...p.perms, tripFinance: e.target.checked } }))}
                  />
                  💳 {t('users.permTripFinance')}
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={!!form.perms.supportManage}
                    disabled={isAdminRole}
                    onChange={(e) => setForm((p) => ({ ...p, perms: { ...p.perms, supportManage: e.target.checked } }))}
                  />
                  🎓 {t('users.permSupportManage')}
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={!!form.perms.mntManage}
                    disabled={isAdminRole}
                    onChange={(e) => setForm((p) => ({ ...p, perms: { ...p.perms, mntManage: e.target.checked } }))}
                  />
                  🛠️ {t('users.permMntManage')}
                </label>
                {[['procOfficer', '🛒'], ['procFinance', '💰'], ['procReceive', '📦'], ['withdrawFiles', '🗂️'], ['withdrawExec', '👔'], ['clinic', '🩺'], ['examAbsence', '📝']].map(([k, icon]) => (
                  <label key={k} className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={!!form.perms[k]} disabled={isAdminRole} onChange={(e) => setForm((p) => ({ ...p, perms: { ...p.perms, [k]: e.target.checked } }))} />
                    {icon} {t(`users.perm_${k}`)}
                  </label>
                ))}
              </div>
              <div className="mt-3 pt-3 border-t border-slate-200">
                <p className="text-xs font-bold text-slate-700 mb-2">{t('users.tripPerms.title')}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {['tripEdit', 'tripDelete', 'tripStudents', 'tripPayments', 'tripAccounts'].map((k) => (
                    <label key={k} className="flex items-start gap-2 text-sm text-slate-700">
                      <input type="checkbox" className="mt-1" checked={!!form.perms[k]} disabled={isAdminRole} onChange={(e) => setForm((p) => ({ ...p, perms: { ...p.perms, [k]: e.target.checked } }))} />
                      <span>{t(`users.tripPerms.${k}`)}<span className="block text-xs text-slate-500">{t(`users.tripPerms.${k}Hint`)}</span></span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-slate-200">
                <p className="text-xs font-bold text-slate-700 mb-2">🚪 {t('users.leaveRoles.title')}</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {['approve', 'call', 'exit'].map((k) => (
                    <label key={k} className="flex items-start gap-2 text-sm text-slate-700">
                      <input type="checkbox" className="mt-1" checked={!!form.leaveRoles[k]} onChange={(e) => setForm((p) => ({ ...p, leaveRoles: { ...p.leaveRoles, [k]: e.target.checked } }))} />
                      <span>{t(`users.leaveRoles.${k}`)}<span className="block text-xs text-slate-500">{t(`users.leaveRoles.${k}Hint`)}</span></span>
                    </label>
                  ))}
                </div>
                <p className="text-xs text-slate-500 mt-1">{t('users.leaveRoles.hint')}</p>
              </div>
              <div className="mt-3 pt-3 border-t border-slate-200">
                <p className="text-xs font-bold text-slate-700 mb-2">📞 {t('users.callRoles.title')}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {['agent', 'supervisor'].map((k) => (
                    <label key={k} className="flex items-start gap-2 text-sm text-slate-700">
                      <input type="checkbox" className="mt-1" checked={!!form.callRoles[k]} disabled={isAdminRole} onChange={(e) => setForm((p) => ({ ...p, callRoles: { ...p.callRoles, [k]: e.target.checked } }))} />
                      <span>{t(`users.callRoles.${k}`)}<span className="block text-xs text-slate-500">{t(`users.callRoles.${k}Hint`)}</span></span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-slate-200">
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input type="checkbox" className="mt-1" checked={isAdminRole || form.attendanceAccess} disabled={isAdminRole} onChange={(e) => setForm((p) => ({ ...p, attendanceAccess: e.target.checked }))} />
                  <span>🎥 {t('users.attendanceAccess')}<span className="block text-xs text-slate-500">{t('users.attendanceAccessHint')}</span></span>
                </label>
              </div>
              <p className="text-xs text-slate-500 mt-2">
                {t('users.accessPermsHint')}
              </p>
            </div>

            <div className="md:col-span-2">
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-slate-700">{t('users.stagesLabel')}</label>
                {form.stages.length > 0 && (
                  <button type="button" onClick={() => setForm((p) => ({ ...p, stages: [] }))} className="text-xs text-primary hover:underline">
                    {t('users.stagesClear')}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 border border-slate-200 rounded-xl p-3 bg-white">
                {STAGES.map((st) => {
                  const on = form.stages.includes(st);
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setForm((p) => ({
                        ...p,
                        stages: on ? p.stages.filter((x) => x !== st) : STAGES.filter((x) => x === st || p.stages.includes(x)),
                      }))}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${on ? 'bg-primary text-white border-primary' : 'bg-white text-slate-600 border-slate-200 hover:border-primary'}`}
                      dir="ltr"
                    >
                      {st}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {form.stages.length ? t('users.stagesSelected', { list: formatStages(form.stages, listSep) }) : t('users.stagesAll')}
                {' '}{t('users.stagesHint')}
              </p>
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('users.curriculaLabel')}</label>
              <div className="flex flex-wrap gap-x-5 gap-y-2 border border-slate-200 rounded-xl p-3 bg-white">
                {curriculumOptions.map((d) => (
                  <label key={d.id} className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.curricula.includes(d.id)}
                      onChange={(e) => setForm((p) => ({
                        ...p,
                        curricula: e.target.checked ? [...p.curricula, d.id] : p.curricula.filter((id) => id !== d.id),
                      }))}
                    />
                    {d.name}
                  </label>
                ))}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {form.curricula.length ? t('users.curriculaSelected', { list: form.curricula.map(curriculumName).join(listSep) }) : t('users.curriculaAll')}
              </p>
            </div>

            {form.role !== ROLES.ADMIN && form.role !== ROLES.RECEPTIONIST && (
              <ModuleAccessEditor form={form} setForm={setForm} />
            )}

            <div className="md:col-span-2 bg-amber-50 border border-amber-100 rounded-xl p-4">
              <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={form.isPrincipal}
                  onChange={(e) => setForm((p) => ({ ...p, isPrincipal: e.target.checked }))}
                />
                🏫 {t('users.isPrincipalLabel')}
              </label>
              <p className="text-xs text-slate-600 mt-2">{t('users.isPrincipalHint')}</p>
            </div>

            <div className="md:col-span-2 bg-emerald-50 border border-emerald-100 rounded-xl p-4">
              <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={form.isQuality}
                  onChange={(e) => setForm((p) => ({ ...p, isQuality: e.target.checked }))}
                />
                ✅ {t('users.isQualityLabel')}
              </label>
              <p className="text-xs text-slate-600 mt-2">{t('users.isQualityHint')}</p>
            </div>

            <div className="md:col-span-2 bg-violet-50 border border-violet-100 rounded-xl p-4">
              <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={form.isCounselor}
                  onChange={(e) => setForm((p) => ({ ...p, isCounselor: e.target.checked }))}
                />
                🧭 {t('users.isCounselorLabel')}
              </label>
              <p className="text-xs text-slate-600 mt-2">{t('users.isCounselorHint')}</p>
            </div>

            {isOwner(me) && (
              <div className="md:col-span-2 bg-amber-50 border border-amber-200 rounded-xl p-4">
                <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.platformAccess}
                    onChange={(e) => setForm((p) => ({ ...p, platformAccess: e.target.checked }))}
                  />
                  👑 {t('users.platformAccessLabel')}
                </label>
                <p className="text-xs text-slate-600 mt-2">{t('users.platformAccessHint')}</p>
              </div>
            )}
            {isOwner(me) && !form.platformAccess && (
              <div className="md:col-span-2 bg-amber-50/60 border border-amber-200 rounded-xl p-4">
                <p className="text-sm font-bold text-slate-800">{t('users.platformPagesLabel')}</p>
                <p className="text-xs text-slate-600 mt-1 mb-2">{t('users.platformPagesHint')}</p>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {PLATFORM_PAGES.map((k) => (
                    <label key={k} className="flex items-center gap-2 text-sm text-slate-800">
                      <input type="checkbox" checked={!!form.platformPages?.[k]} onChange={(e) => setForm((p) => ({ ...p, platformPages: { ...p.platformPages, [k]: e.target.checked } }))} />
                      {t(`users.platformPage.${k}`)}
                    </label>
                  ))}
                </div>
              </div>
            )}
            {isOwner(me) && (
              <div className="md:col-span-2 bg-sky-50 border border-sky-200 rounded-xl p-4">
                <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <input type="checkbox" checked={form.activityAccess} onChange={(e) => setForm((p) => ({ ...p, activityAccess: e.target.checked }))} />
                  📈 {t('users.activityAccessLabel')}
                </label>
                <p className="text-xs text-slate-600 mt-2">{t('users.activityAccessHint')}</p>
              </div>
            )}

            <div className="md:col-span-2 bg-slate-50 border border-slate-100 rounded-xl p-4">
              <NotificationPrefsEditor
                prefs={form.notificationPrefs}
                channels={form.notificationChannels}
                onChange={({ prefs, channels }) => setForm((p) => ({ ...p, notificationPrefs: prefs, notificationChannels: channels }))}
              />
            </div>

            {error && <div className="md:col-span-2 bg-red-50 text-red-600 p-3 rounded-lg text-sm">{error}</div>}
            <div className="md:col-span-2 mt-2 flex gap-3 sticky bottom-0 bg-white pt-3 -mb-1">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 flex items-center justify-center py-2.5 bg-primary text-white rounded-xl hover:bg-primary-dark transition-colors disabled:opacity-70"
              >
                {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : (editingId ? t('users.saveChanges') : t('common.save'))}
              </button>
              <button
                type="button"
                onClick={() => { setShowForm(false); setEditingId(null); }}
                className="px-5 py-2.5 text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 font-medium text-sm transition-colors"
              >
                {t('common.cancel')}
              </button>
            </div>
          </form>
        </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center p-12">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap gap-3 items-end bg-slate-50/50">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400 pb-2.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {t('users.filtersLabel')}
            </div>
            <div className="w-56">
              <label className="block text-xs text-slate-500 mb-1">{t('users.searchName')}</label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="search"
                  value={nameQuery}
                  onChange={(e) => setNameQuery(e.target.value)}
                  placeholder={t('users.searchNamePlaceholder')}
                  className="w-full border border-slate-200 rounded-lg ps-9 pe-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white"
                />
              </div>
            </div>
            <div className="w-44">
              <label className="block text-xs text-slate-500 mb-1">{t('common.branch')}</label>
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white"
              >
                <option value="">{t('common.allBranches')}</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className="w-52">
              <label className="block text-xs text-slate-500 mb-1">{t('users.rolesFilterLabel')}</label>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white"
              >
                <option value="">{t('users.allRoles')}</option>
                {Object.values(ROLES).map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
              </select>
            </div>
            <div className="w-52">
              <label className="block text-xs text-slate-500 mb-1">{t('users.departmentSpecialtyLabel')}</label>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white"
              >
                <option value="">{t('common.allDepartments')}</option>
                {DEPARTMENT_IDS.map((id) => <option key={id} value={id}>{departmentName(id)}</option>)}
                <option value="__NONE__">{t('common.noDepartment')}</option>
              </select>
            </div>
            <div className="w-48">
              <label className="block text-xs text-slate-500 mb-1">{t('users.curriculumFilterLabel')}</label>
              <select
                value={curriculumFilter}
                onChange={(e) => setCurriculumFilter(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white"
              >
                <option value="">{t('common.allDepartments')}</option>
                {curriculumOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            {filtersActive && (
              <button
                onClick={resetFilters}
                className="flex items-center gap-1.5 px-3 py-2 text-sm text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t('common.reset')}
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right">
              <thead className="bg-slate-50 border-b border-slate-100">
                <tr>
                  <th className="px-6 py-4 text-sm font-semibold text-slate-600">{t('users.nameJobTitleHeader')}</th>
                  <th className="px-6 py-4 text-sm font-semibold text-slate-600">{t('users.contactHeader')}</th>
                  <th className="px-6 py-4 text-sm font-semibold text-slate-600">{t('users.roleLabel')}</th>
                  <th className="px-6 py-4 text-sm font-semibold text-slate-600">{t('users.departmentHeader')}</th>
                  <th className="px-6 py-4 text-sm font-semibold text-slate-600">{t('users.accessScopeHeader')}</th>
                  <th className="px-6 py-4 text-sm font-semibold text-slate-600">{t('common.edit')}</th>
                  <th className="px-6 py-4 text-sm font-semibold text-slate-600">{t('users.deleteComplaintsHeader')}</th>
                  <th className="px-6 py-4 text-sm font-semibold text-slate-600">{t('common.status')}</th>
                  <th className="px-6 py-4 text-sm font-semibold text-slate-600">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map(u => (
                  <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-4 text-sm font-medium text-slate-900">
                      {u.name}{u.id === currentUser?.uid && <span className="mr-2 text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">{t('users.youBadge')}</span>}
                      {u.jobTitle && <div className="text-xs text-slate-500 font-normal mt-0.5">{u.jobTitle}</div>}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500" dir="ltr">
                      {u.email}
                      {u.phone && <div><PhoneLink phone={u.phone} /></div>}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      {isOwner(u) ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-700">👑 {t('roles.OWNER')}</span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-primary/10 text-primary">
                          {roleName(u.role)}
                        </span>
                      )}
                      {customRoleOf(u) && <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-violet-100 text-violet-700 mr-1 mt-1">🏷️ {customRoleOf(u).name}</span>}
                      {u.isPrincipal && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-700 mr-1 mt-1">
                          🏫 {t('users.principalTag')}
                        </span>
                      )}
                      {u.role !== 'ADMIN' && ['tripsOnly', 'none'].includes(u.tripsAccess) && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-sky-100 text-sky-700 mr-1 mt-1">
                          🚌 {t(`users.tripsAccessTag.${u.tripsAccess}`)}
                        </span>
                      )}
                      {u.role !== 'ADMIN' && u.role !== 'RECEPTIONIST' && u.tripsAccess !== 'tripsOnly' && u.modules && Object.keys(u.modules).length > 0 && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 mr-1 mt-1" title={MODULE_KEYS.filter((k) => canSeeModule(u, k)).map((k) => t(`users.modules.keys.${k}`)).join(listSep)}>
                          👁 {t('users.modules.customTag', { n: MODULE_KEYS.filter((k) => canSeeModule(u, k)).length })}
                        </span>
                      )}
                      {u.role !== 'ADMIN' && u.recordScope === 'assigned' && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 mr-1 mt-1">
                          🎯 {t('users.modules.assignedTag')}
                        </span>
                      )}
                      {u.isQuality && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700 mr-1 mt-1">
                          ✅ {t('users.qualityTag')}
                        </span>
                      )}
                      {u.isCounselor && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-violet-100 text-violet-700 mr-1 mt-1">
                          🧭 {t('users.counselorTag')}
                        </span>
                      )}
                      {u.platformAccess && !isOwner(u) && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-700 mr-1 mt-1">
                          👑 {t('users.platformTag')}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500">
                      {u.department ? departmentName(u.department) : '—'}
                      {Array.isArray(u.stages) && u.stages.length > 0 && (
                        <div className="text-xs text-slate-400 mt-0.5">
                          {t('users.stagesShort')}: <span dir="ltr">{formatStages(u.stages, ', ')}</span>
                        </div>
                      )}
                      {Array.isArray(u.curricula) && u.curricula.length > 0 && (
                        <div className="text-xs text-slate-400 mt-0.5">
                          {t('users.curriculaShort')}: {u.curricula.map(curriculumName).join(listSep)}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-500">
                      {u.access === 'all'
                        ? `🌐 ${t('common.allBranches')}`
                        : (userBranches(u).map((id) => branches.find((b) => b.id === id)?.name || id).join(listSep) || '—')}
                    </td>
                    <td className="px-6 py-4 text-sm">{u.perms?.edit ? '✔' : '—'}</td>
                    <td className="px-6 py-4 text-sm">{u.perms?.delete ? '✔' : '—'}</td>
                    <td className="px-6 py-4 text-sm">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${u.active === false ? 'bg-slate-100 text-slate-500' : 'bg-emerald-100 text-emerald-700'}`}>
                        {u.active === false ? t('users.suspendedStatus') : t('users.activeStatus')}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm whitespace-nowrap">
                      {canActOn(u) ? (
                        <>
                          <button onClick={() => openEditForm(u)} className="p-2 text-slate-500 hover:text-primary hover:bg-primary/10 rounded-lg transition-colors" title={t('common.edit')}>
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button onClick={() => openResetPassword(u)} className="p-2 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors" title={t('users.resetPasswordTitle')}>
                            <KeyRound className="w-4 h-4" />
                          </button>
                          {!isOwner(u) && (
                            <button onClick={() => handleDelete(u)} className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title={t('common.delete')}>
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      ) : <span className="text-xs text-slate-400">{t('users.protectedAccount')}</span>}
                    </td>
                  </tr>
                ))}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan="9" className="px-6 py-8 text-center text-slate-500">
                      {users.length === 0 ? t('users.noUsersRegistered') : t('users.noUsersMatchFilters')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {resetTarget && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">{t('users.resetPasswordTitle')}</h2>
              <button onClick={() => setResetTarget(null)} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-500 mb-4">
              {t('users.forStaff')} <span className="font-medium text-slate-800">{resetTarget.name}</span>
            </p>
            {resetError && <div className="bg-red-50 text-red-600 p-3 rounded-lg mb-4 text-sm">{resetError}</div>}
            <form onSubmit={handleResetPassword}>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('users.newPasswordLabel')}</label>
              <div className="relative mb-4">
                <Lock className="absolute right-3 top-2.5 w-5 h-5 text-slate-400" />
                <input
                  type="password"
                  dir="ltr"
                  autoFocus
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full pl-3 pr-10 py-2 border border-slate-200 rounded-xl outline-none focus:border-primary"
                  required
                  minLength={6}
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={resetSubmitting}
                  className="flex-1 flex items-center justify-center py-2.5 bg-primary text-white rounded-xl hover:bg-primary-dark transition-colors disabled:opacity-70"
                >
                  {resetSubmitting ? <Loader2 className="w-5 h-5 animate-spin" /> : t('users.savePasswordBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-5 py-2.5 text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 font-medium text-sm transition-colors"
                >
                  {t('common.cancel')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {rolesOpen && <CustomRolesManager roles={customRoles} users={users} canManage={canManageRoles} roleName={roleName} onClose={() => setRolesOpen(false)} />}
    </div>
  );
}

// Login sheet for the users shown by the current filters (e.g. a department):
// name, username (email) and the system link. Passwords are stored hashed
// and can never be read back, so the sheet can only carry NEW passwords —
// issued here, when the admin chooses to, through resetStaffPassword (system
// admins are skipped; their passwords are never reset from here).
function ExportLoginsDialog({ users, canReset, filtersActive, describe, onClose }) {
  const { t } = useTranslation();
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState(null);
  const loginUrl = `${window.location.origin}/login`;
  const resettable = (u) => u.role !== ROLES.ADMIN && !isOwner(u) && u.active !== false;
  const newPassword = () => `Mis${Math.random().toString(36).slice(2, 7)}${Math.floor(10 + Math.random() * 89)}`;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const passwords = {};
      if (reset) {
        const resetStaffPassword = httpsCallable(functions, 'resetStaffPassword');
        const targets = users.filter(resettable);
        for (let i = 0; i < targets.length; i++) {
          setProgress(t('users.exportLogins.progress', { done: i, total: targets.length }));
          const pw = newPassword();
          await resetStaffPassword({ uid: targets[i].id, newPassword: pw });
          passwords[targets[i].id] = pw;
        }
      }
      const XLSX = await import('xlsx');
      const rows = users.map((u) => {
        const d = describe(u);
        return {
          [t('common.name')]: u.name || '', [t('users.jobTitleLabel')]: u.jobTitle || '', [t('users.exportLogins.department')]: d.department,
          [t('users.roleLabel')]: d.role, [t('common.branch')]: d.branches, [t('users.exportLogins.username')]: u.email || '',
          [t('users.passwordLabel')]: passwords[u.id] || (reset && !resettable(u) ? t('users.exportLogins.notReset') : ''),
          [t('users.exportLogins.link')]: loginUrl,
        };
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [{ wch: 26 }, { wch: 24 }, { wch: 20 }, { wch: 16 }, { wch: 22 }, { wch: 32 }, { wch: 16 }, { wch: 36 }];
      const wb = XLSX.utils.book_new();
      wb.Workbook = { Views: [{ RTL: true }] };
      XLSX.utils.book_append_sheet(wb, ws, 'Logins');
      XLSX.writeFile(wb, `${t('users.exportLogins.fileName')}.xlsx`);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setProgress('');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 z-[110] flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl p-6 space-y-4">
        <h2 className="text-lg font-bold text-slate-900">{t('users.exportLogins.title')}</h2>
        <p className="text-sm text-slate-600">{t('users.exportLogins.count', { count: users.length })}{!filtersActive && <span className="text-amber-700"> {t('users.exportLogins.noFilter')}</span>}</p>
        <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3">{t('users.exportLogins.why')}</p>
        {canReset && (
          <label className="flex items-start gap-2 text-sm bg-amber-50 border border-amber-200 rounded-xl p-3">
            <input type="checkbox" className="mt-1" checked={reset} onChange={(e) => setReset(e.target.checked)} />
            <span><b>{t('users.exportLogins.reset')}</b><span className="block text-xs text-amber-800 mt-1">{t('users.exportLogins.resetWarning', { count: users.filter(resettable).length })}</span></span>
          </label>
        )}
        {progress && <p className="text-sm text-slate-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />{progress}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className="px-4 py-2 text-sm rounded-xl border border-slate-300 bg-white">{t('common.cancel')}</button>
          <button onClick={run} disabled={busy || !users.length} className="px-5 py-2 text-sm rounded-xl bg-primary text-white font-medium flex items-center gap-2 disabled:opacity-50">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}{reset ? t('users.exportLogins.resetAndExport') : t('users.exportLogins.export')}
          </button>
        </div>
      </div>
    </div>
  );
}
