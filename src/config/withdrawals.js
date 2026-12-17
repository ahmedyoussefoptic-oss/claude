import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import { canSeePlatform } from './adminPermissions';

// «طلبات السحب» — shared by the parent's page (/withdraw), the staff page and
// the student record. Keep in step with functions/withdrawals.js.
export const W_REASONS = ['RELOCATION', 'ABROAD', 'FINAL_EXIT', 'FEES', 'ACADEMIC', 'TRANSPORT', 'DISTANCE', 'OTHER_SCHOOL', 'COMMUNICATION', 'SCHOOL_NOTES', 'OTHER'];
// Reasons that take the family away: the destination is asked (the new school is then optional).
export const W_TRAVEL_REASONS = ['ABROAD', 'FINAL_EXIT'];
export const isTravel = (reasons) => (reasons || []).some((k) => W_TRAVEL_REASONS.includes(k));
export const W_RELATIONS = ['FATHER', 'MOTHER', 'GUARDIAN'];
export const W_CONTACT_TIMES = ['MORNING', 'EVENING', 'ANY'];
export const W_STATUSES = ['NEW', 'THINKING', 'EXEC', 'APPROVED', 'READY', 'HANDED', 'RETAINED', 'CANCELLED'];
export const W_ACTIVE = ['NEW', 'THINKING', 'EXEC', 'APPROVED', 'READY'];
export const W_STATUS_STYLE = {
  NEW: 'bg-sky-50 text-sky-700 border-sky-200',
  THINKING: 'bg-amber-50 text-amber-700 border-amber-200',
  EXEC: 'bg-violet-50 text-violet-700 border-violet-200',
  APPROVED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  READY: 'bg-teal-50 text-teal-700 border-teal-200',
  HANDED: 'bg-slate-100 text-slate-700 border-slate-300',
  RETAINED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CANCELLED: 'bg-slate-50 text-slate-400 border-slate-200',
};

export const callW = (name, data) => httpsCallable(functions, name)(data).then((r) => r.data);

// The section: the platform's users, principals, academic specialists, the
// files team and the CEO-decision holders (also enforced server-side).
export const canSeeWithdrawals = (u) => !!u && u.active !== false && (canSeePlatform(u) || u.platformPages?.withdrawals === true || u.role === 'ADMIN'
  || u.isPrincipal === true || (u.role === 'SPECIALIST' && u.department === 'ACADEMIC') || u.perms?.withdrawFiles === true || u.perms?.withdrawExec === true);

export const withdrawLink = () => `${window.location.origin}/withdraw`;
