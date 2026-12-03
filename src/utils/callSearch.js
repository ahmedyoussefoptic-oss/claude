// Arabic letters folded for search: no diacritics or tatweel, one alef, ya,
// ta marbuta as ha; digits as Latin.
const fold = (s) => String(s || '').toLowerCase()
  .replace(/[ً-ٰٟـ]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  .replace(/\s+/g, ' ').trim();
const digits = (s) => fold(s).replace(/\D/g, '');

// Does a call match the search? Every word in the student's names (and the
// names in its file rows); a number in the mobile (05… or 9665…) or the IDs.
export function callMatches(k, q) {
  const text = fold(q);
  if (!text) return true;
  const names = fold([k.studentName, ...(k.fileData || []).map((x) => x.name)].join(' '));
  const num = digits(q);
  if (num.length >= 3 && num.length === text.replace(/\s/g, '').length) {
    const phone = digits(k.phone);
    const local = num.startsWith('966') ? `0${num.slice(3)}` : num;
    return phone.includes(local) || phone.includes(num) || [k.studentId, ...(k.studentIds || [])].some((id) => digits(id).includes(num));
  }
  return text.split(' ').every((w) => names.includes(w));
}
