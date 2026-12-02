import { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';

// «الأدوار المخصصة»: named sets of permissions made on the Users page (a
// user's sections and permissions saved under a name) and given to other
// staff in one step. Kept in userRoles/custom {roles: [...]}; a user who
// has one carries customRoleId / customRoleName. The system role (role) stays
// one of the fixed ones — a custom role picks it as its base, never ADMIN.
export const TEMPLATE_KEYS = ['role', 'department', 'perms', 'leaveRoles', 'callRoles', 'attendanceAccess', 'isPrincipal', 'isQuality', 'isCounselor', 'tripsAccess', 'modules', 'recordScope'];
const REF = () => doc(db, 'userRoles', 'custom');

export function useCustomRoles() {
  const [roles, setRoles] = useState([]);
  useEffect(() => onSnapshot(REF(), (s) => setRoles(Array.isArray(s.data()?.roles) ? s.data().roles : []), () => setRoles([])), []);
  return roles;
}

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
export const templateOf = (form) => Object.fromEntries(TEMPLATE_KEYS.map((k) => [k, clone(form[k])]));
export const applyTemplate = (form, role) => ({ ...form, ...clone(role.template), customRoleId: role.id });

export const saveCustomRoles = (roles) => setDoc(REF(), { roles }, { merge: true });
export const newRoleId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
