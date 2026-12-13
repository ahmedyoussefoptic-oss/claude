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
