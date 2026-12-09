// «عيادة المدرسة» — the school doctor's file for every student, the visits to
// the clinic, and the WhatsApp notice that tells the parent.
//
// The doctor (users.perms.clinic, in her branches; admins and the owner in all)
// finds a student, sees the health alerts first (allergies, chronic illness,
// medicines, emergency contact), records the visit (complaint, temperature,
// action, medicine, outcome) and, with one tap, the parent is told on WhatsApp.
// The message never carries medical details: it says the student visited the
// clinic and what is needed (nothing / pick up / hospital); the details stay
// behind the parent's check (student ID + last 4 digits of the registered
// mobile) on the public page /health, where the parent also fills in and
// updates the student's health profile and gives the consent to basic medicine.
//   clinicProfiles/{studentId}   the health profile
//   clinicVisits/{id}            one visit (or injury / incident / check-up)
//   clinicLog/{id}               who opened or changed a file, and when
//   clinicVerify/{studentId}     wrong-ID throttle of the public page
// Written only here (firestore.rules deny these collections).

const KINDS = ["ILLNESS", "INJURY", "INCIDENT", "CHECKUP"];
const OUTCOMES = ["RETURN", "OBSERVE", "LEAVE", "HOSPITAL"];
const BLOOD = ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const RELATIONS = ["FATHER", "MOTHER", "GUARDIAN", "OTHER"];
const KIND_AR = { ILLNESS: "حالة مرضية", INJURY: "إصابة", INCIDENT: "حادث", CHECKUP: "فحص" };
const OUTCOME_AR = { RETURN: "عاد إلى الفصل", OBSERVE: "تحت الملاحظة في العيادة", LEAVE: "استئذان (يحضر ولي الأمر)", HOSPITAL: "نقل إلى المستشفى" };

module.exports = function clinicModule(d) {
  const {
    db, Timestamp, FieldValue, HttpsError, onCall, str, callerHasBranch, callerAll, normalizeDigits, studentGrade, studentSection,
    branchResolver, notifyUsers, loadActiveUsers, taqnyatSend, waParam, toIntlNumber, WA_API_ENABLED, WA_SECRETS = [], PUBLIC_APP_URL = "",
  } = d;
  const out = {};
  const profiles = () => db.collection("clinicProfiles");
  const visits = () => db.collection("clinicVisits");
  const ms = (ts) => (ts?.toMillis ? ts.toMillis() : typeof ts === "number" ? ts : 0);
  const cleanId = (v) => normalizeDigits(v).replace(/\D/g, "");
  const phone05 = (v) => { const x = cleanId(v); return x.startsWith("966") ? `0${x.slice(3)}` : x; };
  const dayRe = /^\d{4}-\d{2}-\d{2}$/;
  const riyadhDay = (t = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date(t));
  const riyadhTime = (t) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(t));
  // Times inside Arabic text are isolated so they never flip.
  const ltr = (x) => `⁦${x}⁩`;
  const branchNames = async () => Object.fromEntries((await db.collection("branches").get()).docs.map((x) => [x.id, x.data().name || x.id]));

  // --- who ------------------------------------------------------------------
  const isAdmin = (u) => u.role === "ADMIN" || u.isOwner === true;
  const isStaff = (u) => !!u && u.active !== false && (isAdmin(u) || u.perms?.clinic === true);
  const inBranch = (u, b) => isAdmin(u) || (!!b && callerHasBranch(u, b)) || (!b && callerAll(u));
  async function caller(request) {
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!isStaff(u)) throw new HttpsError("permission-denied", "لا تملك صلاحية «عيادة المدرسة».");
    return { uid: request.auth.uid, ...u };
  }
  async function logAccess(u, action, student, extra = {}) {
    await db.collection("clinicLog").add({
      at: Timestamp.now(), by: u?.uid || "", byName: u?.name || (u ? "" : "ولي الأمر"), action, studentId: student?.id || "", studentName: student?.name || "", ...extra,
    }).catch(() => {});
  }

  // --- students -------------------------------------------------------------
  async function studentOf(raw, branchOf) {
    const id = cleanId(raw);
    if (!/^\d{5,15}$/.test(id)) throw new HttpsError("invalid-argument", "رقم هوية الطالب غير صحيح.");
    const snap = await db.collection("students").doc(id).get();
    const s = snap.exists ? snap.data() : null;
    if (!s || s.active === false) throw new HttpsError("not-found", "لم يتم العثور على الطالب/ة في سجلات المدرسة.");
    const bo = branchOf || await branchResolver();
    return {
      id, name: s.nameAr || s.name || "", nameEn: s.name || "", grade: studentGrade(s), gradeName: s.gradeName || "", className: s.className || "",
      branch: bo(s), section: studentSection(s), mobile: phone05(s.mobile),
    };
  }

  // --- the health profile ---------------------------------------------------
  const emptyProfile = () => ({ allergies: "", chronic: "", medications: "", bloodType: "", emergency: { name: "", relation: "", phone: "" }, medConsent: false });
  const cleanEmergency = (e) => {
    const x = e || {};
    const phone = phone05(x.phone);
    if (phone && !/^05\d{8}$/.test(phone)) throw new HttpsError("invalid-argument", "جوال جهة الطوارئ بصيغة 05xxxxxxxx.");
    return { name: str(x.name, 120), relation: RELATIONS.includes(x.relation) ? x.relation : "", phone };
  };
  const cleanProfile = (p) => {
    const x = p || {};
    return {
      allergies: str(x.allergies, 500), chronic: str(x.chronic, 500), medications: str(x.medications, 500),
      bloodType: BLOOD.includes(x.bloodType) ? x.bloodType : "", emergency: cleanEmergency(x.emergency),
    };
  };
  const profileOut = (x, staff) => {
    const p = { ...emptyProfile(), ...(x || {}) };
    return {
      allergies: p.allergies, chronic: p.chronic, medications: p.medications, bloodType: p.bloodType, emergency: { name: "", relation: "", phone: "", ...(p.emergency || {}) },
      medConsent: p.medConsent === true, medConsentAt: ms(p.medConsentAt), exists: !!x, updatedAt: ms(x?.updatedAt), source: x?.source || "",
      ...(staff ? { staffNotes: p.staffNotes || "", updatedByName: x?.updatedByName || "", lastRequestAt: ms(x?.lastRequestAt) } : {}),
    };
  };

  // --- WhatsApp ---------------------------------------------------------------
  // Template «clinicNotice» (or the support / meeting notice — same five
  // variables): {{1}} student, {{2}} the subject, {{3}} branch, {{4}} the
  // message, {{5}} the link; and the "contact the branch" button. No medical
  // detail goes into the message.
  const visitSubject = (r) => (r.kind === "INJURY" || r.kind === "INCIDENT" ? "إصابة أو حادث في المدرسة" : "زيارة عيادة المدرسة");
  const visitLine = (r) => {
    const time = ltr(riyadhTime(ms(r.at)));
    const head = r.kind === "INJURY" || r.kind === "INCIDENT"
      ? `تعرّض الطالب/ة لإصابة اليوم الساعة ${time} وتمت معاينته/ا في عيادة المدرسة`
      : `زار الطالب/ة عيادة المدرسة اليوم الساعة ${time}`;
    const tail = {
      RETURN: "وتم تقديم الرعاية اللازمة، وعاد/ت إلى الفصل.",
      OBSERVE: "ولا يزال/تزال تحت الملاحظة في العيادة، وسنوافيكم بأي مستجدات.",
      LEAVE: "ويُنصح بعودته/ا إلى المنزل. يُرجى التواصل مع الفرع وحضور ولي الأمر أو من يفوّضه رسمياً لاستلامه/ا.",
      HOSPITAL: "وتم تحويله/ا إلى المستشفى لتلقي الرعاية. يُرجى التواصل مع الفرع فوراً.",
    }[r.outcome] || "وتم تقديم الرعاية اللازمة.";
    return `${head} ${tail} تفاصيل الزيارة في الرابط أدناه.`;
  };
  const PROFILE_LINE = "يُرجى تحديث الملف الصحي للطالب/ة (الحساسية والأمراض المزمنة والأدوية وجهة الطوارئ) من الرابط أدناه، ليتسنى لعيادة المدرسة رعايته/ا بالشكل الأمثل. تتطلب الصفحة رقم هوية الطالب/ة وآخر 4 أرقام من جوال ولي الأمر المسجل في المدرسة.";
  // → { status: "sent" | "skipped" | "failed", at, error? } — never throws.
  async function sendNotice({ student, subject, line, meta }) {
    const to = toIntlNumber(student.mobile);
    if (!WA_API_ENABLED || !taqnyatSend || !to) return { status: "skipped", at: Timestamp.now() };
    const ws = (await db.collection("settings").doc("whatsappApi").get()).data() || {};
    const t = ws.templates || {};
    const name = t.clinicNotice || t.supportNotice || t.meetingNotice;
    if (!ws.enabled || !name) return { status: "skipped", at: Timestamp.now() };
    const names = await branchNames();
    try {
      await taqnyatSend({
        to, type: "template", template: { name, language: { code: ws.language || "ar" } },
        components: [
          { type: "body", parameters: [student.name, subject, names[student.branch] || student.branch, line, `${PUBLIC_APP_URL}/health`].map((v) => ({ type: "text", text: waParam(v) })) },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: `BR-${student.branch || ""}${student.section ? `-${student.section}` : ""}` }] },
        ],
      }, { kind: "clinic", ...meta });
      return { status: "sent", at: Timestamp.now() };
    } catch (err) {
      return { status: "failed", error: String(err.message || err).slice(0, 300), at: Timestamp.now() };
    }
  }

  // --- visits -----------------------------------------------------------------
  const visitOut = (id, x, staff) => ({
    id, studentId: x.studentId, studentName: x.studentName, gradeName: x.gradeName || "", className: x.className || "", branch: x.branch, branchName: x.branchName || "",
    kind: x.kind, complaint: x.complaint, temperature: x.temperature ?? null, action: x.action || "", medication: x.medication || "", outcome: x.outcome,
    at: ms(x.at), day: x.day,
    ...(staff ? { notes: x.notes || "", nurseName: x.nurseName || "", medConsent: x.medConsent || "", parentNotice: x.parentNotice ? { ...x.parentNotice, at: ms(x.parentNotice.at) } : null } : {}),
  });
  const todayStr = () => riyadhDay();
  const rangeOf = (dd) => {
    const to = dayRe.test(dd?.to || "") ? dd.to : todayStr();
    const from = dayRe.test(dd?.from || "") ? dd.from : riyadhDay(Date.now() - 29 * 86400e3);
    return { from, to };
  };
  async function visitsBetween(u, dd) {
    const { from, to } = rangeOf(dd);
    const snap = await visits().where("day", ">=", from).where("day", "<=", to).limit(4000).get();
    const branch = str(dd?.branch, 40);
    return snap.docs.map((x) => ({ id: x.id, x: x.data() }))
      .filter(({ x }) => inBranch(u, x.branch) && (!branch || x.branch === branch));
  }

  out.clinicStudentFile = onCall({ timeoutSeconds: 60 }, async (request) => {
    const u = await caller(request);
    const st = await studentOf(request.data?.studentId);
    if (!inBranch(u, st.branch)) throw new HttpsError("permission-denied", "هذا الطالب/ة في فرع لا تملك صلاحية عيادته.");
    const [p, vs] = await Promise.all([profiles().doc(st.id).get(), visits().where("studentId", "==", st.id).limit(60).get()]);
    await logAccess(u, "VIEW", st);
    const names = await branchNames();
    return {
      student: { ...st, branchName: names[st.branch] || "" },
      profile: profileOut(p.exists ? p.data() : null, true),
      visits: vs.docs.map((x) => visitOut(x.id, x.data(), true)).sort((a, b) => b.at - a.at).slice(0, 30),
      me: { admin: isAdmin(u) },
    };
  });

  out.clinicSaveProfile = onCall(async (request) => {
    const u = await caller(request);
    const st = await studentOf(request.data?.studentId);
    if (!inBranch(u, st.branch)) throw new HttpsError("permission-denied", "هذا الطالب/ة في فرع لا تملك صلاحية عيادته.");
    const p = cleanProfile(request.data?.profile);
    // The medicine consent is the parent's to give (public page); the doctor only records notes.
    const patch = { ...p, staffNotes: str(request.data?.profile?.staffNotes, 1000), updatedAt: Timestamp.now(), updatedBy: u.uid, updatedByName: u.name || "", source: "STAFF", studentId: st.id, studentName: st.name, branch: st.branch };
    await profiles().doc(st.id).set(patch, { merge: true });
    await logAccess(u, "SAVE_PROFILE", st);
    return { profile: profileOut((await profiles().doc(st.id).get()).data(), true) };
  });

  out.clinicRecordVisit = onCall({ secrets: WA_SECRETS, timeoutSeconds: 120 }, async (request) => {
    const u = await caller(request);
    const dd = request.data || {};
    const st = await studentOf(dd.studentId);
    if (!inBranch(u, st.branch)) throw new HttpsError("permission-denied", "هذا الطالب/ة في فرع لا تملك صلاحية عيادته.");
    const kind = KINDS.includes(dd.kind) ? dd.kind : "ILLNESS";
    const outcome = OUTCOMES.includes(dd.outcome) ? dd.outcome : "";
    const complaint = str(dd.complaint, 300);
    if (!complaint) throw new HttpsError("invalid-argument", "اكتب شكوى الطالب/ة.");
    if (!outcome) throw new HttpsError("invalid-argument", "اختر قرار الزيارة.");
    let temperature = null;
    if (dd.temperature !== "" && dd.temperature != null) {
      temperature = Number(String(dd.temperature).replace(",", "."));
      if (!(temperature >= 34 && temperature <= 43)) throw new HttpsError("invalid-argument", "درجة الحرارة بين 34 و43.");
    }
    const medication = str(dd.medication, 300);
    // A medicine needs the parent's recorded consent, or the doctor confirms that she got it by phone.
    let medConsent = "";
    if (medication) {
      const p = (await profiles().doc(st.id).get()).data();
      if (p?.medConsent === true) medConsent = "PROFILE";
      else if (dd.consentByPhone === true) medConsent = "PHONE";
      else throw new HttpsError("failed-precondition", "لا توجد موافقة مسجلة من ولي الأمر على صرف الدواء. أكّد حصولك على موافقته هاتفياً أو أزل الدواء.");
    }
    const now = Timestamp.now();
    const names = await branchNames();
    const ref = visits().doc();
    const x = {
      studentId: st.id, studentName: st.name, gradeName: st.gradeName, className: st.className, branch: st.branch, branchName: names[st.branch] || "",
      kind, complaint, temperature, action: str(dd.action, 400), medication, medConsent, outcome, notes: str(dd.notes, 1000),
      at: now, day: riyadhDay(), nurseUid: u.uid, nurseName: u.name || "", createdAt: now,
    };
    await ref.set(x);
    await logAccess(u, "VISIT", st, { visitId: ref.id });
    // The parent's notice (the doctor may switch it off for a routine check-up).
    const notify = dd.notifyParent === undefined ? kind !== "CHECKUP" : dd.notifyParent === true;
    if (notify) {
      const parentNotice = await sendNotice({ student: st, subject: visitSubject(x), line: visitLine(x), meta: { visitId: ref.id } });
      await ref.update({ parentNotice });
    }
    // The branch's principals hear (without any medical detail) when the student goes home or to hospital.
    if (outcome === "LEAVE" || outcome === "HOSPITAL") {
      const users = await loadActiveUsers();
      const to = users.filter((p) => p.isPrincipal === true && callerHasBranch(p, st.branch)).map((p) => p.id);
      if (to.length) {
        await notifyUsers(to, {
          title: outcome === "HOSPITAL" ? "نقل طالب إلى المستشفى" : "طالب يحتاج استلامه من المدرسة",
          body: `${st.name} — ${x.branchName}. ${outcome === "HOSPITAL" ? "حوّلت العيادة الطالب/ة إلى المستشفى." : "قررت العيادة عودة الطالب/ة إلى المنزل."}`,
          complaintId: ref.id, type: "CLINIC_ALERT",
        }).catch(() => {});
      }
    }
    return { visit: visitOut(ref.id, (await ref.get()).data(), true) };
  });

  out.clinicResendNotice = onCall({ secrets: WA_SECRETS, timeoutSeconds: 60 }, async (request) => {
    const u = await caller(request);
    const id = String(request.data?.visitId || "");
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) throw new HttpsError("invalid-argument", "زيارة غير صالحة.");
    const ref = visits().doc(id);
    const x = (await ref.get()).data();
    if (!x || !inBranch(u, x.branch)) throw new HttpsError("not-found", "الزيارة غير موجودة.");
    const st = await studentOf(x.studentId);
    const parentNotice = await sendNotice({ student: st, subject: visitSubject(x), line: visitLine(x), meta: { visitId: id } });
    await ref.update({ parentNotice });
    return { parentNotice: { ...parentNotice, at: ms(parentNotice.at) } };
  });

  // Asks the parent to fill in or update the student's health profile (once a day at most).
  out.clinicRequestProfile = onCall({ secrets: WA_SECRETS, timeoutSeconds: 60 }, async (request) => {
    const u = await caller(request);
    const st = await studentOf(request.data?.studentId);
    if (!inBranch(u, st.branch)) throw new HttpsError("permission-denied", "هذا الطالب/ة في فرع لا تملك صلاحية عيادته.");
    const ref = profiles().doc(st.id);
    const p = (await ref.get()).data();
    if (p?.lastRequestAt && Date.now() - ms(p.lastRequestAt) < 24 * 3600e3) throw new HttpsError("resource-exhausted", "أُرسل الطلب لولي الأمر خلال آخر 24 ساعة.");
    const notice = await sendNotice({ student: st, subject: "الملف الصحي للطالب/ة", line: PROFILE_LINE, meta: { profile: st.id } });
    await ref.set({ studentId: st.id, studentName: st.name, branch: st.branch, lastRequestAt: Timestamp.now(), lastRequestStatus: notice.status }, { merge: true });
    await logAccess(u, "REQUEST_PROFILE", st);
    return { status: notice.status };
  });

  out.clinicVisits = onCall({ timeoutSeconds: 60 }, async (request) => {
    const u = await caller(request);
    const dd = request.data || {};
    const q = str(dd.q, 80).toLowerCase();
    const rows = (await visitsBetween(u, dd))
      .filter(({ x }) => !q || `${x.studentName} ${x.studentId} ${x.complaint}`.toLowerCase().includes(q))
      .sort((a, b) => ms(b.x.at) - ms(a.x.at)).slice(0, 500);
    const { from, to } = rangeOf(dd);
    return { from, to, visits: rows.map(({ id, x }) => visitOut(id, x, true)) };
  });

  out.clinicReport = onCall({ timeoutSeconds: 60 }, async (request) => {
    const u = await caller(request);
    const rows = (await visitsBetween(u, request.data)).map(({ x }) => x);
    const count = (keyFn) => { const m = new Map(); rows.forEach((x) => { const k = keyFn(x); if (k) m.set(k, (m.get(k) || 0) + 1); }); return m; };
    const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
    const byStudent = new Map();
    rows.forEach((x) => { const e = byStudent.get(x.studentId) || { studentId: x.studentId, name: x.studentName, branchName: x.branchName, count: 0 }; e.count += 1; byStudent.set(x.studentId, e); });
    const { from, to } = rangeOf(request.data);
    return {
      from, to, total: rows.length, students: byStudent.size,
      byKind: Object.fromEntries(count((x) => x.kind)), byOutcome: Object.fromEntries(count((x) => x.outcome)),
      byBranch: top(count((x) => x.branchName), 20).map(([name, n]) => ({ name, count: n })),
      byDay: [...count((x) => x.day).entries()].sort((a, b) => (a[0] > b[0] ? 1 : -1)).map(([day, n]) => ({ day, count: n })),
      topComplaints: top(count((x) => x.complaint.trim()), 10).map(([name, n]) => ({ name, count: n })),
      repeated: [...byStudent.values()].filter((e) => e.count >= 3).sort((a, b) => b.count - a.count).slice(0, 20),
      noticesFailed: rows.filter((x) => x.parentNotice?.status === "failed").length,
    };
  });

  out.clinicAccessLog = onCall(async (request) => {
    const u = await caller(request);
    if (!isAdmin(u)) throw new HttpsError("permission-denied", "سجل الاطلاع لمدير النظام.");
    const snap = await db.collection("clinicLog").orderBy("at", "desc").limit(300).get();
    return { items: snap.docs.map((x) => { const y = x.data(); return { id: x.id, at: ms(y.at), action: y.action, byName: y.byName || "", studentId: y.studentId, studentName: y.studentName }; }) };
  });

  // --- the parent's page (/health) -----------------------------------------------
  async function verifyParent(studentIdRaw, last4Raw) {
    const id = cleanId(studentIdRaw);
    const last4 = cleanId(last4Raw);
    if (!/^\d{5,15}$/.test(id) || !/^\d{4}$/.test(last4)) throw new HttpsError("invalid-argument", "أدخل رقم هوية الطالب وآخر 4 أرقام من الجوال.");
    const gRef = db.collection("clinicVerify").doc(id);
    const g = (await gRef.get()).data() || {};
    const recent = g.lastAt && Date.now() - ms(g.lastAt) < 3600e3;
    if (recent && (g.failures || 0) >= 8) throw new HttpsError("resource-exhausted", "محاولات كثيرة، حاول بعد ساعة أو تواصل مع الفرع.");
    const fail = async (message) => { await gRef.set({ failures: (recent ? g.failures || 0 : 0) + 1, lastAt: Timestamp.now() }); throw new HttpsError("not-found", message); };
    const snap = await db.collection("students").doc(id).get();
    if (!snap.exists || snap.data().active === false) return fail("لم يتم العثور على الطالب/ة. تأكد من رقم الهوية.");
    const mobile = cleanId(snap.data().mobile);
    if (!mobile || mobile.slice(-4) !== last4) return fail("البيانات غير مطابقة لسجل الطالب. تأكد من آخر 4 أرقام من جوال ولي الأمر المسجل في المدرسة.");
    if (g.failures) await gRef.delete();
    return studentOf(id);
  }
  const parentVisit = (x) => ({ at: ms(x.at), kind: x.kind, complaint: x.complaint, temperature: x.temperature ?? null, action: x.action || "", medication: x.medication || "", outcome: x.outcome });
  async function parentView(st) {
    const [p, vs] = await Promise.all([profiles().doc(st.id).get(), visits().where("studentId", "==", st.id).limit(60).get()]);
    const names = await branchNames();
    return {
      student: { id: st.id, name: st.name, gradeName: st.gradeName, className: st.className, branchName: names[st.branch] || "" },
      profile: profileOut(p.exists ? p.data() : null, false),
      visits: vs.docs.map((x) => parentVisit(x.data())).sort((a, b) => b.at - a.at).slice(0, 15),
    };
  }

  out.clinicParentLookup = onCall(async (request) => {
    const st = await verifyParent(request.data?.studentId, request.data?.last4);
    return parentView(st);
  });

  out.clinicParentSave = onCall({ timeoutSeconds: 60 }, async (request) => {
    const dd = request.data || {};
    const st = await verifyParent(dd.studentId, dd.last4);
    if (dd.ack !== true) throw new HttpsError("invalid-argument", "أقرّ بصحة البيانات المدخلة.");
    const p = cleanProfile(dd.profile);
    const consent = dd.profile?.medConsent === true;
    const now = Timestamp.now();
    const patch = {
      ...p, medConsent: consent, medConsentAt: consent ? now : FieldValue.delete(), updatedAt: now, updatedBy: "PARENT", updatedByName: "ولي الأمر", source: "PARENT",
      studentId: st.id, studentName: st.name, branch: st.branch, lastRequestAt: FieldValue.delete(), lastRequestStatus: FieldValue.delete(),
    };
    await profiles().doc(st.id).set(patch, { merge: true });
    await logAccess(null, "PARENT_SAVE", st);
    const users = await loadActiveUsers();
    const to = users.filter((x) => x.perms?.clinic === true && callerHasBranch(x, st.branch)).map((x) => x.id);
    if (to.length) await notifyUsers(to, { title: "تحديث ملف صحي", body: `حدّث ولي أمر الطالب/ة ${st.name} ملفه الصحي.`, complaintId: st.id, type: "CLINIC_PROFILE" }).catch(() => {});
    return parentView(st);
  });

  return out;
};
module.exports.KINDS = KINDS;
module.exports.OUTCOMES = OUTCOMES;
module.exports.KIND_AR = KIND_AR;
module.exports.OUTCOME_AR = OUTCOME_AR;
