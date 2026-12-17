// «طلبات السحب» — a parent asks to withdraw a student's file through the
// public link /withdraw (or its QR): the student's national ID is enough to
// fill the official form (the receipt goes to the parent mobile on the
// student's record, so the real parent always hears of it), with brothers and
// sisters in the same request and the parent's signature on screen.
//
// Each student gets a request, assigned to the branch's principals and
// academic specialists. They must call or meet the parent (the result is
// written) before deciding: approve, a pause to think (call again at a set
// time), requests that need the CEO's decision (recorded by upper-management
// users given the permission), or the parent changes their mind (the student
// stays). A request is approved only by upper management (the owner or
// perms.withdrawExec) and only after the branch's administrative manager and
// academic manager have signed it by hand, with a comment written after the
// contact with the parent («signoff»): the branch's «APPROVE» decision sends
// the request, with that sign-off, to upper management (status EXEC).
// The parent may still change their mind after the decision (even once approved,
// until the file is handed over): «retract» ends the request as RETAINED, with a
// written note, and tells the branch, upper management and the files team.
// An approved request goes to the files team (perms.withdrawFiles),
// who prepare the file; the parent is told when it is ready, brings the new
// school's acceptance letter and signs for the file, and the student moves
// from the current students to «الطلاب المنسحبون».
//   withdrawals/{id}          one student's request
//   withdrawnStudents/{nid}   the students who left (read by platform users)
//   withdrawVerify/{nid}      wrong-ID throttle of the public link
// Written only here (firestore.rules deny `withdrawals` and `withdrawVerify`).

// Several reasons can be picked. HEALTH is no longer offered (old requests keep it).
const REASONS = ["RELOCATION", "ABROAD", "FINAL_EXIT", "FEES", "ACADEMIC", "TRANSPORT", "DISTANCE", "OTHER_SCHOOL", "COMMUNICATION", "SCHOOL_NOTES", "OTHER"];
const REASON_AR = {
  RELOCATION: "الانتقال من المدينة", ABROAD: "السفر خارج المملكة", FINAL_EXIT: "الخروج النهائي", FEES: "الرسوم الدراسية", ACADEMIC: "المستوى الأكاديمي", TRANSPORT: "النقل المدرسي",
  DISTANCE: "بُعد المسافة", OTHER_SCHOOL: "الانتقال لمدرسة أخرى", COMMUNICATION: "صعوبة في التواصل مع المدرسة", HEALTH: "أسباب صحية", SCHOOL_NOTES: "ملاحظات على المدرسة", OTHER: "أخرى",
};
// Reasons that take the family away: the destination is asked (and the new school is not required).
const TRAVEL_REASONS = ["ABROAD", "FINAL_EXIT"];
const RELATIONS = ["FATHER", "MOTHER", "GUARDIAN"];
const CONTACT_TIMES = ["MORNING", "EVENING", "ANY"];
const ACTIVE = ["NEW", "THINKING", "EXEC", "APPROVED", "READY"];
const DECISIONS = ["APPROVE", "THINK", "EXEC", "RETAIN"];
// The statuses in which the parent can still withdraw their request (the file is not handed over yet).
const RETRACTABLE = ["EXEC", "APPROVED", "READY"];

module.exports = function withdrawalsModule(d) {
  const {
    db, Timestamp, FieldValue, HttpsError, onCall, onSchedule, str, callerHasBranch, callerAll, normalizeDigits, studentGrade, studentSection,
    branchResolver, notifyUsers, loadActiveUsers, nextRecordNumber, uploadPublicAttachment, getBucket, coversStage, coversCurriculum, hasPlatform, hasPage,
    taqnyatSend, waParam, toIntlNumber, WA_API_ENABLED, WA_SECRETS = [], PUBLIC_APP_URL = "", SCHOOL_NAME = "",
  } = d;
  const out = {};
  const col = () => db.collection("withdrawals");
  const ms = (ts) => (ts?.toMillis ? ts.toMillis() : typeof ts === "number" ? ts : 0);
  const cleanId = (v) => normalizeDigits(v).replace(/\D/g, "");
  const phone05 = (v) => { const x = cleanId(v); return x.startsWith("966") ? `0${x.slice(3)}` : x; };
  const dayRe = /^\d{4}-\d{2}-\d{2}$/;
  const branchNames = async () => Object.fromEntries((await db.collection("branches").get()).docs.map((x) => [x.id, x.data().name || x.id]));
  const logEntry = (u, action, extra = {}) => ({ at: Timestamp.now(), by: u?.uid || "", byName: u?.name || "", action, ...extra });

  // --- who ------------------------------------------------------------------
  const isAcademic = (u) => u.role === "SPECIALIST" && u.department === "ACADEMIC";
  const isAdmin = (u) => u.role === "ADMIN" || u.isOwner === true;
  const full = (u) => isAdmin(u) || hasPage(u, "withdrawals");
  const filesTeam = (u) => full(u) || u.perms?.withdrawFiles === true;
  const execTeam = (u) => full(u) || u.perms?.withdrawExec === true;
  // Who may approve a withdrawal: upper management only — the owner and the
  // users given perms.withdrawExec, never the other platform / admin permissions.
  const approveTeam = (u) => u.isOwner === true || u.perms?.withdrawExec === true;
  // The section: the platform's users, principals and academics, the files
  // team and the CEO-decision holders.
  const seesSection = (u) => u && u.active !== false && (full(u) || u.isPrincipal === true || isAcademic(u) || filesTeam(u) || execTeam(u));
  const assigned = (u, r) => (r.assignedTo || []).includes(u.uid);
  const inBranch = (u, r) => callerHasBranch(u, r.student?.branch);
  const handles = (u, r) => full(u) || assigned(u, r) || ((u.isPrincipal === true || isAcademic(u)) && inBranch(u, r));
  const seesRequest = (u, r) => handles(u, r)
    || (filesTeam(u) && ["APPROVED", "READY", "HANDED"].includes(r.status) && (callerAll(u) || inBranch(u, r)))
    || (execTeam(u) && (r.status === "EXEC" || !!r.exec));
  async function caller(request) {
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!seesSection(u)) throw new HttpsError("permission-denied", "لا تملك صلاحية «طلبات السحب».");
    return { uid: request.auth.uid, ...u };
  }
  // The branch's principals and academic specialists who cover the grade and curriculum
  // (all of them when none covers it); the platform's users when the branch has none.
  async function assigneesFor(student) {
    const users = await loadActiveUsers();
    const inB = (u) => u.access === "all" || (u.branches || []).includes(student.branch) || u.branch === student.branch;
    const pick = (pred) => {
      const list = users.filter((u) => pred(u) && inB(u));
      const covering = list.filter((u) => coversStage(u, student.grade) && coversCurriculum(u, student.section));
      return covering.length ? covering : list;
    };
    let list = [...pick((u) => u.isPrincipal === true), ...pick(isAcademic)];
    if (!list.length) list = users.filter((u) => hasPlatform(u));
    const seen = new Set();
    return list.filter((u) => !seen.has(u.id) && seen.add(u.id)).map((u) => ({ id: u.id, name: u.name || "" }));
  }
  const usersWith = async (perm, branch) => (await loadActiveUsers()).filter((u) => u.perms?.[perm] === true && (callerAll(u) || callerHasBranch(u, branch))).map((u) => u.id);
  const approvers = async () => (await loadActiveUsers()).filter((u) => u.isOwner === true || u.perms?.withdrawExec === true).map((u) => u.id);
  const person = (v, label) => {
    const name = str(v?.name, 120);
    const sig = v?.signature;
    if (name.length < 3) throw new HttpsError("invalid-argument", `اكتب اسم ${label}.`);
    if (!sig?.base64Data || sig.mimeType !== "image/png" || sig.base64Data.length < 800) throw new HttpsError("invalid-argument", `توقيع ${label} بخط اليد مطلوب.`);
    return { name, sig };
  };
  // The branch's administrative manager and academic manager sign by hand
  // (PNG from the signature pad) → what is stored on the request.
  async function captureSignoff(dd, id, comment, u, now) {
    if (str(comment, 2000).length < 3) throw new HttpsError("invalid-argument", "اكتب تعليقك بعد التواصل مع ولي الأمر قبل رفع الطلب للاعتماد.");
    const adm = person(dd.signoff?.admin, "المدير الإداري");
    const aca = person(dd.signoff?.academic, "المدير الأكاديمي");
    const bucket = getBucket();
    const [a, b] = await Promise.all([
      uploadPublicAttachment(bucket, `withdrawals/${id}`, { fileName: "signoff-admin.png", mimeType: "image/png", base64Data: adm.sig.base64Data }),
      uploadPublicAttachment(bucket, `withdrawals/${id}`, { fileName: "signoff-academic.png", mimeType: "image/png", base64Data: aca.sig.base64Data }),
    ]);
    return { comment: str(comment, 2000), admin: { name: adm.name, signature: a }, academic: { name: aca.name, signature: b }, at: now, by: u.uid, byName: u.name || "" };
  }

  // --- WhatsApp ---------------------------------------------------------------
  // Template «withdrawalNotice» (or the support / meeting notice — same five
  // variables): {{1}} student, {{2}} the request, {{3}} branch, {{4}} the
  // message, {{5}} the link; and the "contact the branch" button.
  const LINES = {
    received: "تم استلام طلب سحب ملف الطالب/ة، وسيتواصل معكم مدير المدرسة أو المختص الأكاديمي في الفرع قريباً.",
    approved: "تم اعتماد طلب سحب ملف الطالب/ة، وجاري تجهيز ملف الطالب. ستصلكم رسالة حين يكون الملف جاهزاً، ويُرجى إحضار خطاب القبول من المدرسة الجديدة عند الاستلام.",
    ready: "ملف الطالب/ة جاهز للاستلام من الفرع. يُرجى إحضار خطاب القبول من المدرسة الجديدة، ويُسلَّم الملف لولي الأمر أو من يفوضه رسمياً مقابل التوقيع على إقرار الاستلام.",
  };
  async function sendWa(ref, r, kind) {
    const to = toIntlNumber(r.registeredPhone || r.parent?.phone);
    const set = async (v) => ref.update({ [`wa.${kind}`]: v }).catch(() => {});
    if (!WA_API_ENABLED || !taqnyatSend || !to) return set({ status: "skipped", at: Timestamp.now() });
    const ws = (await db.collection("settings").doc("whatsappApi").get()).data() || {};
    const t = ws.templates || {};
    const name = t.withdrawalNotice || t.supportNotice || t.meetingNotice;
    if (!ws.enabled || !name) return set({ status: "skipped", at: Timestamp.now() });
    const names = await branchNames();
    try {
      await taqnyatSend({
        to, type: "template", template: { name, language: { code: ws.language || "ar" } },
        components: [
          { type: "body", parameters: [r.student.name, `طلب سحب الملف رقم ${r.code}`, names[r.student.branch] || r.student.branch, LINES[kind], `${PUBLIC_APP_URL}/withdraw`].map((v) => ({ type: "text", text: waParam(v) })) },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: `BR-${r.student.branch || ""}${r.student.section ? `-${r.student.section}` : ""}` }] },
        ],
      }, { kind: "withdrawal", requestId: ref.id });
      await set({ status: "sent", at: Timestamp.now() });
    } catch (err) {
      await set({ status: "failed", error: String(err.message || err).slice(0, 300), at: Timestamp.now() });
    }
  }

  // --- the public link ------------------------------------------------------
  async function guard(nid) {
    const ref = db.collection("withdrawVerify").doc(nid || "_");
    const g = (await ref.get()).data() || {};
    const recent = g.lastAt && Date.now() - ms(g.lastAt) < 3600e3;
    if (recent && (g.failures || 0) >= 8) throw new HttpsError("resource-exhausted", "محاولات كثيرة، حاول بعد ساعة أو تواصل مع الفرع.");
    return { fail: async (message) => { await ref.set({ failures: (recent ? g.failures || 0 : 0) + 1, lastAt: Timestamp.now() }); throw new HttpsError("not-found", message); }, ok: async () => { if (g.failures) await ref.delete(); } };
  }
  async function findStudent(raw) {
    const nid = cleanId(raw);
    if (!/^\d{8,15}$/.test(nid)) throw new HttpsError("invalid-argument", "أدخل رقم هوية الطالب/ة صحيحاً.");
    const g = await guard(nid);
    const snap = await db.collection("students").doc(nid).get();
    const s = snap.exists ? snap.data() : null;
    if (!s || s.active === false) return g.fail("لم يتم العثور على الطالب/ة في سجلات المدرسة. تأكد من رقم الهوية أو تواصل مع الفرع.");
    if (s.withdrawn) return g.fail("سُحب ملف هذا الطالب/ة من المدرسة مسبقاً.");
    await g.ok();
    const branchOf = await branchResolver();
    return {
      id: nid, name: s.nameAr || s.name || "", nameEn: s.name || "", grade: studentGrade(s), gradeName: s.gradeName || "", className: s.className || "",
      branch: branchOf(s), section: studentSection(s), registeredPhone: phone05(s.mobile),
    };
  }
  const activeOf = async (nid) => (await col().where("student.id", "==", nid).where("status", "in", ACTIVE).limit(1).get()).docs[0] || null;
  const mask = (v, keep = 4) => { const x = String(v || ""); return x.length > keep ? `${"•".repeat(Math.max(0, x.length - keep))}${x.slice(-keep)}` : x; };
  // The parent's view of a request: where it is, without staff notes.
  const parentTrack = (x) => ({
    code: x.code, status: x.status, createdAt: ms(x.createdAt), studentName: x.student.name, decidedAt: ms(x.decision?.at), readyAt: ms(x.file?.readyAt), handedAt: ms(x.handover?.at),
    meetingAt: ms(x.meeting?.at), meetingNote: x.meeting?.note || "",
  });
  // The official form (the parent's own copy masks the IDs and the mobile).
  const formOut = (x, { masked = false, siblings = [] } = {}) => ({
    code: x.code, createdAt: ms(x.createdAt), branch: x.student.branch, branchName: x.branchName || "", academicYear: x.academicYear || "",
    parent: { ...x.parent, nationalId: masked ? mask(x.parent.nationalId) : x.parent.nationalId, phone: masked ? mask(x.parent.phone) : x.parent.phone, altPhone: masked ? mask(x.parent.altPhone) : x.parent.altPhone },
    students: [x, ...siblings].map((y) => ({ code: y.code, name: y.student.name, id: masked ? mask(y.student.id) : y.student.id, gradeName: y.student.gradeName, className: y.student.className, section: y.student.section, branchName: y.branchName || "" })),
    reasons: x.reasons, reasonNote: x.reasonNote, newSchool: x.newSchool, destination: x.destination || "", expectedDate: x.expectedDate, contactTime: x.contactTime,
    signatureUrl: x.signature?.fileUrl || "", signedAt: ms(x.signedAt), source: x.source || "LINK",
  });

  out.withdrawalLookup = onCall(async (request) => {
    const st = await findStudent(request.data?.studentId);
    const names = await branchNames();
    const act = await activeOf(st.id);
    return {
      student: { id: st.id, name: st.name, gradeName: st.gradeName, className: st.className, branchName: names[st.branch] || "", section: st.section },
      active: act ? parentTrack(act.data()) : null,
    };
  });

  // The parent's signed copy, again from the link (student ID + request number).
  out.withdrawalParentForm = onCall(async (request) => {
    const nid = cleanId(request.data?.studentId);
    const code = str(request.data?.code, 40);
    const snap = await col().where("code", "==", code).limit(1).get();
    const x = snap.docs[0]?.data();
    if (!x || x.student.id !== nid) throw new HttpsError("not-found", "لم يتم العثور على الطلب.");
    const sib = (x.siblings || []).filter((s) => s.id !== snap.docs[0].id);
    const sibs = sib.length ? (await db.getAll(...sib.map((s) => col().doc(s.id)))).filter((y) => y.exists).map((y) => y.data()) : [];
    return formOut(x, { masked: true, siblings: sibs });
  });

  out.withdrawalSubmit = onCall({ secrets: WA_SECRETS, timeoutSeconds: 120 }, async (request) => {
    const dd = request.data || {};
    const ids = [...new Set((Array.isArray(dd.students) ? dd.students : []).map(cleanId).filter(Boolean))].slice(0, 6);
    if (!ids.length) throw new HttpsError("invalid-argument", "أضف الطالب/ة المطلوب سحب ملفه.");
    const p = dd.parent || {};
    const parent = {
      name: str(p.name, 120), relation: RELATIONS.includes(p.relation) ? p.relation : "", nationalId: cleanId(p.nationalId).slice(0, 15),
      phone: phone05(p.phone), altPhone: phone05(p.altPhone),
    };
    if (parent.name.split(/\s+/).filter(Boolean).length < 2) throw new HttpsError("invalid-argument", "اكتب اسم ولي الأمر الكامل.");
    if (!parent.relation) throw new HttpsError("invalid-argument", "اختر صلة القرابة.");
    if (!/^\d{10}$/.test(parent.nationalId)) throw new HttpsError("invalid-argument", "رقم هوية ولي الأمر 10 أرقام.");
    if (!/^05\d{8}$/.test(parent.phone)) throw new HttpsError("invalid-argument", "جوال ولي الأمر بصيغة 05xxxxxxxx.");
    if (parent.altPhone && !/^05\d{8}$/.test(parent.altPhone)) throw new HttpsError("invalid-argument", "الجوال الآخر بصيغة 05xxxxxxxx.");
    const reasons = [...new Set((Array.isArray(dd.reasons) ? dd.reasons : []).filter((x) => REASONS.includes(x)))];
    if (!reasons.length) throw new HttpsError("invalid-argument", "اختر سبب السحب.");
    const reasonNote = str(dd.reasonNote, 1000);
    if (reasons.includes("OTHER") && !reasonNote) throw new HttpsError("invalid-argument", "وضّح السبب «أخرى».");
    const travelling = reasons.some((x) => TRAVEL_REASONS.includes(x));
    const destination = travelling ? str(dd.destination, 120) : "";
    if (travelling && destination.length < 2) throw new HttpsError("invalid-argument", "اكتب الوجهة (الدولة أو المدينة المسافر إليها).");
    const newSchool = str(dd.newSchool, 200);
    if (!travelling && newSchool.length < 3) throw new HttpsError("invalid-argument", "اكتب اسم المدرسة المنتقل إليها.");
    if (!dayRe.test(dd.expectedDate || "")) throw new HttpsError("invalid-argument", "حدد التاريخ المتوقع للسحب.");
    const ack = dd.ack || {};
    if (!["data", "contact", "letter", "clearance", "handover"].every((k) => ack[k] === true)) throw new HttpsError("invalid-argument", "وافق على الإقرارات.");
    const sig = dd.signature;
    if (!sig?.base64Data || sig.mimeType !== "image/png" || sig.base64Data.length < 800) throw new HttpsError("invalid-argument", "وقّع في خانة التوقيع.");

    const students = [];
    for (const nid of ids) {
      const st = await findStudent(nid);
      if (await activeOf(st.id)) throw new HttpsError("already-exists", `لدى الطالب/ة ${st.name} طلب سحب قائم.`);
      students.push(st);
    }
    const bucket = getBucket();
    const signature = await uploadPublicAttachment(bucket, `withdrawals/${ids[0]}`, { fileName: "signature.png", mimeType: "image/png", base64Data: sig.base64Data });
    let letter = null;
    if (dd.letter?.base64Data) {
      if (!/^image\//.test(dd.letter.mimeType || "") && dd.letter.mimeType !== "application/pdf") throw new HttpsError("invalid-argument", "خطاب القبول صورة أو PDF.");
      letter = await uploadPublicAttachment(bucket, `withdrawals/${ids[0]}`, dd.letter);
    }
    const names = await branchNames();
    const now = Timestamp.now();
    const year = new Date().getMonth() >= 7 ? `${new Date().getFullYear()}/${new Date().getFullYear() + 1}` : `${new Date().getFullYear() - 1}/${new Date().getFullYear()}`;
    const base = {
      parent, reasons, reasonNote, newSchool, destination, expectedDate: dd.expectedDate,
      contactTime: CONTACT_TIMES.includes(dd.contactTime) ? dd.contactTime : "ANY", signature, signedAt: now, ack, letter, source: "LINK",
      academicYear: year, status: "NEW", contacts: [], createdAt: now, updatedAt: now,
    };
    const made = [];
    for (const st of students) {
      const ref = col().doc();
      const code = await nextRecordNumber("WD");
      const who = await assigneesFor(st);
      const { registeredPhone, ...student } = st;
      const r = {
        ...base, code, student, registeredPhone, branchName: names[st.branch] || "",
        assignedTo: who.map((x) => x.id), assignedToNames: who.map((x) => x.name), log: [logEntry(null, "SUBMITTED", { note: "ولي الأمر (رابط طلب السحب)" })],
      };
      made.push({ ref, r });
    }
    const siblings = made.map(({ ref, r }) => ({ id: ref.id, code: r.code, studentId: r.student.id, name: r.student.name }));
    const batch = db.batch();
    made.forEach(({ ref, r }) => batch.set(ref, { ...r, siblings: siblings.length > 1 ? siblings : [] }));
    await batch.commit();
    for (const { ref, r } of made) {
      await notifyUsers(r.assignedTo, { title: "طلب سحب ملف جديد", body: `${r.student.name} — ${r.branchName} (${r.code}). تواصل مع ولي الأمر أو حدد موعداً لمقابلته.`, complaintId: ref.id, type: "WITHDRAWAL_NEW" }).catch(() => {});
      await sendWa(ref, r, "received");
    }
    const first = made[0].r;
    return { codes: made.map(({ r }) => r.code), form: formOut(first, { masked: true, siblings: made.slice(1).map(({ r }) => r) }) };
  });

  // --- staff ------------------------------------------------------------------
  const reqOut = (id, x, u) => ({
    id, code: x.code, status: x.status, student: x.student, branchName: x.branchName || "", parent: x.parent, registeredPhone: x.registeredPhone || "",
    reasons: x.reasons, reasonNote: x.reasonNote, newSchool: x.newSchool, destination: x.destination || "", expectedDate: x.expectedDate, contactTime: x.contactTime,
    inquiry: x.inquiry ? { ...x.inquiry, at: ms(x.inquiry.at) } : null,
    letter: x.letter || null, signatureUrl: x.signature?.fileUrl || "", signedAt: ms(x.signedAt), academicYear: x.academicYear || "", siblings: x.siblings || [],
    assignedTo: x.assignedTo || [], assignedToNames: x.assignedToNames || [], createdAt: ms(x.createdAt), updatedAt: ms(x.updatedAt),
    contacts: (x.contacts || []).map((c) => ({ ...c, at: ms(c.at) })),
    meeting: x.meeting ? { ...x.meeting, at: ms(x.meeting.at), setAt: ms(x.meeting.setAt) } : null,
    decision: x.decision ? { ...x.decision, at: ms(x.decision.at), followUpAt: ms(x.decision.followUpAt) } : null,
    exec: x.exec ? { ...x.exec, at: ms(x.exec.at) } : null,
    signoff: x.signoff ? {
      comment: x.signoff.comment || "", at: ms(x.signoff.at), byName: x.signoff.byName || "",
      admin: { name: x.signoff.admin?.name || "", signatureUrl: x.signoff.admin?.signature?.fileUrl || "" }, academic: { name: x.signoff.academic?.name || "", signatureUrl: x.signoff.academic?.signature?.fileUrl || "" },
    } : null,
    file: x.file ? { ...x.file, preparedAt: ms(x.file.preparedAt), readyAt: ms(x.file.readyAt) } : null,
    handover: x.handover ? { ...x.handover, at: ms(x.handover.at) } : null,
    cancel: x.cancel ? { ...x.cancel, at: ms(x.cancel.at) } : null,
    retract: x.retract ? { ...x.retract, at: ms(x.retract.at) } : null,
    wa: Object.fromEntries(Object.entries(x.wa || {}).map(([k, v]) => [k, { ...v, at: ms(v.at) }])),
    log: (x.log || []).map((l) => ({ ...l, at: ms(l.at) })),
    can: u ? {
      contact: ACTIVE.includes(x.status) && handles(u, x),
      decide: ["NEW", "THINKING"].includes(x.status) && handles(u, x) && (x.contacts || []).length > 0,
      exec: x.status === "EXEC" && approveTeam(u),
      signoff: x.status === "EXEC" && !x.signoff && handles(u, x),
      prepare: x.status === "APPROVED" && filesTeam(u),
      handover: x.status === "READY" && filesTeam(u),
      retract: RETRACTABLE.includes(x.status) && (handles(u, x) || filesTeam(u) || approveTeam(u)),
      cancel: ACTIVE.includes(x.status) && full(u),
      delete: isAdmin(u),
    } : {},
  });
  const withdrawnOut = (x) => ({ ...x, withdrawnAt: ms(x.withdrawnAt) });

  out.withdrawalList = onCall({ timeoutSeconds: 60 }, async (request) => {
    const u = await caller(request);
    const snap = await col().orderBy("createdAt", "desc").limit(1500).get();
    const requests = snap.docs.filter((x) => seesRequest(u, x.data())).map((x) => reqOut(x.id, x.data(), u));
    const seesWithdrawn = full(u) || filesTeam(u) || execTeam(u) || u.isPrincipal === true || isAcademic(u);
    const withdrawn = seesWithdrawn ? (await db.collection("withdrawnStudents").orderBy("withdrawnAt", "desc").limit(2000).get()).docs.map((x) => withdrawnOut(x.data()))
      .filter((x) => full(u) || callerAll(u) || callerHasBranch(u, x.branch)) : [];
    return { requests, withdrawn, me: { full: full(u), files: filesTeam(u), exec: approveTeam(u) } };
  });

  // A student's requests, for the student record.
  out.withdrawalForStudent = onCall(async (request) => {
    const u = await caller(request);
    const nid = cleanId(request.data?.studentId);
    if (!nid) return { items: [] };
    const snap = await col().where("student.id", "==", nid).get();
    return { items: snap.docs.filter((x) => seesRequest(u, x.data()) || callerHasBranch(u, x.data().student?.branch)).map((x) => reqOut(x.id, x.data(), null)).sort((a, b) => b.createdAt - a.createdAt) };
  });

  async function moveToWithdrawn(ref, x, u, now) {
    const sRef = db.collection("students").doc(x.student.id);
    const doc = {
      studentId: x.student.id, name: x.student.name, gradeName: x.student.gradeName, className: x.student.className, branch: x.student.branch, section: x.student.section || "",
      requestId: ref.id, code: x.code, reasons: x.reasons, reasonNote: x.reasonNote || "", newSchool: x.newSchool || "", destination: x.destination || "", prevSchool: x.inquiry?.prevSchool || "", joinYear: x.inquiry?.joinYear || "", parentName: x.parent.name, parentPhone: x.parent.phone,
      receiverName: x.handover?.receiverName || "", withdrawnAt: now, byName: u.name || "",
    };
    const batch = db.batch();
    batch.set(db.collection("withdrawnStudents").doc(x.student.id), doc);
    batch.set(sRef, { withdrawn: { at: now, requestId: ref.id, code: x.code } }, { merge: true });
    await batch.commit();
  }

  // Deleting a request (the owner and system admins only). A copy goes to
  // deletedWithdrawals; if the student was already marked as withdrawn by this
  // request, that mark is lifted too so the student is a current student again.
  out.withdrawalDelete = onCall(async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!u || u.active === false || !isAdmin(u)) throw new HttpsError("permission-denied", "حذف طلبات السحب للمالك ومدير النظام فقط.");
    const id = request.data?.id;
    if (typeof id !== "string" || !/^[A-Za-z0-9]{10,40}$/.test(id)) throw new HttpsError("invalid-argument", "طلب غير صالح.");
    const ref = col().doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError("not-found", "الطلب غير موجود.");
    const x = snap.data();
    const now = Timestamp.now();
    await db.collection("deletedWithdrawals").doc(id).set({ ...x, deletedAt: now, deletedBy: request.auth.uid, deletedByName: u.name || "" });
    let restored = false;
    if (x.status === "HANDED" && x.student?.id) {
      const wRef = db.collection("withdrawnStudents").doc(x.student.id);
      const sRef = db.collection("students").doc(x.student.id);
      const [w, s] = await Promise.all([wRef.get(), sRef.get()]);
      if (w.exists && w.data().requestId === id) await wRef.delete();
      if (s.exists && s.data().withdrawn?.requestId === id) { await sRef.update({ withdrawn: FieldValue.delete() }); restored = true; }
    }
    await ref.delete();
    return { ok: true, restored };
  });

  out.withdrawalAction = onCall({ secrets: WA_SECRETS, timeoutSeconds: 120 }, async (request) => {
    const u = await caller(request);
    const dd = request.data || {};
    if (typeof dd.id !== "string" || !/^[A-Za-z0-9]{10,40}$/.test(dd.id)) throw new HttpsError("invalid-argument", "طلب غير صالح.");
    const ref = col().doc(dd.id);
    const x = (await ref.get()).data();
    if (!x || !seesRequest(u, x)) throw new HttpsError("not-found", "الطلب غير موجود.");
    const can = reqOut(dd.id, x, u).can;
    const now = Timestamp.now();
    const patch = { updatedAt: now };
    const logs = [];
    let notifyAfter = null;
    let wa = null;
    const action = dd.action;

    if (action === "contact") {
      if (!can.contact) throw new HttpsError("permission-denied", "التواصل للمسند إليهم الطلب.");
      const type = dd.type === "MEETING" ? "MEETING" : "CALL";
      const result = str(dd.result, 2000);
      if (!result) throw new HttpsError("invalid-argument", "اكتب نتيجة الاتصال أو المقابلة.");
      // The two points the contact must ask the parent about: the school before Al-Muktashif and the year of joining its schools.
      const prevSchool = str(dd.prevSchool, 200);
      const joinYear = str(dd.joinYear, 20);
      if (!x.inquiry || prevSchool || joinYear) {
        if (prevSchool.length < 2) throw new HttpsError("invalid-argument", "اسأل ولي الأمر عن المدرسة السابقة قبل المكتشف (أو اكتب «لا يوجد»).");
        if (!/\d{4}/.test(joinYear)) throw new HttpsError("invalid-argument", "اسأل ولي الأمر عن سنة الالتحاق بمدارس المكتشف (مثال: 2019).");
        patch.inquiry = { prevSchool, joinYear, at: now, by: u.uid, byName: u.name || "" };
      }
      const entry = { type, result, at: now, by: u.uid, byName: u.name || "", answered: dd.answered !== false, ...(patch.inquiry ? { prevSchool, joinYear } : {}) };
      patch.contacts = FieldValue.arrayUnion(entry);
      if (type === "MEETING" && x.meeting) patch["meeting.done"] = true;
      logs.push(logEntry(u, type === "MEETING" ? "MEETING_DONE" : "CALLED", { note: result.slice(0, 300) }));
    } else if (action === "meeting") {
      if (!can.contact) throw new HttpsError("permission-denied", "تحديد الموعد للمسند إليهم الطلب.");
      const at = Number(dd.at);
      if (!(at > Date.now() - 3600e3 && at < Date.now() + 60 * 86400e3)) throw new HttpsError("invalid-argument", "حدد موعد المقابلة.");
      patch.meeting = { at: Timestamp.fromMillis(at), note: str(dd.note, 300), byName: u.name || "", by: u.uid, setAt: now, done: false };
      logs.push(logEntry(u, "MEETING_SET", { note: `${new Date(at).toLocaleString("ar-SA-u-ca-gregory-nu-latn", { timeZone: "Asia/Riyadh", dateStyle: "medium", timeStyle: "short" })}${dd.note ? ` — ${str(dd.note, 300)}` : ""}` }));
    } else if (action === "decide") {
      if (!can.decide) throw new HttpsError("failed-precondition", (x.contacts || []).length ? "القرار للمسند إليهم الطلب." : "سجّل نتيجة الاتصال أو المقابلة مع ولي الأمر أولاً.");
      const decision = DECISIONS.includes(dd.decision) ? dd.decision : null;
      if (!decision) throw new HttpsError("invalid-argument", "اختر القرار.");
      const note = str(dd.note, 2000);
      const dec = { type: decision, note, at: now, by: u.uid, byName: u.name || "" };
      if (decision === "THINK") {
        const at = Number(dd.followUpAt);
        if (!(at > Date.now() && at < Date.now() + 60 * 86400e3)) throw new HttpsError("invalid-argument", "حدد موعد معاودة الاتصال.");
        dec.followUpAt = Timestamp.fromMillis(at);
        dec.reminded = false;
        patch.status = "THINKING";
      } else if (decision === "EXEC" || decision === "APPROVE") {
        // Approval is upper management's alone, and only after the administrative and
        // academic managers signed by hand with a comment written after contacting the parent.
        const requests = str(dd.requests, 3000);
        if (decision === "EXEC" && !requests) throw new HttpsError("invalid-argument", "اكتب طلبات ولي الأمر التي تحتاج قرار الرئيس التنفيذي.");
        if (decision === "EXEC") dec.requests = requests;
        patch.signoff = await captureSignoff(dd, dd.id, note || requests, u, now);
        patch.status = "EXEC";
        notifyAfter = { to: await approvers(), title: "طلب سحب بانتظار اعتماد الإدارة العليا", body: `${x.student.name} — ${x.branchName} (${x.code}): وقّعه المدير الإداري والمدير الأكاديمي.${requests ? ` ${requests.slice(0, 120)}` : ""}`, type: "WITHDRAWAL_EXEC" };
      } else {
        if (!note) throw new HttpsError("invalid-argument", "اكتب ما اتُّفق عليه مع ولي الأمر.");
        patch.status = "RETAINED";
      }
      patch.decision = dec;
      logs.push(logEntry(u, `DECIDED_${decision}`, { note: (dec.requests || note || "").slice(0, 300) }));
    } else if (action === "exec") {
      if (!can.exec) throw new HttpsError("permission-denied", "اعتماد قرار السحب للإدارة العليا فقط.");
      const decision = ["APPROVE", "RETAIN", "THINK"].includes(dd.decision) ? dd.decision : null;
      if (!decision) throw new HttpsError("invalid-argument", "اختر القرار.");
      const note = str(dd.note, 2000);
      if (!note) throw new HttpsError("invalid-argument", "اكتب قرار الرئيس التنفيذي وما وافق عليه.");
      patch.exec = { decision, note, at: now, by: u.uid, byName: u.name || "" };
      if (decision === "APPROVE") {
        if (!x.signoff?.admin?.signature || !x.signoff?.academic?.signature) throw new HttpsError("failed-precondition", "لا يُعتمد قرار السحب قبل توقيع المدير الإداري والمدير الأكاديمي.");
        patch.status = "APPROVED";
        wa = "approved";
        notifyAfter = { to: await usersWith("withdrawFiles", x.student.branch), title: "تجهيز ملف طالب منسحب", body: `${x.student.name} — ${x.branchName} (${x.code}). اعتُمد طلب السحب؛ جهّز ملف الطالب.`, type: "WITHDRAWAL_APPROVED" };
      } else if (decision === "RETAIN") patch.status = "RETAINED";
      else {
        const at = Number(dd.followUpAt);
        if (!(at > Date.now() && at < Date.now() + 60 * 86400e3)) throw new HttpsError("invalid-argument", "حدد موعد معاودة الاتصال بولي الأمر.");
        patch.status = "THINKING";
        patch.decision = { ...(x.decision || {}), type: "THINK", followUpAt: Timestamp.fromMillis(at), reminded: false, at: now, by: u.uid, byName: u.name || "", note: `قرار الرئيس التنفيذي: ${note}` };
      }
      const to = (x.assignedTo || []).filter((id) => id !== u.uid);
      const label = { APPROVE: "اعتماد السحب", RETAIN: "استمرار الطالب", THINK: "إبلاغ ولي الأمر ومعاودة الاتصال" }[decision];
      if (to.length) await notifyUsers(to, { title: `قرار الرئيس التنفيذي: ${label}`, body: `${x.student.name} (${x.code}) — ${note.slice(0, 140)}`, complaintId: dd.id, type: "WITHDRAWAL_EXEC_DONE" }).catch(() => {});
      logs.push(logEntry(u, `EXEC_${decision}`, { note: note.slice(0, 300) }));
    } else if (action === "signoff") {
      if (!can.signoff) throw new HttpsError("permission-denied", "التوقيع للمسند إليهم الطلب.");
      patch.signoff = await captureSignoff(dd, dd.id, dd.note, u, now);
      logs.push(logEntry(u, "SIGNOFF", { note: patch.signoff.comment.slice(0, 300) }));
      notifyAfter = { to: await approvers(), title: "طلب سحب بانتظار اعتماد الإدارة العليا", body: `${x.student.name} — ${x.branchName} (${x.code}): وقّعه المدير الإداري والمدير الأكاديمي.`, type: "WITHDRAWAL_EXEC" };
    } else if (action === "prepared") {
      if (!can.prepare) throw new HttpsError("permission-denied", "تجهيز الملف لقسم الملفات.");
      // The branch manager hands the signed request form and the financial clearance to the files team.
      if (dd.formReceived !== true || dd.clearanceReceived !== true) throw new HttpsError("failed-precondition", "أكّد استلام نموذج الطلب موقعاً والمخالصة المالية من الفرع قبل تجهيز الملف.");
      patch.status = "READY";
      patch.file = { preparedAt: now, readyAt: now, preparedBy: u.uid, preparedByName: u.name || "", note: str(dd.note, 1000), formReceived: true, clearanceReceived: true };
      wa = "ready";
      logs.push(logEntry(u, "FILE_READY", { note: str(dd.note, 300) }));
    } else if (action === "handover") {
      if (!can.handover) throw new HttpsError("permission-denied", "تسليم الملف لقسم الملفات.");
      const receiverName = str(dd.receiverName, 120);
      if (!receiverName) throw new HttpsError("invalid-argument", "اكتب اسم مستلم الملف.");
      const sig = dd.signature;
      if (!sig?.base64Data || sig.mimeType !== "image/png" || sig.base64Data.length < 800) throw new HttpsError("invalid-argument", "يوقّع المستلم إقرار الاستلام.");
      const hasLetter = dd.hasLetter === true || !!x.letter || !!dd.letter?.base64Data;
      if (!hasLetter) throw new HttpsError("failed-precondition", "خطاب القبول من المدرسة الجديدة مطلوب قبل تسليم الملف.");
      const bucket = getBucket();
      const signature = await uploadPublicAttachment(bucket, `withdrawals/${x.student.id}`, { fileName: "handover-signature.png", mimeType: "image/png", base64Data: sig.base64Data });
      let letter = x.letter || null;
      if (dd.letter?.base64Data) letter = await uploadPublicAttachment(bucket, `withdrawals/${x.student.id}`, dd.letter);
      patch.status = "HANDED";
      patch.letter = letter;
      patch.handover = {
        at: now, receiverName, relation: RELATIONS.includes(dd.relation) ? dd.relation : "", receiverId: cleanId(dd.receiverId).slice(0, 15),
        signature, byName: u.name || "", by: u.uid, note: str(dd.note, 500), letterChecked: true,
      };
      logs.push(logEntry(u, "HANDED", { note: receiverName }));
    } else if (action === "retract") {
      if (!can.retract) throw new HttpsError("permission-denied", RETRACTABLE.includes(x.status) ? "تسجيل عدول ولي الأمر للمسند إليهم الطلب وقسم الملفات والإدارة العليا." : "لا يمكن تسجيل العدول بعد تسليم الملف أو إغلاق الطلب.");
      const note = str(dd.note, 1000);
      if (note.length < 3) throw new HttpsError("invalid-argument", "اكتب كيف أبلغ ولي الأمر برغبته في العدول (اتصال أو مقابلة أو رسالة) وما قاله.");
      patch.status = "RETAINED";
      patch.retract = { at: now, note, fromStatus: x.status, byName: u.name || "", by: u.uid };
      logs.push(logEntry(u, "RETRACTED", { note: note.slice(0, 300) }));
      const to = [...new Set([...(x.assignedTo || []), ...(await approvers()), ...(x.status !== "EXEC" ? await usersWith("withdrawFiles", x.student.branch) : [])])].filter((id) => id !== u.uid);
      if (to.length) notifyAfter = { to, title: "ولي الأمر عدل عن طلب السحب", body: `${x.student.name} — ${x.branchName} (${x.code}): تراجع ولي الأمر عن السحب${x.status === "EXEC" ? "" : " بعد اعتماد الطلب"}؛ يستمر الطالب في المدرسة ولا يُجهَّز ملفه. ${note.slice(0, 120)}`, type: "WITHDRAWAL_RETRACTED" };
    } else if (action === "cancel") {
      if (!can.cancel) throw new HttpsError("permission-denied", "الإلغاء لمدير النظام.");
      const reason = str(dd.reason, 500);
      if (!reason) throw new HttpsError("invalid-argument", "اكتب سبب الإلغاء.");
      patch.status = "CANCELLED";
      patch.cancel = { at: now, reason, byName: u.name || "", by: u.uid };
      logs.push(logEntry(u, "CANCELLED", { note: reason }));
    } else {
      throw new HttpsError("invalid-argument", "إجراء غير معروف.");
    }
    if (logs.length) patch.log = FieldValue.arrayUnion(...logs);
    await ref.update(patch);
    const after = { ...x, ...patch, handover: patch.handover || x.handover };
    if (patch.status === "HANDED") await moveToWithdrawn(ref, after, u, now);
    if (notifyAfter?.to?.length) await notifyUsers(notifyAfter.to, { title: notifyAfter.title, body: notifyAfter.body, complaintId: dd.id, type: notifyAfter.type }).catch(() => {});
    if (wa) await sendWa(ref, x, wa);
    const fresh = (await ref.get()).data();
    return { request: reqOut(dd.id, fresh, u) };
  });

  // Each hour of the working day: a pause to think whose call-back time came,
  // and new requests nobody has called yet (once a day after the first day).
  out.withdrawalReminders = onSchedule({ schedule: "0 8-16 * * 0-4", timeZone: "Asia/Riyadh", timeoutSeconds: 120 }, async () => {
    const now = Date.now();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
    const snap = await col().where("status", "in", ["NEW", "THINKING"]).get();
    for (const x of snap.docs) {
      const r = x.data();
      if (r.status === "THINKING" && r.decision?.followUpAt && ms(r.decision.followUpAt) <= now && !r.decision.reminded) {
        await notifyUsers(r.assignedTo || [], { title: "معاودة الاتصال بولي الأمر (طلب سحب)", body: `${r.student.name} (${r.code}) — حان موعد معاودة الاتصال بعد مهلة التفكير.`, complaintId: x.id, type: "WITHDRAWAL_FOLLOWUP" }).catch(() => {});
        await x.ref.update({ "decision.reminded": true });
      } else if (r.status === "NEW" && !(r.contacts || []).length && now - ms(r.createdAt) > 24 * 3600e3 && r.lastReminderDay !== today) {
        await notifyUsers(r.assignedTo || [], { title: "طلب سحب لم يُتواصل فيه بعد", body: `${r.student.name} — ${r.branchName} (${r.code}). التواصل مع ولي الأمر إلزامي قبل القرار.`, complaintId: x.id, type: "WITHDRAWAL_FOLLOWUP" }).catch(() => {});
        await x.ref.update({ lastReminderDay: today });
      }
    }
  });

  return out;
};
module.exports.REASONS = REASONS;
module.exports.REASON_AR = REASON_AR;
