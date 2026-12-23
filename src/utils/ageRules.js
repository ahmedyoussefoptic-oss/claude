// «المراحل العمرية» — the Ministry of Education's admission ages (KG1–KG3 and
// the first primary grade), published for the electronic registration of the
// academic year 1448 هـ – 2026 م:
//
//   KG1 (المستوى الأول)   born 2022-08-25 … 2023-08-24
//   KG2 (المستوى الثاني)  born 2021-08-25 … 2022-08-24
//   KG3 (المستوى الثالث)  born 2020-08-25 … 2021-08-24
//   G1  الفئة الأولى     completed 6 years: born on 2020-08-24 or before
//   G1  الفئة الثانية    under 6 by up to 90 days: born 2020-08-25 … 2020-11-22,
//                       on condition of a full year in kindergarten
//
// The dates follow the year the school year starts (Y = 2026 for 1448): every
// boundary is Y − n. Years the Ministry has not published yet are worked out
// the same way and marked as an estimate.
export const AGE_RULE_GRADES = ['KG1', 'KG2', 'KG3', 'G1'];
const OFFICIAL = { 2026: '1448' };

// The school year a registration is for: the current one (it starts in
// August), or the next one for «تسجيل للعام الدراسي الجديد».
export function schoolYearOf(enrollFor, now = new Date()) {
  const start = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return enrollFor === 'NEXT_YEAR' ? start + 1 : start;
}
const hijriOf = (y) => OFFICIAL[y] || String(y - 578); // 2026 → 1448

// The birth-date windows of year Y, as [from, to] (YYYY-MM-DD, inclusive).
export function ageWindows(y) {
  const d = (back, md) => `${y - back}-${md}`;
  return {
    KG1: [d(4, '08-25'), d(3, '08-24')],
    KG2: [d(5, '08-25'), d(4, '08-24')],
    KG3: [d(6, '08-25'), d(5, '08-24')],
    G1: [null, d(6, '08-24')],
    G1_COND: [d(6, '08-25'), d(6, '11-22')],
  };
}
const inside = (b, [from, to]) => (!from || b >= from) && (!to || b <= to);

// What the birth date allows in year Y, and the verdict for the grade asked
// for (when it is one the Ministry sets an age for):
//   OK · CONDITIONAL (first grade, second category) · YOUNG · OLD · null
export function ageCheck(birthDate, grade, enrollFor, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(birthDate || ''))) return null;
  const year = schoolYearOf(enrollFor, now);
  const w = ageWindows(year);
  const b = birthDate;
  const fits = ['KG1', 'KG2', 'KG3'].filter((g) => inside(b, w[g]));
  if (inside(b, w.G1)) fits.push('G1');
  const condG1 = inside(b, w.G1_COND);
  const tooYoung = b > w.KG1[1];
  let verdict = null;
  if (AGE_RULE_GRADES.includes(grade)) {
    if (grade === 'G1') verdict = inside(b, w.G1) ? 'OK' : condG1 ? 'CONDITIONAL' : 'YOUNG';
    else verdict = inside(b, w[grade]) ? 'OK' : b > w[grade][1] ? 'YOUNG' : 'OLD';
  }
  return { year, hijri: hijriOf(year), official: !!OFFICIAL[year], fits, condG1, tooYoung, olderThanG1: b < `${year - 7}-08-25`, verdict, windows: w };
}
