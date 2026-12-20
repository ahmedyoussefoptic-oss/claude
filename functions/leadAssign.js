// New customers (leads): who in customer service follows each file.
//
//   assignLeads           bulk manual hand-over of selected files to one
//                         customer-service employee
//   leadAutoReassign      every 30 minutes: a file whose customer-service owner
//                         has not made contact within N hours after the next
//                         follow-up date passed moves to another customer-service
//                         employee, chosen at random (platformSettings/main:
//                         leadAutoReassign + leadReassignHours)
//   sendLeadNoAnswerWa    the "no answer" WhatsApp (API) message of one file,
//                         worded by the file's state (inquiry / qualified)
//
// Wired from index.js:
//   Object.assign(exports, require("./leadAssign")({ db, Timestamp, ... }));

const { officialLate, OFFICIAL_HOURS } = require("./businessTime");

const NO_ANSWER_KINDS = { INQUIRY: "leadNoAnswerInquiry", QUALIFIED: "leadNoAnswerQualified" };
const RESEND_GAP_MS = 6 * 3600e3;

module.exports = function leadAssignModule(d) {
  const {
    db, Timestamp, FieldValue, HttpsError, onCall, onSchedule, ownerCaller, loadActiveUsers, loadPlatformSettings, notifyUsers,
    taqnyatSend, waParam, toIntlNumber, WA_API_ENABLED, WA_SECRETS = [], businessMs, normalizeSla, canOverrideVisit, random = Math.random,
  } = d;
  const out = {};

  const ms = (ts) => (ts?.toMillis ? ts.toMillis() : typeof ts === "number" ? ts : 0);
  const isOpen = (l) => l.stage !== "ENROLLED" && !["LOST", "UNQUALIFIED"].includes(l.sideStatus);
  // The family is at the branch now (leadSync.js): the file is neither late nor moved to someone else.
  const onSite = (l, now = Date.now()) => l.onSite === true && now - ms(l.onSiteAt) < 24 * 3600e3;
  const isCs = (u) => u && u.role === "CUSTOMER_SERVICE" && u.active !== false;
  const csUsers = (users) => users.filter(isCs);

  // --- manual bulk hand-over -------------------------------------------------
  out.assignLeads = onCall(async (request) => {
    const caller = await ownerCaller(request, "leads");
    const ids = [...new Set((Array.isArray(request.data?.leadIds) ? request.data.leadIds : []).filter((x) => typeof x === "string" && x))].slice(0, 300);
    if (!ids.length) throw new HttpsError("invalid-argument", "اختر عميلاً واحداً على الأقل.");
    const targetSnap = await db.collection("users").doc(String(request.data?.userId || "_")).get();
    const target = targetSnap.exists ? { id: targetSnap.id, ...targetSnap.data() } : null;
    if (!isCs(target)) throw new HttpsError("failed-precondition", "اختر موظف خدمة عملاء نشطاً.");
    const snaps = await db.getAll(...ids.map((id) => db.collection("leads").doc(id)));
    const now = Timestamp.now();
    let assigned = 0, skipped = 0, firstId = "";
    for (let i = 0; i < snaps.length; i += 200) {
      const batch = db.batch();
      for (const s of snaps.slice(i, i + 200)) {
        const l = s.exists ? s.data() : null;
        if (!l || !isOpen(l) || l.assignedTo === target.id) { skipped++; continue; }
        batch.update(s.ref, { assignedTo: target.id, assignedToName: target.name || "", assignedAt: now, assignedByName: caller.name || "" });
        batch.set(s.ref.collection("activity").doc(), {
          type: "ASSIGN", byId: caller.uid, byName: caller.name || "", at: now,
          text: `أُسند الملف إلى ${target.name || ""}${l.assignedToName ? ` (كان عند ${l.assignedToName})` : ""}`,
        });
        assigned++;
        if (!firstId) firstId = s.id;
      }
      await batch.commit();
    }
    if (assigned) {
      await notifyUsers([target.id], {
        title: "عملاء جدد أُسندوا إليك",
        body: assigned === 1 ? "أُسند إليك ملف عميل جديد للمتابعة" : `أُسند إليك ${assigned} من العملاء الجدد للمتابعة`,
        complaintId: assigned === 1 ? firstId : "", type: "LEAD_NEW",
      }).catch(() => {});
    }
    return { assigned, skipped };
  });

  // --- bulk change of the registration path (owner and system admins only) -----
  const STAGES = ["INQUIRY", "QUALIFIED", "VISIT_BOOKED", "VISITED", "TEST", "RESULT", "DOCUMENTS", "PAYMENT", "ENROLLED"];
  const STAGE_AR = { INQUIRY: "استفسار جديد", QUALIFIED: "تم التواصل", VISIT_BOOKED: "موعد زيارة", VISITED: "تمت الزيارة", TEST: "اختبار القبول", RESULT: "نتيجة القبول", DOCUMENTS: "المستندات", PAYMENT: "سداد الرسوم", ENROLLED: "مسجّل" };
  out.bulkLeadStage = onCall(async (request) => {
    const caller = await ownerCaller(request, "leads");
    if (!canOverrideVisit(caller)) throw new HttpsError("permission-denied", "تغيير المسار الجماعي للمالك ومدير النظام فقط.");
    const stage = String(request.data?.stage || "");
    if (!STAGES.includes(stage)) throw new HttpsError("invalid-argument", "اختر المرحلة الجديدة.");
    const ids = [...new Set((Array.isArray(request.data?.leadIds) ? request.data.leadIds : []).filter((x) => typeof x === "string" && x))].slice(0, 300);
    if (!ids.length) throw new HttpsError("invalid-argument", "اختر عميلاً واحداً على الأقل.");
    const snaps = await db.getAll(...ids.map((id) => db.collection("leads").doc(id)));
    const now = Timestamp.now();
    let moved = 0, skipped = 0;
    for (let i = 0; i < snaps.length; i += 200) {
      const batch = db.batch();
      for (const s of snaps.slice(i, i + 200)) {
        const l = s.exists ? s.data() : null;
        if (!l || l.stage === stage) { skipped++; continue; }
        const patch = { stage, stageEnteredAt: now, [`stageHistory.${stage}`]: now, sideStatus: null, sideReason: "" };
        if (stage === "ENROLLED") Object.assign(patch, { nextFollowUp: null, enrolledAt: now });
        else {
          if (l.stage === "ENROLLED") patch.enrolledAt = null;
          if (l.stage === "ENROLLED" || !ms(l.nextFollowUp)) patch.nextFollowUp = Timestamp.fromMillis(Date.now() + 24 * 3600e3);
        }
        if (STAGES.indexOf(stage) >= STAGES.indexOf("VISITED") && !l.visitedAt) patch.visitedAt = now;
        batch.update(s.ref, patch);
        batch.set(s.ref.collection("activity").doc(), {
          type: "STAGE", stage, byId: caller.uid, byName: caller.name || "", at: now,
          text: `نقل جماعي: «${STAGE_AR[l.stage] || l.stage}» ← «${STAGE_AR[stage]}» بقرار ${caller.name || ""}`,
        });
        moved++;
      }
      await batch.commit();
    }
    return { moved, skipped };
  });

  // --- customer-service performance on the new customers ------------------------
  // Per customer-service employee: the calls and WhatsApp messages written on
  // the files' timelines since `since` (same counting as the daily calls report:
  // a press on the call / WhatsApp button counts once when no result is written),
  // and where their files stand now.
  const TOUCHES = ["CALL", "NO_ANSWER", "CALLBACK", "WHATSAPP", "DIAL", "WA_OPEN"];
  const presses = (list) => list.reduce((acc, at) => (at - acc.last >= 120000 ? { n: acc.n + 1, last: at } : acc), { n: 0, last: 0 }).n;
  out.enrollCsPerformance = onCall({ timeoutSeconds: 120 }, async (request) => {
    await ownerCaller(request, "leads");
    const nowMs = Date.now();
    const since = Math.max(Number(request.data?.since) || 0, nowMs - 400 * 86400e3);
    const branch = typeof request.data?.branch === "string" ? request.data.branch : "";
    const until = Number(request.data?.until) > 0 ? Number(request.data.until) : 0; // end of a custom range (0 = until now)
    const sinceTs = Timestamp.fromMillis(since);
    const [users, snap] = await Promise.all([loadActiveUsers(), db.collection("leads").get()]);
    const leads = snap.docs.map((x) => ({ id: x.id, ...x.data() })).filter((l) => !branch || l.branch === branch);
    const rows = Object.fromEntries(csUsers(users).map((u) => [u.id, {
      id: u.id, name: u.name || "", attempts: 0, answered: 0, noAnswer: 0, unlogged: 0, whatsapp: 0, apiMessages: 0, filesTouched: 0, filesReached: 0,
      owned: 0, overdue: 0, neverContacted: 0, enrolled: 0, responseSum: 0, responseN: 0, avgFirstResponseH: null,
    }]));
    // workload now
    for (const l of leads) {
      const r = rows[l.assignedTo];
      if (!r) continue;
      if (isOpen(l)) {
        r.owned++;
        if (officialLate(ms(l.nextFollowUp), nowMs) && !onSite(l, nowMs)) r.overdue++;
        if (!l.firstResponseAt && !l.lastContactAt && !l.callActivityAt && !(l.noAnswerCount > 0) && !l.onSiteAt && !l.visitedAt) r.neverContacted++;
      }
      if (l.stage === "ENROLLED" && ms(l.enrolledAt) >= since && (!until || ms(l.enrolledAt) <= until)) r.enrolled++;
      if (ms(l.firstResponseAt) >= since && (!until || ms(l.firstResponseAt) <= until) && ms(l.createdAt)) { r.responseSum += Math.max(0, ms(l.firstResponseAt) - ms(l.createdAt)); r.responseN++; }
    }
    // activity in the period
    const touched = leads.filter((l) => ms(l.callActivityAt) >= since || ms(l.lastContactAt) >= since);
    for (let i = 0; i < touched.length; i += 20) {
      await Promise.all(touched.slice(i, i + 20).map(async (l) => {
        const acts = (await db.collection("leads").doc(l.id).collection("activity").where("at", ">=", sinceTs).get()).docs
          .map((x) => x.data()).filter((x) => x.byId && TOUCHES.includes(x.type) && (!until || ms(x.at) <= until)).sort((x, y) => ms(x.at) - ms(y.at));
        const people = acts.reduce((m, x) => { (m[x.byId] ||= []).push(x); return m; }, {});
        for (const [uid, list] of Object.entries(people)) {
          const r = rows[uid];
          if (!r) continue;
          const of = (type) => list.filter((x) => x.type === type);
          const answered = of("CALL").length;
          const noAnswer = of("NO_ANSWER").length;
          const callback = of("CALLBACK").length;
          const unlogged = Math.max(0, presses(of("DIAL").map((x) => ms(x.at))) - answered - noAnswer - callback);
          r.answered += answered; r.noAnswer += noAnswer; r.unlogged += unlogged; r.attempts += answered + noAnswer + callback + unlogged;
          r.whatsapp += Math.max(of("WHATSAPP").length, presses(of("WA_OPEN").map((x) => ms(x.at))));
          r.apiMessages += of("WHATSAPP").filter((x) => x.api === true).length;
          r.filesTouched++;
          if (answered) r.filesReached++;
        }
      }));
    }
    const staff = Object.values(rows).map(({ responseSum, responseN, ...r }) => ({ ...r, avgFirstResponseH: responseN ? Math.round((responseSum / responseN / 3600e3) * 10) / 10 : null }))
      .sort((a, b) => (b.attempts + b.whatsapp) - (a.attempts + a.whatsapp) || a.name.localeCompare(b.name, "ar"));
    return { staff, since };
  });

  // --- automatic re-assignment ----------------------------------------------
  // The pure part: which files move to whom. `delayHours` counts after the
  // next follow-up date (or after the file was handed over, if later), in
  // working time when the company's SLA settings say so.
  function planReassignments({ leads, users, now, delayHours, slaCfg }) {
    const staff = csUsers(users);
    const plans = [];
    for (const l of leads) {
      if (!isOpen(l) || !l.assignedTo || onSite(l, now)) continue;
      const due = ms(l.nextFollowUp);
      if (!due || !officialLate(due, now)) continue;
      if (ms(l.lastContactAt) > due) continue; // contacted since the date passed
      const since = Math.max(due, ms(l.assignedAt));
      if (businessMs(since, now, OFFICIAL_HOURS) < delayHours * 3600e3) continue; // official hours, Sunday–Thursday 7:30–14:00
      const candidates = staff.filter((u) => u.id !== l.assignedTo);
      if (!candidates.length) continue;
      const to = candidates[Math.floor(random() * candidates.length)];
      plans.push({ lead: l, to, hours: Math.floor((now - since) / 3600e3) });
    }
    return plans;
  }

  async function runAutoReassign() {
    const ps = await loadPlatformSettings();
    const delayHours = Number(ps.leadReassignHours) || 0;
    if (ps.leadAutoReassign !== true || delayHours <= 0) return { moved: 0, off: true };
    const [users, slaSnap, snap] = await Promise.all([
      loadActiveUsers(),
      db.collection("settings").doc("sla").get(),
      db.collection("leads").where("nextFollowUp", "<", Timestamp.now()).get(),
    ]);
    const nowMs = Date.now();
    const leads = snap.docs.map((x) => ({ id: x.id, ...x.data() }));
    const plans = planReassignments({ leads, users, now: nowMs, delayHours, slaCfg: normalizeSla(slaSnap.exists ? slaSnap.data() : {}) });
    const now = Timestamp.now();
    const byTarget = new Map();
    for (const p of plans) {
      const ref = db.collection("leads").doc(p.lead.id);
      const text = `نُقل الملف تلقائياً من ${p.lead.assignedToName || "—"} إلى ${p.to.name || ""} لعدم التواصل خلال ${delayHours} ساعة بعد موعد المتابعة`;
      await ref.update({ assignedTo: p.to.id, assignedToName: p.to.name || "", assignedAt: now, assignedByName: "تلقائي", reassignCount: FieldValue.increment(1) });
      await ref.collection("activity").add({ type: "REASSIGN", byId: null, byName: "النظام", at: now, text });
      byTarget.set(p.to.id, [...(byTarget.get(p.to.id) || []), p.lead.id]);
      if (p.lead.assignedTo) {
        await notifyUsers([p.lead.assignedTo], { title: "نُقل ملف عميل جديد", body: `نُقل ملف ${p.lead.parentName || ""} إلى ${p.to.name || ""} لعدم التواصل في الموعد`, complaintId: p.lead.id, type: "LEAD_NEW" }).catch(() => {});
      }
    }
    for (const [uid, ids] of byTarget) {
      await notifyUsers([uid], {
        title: "عملاء جدد أُسندوا إليك",
        body: ids.length === 1 ? "أُسند إليك ملف عميل جديد تأخّرت متابعته" : `أُسند إليك ${ids.length} من العملاء الجدد تأخّرت متابعتهم`,
        complaintId: ids.length === 1 ? ids[0] : "", type: "LEAD_NEW",
      }).catch(() => {});
    }
    return { moved: plans.length };
  }
  out.leadAutoReassign = onSchedule({ schedule: "every 30 minutes", timeZone: "Asia/Riyadh", timeoutSeconds: 300 }, async () => {
    const r = await runAutoReassign();
    if (r.moved) console.log("lead auto reassign", r.moved);
  });

  // --- "no answer" WhatsApp ----------------------------------------------------
  // Templates (settings/whatsappApi.templates): leadNoAnswerInquiry for a file
  // still at «استفسار جديد», leadNoAnswerQualified from «تم التواصل» onwards.
  // Variables: {{1}} the parent, {{2}} the student(s), {{3}} the branch; and the
  // "contact the branch" button.
  out.sendLeadNoAnswerWa = onCall({ secrets: WA_SECRETS, timeoutSeconds: 60 }, async (request) => {
    const caller = await ownerCaller(request, "leads");
    const ref = db.collection("leads").doc(String(request.data?.leadId || "_"));
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError("not-found", "لم يتم العثور على ملف العميل.");
    const l = snap.data();
    if (!isOpen(l)) throw new HttpsError("failed-precondition", "الملف مغلق.");
    const to = toIntlNumber(l.phone);
    if (!to) throw new HttpsError("failed-precondition", "لا يوجد رقم جوال صحيح لولي الأمر.");
    if (!WA_API_ENABLED || !taqnyatSend) throw new HttpsError("failed-precondition", "واتساب API غير مفعّل.");
    const kind = l.stage === "INQUIRY" ? "INQUIRY" : "QUALIFIED";
    const ws = (await db.collection("settings").doc("whatsappApi").get()).data() || {};
    const name = String((ws.templates || {})[NO_ANSWER_KINDS[kind]] || "").trim();
    if (!ws.enabled || !name) throw new HttpsError("failed-precondition", `أضف اسم قالب «${kind === "INQUIRY" ? "عدم الرد — استفسار" : "عدم الرد — تم التواصل"}» في إعدادات واتساب API.`);
    const gap = Date.now() - ms(l.noAnswerWaAt);
    if (gap < RESEND_GAP_MS) throw new HttpsError("resource-exhausted", "أُرسلت رسالة لهذا العميل قبل أقل من 6 ساعات.");
    const branch = l.branch ? (await db.collection("branches").doc(l.branch).get()).data()?.name || "" : "";
    const students = (l.students || []).map((s) => s.name).filter(Boolean).join("، ") || "أبنائكم";
    try {
      await taqnyatSend({
        to, type: "template", template: { name, language: { code: ws.language || "ar" } },
        components: [
          { type: "body", parameters: [l.parentName || "ولي الأمر الكريم", students, branch || "مدارس المكتشف العالمية"].map((x) => ({ type: "text", text: waParam(x) })) },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: `BR-${l.branch || ""}` }] },
        ],
      }, { kind: "leadNoAnswer", event: kind, collection: "leads", docId: snap.id });
    } catch (err) {
      throw new HttpsError("internal", `تعذّر إرسال الرسالة: ${String(err.message || err).slice(0, 200)}`);
    }
    const now = Timestamp.now();
    await ref.update({ noAnswerWaAt: now, noAnswerWaCount: FieldValue.increment(1), callActivityAt: now });
    await ref.collection("activity").add({
      type: "WHATSAPP", api: true, byId: caller.uid, byName: caller.name || "", at: now,
      text: `رسالة واتساب (لم يرد — ${kind === "INQUIRY" ? "استفسار جديد" : "تم التواصل"})`,
    });
    return { ok: true, kind };
  });

  // For tests only: not enumerable, so Object.assign(exports, …) leaves it out.
  Object.defineProperty(out, "__test", { value: { planReassignments, runAutoReassign }, enumerable: false });
  return out;
};
