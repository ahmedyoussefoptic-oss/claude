// «مسار زيارة العميل الجديد» — what happens at the branch when a new customer
// (a lead, not a current parent) arrives, as seen on «زيارات الفروع»:
//   1. The family registers through the branch link (/join?branch=…): the visit
//      appears at once for reception (created in submitLeadInquiry). A family that
//      ticks «استفسار» there arrives with the reason already set to INQUIRY: its
//      meeting is with an administrative officer only.
//   2. Reception confirms the arrival (leadVisitAction «arrived»), picks the
//      reason (school tour / academic meeting / finance & accounting meeting /
//      full visit), then notifies an academic officer and an administrative
//      officer chosen from the branch's staff — an in-system notification and
//      a WhatsApp message to the officer.
//   3. Each officer confirms receipt, then runs the meeting with a checklist,
//      writes a comment and finishes their part.
//   4. When every notified part is finished, reception ends the visit: the
//      visit becomes ATTENDED and the lead moves to «تمت الزيارة»
//      (applyLeadVisitOutcome in index.js).
// All of it is stored on leadVisits/{id}.flow:
//   { reason, reasonAt, reasonByName, needsCerts, doneAt, doneByName,
//     tracks: { academic|admin: { userId, userName, notifiedAt, notifiedByName,
//       notifyCount, wa, ackAt, ackByName, checks: {key: true}, comment, doneAt, doneByName,
//       also: [{ userId, userName, notifiedAt, notifiedByName, wa, ackAt, ackByName }] (academic only: the other
//       academic officers who join the same meeting — optional, at most MAX_ALSO) } } }
//   5. Finishing sends the parent a thank-you message with a rating link
//      (WhatsApp, template visitFeedback) and writes the visit's result to the
//      lead's timeline. The parent's rating page (/visit-feedback/:token) stores
//      flow.feedback = { token, createdAt, wa, ratings, avg, intent, comment, submittedAt }
//      and adds the rating to the same timeline.
// Written only here; the page reads it through listBranchLeadVisits.

const crypto = require("crypto");

const REASONS = ["TOUR", "ACADEMIC", "FINANCE", "FULL", "INQUIRY"];
const REASON_AR = { TOUR: "جولة مدرسية", ACADEMIC: "مقابلة أكاديمية", FINANCE: "مقابلة القسم المالي والمحاسبة", FULL: "زيارة كاملة", INQUIRY: "استفسار" };
// The parts every reason needs; reception may also notify the others. The
// administrative meeting is never required (only when reception notified an officer).
const REASON_TRACKS = { TOUR: ["academic"], ACADEMIC: ["academic"], FINANCE: ["accounting"], FULL: ["academic"], INQUIRY: [] };
const TRACKS = ["academic", "admin", "accounting"];
// More academic officers may join the academic meeting (optional); the first one is the officer of the meeting.
const MAX_ALSO = 3;
const alsoOf = (flow) => (Array.isArray(flow?.tracks?.academic?.also) ? flow.tracks.academic.also : []);
// The tracks the parent rates (the accounting desk is not one of them).
const RATED_TRACKS = ["academic", "admin"];
const TRACK_AR = { academic: "الأكاديمي", admin: "الإداري", accounting: "المحاسب" };
const MEETING_AR = { academic: "الأكاديمية", admin: "الإدارية", accounting: "المحاسبية (القسم المالي)" };
// Keep in step with src/components/visits/visitFlow.js. The checklists are guidance only (never required to finish).
const CHECKS = {
  academic: ["profile", "stage", "programs", "platforms", "comms", "videos"],
  admin: ["structure", "conduct", "comms", "clearance"],
  accounting: [],
};
// The accounting meeting: why the family met the accountant, and how it ended.
const PAY_REASONS = ["FEE_INQUIRY", "EXAM_FEE", "SEAT_BOOKING", "PARTIAL_PAYMENT", "FULL_PAYMENT", "EXCEPTION"];
const PAY_REASON_AR = { FEE_INQUIRY: "الاستفسار عن الرسوم", EXAM_FEE: "سداد رسوم الاختبار", SEAT_BOOKING: "حجز مقعد", PARTIAL_PAYMENT: "سداد رسوم جزئي", FULL_PAYMENT: "سداد رسوم كلي", EXCEPTION: "استثناء" };
const PAY_RESULTS = ["REGISTERED", "NOT_REGISTERED"];
const PAY_RESULT_AR = { REGISTERED: "تم التسجيل", NOT_REGISTERED: "لم يسجل بعد" };
// Reasons that need the school tour: the guide's name is required to finish (or a written reason for having none).
const TOUR_REASONS = ["TOUR", "FULL"];
const CERT_STAGES = ["G10", "G11", "G12"]; // their previous certificates must be seen (check «certs»)

// The checks a track needs before it can finish.
// The academic officer's evaluation of each child met.
const RATINGS = ["EXCELLENT", "GOOD", "FAIR", "WEAK", "ABSENT"];
const RATING_AR = { EXCELLENT: "ممتاز", GOOD: "جيد", FAIR: "مقبول", WEAK: "يحتاج دعماً", ABSENT: "لم يحضر" };
// The page gets this key instead of the ID number.
const kidKey = (s) => crypto.createHash("sha1").update(String(s.nationalId || `${s.name || ""}|${s.grade || ""}`)).digest("hex").slice(0, 12);
// The family's files of a visit, and the children the visit is about.
async function familyFiles(db, visit) {
  const ids = [...new Set([visit.leadId, ...(visit.relatedLeadIds || [])].filter(Boolean))];
  const snaps = await Promise.all(ids.map((id) => db.collection("leads").doc(id).get()));
  return snaps.filter((x) => x.exists);
}
// After the visit is finished a family's files are split (a file per child), so the children of a finished
// visit are in the visit's own file plus the copies made from it (splitFromId).
async function splitFamilyFiles(db, visit) {
  const base = await familyFiles(db, visit);
  const baseIds = new Set(base.map((f) => f.id));
  const extra = [...new Set(base.flatMap((f) => (f.data().siblings || []).map((x) => x.id)).filter((id) => id && !baseIds.has(id)))];
  const more = extra.length ? (await Promise.all(extra.map((id) => db.collection("leads").doc(id).get()))).filter((x) => x.exists && baseIds.has(x.data().splitFromId)) : [];
  return [...base, ...more];
}
async function visitKids(db, visit, files) {
  const seen = new Map();
  (files || await familyFiles(db, visit)).forEach((f) => (f.data().students || []).forEach((s) => {
    const key = kidKey(s);
    if ((!s.name && !s.grade) || seen.has(key) || (visit.kidKeys?.length && !visit.kidKeys.includes(key))) return;
    seen.set(key, { key, name: s.name || "", grade: s.grade || "" });
  }));
  return [...seen.values()];
}

const checksOf = (track, needsCerts) => [...CHECKS[track], ...(track === "academic" && needsCerts ? ["certs"] : [])];
const requiredTracks = (flow) => [...new Set([...(REASON_TRACKS[flow?.reason] || []), ...TRACKS.filter((t) => flow?.tracks?.[t]?.userId)])];

const inBranch = (u, branch) => u.access === "all" || (u.branches || []).includes(branch) || u.branch === branch;
// The officers a track can be sent to: administrative staff of the branch (principals
// count as administrative; every branch's when it has none), accounting staff likewise,
// and for the academic meeting ALL the academic-affairs officers of every branch — the
// visit's own branch first (`here`), the others after it.
function staffPool(users, branch, track) {
  const pred = track === "academic" ? (u) => u.department === "ACADEMIC"
    : track === "accounting" ? (u) => u.department === "FINANCE" || u.platformPages?.accounting === true
      : (u) => u.department === "ADMINISTRATIVE" || u.isPrincipal === true;
  const all = users.filter((u) => u.active !== false && pred(u));
  const byName = (a, b) => (a.name || "").localeCompare(b.name || "", "ar");
  const mine = all.filter((u) => inBranch(u, branch));
  if (track === "academic") return [...mine.sort(byName).map((u) => ({ ...u, here: true })), ...all.filter((u) => !mine.includes(u)).sort(byName).map((u) => ({ ...u, here: false }))];
  return (mine.length ? mine : all).sort(byName);
}

// The parent's rating: stars (1–5) for what applies to the visit, whether they
// mean to register, a comment. The message text is shown in the visits dialog
// too (branchVisits.flow.feedback.preview) — keep them in step.
const FB_AR = { reception: "حسن الاستقبال", academic: "المقابلة الأكاديمية", admin: "المقابلة الإدارية", clarity: "وضوح المعلومات المقدمة", overall: "الانطباع العام عن المدرسة" };
const INTENTS = ["YES", "THINKING", "NO"];
const INTENT_AR = { YES: "ينوون إكمال التسجيل", THINKING: "ما زالوا يفكرون", NO: "لا ينوون التسجيل حالياً" };
const FB_TTL_DAYS = 30;
const PARENT_LINE = "نشكر لكم زيارتكم مدارس المكتشف العالمية، وقد سعدنا باستقبالكم. نأمل أن تكون الزيارة قد أجابت عن استفساراتكم، ونحن على تواصل معكم لأي معلومة إضافية أو لاستكمال إجراءات التسجيل. رأيكم يهمنا ويساعدنا على تطوير خدماتنا، ويُرجى تقييم تجربتكم في أقل من دقيقة.";
const feedbackCriteria = (flow) => ["reception", ...RATED_TRACKS.filter((t) => flow?.tracks?.[t]?.doneAt), "clarity", "overall"];

const ms = (t) => t?.toMillis?.() || null;
// What the page gets (never the lead's file): per track who was notified,
// when, whether they confirmed, the checks, the comment.
function flowOut(v) {
  const f = v.flow || {};
  return {
    reason: f.reason || "", reasonAt: ms(f.reasonAt), reasonByName: f.reasonByName || "", needsCerts: f.needsCerts === true, doneAt: ms(f.doneAt), doneByName: f.doneByName || "",
    feedback: f.feedback?.token ? {
      sentAt: ms(f.feedback.createdAt), wa: f.feedback.wa?.status || "", sentCount: f.feedback.sentCount || 0, submittedAt: ms(f.feedback.submittedAt),
      avg: f.feedback.avg ?? null, ratings: f.feedback.ratings || {}, intent: f.feedback.intent || "", comment: f.feedback.comment || "",
    } : null,
    tracks: Object.fromEntries(TRACKS.filter((t) => f.tracks?.[t]?.userId).map((t) => {
      const x = f.tracks[t];
      return [t, {
        userId: x.userId, userName: x.userName || "", notifiedAt: ms(x.notifiedAt), notifiedByName: x.notifiedByName || "", notifyCount: x.notifyCount || 0, wa: x.wa?.status || "", waError: x.wa?.error || "", waWhy: x.wa?.why || "",
        ackAt: ms(x.ackAt), ackByName: x.ackByName || "", checks: x.checks || {}, comment: x.comment || "", doneAt: ms(x.doneAt), doneByName: x.doneByName || "",
        ...(t === "academic" ? { evals: x.evals || {}, also: (x.also || []).map((a) => ({ userId: a.userId, userName: a.userName || "", notifiedAt: ms(a.notifiedAt), notifiedByName: a.notifiedByName || "", wa: a.wa?.status || "", ackAt: ms(a.ackAt), ackByName: a.ackByName || "" })) } : {}),
        ...(t === "accounting" ? { payReason: x.payReason || "", exceptionNote: x.exceptionNote || "", result: x.result || "" } : {}),
      }];
    })),
  };
}

module.exports = function visitFlowModule(d) {
  const {
    db, Timestamp, HttpsError, onCall, str, loadActiveUsers, notifyUsers, taqnyatSend, waParam, toIntlNumber, WA_API_ENABLED, WA_SECRETS = [], PUBLIC_APP_URL = "",
    applyLeadVisitOutcome, flowManager, coversBranch, hasPage, hasPlatform, canOverrideVisit, riyadhDay,
  } = d;
  const out = {};

  // One template message with the «contact the branch» button; a template made
  // without that button rejects the button parameter (Invalid Parameter, 100), so
  // it is sent again without it (the staff notice never arrived for that reason).
  async function sendWithButton(payload, body, button, meta) {
    try {
      return await taqnyatSend({ ...payload, components: [body, button] }, meta);
    } catch (err) {
      if (!/Invalid Parameter|رمز 100|parameter/i.test(`${err.message} ${err.providerBody || ""}`)) throw err;
      return taqnyatSend({ ...payload, components: [body] }, meta);
    }
  }

  // Template «visitorNotice» (five body variables + the branch button):
  // {{1}} the officer, {{2}} the subject, {{3}} the branch, {{4}} the message,
  // {{5}} the visits page. No fallback to the parents' templates (their text
  // greets a parent). Without it the officer still gets the in-system notice.
  async function sendStaffWa(user, { visit, branchName, track, reason }) {
    const to = toIntlNumber(user.phone);
    if (!WA_API_ENABLED || !taqnyatSend) return { status: "skipped", at: Timestamp.now(), why: "api" };
    if (!to) return { status: "skipped", at: Timestamp.now(), why: "phone" };
    const ws = (await db.collection("settings").doc("whatsappApi").get()).data() || {};
    const name = ws.templates?.visitorNotice;
    if (!ws.enabled) return { status: "skipped", at: Timestamp.now(), why: "disabled" };
    if (!name) return { status: "skipped", at: Timestamp.now(), why: "template" };
    const line = `يوجد عميل جديد ينتظر في الاستقبال${visit.queueNo ? ` (رقم ${visit.queueNo})` : ""}: ${visit.parentName || ""}${visit.students ? ` — الطلاب: ${visit.students}` : ""}. سبب الزيارة: ${REASON_AR[reason] || ""}. المطلوب منكم المقابلة ${MEETING_AR[track]}. يرجى التوجه إلى الاستقبال وتأكيد الاستلام من صفحة زيارات الفروع.`;
    try {
      await sendWithButton(
        { to, type: "template", template: { name, language: { code: ws.language || "ar" } } },
        { type: "body", parameters: [user.name || "الزميل", "زيارة عميل جديد", branchName, line, `${PUBLIC_APP_URL}/visits`].map((x) => ({ type: "text", text: waParam(x) })) },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: `BR-${visit.branch || ""}` }] },
        { kind: "visitorNotice", collection: "leadVisits", docId: visit.id || null },
      );
      return { status: "sent", at: Timestamp.now() };
    } catch (err) {
      return { status: "failed", at: Timestamp.now(), error: String(err.message || err).slice(0, 300) };
    }
  }

  // The thank-you + rating message to the parent. Template «visitFeedback»
  // (or the support / meeting notice — the same five variables): {{1}} the
  // students, {{2}} the subject, {{3}} the branch, {{4}} the message, {{5}} the
  // rating link; and the "contact the branch" button.
  async function sendParentWa(visit, token, branchName) {
    const to = toIntlNumber(visit.phone);
    if (!WA_API_ENABLED || !taqnyatSend) return { status: "skipped", at: Timestamp.now(), why: "api" };
    if (!to) return { status: "skipped", at: Timestamp.now(), why: "phone" };
    const ws = (await db.collection("settings").doc("whatsappApi").get()).data() || {};
    const t = ws.templates || {};
    const name = t.visitFeedback || t.supportNotice || t.meetingNotice;
    if (!ws.enabled || !name) return { status: "skipped", at: Timestamp.now(), why: "template" };
    try {
      await sendWithButton(
        { to, type: "template", template: { name, language: { code: ws.language || "ar" } } },
        { type: "body", parameters: [visit.students || visit.parentName || "الأسرة الكريمة", "زيارتكم لمدارس المكتشف وتقييم التجربة", branchName, PARENT_LINE, `${PUBLIC_APP_URL}/visit-feedback/${token}`].map((x) => ({ type: "text", text: waParam(x) })) },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: `BR-${visit.branch || ""}` }] },
        { kind: "visitFeedback", collection: "leadVisits", docId: visit.id || null },
      );
      return { status: "sent", at: Timestamp.now() };
    } catch (err) {
      return { status: "failed", at: Timestamp.now(), error: String(err.message || err).slice(0, 300) };
    }
  }
  // The rating link's token (kept while the visit exists), the message sent.
  async function sendFeedback(visitRef, visit, now) {
    const old = visit.flow?.feedback || {};
    const token = old.token || crypto.randomBytes(16).toString("hex");
    const branch = (await db.collection("branches").doc(visit.branch || "_").get()).data()?.name || "المدرسة";
    const wa = await sendParentWa(visit, token, branch);
    await visitRef.update({
      "flow.feedback.token": token, "flow.feedback.createdAt": old.createdAt || now, "flow.feedback.sentCount": (old.sentCount || 0) + (wa.status === "sent" ? 1 : 0),
      "flow.feedback.wa": { status: wa.status, at: wa.at, ...(wa.error ? { error: wa.error } : {}) },
    });
    return { token, wa };
  }

  // Ends the visit (the visit becomes ATTENDED, the file moves to «تمت الزيارة», the parent is thanked
  // and sent the rating link). Reception ends it by hand («finish»), or it ends by itself once the last
  // required meeting is finished (`auto`, see readyToFinish).
  async function completeVisit({ visitRef, visit, flow, actor, now, skip = false, auto = false }) {
    const a = flow.tracks?.academic?.doneAt ? flow.tracks.academic : null;
    const m = flow.tracks?.admin?.doneAt ? flow.tracks.admin : null;
    const c = flow.tracks?.accounting?.doneAt ? flow.tracks.accounting : null;
    const academic = a ? { id: a.userId, name: a.userName || "", note: a.comment || "", at: a.doneAt, byName: a.doneByName || "", byId: null } : null;
    const metBy = [a, m, c].filter(Boolean).map((x) => ({ id: x.userId, name: x.userName || "" })).concat(a ? (a.also || []).map((x) => ({ id: x.userId, name: x.userName || "" })) : []);
    const academicSkipped = skip ? { byName: actor.name, byId: actor.uid, at: now } : null;
    // Each child's evaluation is written on the file first: the files are split per child when the visit ends.
    const evals = a?.evals || {};
    const rated = Object.values(evals).filter((e) => e.rating);
    if (rated.length) {
      for (const f of await familyFiles(db, visit)) {
        const students = f.data().students || [];
        if (!students.some((s) => evals[kidKey(s)]?.rating)) continue;
        await f.ref.update({ students: students.map((s) => { const e = evals[kidKey(s)]; return e?.rating ? { ...s, evaluation: { rating: e.rating, note: e.note || "", byName: a.userName || "", at: now } } : s; }) });
      }
    }
    await applyLeadVisitOutcome(visitRef, visit, "ATTENDED", actor, { metBy, academic, academicSkipped, note: "", log: false });
    await visitRef.update({ "flow.doneAt": now, "flow.doneByName": actor.name });
    // The parent's thank-you + rating message; never blocks finishing.
    let fb = { wa: { status: "failed" } };
    try { fb = await sendFeedback(visitRef, { ...visit, flow: { ...flow, doneAt: now } }, now); } catch (err) { console.error("visit feedback", err.message); }
    if (visit.leadId) {
      const part = (x, track) => `${track === "academic" ? "المقابلة الأكاديمية" : "المقابلة الإدارية"} (${[x.userName, ...(track === "academic" ? (x.also || []).map((y) => y.userName) : [])].filter(Boolean).join("، ")}): ${x.comment || "تمّت المقابلة"}`;
      const lines = [
        `نتيجة زيارة العميل الجديد — ${REASON_AR[flow.reason]}`,
        ...(a ? [part(a, "academic")] : []),
        ...rated.map((e) => `تقييم ${e.name || e.grade}${e.name && e.grade ? ` (${e.grade})` : ""}: ${RATING_AR[e.rating]}${e.note ? ` — ${e.note}` : ""}`),
        ...(m ? [part(m, "admin")] : []),
        ...(c ? [`مقابلة المحاسبة (${c.userName}): ${PAY_REASON_AR[c.payReason] || ""}${c.exceptionNote ? ` (${c.exceptionNote})` : ""} — ${PAY_RESULT_AR[c.result] || ""}${c.comment ? ` — ${c.comment}` : ""}`] : []),
        ...(visit.tourGuide ? [`القائم بالجولة المدرسية: ${visit.tourGuide}`] : visit.tourGuideSkip?.reason ? [`لا يوجد قائم بالجولة — السبب: ${visit.tourGuideSkip.reason}`] : []),
        ...(skip ? [`تم تخطّي المقابلة الأكاديمية بقرار ${actor.name}`] : []),
        ...(auto ? ["أُنهيت الزيارة تلقائياً بعد انتهاء آخر مقابلة."] : []),
        { sent: "أُرسلت لولي الأمر رسالة شكر وتقييم عبر واتساب.", skipped: "لم تُرسل رسالة التقييم عبر واتساب (القالب أو رقم الجوال غير متاح) — يمكن إرسالها أو نسخ رابطها من زيارات الفروع.", failed: "تعذّر إرسال رسالة التقييم — يمكن إعادة المحاولة من زيارات الفروع." }[fb.wa?.status] || "",
      ].filter(Boolean);
      await db.collection("leads").doc(visit.leadId).collection("activity").add({ type: "VISIT", text: lines.join("\n"), byName: actor.name, byId: actor.uid, at: now }).catch(() => {});
    }
    return fb;
  }
  // Is every meeting of the visit finished, so that nothing is left for reception to do but end it?
  // (The school tour's guide, when the reason needs one, is the only thing reception may still owe.)
  const readyToFinish = (visit) => {
    const flow = visit.flow || {};
    if (visit.status !== "ARRIVED" || flow.doneAt || !flow.reason) return false;
    const need = requiredTracks(flow);
    if (!need.length || !need.every((t) => flow.tracks?.[t]?.userId && flow.tracks[t].doneAt)) return false;
    if (TOUR_REASONS.includes(flow.reason) && !visit.tourGuide && !visit.tourGuideSkip?.reason) return false;
    return true;
  };
  // Ends the visit by itself when nothing is left to wait for. Reads the visit afresh (two officers
  // finishing together must not end it twice) and never fails the action that triggered it.
  async function autoFinish({ visitRef, actor }) {
    try {
      const fresh = { id: visitRef.id, ...((await visitRef.get()).data() || {}) };
      if (!readyToFinish(fresh)) return false;
      await completeVisit({ visitRef, visit: fresh, flow: fresh.flow, actor, now: Timestamp.now(), auto: true });
      return true;
    } catch (err) {
      console.error("visit auto finish", err.message);
      return false;
    }
  }

  out.leadVisitFlow = onCall({ secrets: WA_SECRETS, timeoutSeconds: 60 }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const uid = request.auth.uid;
    const dd = request.data || {};
    const u = (await db.collection("users").doc(uid).get()).data();
    if (!u || u.active === false) throw new HttpsError("permission-denied", "لا تملك صلاحية تنفيذ هذا الإجراء.");
    const visitRef = db.collection("leadVisits").doc(String(dd.visitId || "_"));
    const visit = { id: visitRef.id, ...((await visitRef.get()).data() || {}) };
    if (!visit.parentName && !visit.leadId) throw new HttpsError("not-found", "لم يتم العثور على الزيارة.");
    const platform = hasPage(u, "leads");
    const manage = flowManager(u, visit.branch);
    const flow = visit.flow || {};
    const track = TRACKS.includes(dd.track) ? dd.track : null;
    const actor = { uid, name: u.name || "مستخدم" };
    const now = Timestamp.now();
    // The officer a track was sent to, the branch's principal, platform users.
    const canAct = (t) => platform || flow.tracks?.[t]?.userId === uid || (t === "academic" && alsoOf(flow).some((a) => a.userId === uid)) || (u.isPrincipal === true && coversBranch(u, visit.branch));
    const action = String(dd.action || "");
    if (action === "resend" || action === "link") {
      if (!manage) throw new HttpsError("permission-denied", "رسالة التقييم لموظف الاستقبال أو مدير الفرع.");
      if (visit.status !== "ATTENDED" || !flow.doneAt) throw new HttpsError("failed-precondition", "تُرسل رسالة التقييم بعد إنهاء الزيارة.");
      if (flow.feedback?.submittedAt) throw new HttpsError("failed-precondition", "قيّم ولي الأمر الزيارة بالفعل.");
      if (action === "link") {
        const token = flow.feedback?.token || (await sendFeedback(visitRef, { ...visit, phone: "" }, now)).token;
        return { ok: true, link: `${PUBLIC_APP_URL}/visit-feedback/${token}` };
      }
      const r = await sendFeedback(visitRef, visit, now);
      return { ok: true, wa: r.wa.status, why: r.wa.why || "" };
    }
    // The name of the school-tour guide, typed by hand by reception (any time after the arrival is recorded).
    if (action === "tourGuide") {
      if (!manage) throw new HttpsError("permission-denied", "اسم القائم بالجولة لموظف الاستقبال أو مدير الفرع.");
      const name = str(dd.name, 80);
      // No guide for this tour: allowed only with a written reason (it replaces the name).
      const skipReason = name ? "" : str(dd.skipReason, 200);
      if (!name && dd.skipReason != null && skipReason.length < 3) throw new HttpsError("invalid-argument", "اكتب سبب عدم وجود قائم بالجولة.");
      await visitRef.update({ tourGuide: name, tourGuideByName: actor.name, tourGuideSkip: skipReason ? { reason: skipReason, byName: actor.name, at: now } : null, updatedAt: now });
      if (visit.leadId) {
        await db.collection("leads").doc(visit.leadId).collection("activity").add({ type: "VISIT", text: name ? `القائم بالجولة المدرسية: ${name}` : skipReason ? `لا يوجد قائم بالجولة المدرسية — السبب: ${skipReason}` : "أُزيل اسم القائم بالجولة المدرسية", byName: actor.name, byId: uid, at: now }).catch(() => {});
      }
      // The guide was the last thing missing and every meeting is finished: the visit ends by itself.
      const finished = (name || skipReason) && visit.status === "ARRIVED" ? await autoFinish({ visitRef, actor }) : false;
      return { ok: true, finished };
    }
    // The accountant's part of a finance meeting: why the family came and how it ended. A family that
    // registered is moved to «تم التسجيل» at once. Any user of the accounting page may record it.
    if (action === "accountingMeet") {
      const acc = flow.tracks?.accounting || {};
      if (!(hasPage(u, "accounting") || acc.userId === uid)) throw new HttpsError("permission-denied", "هذه المقابلة لقسم المحاسبة.");
      if (!["ARRIVED", "ATTENDED"].includes(visit.status)) throw new HttpsError("failed-precondition", "أكّد وصول الأسرة أولاً (أو حدّث الصفحة).");
      if (!PAY_REASONS.includes(dd.payReason)) throw new HttpsError("invalid-argument", "اختر سبب المقابلة.");
      if (!PAY_RESULTS.includes(dd.result)) throw new HttpsError("invalid-argument", "اختر هل تم التسجيل أم لا.");
      const comment = str(dd.text, 1000);
      // «استثناء»: what the exception is must be written.
      const exceptionNote = dd.payReason === "EXCEPTION" ? str(dd.exceptionNote, 1000) : "";
      if (dd.payReason === "EXCEPTION" && exceptionNote.length < 3) throw new HttpsError("invalid-argument", "اكتب تفاصيل الاستثناء.");
      const first = !acc.userId;
      await visitRef.update({
        "flow.tracks.accounting": {
          ...acc, userId: acc.userId || uid, userName: acc.userName || actor.name, ...(first ? { notifiedAt: now, notifiedByName: actor.name, notifyCount: 0 } : {}),
          ackAt: acc.ackAt || now, ackByName: acc.ackAt ? acc.ackByName || "" : actor.name, checks: acc.checks || {}, comment,
          payReason: dd.payReason, exceptionNote, result: dd.result, doneAt: now, doneByName: actor.name,
        },
        updatedAt: now,
      });
      let enrolled = false;
      let finished = false;
      if (visit.leadId) {
        const leadRef = db.collection("leads").doc(visit.leadId);
        const lead = (await leadRef.get()).data();
        const text = `مقابلة المحاسبة (${actor.name}): ${PAY_REASON_AR[dd.payReason]}${exceptionNote ? ` (${exceptionNote})` : ""} — ${PAY_RESULT_AR[dd.result]}${comment ? ` — ${comment}` : ""}`;
        await leadRef.collection("activity").add({ type: "VISIT", text, byName: actor.name, byId: uid, at: now }).catch(() => {});
        if (dd.result === "REGISTERED" && lead && lead.stage !== "ENROLLED") {
          await leadRef.update({
            stage: "ENROLLED", stageEnteredAt: now, "stageHistory.ENROLLED": now, enrolledAt: now, sideStatus: null, sideReason: "", nextFollowUp: null, updatedAt: now,
            ...(!lead.visitedAt ? { visitedAt: now } : {}),
          });
          await leadRef.collection("activity").add({ type: "STAGE", stage: "ENROLLED", text: `تم التسجيل — سجّله المحاسب ${actor.name} بعد مقابلة المحاسبة (${PAY_REASON_AR[dd.payReason]})`, byName: actor.name, byId: uid, at: now }).catch(() => {});
          enrolled = true;
          const ids = [].concat(lead.assignedTo || []).filter((x) => typeof x === "string" && x && x !== uid);
          if (ids.length) await notifyUsers(ids, { title: "تم تسجيل طالب جديد", body: `${visit.parentName || ""} — ${visit.students || ""}: سجّله المحاسب ${actor.name}.`, complaintId: visit.leadId, type: "LEAD_NEW" }).catch(() => {});
        }
      }
      // The accounting meeting was the last one: the visit ends by itself.
      if (visit.status === "ARRIVED") finished = await autoFinish({ visitRef, actor });
      return { ok: true, enrolled, finished };
    }
    if (visit.status !== "ARRIVED") throw new HttpsError("failed-precondition", "أكّد وصول الأسرة أولاً (أو حدّث الصفحة).");
    const needTrack = () => {
      if (!track) throw new HttpsError("invalid-argument", "طلب غير صالح.");
      if (!flow.tracks?.[track]?.userId) throw new HttpsError("failed-precondition", "لم يُرسل إشعار لهذا المسؤول بعد.");
      return flow.tracks[track];
    };
    const branchName = async () => (await db.collection("branches").doc(visit.branch || "_").get()).data()?.name || "المدرسة";
    const staffToTell = async () => {
      const users = await loadActiveUsers();
      return users.filter((x) => (x.role === "RECEPTIONIST" || x.isPrincipal === true) && coversBranch(x, visit.branch) && x.id !== uid).map((x) => x.id);
    };

    if (action === "reason") {
      if (!manage) throw new HttpsError("permission-denied", "تحديد سبب الزيارة لموظف الاستقبال.");
      if (!REASONS.includes(dd.reason)) throw new HttpsError("invalid-argument", "اختر سبب الزيارة.");
      // Grades 10–12: the previous certificates must be seen at the academic meeting.
      let needsCerts = (visit.grades || []).some((g) => CERT_STAGES.includes(g));
      if (visit.leadId) {
        const lead = (await db.collection("leads").doc(visit.leadId).get()).data();
        needsCerts = needsCerts || (lead?.students || []).some((s) => CERT_STAGES.includes(s.grade));
      }
      await visitRef.update({ "flow.reason": dd.reason, "flow.reasonAt": now, "flow.reasonByName": actor.name, "flow.needsCerts": needsCerts, updatedAt: now });
      return { ok: true };
    }

    // Another academic officer joins the academic meeting (optional): notified like the first one, then he may
    // confirm receipt and run the meeting with him (one comment, one evaluation, one «finish» for the meeting).
    if (action === "addAlso" || action === "removeAlso") {
      if (!manage) throw new HttpsError("permission-denied", "إشعار المسؤولين لموظف الاستقبال.");
      const main = flow.tracks?.academic;
      if (!main?.userId) throw new HttpsError("failed-precondition", "أشعر الأكاديمي الأول أولاً.");
      if (main.doneAt) throw new HttpsError("failed-precondition", "أنهى الأكاديمي مقابلته.");
      const list = alsoOf(flow);
      if (action === "removeAlso") {
        await visitRef.update({ "flow.tracks.academic.also": list.filter((a) => a.userId !== dd.userId), updatedAt: now });
        return { ok: true };
      }
      if (list.length >= MAX_ALSO) throw new HttpsError("failed-precondition", `الحد الأقصى ${MAX_ALSO} أكاديميين إضافيين.`);
      const pool = staffPool(await loadActiveUsers(), visit.branch, "academic");
      const target = pool.find((x) => x.id === dd.userId);
      if (!target) throw new HttpsError("invalid-argument", "اختر الأكاديمي من القائمة.");
      if (target.id === main.userId || list.some((a) => a.userId === target.id)) throw new HttpsError("failed-precondition", "هذا الأكاديمي مضاف بالفعل.");
      const wa = await sendStaffWa(target, { visit, branchName: await branchName(), track: "academic", reason: flow.reason });
      await visitRef.update({
        "flow.tracks.academic.also": [...list, { userId: target.id, userName: target.name || "", notifiedAt: now, notifiedByName: actor.name, wa: { status: wa.status, at: wa.at, ...(wa.error ? { error: wa.error } : {}), ...(wa.why ? { why: wa.why } : {}) }, ackAt: null, ackByName: "" }],
        updatedAt: now,
      });
      await notifyUsers([target.id], {
        title: "عميل جديد ينتظر في الاستقبال",
        body: `${visit.queueNo ? `رقم ${visit.queueNo} — ` : ""}${visit.parentName || ""} — ${visit.students || ""} — ${REASON_AR[flow.reason]}. المطلوب المشاركة في المقابلة ${MEETING_AR.academic} مع ${main.userName || "الأكاديمي"}؛ أكّد الاستلام من «زيارات الفروع».`,
        complaintId: visitRef.id, type: "LEAD_VISIT_TRACK",
      }).catch(() => {});
      return { ok: true, wa: wa.status, why: wa.why || "" };
    }

    if (action === "notify") {
      if (!manage) throw new HttpsError("permission-denied", "إشعار المسؤولين لموظف الاستقبال.");
      if (!flow.reason) throw new HttpsError("failed-precondition", "اختر سبب الزيارة أولاً.");
      if (!track) throw new HttpsError("invalid-argument", "طلب غير صالح.");
      const prev = flow.tracks?.[track] || {};
      if (prev.doneAt) throw new HttpsError("failed-precondition", "أنهى المسؤول مقابلته.");
      const pool = staffPool(await loadActiveUsers(), visit.branch, track);
      const target = pool.find((x) => x.id === dd.userId);
      if (!target) throw new HttpsError("invalid-argument", `اختر المسؤول ${TRACK_AR[track]} من قائمة الفرع.`);
      const same = prev.userId === target.id;
      const names = await branchName();
      const wa = await sendStaffWa(target, { visit, branchName: names, track, reason: flow.reason });
      await visitRef.update({
        [`flow.tracks.${track}`]: {
          ...(same ? prev : { also: prev.also || [] }), userId: target.id, userName: target.name || "", notifiedAt: now, notifiedByName: actor.name, notifyCount: (same ? prev.notifyCount || 0 : 0) + 1,
          wa: { status: wa.status, at: wa.at, ...(wa.error ? { error: wa.error } : {}), ...(wa.why ? { why: wa.why } : {}) }, ...(same ? {} : { ackAt: null, ackByName: "", checks: {}, comment: "", evals: {} }),
        },
        updatedAt: now,
      });
      await notifyUsers([target.id], {
        title: "عميل جديد ينتظر في الاستقبال",
        body: `${visit.queueNo ? `رقم ${visit.queueNo} — ` : ""}${visit.parentName || ""} — ${visit.students || ""} — ${REASON_AR[flow.reason]}. المطلوب المقابلة ${MEETING_AR[track]}؛ ${track === "accounting" ? "أكّد الاستلام وسجّل النتيجة من صفحة المحاسبة." : "أكّد الاستلام من «زيارات الفروع»."}`,
        complaintId: visitRef.id, type: "LEAD_VISIT_TRACK",
      }).catch(() => {});
      return { ok: true, wa: wa.status, why: wa.why || "" };
    }

    if (action === "ack") {
      const x = needTrack();
      if (!canAct(track)) throw new HttpsError("permission-denied", "التأكيد للمسؤول الذي وصله الإشعار.");
      // An extra academic confirms his own receipt (and starts the meeting when nobody has yet).
      const mineAlso = track === "academic" && flow.tracks.academic.userId !== uid ? alsoOf(flow).find((a) => a.userId === uid) : null;
      if (mineAlso) {
        await visitRef.update({
          "flow.tracks.academic.also": alsoOf(flow).map((a) => (a.userId === uid && !a.ackAt ? { ...a, ackAt: now, ackByName: actor.name } : a)),
          ...(x.ackAt ? {} : { "flow.tracks.academic.ackAt": now, "flow.tracks.academic.ackByName": actor.name }), updatedAt: now,
        });
        return { ok: true };
      }
      if (!x.ackAt) await visitRef.update({ [`flow.tracks.${track}.ackAt`]: now, [`flow.tracks.${track}.ackByName`]: actor.name, updatedAt: now });
      return { ok: true };
    }

    if (action === "evaluate" || action === "check" || action === "comment" || action === "done" || action === "reopen") {
      const x = needTrack();
      if (!canAct(track)) throw new HttpsError("permission-denied", "هذه المقابلة للمسؤول الذي وصله الإشعار.");
      const base = { [`flow.tracks.${track}.ackAt`]: x.ackAt || now, [`flow.tracks.${track}.ackByName`]: x.ackAt ? x.ackByName || "" : actor.name, updatedAt: now };
      if (action === "reopen") {
        if (!x.doneAt) return { ok: true };
        await visitRef.update({ ...base, [`flow.tracks.${track}.doneAt`]: null, [`flow.tracks.${track}.doneByName`]: "" });
        return { ok: true };
      }
      if (x.doneAt) throw new HttpsError("failed-precondition", "أنهيتَ هذه المقابلة — أعد فتحها للتعديل.");
      if (track === "accounting") throw new HttpsError("failed-precondition", "سجّل مقابلة المحاسبة بسببها ونتيجتها.");
      if (action === "evaluate") {
        if (track !== "academic") throw new HttpsError("invalid-argument", "تقييم الطلاب للمسؤول الأكاديمي.");
        const kid = (await visitKids(db, visit)).find((k) => k.key === dd.key);
        if (!kid) throw new HttpsError("invalid-argument", "الطالب غير موجود في هذه الزيارة (حدّث الصفحة).");
        if (dd.rating && !RATINGS.includes(dd.rating)) throw new HttpsError("invalid-argument", "تقييم غير صالح.");
        await visitRef.update({ ...base, [`flow.tracks.academic.evals.${kid.key}`]: { rating: dd.rating || "", note: str(dd.note, 300), name: kid.name, grade: kid.grade } });
        return { ok: true };
      }
      if (action === "check") {
        const key = String(dd.key || "");
        if (!checksOf(track, flow.needsCerts).includes(key)) throw new HttpsError("invalid-argument", "بند غير صالح.");
        await visitRef.update({ ...base, [`flow.tracks.${track}.checks.${key}`]: dd.value !== false });
        return { ok: true };
      }
      if (action === "comment") {
        await visitRef.update({ ...base, [`flow.tracks.${track}.comment`]: str(dd.text, 1000) });
        return { ok: true };
      }
      // done
      const comment = dd.text != null ? str(dd.text, 1000) : x.comment || "";
      if (track === "academic" && comment.trim().length < 3) throw new HttpsError("invalid-argument", "اكتب تعليق الأكاديمي عن المقابلة.");
      if (track === "academic") {
        const left = (await visitKids(db, visit)).filter((k) => !x.evals?.[k.key]?.rating);
        if (left.length) throw new HttpsError("failed-precondition", `قيّم كل طالب قبل إنهاء المقابلة: ${left.map((k) => k.name || k.grade).join("، ")}`);
      }
      await visitRef.update({ ...base, [`flow.tracks.${track}.comment`]: comment, [`flow.tracks.${track}.doneAt`]: now, [`flow.tracks.${track}.doneByName`]: actor.name });
      const after = { ...flow, tracks: { ...flow.tracks, [track]: { ...x, doneAt: now } } };
      if (requiredTracks(after).every((t) => after.tracks?.[t]?.doneAt)) {
        // The last meeting is finished: the visit ends by itself (only a missing school-tour guide keeps it waiting).
        if (await autoFinish({ visitRef, actor })) return { ok: true, finished: true };
        const to = await staffToTell();
        if (to.length) {
          const needGuide = TOUR_REASONS.includes(flow.reason) && !visit.tourGuide && !visit.tourGuideSkip?.reason;
          await notifyUsers(to, { title: "اكتملت مقابلات العميل الجديد", body: `${visit.parentName || ""} — ${visit.students || ""}. ${needGuide ? "اكتب اسم القائم بالجولة المدرسية لإنهاء الزيارة." : "يمكنك الآن إنهاء الزيارة."}`, complaintId: visitRef.id, type: "LEAD_VISIT_TRACK_DONE" }).catch(() => {});
        }
      }
      return { ok: true };
    }

    if (action === "finish") {
      if (!manage) throw new HttpsError("permission-denied", "إنهاء الزيارة لموظف الاستقبال أو مدير الفرع.");
      if (!flow.reason) throw new HttpsError("failed-precondition", "اختر سبب الزيارة.");
      // The owner / a system admin may end the visit without the academic meeting.
      const skip = dd.skipAcademic === true && !flow.tracks?.academic?.doneAt;
      if (skip && !canOverrideVisit(u)) throw new HttpsError("permission-denied", "تخطّي المقابلة الأكاديمية للمالك ومدير النظام فقط.");
      const need = requiredTracks(flow).filter((t) => !(skip && t === "academic"));
      const notNotified = need.filter((t) => !flow.tracks?.[t]?.userId);
      if (notNotified.length) throw new HttpsError("failed-precondition", `أشعر المسؤول ${TRACK_AR[notNotified[0]]} أولاً.`);
      const open = need.filter((t) => !flow.tracks[t].doneAt);
      if (open.length) throw new HttpsError("failed-precondition", `لم ينهِ المسؤول ${TRACK_AR[open[0]]} مقابلته بعد.`);
      // The school tour: the guide's name (typed by reception) or a written reason for having none.
      if (TOUR_REASONS.includes(flow.reason) && !visit.tourGuide && !visit.tourGuideSkip?.reason) throw new HttpsError("failed-precondition", "اكتب اسم القائم بالجولة المدرسية (أو سبب عدم وجوده) قبل إنهاء الزيارة.");
      const fb = await completeVisit({ visitRef, visit, flow, actor, now, skip });
      return { ok: true, feedback: fb.wa?.status || "" };
    }

    throw new HttpsError("invalid-argument", "طلب غير صالح.");
  });

  // --- the parent's rating page (/visit-feedback/:token) ---------------------
  async function findByToken(token) {
    if (!/^[a-f0-9]{32}$/.test(token)) throw new HttpsError("not-found", "رابط التقييم غير صالح.");
    const snap = await db.collection("leadVisits").where("flow.feedback.token", "==", token).limit(1).get();
    const doc = snap.docs[0];
    if (!doc) throw new HttpsError("not-found", "رابط التقييم غير صالح.");
    const v = { id: doc.id, ...doc.data() };
    const at = ms(v.flow?.feedback?.createdAt);
    if (!v.flow?.doneAt || (at && Date.now() - at > FB_TTL_DAYS * 86400e3 && !v.flow.feedback.submittedAt)) throw new HttpsError("failed-precondition", "انتهت صلاحية رابط التقييم.");
    return { ref: doc.ref, v };
  }

  out.visitFeedbackGet = onCall(async (request) => {
    const { v } = await findByToken(String(request.data?.token || "").trim());
    const f = v.flow;
    const branch = (await db.collection("branches").doc(v.branch || "_").get()).data()?.name || "";
    return {
      branch, dayKey: v.dayKey || "", reason: f.reason || "", parent: String(v.parentName || "").split(/\s+/)[0] || "",
      criteria: feedbackCriteria(f),
      officers: Object.fromEntries(RATED_TRACKS.filter((t) => f.tracks?.[t]?.doneAt).map((t) => [t, f.tracks[t].userName || ""])),
      submitted: !!f.feedback?.submittedAt,
    };
  });

  out.visitFeedbackSubmit = onCall(async (request) => {
    const dd = request.data || {};
    const { ref, v } = await findByToken(String(dd.token || "").trim());
    const f = v.flow;
    if (f.feedback?.submittedAt) throw new HttpsError("failed-precondition", "وصلنا تقييمكم سابقاً، شكراً لكم.");
    const ratings = {};
    for (const k of feedbackCriteria(f)) {
      const n = Number(dd.ratings?.[k]);
      if (Number.isInteger(n) && n >= 1 && n <= 5) ratings[k] = n;
    }
    if (!ratings.overall) throw new HttpsError("invalid-argument", "اختر تقييمكم العام للزيارة.");
    const intent = INTENTS.includes(dd.intent) ? dd.intent : "";
    const comment = str(dd.comment, 1000);
    const vals = Object.values(ratings);
    const avg = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
    const now = Timestamp.now();
    await ref.update({
      "flow.feedback.ratings": ratings, "flow.feedback.avg": avg, "flow.feedback.intent": intent, "flow.feedback.comment": comment, "flow.feedback.submittedAt": now, updatedAt: now,
    });
    const low = ratings.overall <= 2 || avg < 3 || intent === "NO";
    if (v.leadId) {
      const detail = Object.entries(ratings).map(([k, n]) => `${FB_AR[k]} ${n}`).join(" — ");
      const text = [`تقييم ولي الأمر للزيارة: ${avg} / 5`, detail, intent ? `نيّة التسجيل: ${INTENT_AR[intent]}` : "", comment ? `تعليق ولي الأمر: ${comment}` : ""].filter(Boolean).join("\n");
      await db.collection("leads").doc(v.leadId).collection("activity").add({ type: "FEEDBACK", text, byName: "ولي الأمر (رابط التقييم)", byId: null, at: now }).catch(() => {});
    }
    // The lead's officer hears of every rating; reception and the principal
    // only when it is low (or the family does not mean to register).
    const ids = new Set();
    if (v.leadId) {
      const lead = (await db.collection("leads").doc(v.leadId).get()).data() || {};
      [].concat(lead.assignedTo || []).forEach((x) => typeof x === "string" && ids.add(x));
    }
    if (low) (await loadActiveUsers()).filter((x) => (x.role === "RECEPTIONIST" || x.isPrincipal === true) && coversBranch(x, v.branch)).forEach((x) => ids.add(x.id));
    if (ids.size) {
      await notifyUsers([...ids], {
        title: low ? "تقييم منخفض من ولي أمر بعد الزيارة" : "وصل تقييم ولي أمر بعد الزيارة",
        body: `${v.parentName || ""} — ${v.students || ""}: ${avg} / 5${intent ? ` — ${INTENT_AR[intent]}` : ""}${comment ? ` — ${comment.slice(0, 120)}` : ""}`,
        complaintId: ref.id, type: "LEAD_VISIT_FEEDBACK",
      }).catch(() => {});
    }
    return { ok: true };
  });

  // --- «المحاسبة»: the new customers who want the accounting desk ----------------
  // The page of users.platformPages.accounting: families waiting at the branch
  // (or met in the last two weeks) whose visit reason is the finance meeting or
  // whose visit was sent to an accountant. They see the family's visit only (never
  // the lead's file) and record why the family came and how it ended
  // (action «accountingMeet» of leadVisitFlow).
  out.accountingDesk = onCall(async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const uid = request.auth.uid;
    const u = (await db.collection("users").doc(uid).get()).data();
    if (!u || u.active === false || !hasPage(u, "accounting")) throw new HttpsError("permission-denied", "غير مصرح.");
    const all = hasPlatform(u);
    // The page's day search: { day } (one past day) — otherwise the last two weeks.
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(request.data?.day || "")) ? String(request.data.day) : "";
    const snap = await db.collection("leadVisits").where("dayKey", ">=", day || riyadhDay(-14)).where("dayKey", "<=", day || riyadhDay(1)).get();
    const rows = snap.docs.map((x) => ({ id: x.id, ...x.data() }))
      .filter((v) => ["ARRIVED", "ATTENDED"].includes(v.status) && (v.flow?.reason === "FINANCE" || v.flow?.tracks?.accounting?.userId))
      .filter((v) => all || coversBranch(u, v.branch) || v.flow?.tracks?.accounting?.userId === uid)
      .map((v) => {
        const x = v.flow?.tracks?.accounting || null;
        return {
          id: v.id, branch: v.branch || "", status: v.status, queueNo: v.queueNo || null, dayKey: v.dayKey || "", at: ms(v.at), arrivedAt: ms(v.arrivedAt), metAt: ms(v.metAt),
          parent: String(v.parentName || "").slice(0, 80), students: String(v.students || "").slice(0, 120), phone: String(v.phone || "").slice(0, 20),
          reason: v.flow?.reason || "", mine: x?.userId === uid,
          acc: x ? {
            userName: x.userName || "", notifiedAt: ms(x.notifiedAt), ackAt: ms(x.ackAt), doneAt: ms(x.doneAt), doneByName: x.doneByName || "",
            payReason: x.payReason || "", exceptionNote: x.exceptionNote || "", result: x.result || "", comment: x.comment || "",
          } : null,
        };
      })
      // Waiting families first (by queue number, then arrival), then the finished ones, newest first.
      .sort((a, b) => (a.acc?.doneAt ? 1 : 0) - (b.acc?.doneAt ? 1 : 0) || (a.acc?.doneAt ? (b.acc.doneAt - a.acc.doneAt) : (a.dayKey.localeCompare(b.dayKey) || (a.queueNo || 9999) - (b.queueNo || 9999) || (a.arrivedAt || 0) - (b.arrivedAt || 0))));
    return { rows };
  });

  // --- the parents' ratings, for «متابعة التسجيلات» --------------------------
  // One lean row per visit that took place (status ATTENDED; the window is the
  // time the family was met): whether the visit went through the new flow, whether
  // the rating link went out, and the parent's answer when there is one. Staff of
  // the platform only: the page lists who rated, what they intend and who did not
  // answer (the parent's name, students and mobile are there to follow up).
  // The page does the counting (filters, branches, the file's stage).
  out.enrollVisitFeedback = onCall({ timeoutSeconds: 120, memory: "512MiB" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!u || u.active === false || !hasPage(u, "leads")) throw new HttpsError("permission-denied", "غير مصرح.");
    const since = Math.max(Number(request.data?.since) || 0, Date.now() - 800 * 86400e3);
    const until = Number(request.data?.until) > 0 ? Number(request.data.until) : 0;
    const snap = await db.collection("leadVisits").where("status", "==", "ATTENDED").get();
    const when = (v) => ms(v.metAt) || ms(v.flow?.doneAt) || ms(v.at) || 0;
    const kept = snap.docs.map((x) => ({ id: x.id, ...x.data() })).filter((v) => when(v) >= since && (!until || when(v) <= until)).sort((a, b) => when(b) - when(a));
    const rows = kept.slice(0, 3000).map((v) => {
      const f = v.flow?.feedback || {};
      return {
        id: v.id, leadId: v.leadId || "", branch: v.branch || "", at: when(v), doneAt: ms(v.flow?.doneAt), flowDone: !!v.flow?.doneAt,
        sent: !!f.token, submittedAt: ms(f.submittedAt),
        parent: String(v.parentName || "").slice(0, 60), students: String(v.students || "").slice(0, 80), phone: String(v.phone || "").slice(0, 20),
        ...(f.submittedAt ? { avg: f.avg ?? null, ratings: f.ratings || {}, intent: f.intent || "", comment: String(f.comment || "").slice(0, 600) } : {}),
      };
    });
    return { rows, truncated: kept.length > 3000 };
  });

  return out;
};
module.exports.REASONS = REASONS;
module.exports.PAY_REASONS = PAY_REASONS;
module.exports.REASON_AR = REASON_AR;
module.exports.CHECKS = CHECKS;
module.exports.PARENT_LINE = PARENT_LINE;
module.exports.flowOut = flowOut;
module.exports.staffPool = staffPool;
module.exports.kidKey = kidKey;
module.exports.visitKids = visitKids;
module.exports.splitFamilyFiles = splitFamilyFiles;
module.exports.RATINGS = RATINGS;
module.exports.alsoOf = alsoOf;
