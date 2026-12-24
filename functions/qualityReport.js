// «تقرير جودة الاستجابة لملاحظات أولياء الأمور» — every Thursday at 15:00,
// one report for all branches (summary, branch comparison, shared problems and
// urgent points, then every branch in full), built the way the owner's
// sample report was (survey-design-preview/response-quality-report-method.md):
//   - records: the branch's feedback (COM) and tech tickets (IT) created
//     Thursday → Wednesday (the 7 days before the report), against the week before
//   - each record judged on its text: حُلّت / جزئي / لم تُحل (a promise or a
//     formality) / بلا رد. Finance feedback is not judged (counted solved).
//     The judgement, its short reason, an angry/escalation tone, a safety flag
//     and a problem theme come from Claude (the key the assistant uses,
//     secureConfig/anthropic), cached per record in qualityVerdicts/{id} with a
//     hash of the texts so a record is judged again only when it changes.
//     Without a key the vague-text rules (vagueResolution.js) stand in.
//   - quality index = (solved × 100 + partial × 50) ÷ records
//   - sections: summary, comparison, last week's follow-up, escalation risks,
//     distribution, reply analysis, reopened, finance, tech support, visits,
//     survey, lost & found, patterns, template replies, grades, follow-up points
// Sent on WhatsApp (template «qualityReport», 5 body texts: «جميع الفروع», period,
// quality index, records with best/weakest branch, link) to the system accounts
// picked in settings (settings/qualityReport { enabled, recipients: [uid], lastRun }).
//   qualityReports/{token}   one report as sent (60 days)
//   qualityWeeks/{branch|ALL_from} the week's headline figures (for next week's comparison)
//   qualityVerdicts/{kind_id} the cached judgement of one record
// Read and written only here (firestore.rules deny them). Functions:
// qualityReportPrep (Thursday 14:00, judges the week's records ahead),
// qualityReportRun (Thursday 15:00) and qualityReport (open by link; preview /
// send now for admins).

const { isVagueText } = require("./vagueResolution");

const TZ = 3 * 3600e3;
const KEEP_DAYS = 60;
const BATCH = 20;
const PARALLEL = 4;
const RESOLVED = ["SOLVED", "CLOSED"];
const LF_OPEN = ["UNCLAIMED", "SEARCHING", "MATCHED"];
const LF_STATUS_AR = { UNCLAIMED: "بانتظار تأكيد الاستلام", SEARCHING: "جاري البحث عن الغرض", MATCHED: "تم العثور على الغرض", RETURNED: "تم التسليم", CLOSED: "مغلقة" };
// Lost & found categories as in src/config/lostFound.js (the itemCategories collection overrides them).
const ITEM_CATS_AR = { CLOTHING: "ملابس", ELECTRONICS: "إلكترونيات", BOOKS_STATIONERY: "كتب وأدوات مدرسية", ACCESSORIES: "إكسسوارات", BAGS: "حقائب", MONEY_VALUABLES: "نقود ومقتنيات ثمينة", OTHER: "أخرى" };
const TECH_PROBLEM_AR = { WRONG_USERNAME: "اسم مستخدم غير صحيح", FORGOT_PASSWORD: "رمز سري منسي", ACCOUNT_SUSPENDED: "حساب موقوف", ACCOUNT_NOT_CREATED: "لم يُنشأ الحساب" };
const DAY_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const MONTH_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const VERDICTS = ["SOLVED", "PARTIAL", "NOT", "NONE"];

const AI_SYSTEM = `أنت محلل جودة في إدارة التواصل وعلاقات العملاء بمدارس عالمية في السعودية. تقرأ ملاحظة ولي الأمر (أو بلاغه التقني) والرد المسجَّل عليها في النظام، وتحكم: هل حلّ الرد المشكلة فعلاً؟

الأحكام:
- SOLVED «حُلّت المشكلة»: أجاب الرد أو نفّذ المطلوب أو ذكر نتيجة واضحة (مثل تأكيد تسجيل العذر، تصحيح الغياب، تفعيل الحساب، إرسال بيانات الدخول، خطوات واضحة مكتملة). الاستفسار الذي أُجيب عنه بمعلومة صحيحة كافية يُعدّ محلولاً.
- PARTIAL «حل جزئي»: فسّر السبب، أو أحال إلى جهة، أو وجّه، دون خطوة منفّذة أو نتيجة مؤكدة.
- NOT «لم تُحل»: اقتصر على وعد أو إفادة شكلية مثل «سيتم التواصل»، «تم التواصل»، «تم إبلاغ المسؤول»، «جاري المتابعة»، «تم الحل» دون ذكر ما تم.

لكل سجل أعد:
- verdict: واحد من SOLVED / PARTIAL / NOT.
- reason: سبب الحكم بالعربية في 4–10 كلمات، يقتبس عبارة الرد المختصرة عند الوعد (مثل: «"تم التواصل" فقط دون إجراء أو نتيجة»، «إحالة لإدارة الفرع دون سبب الإيقاف»، «تأكيد تسجيل العذر»).
- angry: true إذا كان في نص ولي الأمر نبرة غضب واضحة أو تهديد بالتصعيد (للوزارة أو الإدارة العليا أو سحب الطالب أو الشكوى الرسمية)، وإلا false.
- safety: true إذا كانت الملاحظة عن سلامة الطالب أو سلوك مؤذٍ (تنمّر، إيذاء، صراخ معلم، تحرش، إصابة، تصرف موظف مسيء)، وإلا false.
- theme: عنوان موضوعي قصير (2–5 كلمات) لنوع المشكلة، بصياغة عامة تتكرر بين السجلات المتشابهة حتى تُجمع معاً، مثل: «إغلاق كلاسيرا وتعذر الدخول»، «تبليغات الغياب والأعذار»، «رسائل غياب خاطئة»، «حصص التقوية والبرامج الإثرائية»، «النقل والحافلات»، «الزي المدرسي»، «الدرجات والتقارير»، «التواصل مع المعلمين»، «السلامة والسلوك»، «الرسوم والأقساط». استعمل نفس العنوان حرفياً للسجلات المتشابهة.
- reopen: لسجل أعاد ولي الأمر فتحه فقط (فيه reopenReason): ADDRESSED إذا عالج الرد اللاحق سبب إعادة الفتح، NOT_ADDRESSED إذا لم يعالجه، UNCLEAR إذا لم يتضح. لغيره: NA.
- required: ما المطلوب عملياً لإكمال الحل في 5–15 كلمة (فارغ "" إذا حُلّت).

احكم على النص المسجَّل فقط، بلا افتراضات. لا تذكر أسماء أو أرقاماً شخصية في reason أو required.`;

const AI_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          verdict: { type: "string", enum: ["SOLVED", "PARTIAL", "NOT"] },
          reason: { type: "string" },
          angry: { type: "boolean" },
          safety: { type: "boolean" },
          theme: { type: "string" },
          reopen: { type: "string", enum: ["ADDRESSED", "NOT_ADDRESSED", "UNCLEAR", "NA"] },
          required: { type: "string" },
        },
        required: ["id", "verdict", "reason", "angry", "safety", "theme", "reopen", "required"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

const SUMMARY_SYSTEM = `أنت محلل جودة في إدارة التواصل وعلاقات العملاء بمدارس عالمية. تصلك أكثر مشكلات أولياء الأمور تكراراً في فرع خلال أسبوع، مع عدد كل منها ونسبة الحل الفعلي وأمثلة من الموضوعات والردود. اكتب بالعربية الفصحى المختصرة:
- لكل موضوع: note جملة أو جملتان تصف ما يتكرر والتوصية العملية (بلا أسماء طلاب)، و deadline: TUE إذا كان الحل الفعلي منخفضاً أو فيه سلامة، وإلا THU.
- template: لأكثر الموضوعات التي لم تُحل فعلاً (حتى 4 موضوعات) رداً نموذجياً «يحل فعلاً» يبدأ بـ «عزيزي ولي الأمر،» ويذكر السبب والإجراء والنتيجة والموعد وقناة التواصل، بحقول تُكمل بين أقواس مربعة مثل [الاسم] [التاريخ] [___]. لغير ذلك "".
أعد الموضوعات بنفس عناوينها حرفياً.`;

const SUMMARY_SCHEMA = {
  type: "object",
  properties: {
    themes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          theme: { type: "string" },
          note: { type: "string" },
          deadline: { type: "string", enum: ["TUE", "THU"] },
          template: { type: "string" },
        },
        required: ["theme", "note", "deadline", "template"],
        additionalProperties: false,
      },
    },
  },
  required: ["themes"],
  additionalProperties: false,
};

module.exports = function qualityReportModule(d) {
  const {
    db, Timestamp, HttpsError, onCall, onSchedule, crypto, taqnyatSend, waParam, toIntlNumber,
    WA_API_ENABLED, WA_SECRETS = [], PUBLIC_APP_URL, riyadhDay, aiClient, AI_MODEL,
  } = d;
  const out = {};
  const ms = (t) => (t?.toMillis ? t.toMillis() : typeof t === "number" ? t : 0);
  const plusDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
  const startMs = (day) => Date.parse(`${day}T00:00:00Z`) - TZ;
  const dayOf = (t) => (ms(t) ? new Date(ms(t) + TZ).toISOString().slice(0, 10) : "");
  const ageDays = (t, day) => (ms(t) ? Math.max(0, Math.floor((startMs(day) - ms(t)) / 86400e3)) : 0);
  const token = () => Array.from(crypto.randomBytes(24), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  const cleanPhone = (p) => toIntlNumber(p) || "";
  const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0);
  const cut = (s, n) => { const x = String(s || "").replace(/\s+/g, " ").trim(); return x.length > n ? `${x.slice(0, n)}…` : x; };
  const dayName = (day) => DAY_AR[new Date(`${day}T12:00:00Z`).getUTCDay()];
  const dateAr = (day) => { const x = new Date(`${day}T12:00:00Z`); return `${x.getUTCDate()} ${MONTH_AR[x.getUTCMonth()]}`; };
  const shortDate = (day) => { const x = new Date(`${day}T12:00:00Z`); return `${x.getUTCDate()}/${x.getUTCMonth() + 1}`; };
  const hash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 16);

  // --- Records --------------------------------------------------------------
  // One shape for feedback and tech tickets.
  function fromComplaint(x, typeNames) {
    const c = x.data();
    const types = [c.complaintType, ...(Array.isArray(c.extraTypes) ? c.extraTypes.map((e) => e?.type) : [])];
    return {
      kind: "C", docId: x.id, ref: x.ref, number: c.complaintId || x.id, branch: c.branch || "",
      student: c.studentName || "", studentId: c.studentId || "", stage: c.stage || "", cls: c.grade || "",
      cat: typeNames.get(c.complaintType) || c.complaintType || "أخرى", sub: c.subType || "أخرى",
      finance: types.includes("FINANCE"), subject: c.subject || "", details: c.details || "",
      reply: String(c.solutionDetails || "").trim(), attachments: Array.isArray(c.solutionAttachments) && c.solutionAttachments.length > 0,
      status: c.status || "", createdAt: ms(c.createdAt), solvedAt: ms(c.solvedAt),
      reopened: c.reopened === true || (c.reopenCount || 0) > 0, parentFeedback: c.parentFeedback || "",
      rating: typeof c.satisfactionRate === "number" ? c.satisfactionRate : null, ratings: c.satisfactionDetails || null,
      visit: c.viaVisitQr === true, visitStatus: c.visitStatus || "", solver: "",
    };
  }
  function fromTicket(x) {
    const k = x.data();
    const viaTool = k.solvedVia === "ACCOUNTS_TOOL" || k.source === "ACCOUNTS_TOOL" || !!k.credentials || !!k.credentialsSentTo;
    const parts = [String(k.resolutionNote || "").trim(), viaTool ? "أُرسلت بيانات الدخول للطالب (اسم المستخدم وكلمة المرور)" : "", (k.resolutionLinks || []).length ? "أُرسل رابط للحل" : ""].filter(Boolean);
    return {
      kind: "T", docId: x.id, ref: x.ref, number: k.ticketId || x.id, branch: k.branch || "",
      student: k.studentName || "", studentId: k.nationalId || "", stage: k.stage || "", cls: k.grade || "",
      cat: "الدعم الفني", sub: TECH_PROBLEM_AR[k.problemType] || "الدعم الفني", finance: false,
      subject: TECH_PROBLEM_AR[k.problemType] || "بلاغ تقني", details: k.details || "",
      reply: parts.join(" — "), attachments: (k.resolutionAttachments || []).length > 0,
      status: k.status || "", createdAt: ms(k.createdAt), solvedAt: ms(k.solvedAt),
      reopened: k.reopened === true || (k.reopenCount || 0) > 0, parentFeedback: k.parentFeedback || "",
      rating: typeof k.satisfactionRate === "number" ? k.satisfactionRate : null, ratings: k.satisfactionDetails || null,
      visit: false, visitStatus: "", solver: k.solvedByName || (k.assignedToNames || [])[0] || "", firstReplyAt: ms(k.solvedAt),
    };
  }
  const declared = (r) => RESOLVED.includes(r.status);

  // Feedback: who wrote the solution and why the parent reopened it (activity log).
  async function enrich(list) {
    const need = list.filter((r) => r.kind === "C" && (r.reply || r.reopened));
    for (let i = 0; i < need.length; i += 40) {
      const part = need.slice(i, i + 40);
      const logs = await Promise.all(part.map((r) => r.ref.collection("activityLog").where("action", "in", ["SOLUTION_ADDED", "PARTIAL_SOLUTION_ADDED", "VISIT_MET", "COMPLAINT_REOPENED"]).get().catch(() => null)));
      part.forEach((r, j) => {
        const docs = (logs[j]?.docs || []).map((x) => x.data()).sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
        const solved = docs.filter((x) => x.action !== "COMPLAINT_REOPENED");
        if (solved.length) {
          r.solver = solved[solved.length - 1].actorName || "";
          if (!r.solvedAt) r.solvedAt = ms(solved[0].createdAt);
          r.firstReplyAt = ms(solved[0].createdAt);
        }
        const re = docs.filter((x) => x.action === "COMPLAINT_REOPENED");
        if (re.length) r.reopenReason = String(re[re.length - 1].metadata?.reason || r.parentFeedback || "").trim();
      });
    }
    list.forEach((r) => { if (r.kind === "T" && r.reopened) r.reopenReason = r.reopenReason || r.parentFeedback || ""; });
  }

  // --- Judgement ------------------------------------------------------------
  const textKey = (r) => hash([r.subject, r.details, r.reply, r.reopenReason || "", declared(r) ? 1 : 0].join("|"));
  function ruleVerdict(r) {
    if (r.finance) return { verdict: "SOLVED", reason: "ملاحظة مالية — لا تُقيَّم بنص الرد", angry: false, safety: false, theme: "الرسوم والأقساط", reopen: "NA", required: "", rule: true };
    if (!r.reply && !r.attachments) return { verdict: "NONE", reason: "لا يوجد رد مسجَّل", angry: false, safety: false, theme: "", reopen: r.reopened ? "NOT_ADDRESSED" : "NA", required: "استكمال الرد وإبلاغ ولي الأمر بالنتيجة", rule: true };
    return null;
  }
  async function judge(list) {
    const ids = list.map((r) => `${r.kind}_${r.docId}`);
    const cached = new Map();
    for (let i = 0; i < ids.length; i += 300) {
      const snaps = await db.getAll(...ids.slice(i, i + 300).map((id) => db.collection("qualityVerdicts").doc(id)));
      snaps.forEach((x) => { if (x.exists) cached.set(x.id, x.data()); });
    }
    const todo = [];
    for (const r of list) {
      const rule = ruleVerdict(r);
      if (rule) { r.v = rule; continue; }
      const c = cached.get(`${r.kind}_${r.docId}`);
      if (c && c.hash === textKey(r)) { r.v = c; continue; }
      todo.push(r);
    }
    let client = null;
    let aiUsed = 0;
    let aiFailed = 0;
    if (todo.length) client = await aiClient().catch(() => null);
    const batches = [];
    for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
    const runBatch = async (batch) => {
      const input = batch.map((r) => ({
        id: `${r.kind}_${r.docId}`, category: `${r.cat} — ${r.sub}`, status: declared(r) ? "مغلقة في النظام" : "مفتوحة",
        subject: cut(r.subject, 200), parentText: cut(r.details, 900), reply: cut(r.reply, 900),
        ...(r.reopened ? { reopenReason: cut(r.reopenReason, 500) || "دون تعليق" } : {}),
      }));
      try {
        const res = await client.messages.create({
          model: AI_MODEL, max_tokens: 16000, system: AI_SYSTEM,
          output_config: { effort: "low", format: { type: "json_schema", schema: AI_SCHEMA } },
          messages: [{ role: "user", content: `السجلات (JSON):\n${JSON.stringify(input)}` }],
        });
        if (res.stop_reason !== "end_turn") throw new Error(`stop: ${res.stop_reason}`);
        const text = (res.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
        const got = new Map((JSON.parse(text).items || []).map((x) => [x.id, x]));
        const writes = db.batch();
        for (const r of batch) {
          const x = got.get(`${r.kind}_${r.docId}`);
          if (!x) { aiFailed++; continue; }
          r.v = { verdict: x.verdict, reason: cut(x.reason, 120), angry: !!x.angry, safety: !!x.safety, theme: cut(x.theme, 60), reopen: r.reopened ? x.reopen : "NA", required: cut(x.required, 160) };
          writes.set(db.collection("qualityVerdicts").doc(`${r.kind}_${r.docId}`), { ...r.v, hash: textKey(r), at: Timestamp.now() });
          aiUsed++;
        }
        await writes.commit();
      } catch (err) {
        aiFailed += batch.length;
        console.error("quality judge", String(err.message || err).slice(0, 300));
      }
    };
    if (client) {
      for (let i = 0; i < batches.length; i += PARALLEL) await Promise.all(batches.slice(i, i + PARALLEL).map(runBatch));
    }
    // Not judged (no key, or the call failed): the vague-text rule.
    for (const r of list) {
      if (r.v) continue;
      const vague = isVagueText(r.reply) && !r.attachments;
      r.v = { verdict: vague ? "NOT" : "PARTIAL", reason: vague ? "إفادة شكلية دون ذكر ما تم" : "تقدير آلي — لم يُراجع نصياً", angry: false, safety: false, theme: r.cat, reopen: r.reopened ? "UNCLEAR" : "NA", required: vague ? "توضيح الإجراء المنفذ ونتيجته لولي الأمر" : "", rule: true };
    }
    return { aiUsed, aiFailed, aiOff: todo.length > 0 && !client };
  }

  // --- Figures --------------------------------------------------------------
  function counts(list) {
    const n = list.length;
    const c = { SOLVED: 0, PARTIAL: 0, NOT: 0, NONE: 0 };
    list.forEach((r) => { c[r.v.verdict]++; });
    const closed = list.filter(declared);
    return {
      n, ...c,
      index: n ? Math.round((c.SOLVED * 100 + c.PARTIAL * 50) / n) : null,
      declaredPct: pct(closed.length, n), declared: closed.length,
      actualPct: pct(c.SOLVED, n), notPct: pct(c.NOT, n), nonePct: pct(c.NONE, n), partialPct: pct(c.PARTIAL, n),
      closedNotFull: closed.filter((r) => r.v.verdict !== "SOLVED").length,
    };
  }
  const groupBy = (list, key) => {
    const m = new Map();
    list.forEach((r) => { const k = key(r) || "—"; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  };
  const gradeOf = (r) => {
    const s = String(r.stage || "").toUpperCase();
    let m = /^G(\d{1,2})$/.exec(s);
    if (m) return `G${Number(m[1])}`;
    if (/^KG/.test(s)) return s;
    m = /^(\d{1,2})\s*[-–]/.exec(String(r.cls || ""));
    return m ? `G${Number(m[1])}` : "";
  };
  const stageOf = (g) => { if (/^KG/.test(g)) return "KG"; const n = Number(g.slice(1)); return !n ? "" : n <= 6 ? "PRI" : n <= 9 ? "MID" : "SEC"; };
  const rowOf = (r, day, extra = {}) => ({
    number: r.number, student: r.student, cls: r.cls, subject: cut(r.subject || r.details, 70), verdict: r.v.verdict,
    reason: r.v.reason, solver: r.solver || "", age: ageDays(r.createdAt, day), repeat: r.repeat || null, ...extra,
  });

  // One branch's report. `list`/`prev` are its records this week / last week.
  async function branchReport(b, ctx) {
    const { day, from, prevFrom, list, prev, visits, lost, lastWeek } = ctx;
    const sum = counts(list);
    const fin = list.filter((r) => r.finance);
    const tech = list.filter((r) => r.kind === "T");
    const general = list.filter((r) => !r.finance && r.kind === "C");
    const closedC = list.filter((r) => r.kind === "C" && declared(r));
    const rated = list.filter((r) => r.kind === "C" && r.rating != null);
    const reopened = list.filter((r) => r.reopened);
    const visitMet = visits.filter((v) => v.visitStatus === "MET").length;
    const lostReturned = lost.filter((x) => x.status === "RETURNED").length;

    // ⟲ repeats: the same student, or the same text, twice in the week.
    const byStudent = groupBy(list.filter((r) => r.studentId || r.student), (r) => r.studentId || r.student);
    byStudent.forEach(([, rs]) => { if (rs.length > 1) rs.forEach((r) => { r.repeat = { others: rs.filter((x) => x !== r).map((x) => x.number) }; r.studentCount = rs.length; }); });
    groupBy(list.filter((r) => r.details.length > 15), (r) => r.details.trim()).forEach(([, rs]) => { if (rs.length > 1) rs.forEach((r) => { if (!r.repeat) r.repeat = { others: rs.filter((x) => x !== r).map((x) => x.number), sameText: true }; }); });
    const repeats = list.filter((r) => r.repeat);

    // Speed vs quality: replies within an hour.
    const fast = list.filter((r) => !r.finance && r.firstReplyAt && r.firstReplyAt - r.createdAt <= 3600e3 && r.v.verdict !== "NONE");
    const fastNoReply = list.filter((r) => r.v.verdict === "NONE" && ageDays(r.createdAt, day) >= 1).length;

    // Last week's follow-up (their state now).
    const prevSum = counts(prev);
    const backlog = prev.filter((r) => r.v.verdict !== "SOLVED" && !r.finance).sort((a, b2) => a.createdAt - b2.createdAt);

    // Escalation risks.
    const risks = list.map((r) => {
      const why = [];
      if (r.v.angry) why.push("نبرة غضب أو تهديد بالتصعيد في نص الملاحظة");
      if (r.reopened) why.push("أعاد ولي الأمر فتحها");
      if ((r.studentCount || 0) >= 3) why.push(`${r.studentCount} تذاكر للطالب نفسه هذا الأسبوع`);
      if (why.length && r.repeat && !r.repeat.sameText) why.push("مشكلة مكررة");
      return why.length ? { r, why } : null;
    }).filter(Boolean);

    // Per-category reply analysis.
    const catRows = groupBy(list, (r) => r.cat).map(([cat, rs]) => { const c = counts(rs); return { cat, ...c }; });
    const judgedCats = catRows.filter((x) => x.n >= 2);
    const strong = [...judgedCats].sort((a, b2) => b2.actualPct - a.actualPct).slice(0, 2);
    const weak = [...judgedCats].sort((a, b2) => a.actualPct - b2.actualPct).slice(0, 2).filter((x) => !strong.includes(x));
    const needReply = general.filter((r) => r.v.verdict !== "SOLVED").sort((a, b2) => VERDICTS.indexOf(b2.v.verdict) - VERDICTS.indexOf(a.v.verdict) || a.createdAt - b2.createdAt);
    const techNeed = tech.filter((r) => r.v.verdict !== "SOLVED").sort((a, b2) => VERDICTS.indexOf(b2.v.verdict) - VERDICTS.indexOf(a.v.verdict) || a.createdAt - b2.createdAt);

    // Themes → patterns (+ AI notes and template replies).
    const themeRows = groupBy(list.filter((r) => !r.finance && r.v.theme), (r) => r.v.theme).filter(([, rs]) => rs.length >= 2).slice(0, 6)
      .map(([theme, rs]) => ({ theme, n: rs.length, pct: pct(rs.length, list.length), actualPct: pct(rs.filter((r) => r.v.verdict === "SOLVED").length, rs.length), notPct: pct(rs.filter((r) => r.v.verdict !== "SOLVED").length, rs.length), safety: rs.some((r) => r.v.safety), samples: rs.slice(0, 5) }));
    let notes = new Map();
    if (themeRows.length && ctx.client) {
      try {
        const res = await ctx.client.messages.create({
          model: AI_MODEL, max_tokens: 16000, system: SUMMARY_SYSTEM,
          output_config: { effort: "low", format: { type: "json_schema", schema: SUMMARY_SCHEMA } },
          messages: [{ role: "user", content: JSON.stringify(themeRows.map((t) => ({ theme: t.theme, count: t.n, actualSolvedPct: t.actualPct, examples: t.samples.map((r) => ({ subject: cut(r.subject, 120), parent: cut(r.details, 250), reply: cut(r.reply, 200), verdict: r.v.verdict })) }))) }],
        });
        if (res.stop_reason === "end_turn") {
          const text = (res.content || []).filter((x) => x.type === "text").map((x) => x.text).join("");
          notes = new Map((JSON.parse(text).themes || []).map((x) => [x.theme, x]));
        }
      } catch (err) { console.error("quality summary", String(err.message || err).slice(0, 300)); }
    }
    const due = { SUN: plusDays(day, 3), TUE: plusDays(day, 5), THU: plusDays(day, 7) };
    const dueLabel = (k) => `${dayName(due[k])} ${shortDate(due[k])}`;
    const patterns = themeRows.map((t) => {
      const n = notes.get(t.theme);
      const k = n?.deadline || (t.safety || t.actualPct < 50 ? "TUE" : "THU");
      return { title: t.theme, n: t.n, pct: t.pct, badge: t.safety ? `${t.notPct}% دون إجراء موثق` : `الحل الفعلي ${t.actualPct}%`, note: n?.note || (t.safety ? "تحتاج إجراءً موثقاً ونتيجة تُبلغ لولي الأمر، لا «تم التواصل» فقط." : `${t.notPct}% من سجلات هذا الموضوع لم تُحل فعلاً.`), due: dueLabel(k) };
    });
    if (repeats.length) patterns.push({ title: "مشكلات مكررة (الطالب نفسه أو النص نفسه)", n: repeats.length, pct: pct(repeats.length, list.length), badge: `الحل الفعلي ${pct(repeats.filter((r) => r.v.verdict === "SOLVED").length, repeats.length)}%`, note: "تكرار التذكرة لنفس الطالب أو بنفس النص يعني غالباً أن الرد الأول لم يحل المشكلة؛ يُنصح بدمج التذاكر المكررة ومتابعتها حتى الحل. انظر علامة ⟲ في الجداول.", due: dueLabel("THU") });
    if (sum.NOT) patterns.push({ title: "مؤشرات تشغيلية", badge: `وعدية ${sum.notPct}%`, note: `${sum.notPct}% من السجلات (${sum.NOT}) أُغلقت أو رُد عليها بصيغة وعدية أو شكلية.` });
    const templates = themeRows.map((t) => ({ t, n: notes.get(t.theme) })).filter((x) => x.n?.template).slice(0, 4)
      .map(({ t, n }) => ({ title: t.theme, n: t.n, pct: t.pct, notPct: t.notPct, text: n.template }));

    // Grades.
    const grades = groupBy(list.filter((r) => gradeOf(r)), gradeOf).map(([g, rs]) => ({ g, n: rs.length, pct: pct(rs.length, list.length), actualPct: pct(rs.filter((r) => r.v.verdict === "SOLVED").length, rs.length) }))
      .sort((a, b2) => (a.g.startsWith("KG") ? -100 : Number(a.g.slice(1))) - (b2.g.startsWith("KG") ? -100 : Number(b2.g.slice(1))));
    const stages = { KG: 0, PRI: 0, MID: 0, SEC: 0 };
    list.forEach((r) => { const s = stageOf(gradeOf(r)); if (s) stages[s]++; });
    const classes = groupBy(list.filter((r) => r.cls), (r) => r.cls).slice(0, 6).map(([c, rs]) => ({ c, n: rs.length }));
    const weakGrades = grades.filter((g) => g.n >= 3).sort((a, b2) => a.actualPct - b2.actualPct).slice(0, 2);

    // Follow-up points.
    const points = [];
    const urgent = list.filter((r) => r.v.verdict === "NONE" && ageDays(r.createdAt, day) >= 3);
    urgent.forEach((r) => points.push({ p: "URGENT", rec: rowOf(r, day), need: `بلا رد منذ ${dayName(dayOf(r.createdAt))} ${dateAr(dayOf(r.createdAt))}؛ استكمال الرد وإبلاغ ولي الأمر بالنتيجة.`, due: dueLabel("SUN") }));
    reopened.filter((r) => r.v.reopen !== "ADDRESSED").forEach((r) => points.push({ p: "URGENT", rec: rowOf(r, day), need: `أعاد ولي الأمر فتحها: ${r.v.required || "رد يعالج سبب إعادة الفتح"}`, due: dueLabel("SUN") }));
    list.filter((r) => r.v.verdict === "NONE" && ageDays(r.createdAt, day) < 3).forEach((r) => points.push({ p: "HIGH", rec: rowOf(r, day), need: `بلا رد منذ ${dayName(dayOf(r.createdAt))} ${dateAr(dayOf(r.createdAt))}؛ استكمال الرد وإبلاغ ولي الأمر بالنتيجة.`, due: dueLabel("TUE") }));
    list.filter((r) => r.v.safety && ["NOT", "PARTIAL"].includes(r.v.verdict)).forEach((r) => points.push({ p: "HIGH", rec: rowOf(r, day), need: `${r.v.reason}؛ المطلوب إجراء موثق ورد يتضمن النتيجة.`, due: dueLabel("TUE") }));
    const seen = new Set();
    const pointsOne = points.filter((x) => (seen.has(x.rec.number) ? false : seen.add(x.rec.number))).slice(0, 14);
    if (templates[0]) pointsOne.push({ p: "MEDIUM", title: `رد موحد: ${templates[0].title}`, need: `اعتماد الرد النموذجي (قسم الردود النموذجية) لكل حالات «${templates[0].title}» (${templates[0].n} من السجلات).`, due: dueLabel("THU") });
    if (sum.NOT) pointsOne.push({ p: "MEDIUM", title: "ضبط إغلاق التذاكر", need: `منع الإغلاق بردود وعدية («سيتم التواصل»، «تم التواصل») — ${sum.NOT} (${sum.notPct}%) هذا الأسبوع.`, due: dueLabel("THU") });
    if (backlog.length) pointsOne.push({ p: "HIGH", title: "متأخرات الأسبوع السابق", need: `إغلاق ${backlog.length} سجلاً من الأسبوع السابق ما زالت بلا حل فعلي.`, due: dueLabel("TUE") });
    if (closedC.length && pct(rated.length, closedC.length) < 30) pointsOne.push({ p: "MEDIUM", title: "رفع الاستجابة للاستبيان", need: `معدل الاستجابة ${pct(rated.length, closedC.length)}% فقط؛ تفعيل إرسال الاستبيان بعد كل إغلاق.`, due: dueLabel("THU") });
    const lostOpen = lost.filter((x) => LF_OPEN.includes(x.status));
    if (lostOpen.length) pointsOne.push({ p: "MEDIUM", title: "المفقودات", need: `${pct(lostOpen.length, lost.length)}% من البلاغات مفتوحة؛ تأكيد الاستلام خلال 24 ساعة.`, due: dueLabel("THU") });

    // Survey.
    const avg = (k) => { const v = rated.map((r) => (k ? Number(r.ratings?.[k]) : r.rating)).filter((x) => x > 0); return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null; };
    const stars = [5, 4, 3, 2, 1].map((s) => ({ s, n: rated.filter((r) => Math.round(r.rating) === s).length }));

    const headline = {
      index: sum.index, n: sum.n, notes: list.filter((r) => r.kind === "C").length, tickets: tech.length,
      declaredPct: sum.declaredPct, actualPct: sum.actualPct, notPct: sum.notPct, nonePct: sum.nonePct, closedNotFull: sum.closedNotFull,
      finance: fin.length, techActualPct: tech.length ? pct(tech.filter((r) => r.v.verdict === "SOLVED").length, tech.length) : null,
      visitsPct: visits.length ? pct(visitMet, visits.length) : null, surveyPct: closedC.length ? pct(rated.length, closedC.length) : null,
      reopened: reopened.length, lostPct: lost.length ? pct(lostReturned, lost.length) : null,
    };
    // Last week's figures: as they were sent, else worked out now.
    const prevHead = lastWeek || (prev.length ? {
      index: prevSum.index, n: prevSum.n, declaredPct: prevSum.declaredPct, actualPct: prevSum.actualPct, notPct: prevSum.notPct, nonePct: prevSum.nonePct,
      finance: prev.filter((r) => r.finance).length, techActualPct: (() => { const t = prev.filter((r) => r.kind === "T"); return t.length ? pct(t.filter((r) => r.v.verdict === "SOLVED").length, t.length) : null; })(),
      visitsPct: null, surveyPct: null, reopened: prev.filter((r) => r.reopened).length, recomputed: true,
    } : null);

    return {
      kind: "BRANCH", branch: b.id, branchName: b.name, day, from, to: plusDays(day, -1), prevFrom, prevTo: plusDays(from, -1),
      dataAt: Date.now(), headline, prev: prevHead,
      fastReplies: { n: fast.length, solvedPct: pct(fast.filter((r) => r.v.verdict === "SOLVED").length, fast.length), promisePct: pct(fast.filter((r) => r.v.verdict === "NOT").length, fast.length) },
      noReplyOld: fastNoReply, closedNotFullPct: pct(sum.closedNotFull, sum.declared),
      counts: { SOLVED: sum.SOLVED, PARTIAL: sum.PARTIAL, NOT: sum.NOT, NONE: sum.NONE },
      general: { n: general.length, pctOfAll: pct(general.length, list.length), ...(() => { const c = counts(general); return { SOLVED: c.SOLVED, PARTIAL: c.PARTIAL, NOT: c.NOT, NONE: c.NONE }; })() },
      followUp: {
        n: prev.length, notSolved: prev.filter((r) => r.v.verdict !== "SOLVED").length, none: prev.filter((r) => r.v.verdict === "NONE").length, solved: prev.filter((r) => r.v.verdict === "SOLVED").length,
        rows: backlog.slice(0, 12).map((r) => rowOf(r, day)), more: Math.max(0, backlog.length - 12), backlog: backlog.length,
      },
      risks: { n: risks.length, pct: pct(risks.length, list.length), multiPct: pct(risks.filter((x) => x.why.length > 1).length, risks.length), rows: risks.slice(0, 20).map(({ r, why }) => rowOf(r, day, { why })) },
      dist: {
        cats: groupBy(list, (r) => r.cat).map(([k, rs]) => ({ k, n: rs.length, pct: pct(rs.length, list.length) })),
        subs: groupBy(list, (r) => r.sub).slice(0, 8).map(([k, rs]) => ({ k, n: rs.length, pct: pct(rs.length, list.length) })),
        days: Array.from({ length: 7 }, (_, i) => { const dd = plusDays(from, i); const n = list.filter((r) => dayOf(r.createdAt) === dd).length; return { k: `${dayName(dd)} ${dateAr(dd)}`, n, pct: pct(n, list.length) }; }),
      },
      catRows: catRows.map(({ cat, n, SOLVED, PARTIAL, NOT, NONE, actualPct }) => ({ cat, n, pct: pct(n, list.length), SOLVED, PARTIAL, NOT, NONE, actualPct })),
      strong: strong.map((x) => ({ cat: x.cat, pct: x.actualPct })), weak: weak.map((x) => ({ cat: x.cat, pct: x.actualPct })),
      needReply: { n: needReply.length, pct: pct(needReply.length, general.length), rows: needReply.slice(0, 40).map((r) => rowOf(r, day)) },
      reopened: {
        n: reopened.length, ofClosedPct: pct(reopened.length, closedC.length), closed: closedC.length,
        origWeakPct: pct(reopened.filter((r) => ["NOT", "PARTIAL"].includes(r.v.verdict)).length, reopened.length), origWeak: reopened.filter((r) => ["NOT", "PARTIAL"].includes(r.v.verdict)).length,
        notAddressedPct: pct(reopened.filter((r) => r.v.reopen === "NOT_ADDRESSED").length, reopened.length), notAddressed: reopened.filter((r) => r.v.reopen === "NOT_ADDRESSED").length,
        okPct: pct(reopened.filter((r) => r.v.reopen !== "NOT_ADDRESSED").length, reopened.length),
        counts: { SOLVED: reopened.filter((r) => r.v.verdict === "SOLVED").length, PARTIAL: reopened.filter((r) => r.v.verdict === "PARTIAL").length, NOT: reopened.filter((r) => r.v.verdict === "NOT").length, NONE: reopened.filter((r) => r.v.verdict === "NONE").length },
        cats: groupBy(reopened, (r) => r.cat).map(([k, rs]) => ({ k, n: rs.length, pct: pct(rs.length, reopened.length) })),
        rows: reopened.map((r) => ({ ...rowOf(r, day), reply: cut(r.reply, 140), parent: cut(r.reopenReason, 220) || "دون تعليق", reopen: r.v.reopen, required: r.v.required })),
      },
      finance: {
        n: fin.length, pct: pct(fin.length, list.length), closed: fin.filter(declared).length,
        subs: groupBy(fin, (r) => r.sub).map(([k, rs]) => ({ k, n: rs.length, pct: pct(rs.length, fin.length) })),
        rows: fin.map((r) => ({ number: r.number, student: r.student, cls: r.cls, subject: cut(r.subject || r.details, 70), status: declared(r) ? "مغلقة ومحلولة" : "مفتوحة", solver: r.solver || "" })),
      },
      tech: {
        n: tech.length, pct: pct(tech.length, list.length), ...(() => { const c = counts(tech); return { declaredPct: c.declaredPct, actualPct: c.actualPct, notPct: c.notPct, nonePct: c.nonePct, SOLVED: c.SOLVED, PARTIAL: c.PARTIAL, NOT: c.NOT, NONE: c.NONE }; })(),
        subs: groupBy(tech, (r) => r.sub).map(([k, rs]) => { const c = counts(rs); return { k, n: rs.length, pct: pct(rs.length, tech.length), SOLVED: c.SOLVED, PARTIAL: c.PARTIAL, NOT: c.NOT, NONE: c.NONE }; }),
        need: { n: techNeed.length, pct: pct(techNeed.length, tech.length), rows: techNeed.slice(0, 30).map((r) => rowOf(r, day)) },
      },
      visits: { n: visits.length, met: visitMet },
      survey: {
        n: rated.length, of: closedC.length, ratePct: pct(rated.length, closedC.length), avg: avg(null), avgPct: avg(null) ? Math.round((avg(null) / 5) * 100) : null,
        reopened: list.filter((r) => r.kind === "C" && r.reopened).length, reopenPct: pct(list.filter((r) => r.kind === "C" && r.reopened).length, closedC.length),
        criteria: [["التقييم العام", avg(null)], ["سرعة الحل", avg("resolutionSpeed")], ["جودة الحل", avg("solutionQuality")], ["احترافية الموظفين", avg("staffProfessionalism")]].map(([k, v]) => ({ k, v })),
        stars, comments: rated.filter((r) => String(r.parentFeedback || "").trim()).slice(0, 15).map((r) => ({ number: r.number, rating: r.rating, text: cut(r.parentFeedback, 200) })),
      },
      lost: {
        n: lost.length, returned: lostReturned, open: lostOpen.length, unconfirmed: lost.filter((x) => x.status === "UNCLAIMED").length,
        statuses: groupBy(lost, (x) => LF_STATUS_AR[x.status] || x.status).map(([k, rs]) => ({ k, n: rs.length, pct: pct(rs.length, lost.length) })),
        cats: groupBy(lost, (x) => ctx.itemCats.get(x.category) || x.category || "أخرى").map(([k, rs]) => ({ k, n: rs.length, pct: pct(rs.length, lost.length) })),
        rows: lostOpen.map((x) => ({ number: x.itemCode || "", item: cut(x.itemName, 60), status: LF_STATUS_AR[x.status] || x.status, date: dayOf(x.createdAt), age: ageDays(x.createdAt, day) })),
      },
      patterns, templates,
      grades: { rows: grades, stages, classes, weak: weakGrades },
      points: pointsOne.sort((a, b2) => ["URGENT", "HIGH", "MEDIUM"].indexOf(a.p) - ["URGENT", "HIGH", "MEDIUM"].indexOf(b2.p)),
      ai: ctx.ai,
    };
  }

  // A Firestore document holds 1 MiB: long tables are cut until the report fits.
  function fitDoc(rep) {
    const size = () => Buffer.byteLength(JSON.stringify(rep));
    for (const keep of [25, 15, 8, 4]) {
      if (size() < 900000) return;
      rep.branches.forEach((x) => {
        const cut2 = (o, k) => { if (o && Array.isArray(o[k]) && o[k].length > keep) { o.more = (o.more || 0) + o[k].length - keep; o[k] = o[k].slice(0, keep); } };
        cut2(x.needReply, "rows"); cut2(x.risks, "rows"); cut2(x.followUp, "rows"); cut2(x.reopened, "rows"); cut2(x.tech.need, "rows");
        cut2(x.finance, "rows"); cut2(x.lost, "rows"); cut2(x.survey, "comments");
      });
    }
  }

  // --- Build ----------------------------------------------------------------
  // All branches for the Thursday `day`: Map(branch → report) + the one report sent.
  async function build(day, { judgeOnly = false } = {}) {
    const from = plusDays(day, -7);
    const prevFrom = plusDays(day, -14);
    const fromT = Timestamp.fromMillis(startMs(prevFrom));
    const [brSnap, typeSnap, cSnap, tSnap, lfSnap, catSnap] = await Promise.all([
      db.collection("branches").get(),
      db.collection("complaintTypes").get(),
      db.collection("complaints").where("createdAt", ">=", fromT).get(),
      db.collection("techSupportTickets").where("createdAt", ">=", fromT).get(),
      db.collection("lostFoundItems").where("createdAt", ">=", Timestamp.fromMillis(startMs(from))).get(),
      db.collection("itemCategories").get().catch(() => null),
    ]);
    const typeNames = new Map(typeSnap.docs.map((x) => [x.id, x.data().name || x.id]));
    const itemCats = new Map([...Object.entries(ITEM_CATS_AR), ...(catSnap?.docs || []).map((x) => [x.id, x.data().name || x.id])]);
    const end = startMs(day);
    const inWeek = (r) => r.createdAt >= startMs(from) && r.createdAt < end;
    const inPrev = (r) => r.createdAt >= startMs(prevFrom) && r.createdAt < startMs(from);
    const all = [...cSnap.docs.map((x) => fromComplaint(x, typeNames)), ...tSnap.docs.map(fromTicket)]
      .filter((r) => r.createdAt < end && !["REJECTED", "CANCELLED"].includes(r.status));
    const records = all.filter((r) => !r.visit);
    await enrich(records.filter((r) => inWeek(r) || inPrev(r)));
    const ai = await judge(records);
    if (judgeOnly) return null;
    const client = ai.aiOff ? null : await aiClient().catch(() => null);
    const branches = brSnap.docs.map((x) => ({ id: x.id, name: x.data().name || x.id, active: x.data().active !== false }))
      .filter((b) => b.active);
    const weeks = await db.getAll(...[...branches.map((b) => b.id), "ALL"].map((id) => db.collection("qualityWeeks").doc(`${id}_${prevFrom}`))).catch(() => []);
    const lastWeek = new Map(weeks.filter((x) => x.exists).map((x) => [x.data().branch, x.data().headline]));
    const reports = new Map();
    for (const b of branches) {
      const list = records.filter((r) => r.branch === b.id && inWeek(r));
      const prev = records.filter((r) => r.branch === b.id && inPrev(r));
      const visits = all.filter((r) => r.visit && r.branch === b.id && inWeek(r));
      const lost = lfSnap.docs.map((x) => x.data()).filter((x) => x.branch === b.id && ms(x.createdAt) < end);
      if (!list.length && !prev.length && !visits.length && !lost.length) continue;
      reports.set(b.id, await branchReport(b, { day, from, prevFrom, list, prev, visits, lost, lastWeek: lastWeek.get(b.id) || null, client, ai, itemCats }));
    }
    // One report for the owner: all branches together, the branches side by
    // side, the points and problems they share, then each branch in full.
    const reps = [...reports.values()].sort((x, y) => (y.headline.index ?? -1) - (x.headline.index ?? -1));
    const sumOf = (f) => reps.reduce((t, x) => t + (f(x) || 0), 0);
    const pctOf = (n, of) => (of ? pct(n, of) : null);
    const weekAll = records.filter(inWeek);
    const prevAll = records.filter(inPrev);
    const tot = counts(weekAll);
    const ptot = counts(prevAll);
    const headline = {
      index: tot.index, n: tot.n, notes: sumOf((x) => x.headline.notes), tickets: sumOf((x) => x.headline.tickets), branches: reps.length,
      declaredPct: tot.declaredPct, actualPct: tot.actualPct, notPct: tot.notPct, nonePct: tot.nonePct, closedNotFull: tot.closedNotFull,
      finance: sumOf((x) => x.finance.n), techActualPct: pctOf(sumOf((x) => x.tech.SOLVED), sumOf((x) => x.tech.n)),
      visitsPct: pctOf(sumOf((x) => x.visits.met), sumOf((x) => x.visits.n)), surveyPct: pctOf(sumOf((x) => x.survey.n), sumOf((x) => x.survey.of)),
      reopened: sumOf((x) => x.reopened.n), lostPct: pctOf(sumOf((x) => x.lost.returned), sumOf((x) => x.lost.n)),
      risks: sumOf((x) => x.risks.n), backlog: sumOf((x) => x.followUp.backlog),
    };
    const prevHead = lastWeek.get("ALL") || (prevAll.length ? {
      index: ptot.index, n: ptot.n, declaredPct: ptot.declaredPct, actualPct: ptot.actualPct, notPct: ptot.notPct, nonePct: ptot.nonePct,
      finance: prevAll.filter((x) => x.finance).length, reopened: prevAll.filter((x) => x.reopened).length,
      techActualPct: (() => { const t = prevAll.filter((x) => x.kind === "T"); return t.length ? pct(t.filter((x) => x.v.verdict === "SOLVED").length, t.length) : null; })(),
      visitsPct: null, surveyPct: null, recomputed: true,
    } : null);
    const rows = reps.map((x) => ({
      branch: x.branch, branchName: x.branchName, ...x.headline, prevIndex: x.prev?.index ?? null, prevActualPct: x.prev?.actualPct ?? null,
      risks: x.risks.n, backlog: x.followUp.backlog, NONE: x.counts.NONE, rating: x.survey.avg, urgent: x.points.filter((y) => y.p === "URGENT").length,
    }));
    const withIdx = rows.filter((x) => x.index != null && x.n >= 3);
    const moved = rows.filter((x) => x.index != null && x.prevIndex != null).map((x) => ({ name: x.branchName, d: x.index - x.prevIndex })).sort((x, y) => y.d - x.d);
    const ranking = {
      best: withIdx[0] ? { name: withIdx[0].branchName, index: withIdx[0].index } : null,
      weakest: withIdx.length > 1 ? { name: withIdx[withIdx.length - 1].branchName, index: withIdx[withIdx.length - 1].index } : null,
      up: moved[0] && moved[0].d > 0 ? moved[0] : null,
      down: moved.length && moved[moved.length - 1].d < 0 ? moved[moved.length - 1] : null,
    };
    // Problems found in more than one branch.
    const themes = new Map();
    reps.forEach((x) => x.patterns.filter((y) => y.n && y.title !== "مؤشرات تشغيلية").forEach((y) => {
      const t = themes.get(y.title) || { title: y.title, n: 0, branches: [] };
      t.n += y.n;
      t.branches.push({ name: x.branchName, n: y.n, badge: y.badge });
      themes.set(y.title, t);
    }));
    const shared = [...themes.values()].filter((t) => t.branches.length > 1).sort((x, y) => y.n - x.n).slice(0, 8);
    const order = ["URGENT", "HIGH", "MEDIUM"];
    const points = reps.flatMap((x) => x.points.filter((y) => y.rec && y.p !== "MEDIUM").map((y) => ({ ...y, branchName: x.branchName })))
      .sort((x, y) => order.indexOf(x.p) - order.indexOf(y.p)).slice(0, 40);
    const combined = {
      kind: "ALL", branchName: "جميع الفروع", day, from, to: plusDays(day, -1), prevFrom, prevTo: plusDays(from, -1), dataAt: Date.now(),
      headline, prev: prevHead, counts: { SOLVED: tot.SOLVED, PARTIAL: tot.PARTIAL, NOT: tot.NOT, NONE: tot.NONE },
      rows, ranking, shared, points, ai,
      branches: reps.map(({ ai: _ai, ...x }) => x), // eslint-disable-line no-unused-vars
    };
    fitDoc(combined);
    return { reports, combined, day };
  }

  // --- Saving and sending ---------------------------------------------------
  async function waSettings() {
    if (!WA_API_ENABLED) return null;
    const s = (await db.collection("settings").doc("whatsappApi").get()).data() || {};
    const name = (s.templates || {}).qualityReport || "";
    return s.enabled && name ? { name, language: s.language || "ar" } : null;
  }
  async function save(r, extra = {}) {
    const tk = token();
    await db.collection("qualityReports").doc(tk).set({ ...r, ...extra, createdAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() + KEEP_DAYS * 86400e3) });
    return tk;
  }
  const periodText = (r) => `${dayName(r.from)} ${dateAr(r.from)} – ${dayName(r.to)} ${dateAr(r.to)}`;
  function lines(r) {
    const h = r.headline;
    const diff = r.prev?.index != null && h.index != null ? h.index - r.prev.index : null;
    return [
      h.index == null ? "لا توجد سجلات" : `${h.index} من 100${diff == null ? "" : ` (${diff >= 0 ? "▲" : "▼"} ${Math.abs(diff)} عن الأسبوع السابق)`}`,
      `${h.n} سجلاً في ${h.branches} فروع — الحل الفعلي ${h.actualPct}% مقابل المعلن ${h.declaredPct}%${h.nonePct ? `، بلا رد ${h.nonePct}%` : ""}${r.ranking?.best ? ` · الأعلى: ${r.ranking.best.name} (${r.ranking.best.index})` : ""}${r.ranking?.weakest ? `، الأدنى: ${r.ranking.weakest.name} (${r.ranking.weakest.index})` : ""}`,
    ];
  }
  async function sendOne(r, phones, wa) {
    const tk = await save(r, { sentTo: phones.length });
    const link = `${PUBLIC_APP_URL}/quality-report/${tk}`;
    const res = { sent: 0, failed: 0, errors: [], link };
    if (!wa) return { ...res, noTemplate: true };
    const [l3, l4] = lines(r);
    const body = { type: "body", parameters: [r.branchName, periodText(r), l3, l4, link].map((v) => ({ type: "text", text: waParam(v) })) };
    for (const to of phones) {
      try {
        await taqnyatSend({ to, type: "template", template: { name: wa.name, language: { code: wa.language } }, components: [body] }, { kind: "qualityReport", branch: "ALL" });
        res.sent++;
      } catch (err) {
        res.failed++;
        res.errors.push(`${to.slice(0, 5)}…${to.slice(-2)}: ${String(err.message || err).slice(0, 150)}`);
      }
    }
    return res;
  }
  // Recipients: settings/qualityReport.recipients (older saves: users.ALL).
  async function runAll(day) {
    const cfg = (await db.collection("settings").doc("qualityReport").get()).data() || {};
    const wa = await waSettings();
    const built = await build(day);
    const result = { day, reports: 0, sent: 0, failed: 0, noTemplate: !wa, errors: [] };
    const uids = [...new Set((Array.isArray(cfg.recipients) ? cfg.recipients : cfg.users?.ALL || []).filter((x) => typeof x === "string" && x))];
    const people = [];
    for (let i = 0; i < uids.length; i += 300) {
      const snaps = await db.getAll(...uids.slice(i, i + 300).map((id) => db.collection("users").doc(id)));
      snaps.forEach((x) => { if (x.exists && x.data().active !== false) people.push(x.data()); });
    }
    people.filter((u) => !cleanPhone(u.phone)).forEach((u) => result.errors.push(`${u.name || u.email || "—"} — لا يوجد رقم جوال في حسابه`));
    const phones = [...new Set(people.map((u) => cleanPhone(u.phone)).filter(Boolean))];
    // Figures kept for next week's comparison.
    const batch = db.batch();
    built.reports.forEach((r) => batch.set(db.collection("qualityWeeks").doc(`${r.branch}_${r.from}`), { branch: r.branch, from: r.from, headline: r.headline, at: Timestamp.now() }));
    batch.set(db.collection("qualityWeeks").doc(`ALL_${built.combined.from}`), { branch: "ALL", from: built.combined.from, headline: built.combined.headline, at: Timestamp.now() });
    await batch.commit();
    if (phones.length) {
      const x = await sendOne(built.combined, phones, wa);
      result.reports = 1;
      result.sent = x.sent;
      result.failed = x.failed;
      result.link = x.link;
      result.errors.push(...x.errors);
    }
    if (built.combined.ai?.aiOff) result.errors.unshift("لم يُفعَّل مفتاح المساعد الذكي — استُعملت القواعد الآلية بدل التحليل النصي.");
    if (built.combined.ai?.aiFailed) result.errors.unshift(`تعذّر التحليل النصي لـ ${built.combined.ai.aiFailed} سجلاً — استُعملت القواعد الآلية لها.`);
    await db.collection("settings").doc("qualityReport").set({ lastRun: { ...result, errors: result.errors.slice(0, 20), at: Timestamp.now() } }, { merge: true });
    return result;
  }

  // Thursday 14:00: the week's records judged ahead of the report.
  out.qualityReportPrep = onSchedule({ schedule: "0 14 * * 4", timeZone: "Asia/Riyadh", timeoutSeconds: 540, memory: "1GiB" }, async () => {
    const cfg = (await db.collection("settings").doc("qualityReport").get()).data() || {};
    if (cfg.enabled !== true) return;
    const day = riyadhDay();
    await build(day, { judgeOnly: true }).catch((err) => console.error("quality prep", err.message));
  });

  // Thursday 15:00.
  out.qualityReportRun = onSchedule({ schedule: "0 15 * * 4", timeZone: "Asia/Riyadh", secrets: WA_SECRETS, timeoutSeconds: 540, memory: "1GiB" }, async () => {
    const cfg = (await db.collection("settings").doc("qualityReport").get()).data() || {};
    if (cfg.enabled !== true) return;
    const r = await runAll(riyadhDay());
    console.log("quality report", JSON.stringify({ ...r, errors: r.errors.length }));
    const old = await db.collection("qualityReports").where("expiresAt", "<", Timestamp.now()).limit(400).get();
    if (!old.empty) { const batch = db.batch(); old.docs.forEach((x) => batch.delete(x.ref)); await batch.commit(); }
  });

  // { token } → the report (anyone with the link, until it expires).
  // { action: "preview" } → this week's report built now, not sent.
  // { action: "send" } → built and sent now to the recipients.
  // Preview and send: admins and the owner. A preview on another weekday covers the 7 days before today.
  out.qualityReport = onCall({ secrets: WA_SECRETS, timeoutSeconds: 540, memory: "1GiB" }, async (request) => {
    const dd = request.data || {};
    if (!dd.action) {
      const tk = String(dd.token || "");
      if (!/^[a-z0-9]{20,40}$/.test(tk)) throw new HttpsError("not-found", "الرابط غير صحيح.");
      const r = (await db.collection("qualityReports").doc(tk).get()).data();
      if (!r || ms(r.expiresAt) < Date.now()) throw new HttpsError("not-found", "انتهت صلاحية رابط التقرير.");
      const { createdAt, expiresAt, sentTo, ...data } = r; // eslint-disable-line no-unused-vars
      return { ...data, createdAt: ms(createdAt) };
    }
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!u || u.active === false || !(u.role === "ADMIN" || u.isOwner === true)) throw new HttpsError("permission-denied", "للإدارة فقط.");
    const day = riyadhDay();
    if (dd.action === "preview") {
      const r = (await build(day)).combined;
      const tk = await save(r, { preview: true });
      return { link: `${PUBLIC_APP_URL}/quality-report/${tk}`, token: tk, lines: lines(r) };
    }
    if (dd.action === "send") return runAll(day);
    throw new HttpsError("invalid-argument", "طلب غير صالح.");
  });

  return out;
};
