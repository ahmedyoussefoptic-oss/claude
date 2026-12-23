// «حل غير موضح» — a resolution that only says «تم الحل» / «تم التواصل مع
// ولي الأمر» and gives no detail of what was done. Worked out from the
// text when it is shown (so old records are marked too); the same file
// lives in functions/vagueResolution.js — edit both together.

// Arabic letters folded together, marks and punctuation dropped.
const fold = (s) => String(s || '')
  .toLowerCase()
  .replace(/[ً-ٰٟـ]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

// Words that say a thing was done without saying what.
const GENERIC = new Set([
  'تم', 'تمت', 'يتم', 'تتم', 'الحل', 'حل', 'حلها', 'حلت', 'حلله', 'محلول', 'محلوله', 'انحل', 'انحلت',
  'المعالجه', 'معالجه', 'معالجتها', 'معالجته', 'علاج', 'التعامل', 'تعامل', 'الاجراء', 'اجراء', 'اللازم', 'المناسب', 'المطلوب',
  'التواصل', 'تواصل', 'تواصلنا', 'تواصلت', 'تواصله', 'الاتصال', 'اتصال', 'اتصلنا', 'اتصلت', 'مكالمه', 'المكالمه', 'الرد', 'رد', 'ردينا', 'ابلاغ', 'اخبار', 'اعلام', 'ابلغنا', 'اخبرنا',
  'مع', 'ب', 'ل', 'علي', 'على', 'من', 'في', 'الي', 'الى', 'عن', 'لدي', 'لدى', 'بخصوص', 'حول', 'بشان', 'بشأن', 'ثم', 'او', 'و', 'ان', 'قد',
  'ولي', 'الامر', 'اولياء', 'الاولياء', 'الوالد', 'والد', 'الوالده', 'والده', 'الاب', 'اب', 'الام', 'ام', 'الاهل', 'اهل', 'العميل', 'عميل', 'ولى',
  'الموضوع', 'موضوع', 'المشكله', 'مشكله', 'الشكوي', 'الشكوى', 'شكوي', 'الملاحظه', 'ملاحظه', 'البلاغ', 'بلاغ', 'الطلب', 'طلب', 'الحاله', 'حاله', 'الامر',
  'بنجاح', 'نهائيا', 'كليا', 'فعلا', 'تماما', 'كامل', 'بالكامل', 'تمام', 'انتهي', 'انتهى', 'منتهي', 'منتهيه', 'الانتهاء', 'انجاز', 'انجاز', 'الانجاز', 'منجز', 'انجزنا', 'انجزت',
  'الحمدلله', 'الحمد', 'لله', 'والحمدلله', 'شكرا', 'شكر', 'جزاكم', 'خيرا', 'تحياتي', 'عليكم', 'السلام', 'ورحمه', 'وبركاته',
  'ok', 'okay', 'done', 'solved', 'resolved', 'fixed', 'closed', 'contacted', 'contact', 'called', 'the', 'parent', 'parents', 'was', 'has', 'been', 'issue', 'problem', 'and', 'with', 'to', 'of', 'it', 'is', 'we', 'have', 'successfully', 'completed', 'complete', 'handled', 'sorted', 'thanks', 'thank', 'you',
  'لا', 'يوجد', 'شي', 'شيء', 'اي', 'هو', 'هي', 'هذا', 'هذه', 'ذلك', 'تلك', 'كل', 'جميع', 'بعد', 'قبل', 'تم.', 'ايضا', 'كذلك', 'ولله',
]);

// A word with one joining letter in front (و ف ب ل ك) or ال, tried bare first.
const isGeneric = (w) => {
  if (GENERIC.has(w)) return true;
  if (/^\d+$/.test(w)) return true;
  if (w.length > 2 && 'وفبلك'.includes(w[0]) && GENERIC.has(w.slice(1))) return true;
  if (w.length > 3 && w.startsWith('ال') && GENERIC.has(w.slice(2))) return true;
  if (w.length > 4 && 'وفبلك'.includes(w[0]) && w.slice(1).startsWith('ال') && GENERIC.has(w.slice(3))) return true;
  return false;
};

// One part of a solution: the text left after the generic words is the detail.
const partIsVague = (text) => {
  const words = fold(text).split(' ').filter(Boolean);
  if (!words.length) return true;
  return words.every(isGeneric);
};

// «• name: text» lines are how several staff's parts are joined (the name
// before the colon is not a detail).
function isVagueText(text) {
  const raw = String(text || '').trim();
  if (!raw) return false;
  const parts = raw.split('\n').map((l) => l.replace(/^\s*[•\-*]\s*[^:：\n]{1,60}[:：]\s*/, '')).filter((l) => l.trim());
  return parts.length > 0 && parts.every(partIsVague);
}

const hasList = (v) => Array.isArray(v) && v.length > 0;

// Feedback: solved/closed, a written solution that is only vague, and nothing attached (financial feedback excepted).
function isVagueComplaint(c) {
  if (!c || !['SOLVED', 'CLOSED'].includes(c.status)) return false;
  // Financial feedback (any of its categories) is left out: its solution is a payment / account matter.
  const types = [c.complaintType, ...(Array.isArray(c.extraTypes) ? c.extraTypes.map((x) => x?.type) : [])];
  if (types.includes("FINANCE")) return false;
  if (hasList(c.solutionAttachments)) return false;
  return isVagueText(c.solutionDetails);
}

// Tech ticket: solved/closed with only a vague note — logins, files, links
// or the student-accounts tool count as detail.
function isVagueTicket(tk) {
  if (!tk || !['SOLVED', 'CLOSED'].includes(tk.status)) return false;
  if (tk.credentials || tk.credentialsSentTo || tk.solvedVia === 'ACCOUNTS_TOOL') return false;
  if (hasList(tk.resolutionAttachments) || hasList(tk.resolutionLinks)) return false;
  return isVagueText(tk.resolutionNote);
}

module.exports = { isVagueText, isVagueComplaint, isVagueTicket };
