// «التقرير اليومي للفروع» — each branch's morning report, sent on WhatsApp
// at 8:00 on school days (Sunday–Thursday) to the numbers set for the branch
// (settings/branchDailyReport.phones.{branch}). The message (template
// «branchDailyReport») carries the counts; its link opens the full report:
//   - feedback (الملاحظات) and tech tickets (البلاغات): late, escalated, reopened
//   - today's visits: new customers (registration visits) and current students' parents
//   - «حل غير موضح»: feedback and tickets solved in the last week with a resolution that only says «تم الحل» (vagueResolution.js)
//   - visits not closed (past days still open, parents waiting at the branch)
//   - the branch's trips today, school programmes today, facilities maintenance
//   - «وسام التميّز»: the five who solved the most feedback (last 30 days) — Thursday's report only
//   settings/branchDailyReport { enabled, users: { branch: [uid] }, lastRun }
//   branchReports/{token}   one branch's report for one day (the data as sent; no phones or IDs)
// Read and written only here (firestore.rules deny the collection). Two
// functions: branchReportRun (the schedule) and branchReport (open a report
// by its link; preview / send now for admins).

const { isVagueComplaint, isVagueTicket } = require("./vagueResolution");

const RESOLVED = ["SOLVED", "CLOSED", "REJECTED"];
const TECH_OPEN = ["NEW", "ASSIGNED", "IN_PROGRESS", "REOPENED"];
const LEAD_VISIT_OPEN = ["REQUESTED", "SCHEDULED", "CONFIRMED", "ARRIVED"];
const MNT_OPEN = ["NEW", "ASSIGNED", "IN_PROGRESS", "WAITING_PARTS"];
const TZ = 3 * 3600e3;
const KEEP_DAYS = 14;
const LIST_MAX = 25;
const STAR_DAYS = 30;
const STAR_COUNT = 5;
// The activity-log actions that put a person's own solution on a record.
const SOLVE_ACTIONS = ["SOLUTION_ADDED", "PARTIAL_SOLUTION_ADDED", "VISIT_MET"];

module.exports = function branchReportModule(d) {
  const {
    db, Timestamp, HttpsError, onCall, onSchedule, crypto, taqnyatSend, waParam, toIntlNumber,
    WA_API_ENABLED, WA_SECRETS = [], PUBLIC_APP_URL, SCHOOL_NAME, riyadhDay,
  } = d;
  const out = {};
  const ms = (t) => (t?.toMillis ? t.toMillis() : 0);
  const dayOf = (t) => (ms(t) ? new Date(ms(t) + TZ).toISOString().slice(0, 10) : "");
  const plusDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
  const timeOf = (t) => (ms(t) ? new Date(ms(t) + TZ).toISOString().slice(11, 16) : "");
  const ageDays = (t, day) => (ms(t) ? Math.max(0, Math.round((Date.parse(`${day}T12:00:00Z`) - (ms(t) + TZ)) / 86400e3)) : 0);
  const token = () => Array.from(crypto.randomBytes(24), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  const DAY_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const dayLabel = (day) => `${DAY_AR[new Date(`${day}T12:00:00Z`).getUTCDay()]} ⁦${day}⁩`;
  const cleanPhone = (p) => toIntlNumber(p) || "";

  // A school programme cycle's class days (as in functions/support.js).
  const classDay = (c, day) => day >= c.startDay && day <= c.endDay && (c.weekdays || [1, 4]).includes(new Date(`${day}T12:00:00Z`).getUTCDay()) && !(c.holidays || []).includes(day);

  // --- «وسام التميّز» ----------------------------------------------------------
  // Per branch, the five who solved the most feedback in the 30 days before
  // `day`. Credit goes to whoever wrote a solution (or a part of it, or met the
  // parent and solved it) per the record's activity log — not to every
  // assignee, as quality officers are assigned automatically. Ties: more solved
  // within the deadline, then by name.
  async function topSolvers(day) {
    const end = Date.parse(`${day}T00:00:00+03:00`);
    const solved = await db.collection("complaints")
      .where("solvedAt", ">=", Timestamp.fromMillis(end - STAR_DAYS * 86400e3))
      .where("solvedAt", "<", Timestamp.fromMillis(end)).get();
    // Reopened and rejected records don't count.
    const docs = solved.docs.filter((x) => { const c = x.data(); return c.branch && !c.deletedAt && ["SOLVED", "CLOSED"].includes(c.status); });
    const branches = new Map();
    for (let i = 0; i < docs.length; i += 50) {
      const part = docs.slice(i, i + 50);
      const logs = await Promise.all(part.map((x) => x.ref.collection("activityLog").where("action", "in", SOLVE_ACTIONS).get()));
      part.forEach((x, j) => {
        const c = x.data();
        const solvers = new Set(logs[j].docs.map((l) => l.data())
          .filter((l) => l.actorId && (l.action !== "VISIT_MET" || l.metadata?.solved === true))
          .map((l) => l.actorId));
        const onTime = ms(c.dueDate) > 0 && ms(c.solvedAt) <= ms(c.dueDate);
        if (!branches.has(c.branch)) branches.set(c.branch, new Map());
        const people = branches.get(c.branch);
        solvers.forEach((id) => {
          const p = people.get(id) || { solved: 0, onTime: 0 };
          p.solved++;
          if (onTime) p.onTime++;
          people.set(id, p);
        });
      });
    }
    // Names from the user accounts; a stopped or removed account is left out.
    const ids = [...new Set([...branches.values()].flatMap((m) => [...m.keys()]))];
    const users = new Map();
    for (let i = 0; i < ids.length; i += 300) {
      const snaps = await db.getAll(...ids.slice(i, i + 300).map((id) => db.collection("users").doc(id)));
      snaps.forEach((x) => { const u = x.exists ? x.data() : null; if (u && u.active !== false && u.name) users.set(x.id, u); });
    }
    return new Map([...branches].map(([b, people]) => [b, [...people]
      .filter(([id]) => users.has(id))
      .map(([id, p]) => ({ name: String(users.get(id).name), title: String(users.get(id).jobTitle || ""), ...p }))
      .sort((a, z) => z.solved - a.solved || z.onTime - a.onTime || a.name.localeCompare(z.name, "ar"))
      .slice(0, STAR_COUNT)]));
  }

  // --- the report of every branch for one day ----------------------------------
  async function build(day) {
    const from = Timestamp.fromMillis(Date.parse(`${day}T00:00:00+03:00`));
    const to = Timestamp.fromMillis(Date.parse(`${day}T23:59:59+03:00`));
    const weekAgo = Timestamp.fromMillis(Date.parse(`${plusDays(day, -7)}T00:00:00+03:00`));
    const [branchesSnap, complaints, tickets, appts, pastAppts, leadToday, leadPast, waiting, trips, cycles, mnt, solvedRecent, ticketsRecent] = await Promise.all([
      db.collection("branches").get(),
      db.collection("complaints").where("status", "not-in", RESOLVED).get(),
      db.collection("techSupportTickets").where("status", "in", TECH_OPEN).get(),
      db.collection("appointments").where("start", ">=", from).where("start", "<=", to).get(),
      db.collection("appointments").where("start", ">=", weekAgo).where("start", "<", from).get(),
      db.collection("leadVisits").where("dayKey", "==", day).get(),
      db.collection("leadVisits").where("dayKey", ">=", plusDays(day, -KEEP_DAYS)).where("dayKey", "<", day).get(),
      db.collection("complaints").where("viaVisitQr", "==", true).where("visitStatus", "==", "WAITING").get(),
      db.collection("trips").where("date", "==", day).get(),
      db.collection("supportCycles").where("status", "==", "ACTIVE").get(),
      db.collection("mntTickets").where("status", "in", MNT_OPEN).get(),
      // Solved in the last week — checked for a resolution that says nothing.
      db.collection("complaints").where("solvedAt", ">=", weekAgo).get(),
      db.collection("techSupportTickets").where("updatedAt", ">=", weekAgo).get(),
    ]);
    const names = Object.fromEntries(branchesSnap.docs.map((x) => [x.id, String(x.data().name || x.id)]));
    const reports = new Map();
    const of = (b) => {
      if (!b || !names[b]) return null;
      if (!reports.has(b)) {
        reports.set(b, {
          branch: b, branchName: names[b], day, school: SCHOOL_NAME,
          feedback: { late: [], escalated: [], reopened: [] }, tech: { late: [], escalated: [], reopened: [] },
          vague: { feedback: [], tech: [] },
          visits: [], openVisits: [], trips: [], programmes: [], maintenance: { open: 0, late: 0, urgent: 0, unassigned: 0, list: [] },
        });
      }
      return reports.get(b);
    };
    Object.keys(names).forEach(of);

    // The honour list is in Thursday's report only (and never holds back the report itself).
    try {
      if (new Date(`${day}T12:00:00Z`).getUTCDay() === 4) (await topSolvers(day)).forEach((list, b) => { const r = of(b); if (r) Object.assign(r, { stars: list, starsDays: STAR_DAYS }); });
    } catch (err) {
      console.error("branch report top solvers", err.message);
    }

    // Feedback and tech tickets still open.
    complaints.docs.forEach((x) => {
      const c = x.data();
      const r = of(c.branch);
      if (!r || c.deletedAt) return;
      const item = { no: c.complaintId || "", student: c.studentName || "", type: c.complaintType || "", subType: c.subType || "", status: c.status || "", days: ageDays(c.createdAt, day), staff: (c.assignedToNames || []).slice(0, 3).join("، ") };
      if (c.isOverdue) r.feedback.late.push(item);
      if (c.status === "ESCALATED" || c.wasEscalated) r.feedback.escalated.push(item);
      if (c.reopened || c.status === "REOPENED") r.feedback.reopened.push(item);
    });
    tickets.docs.forEach((x) => {
      const t = x.data();
      const r = of(t.branch);
      if (!r) return;
      const item = { no: t.ticketId || "", student: t.studentName || "", type: t.problemType || "", subType: t.platform || "", status: t.status || "", days: ageDays(t.createdAt, day), staff: (t.assignedToNames || []).slice(0, 3).join("، ") };
      if (t.isOverdue) r.tech.late.push(item);
      if ((t.escalation || 0) >= 1) r.tech.escalated.push(item);
      if (t.status === "REOPENED" || (t.reopenCount || 0) > 0) r.tech.reopened.push(item);
    });

    // «حل غير موضح»: solved in the last week with only «تم الحل» and the like.
    const solverOf = (r) => {
      const parts = [...new Set((r.solutions || []).map((p) => p.byName).filter(Boolean))];
      return (parts.length ? parts.join("، ") : (r.solvedByName || r.visitMetByName || "")).slice(0, 80);
    };
    const snip = (v) => String(v || "").replace(/\s+/g, " ").trim().slice(0, 80);
    solvedRecent.docs.forEach((x) => {
      const c = x.data();
      const r = of(c.branch);
      if (!r || c.deletedAt || !isVagueComplaint(c)) return;
      r.vague.feedback.push({ no: c.complaintId || "", student: c.studentName || "", type: c.complaintType || "", status: c.status || "", days: ageDays(c.solvedAt, day), staff: (c.assignedToNames || []).slice(0, 3).join("، "), solver: solverOf(c), reply: snip(c.solutionDetails) });
    });
    ticketsRecent.docs.forEach((x) => {
      const t = x.data();
      const r = of(t.branch);
      if (!r || !isVagueTicket(t)) return;
      r.vague.tech.push({ no: t.ticketId || "", student: t.studentName || "", type: t.problemType || "", status: t.status || "", days: ageDays(t.updatedAt, day), staff: (t.assignedToNames || []).slice(0, 3).join("، "), solver: solverOf(t), reply: snip(t.resolutionNote) });
    });

    // Today's visits: new customers from their registration visits, current
    // students' parents from the visits booked on a feedback record.
    leadToday.docs.forEach((x) => {
      const v = x.data();
      const r = of(v.branch);
      if (!r || v.status === "CANCELLED") return;
      r.visits.push({ kind: "NEW", enrollFor: v.enrollFor || "", time: timeOf(v.at), name: v.parentName || "", students: v.students || "", status: v.status || "", purpose: v.type || "" });
    });
    const complaintIds = [...new Set([...appts.docs, ...pastAppts.docs].map((x) => x.data()).filter((a) => a.complaintDocId && a.kind !== "NEW_STUDENT").map((a) => a.complaintDocId))];
    const recs = new Map();
    for (let i = 0; i < complaintIds.length; i += 300) {
      const snaps = await db.getAll(...complaintIds.slice(i, i + 300).map((id) => db.collection("complaints").doc(id)));
      snaps.forEach((s) => { if (s.exists) recs.set(s.id, s.data()); });
    }
    appts.docs.forEach((x) => {
      const a = x.data();
      if (!a.complaintDocId || a.kind === "NEW_STUDENT" || !["REQUESTED", "CONFIRMED", "CHECKED_IN"].includes(a.status)) return;
      const c = recs.get(a.complaintDocId) || {};
      const r = of(a.branch || c.branch);
      if (!r) return;
      r.visits.push({ kind: "CURRENT", time: timeOf(a.start), name: c.parentName || "", students: c.studentName || "", status: a.status, purpose: c.complaintId ? `ملاحظة ${c.complaintId}` : "" });
    });
    // Not closed: registration visits of the last two weeks still open, a
    // current student's booked visit of the last week never checked in, and
    // parents who checked in at the branch (QR) and were not met yet.
    leadPast.docs.forEach((x) => {
      const v = x.data();
      const r = of(v.branch);
      if (!r || !LEAD_VISIT_OPEN.includes(v.status)) return;
      r.openVisits.push({ kind: "NEW", enrollFor: v.enrollFor || "", day: v.dayKey, time: timeOf(v.at), name: v.parentName || "", students: v.students || "", status: v.status });
    });
    pastAppts.docs.forEach((x) => {
      const a = x.data();
      if (!a.complaintDocId || a.kind === "NEW_STUDENT" || !["REQUESTED", "CONFIRMED"].includes(a.status)) return;
      const c = recs.get(a.complaintDocId) || {};
      if (RESOLVED.includes(c.status)) return;
      const r = of(a.branch || c.branch);
      if (!r) return;
      r.openVisits.push({ kind: "CURRENT", day: dayOf(a.start), time: timeOf(a.start), name: c.parentName || "", students: c.studentName || "", status: a.status });
    });
    waiting.docs.forEach((x) => {
      const c = x.data();
      const r = of(c.branch);
      if (!r || dayOf(c.visitArrivedAt || c.createdAt) >= day) return;
      r.openVisits.push({ kind: "CURRENT", day: dayOf(c.visitArrivedAt || c.createdAt), time: timeOf(c.visitArrivedAt || c.createdAt), name: c.parentName || "", students: c.studentName || "", status: "WAITING" });
    });

    // The branch's trips today (approved ones).
    trips.docs.forEach((x) => {
      const t = x.data();
      if (!["OPEN", "CLOSED", "COMPLETED"].includes(t.status)) return;
      (t.branches || []).forEach((b) => { const r = of(b); if (r) r.trips.push({ title: t.title || "", destination: t.destination || "", depart: t.departTime || "", back: t.returnTime || "", code: t.tripCode || "" }); });
    });

    // School programmes with a class today: the branch's groups and students.
    const todays = cycles.docs.filter((x) => classDay(x.data(), day));
    const [groupSnaps, studentSnaps] = await Promise.all([
      Promise.all(todays.map((x) => x.ref.collection("groups").get())),
      Promise.all(todays.map((x) => x.ref.collection("students").where("status", "==", "CONSENTED").get())),
    ]);
    todays.forEach((x, i) => {
      const c = x.data();
      const size = {};
      studentSnaps[i].docs.forEach((s) => { const e = s.data(); [...new Set([e.groupId, ...(e.extraGroups || [])].filter(Boolean))].forEach((g) => { size[g] = (size[g] || 0) + 1; }); });
      const byBranch = {};
      groupSnaps[i].docs.forEach((g) => {
        const gd = g.data();
        if (!size[g.id]) return;
        const wd = Array.isArray(gd.days) && gd.days.length ? gd.days : null;
        if (wd && !wd.includes(new Date(`${day}T12:00:00Z`).getUTCDay())) return;
        (byBranch[gd.branch || ""] ||= []).push({ name: gd.name || "", subject: gd.subject || "", teacher: gd.teacher || "", room: gd.room || "", students: size[g.id] });
      });
      Object.entries(byBranch).forEach(([b, groups]) => {
        const r = of(b);
        if (!r) return;
        r.programmes.push({ cycle: c.title || "", start: c.startTime || "", end: c.endTime || "", groups: groups.sort((a, z) => a.name.localeCompare(z.name, "ar")), students: groups.reduce((n, g) => n + g.students, 0) });
      });
    });

    // Facilities maintenance still open.
    const now = Date.now();
    mnt.docs.forEach((x) => {
      const t = x.data();
      const r = of(t.branch);
      if (!r) return;
      const late = ms(t.dueAt) > 0 && ms(t.dueAt) < now;
      const m = r.maintenance;
      m.open++;
      if (late) m.late++;
      if (t.priority === "URGENT") m.urgent++;
      if (t.status === "NEW") m.unassigned++;
      m.list.push({ no: t.number || "", title: t.title || "", place: t.place || "", priority: t.priority || "NORMAL", status: t.status || "", late, days: ageDays(t.createdAt, day), tech: t.techName || "" });
    });

    // Sorted, and the long lists cut (the counts stay).
    const PRI = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };
    reports.forEach((r) => {
      ["feedback", "tech"].forEach((k) => Object.keys(r[k]).forEach((s) => { r[k][`${s}N`] = r[k][s].length; r[k][s] = r[k][s].sort((a, b) => b.days - a.days).slice(0, LIST_MAX); }));
      ["feedback", "tech"].forEach((k) => { r.vague[`${k}N`] = r.vague[k].length; r.vague[k] = r.vague[k].sort((a, b) => a.days - b.days).slice(0, LIST_MAX); });
      r.visits.sort((a, b) => a.time.localeCompare(b.time));
      r.openVisitsN = r.openVisits.length;
      r.openVisits = r.openVisits.sort((a, b) => b.day.localeCompare(a.day)).slice(0, LIST_MAX);
      r.maintenance.list = r.maintenance.list.sort((a, b) => Number(b.late) - Number(a.late) || (PRI[a.priority] ?? 2) - (PRI[b.priority] ?? 2) || b.days - a.days).slice(0, LIST_MAX);
    });
    return reports;
  }

  // The message: {{1}} branch, {{2}} the day, {{3}} feedback and tickets,
  // {{4}} visits, trips, programmes and maintenance, {{5}} the full report.
  const lines = (r) => {
    const f = r.feedback;
    const t = r.tech;
    const newN = r.visits.filter((v) => v.kind === "NEW").length;
    return [
      `الملاحظات: متأخرة ${f.lateN}، مصعّدة ${f.escalatedN}، معاد فتحها ${f.reopenedN} | البلاغات التقنية: متأخرة ${t.lateN}، مصعّدة ${t.escalatedN}، معاد فتحها ${t.reopenedN}${r.vague.feedbackN + r.vague.techN ? ` | حل غير موضح: ${r.vague.feedbackN + r.vague.techN}` : ""}`,
      `زيارات اليوم ${r.visits.length} (عملاء جدد ${newN}، طلاب حاليون ${r.visits.length - newN}) | زيارات غير مقفلة ${r.openVisitsN} | رحلات اليوم ${r.trips.length} | البرامج الدراسية اليوم ${r.programmes.reduce((n, p) => n + p.groups.length, 0)} مجموعة | الصيانة: مفتوحة ${r.maintenance.open}، متأخرة ${r.maintenance.late}`,
    ];
  };
  async function waSettings() {
    if (!WA_API_ENABLED) return null;
    const s = (await db.collection("settings").doc("whatsappApi").get()).data() || {};
    const name = (s.templates || {}).branchDailyReport || "";
    return s.enabled && name ? { name, language: s.language || "ar" } : null;
  }
  async function save(r, extra = {}) {
    const tk = token();
    await db.collection("branchReports").doc(tk).set({ ...r, ...extra, createdAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() + KEEP_DAYS * 86400e3) });
    return tk;
  }
  // One branch's report saved and sent to its numbers; returns { sent, failed }.
  async function sendOne(r, phones, wa) {
    const tk = await save(r, { sentTo: phones.length });
    const link = `${PUBLIC_APP_URL}/branch-report/${tk}`;
    const res = { sent: 0, failed: 0, errors: [] };
    if (!wa) return { ...res, noTemplate: true, link };
    const [l3, l4] = lines(r);
    const body = { type: "body", parameters: [r.branchName, dayLabel(r.day), l3, l4, link].map((v) => ({ type: "text", text: waParam(v) })) };
    const button = { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: `BR-${r.branch}` }] };
    const send = (to) => taqnyatSend({ to, type: "template", template: { name: wa.name, language: { code: wa.language } }, components: wa.noButton ? [body] : [body, button] }, { kind: "branchReport", branch: r.branch });
    for (const to of phones) {
      try {
        try {
          await send(to);
        } catch (err) {
          // A template made without the «contact the branch» URL button
          // rejects the button parameter (Invalid Parameter, 100): sent
          // again without it, and so for the rest of this run.
          if (wa.noButton || !/Invalid Parameter|رمز 100/i.test(`${err.message} ${err.providerBody || ""}`)) throw err;
          wa.noButton = true;
          await send(to);
        }
        res.sent++;
      } catch (err) {
        res.failed++;
        res.errors.push(`${to.slice(0, 5)}…${to.slice(-2)}: ${String(err.message || err).slice(0, 150)}`);
      }
    }
    return { ...res, link };
  }
  async function runAll(day, onlyBranch = "") {
    const cfg = (await db.collection("settings").doc("branchDailyReport").get()).data() || {};
    const wa = await waSettings();
    const reports = await build(day);
    const result = { day, branches: 0, sent: 0, failed: 0, noTemplate: !wa, errors: [] };
    // Recipients: the system's user accounts picked for each branch
    // (settings users: { branch: [uid] }); sent to the mobile on their profile.
    const uids = [...new Set(Object.values(cfg.users || {}).flat().filter((x) => typeof x === "string" && x))];
    const people = new Map();
    for (let i = 0; i < uids.length; i += 300) {
      const snaps = await db.getAll(...uids.slice(i, i + 300).map((id) => db.collection("users").doc(id)));
      snaps.forEach((x) => { if (x.exists) people.set(x.id, x.data()); });
    }
    for (const [b, r] of reports) {
      if (onlyBranch && b !== onlyBranch) continue;
      const picked = (cfg.users?.[b] || []).map((id) => people.get(id)).filter((u) => u && u.active !== false);
      picked.filter((u) => !cleanPhone(u.phone)).forEach((u) => result.errors.push(`${r.branchName}: ${u.name || u.email || "—"} — لا يوجد رقم جوال في حسابه`));
      const phones = [...new Set(picked.map((u) => cleanPhone(u.phone)).filter(Boolean))];
      if (!phones.length) continue;
      const x = await sendOne(r, phones, wa);
      result.branches++;
      result.sent += x.sent;
      result.failed += x.failed;
      result.errors.push(...x.errors.map((e) => `${r.branchName}: ${e}`));
    }
    await db.collection("settings").doc("branchDailyReport").set({ lastRun: { ...result, errors: result.errors.slice(0, 20), at: Timestamp.now() } }, { merge: true });
    return result;
  }

  // 8:00 on school days.
  out.branchReportRun = onSchedule({ schedule: "0 8 * * 0-4", timeZone: "Asia/Riyadh", secrets: WA_SECRETS, timeoutSeconds: 540, memory: "1GiB" }, async () => {
    const cfg = (await db.collection("settings").doc("branchDailyReport").get()).data() || {};
    if (cfg.enabled !== true) return;
    const r = await runAll(riyadhDay());
    console.log("branch daily report", JSON.stringify({ ...r, errors: r.errors.length }));
    // Old reports go.
    const old = await db.collection("branchReports").where("expiresAt", "<", Timestamp.now()).limit(400).get();
    if (!old.empty) { const batch = db.batch(); old.docs.forEach((x) => batch.delete(x.ref)); await batch.commit(); }
  });

  // { token } → the report (anyone with the link, until it expires).
  // { action: "preview", branch } → today's report built now, not sent (its link).
  // { action: "send", branch? } → today's report sent now (one branch or all).
  // Preview and send: admins and the owner.
  out.branchReport = onCall({ secrets: WA_SECRETS, timeoutSeconds: 540, memory: "1GiB" }, async (request) => {
    const dd = request.data || {};
    if (!dd.action) {
      const tk = String(dd.token || "");
      if (!/^[a-z0-9]{20,40}$/.test(tk)) throw new HttpsError("not-found", "الرابط غير صحيح.");
      const r = (await db.collection("branchReports").doc(tk).get()).data();
      if (!r || ms(r.expiresAt) < Date.now()) throw new HttpsError("not-found", "انتهت صلاحية رابط التقرير.");
      const { createdAt, expiresAt, sentTo, ...data } = r; // eslint-disable-line no-unused-vars
      return { ...data, createdAt: ms(createdAt) };
    }
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!u || u.active === false || !(u.role === "ADMIN" || u.isOwner === true)) throw new HttpsError("permission-denied", "للإدارة فقط.");
    const day = riyadhDay();
    const branch = typeof dd.branch === "string" ? dd.branch : "";
    if (dd.action === "preview") {
      const reports = await build(day);
      const r = reports.get(branch);
      if (!r) throw new HttpsError("not-found", "الفرع غير موجود.");
      const tk = await save(r, { preview: true });
      return { link: `${PUBLIC_APP_URL}/branch-report/${tk}`, token: tk, lines: lines(r) };
    }
    if (dd.action === "send") return runAll(day, branch);
    throw new HttpsError("invalid-argument", "طلب غير صالح.");
  });

  return out;
};
