import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import { callRoleOf } from './adminPermissions';

// «غياب الاختبارات النهائية» (functions/examAbsence.js): the owner / admins,
// call supervisors, academic staff and users given perms.examAbsence (branch
// deputies). Also enforced server-side.
export const canSeeExamAbsence = (u) => !!u && u.active !== false
  && (callRoleOf(u, 'supervisor') || u.department === 'ACADEMIC' || u.perms?.examAbsence === true);

export const callExam = (name, data) => httpsCallable(functions, name)(data).then((r) => r.data);

export const EXAM_ATTENDED_OUTCOME = 'الطالب حضر الاختبار الأساسي';

// The student's state in a batch (set by the call's outcome).
export const EXAM_STATUS_STYLES = {
  ABSENT: 'bg-slate-100 text-slate-700 border-slate-200',
  WILL_ATTEND: 'bg-sky-50 text-sky-700 border-sky-200',
  EXCUSED: 'bg-amber-50 text-amber-800 border-amber-200',
  RESCHEDULE: 'bg-orange-50 text-orange-700 border-orange-200',
  WONT: 'bg-rose-50 text-rose-700 border-rose-200',
  CONTACTED: 'bg-slate-50 text-slate-600 border-slate-200',
  ATTENDED_ORIGINAL: 'bg-violet-600 text-white border-violet-600',
  PARTIAL_ATTENDED: 'bg-violet-100 text-violet-800 border-violet-300',
};

export const WA_STATUS_STYLES = {
  accepted: 'bg-slate-100 text-slate-600 border-slate-200', queued: 'bg-slate-100 text-slate-600 border-slate-200', dispatched: 'bg-sky-50 text-sky-700 border-sky-200', sent: 'bg-sky-50 text-sky-700 border-sky-200',
  delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200', read: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  failed: 'bg-rose-50 text-rose-700 border-rose-200', no_opt_in: 'bg-rose-50 text-rose-700 border-rose-200', no_capability: 'bg-rose-50 text-rose-700 border-rose-200', deleted: 'bg-rose-50 text-rose-700 border-rose-200',
};
export const WA_FAILED = ['failed', 'no_opt_in', 'no_capability', 'deleted'];
