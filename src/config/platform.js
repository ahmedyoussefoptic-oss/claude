import { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';

// منصة المكتشف — shared constants for the owner-only platform modules
// (leave permissions, new customers, current students). Mirrored in
// functions/index.js where the server needs them.

// --- Leave permissions --------------------------------------------------------
export const LEAVE_REASONS = ['MEDICAL', 'ILLNESS', 'FAMILY', 'OFFICIAL', 'OTHER'];
export const LEAVE_STATUS_STYLES = {
  PENDING: 'bg-amber-100 text-amber-800 border-amber-200',
  APPROVED: 'bg-sky-100 text-sky-700 border-sky-200',
  CALLED: 'bg-indigo-100 text-indigo-700 border-indigo-200',
  EXITED: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  RETURNED: 'bg-teal-100 text-teal-700 border-teal-200',
  REJECTED: 'bg-rose-100 text-rose-700 border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-500 border-slate-200',
};
export const LEAVE_STATUSES = Object.keys(LEAVE_STATUS_STYLES);
export const LEAVE_OPEN = ['PENDING', 'APPROVED', 'CALLED'];
export const PICKUP_RELATIONS = ['FATHER', 'MOTHER', 'BROTHER', 'SISTER', 'UNCLE', 'GRANDPARENT', 'DRIVER', 'OTHER'];

// --- New customers (enrollment follow-up) -----------------------------------
export const LEAD_STAGES = ['INQUIRY', 'QUALIFIED', 'VISIT_BOOKED', 'VISITED', 'TEST', 'RESULT', 'DOCUMENTS', 'PAYMENT', 'ENROLLED'];
export const LEAD_SIDE = ['POSTPONED', 'LOST', 'UNQUALIFIED', 'WAITLIST'];
export const LOSS_REASONS = ['PRICE', 'DISTANCE', 'OTHER_SCHOOL', 'NO_SEAT', 'BAD_SERVICE', 'NO_ANSWER', 'OTHER'];
// «أسباب عدم الاهتمام» are editable by the owner (platform settings):
// platformSettings/main.lossReasons = [{ id, label, hidden }] in order. A file
// keeps the reason's id, so a renamed reason shows its new name everywhere and
// a hidden one still reads on the files that have it. Kept here too
// (lossCache, set by usePlatformSettings) so every list and report reads it.
let lossCache = null;
export const lossLabel = (t, code) => {
  const own = (lossCache || []).find((x) => x.id === code);
  return own?.label || (code ? t(`platform.leads.loss.${code}`, code) : '');
};
export function lossReasonList(settings, t) {
  const saved = Array.isArray(settings?.lossReasons) ? settings.lossReasons.filter((x) => x?.id) : [];
  const list = saved.map((x) => ({ id: x.id, label: String(x.label || '').trim() || t(`platform.leads.loss.${x.id}`, x.id), hidden: x.hidden === true, builtin: LOSS_REASONS.includes(x.id) }));
  LOSS_REASONS.forEach((id) => { if (!list.some((x) => x.id === id)) list.push({ id, label: t(`platform.leads.loss.${id}`), hidden: false, builtin: true }); });
  return list;
}
export const LEAD_SOURCES = ['CALL_CENTER', 'WHATSAPP', 'WALK_IN', 'WEBSITE', 'CAMPAIGN', 'META', 'REFERRAL', 'GROUP', 'OTHER'];
// Interest after the visit: high interest, interested, hesitant (needs follow-up), does not wish to register.
export const INTEREST_LEVELS = ['HIGH', 'MEDIUM', 'HESITANT', 'LOW'];
// The levels plus «not recorded», for the filters and the split.
export const INTEREST_KEYS = [...INTEREST_LEVELS, 'NONE'];
export const interestOf = (l) => (INTEREST_LEVELS.includes(l.interest) ? l.interest : 'NONE');
export const INTEREST_STYLES = {
  HIGH: 'bg-emerald-50 text-emerald-700 border-emerald-200', MEDIUM: 'bg-sky-50 text-sky-700 border-sky-200',
  HESITANT: 'bg-amber-50 text-amber-800 border-amber-200', LOW: 'bg-rose-50 text-rose-700 border-rose-200',
};
// What the family registers for (leads.enrollFor). Mirrored in functions/index.js.
export const ENROLL_FOR = ['CURRENT_YEAR', 'TERM2', 'NEXT_YEAR'];
export const ENROLL_FOR_STYLES = { CURRENT_YEAR: 'bg-sky-50 text-sky-800 border-sky-200', TERM2: 'bg-orange-50 text-orange-800 border-orange-200', NEXT_YEAR: 'bg-teal-50 text-teal-800 border-teal-200' };
export const ACTIVITY_TYPES = ['CALL', 'WHATSAPP', 'VISIT', 'NOTE', 'NO_ANSWER', 'CALLBACK'];
export const TEST_RESULTS = ['ACCEPTED', 'CONDITIONAL', 'REJECTED'];
export const LEAD_DOCUMENTS = ['nationalId', 'birthCertificate', 'vaccination', 'lastCertificate'];
export const STAGE_COLORS = {
  INQUIRY: 'bg-slate-500', QUALIFIED: 'bg-sky-500', VISIT_BOOKED: 'bg-cyan-500', VISITED: 'bg-teal-500', TEST: 'bg-indigo-500',
  RESULT: 'bg-violet-500', DOCUMENTS: 'bg-amber-500', PAYMENT: 'bg-orange-500', ENROLLED: 'bg-emerald-600',
};
export const SIDE_STYLES = {
  POSTPONED: 'bg-amber-100 text-amber-800', LOST: 'bg-rose-100 text-rose-700', UNQUALIFIED: 'bg-slate-200 text-slate-700', WAITLIST: 'bg-violet-100 text-violet-700',
};
// Maximum working hours a file may stay in each stage (editable in the
// platform settings); past it the file is flagged overdue.
// Visit / school-tour appointments for a lead (leadVisits collection).
export const VISIT_TYPES = ['VISIT_TOUR', 'VISIT', 'TOUR'];
export const VISIT_STATUSES = ['REQUESTED', 'SCHEDULED', 'CONFIRMED', 'ARRIVED', 'ATTENDED', 'NO_SHOW', 'CANCELLED'];
export const VISIT_ACTIVE = ['SCHEDULED', 'CONFIRMED'];
export const VISIT_STATUS_STYLES = {
  REQUESTED: 'bg-amber-100 text-amber-700 border-amber-200',
  SCHEDULED: 'bg-sky-100 text-sky-700 border-sky-200',
  CONFIRMED: 'bg-indigo-100 text-indigo-700 border-indigo-200',
  ARRIVED: 'bg-rose-100 text-rose-700 border-rose-200',
  ATTENDED: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  NO_SHOW: 'bg-rose-100 text-rose-700 border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-500 border-slate-200',
};
export const DEFAULT_STAGE_SLA = { INQUIRY: 1, QUALIFIED: 24, VISIT_BOOKED: 72, VISITED: 8, TEST: 120, RESULT: 48, DOCUMENTS: 168, PAYMENT: 168, ENROLLED: 24 };

// --- Current students / re-enrollment ----------------------------------------
export const REENROLL_INTENTS = ['RETURNING', 'UNDECIDED', 'NOT_RETURNING', 'NO_RESPONSE'];
export const REENROLL_STYLES = {
  RETURNING: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  UNDECIDED: 'bg-amber-100 text-amber-800 border-amber-200',
  NOT_RETURNING: 'bg-rose-100 text-rose-700 border-rose-200',
  NO_RESPONSE: 'bg-slate-100 text-slate-600 border-slate-200',
};
export const REENROLL_REASONS = ['PRICE', 'RELOCATION', 'ACADEMIC', 'SERVICE', 'TRANSPORT', 'OTHER_SCHOOL', 'PERSONAL', 'OTHER'];

export function defaultAcademicYear(now = new Date()) {
  // Re-enrollment is for the coming year: from January, the next September.
  const y = now.getMonth() >= 8 ? now.getFullYear() + 1 : now.getFullYear();
  return `${y}-${y + 1}`;
}

export const DEFAULT_PLATFORM_SETTINGS = {
  leaveMonthlyLimit: 3,
  leaveUrgentMinutes: 15,
  stageSla: DEFAULT_STAGE_SLA,
  academicYear: defaultAcademicYear(),
  capacity: {}, // { [branchId]: { [grade]: seats } }
  leadVisitTemplate: '', // WhatsApp API template for visit confirmations / reminders
  leadVisitReminderTemplate: '', // the bilingual reminder template; empty = reminders use leadVisitTemplate
  leadVisitAutoRemind: false, // remind tomorrow's visits every day at 17:00
  leadAutoReassign: false, // move a file to another customer-service employee when its owner misses the follow-up
  leadReassignHours: 24, // hours after the next follow-up date before it moves
};

export function usePlatformSettings() {
  const [settings, setSettings] = useState(DEFAULT_PLATFORM_SETTINGS);
  useEffect(() => onSnapshot(doc(db, 'platformSettings', 'main'), (snap) => {
    const data = snap.exists() ? snap.data() : {};
    lossCache = Array.isArray(data.lossReasons) ? data.lossReasons : null;
    setSettings({ ...DEFAULT_PLATFORM_SETTINGS, ...data, stageSla: { ...DEFAULT_STAGE_SLA, ...(data.stageSla || {}) } });
  }, () => {}), []);
  return settings;
}

// «كيف تعرفت على المدرسة» on the registration links (/join, /school-visit):
// each option may have a sub-list (e.g. the groups). Edited by the owner in
// the platform settings; kept in platformSettings/joinForm (public read).
export const DEFAULT_HEARD_FROM = [
  { label: 'السوشيال ميديا', subs: [] },
  { label: 'أقارب / أصدقاء', subs: [] },
  { label: 'أبناء في المدرسة', subs: [] },
  { label: 'جروبات', subs: ['Dima', 'Idea', 'najwa'] },
];
// The advertising-campaign links (?src=CAMPAIGN or ?c=…): «how did you hear» lists the platforms' names.
export const AD_HEARD_FROM = ['Instagram', 'Facebook', 'TikTok', 'Snapchat', 'X (Twitter)', 'YouTube', 'Google', 'WhatsApp', 'LinkedIn', 'Threads', 'Telegram', 'مواقع أخرى'].map((label) => ({ label, subs: [] }));
const cleanHeardFrom = (list) => (Array.isArray(list) ? list : [])
  .map((o) => ({ label: String(o?.label || '').trim(), subs: (Array.isArray(o?.subs) ? o.subs : []).map((x) => String(x || '').trim()).filter(Boolean) }))
  .filter((o) => o.label);
export function useHeardFromOptions() {
  const [options, setOptions] = useState(DEFAULT_HEARD_FROM);
  useEffect(() => onSnapshot(doc(db, 'platformSettings', 'joinForm'), (snap) => {
    if (snap.exists() && Array.isArray(snap.data().heardFrom)) setOptions(cleanHeardFrom(snap.data().heardFrom));
  }, () => {}), []);
  return options;
}
// The registration links made by hand and kept (platformSettings/joinLinks.links): each is a source,
// an optional campaign name (the label), a branch and «كيف تعرفت على المدرسة» fixed in the link.
export function useSavedJoinLinks() {
  const [links, setLinks] = useState([]);
  useEffect(() => onSnapshot(doc(db, 'platformSettings', 'joinLinks'), (snap) => setLinks(snap.data()?.links || []), () => {}), []);
  return links;
}
// Does this new customer come from that link? (the link's source, campaign name, group and branch)
export const matchesJoinLink = (l, x) => l.source === x.source && (!x.label || l.campaign === x.label) && (!x.branch || l.branch === x.branch)
  && (!x.heard || l.heardFrom === x.heard) && (!x.heardSub || l.heardFromSub === x.heardSub);
export const joinLinkName = (x, sourceName, branchName) => [x.label || sourceName, x.label ? sourceName : '', x.heard ? `${x.heard}${x.heardSub ? ` / ${x.heardSub}` : ''}` : '', branchName].filter(Boolean).join(' — ');

export const saveHeardFromOptions = (list) => setDoc(doc(db, 'platformSettings', 'joinForm'), { heardFrom: cleanHeardFrom(list) }, { merge: true });

// Same normalization as the server (toIntlNumber): 05xxxxxxxx → 9665xxxxxxxx.
export function normalizePhone(phone) {
  const normalized = String(phone || '').replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf));
  let digits = normalized.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `966${digits.slice(1)}`;
  return digits;
}

export const randomCode = (prefix) => `${prefix}-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

// Roster grade_name ("Grade 5", "KG 2", "SEN") → STAGES id, as on the server.
export function rosterGrade(s) {
  const g = String(s?.gradeName || '').trim();
  let m = /^grade\s*(\d{1,2})$/i.exec(g);
  if (m) return `G${Number(m[1])}`;
  m = /^kg\s*([1-3])$/i.exec(g);
  if (m) return `KG${m[1]}`;
  if (/^sen$/i.test(g)) return 'SEN';
  return g;
}

// التربية الخاصة: the branch(es) that serve only special education, shown apart
// from general education (a different colour and its own tab in العملاء الجدد).
export const SPECIAL_ED_BRANCHES = ['AL_SALAMA_BOYS'];
export const SPECIAL_ED_SUFFIX = 'تربية خاصة';
export const SPECIAL_ED_STYLE = 'bg-violet-50 text-violet-700 border-violet-200';
export const isSpecialBranch = (id) => SPECIAL_ED_BRANCHES.includes(id);
// «السلامة بنين - تربية خاصة»: the branch's name with the special-education suffix.
export const branchLabel = (id, name) => {
  const n = String(name || id || '—');
  return isSpecialBranch(id) && !n.includes(SPECIAL_ED_SUFFIX) ? `${n.replace(/^فرع\s+/, '')} - ${SPECIAL_ED_SUFFIX}` : n;
};
// A file is special education when it is at that branch or any of its students is in the special-education department.
export const isSpecialLead = (l) => isSpecialBranch(l?.branch) || (l?.students || []).some((s) => s.curriculum === 'SPECIAL_EDUCATION');
