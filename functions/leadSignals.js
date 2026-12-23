// How serious a new customer is about registering, read from what the staff
// (and the parent's own rating link) wrote on the file's timeline: phrases
// that point to registering (+) or away from it (−). The negative phrases are
// read first and taken out, so «غير مهتم» does not also count as «مهتم».
// Pure functions — used by leadReports.js and the mock tests.

const norm = (s) => String(s || "")
  .replace(/[\u064B-\u0652\u0640]/g, "")
  .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
  .replace(/\s+/g, " ").trim();

const LEX = [
  // [weight, phrases] — in the order they are read.
  [-2, ["غير مهتم", "غير مهتمه", "غير مهتمين", "مو مهتم", "ما هو مهتم", "ليس مهتم", "لا يرغب", "لا ترغب", "لا يرغبون", "ما يرغب", "مايرغب", "لن يسجل", "لن نسجل", "لن يتم التسجيل",
    "ما يبي", "مايبي", "ما يبغى", "مايبغى", "ما يبون", "لا يريد", "لا تريد", "لا يريدون", "رفض", "رفضت", "رافض", "غير موافق", "لم يوافق", "سجل في مدرسه اخرى", "سجلوا في مدرسه اخرى",
    "مدرسه اخرى", "مدرسه ثانيه", "اختار مدرسه", "اختاروا مدرسه", "انسحب", "الغى", "الغاء الطلب", "الغاء التسجيل", "لا ينوون", "لا ينوي", "غير جاد", "غير جادين",
    "رقم خاطئ", "الرقم خطا", "رقم غلط", "الرقم غلط", "ليس ولي الامر", "خارج المملكه", "خارج المدينه", "انتقل الى مدينه"]],
  [-1, ["غير مناسب", "غير مناسبه", "مو مناسب", "مرتفعه", "مرتفع", "غاليه", "غالي", "الرسوم عاليه", "الاسعار عاليه", "فوق الميزانيه", "الميزانيه", "ما زالوا يفكرون", "يفكرون", "يفكر", "سيفكر",
    "متردد", "مترددين", "مؤجل", "تاجيل", "لاحقا", "بعدين", "يستشير", "يشاور", "بعيد", "المسافه", "لا يوجد نقل", "مافي نقل", "لا يرد", "لم يرد", "ما رد", "مارد", "لا يجيب",
    "الجوال مغلق", "مغلق", "خارج التغطيه", "مشغول", "لم يقرر", "لم يحدد"]],
  [2, ["سيسجل", "سوف يسجل", "راح يسجل", "بيسجل", "بنسجل", "سنسجل", "يبي يسجل", "يبغى يسجل", "يبون يسجلون", "يريد التسجيل", "يرغب بالتسجيل", "يرغب في التسجيل", "يرغبون بالتسجيل",
    "قرر التسجيل", "قرروا التسجيل", "جاهز للتسجيل", "تم الاتفاق", "اتفقنا", "موافق", "موافقه", "وافق", "سيدفع", "سيسدد", "دفع الرسوم", "حول الرسوم", "تحويل الرسوم",
    "حجز مقعد", "حجز المقعد", "سيحضر الاوراق", "سيرسل الاوراق", "ارسل الاوراق", "سلم الاوراق", "احضر الاوراق", "مقتنع", "مقتنعين", "متحمس", "متحمسين",
    "اعجبته المدرسه", "اعجبتهم المدرسه", "اعجبهم", "مهتم جدا", "مهتمين جدا", "اهتمام كبير", "اهتمام عالي", "جادين", "جاد"]],
  [1, ["مهتمين", "مهتمه", "مهتم", "يرغبون", "يرغب", "ترغب", "سيزور", "سيحضرون", "سيحضر", "حجز موعد", "حجز زياره", "موعد زياره", "اكد الموعد", "اكد الحضور", "تاكيد الموعد",
    "سيتواصل", "سيرد", "طلب العرض", "طلب الرسوم", "ارسلت الرسوم", "استفسر عن الرسوم", "مناسبه", "مناسب", "ممتاز", "قريبا", "الاسبوع القادم", "بعد الراتب"]],
].map(([w, list]) => [w, list.map((p) => ({ p, re: new RegExp(`(^|[^\\u0621-\\u064A])([وف]?)${norm(p).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "g") }))]);

// The parent's answer on the visit rating link («نيّة التسجيل: …»).
const INTENT = [["YES", norm("ينوون إكمال التسجيل")], ["THINKING", norm("ما زالوا يفكرون")], ["NO", norm("لا ينوون التسجيل")]];

// One text → { score, pos: [phrases], neg: [phrases] }
function readText(raw) {
  let s = ` ${norm(raw)} `;
  let score = 0;
  const pos = [];
  const neg = [];
  for (const [w, list] of LEX) {
    for (const { p, re } of list) {
      let hit = false;
      s = s.replace(re, (m, a) => { hit = true; return `${a} ${"_".repeat(Math.max(1, m.length - a.length - 1))}`; });
      if (hit) { score += w; (w > 0 ? pos : neg).push(p); }
    }
  }
  return { score, pos, neg };
}

const TEXT_TYPES = ["NOTE", "CALL", "WHATSAPP", "VISIT", "CALLBACK", "FEEDBACK"];
const ms = (t) => (t?.toMillis ? t.toMillis() : Number(t) || 0);

// A file's timeline → { c (−5…+5), pos, neg, intent, notes }. The five newest
// comments count in full, older ones by half.
function readTimeline(acts) {
  const list = acts.filter((x) => TEXT_TYPES.includes(x.type) && String(x.text || "").trim()).sort((a, b) => ms(b.at) - ms(a.at));
  let c = 0;
  let intent = "";
  const pos = new Set();
  const neg = new Set();
  list.forEach((x, i) => {
    let text = String(x.text || "");
    if (x.type === "FEEDBACK") {
      // The rating link's entry: the intent line counts on its own; of the rest, only the parent's comment is read.
      const lines = text.split("\n");
      const il = norm(lines.find((y) => norm(y).startsWith(norm("نيّة التسجيل"))) || "");
      if (il && !intent) intent = (INTENT.find(([, p]) => il.includes(p)) || [""])[0];
      text = lines.filter((y) => norm(y).startsWith(norm("تعليق ولي الأمر"))).join(" ");
    }
    const r = readText(text);
    c += r.score * (i < 5 ? 1 : 0.5);
    r.pos.forEach((p) => pos.add(p));
    r.neg.forEach((p) => neg.add(p));
  });
  return { c: Math.max(-5, Math.min(5, Math.round(c * 2) / 2)), pos: [...pos].slice(0, 6), neg: [...neg].slice(0, 6), intent, notes: list.length };
}

module.exports = { norm, readText, readTimeline };
