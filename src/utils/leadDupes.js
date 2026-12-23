// Possible duplicate files of the same student: the same student ID, or the same
// full name (two words at least) in the same grade, in files of different
// families (another mobile). Files of one family (same mobile, or split
// siblings) never count — nor a pair someone marked «not a duplicate» (notDup).
import { familyKey } from './leadCounts';

export const normName = (s) => String(s || '').toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const normId = (v) => String(v || '').replace(/\D/g, '');
const normGrade = (g) => String(g || '').toUpperCase().replace(/\s+/g, '');

// The keys a file's students can be matched by: id:<ID> and name:<name>|<grade>.
function keysOf(l) {
  const out = [];
  (l.students || []).forEach((s) => {
    const id = normId(s.nationalId);
    if (id.length === 10) out.push({ key: `id:${id}`, by: 'ID', name: s.name || '' });
    const n = normName(s.name);
    if (n.split(' ').length >= 2) out.push({ key: `name:${n}|${normGrade(s.grade)}`, by: 'NAME', name: s.name || '' });
  });
  return out;
}

// all files → (id → [{ lead, by: 'ID' | 'NAME', name }]) for the files that have a possible duplicate.
export function dupIndex(all) {
  const byKey = new Map();
  (all || []).forEach((l) => keysOf(l).forEach((k) => { if (!byKey.has(k.key)) byKey.set(k.key, []); byKey.get(k.key).push({ l, ...k }); }));
  const out = new Map();
  const add = (a, b, by, name) => {
    if (!out.has(a.id)) out.set(a.id, []);
    const list = out.get(a.id);
    const had = list.find((x) => x.lead.id === b.id);
    if (had) { if (by === 'ID') had.by = 'ID'; return; }
    list.push({ lead: b, by, name });
  };
  const sameFamily = (a, b) => familyKey(a) === familyKey(b) || a.splitFromId === b.id || b.splitFromId === a.id
    || (a.siblings || []).some((x) => x.id === b.id) || (b.siblings || []).some((x) => x.id === a.id);
  const dismissed = (a, b) => (a.notDup || []).includes(b.id) || (b.notDup || []).includes(a.id) || a.dupOf === b.id || b.dupOf === a.id;
  byKey.forEach((rows) => {
    if (rows.length < 2) return;
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length; j++) {
        const a = rows[i].l, b = rows[j].l;
        if (a.id === b.id || sameFamily(a, b) || dismissed(a, b)) continue;
        add(a, b, rows[i].by, rows[i].name);
        add(b, a, rows[j].by, rows[j].name);
      }
    }
  });
  return out;
}

// Files (other than `exceptId`) whose students match the students being entered — for the new-file form.
export function dupFor(all, students, { exceptId = '', phone = '' } = {}) {
  const probe = { id: '__new', phone, students };
  const idx = dupIndex([probe, ...(all || []).filter((l) => l.id !== exceptId)]);
  return idx.get('__new') || [];
}
