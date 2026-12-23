// A new customer's students: the school stage (from the grade), and one
// searchable line per file (name, national ID, grade, stage, curriculum).

// KG1–KG3 → KG, G1–G6 → PRIMARY, G7–G9 → MIDDLE, G10–G12 → SECONDARY, SEN → SEN.
export function schoolStageOf(grade) {
  const g = String(grade || '').trim();
  if (!g) return 'OTHER';
  if (/^sen$/i.test(g)) return 'SEN';
  if (/^kg/i.test(g)) return 'KG';
  const n = Number((g.match(/\d+/) || [])[0]);
  return !n ? 'OTHER' : n <= 6 ? 'PRIMARY' : n <= 9 ? 'MIDDLE' : n <= 12 ? 'SECONDARY' : 'OTHER';
}
export const SCHOOL_STAGES = ['KG', 'PRIMARY', 'MIDDLE', 'SECONDARY', 'SEN', 'OTHER'];

// Text the new-customers search looks in for one student.
export function studentSearchText(s, { stageLabel, curriculumName }) {
  return [s.name, s.nationalId, s.grade, stageLabel(schoolStageOf(s.grade)), curriculumName(s.curriculum)].filter(Boolean).join(' ');
}

// Digits only (Arabic-Indic digits too), at most 15.
export const cleanNationalId = (v) => String(v || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/\D/g, '').slice(0, 15);

// Same school typed in different ways (spelling of أ/ا, ى/ي, ة/ه, diacritics, spaces, the word «مدرسة»)
// counts as one.
const schoolKey = (v) => String(v || '').toLowerCase()
  .replace(/[ً-ٰٟـ]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  .replace(/(^|\s)(مدرسه|مدارس|school)(?=\s|$)/g, ' ')
  .replace(/\s+/g, ' ').trim();

// The previous schools the new customers' students come from, most frequent first:
// [[name, students], …]. The name shown is the spelling typed most often.
export function topPreviousSchools(leads, limit = 10) {
  const groups = new Map();
  (leads || []).forEach((l) => (l.students || []).forEach((s) => {
    const raw = String(s.currentSchool || '').replace(/\s+/g, ' ').trim();
    const key = schoolKey(raw);
    if (!key) return;
    const g = groups.get(key) || { n: 0, spell: new Map() };
    g.n += 1;
    g.spell.set(raw, (g.spell.get(raw) || 0) + 1);
    groups.set(key, g);
  }));
  return [...groups.values()]
    .map((g) => [[...g.spell.entries()].sort((a, b) => b[1] - a[1])[0][0], g.n])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ar'))
    .slice(0, limit);
}

// Families and students behind a list of files. A file is one student after the
// visit (and a whole family before it), so the three are different numbers:
// { files, families (distinct parent mobiles), students }.
export function leadHeadcount(leads) {
  const list = leads || [];
  return {
    files: list.length,
    families: new Set(list.map((l) => String(l.phone || l.parentName || l.id))).size,
    students: list.reduce((a, l) => a + Math.max(1, (l.students || []).length), 0),
  };
}

// The files with a student from the previous school `name` (same grouping as topPreviousSchools).
export function leadsOfSchool(leads, name) {
  const key = schoolKey(name);
  return (leads || []).filter((l) => (l.students || []).some((s) => schoolKey(s.currentSchool) === key));
}

// New customers are counted by students: a file is one student after the visit, and a whole family
// (all its children) before it, so a file counts as the number of students in it (at least one).
export const studentCount = (list) => (list || []).reduce((a, l) => a + Math.max(1, (l.students || []).length), 0);
// countBy, weighted by students.
export const studentCountBy = (list, fn) => (list || []).reduce((m, l) => { const k = fn(l); m[k] = (m[k] || 0) + Math.max(1, (l.students || []).length); return m; }, {});

// A student's age today from the birth date (YYYY-MM-DD): whole years and months, or null.
export function ageOf(birthDate, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birthDate || ''));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let months = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - mo) - (now.getDate() < d ? 1 : 0);
  if (months < 0) return null;
  return { years: Math.floor(months / 12), months: months % 12 };
}
// «7 سنوات و3 أشهر» — t is i18next's t.
export function ageText(t, birthDate) {
  const a = ageOf(birthDate);
  if (!a) return '';
  const parts = [a.years ? t('platform.age.years', { count: a.years }) : '', a.months ? t('platform.age.months', { count: a.months }) : ''].filter(Boolean);
  return parts.length ? parts.join(t('platform.age.and')) : t('platform.age.lessMonth');
}
