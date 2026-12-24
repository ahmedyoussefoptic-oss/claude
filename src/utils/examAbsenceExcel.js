// «غياب الاختبارات النهائية» file: one row per student and subject. Columns
// are found by their header (close spellings accepted); dates may be Excel
// dates, or typed as yyyy-mm-dd / dd/mm/yyyy (Gregorian).
import { exportXlsx } from './exportXlsx';

export const EXAM_TEMPLATE_HEADER = ['رقم الهوية', 'اسم الطالب', 'الفرع', 'المنهج (أمريكي / بريطاني)', 'الصف', 'المادة', 'تاريخ الاختبار الأصلي', 'موعد إعادة الاختبار', 'جوال ولي الأمر'];

export const downloadExamTemplate = () => exportXlsx('نموذج-غياب-الاختبارات.xlsx', 'غياب الاختبارات', EXAM_TEMPLATE_HEADER, []);

// Retake before the exam's own day: «موعد إعادة الاختبار» also says «الاختبار».
const COLUMNS = [
  ['retakeDay', /إعاد|اعاد|retake|بديل|makeup|make-up/i],
  ['examDay', /الأصلي|الاصلي|تاريخ الاختبار|موعد الاختبار|exam\s*date|original/i],
  ['phone', /جوال|هاتف|mobile|phone/i],
  ['id', /هوي|سجل|إقام|اقام|national|^id$|student\s*id/i],
  ['curriculum', /منهج|curric|section/i],
  ['branch', /فرع|branch|campus/i],
  ['subject', /ماد|subject/i],
  ['grade', /صف|grade|class|شعب/i],
  ['name', /اسم|name/i],
];

const westernDigits = (v) => String(v ?? '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0));
const pad = (n) => String(n).padStart(2, '0');

function toDay(v, XLSX) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : '';
  }
  const s = westernDigits(v).trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(s);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  return s;
}

export async function readExamSheet(file) {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false });
  const hi = grid.slice(0, 10).findIndex((r) => r.some((c) => /ماد|subject/i.test(String(c))) && r.some((c) => /هوي|اسم|id|name/i.test(String(c))));
  if (hi < 0) throw new Error('لم يُعثر على صف العناوين: يجب أن يحتوي الملف على عمودي «رقم الهوية» و«المادة».');
  const cols = {};
  grid[hi].forEach((h, i) => {
    const text = String(h || '').trim();
    if (!text) return;
    const hit = COLUMNS.find(([key, re]) => cols[key] === undefined && re.test(text));
    if (hit) cols[hit[0]] = i;
  });
  if (cols.subject === undefined || cols.retakeDay === undefined) throw new Error('الملف يحتاج عمودي «المادة» و«موعد إعادة الاختبار».');
  const cell = (r, key) => (cols[key] === undefined ? '' : r[cols[key]]);
  const text = (v) => (typeof v === 'number' && Number.isInteger(v) ? String(v) : String(v ?? '').trim());
  const rows = grid.slice(hi + 1).filter((r) => r.some((c) => String(c).trim())).map((r) => ({
    id: westernDigits(text(cell(r, 'id'))).replace(/\D/g, ''),
    name: text(cell(r, 'name')), branch: text(cell(r, 'branch')), curriculum: text(cell(r, 'curriculum')), grade: text(cell(r, 'grade')),
    subject: text(cell(r, 'subject')), examDay: toDay(cell(r, 'examDay'), XLSX), retakeDay: toDay(cell(r, 'retakeDay'), XLSX), phone: westernDigits(text(cell(r, 'phone'))),
  }));
  return { rows, columns: Object.keys(cols) };
}
