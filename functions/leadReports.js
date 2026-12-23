// Reports over the new customers:
// - how many calls and messages each customer's file has had;
// - who did the academic meeting, the administrative meeting and the school
//   tour of each visit, and whether the family registered afterwards.

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const { readTimeline } = require("./leadSignals");

module.exports = ({ db, HttpsError, onCall, hasPage, callRoleOf }) => {
  const ms = (t) => (t?.toMillis ? t.toMillis() : 0);
  const presses = (list) => list.reduce((acc, at) => (at - acc.last >= 120000 ? { n: acc.n + 1, last: at } : acc), { n: 0, last: 0 }).n;

  // The owner, system admins, call supervisors and the users of the new-customers page.
  async function caller(request) {
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!u || u.active === false || !(hasPage(u, "leads") || callRoleOf(u, "supervisor"))) throw new HttpsError("permission-denied", "هذا التقرير لمشرفي الاتصال ومستخدمي العملاء الجدد.");
    const all = u.isOwner === true || u.role === "ADMIN" || u.access === "all" || hasPage(u, "leads");
    const branches = new Set([...(u.branches || []), ...(u.branch ? [u.branch] : [])]);
    return { inScope: (b) => all || branches.has(b) };
  }

  // Calls and messages on a file's timeline, counted like the daily calls report:
  // a written result counts once, a press on the call / WhatsApp button counts
  // when no result was written for it.
  function countContacts(acts) {
    const people = acts.reduce((m, x) => { (m[x.byId || ""] ||= []).push(x); return m; }, {});
    const total = { calls: 0, answered: 0, noAnswer: 0, callback: 0, messages: 0, lastAt: 0 };
    for (const list of Object.values(people)) {
      const sorted = [...list].sort((a, b) => ms(a.at) - ms(b.at));
      const of = (type) => sorted.filter((x) => x.type === type);
      const answered = of("CALL").length;
      const noAnswer = of("NO_ANSWER").length;
      const callback = of("CALLBACK").length;
      const unlogged = Math.max(0, presses(of("DIAL").map((x) => ms(x.at))) - answered - noAnswer - callback);
      total.answered += answered;
      total.noAnswer += noAnswer;
      total.callback += callback;
      total.calls += answered + noAnswer + callback + unlogged;
      total.messages += Math.max(of("WHATSAPP").length, presses(of("WA_OPEN").map((x) => ms(x.at))));
      total.lastAt = Math.max(total.lastAt, ms(sorted[sorted.length - 1]?.at));
    }
    return total;
  }
  const CONTACT_TYPES = ["CALL", "NO_ANSWER", "CALLBACK", "WHATSAPP", "DIAL", "WA_OPEN"];

  const leadContactCounts = onCall({ timeoutSeconds: 300, memory: "512MiB" }, async (request) => {
    const who = await caller(request);
    const snap = await db.collection("leads").get();
    const docs = snap.docs.filter((d) => who.inScope(d.data().branch) && (d.data().lastContactAt || d.data().callActivityAt));
    const counts = {};
    for (let i = 0; i < docs.length; i += 25) {
      await Promise.all(docs.slice(i, i + 25).map(async (d) => {
        const acts = (await db.collection("leads").doc(d.id).collection("activity").get()).docs.map((x) => x.data()).filter((x) => CONTACT_TYPES.includes(x.type));
        if (acts.length) counts[d.id] = countContacts(acts);
      }));
    }
    return { counts };
  });

  const visitMeetingsReport = onCall({ timeoutSeconds: 300, memory: "512MiB" }, async (request) => {
    const who = await caller(request);
    const { from, to, branch } = request.data || {};
    if (!DAY_RE.test(from || "") || !DAY_RE.test(to || "") || to < from) throw new HttpsError("invalid-argument", "حدّد المدة.");
    const snap = await db.collection("leadVisits").where("dayKey", ">=", from).where("dayKey", "<=", to).get();
    const visits = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((v) => v.status === "ATTENDED" && who.inScope(v.branch) && (!branch || v.branch === branch));
    const cache = new Map();
    const leadOf = async (id) => {
      if (!cache.has(id)) cache.set(id, (await db.collection("leads").doc(id).get()).data() || null);
      return cache.get(id);
    };
    // Read the files in bulk first (the period may hold thousands of visits): the visits' own, then the siblings split from them.
    const prefetch = async (ids) => {
      const todo = [...new Set(ids)].filter((id) => id && !cache.has(id));
      for (let i = 0; i < todo.length; i += 300) {
        const docs = await db.getAll(...todo.slice(i, i + 300).map((id) => db.collection("leads").doc(id)));
        docs.forEach((d) => cache.set(d.id, d.exists ? d.data() : null));
      }
    };
    await prefetch(visits.flatMap((v) => [v.leadId, ...(v.relatedLeadIds || [])]));
    await prefetch([...cache.values()].flatMap((l) => (l?.siblings || []).map((x) => x.id)));
    const rows = [];
    for (const v of visits) {
      // The family's files: the visit's, those it came with, and the siblings split from them.
      const ids = new Set([v.leadId, ...(v.relatedLeadIds || [])].filter(Boolean));
      for (const id of [...ids]) ((await leadOf(id))?.siblings || []).forEach((x) => ids.add(x.id));
      const files = [];
      for (const id of ids) { const l = await leadOf(id); if (l) files.push({ id, ...l }); }
      const enrolled = files.filter((l) => l.stage === "ENROLLED");
      const tracks = v.flow?.tracks || {};
      rows.push({
        id: v.id, leadId: v.leadId || "", code: v.leadCode || "", day: v.dayKey, branch: v.branch || "", parent: v.parentName || "", students: v.students || "", phone: v.phone || "",
        academic: tracks.academic?.doneAt ? tracks.academic.userName || "" : v.academicMet?.name || "",
        academicAlso: tracks.academic?.doneAt ? (tracks.academic.also || []).map((x) => x.userName || "").filter(Boolean) : [],
        admin: tracks.admin?.doneAt ? tracks.admin.userName || "" : "",
        accounting: tracks.accounting?.doneAt ? tracks.accounting.userName || "" : "",
        tour: v.tourGuide || "",
        tested: v.admissionTest ? (v.admissionTest.taken === true ? "YES" : "NO") : "", testedNames: v.admissionTest?.taken === true ? (v.admissionTest.names || []).join("، ") : "",
        registered: enrolled.length > 0,
        enrolled: enrolled.map((l) => (l.students || []).map((s) => s.name || s.grade).join("، ")).filter(Boolean).join("، "),
        files: files.length, enrolledFiles: enrolled.length,
      });
    }
    return { rows: rows.sort((a, b) => b.day.localeCompare(a.day)) };
  });

  // The open files (still under follow-up): for each, what the timeline says —
  // the contacts (calls, answered, messages, the last one) and how serious the
  // comments sound about registering (leadSignals.js). The page puts it together
  // with the file's own fields (interest, visit, stage) into a level.
  const leadProspectSignals = onCall({ timeoutSeconds: 300, memory: "512MiB" }, async (request) => {
    const who = await caller(request);
    const branch = typeof request.data?.branch === "string" ? request.data.branch : "";
    const snap = await db.collection("leads").get();
    // Every file in scope: the open ones for the seriousness, all of them for the contact averages
    // (files never contacted need no read).
    const open = snap.docs.filter((d) => {
      const l = d.data();
      return who.inScope(l.branch) && (!branch || l.branch === branch)
        && ((l.stage !== "ENROLLED" && !["LOST", "UNQUALIFIED"].includes(l.sideStatus)) || l.lastContactAt || l.callActivityAt || l.firstResponseAt);
    });
    const signals = {};
    for (let i = 0; i < open.length; i += 25) {
      await Promise.all(open.slice(i, i + 25).map(async (d) => {
        const acts = (await db.collection("leads").doc(d.id).collection("activity").get()).docs.map((x) => x.data());
        const contacts = acts.filter((x) => CONTACT_TYPES.includes(x.type));
        const k = contacts.length ? countContacts(contacts) : { calls: 0, answered: 0, noAnswer: 0, messages: 0, lastAt: 0 };
        const r = readTimeline(acts);
        // The times the family was contacted (a press and its written result within 30 minutes = one contact),
        // and the days between one contact and the next.
        const times = contacts.map((x) => ms(x.at)).filter(Boolean).sort((a, b) => a - b)
          .reduce((list, at) => { if (!list.length || at - list[list.length - 1] > 30 * 60000) list.push(at); return list; }, []);
        const gapDays = times.length > 1 ? Math.round(((times[times.length - 1] - times[0]) / 86400e3) * 10) / 10 : 0;
        signals[d.id] = { ...r, calls: k.calls, answered: k.answered, noAnswer: k.noAnswer, messages: k.messages, lastAt: k.lastAt, touches: times.length, gapDays, gapN: Math.max(0, times.length - 1) };
      }));
    }
    return { signals, at: Date.now() };
  });

  return { leadContactCounts, visitMeetingsReport, leadProspectSignals };
};
