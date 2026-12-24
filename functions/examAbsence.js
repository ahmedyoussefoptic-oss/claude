// «غياب الاختبارات النهائية»: a file of the students who missed a final exam
// (one row per student and subject: ID, branch, curriculum, subject, the
// exam's day, the retake day) becomes one batch. Each student gets one
// WhatsApp message (template examAbsenceNotice: subjects + retake days) and
// one urgent call task in the batch's call campaign (callCampaigns/exam_<id>).
// The call's outcome sets the student's state in the batch — «الطالب حضر
// الاختبار الأساسي» marks the file row as a mistake (all or some subjects).
// Collections (functions only): examAbsenceBatches, examAbsenceStudents.
// Who: the owner / admins, call supervisors, academic staff (department
// ACADEMIC) and users given perms.examAbsence (branch deputies) — each in
// their own branches unless they cover all.

const CURRICULA = ["AMERICAN", "BRITISH"];
const CURRICULUM_AR = { AMERICAN: "أمريكي", BRITISH: "بريطاني" };
const DEFAULT_TITLE = "غياب الاختبارات النهائية — الفصل الدراسي الأول";
// Call outcomes and the student state each one sets.
const OUTCOMES = {
  "تم الإبلاغ وسيحضر": "WILL_ATTEND",
  "عذر طبي / مقبول": "EXCUSED",
  "يطلب موعداً آخر": "RESCHEDULE",
  "لن يحضر": "WONT",
  "الطالب حضر الاختبار الأساسي": "ATTENDED_ORIGINAL",
  "أخرى": "CONTACTED",
};
const ATTENDED_OUTCOME = "الطالب حضر الاختبار الأساسي";
const MAX_ROWS = 4000;
const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

module.exports = ({
  db, Timestamp, HttpsError, onCall, str, normalizeDigits, studentGrade, studentSection, branchResolver,
  loadActiveUsers, notifyUsers, callRoleOf, callScope, callPhone, dealCallTasks, riyadhDay,
  taqnyatSend, waParam, toIntlNumber, WA_API_ENABLED, WA_SECRETS,
}) => {
  const canUse = (u) => !!u && u.active !== false && (u.isOwner === true || u.role === "ADMIN" || callRoleOf(u, "supervisor") || u.department === "ACADEMIC" || u.perms?.examAbsence === true);
  async function caller(request) {
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!canUse(u)) throw new HttpsError("permission-denied", "رفع غياب الاختبارات للمسؤولين الأكاديميين ووكلاء الفروع ومشرفي الاتصال.");
    return { ...u, uid: request.auth.uid };
  }
  const inScope = (scope, branch) => !scope || scope.includes(branch);
  const dayOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "") && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
  const curriculumOf = (v) => {
    const s = String(v || "").trim().toLowerCase();
    if (CURRICULA.includes(s.toUpperCase())) return s.toUpperCase();
    if (/أمريك|امريك|americ/.test(s)) return "AMERICAN";
    if (/بريطان|british|igcse|uk/.test(s)) return "BRITISH";
    return "";
  };
  // «الأربعاء 30/12»
  const dayLabel = (day) => {
    const d = new Date(`${day}T12:00:00Z`);
    return `${DAYS_AR[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
  };
  const schedule = (subjects) => subjects.map((x) => `${x.subject}: ${dayLabel(x.retakeDay)}`).join(" — ");

  // The file's rows → students (one per ID, or per name + mobile without one), each with its subjects.
  async function build(rows, scope) {
    const branchOf = await branchResolver();
    const branchSnap = await db.collection("branches").get();
    const branchName = Object.fromEntries(branchSnap.docs.map((d) => [d.id, d.data().name || d.id]));
    const clean = rows.slice(0, MAX_ROWS).map((r) => ({
      id: normalizeDigits(r?.id).replace(/\D/g, "").slice(0, 15),
      name: str(r?.name, 120), branchText: str(r?.branch, 80), curriculum: curriculumOf(r?.curriculum), grade: str(r?.grade, 40),
      subject: str(r?.subject, 80), examDay: dayOk(r?.examDay) ? r.examDay : "", retakeDay: str(r?.retakeDay, 10), phone: callPhone(r?.phone || ""),
    }));
    const ids = [...new Set(clean.map((r) => r.id).filter(Boolean))];
    const roster = {};
    for (let i = 0; i < ids.length; i += 300) {
      const snaps = await db.getAll(...ids.slice(i, i + 300).map((id) => db.collection("students").doc(id)));
      snaps.forEach((s) => { if (s.exists) roster[s.id] = s.data(); });
    }
    const today = riyadhDay();
    const students = new Map();
    const rowIssues = { noSubject: 0, badDate: 0 };
    clean.forEach((r) => {
      if (!r.subject) { rowIssues.noSubject++; return; }
      const s = r.id ? roster[r.id] : null;
      const key = r.id || `${r.name}|${r.phone}`;
      if (!r.id && !(r.name && r.phone)) { rowIssues.noSubject++; return; }
      let st = students.get(key);
      if (!st) {
        const branch = branchOf({ branchName: r.branchText }) || (s ? branchOf(s) : "");
        st = {
          key: key.replace(/[^\w\u0600-\u06FF|]/g, "").slice(0, 60) || String(students.size + 1), studentId: r.id, inRoster: !!s,
          name: str(s?.nameAr || s?.name || r.name, 120), branch, curriculum: r.curriculum || curriculumOf(s ? studentSection(s) : ""),
          grade: str(r.grade || (s ? [studentGrade(s), s.className].filter(Boolean).join(" ") : ""), 40),
          phone: r.phone || callPhone(s?.mobile || ""), subjects: [],
        };
        students.set(key, st);
      }
      if (st.subjects.some((x) => x.subject === r.subject)) return;
      const badDate = !dayOk(r.retakeDay);
      if (badDate) rowIssues.badDate++;
      st.subjects.push({ subject: r.subject, examDay: r.examDay, retakeDay: badDate ? "" : r.retakeDay, attended: false });
    });
    const list = [...students.values()].map((st) => {
      const status = !st.inRoster && st.studentId && !st.name ? "NOT_FOUND"
        : !st.inRoster && st.studentId ? "NOT_FOUND"
          : !inScope(scope, st.branch) ? "OUT_OF_SCOPE"
            : st.subjects.some((x) => !x.retakeDay) ? "BAD_DATE"
              : st.subjects.some((x) => x.retakeDay < today) ? "PAST_DATE"
                : !/^05\d{8}$/.test(st.phone) ? "NO_PHONE" : "READY";
      return { ...st, status, branchName: branchName[st.branch] || st.branch || "" };
    });
    // A student not in the roster but with a name, branch and mobile in the file is still taken.
    list.forEach((st) => {
      if (st.status === "NOT_FOUND" && st.name && st.branch && /^05\d{8}$/.test(st.phone) && inScope(scope, st.branch)) {
        st.status = st.subjects.some((x) => !x.retakeDay) ? "BAD_DATE" : st.subjects.some((x) => x.retakeDay < today) ? "PAST_DATE" : "READY";
      }
    });
    return { list, rows: clean.length, rowIssues, branchName };
  }

  async function agentsFor(scope) {
    return (await loadActiveUsers()).filter((u) => u.isOwner !== true && u.callRoles?.agent === true && (!scope || (u.access === "all") || [...(u.branches || []), u.branch].some((b) => scope.includes(b))))
      .map((u) => ({ id: u.id, name: u.name || "" })).sort((a, b) => a.name.localeCompare(b.name, "ar"));
  }

  async function waSettings() {
    const ws = (await db.collection("settings").doc("whatsappApi").get()).data() || {};
    const template = String(ws.templates?.examAbsenceNotice || "").trim();
    return { ok: WA_API_ENABLED && !!ws.enabled && !!template, template, language: ws.language || "ar" };
  }

  const waEntry = (status, details, messageId) => ({ status, at: Timestamp.now(), messageId: messageId || null, ...(details ? { details: String(details).slice(0, 200) } : {}) });

  async function sendNotice(st, docRef, taskRef, wa) {
    const to = toIntlNumber(st.phone);
    const payload = {
      to, type: "template",
      template: { name: wa.template, language: { code: wa.language } },
      components: [
        { type: "body", parameters: [st.parentName || "ولي أمر الطالب/ة", st.name, st.subjects.map((x) => x.subject).join("، "), schedule(st.subjects), st.branchName || "المدرسة"].map((v) => ({ type: "text", text: waParam(v) })) },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: `BR-${st.branch}` }] },
      ],
    };
    try {
      const { messageId } = await taqnyatSend(payload, { kind: "examAbsence", collection: "examAbsenceStudents", docId: docRef.id, taskId: taskRef.id, event: "notice" });
      const e = waEntry("accepted", "", messageId);
      await docRef.update({ "waStatus.notice": e });
      await taskRef.update({ waNotice: e }).catch(() => {});
      return true;
    } catch (err) {
      const e = waEntry("failed", err.message);
      await docRef.update({ "waStatus.notice": e });
      await taskRef.update({ waNotice: e }).catch(() => {});
      return false;
    }
  }

  const examAbsenceImport = onCall({ timeoutSeconds: 540, memory: "1GiB", secrets: WA_SECRETS }, async (request) => {
    const u = await caller(request);
    const scope = callScope(u);
    const d = request.data || {};
    const rows = Array.isArray(d.rows) ? d.rows : [];
    if (!rows.length) throw new HttpsError("invalid-argument", "الملف فارغ.");
    const { list, rows: rowCount, rowIssues } = await build(rows, scope);
    const ready = list.filter((x) => x.status === "READY");
    const wa = await waSettings();
    const summary = {
      rows: rowCount, students: list.length, subjects: list.reduce((n, x) => n + x.subjects.length, 0), ready: ready.length,
      counts: list.reduce((o, x) => ({ ...o, [x.status]: (o[x.status] || 0) + 1 }), {}), rowIssues, waReady: wa.ok,
    };
    if (d.preview) {
      return {
        ...summary, agents: await agentsFor(scope),
        list: list.map((x) => ({ key: x.key, studentId: x.studentId ? `••••••${x.studentId.slice(-4)}` : "", name: x.name, branchName: x.branchName, curriculum: x.curriculum, grade: x.grade, phoneTail: x.phone ? x.phone.slice(-4) : "", subjects: x.subjects, status: x.status })),
      };
    }
    if (!ready.length) throw new HttpsError("failed-precondition", "لا يوجد طلاب جاهزون للإرسال في الملف.");
    const title = str(d.title, 120) || DEFAULT_TITLE;
    const agentIds = Array.isArray(d.agents) ? d.agents.map(String) : [];
    const agents = (await loadActiveUsers()).filter((x) => agentIds.includes(x.id) && callRoleOf(x, "agent"));
    const now = Timestamp.now();
    const today = riyadhDay();
    const batchRef = db.collection("examAbsenceBatches").doc();
    const campId = `exam_${batchRef.id}`;
    const branches = [...new Set(ready.map((x) => x.branch).filter(Boolean))];
    const tasks = ready.map((st) => ({
      id: `${batchRef.id}_${st.key}`, campaignId: campId, campaignTitle: title, reason: "غياب عن الاختبار النهائي", priority: "URGENT", phone: st.phone, branch: st.branch,
      studentId: st.studentId || "", studentIds: st.studentId ? [st.studentId] : [], studentName: st.name, grade: st.grade,
      fileData: [{ name: st.name, data: { "المواد": st.subjects.map((x) => x.subject).join("، "), "مواعيد الإعادة": schedule(st.subjects), "المنهج": CURRICULUM_AR[st.curriculum] || "—" } }],
      exam: { batchId: batchRef.id, docId: `${batchRef.id}_${st.key}`, subjects: st.subjects.map((x) => ({ subject: x.subject, retakeDay: x.retakeDay })), status: "ABSENT", curriculum: st.curriculum },
      status: "PENDING", assignedTo: null, assignedName: "", dueDay: today, dueAt: null, attempts: 0, noAnswerCount: 0, history: [], verifyPending: false, createdAt: now,
    }));
    if (agents.length) dealCallTasks(tasks, agents, { startDay: today, quota: 100000 });
    const lastRetake = ready.flatMap((x) => x.subjects.map((s) => s.retakeDay)).sort().pop() || today;
    await db.collection("callCampaigns").doc(campId).set({
      category: "ABSENCE", title,
      goal: "إبلاغ ولي الأمر بغياب الطالب/ة عن الاختبار النهائي وبموعد إعادة الاختبار، والتأكد من حضوره.",
      script: "السلام عليكم، معكم مدارس المكتشف العالمية بخصوص غياب الطالب/ة عن الاختبار النهائي للفصل الدراسي الأول، ولإبلاغكم بموعد إعادة الاختبار الموضّح في بيانات الاتصال.",
      outcomes: Object.keys(OUTCOMES), priority: "URGENT", status: "ACTIVE", startDay: today, endDay: lastRetake > today ? lastRetake : today, dailyQuota: 100,
      distribution: agents.length ? "AUTO" : "MANUAL", agents: agents.map((a) => a.id), agentNames: Object.fromEntries(agents.map((a) => [a.id, a.name || ""])), branches,
      targetLabel: "غياب الاختبارات (ملف)", fileColumns: ["المواد", "مواعيد الإعادة", "المنهج"], source: { kind: "examAbsence", batchId: batchRef.id },
      createdBy: u.uid, createdByName: u.name || "", createdAt: now, updatedAt: now,
      counts: { total: tasks.length, pending: tasks.length, done: 0, answered: 0, noAnswer: 0, wrong: 0, failed: 0, unassigned: tasks.filter((x) => !x.assignedTo).length }, outcomeCounts: {},
    });
    for (let i = 0; i < tasks.length; i += 200) {
      const batch = db.batch();
      tasks.slice(i, i + 200).forEach(({ id, ...x }) => batch.set(db.collection("callTasks").doc(id), x));
      ready.slice(i, i + 200).forEach((st) => batch.set(db.collection("examAbsenceStudents").doc(`${batchRef.id}_${st.key}`), {
        batchId: batchRef.id, studentId: st.studentId || "", name: st.name, branch: st.branch, curriculum: st.curriculum, grade: st.grade, phone: st.phone,
        subjects: st.subjects, status: "ABSENT", outcome: "", taskId: `${batchRef.id}_${st.key}`, waStatus: {}, createdAt: now,
      }));
      await batch.commit();
    }
    await batchRef.set({
      title, campaignId: campId, branches, createdBy: u.uid, createdByName: u.name || "", createdAt: now,
      students: ready.length, subjects: ready.reduce((n, x) => n + x.subjects.length, 0), skipped: list.length - ready.length, waTemplate: wa.template || "", waSent: 0, waFailed: 0,
    });
    // WhatsApp: four at a time.
    let sent = 0;
    let failed = 0;
    if (wa.ok) {
      for (let i = 0; i < ready.length; i += 4) {
        const res = await Promise.all(ready.slice(i, i + 4).map((st) => sendNotice(st, db.collection("examAbsenceStudents").doc(`${batchRef.id}_${st.key}`), db.collection("callTasks").doc(`${batchRef.id}_${st.key}`), wa)));
        res.forEach((ok) => { if (ok) sent++; else failed++; });
      }
      await batchRef.update({ waSent: sent, waFailed: failed });
    }
    const perAgent = {};
    tasks.forEach((x) => { if (x.assignedTo) perAgent[x.assignedTo] = (perAgent[x.assignedTo] || 0) + 1; });
    for (const [uid, n] of Object.entries(perAgent)) {
      await notifyUsers([uid], { title: `اتصالات عاجلة: ${title}`, body: `أُسند إليك ${n} اتصالاً لإبلاغ أولياء الأمور بغياب أبنائهم عن الاختبار النهائي وموعد الإعادة.`, complaintId: campId, type: "CALL_ASSIGNED" }).catch(() => {});
    }
    if (!agents.length) {
      const sup = (await loadActiveUsers()).filter((x) => x.isOwner !== true && x.callRoles?.supervisor === true && (!x.branches?.length || x.access === "all" || branches.some((b) => (x.branches || []).includes(b) || x.branch === b))).map((x) => x.id);
      if (sup.length) await notifyUsers(sup, { title: `اتصالات بانتظار التوزيع: ${title}`, body: `${tasks.length} اتصالاً لغياب الاختبارات النهائية بحاجة إلى توزيع على موظفي الاتصال.`, complaintId: campId, type: "CALL_ASSIGNED" }).catch(() => {});
    }
    return { batchId: batchRef.id, created: tasks.length, sent, failed, waReady: wa.ok, skipped: list.length - ready.length };
  });

  const examAbsenceBatches = onCall(async (request) => {
    const u = await caller(request);
    const scope = callScope(u);
    const snap = await db.collection("examAbsenceBatches").orderBy("createdAt", "desc").limit(60).get();
    return {
      batches: snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((b) => !scope || (b.branches || []).some((x) => scope.includes(x)))
        .map((b) => ({ ...b, createdAt: b.createdAt?.toMillis?.() || 0 })),
    };
  });

  // A batch's students with their call's live state.
  const examAbsenceStudents = onCall({ memory: "512MiB" }, async (request) => {
    const u = await caller(request);
    const scope = callScope(u);
    const batchId = str(request.data?.batchId, 60);
    const b = (await db.collection("examAbsenceBatches").doc(batchId).get()).data();
    if (!b) throw new HttpsError("not-found", "لم يتم العثور على الدفعة.");
    const snap = await db.collection("examAbsenceStudents").where("batchId", "==", batchId).get();
    const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => inScope(scope, x.branch));
    const tasks = {};
    for (let i = 0; i < docs.length; i += 300) {
      const part = docs.slice(i, i + 300);
      (await db.getAll(...part.map((x) => db.collection("callTasks").doc(x.taskId)))).forEach((t) => { if (t.exists) tasks[t.id] = t.data(); });
    }
    const branchSnap = await db.collection("branches").get();
    const branchName = Object.fromEntries(branchSnap.docs.map((d) => [d.id, d.data().name || d.id]));
    const ms = (v) => v?.toMillis?.() || null;
    return {
      batch: { id: batchId, ...b, createdAt: ms(b.createdAt) },
      students: docs.map((x) => {
        const t = tasks[x.taskId] || {};
        return {
          id: x.id, studentId: x.studentId ? `••••••${x.studentId.slice(-4)}` : "", name: x.name, branch: x.branch, branchName: branchName[x.branch] || x.branch, curriculum: x.curriculum, grade: x.grade,
          phone: x.phone, subjects: x.subjects || [], status: x.status, outcome: x.outcome || "",
          wa: x.waStatus?.notice ? { status: x.waStatus.notice.status, details: x.waStatus.notice.details || "", at: ms(x.waStatus.notice.at) } : null,
          call: { status: t.status || "", result: t.result || "", agent: t.assignedName || "", attempts: t.attempts || 0, at: ms(t.completedAt), note: t.note || "" },
        };
      }),
    };
  });

  // recordCallResult → the student's state; `attended` = the subjects sat in the original exam.
  async function onCallResult(task, entry, attended) {
    if (!task.exam?.docId || entry.result !== "ANSWERED") return;
    const ref = db.collection("examAbsenceStudents").doc(task.exam.docId);
    const doc = (await ref.get()).data();
    if (!doc) return;
    let status = OUTCOMES[entry.outcome] || "CONTACTED";
    let subjects = doc.subjects || [];
    if (entry.outcome === ATTENDED_OUTCOME) {
      const picked = Array.isArray(attended) && attended.length ? attended.map(String) : subjects.map((x) => x.subject);
      subjects = subjects.map((x) => ({ ...x, attended: picked.includes(x.subject) }));
      status = subjects.every((x) => x.attended) ? "ATTENDED_ORIGINAL" : "PARTIAL_ATTENDED";
    }
    await ref.update({ status, outcome: entry.outcome || "", subjects, outcomeAt: entry.at, outcomeBy: entry.byName || "" });
    await db.collection("callTasks").doc(task.id).update({ "exam.status": status, "exam.attended": subjects.filter((x) => x.attended).map((x) => x.subject) });
  }
  // reopenCallTask → back to absent.
  async function onReopen(task) {
    if (!task.exam?.docId) return;
    const ref = db.collection("examAbsenceStudents").doc(task.exam.docId);
    const doc = (await ref.get()).data();
    if (!doc) return;
    await ref.update({ status: "ABSENT", outcome: "", subjects: (doc.subjects || []).map((x) => ({ ...x, attended: false })) });
    await db.collection("callTasks").doc(task.id).update({ "exam.status": "ABSENT", "exam.attended": [] });
  }
  // waDeliveryReport → the student's and the call's WhatsApp state.
  async function onDelivery(m, entry) {
    if (m.kind !== "examAbsence" || !m.docId) return;
    await db.collection("examAbsenceStudents").doc(m.docId).update({ "waStatus.notice": entry }).catch(() => {});
    if (m.taskId) await db.collection("callTasks").doc(m.taskId).update({ waNotice: entry }).catch(() => {});
  }

  return {
    hooks: { onCallResult, onReopen, onDelivery },
    exports: { examAbsenceImport, examAbsenceBatches, examAbsenceStudents },
  };
};
