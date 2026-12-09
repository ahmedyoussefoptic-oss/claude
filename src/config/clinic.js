import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';

// «عيادة المدرسة» — shared by the doctor's page (/clinic) and the parent's page
// (/health). Keep in step with functions/clinic.js.
export const C_KINDS = ['ILLNESS', 'INJURY', 'INCIDENT', 'CHECKUP'];
export const C_OUTCOMES = ['RETURN', 'OBSERVE', 'LEAVE', 'HOSPITAL'];
export const C_BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const C_RELATIONS = ['FATHER', 'MOTHER', 'GUARDIAN', 'OTHER'];
export const C_QUICK_COMPLAINTS = ['HEADACHE', 'STOMACH', 'FEVER', 'NAUSEA', 'COLD', 'DIZZY', 'FALL', 'NOSEBLEED'];
export const C_OUTCOME_STYLE = {
  RETURN: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  OBSERVE: 'bg-amber-50 text-amber-700 border-amber-200',
  LEAVE: 'bg-orange-50 text-orange-700 border-orange-200',
  HOSPITAL: 'bg-red-50 text-red-700 border-red-200',
};

export const callClinic = (name, data) => httpsCallable(functions, name)(data).then((r) => r.data);

// The doctor's section: users given the «عيادة المدرسة» permission, admins and
// the owner (also enforced server-side).
export const canSeeClinic = (u) => !!u && u.active !== false && (u.isOwner === true || u.role === 'ADMIN' || u.perms?.clinic === true);

export const clinicLink = () => `${window.location.origin}/health`;
