import { httpsCallable } from 'firebase/functions';
import i18n from 'i18next';
import { functions } from './firebase';

// The programmes: تقوية / إثرائي and those the administration added (see
// functions/support.js). Every answer of the support functions carries the
// list, kept here for the labels and pickers.
const BUILTIN = [
  { id: 'REMEDIAL', nameAr: 'تقوية', nameEn: 'Remedial', color: 'amber', builtin: true, active: true },
  { id: 'ENRICHMENT', nameAr: 'إثرائي', nameEn: 'Enrichment', color: 'sky', builtin: true, active: true },
];
let PROGRAMS = BUILTIN;
export const PROGRAM_COLORS = ['violet', 'emerald', 'rose', 'teal', 'orange', 'fuchsia', 'lime', 'indigo', 'slate'];
const COLOR_STYLE = {
  amber: 'bg-amber-50 text-amber-800 border-amber-200', sky: 'bg-sky-50 text-sky-700 border-sky-200',
  violet: 'bg-violet-50 text-violet-700 border-violet-200', emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200', rose: 'bg-rose-50 text-rose-700 border-rose-200',
  teal: 'bg-teal-50 text-teal-700 border-teal-200', orange: 'bg-orange-50 text-orange-700 border-orange-200', fuchsia: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
  lime: 'bg-lime-50 text-lime-700 border-lime-200', indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200', slate: 'bg-slate-50 text-slate-700 border-slate-200',
};
export const colorStyle = (c) => COLOR_STYLE[c] || COLOR_STYLE.slate;
export const allPrograms = () => PROGRAMS;
// The programmes offered for a new nomination or group (plus `keep`, the one already chosen).
export const activeTypes = (keep) => PROGRAMS.filter((p) => p.active || p.id === keep).map((p) => p.id);
export const programOf = (type) => PROGRAMS.find((p) => p.id === type);
export const typeLabel = (type) => {
  const p = programOf(type);
  if (!p || p.builtin) return i18n.t(`support.types.${type}`, { defaultValue: type || '' });
  return (i18n.language === 'en' && p.nameEn) || p.nameAr;
};
export const typeStyle = (type) => colorStyle(programOf(type)?.color);

// «برامج الدعم» — see functions/support.js.
export const setPrograms = (list) => { if (Array.isArray(list) && list.length) PROGRAMS = list; };
export const callSupport = (name, data) => httpsCallable(functions, name)(data).then((r) => { setPrograms(r.data?.programs); return r.data; });
export const SUPPORT_TYPES = ['REMEDIAL', 'ENRICHMENT'];
// The curriculum (المنهج) a student is nominated under / a group is for.
export const SUPPORT_CURRICULA = ['AMERICAN', 'BRITISH'];
export const CURRICULUM_STYLE = { AMERICAN: 'bg-blue-50 text-blue-700 border-blue-200', BRITISH: 'bg-rose-50 text-rose-700 border-rose-200' };
export const SUPPORT_STATUSES = ['NOMINATED', 'APPROVED', 'PENDING_CONSENT', 'CONSENTED', 'DECLINED', 'PLEDGE_SENT', 'PLEDGE_SIGNED', 'REJECTED', 'WITHDRAWN'];
export const STATUS_STYLE = {
  NOMINATED: 'bg-slate-50 text-slate-700 border-slate-200',
  APPROVED: 'bg-sky-50 text-sky-700 border-sky-200',
  PENDING_CONSENT: 'bg-amber-50 text-amber-800 border-amber-200',
  CONSENTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DECLINED: 'bg-rose-50 text-rose-700 border-rose-200',
  PLEDGE_SENT: 'bg-orange-50 text-orange-700 border-orange-200',
  PLEDGE_SIGNED: 'bg-violet-50 text-violet-700 border-violet-200',
  REJECTED: 'bg-slate-100 text-slate-500 border-slate-200',
  WITHDRAWN: 'bg-slate-100 text-slate-500 border-slate-200',
};
export const TYPE_STYLE = { REMEDIAL: COLOR_STYLE.amber, ENRICHMENT: COLOR_STYLE.sky };
// P present, L late, A absent, E excused absence, D early leave (استئذان مبكر — counts as attended),
// S absent since the start of the school day (غائب من بداية اليوم — an absence; no message or call).
export const MARKS = ['P', 'L', 'D', 'A', 'E', 'S'];
// A student's groups: the main one and those added for another subject.
export const groupsOf = (s) => [...new Set([s?.groupId, ...(s?.extraGroups || [])].filter(Boolean))];
export const inGroup = (s, gid) => !!gid && (s?.groupId === gid || (s?.extraGroups || []).includes(gid));
export const groupNames = (s, groupName) => groupsOf(s).map((g) => groupName[g]).filter(Boolean).join('، ');
// The Cycle (round) a student came in with — Cycle 1 carried over, Cycle 2
// new — in the same groups; only a tag.
export const ROUNDS = [1, 2, 3, 4];
export const roundLabel = (n) => `Cycle ${n}`;
export const ROUND_STYLE = { 1: 'bg-indigo-50 text-indigo-700 border-indigo-200', 2: 'bg-teal-50 text-teal-700 border-teal-200', 3: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200', 4: 'bg-lime-50 text-lime-700 border-lime-200' };
export const MARK_STYLE = {
  P: { on: 'bg-emerald-600 text-white border-emerald-600', off: 'text-emerald-700 border-emerald-200 bg-white' },
  L: { on: 'bg-amber-500 text-white border-amber-500', off: 'text-amber-700 border-amber-200 bg-white' },
  A: { on: 'bg-rose-600 text-white border-rose-600', off: 'text-rose-700 border-rose-200 bg-white' },
  E: { on: 'bg-slate-600 text-white border-slate-600', off: 'text-slate-600 border-slate-200 bg-white' },
  D: { on: 'bg-violet-600 text-white border-violet-600', off: 'text-violet-700 border-violet-200 bg-white' },
  S: { on: 'bg-orange-600 text-white border-orange-600', off: 'text-orange-700 border-orange-200 bg-white' },
};
export const WEEKDAYS = [0, 1, 2, 3, 4];
export const SUBJECTS = ['اللغة العربية', 'اللغة الإنجليزية', 'الرياضيات', 'العلوم', 'الفيزياء', 'الكيمياء', 'الأحياء', 'التربية الإسلامية', 'الدراسات الاجتماعية', 'الحاسب الآلي', 'اللغة الفرنسية'];
export const riyadhDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(d);
export const time12 = (t) => { const [h, m] = String(t || '').split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')}`; };
// Attendance rate of an enrollment: present + late over the marked classes.
// Absences: an excused absence counts as one (in the rate too), shown apart as «بعذر».
export const absentCount = (att = {}) => (att.A || 0) + (att.E || 0) + (att.S || 0);
export const excusedText = (att, t) => `${(att?.E || 0) > 0 ? ` (${t('support.excusedOf', { n: att.E })})` : ''}${(att?.S || 0) > 0 ? ` (${t('support.dayAbsentOf', { n: att.S })})` : ''}`;
export const absentText = (att, t) => `${t('support.absentN', { n: absentCount(att) })}${excusedText(att, t)}`;
// Attended: present, late or left early.
export const attendedCount = (att = {}) => (att.P || 0) + (att.L || 0) + (att.D || 0);
export const attRate = (att = {}) => { const n = attendedCount(att) + (att.A || 0) + (att.E || 0) + (att.S || 0); return n ? Math.round((attendedCount(att) / n) * 100) : null; };
// The class teachers' link: each student's rating at a class, and the final evaluation.
export const RATINGS = ['EXCELLENT', 'GOOD', 'WEAK'];
export const RATING_STYLE = {
  EXCELLENT: { on: 'bg-emerald-600 text-white border-emerald-600', off: 'text-emerald-700 border-emerald-200 bg-white' },
  GOOD: { on: 'bg-sky-600 text-white border-sky-600', off: 'text-sky-700 border-sky-200 bg-white' },
  WEAK: { on: 'bg-amber-500 text-white border-amber-500', off: 'text-amber-700 border-amber-200 bg-white' },
};
export const FINALS = ['CLEAR', 'PARTIAL', 'NONE'];
export const FINAL_STYLE = {
  CLEAR: { on: 'bg-emerald-600 text-white border-emerald-600', off: 'text-emerald-700 border-emerald-200 bg-white', pill: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  PARTIAL: { on: 'bg-sky-600 text-white border-sky-600', off: 'text-sky-700 border-sky-200 bg-white', pill: 'bg-sky-50 text-sky-700 border-sky-200' },
  NONE: { on: 'bg-rose-600 text-white border-rose-600', off: 'text-rose-700 border-rose-200 bg-white', pill: 'bg-rose-50 text-rose-700 border-rose-200' },
};
// A parent's mobile as written locally: 9665… → 05….
export const localPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('966') ? `0${d.slice(3)}` : d; };
// Remedial ⇄ enrichment, and whether a student has a class marked (then they
// can only be withdrawn, not removed from the list).
export const otherType = (x) => (x === 'REMEDIAL' ? 'ENRICHMENT' : 'REMEDIAL');
// The other programmes a student can be moved to.
export const otherTypes = (x) => activeTypes().filter((y) => y !== x);

// A student's name searched in Arabic or English: Arabic letter forms,
// diacritics and Arabic digits folded; Latin case ignored. Matches every word
// typed in the Arabic or English name, or a number in the ID / class.
export const foldName = (s) => String(s || '').normalize('NFKC').toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const studentMatches = (s, q) => {
  const words = foldName(q).split(' ').filter(Boolean);
  if (!words.length) return true;
  const hay = foldName([s.name, s.nameAr, s.nameEn, s.studentId, s.id, s.className, s.grade].filter(Boolean).join(' '));
  return words.every((w) => hay.includes(w));
};
export const hasClasses = (s) => ['P', 'L', 'A', 'E', 'D', 'S'].some((k) => (s.att?.[k] || 0) > 0);
