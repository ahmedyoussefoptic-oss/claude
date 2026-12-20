// «التقرير اليومي لمهام الاتصالات» — the call centre's end-of-day report, sent
// on WhatsApp at 15:00 on school days (Sunday–Thursday) to the system accounts
// picked in Settings (settings/callDailyReport { enabled, users: [uid], lastRun }),
// the same way as the branches' report (functions/branchReport.js). The
// message (template «callDailyReport») carries the counts; its link opens the
// full report (callReports/{token}, kept two weeks):
//   - today's calls: attempts and their results, calls finished, WhatsApp, notes
//   - what is left: pending, due today, late, without an agent
//   - each agent (calls, answer rate, what they still owe, idle agents)
//   - each active campaign (progress, today's calls, late, days left)
//   - each branch's calls and what is left
//   - the new customers: calls and WhatsApp from their files (also counted in
//     the day's totals), who made them, and who was not contacted yet
//   - the call analysis (the calls page: Bevatel's calls): inbound answered /
//     missed and the numbers not called back, waits and talk times, each branch,
//     agent and queue, the busy hours, and the last week day by day
// Counts only: no parent names, phones or IDs are stored in the report.
// Two functions: callsReportRun (the schedule) and callsReport (open a report
// by its link; preview / send now for admins).

const { dayLate } = require("./businessTime");

const TZ = 3 * 3600e3;
const KEEP_DAYS = 14;

module.exports = function callReportModule(d) {
  const {
    db, Timestamp, HttpsError, onCall, onSchedule, crypto, taqnyatSend, waParam, toIntlNumber,
    WA_API_ENABLED, WA_SECRETS = [], PUBLIC_APP_URL, SCHOOL_NAME, riyadhDay,
  } = d;
  const out = {};
  const ms = (t) => (t?.toMillis ? t.toMillis() : 0);
  const dayOf = (t) => new Date(t + TZ).toISOString().slice(0, 10);
  const token = () => Array.from(crypto.randomBytes(24), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  const DAY_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const dayLabel = (day) => `${DAY_AR[new Date(`${day}T12:00:00Z`).getUTCDay()]} ⁦${day}⁩`;
  const cleanPhone = (p) => toIntlNumber(p) || "";
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400e3);

  // --- the call analysis (collection «calls», filled from Bevatel) -------------
  // Counts only: the numbers are used to see which missed calls nobody
  // returned, and are not kept.
  const avg = (list) => (list.length ? Math.round(list.reduce((s, v) => s + v, 0) / list.length) : null);
  async function analyse(day) {
    const from = new Date(Date.parse(`${day}T12:00:00Z`) - 6 * 86400e3).toISOString().slice(0, 10);
    const [snap, cfgSnap, branchesSnap] = await Promise.all([
      db.collection("calls").where("day", ">=", from).where("day", "<=", day).get(),
      db.collection("settings").doc("bevatel").get(),
      db.collection("branches").get(),
    ]);
    const branchName = Object.fromEntries(branchesSnap.docs.map((x) => [x.id, String(x.data().name || x.id)]));
    const all = snap.docs.map((x) => x.data());
    const week = all;
    const today = all.filter((c) => c.day === day);
    const timed = (l) => l.filter((c) => c.talkSec > 0);
    const group = (list, key) => list.reduce((m, c) => { const k = key(c) || ""; (m[k] ||= []).push(c); return m; }, {});
    const figures = (list) => {
      const inb = list.filter((c) => c.dir === "in");
      const ans = inb.filter((c) => c.answered);
      return { inbound: inb.length, answered: ans.length, missed: inb.length - ans.length, rate: pct(ans.length, inb.length), outbound: list.length - inb.length, wait: avg(timed(ans).map((c) => c.waitSec || 0)), talk: avg(timed(ans).map((c) => c.talkSec)) };
    };
    // A missed call counts as returned once the number was called back or got through later.
    const handled = new Map();
    today.forEach((c) => { if (c.phone && (c.dir === "out" || c.answered)) handled.set(c.phone, Math.max(handled.get(c.phone) || 0, ms(c.at))); });
    const notReturnedOf = (list) => new Set(list.filter((c) => c.dir === "in" && !c.answered && c.phone && !((handled.get(c.phone) || 0) > ms(c.at))).map((c) => c.phone)).size;
    const t = figures(today);
    const inbToday = today.filter((c) => c.dir === "in");
    const byHour = group(inbToday.filter((c) => Number.isInteger(c.hour)), (c) => c.hour);
    const hours = Object.entries(byHour).map(([h, l]) => ({ hour: Number(h), inbound: l.length, missed: l.filter((c) => !c.answered).length })).sort((a, b) => a.hour - b.hour);
    const peak = hours.slice().sort((a, b) => b.inbound - a.inbound)[0];
    const agents = Object.entries(group(today.filter((c) => c.agent && (c.dir === "out" || c.answered)), (c) => c.agent)).map(([name, l]) => {
      const inb = l.filter((c) => c.dir === "in");
      return { name, answered: inb.length, outbound: l.length - inb.length, talk: avg(timed(l).map((c) => c.talkSec)) };
    }).sort((a, b) => (b.answered + b.outbound) - (a.answered + a.outbound));
    const queues = Object.entries(group(inbToday, (c) => c.queueName || c.queue)).map(([name, l]) => ({ name: name || "—", ...figures(l) })).sort((a, b) => b.inbound - a.inbound);
    const branches = Object.entries(group(today, (c) => c.branch)).map(([b, l]) => ({ name: branchName[b] || (b ? b : "بدون فرع"), ...figures(l), notReturned: notReturnedOf(l) })).sort((a, b) => b.inbound - a.inbound);
    const trend = Object.entries(group(week, (c) => c.day)).map(([d, l]) => ({ day: d, ...figures(l) })).sort((a, b) => (a.day < b.day ? -1 : 1));
    const repeat = Object.values(group(inbToday.filter((c) => c.phone), (c) => c.phone)).filter((l) => l.length >= 3).length;
    const cfg = cfgSnap.data() || {};
    return {
      available: all.length > 0, connected: cfg.connected === true,
      ...t, notReturned: notReturnedOf(today), repeat, untimed: today.filter((c) => c.answered && !(c.talkSec > 0)).length,
      peakHour: peak ? peak.hour : null, peakCalls: peak ? peak.inbound : 0, hours, agents, queues, branches, trend,
    };
  }

  // --- the new customers (leads) ----------------------------------------------
  // Staff entries on a file's timeline today: a written result (CALL = they
  // answered, NO_ANSWER), a WhatsApp, or only a press on the call / WhatsApp
  // button (DIAL / WA_OPEN). A press with its result written counts once.
  const TOUCHES = ["CALL", "NO_ANSWER", "CALLBACK", "WHATSAPP", "DIAL", "WA_OPEN"];
  const presses = (list) => list.reduce((acc, at) => (at - acc.last >= 120000 ? { n: acc.n + 1, last: at } : acc), { n: 0, last: 0 }).n;
  // A new customer = a family (the parent's mobile, last 8 digits; else the file itself), and its students
  // (each child in the file, at least one) — the same counting as the pages (src/utils/leadCounts.js).
  const familyOf = (id, l) => { const p = String(l.phone || "").replace(/\D/g, ""); return p.length >= 8 ? p.slice(-8) : `file:${id}`; };
  const studentsOf = (l) => Math.max(1, (l.students || []).length);
  // The staff entries on the new customers' files between two moments: one row
  // per file and person.
  async function leadRows(start, end) {
    const since = Timestamp.fromMillis(start);
    const leads = db.collection("leads");
    const [a, b] = await Promise.all([
      leads.where("callActivityAt", ">=", since).get(),
      leads.where("lastContactAt", ">=", since).get(),
    ]);
    const files = [...new Map([...a.docs, ...b.docs].map((x) => [x.id, x])).values()];
    const rows = [];
    for (let i = 0; i < files.length; i += 20) {
      await Promise.all(files.slice(i, i + 20).map(async (file) => {
        const acts = (await leads.doc(file.id).collection("activity").where("at", ">=", since).get()).docs
          .map((x) => x.data()).filter((x) => x.byId && !x.viaTask && TOUCHES.includes(x.type) && ms(x.at) < end).sort((x, y) => ms(x.at) - ms(y.at));
        // One entry per person per day, so a range counts exactly as its days would one by one.
        const people = acts.reduce((m, x) => { (m[`${x.byId}|${dayOf(ms(x.at))}`] ||= []).push(x); return m; }, {});
        Object.entries(people).forEach(([key, list]) => {
          const [byId, day] = key.split("|");
          const of = (type) => list.filter((x) => x.type === type);
          const answered = of("CALL").length;
          const noAnswer = of("NO_ANSWER").length;
          const callback = of("CALLBACK").length;
          const unlogged = Math.max(0, presses(of("DIAL").map((x) => ms(x.at))) - answered - noAnswer - callback);
          const whatsapp = Math.max(of("WHATSAPP").length, presses(of("WA_OPEN").map((x) => ms(x.at))));
          rows.push({ leadId: file.id, family: familyOf(file.id, file.data()), students: studentsOf(file.data()), branch: file.data().branch || "", byId, byName: list[list.length - 1].byName || "", answered, noAnswer, unlogged, whatsapp, attempts: answered + noAnswer + callback + unlogged, day });
        });
      }));
    }
    return rows;
  }
  async function leadCalls(day) {
    const start = Date.parse(`${day}T00:00:00+03:00`);
    const end = start + 86400e3;
    const since = Timestamp.fromMillis(start);
    const leads = db.collection("leads");
    const [rows, created, never] = await Promise.all([
      leadRows(start, end),
      leads.where("createdAt", ">=", since).get(),
      leads.where("stage", "==", "INQUIRY").get(),
    ]);
    const closed = (l) => ["LOST", "UNQUALIFIED"].includes(l.sideStatus);
    const waitingDocs = never.docs.filter((x) => { const l = x.data(); return !closed(l) && !l.firstResponseAt && !l.lastContactAt && !l.callActivityAt && !(l.noAnswerCount > 0) && !l.onSiteAt && !l.visitedAt; });
    // Customers (families) and their students.
    const fam = (docs) => new Set(docs.map((x) => familyOf(x.id, x.data()))).size;
    const stu = (docs) => docs.reduce((n, x) => n + studentsOf(x.data()), 0);
    return { rows, newToday: fam(created.docs), newTodayStudents: stu(created.docs), waiting: fam(waitingDocs), waitingStudents: stu(waitingDocs) };
  }

  // --- the report for one day -------------------------------------------------
  async function build(day) {
    const start = Date.parse(`${day}T00:00:00+03:00`);
    const [touched, pending, camps, users, branchesSnap] = await Promise.all([
      db.collection("callTasks").where("lastAttemptAt", ">=", Timestamp.fromMillis(start)).get(),
      db.collection("callTasks").where("status", "==", "PENDING").get(),
      db.collection("callCampaigns").where("status", "==", "ACTIVE").get(),
      db.collection("users").get(),
      db.collection("branches").get(),
    ]);
    const branchName = Object.fromEntries(branchesSnap.docs.map((x) => [x.id, String(x.data().name || x.id)]));
    const activeCamp = new Map(camps.docs.map((x) => [x.id, x.data()]));

    const blank = () => ({ attempts: 0, answered: 0, noAnswer: 0, callback: 0, wrong: 0, done: 0, failed: 0, whatsapp: 0, complaints: 0, talkSec: 0, talked: 0, pending: 0, dueToday: 0, late: 0, unassigned: 0 });
    const per = {};
    const agent = (id, name) => (per[id] ||= { id, name: name || "", ...blank() });
    users.docs.map((x) => ({ id: x.id, ...x.data() })).filter((u) => u.active !== false && u.callRoles?.agent === true).forEach((u) => agent(u.id, u.name));
    const camp = {};
    const campRow = (id, title) => (camp[id] ||= { id, title: title || "", ...blank(), total: 0, left: 0, startDay: "", endDay: "", daysLeft: null, active: false });
    const br = {};
    const branch = (b) => (br[b || ""] ||= { id: b || "", name: branchName[b] || (b ? b : "—"), ...blank() });
    const total = blank();
    const bump = (rows, key, n = 1) => rows.forEach((r) => { r[key] += n; });

    // Today's calls: each attempt written to a task's history today.
    touched.docs.forEach((x) => {
      const k = x.data();
      const c = campRow(k.campaignId, k.campaignTitle);
      const b = branch(k.branch);
      (k.history || []).filter((h) => ms(h.at) >= start && h.byId).forEach((h) => {
        const rows = [agent(h.byId, h.byName), c, b, total];
        bump(rows, "attempts");
        if (h.result === "ANSWERED") bump(rows, "answered");
        else if (h.result === "NO_ANSWER") bump(rows, "noAnswer");
        else if (h.result === "CALLBACK") bump(rows, "callback");
        else if (h.result === "WRONG_NUMBER") bump(rows, "wrong");
        if (h.verified === true && h.talkSec) { bump(rows, "talkSec", h.talkSec); bump(rows, "talked"); }
      });
      if (k.status !== "PENDING" && ms(k.completedAt) >= start) {
        const rows = [c, b, total];
        if (k.assignedTo) rows.push(agent(k.assignedTo, k.assignedName));
        bump(rows, k.status === "DONE" ? "done" : "failed");
      }
      (k.actions || []).filter((a) => ms(a.at) >= start && a.byId).forEach((a) => {
        const rows = [agent(a.byId, a.byName), c, b, total];
        if (a.kind === "WHATSAPP") bump(rows, "whatsapp");
        if (a.kind === "COMPLAINT") bump(rows, "complaints");
      });
    });

    // What is left: the pending calls of the active campaigns.
    pending.docs.forEach((x) => {
      const k = x.data();
      if (!activeCamp.has(k.campaignId)) return;
      const c = campRow(k.campaignId, k.campaignTitle);
      const rows = [c, branch(k.branch), total];
      if (k.assignedTo) rows.push(agent(k.assignedTo, k.assignedName)); else bump(rows, "unassigned");
      bump(rows, "pending");
      if (k.dueDay === day) bump(rows, "dueToday");
      if (k.dueDay && dayLate(k.dueDay)) bump(rows, "late");
    });

    // The campaigns' own progress.
    activeCamp.forEach((c, id) => {
      const r = campRow(id, c.title);
      r.active = true;
      r.title = c.title || r.title;
      r.total = c.counts?.total || 0;
      r.left = c.counts?.pending ?? r.pending;
      r.startDay = c.startDay || "";
      r.endDay = c.endDay || "";
      r.daysLeft = c.endDay ? daysBetween(day, c.endDay) : null;
      r.agents = (c.agents || []).length;
    });

    // The new customers' calls count with the day's calls, and are also shown apart.
    const fresh = await leadCalls(day).catch((err) => { console.error("new customers calls", err); return null; });
    const blankLead = () => ({ attempts: 0, answered: 0, noAnswer: 0, unlogged: 0, whatsapp: 0, files: new Map() });
    const leadTotal = blankLead();
    const leadAgents = {};
    const leadBranches = {};
    (fresh?.rows || []).forEach((x) => {
      const mine = (leadAgents[x.byId] ||= { id: x.byId, name: x.byName, ...blankLead() });
      const there = (leadBranches[x.branch] ||= { id: x.branch, name: branchName[x.branch] || x.branch || "—", ...blankLead() });
      [leadTotal, mine, there].forEach((r) => {
        ["attempts", "answered", "noAnswer", "unlogged", "whatsapp"].forEach((k) => { r[k] += x[k]; });
        if (x.attempts || x.whatsapp) r.files.set(x.leadId, x);
      });
      const rows = [agent(x.byId, x.byName), branch(x.branch), total];
      ["attempts", "answered", "noAnswer", "whatsapp"].forEach((k) => bump(rows, k, x[k]));
      rows.forEach((r) => { r.newCalls = (r.newCalls || 0) + x.attempts; r.unlogged = (r.unlogged || 0) + x.unlogged; });
    });
    // customers = families reached, students = the children of the files reached.
    const counted = ({ files, ...r }) => ({ ...r, customers: new Set([...files.values()].map((x) => x.family)).size, students: [...files.values()].reduce((n, x) => n + (x.students || 1), 0) });
    const byWork = (m) => Object.values(m).map(counted).filter((r) => r.attempts || r.whatsapp).sort((a, b) => b.attempts - a.attempts || b.whatsapp - a.whatsapp);
    const newCustomers = fresh && { ...counted(leadTotal), newToday: fresh.newToday, newTodayStudents: fresh.newTodayStudents, waiting: fresh.waiting, waitingStudents: fresh.waitingStudents, agents: byWork(leadAgents), branches: byWork(leadBranches) };

    const calls = await analyse(day).catch((err) => { console.error("call analysis", err); return { available: false }; });
    // A press without a written result says nothing about the answer.
    const rate = (r) => pct(r.answered, r.attempts - (r.unlogged || 0));
    const agents = Object.values(per).filter((r) => r.attempts || r.pending || r.done || r.newCalls !== undefined).map((r) => ({ ...r, rate: rate(r), talkMin: Math.round(r.talkSec / 60) }))
      .sort((a, b) => b.attempts - a.attempts || b.answered - a.answered);
    const idle = agents.filter((r) => !r.attempts && r.pending).map((r) => ({ name: r.name, pending: r.pending, dueToday: r.dueToday }));
    const campaigns = Object.values(camp).filter((r) => r.active || r.attempts).map((r) => ({ ...r, rate: rate(r), donePct: r.total ? pct(r.total - r.left, r.total) : 0 }))
      .sort((a, b) => Number(b.active) - Number(a.active) || b.late - a.late || b.attempts - a.attempts);
    const branches = Object.values(br).filter((r) => r.attempts || r.pending).map((r) => ({ ...r, rate: rate(r) })).sort((a, b) => b.attempts - a.attempts);
    return {
      day, school: SCHOOL_NAME,
      totals: { ...total, rate: rate(total), talkMin: Math.round(total.talkSec / 60), agentsCalled: agents.filter((r) => r.attempts).length, campaigns: campaigns.filter((r) => r.active).length },
      agents, idle, campaigns, branches, calls, newCustomers,
    };
  }

  // The message: {{1}} the day, {{2}} today's calls, {{3}} what is left,
  // {{4}} the campaigns, {{5}} the full report.
  const mmss = (sec) => (sec == null ? "—" : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`);
  const analysisLine = (c) => (c && c.available
    ? `تحليل المكالمات: واردة ${c.inbound} (أُجيب ${c.answered} = ${c.rate}%، فائتة ${c.missed}، لم يُعاد الاتصال بها ${c.notReturned}) | صادرة ${c.outbound} | متوسط الانتظار ${mmss(c.wait)}${c.peakHour != null ? ` | ذروة الاتصالات الساعة ${c.peakHour}:00 (${c.peakCalls})` : ""}`
    : "تحليل المكالمات: لا توجد بيانات اليوم");
  const lines = (r) => {
    const t = r.totals;
    const camps = r.campaigns.filter((c) => c.active).slice(0, 4).map((c) => `${c.title} ${c.donePct}%`).join("، ");
    return [
      `اتصالات اليوم ${t.attempts}${t.newCalls ? ` منها للعملاء الجدد ${t.newCalls}` : ""} (ردّ ${t.answered}، لم يردّ ${t.noAnswer}، معاودة ${t.callback}، رقم خاطئ ${t.wrong}) | مهام منجزة ${t.done} | موظفون اتصلوا ${t.agentsCalled} | رسائل واتساب ${t.whatsapp} | ${analysisLine(r.calls)}`,
      `المتبقي ${t.pending} (مستحق اليوم ${t.dueToday}، متأخر ${t.late}، بلا موظف ${t.unassigned}) | موظفون لم يتصلوا اليوم ${r.idle.length}`,
      camps ? `حملات نشطة ${t.campaigns}: ${camps}${t.campaigns > 4 ? " …" : ""}` : "لا توجد حملات نشطة",
    ];
  };

  async function waSettings() {
    if (!WA_API_ENABLED) return null;
    const s = (await db.collection("settings").doc("whatsappApi").get()).data() || {};
    const name = (s.templates || {}).callDailyReport || "";
    return s.enabled && name ? { name, language: s.language || "ar" } : null;
  }
  async function save(r, extra = {}) {
    const tk = token();
    await db.collection("callReports").doc(tk).set({ ...r, ...extra, createdAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() + KEEP_DAYS * 86400e3) });
    return tk;
  }
  // Saved and sent to every number; returns { sent, failed }.
  async function sendAll(r, phones, wa) {
    const tk = await save(r, { sentTo: phones.length });
    const link = `${PUBLIC_APP_URL}/calls-report/${tk}`;
    const res = { sent: 0, failed: 0, errors: [], link };
    if (!wa) return { ...res, noTemplate: true };
    const [l2, l3, l4] = lines(r);
    const body = { type: "body", parameters: [dayLabel(r.day), l2, l3, l4, link].map((v) => ({ type: "text", text: waParam(v) })) };
    for (const to of phones) {
      try {
        await taqnyatSend({ to, type: "template", template: { name: wa.name, language: { code: wa.language } }, components: [body] }, { kind: "callsReport" });
        res.sent++;
      } catch (err) {
        res.failed++;
        res.errors.push(`${to.slice(0, 5)}…${to.slice(-2)}: ${String(err.message || err).slice(0, 150)}`);
      }
    }
    return res;
  }
  async function runNow(day) {
    const cfg = (await db.collection("settings").doc("callDailyReport").get()).data() || {};
    const wa = await waSettings();
    const result = { day, sent: 0, failed: 0, noTemplate: !wa, errors: [] };
    const ids = [...new Set((cfg.users || []).filter((x) => typeof x === "string" && x))];
    const snaps = ids.length ? await db.getAll(...ids.map((id) => db.collection("users").doc(id))) : [];
    const people = snaps.filter((x) => x.exists).map((x) => x.data()).filter((u) => u.active !== false);
    people.filter((u) => !cleanPhone(u.phone)).forEach((u) => result.errors.push(`${u.name || u.email || "—"} — لا يوجد رقم جوال في حسابه`));
    const phones = [...new Set(people.map((u) => cleanPhone(u.phone)).filter(Boolean))];
    if (phones.length) {
      const x = await sendAll(await build(day), phones, wa);
      result.sent = x.sent;
      result.failed = x.failed;
      result.errors.push(...x.errors);
    }
    await db.collection("settings").doc("callDailyReport").set({ lastRun: { ...result, errors: result.errors.slice(0, 20), at: Timestamp.now() } }, { merge: true });
    return result;
  }

  // 15:00 on school days.
  out.callsReportRun = onSchedule({ schedule: "0 15 * * 0-4", timeZone: "Asia/Riyadh", secrets: WA_SECRETS, timeoutSeconds: 540, memory: "1GiB" }, async () => {
    const cfg = (await db.collection("settings").doc("callDailyReport").get()).data() || {};
    if (cfg.enabled !== true) return;
    const r = await runNow(riyadhDay());
    console.log("calls daily report", JSON.stringify({ ...r, errors: r.errors.length }));
    const old = await db.collection("callReports").where("expiresAt", "<", Timestamp.now()).limit(400).get();
    if (!old.empty) { const batch = db.batch(); old.docs.forEach((x) => batch.delete(x.ref)); await batch.commit(); }
  });

  // { token } → the report (anyone with the link, until it expires).
  // { action: "preview" } → today's report built now, not sent (its link).
  // { action: "send" } → today's report sent now to the picked accounts.
  // Preview and send: admins and the owner.
  out.callsReport = onCall({ secrets: WA_SECRETS, timeoutSeconds: 540, memory: "1GiB" }, async (request) => {
    const dd = request.data || {};
    if (!dd.action) {
      const tk = String(dd.token || "");
      if (!/^[a-z0-9]{20,40}$/.test(tk)) throw new HttpsError("not-found", "الرابط غير صحيح.");
      const r = (await db.collection("callReports").doc(tk).get()).data();
      if (!r || ms(r.expiresAt) < Date.now()) throw new HttpsError("not-found", "انتهت صلاحية رابط التقرير.");
      const { createdAt, expiresAt, sentTo, ...data } = r; // eslint-disable-line no-unused-vars
      return { ...data, createdAt: ms(createdAt) };
    }
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!u || u.active === false || !(u.role === "ADMIN" || u.isOwner === true)) throw new HttpsError("permission-denied", "للإدارة فقط.");
    const day = riyadhDay();
    if (dd.action === "preview") {
      const r = await build(day);
      const tk = await save(r, { preview: true });
      return { link: `${PUBLIC_APP_URL}/calls-report/${tk}`, token: tk, lines: lines(r) };
    }
    if (dd.action === "send") return runNow(day);
    throw new HttpsError("invalid-argument", "طلب غير صالح.");
  });

  // «تقرير موظفي خدمة العملاء الشامل»: for each employee, everything between two
  // days (Riyadh): the call tasks (attempts and results), the call analysis
  // (Bevatel's calls under their name) and the new customers (calls and
  // WhatsApp from the files). Counts only. The three are shown apart: the phone
  // system's calls and the written ones can be the same call.
  // Admins and the owner only.
  const nameKey = (v) => String(v || "").toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  async function staffRange(fromDay, toDay) {
    const start = Date.parse(`${fromDay}T00:00:00+03:00`);
    const end = Date.parse(`${toDay}T23:59:59.999+03:00`);
    const [touched, callsSnap, usersSnap, rows] = await Promise.all([
      db.collection("callTasks").where("lastAttemptAt", ">=", Timestamp.fromMillis(start)).get(),
      db.collection("calls").where("day", ">=", fromDay).where("day", "<=", toDay).get(),
      db.collection("users").get(),
      leadRows(start, end + 1).catch((err) => { console.error("staff report leads", err); return null; }),
    ]);
    const users = usersSnap.docs.map((x) => ({ id: x.id, ...x.data() }));
    const byName = new Map();
    users.forEach((u) => { const k = nameKey(u.name); if (k && !byName.has(k)) byName.set(k, u.id); });
    const per = {};
    const daily = {};
    const dayRow = (day) => (daily[day] ||= { day, tasks: 0, leads: 0, bevIn: 0, bevOut: 0 });
    const staff = (id, name, extra = {}) => (per[id] ||= {
      id, name: name || "", active: true, matched: true, ...extra, days: new Set(),
      tasks: { attempts: 0, answered: 0, noAnswer: 0, callback: 0, wrong: 0, done: 0, failed: 0, whatsapp: 0, complaints: 0, talkSec: 0, talked: 0 },
      bev: { answered: 0, outbound: 0, talkSec: 0, talked: 0 },
      leads: { attempts: 0, answered: 0, noAnswer: 0, unlogged: 0, whatsapp: 0, files: new Map() },
    });
    users.filter((u) => u.active !== false && u.callRoles?.agent === true).forEach((u) => staff(u.id, u.name));

    touched.docs.forEach((x) => {
      const k = x.data();
      (k.history || []).filter((h) => h.byId && ms(h.at) >= start && ms(h.at) <= end).forEach((h) => {
        const r = staff(h.byId, h.byName);
        const day = dayOf(ms(h.at));
        r.days.add(day); dayRow(day).tasks++;
        r.tasks.attempts++;
        if (h.result === "ANSWERED") r.tasks.answered++;
        else if (h.result === "NO_ANSWER") r.tasks.noAnswer++;
        else if (h.result === "CALLBACK") r.tasks.callback++;
        else if (h.result === "WRONG_NUMBER") r.tasks.wrong++;
        if (h.verified === true && h.talkSec) { r.tasks.talkSec += h.talkSec; r.tasks.talked++; }
      });
      if (k.status !== "PENDING" && k.assignedTo && ms(k.completedAt) >= start && ms(k.completedAt) <= end) staff(k.assignedTo, k.assignedName).tasks[k.status === "DONE" ? "done" : "failed"]++;
      (k.actions || []).filter((a) => a.byId && ms(a.at) >= start && ms(a.at) <= end).forEach((a) => {
        if (a.kind === "WHATSAPP") staff(a.byId, a.byName).tasks.whatsapp++;
        if (a.kind === "COMPLAINT") staff(a.byId, a.byName).tasks.complaints++;
      });
    });

    // The phone system names the agent in text: matched to the account by name.
    let bevTotal = 0;
    callsSnap.docs.map((x) => x.data()).filter((c) => c.agent && (c.dir === "out" || c.answered)).forEach((c) => {
      const key = nameKey(c.agent);
      const uid = byName.get(key);
      const r = uid ? staff(uid, users.find((u) => u.id === uid)?.name) : staff(`bev:${key}`, c.agent, { matched: false });
      bevTotal++;
      r.days.add(c.day);
      if (c.dir === "in") { r.bev.answered++; dayRow(c.day).bevIn++; } else { r.bev.outbound++; dayRow(c.day).bevOut++; }
      if (c.talkSec > 0) { r.bev.talkSec += c.talkSec; r.bev.talked++; }
    });

    (rows || []).forEach((x) => {
      const r = staff(x.byId, x.byName);
      const l = r.leads;
      ["attempts", "answered", "noAnswer", "unlogged", "whatsapp"].forEach((k) => { l[k] += x[k]; });
      if (x.attempts || x.whatsapp) l.files.set(x.leadId, x);
      if (x.attempts) { r.days.add(x.day); dayRow(x.day).leads += x.attempts; }
    });
    // Names for accounts that only appear through their entries.
    users.forEach((u) => { if (per[u.id]) { per[u.id].name = u.name || per[u.id].name; per[u.id].active = u.active !== false; } });

    // leads.files = the customers (families) reached, leads.students = their children.
    const agents = Object.values(per).map(({ days, leads, ...r }) => ({ ...r, leads: { ...leads, files: new Set([...leads.files.values()].map((x) => x.family)).size, students: [...leads.files.values()].reduce((n, x) => n + (x.students || 1), 0) }, activeDays: days.size }))
      .filter((r) => r.tasks.attempts || r.tasks.done || r.tasks.failed || r.tasks.whatsapp || r.bev.answered || r.bev.outbound || r.leads.attempts || r.leads.whatsapp || r.active)
      .map((r) => ({ ...r, logged: r.tasks.attempts + r.leads.attempts }))
      .sort((a, b) => b.logged - a.logged || (b.bev.answered + b.bev.outbound) - (a.bev.answered + a.bev.outbound));
    const sum = (f) => agents.reduce((n, r) => n + f(r), 0);
    const totals = {
      tasks: Object.fromEntries(["attempts", "answered", "noAnswer", "callback", "wrong", "done", "failed", "whatsapp", "complaints", "talkSec", "talked"].map((k) => [k, sum((r) => r.tasks[k])])),
      bev: Object.fromEntries(["answered", "outbound", "talkSec", "talked"].map((k) => [k, sum((r) => r.bev[k])])),
      leads: Object.fromEntries(["attempts", "answered", "noAnswer", "unlogged", "whatsapp", "files", "students"].map((k) => [k, sum((r) => r.leads[k])])),
      logged: sum((r) => r.logged),
    };
    return { from: fromDay, to: toDay, agents, totals, days: Object.values(daily).sort((a, b) => (a.day < b.day ? -1 : 1)), leadsAvailable: rows !== null, bevAvailable: bevTotal > 0 || callsSnap.size > 0 };
  }

  out.staffCallsReport = onCall({ timeoutSeconds: 540, memory: "1GiB" }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!u || u.active === false || !(u.role === "ADMIN" || u.isOwner === true)) throw new HttpsError("permission-denied", "للإدارة فقط.");
    const dd = request.data || {};
    const re = /^\d{4}-\d{2}-\d{2}$/;
    const today = riyadhDay();
    const from = re.test(dd.from || "") ? dd.from : `${today.slice(0, 7)}-01`;
    const to = re.test(dd.to || "") && dd.to >= from ? dd.to : today;
    if (daysBetween(from, to) > 120) throw new HttpsError("invalid-argument", "المدة أطول من 120 يوماً.");
    return staffRange(from, to);
  });

  return out;
};
