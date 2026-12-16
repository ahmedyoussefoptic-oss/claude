// The public registration link (/join):
// - a family that says it visited before is found by the parent's mobile or ID number;
// - an ID / residence card photographed with the phone is read (Google Cloud Vision,
//   same Google project; the image is not stored) to fill the name and number.
// Both are open to the public, so every call is counted (joinVerify).

const HOUR = 3600e3;
const DAY = 24 * HOUR;

const latinDigits = (v) => String(v || "")
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
  .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

// Check digit of Saudi national IDs (1…) and residence cards (2…).
const idChecks = (id) => [...id].reduce((sum, c, i) => {
  const n = Number(c) * (i % 2 === 0 ? 2 : 1);
  return sum + (n > 9 ? n - 9 : n);
}, 0) % 10 === 0;

// Words printed on the cards that are never part of a name.
const AR_LABELS = new Set(["المملكة", "العربية", "السعودية", "وزارة", "الداخلية", "هوية", "الهوية", "مقيم", "بطاقة", "الأحوال", "المدنية", "الوطنية", "رخصة", "إقامة", "الإقامة", "رقم", "تاريخ", "الميلاد", "الانتهاء", "الإنتهاء", "الإصدار", "الاصدار", "الجنسية", "المهنة", "الديانة", "مكان", "صاحب", "العمل", "مديرية", "المديرية", "العامة", "للجوازات", "الجوازات", "أبشر", "سجل", "الأسرة", "جواز", "الجنس", "ذكر", "أنثى", "انثى", "الاسم", "الإسم"]);
const EN_LABELS = /\b(KINGDOM|SAUDI|ARABIA|MINISTRY|INTERIOR|NATIONAL|IDENTITY|IDENTIFICATION|CARD|RESIDENT|RESIDENCE|IQAMA|NAME|ID|NUMBER|NO|DATE|BIRTH|EXPIRY|ISSUE|PASSPORT|GENERAL|DIRECTORATE|SEX|NATIONALITY|OCCUPATION|SPONSOR|RELIGION|PLACE)\b/i;

const arabicWords = (line) => line.replace(/[^ء-يٱ\s]/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);

// { nationalId, checked, name } from the text of a card.
function parseIdText(text) {
  const lines = latinDigits(text).split(/\r?\n/).map((l) => l.replace(/[‎‏⁦-⁩]/g, "").trim()).filter(Boolean);
  const numbers = lines.flatMap((l) => (/^[\d\s-]+$/.test(l) ? l.replace(/[\s-]/g, "") : l).match(/(?<!\d)[12]\d{9}(?!\d)/g) || []);
  const nationalId = numbers.find(idChecks) || numbers[0] || "";

  let name = "";
  // «الاسم: …» on the same line or the one after it.
  lines.forEach((l, i) => {
    if (name || !/^ال[اإ]سم(\s|:|$)/.test(l)) return;
    const rest = arabicWords(l).slice(1);
    const words = rest.length >= 2 ? rest : arabicWords(lines[i + 1] || "");
    if (words.length >= 2 && !words.some((w) => AR_LABELS.has(w))) name = words.join(" ");
  });
  if (!name) {
    const candidates = lines.filter((l) => !/\d/.test(l)).map(arabicWords).filter((w) => w.length >= 2 && w.length <= 8 && !w.some((x) => AR_LABELS.has(x)));
    name = candidates.reduce((best, w) => (w.length > best.length ? w : best), []).join(" ");
  }
  if (!name) {
    name = lines.find((l) => /^[A-Za-z][A-Za-z ,.'-]+$/.test(l) && l.split(/[\s,]+/).filter(Boolean).length >= 2 && !EN_LABELS.test(l)) || "";
    name = name.replace(/,/g, " ").replace(/\s+/g, " ").trim();
  }
  return { nationalId, checked: !!nationalId && idChecks(nationalId), name: name.slice(0, 80) };
}

module.exports = ({ db, Timestamp, HttpsError, onCall, str, normalizeDigits, toIntlNumber, riyadhDay, getToken }) => {
  const isMobile = (p) => /^9665\d{8}$/.test(p);

  async function throttle(bucket, max, window = HOUR) {
    const ref = db.collection("joinVerify").doc(bucket);
    const ok = await db.runTransaction(async (tx) => {
      const d = (await tx.get(ref)).data();
      const fresh = !!d && Date.now() - d.since.toMillis() < window;
      const n = fresh ? d.n : 0;
      if (n >= max) return false;
      tx.set(ref, { n: n + 1, since: fresh ? d.since : Timestamp.now() });
      return true;
    });
    if (!ok) throw new HttpsError("resource-exhausted", "محاولات كثيرة، أكمل البيانات يدوياً أو حاول لاحقاً.");
  }
  // The address added by Google's front end is the last one (earlier entries can be typed by the caller).
  const ipOf = (request) => String(request.rawRequest?.headers?.["x-forwarded-for"] || request.rawRequest?.ip || "?").split(",").pop().trim().replace(/[^0-9a-fA-F.:]/g, "") || "x";

  // The files of a family, by mobile (main or second) or by the parent's ID number:
  // { leads, students: [{ ref, lead, student }] } or null.
  async function findFamily(keyRaw) {
    const digits = normalizeDigits(str(keyRaw, 30)).replace(/\D/g, "");
    const intl = toIntlNumber(digits);
    const found = new Map();
    const run = async (field, op, value) => (await db.collection("leads").where(field, op, value).get()).docs.forEach((d) => found.set(d.id, d));
    if (isMobile(intl)) {
      await Promise.all([run("phone", "in", [intl, `0${intl.slice(3)}`]), run("altPhone", "in", [intl, `0${intl.slice(3)}`])]);
    } else if (/^[12]\d{9}$/.test(digits)) {
      await run("parentNationalId", "==", digits);
      // The other children's files of the same family.
      for (const phone of [...new Set([...found.values()].map((d) => d.data().phone).filter(isMobile))].slice(0, 3)) await run("phone", "==", phone);
    } else throw new HttpsError("invalid-argument", "أدخل رقم الجوال (05xxxxxxxx) أو رقم هوية ولي الأمر (10 أرقام).");
    if (!found.size) return null;
    const lost = (d) => (["LOST", "UNQUALIFIED"].includes(d.data().sideStatus) ? 1 : 0);
    const leads = [...found.values()].sort((a, b) => lost(a) - lost(b) || (b.data().updatedAt?.toMillis?.() || 0) - (a.data().updatedAt?.toMillis?.() || 0)).slice(0, 10);
    const seen = new Set();
    const students = [];
    leads.forEach((lead) => (lead.data().students || []).forEach((student, i) => {
      const key = student.nationalId || `${student.name}|${student.grade}`;
      if ((!student.name && !student.grade) || seen.has(key)) return;
      seen.add(key);
      students.push({ ref: `${lead.id}:${i}`, lead, student });
    }));
    return { leads, students };
  }

  // Only what the parent needs to recognise the file: no phone, address, birth date or full ID.
  const joinReturningLookup = onCall(async (request) => {
    await throttle(`lookup_${ipOf(request)}`, 20);
    await throttle(`lookupDay_${riyadhDay()}`, 800, DAY);
    const family = await findFamily(request.data?.key);
    if (!family) return { found: false };
    const done = await db.collection("leadVisits").where("leadId", "in", family.leads.map((l) => l.id)).where("status", "==", "ATTENDED").get();
    const last = done.docs.map((d) => d.data().dayKey || "").sort().pop() || "";
    return {
      found: true,
      parentName: family.leads[0].data().parentName || "",
      lastVisitDay: last,
      students: family.students.map(({ ref, student }) => ({ ref, name: student.name || "", grade: student.grade || "", idTail: String(student.nationalId || "").slice(-3) })),
    };
  });

  const scanIdCard = onCall(async (request) => {
    const image = String(request.data?.image || "");
    if (!image || image.length > 4e6 || !/^[A-Za-z0-9+/]+=*$/.test(image)) throw new HttpsError("invalid-argument", "تعذرت قراءة الصورة، التقطها مرة أخرى.");
    await throttle(`scan_${ipOf(request)}`, 30);
    await throttle(`scanDay_${riyadhDay()}`, 500, DAY);
    let text = "";
    try {
      const res = await fetch("https://vision.googleapis.com/v1/images:annotate", {
        method: "POST",
        headers: { Authorization: `Bearer ${await getToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ requests: [{ image: { content: image }, features: [{ type: "DOCUMENT_TEXT_DETECTION" }], imageContext: { languageHints: ["ar", "en"] } }] }),
        signal: AbortSignal.timeout(20000),
      });
      const body = await res.json().catch(() => ({}));
      const error = body.error || body.responses?.[0]?.error;
      if (!res.ok || error) throw new Error(`Vision ${res.status}: ${error?.message || ""}`);
      text = body.responses?.[0]?.fullTextAnnotation?.text || "";
    } catch (err) {
      console.error("scanIdCard", err.message);
      throw new HttpsError("unavailable", "خدمة قراءة البطاقة غير متاحة الآن، أدخل البيانات يدوياً.");
    }
    const card = parseIdText(text);
    if (!card.name && !card.nationalId) throw new HttpsError("not-found", "لم تظهر البيانات في الصورة. صوّر البطاقة كاملة في إضاءة جيدة دون انعكاس.");
    return card;
  });

  return { exports: { joinReturningLookup, scanIdCard }, findFamily };
};
module.exports.parseIdText = parseIdText;
module.exports.idChecks = idChecks;
