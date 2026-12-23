// How the new customers are counted — ONE method for every page, indicator and report.
//
//   عميل (أسرة)  = one parent (told apart by the mobile number), however many children and files.
//   طالب وطالبة = one child, as written in the file's students list (a file with no students counts one).
//
// A family's file is split into one file per child after its visit (splitFromId marks the copies), so
// files are never shown as a number: only families and students. The students of the states add up
// exactly to the total; a family can appear in two states when its children are in different ones
// (one registered, one still a prospect), so the families of the states may add up to more than the total.
import { leadOpen, visitedLead, reached } from '../components/platform/leadUtils';

const digits = (v) => String(v || '')
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/\D/g, '');
// The family of a file: its parent's mobile (last 8 digits, so 05… / 9665… / 5… are one), else the file itself.
export const familyKey = (l) => { const p = digits(l.phone); return p.length >= 8 ? p.slice(-8) : `file:${l.id || l.code || ''}`; };
export const studentsIn = (l) => Math.max(1, (l.students || []).length);

// The files of each family (parent mobile), for «عدد الأبناء» and the siblings of a file.
// kids(l) = the family's children across all its files; files(l) = its files (this one included).
export function familyIndex(all) {
  const m = new Map();
  (all || []).forEach((l) => { const k = familyKey(l); if (!m.has(k)) m.set(k, []); m.get(k).push(l); });
  const files = (l) => {
    const own = m.get(familyKey(l)) || [l];
    // Files split from this one (or it from them) stay together even if a mobile was changed.
    const linked = (all || []).filter((x) => x.id !== l.id && !own.includes(x) && (x.splitFromId === l.id || l.splitFromId === x.id || (l.siblings || []).some((s) => s.id === x.id)));
    return [...own, ...linked];
  };
  return { files, kids: (l) => files(l).reduce((n, x) => n + studentsIn(x), 0) };
}

// { families, students } of a list of files.
export function headOf(list) {
  const fam = new Set();
  let students = 0;
  (list || []).forEach((l) => { fam.add(familyKey(l)); students += studentsIn(l); });
  return { families: fam.size, students };
}

export const isEnrolled = (l) => l.stage === 'ENROLLED';
export const isLost = (l) => l.stage !== 'ENROLLED' && l.sideStatus === 'LOST';
export const isUnqualified = (l) => l.stage !== 'ENROLLED' && l.sideStatus === 'UNQUALIFIED';
// Has the family ever had a visit appointment booked (or come without one)?
export const hadAppointment = (l) => reached(l, 'VISIT_BOOKED') || visitedLead(l) || !!l.visitAt;

// The states of the files (open / enrolled / lost / unqualified partition the total), each with its files and head count.
export function breakdown(all) {
  const list = all || [];
  const pick = (fn) => { const rows = list.filter(fn); return { rows, ...headOf(rows) }; };
  return {
    total: { rows: list, ...headOf(list) },
    open: pick(leadOpen),
    enrolled: pick(isEnrolled),
    lost: pick(isLost),
    unq: pick(isUnqualified),
    postponed: pick((l) => leadOpen(l) && l.sideStatus === 'POSTPONED'),
    waitlist: pick((l) => leadOpen(l) && l.sideStatus === 'WAITLIST'),
    // Students whose own file was opened after the family's visit (the family file is split per child).
    split: pick((l) => !!l.splitFromId),
    visited: pick(visitedLead),
    appointed: pick(hadAppointment),
  };
}

// The files grouped by a key, biggest first: [[key, { families, students }, rows], …].
export function groupHead(list, keyOf) {
  const m = new Map();
  (list || []).forEach((l) => { const k = keyOf(l); if (!m.has(k)) m.set(k, []); m.get(k).push(l); });
  return [...m.entries()].map(([k, rows]) => [k, headOf(rows), rows]).sort((a, b) => b[1].students - a[1].students || b[1].families - a[1].families);
}

// Why files were lost / unqualified. Lost files hold a reason code (platform.leads.loss.*); an unqualified
// file holds the free text the employee wrote, so equal texts are grouped.
export const reasonKey = (l) => String(l.sideReason || '').replace(/\s+/g, ' ').trim();

// "70 عميل (أسرة) · 100 طالب وطالبة"
export const headText = (t, h) => t('headcount.pair', { families: h.families, students: h.students });
// The line under a tile whose big number is the students: "طالب وطالبة · 70 عميل (أسرة)".
export const tileSub = (t, h) => t('headcount.tileSub', { families: h.families });

// The rows of the counting table (used by the page panel and by the reports): [{ k, label, note, families, students, rows }].
export function headcountRows(t, B, V) {
  const rows = [
    { k: 'total', label: t('headcount.rows.total'), note: t('headcount.notes.total'), ...B.total, strong: true },
    { k: 'open', label: t('headcount.rows.open'), note: t('headcount.notes.open'), ...B.open },
    { k: 'enrolled', label: t('headcount.rows.enrolled'), note: t('headcount.notes.enrolled'), ...B.enrolled },
    { k: 'lost', label: t('headcount.rows.lost'), note: t('headcount.notes.lost'), ...B.lost },
    { k: 'unq', label: t('headcount.rows.unq'), note: t('headcount.notes.unq'), ...B.unq },
  ];
  const extra = [
    { k: 'postponed', label: t('headcount.rows.postponed'), note: t('headcount.notes.postponed'), ...B.postponed },
    { k: 'waitlist', label: t('headcount.rows.waitlist'), note: t('headcount.notes.waitlist'), ...B.waitlist },
    { k: 'split', label: t('headcount.rows.split'), note: t('headcount.notes.split'), ...B.split },
    { k: 'appointed', label: t('headcount.rows.appointed'), note: t('headcount.notes.appointed'), ...B.appointed },
    ...(V ? [{ k: 'scheduled', label: t('headcount.rows.scheduled'), note: t('headcount.notes.scheduled', { n: V.visits }), ...V.scheduled }] : []),
    { k: 'visited', label: t('headcount.rows.visited'), note: t('headcount.notes.visited'), ...B.visited },
  ];
  return { main: rows, extra };
}

// The booked visits still ahead (status REQUESTED / SCHEDULED / CONFIRMED, today or later) of the files in `list`:
// `upcoming` = Map-like object leadId → its next booked visit; `visits` = every such visit (for the count of visits).
export function scheduledVisits(list, upcoming, visits) {
  const rows = (list || []).filter((l) => leadOpen(l) && upcoming?.[l.id]);
  const ids = new Set(rows.map((l) => l.id));
  const n = (visits || []).filter((v) => ids.has(v.leadId)).length;
  return { rows, visits: n || rows.length, ...headOf(rows) };
}
