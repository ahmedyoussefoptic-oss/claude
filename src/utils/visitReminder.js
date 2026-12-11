import { SURVEY_BRANCHES } from '../config/surveys';

// Values of the bilingual visit-reminder message, as functions/visitReminder.js
// builds them for the WhatsApp API template.
export function visitReminderValues(visit, branchName, origin) {
  const at = visit.at.toDate();
  const fmt = (locale, options) => new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Riyadh', ...options }).format(at);
  const day = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
  const [h, m] = fmt('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).split(':').map(Number);
  const timeAr = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'صباحًا' : h === 12 ? 'ظهرًا' : 'مساءً'}`;
  const branchAr = String(branchName || '').replace(/^\s*فرع\s+/, '');
  return {
    parent: visit.parentName || '', branchAr, dateAr: fmt('ar-SA-u-ca-gregory-nu-latn', day), timeAr,
    branchEn: SURVEY_BRANCHES.find((b) => b.id === visit.branch)?.en || branchAr,
    dateEn: fmt('en-US', day), timeEn: fmt('en-US', { hour: 'numeric', minute: '2-digit' }),
    link: `${origin}/visit-change/${visit.id}`,
  };
}
