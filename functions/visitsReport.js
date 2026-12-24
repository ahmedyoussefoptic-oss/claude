// «تقرير زيارات الفروع اليومي» — every branch's visits of the day, sent on
// WhatsApp at 15:00 from Saturday to Thursday to the system accounts picked in
// Settings (settings/visitsDailyReport { enabled, users: [uid], lastRun }), the
// same way as the other daily reports (functions/branchReport.js, callReport.js).
// The message (template «visitsDailyReport», 5 variables, no button) carries the
// totals and the ranking; its link opens the full report
// (visitsReports/{token}, kept two weeks).
//
// Two kinds of visit, each branch apart:
//   - new customers (registration visits: collection leadVisits)
//   - current students' parents (booked appointments + branch-QR arrivals: complaints
//     with viaVisitQr, appointments)
// For each: came / did not come, closed / not closed meetings, the scheduled ones
// ahead, today's details, and (new customers) the parent's rating after the visit.
// «Closed» = the meeting was finished (new: visit ATTENDED; current: visitStatus MET).
// A visit is «not came» when it was booked, its time has passed and the family
// never arrived.
//
// The branches' responsiveness (the ranking) is read over the last 7 days, so one
// quiet afternoon does not decide it: share of arrived visits that were closed
// (50%), how fast the family was met (30%: 5 min or less = full, 60 min or more =
// none) and the parents' rating (20%); a part with no data is left out and the
// rest re-weighted.
// Parent names and the students' names are in the details (as in the branches'
// report); phones and IDs never are. Functions: visitsReportRun (the daily schedule),
// visitsWeeklyRun (Thursday 15:00: the week Friday → Thursday of every branch against
// the week before, settings/visitsWeeklyReport, template «visitsWeeklyReport» or the
// daily one) and visitsReport (open a report by its link; preview / send now for admins).

const TZ = 3 * 3600e3;
const KEEP_DAYS = 14;
const WINDOW_DAYS = 7; // the ranking: today and the six days before
const AHEAD_DAYS = 7; // the scheduled visits shown: the next week
const LIST_MAX = 40;
const SCHEDULED = ["SCHEDULED", "CONFIRMED"]; // booked and expected (REQUESTED = waiting for the school's confirmation)
const RATING_AR = { EXCELLENT: "ممتاز", GOOD: "جيد", FAIR: "مقبول", WEAK: "يحتاج دعماً", ABSENT: "لم يحضر" };
const INTEREST_AR = { HIGH: "مهتم جداً", MEDIUM: "مهتم", HESITANT: "متردد", LOW: "لا يرغب" };
const STAGE_AR = { INQUIRY: "استفسار", QUALIFIED: "تم التواصل", VISIT_BOOKED: "زيارة محجوزة", VISITED: "تمت الزيارة", TEST: "اختبار القبول", RESULT: "نتيجة الاختبار", DOCUMENTS: "المستندات", PAYMENT: "الرسوم", ENROLLED: "تم التسجيل" };
const SIDE_AR = { POSTPONED: "مؤجل", LOST: "غير مهتم", UNQUALIFIED: "غير مستوفي الشروط", WAITLIST: "قائمة انتظار" };
const PAY_REASON_AR = { FEE_INQUIRY: "الاستفسار عن الرسوم", EXAM_FEE: "سداد رسوم الاختبار", SEAT_BOOKING: "حجز مقعد", PARTIAL_PAYMENT: "سداد رسوم جزئي", FULL_PAYMENT: "سداد رسوم كلي", EXCEPTION: "استثناء" };
const VISITED_MAX = 200;
const REASON_AR = { TOUR: "جولة مدرسية", ACADEMIC: "مقابلة أكاديمية", FINANCE: "مقابلة مالية", FULL: "زيارة كاملة", INQUIRY: "استفسار" };

module.exports = function visitsReportModule(d) {
  const {
    db, Timestamp, HttpsError, onCall, onSchedule, crypto, taqnyatSend, waParam, toIntlNumber,
    WA_API_ENABLED, WA_SECRETS = [], PUBLIC_APP_URL, SCHOOL_NAME, riyadhDay,
  } = d;
  const out = {};
  const ms = (t) => (t?.toMillis ? t.toMillis() : 0);
  const dayOf = (t) => (ms(t) ? new Date(ms(t) + TZ).toISOString().slice(0, 10) : "");
  const timeOf = (t) => (ms(t) ? new Date(ms(t) + TZ).toISOString().slice(11, 16) : "");
  const plusDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
  const token = () => Array.from(crypto.randomBytes(24), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  const DAY_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const dayLabel = (day) => `${DAY_AR[new Date(`${day}T12:00:00Z`).getUTCDay()]} ⁦${day}⁩`;
  const cleanPhone = (p) => toIntlNumber(p) || "";
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const avg = (list, digits = 0) => (list.length ? Math.round((list.reduce((s, v) => s + v, 0) / list.length) * 10 ** digits) / 10 ** digits : null);

  const blank = () => ({ total: 0, came: 0, notCame: 0, closed: 0, open: 0, notMet: 0, later: 0, rows: [] });
  const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);

  // One row per family that came: registered / not registered (from the files), the interest, and the result of
  // the meetings (the academic comment and the children's evaluation, the accountant's note, the parent's rating).
  async function visitedTable(raw) {
    const ids = [...new Set(raw.flatMap(({ v }) => [v.leadId, ...(v.relatedLeadIds || [])]).filter(Boolean))];
    const leads = new Map();
    for (let i = 0; i < ids.length; i += 200) {
      const snaps = await db.getAll(...ids.slice(i, i + 200).map((id) => db.collection("leads").doc(id)));
      snaps.forEach((sn) => { if (sn.exists) leads.set(sn.id, sn.data()); });
    }
    const cut = (x, n) => { const t = String(x || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
    const list = raw.map(({ v, state, r }) => {
      const files = [...new Set([v.leadId, ...(v.relatedLeadIds || [])].filter(Boolean))].map((id) => leads.get(id)).filter(Boolean);
      const enrolled = files.filter((l) => l.stage === "ENROLLED").length;
      const registered = files.length && enrolled === files.length ? "YES" : enrolled ? "PART" : "NO";
      const open = files.find((l) => l.stage !== "ENROLLED") || null;
      const flow = v.flow || {};
      const a = flow.tracks?.academic;
      const m = flow.tracks?.admin;
      const c = flow.tracks?.accounting;
      const evals = Object.values(a?.evals || {}).filter((e) => e.rating).map((e) => `${e.name || e.grade || ""}: ${RATING_AR[e.rating] || ""}`);
      const parts = [
        a?.comment ? `الأكاديمي: ${cut(a.comment, 140)}` : "",
        evals.length ? `التقييم — ${cut(evals.join("، "), 160)}` : "",
        m?.comment ? `الإداري: ${cut(m.comment, 120)}` : "",
        c ? `المحاسبة: ${PAY_REASON_AR[c.payReason] || ""}${c.result === "REGISTERED" ? " — تم التسجيل" : c.result === "NOT_REGISTERED" ? " — لم يسجل بعد" : ""}${c.comment ? ` — ${cut(c.comment, 100)}` : ""}` : "",
      ].filter(Boolean);
      const fb = flow.feedback || {};
      const interest = INTEREST_AR[open?.interest || files.find((l) => l.interest)?.interest] || "";
      const status = registered === "YES" ? "" : open ? (SIDE_AR[open.sideStatus] || STAGE_AR[open.stage] || "") : "";
      return {
        branch: r.branch, branchName: r.branchName, day: dayOf(v.arrivedAt) || v.dayKey || "", time: timeOf(v.arrivedAt || v.at), name: v.parentName || "", students: v.students || "",
        tested: v.admissionTest ? (v.admissionTest.taken === true ? "YES" : "NO") : "", purpose: REASON_AR[flow.reason] || "", metBy: (v.metByName || v.academicMet?.name || "").slice(0, 80), recv: String(v.arrivedByName || "").slice(0, 60), state, registered, status, interest,
        result: parts.join(" | "), rating: ms(fb.submittedAt) > 0 && typeof fb.avg === "number" ? fb.avg : null,
      };
    });
    const total = list.length;
    list.sort((x, y) => x.branchName.localeCompare(y.branchName, "ar") || x.day.localeCompare(y.day) || x.time.localeCompare(y.time));
    return {
      total, registered: list.filter((x) => x.registered === "YES").length, partial: list.filter((x) => x.registered === "PART").length,
      notRegistered: list.filter((x) => x.registered === "NO").length, tested: list.filter((x) => x.tested === "YES").length, notTested: list.filter((x) => x.tested === "NO").length, rows: list.slice(0, VISITED_MAX),
    };
  }

  // --- the data of one day (or of a week: `from` → `day`) ---------------------------
  // `now` is the moment of the report: a booked visit later today is «later», one
  // whose time has passed without the family arriving is «not came». In a week the
  // counts and lists cover every day from `from` to `day`; `light` skips the
  // families' table (last week's figures, for the comparison).
  async function build(day, now = Date.now(), { from = day, light = false } = {}) {
    const listMax = from === day ? LIST_MAX : 200;
    const inPeriod = (x) => x >= from && x <= day;
    const winFrom = plusDays(day, -(WINDOW_DAYS - 1));
    const aheadTo = plusDays(day, AHEAD_DAYS);
    const t0 = (x) => Timestamp.fromMillis(Date.parse(`${x}T00:00:00+03:00`));
    const t1 = (x) => Timestamp.fromMillis(Date.parse(`${x}T23:59:59+03:00`));
    const [branchesSnap, leadSnap, arrivedSnap, apptSnap] = await Promise.all([
      db.collection("branches").get(),
      db.collection("leadVisits").where("dayKey", ">=", winFrom).where("dayKey", "<=", aheadTo).get(),
      db.collection("complaints").where("visitArrivedAt", ">=", t0(winFrom)).where("visitArrivedAt", "<=", t1(day)).get(),
      db.collection("appointments").where("start", ">=", t0(winFrom)).where("start", "<=", t1(aheadTo)).get(),
    ]);
    const names = Object.fromEntries(branchesSnap.docs.map((x) => [x.id, String(x.data().name || x.id)]));
    const per = new Map();
    const of = (b) => {
      if (!b || !names[b]) return null;
      if (!per.has(b)) per.set(b, { branch: b, branchName: names[b], new: blank(), cur: blank(), byDay: {}, recv: {}, unclosed: [], upcoming: [], week: { arrived: 0, closed: 0, waits: [] }, rate: { todayN: 0, todayVals: [], weekVals: [], sent: 0 } });
      return per.get(b);
    };
    Object.keys(names).forEach(of);
    const wait = (a, b) => { const m = Math.round((ms(b) - ms(a)) / 60000); return ms(a) && ms(b) && m >= 0 && m <= 480 ? m : null; };
    const inWindow = (x) => x >= winFrom && x <= day;
    // Who received the family at reception: each name and how many families (new / current) in the period.
    const received = (r, name, k) => { const nm = String(name || "").trim(); if (!nm) return; const x = r.recv[nm] || (r.recv[nm] = { name: nm, new: 0, cur: 0 }); x[k]++; };
    const bump = (r, d, k) => { const x = r.byDay[d] || (r.byDay[d] = { newCame: 0, newNotCame: 0, curCame: 0, curNotCame: 0 }); x[k]++; };

    // New customers: the registration visits.
    const visitedRaw = []; // today's visits the family came to (for the table at the end)
    leadSnap.docs.forEach((x) => {
      const v = x.data();
      const r = of(v.branch);
      if (!r || v.status === "CANCELLED" || !v.dayKey) return;
      const at = ms(v.at);
      const came = v.status === "ATTENDED" || v.status === "ARRIVED" || !!v.arrivedAt;
      let state;
      if (v.status === "ATTENDED") state = "closed";
      else if (v.status === "ARRIVED" || v.arrivedAt) state = "open";
      else if (v.status === "NO_SHOW") state = "notCame";
      else if (SCHEDULED.includes(v.status)) state = v.dayKey < day || (v.dayKey === day && at < now) ? "notCame" : "later";
      else state = "pending"; // REQUESTED: not confirmed by the school yet
      const fb = v.flow?.feedback || {};
      const rated = ms(fb.submittedAt) > 0 && typeof fb.avg === "number";
      const w = wait(v.arrivedAt, v.metAt);

      if (v.dayKey > day) { // ahead
        if (state === "later" || state === "pending") r.upcoming.push({ kind: "NEW", day: v.dayKey, time: timeOf(v.at), name: v.parentName || "", students: v.students || "", pending: state === "pending", purpose: REASON_AR[v.flow?.reason] || "" });
        return;
      }
      if (inWindow(v.dayKey)) {
        if (came) { r.week.arrived++; if (state === "closed") r.week.closed++; if (state === "closed" && w != null) r.week.waits.push(w); }
        if (rated) r.rate.weekVals.push(fb.avg);
        if (fb.createdAt && state === "closed") r.rate.sent++;
      }
      if (state === "open") r.unclosed.push({ kind: "NEW", day: v.dayKey, time: timeOf(v.arrivedAt || v.at), name: v.parentName || "", students: v.students || "", queueNo: v.queueNo || null });
      if (!inPeriod(v.dayKey) || state === "pending") return;

      const t = r.new;
      t.total++;
      if (came) t.came++;
      if (state === "notCame") t.notCame++;
      if (state === "closed") t.closed++;
      if (state === "open") t.open++;
      if (state === "later") t.later++;
      if (state === "closed" || state === "open") visitedRaw.push({ v, state, r });
      if (came) { bump(r, v.dayKey, "newCame"); received(r, v.arrivedByName, "new"); }
      if (state === "notCame") bump(r, v.dayKey, "newNotCame");
      if (state === "later") r.upcoming.push({ kind: "NEW", day: v.dayKey, time: timeOf(v.at), name: v.parentName || "", students: v.students || "", pending: false, purpose: REASON_AR[v.flow?.reason] || "" });
      if (rated) { r.rate.todayN++; r.rate.todayVals.push(fb.avg); }
      t.rows.push({
        day: v.dayKey, time: timeOf(v.arrivedAt || v.at), queueNo: v.queueNo || null, name: v.parentName || "", students: v.students || "", state,
        walkIn: v.walkIn === true, purpose: REASON_AR[v.flow?.reason] || "", metBy: (v.metByName || v.academicMet?.name || "").slice(0, 80),
        recv: came ? String(v.arrivedByName || "").slice(0, 60) : "",
        wait: state === "closed" ? w : null, rating: rated ? fb.avg : null, intent: rated ? fb.intent || "" : "",
      });
    });

    // The table at the end: the new customers who came today, whether each registered, and how the visit went.
    const visited = light ? null : await visitedTable(visitedRaw);

    // Current students' parents: who arrived (branch QR, with or without a booking).
    arrivedSnap.docs.forEach((x) => {
      const c = x.data();
      const r = of(c.branch);
      if (!r || c.deletedAt || c.viaVisitQr !== true) return;
      const arrDay = dayOf(c.visitArrivedAt);
      if (!inWindow(arrDay)) return;
      const state = c.visitStatus === "MET" ? "closed" : c.visitStatus === "NOT_MET" ? "notMet" : "open";
      const w = wait(c.visitArrivedAt, c.visitMetAt);
      r.week.arrived++;
      if (state === "closed") { r.week.closed++; if (w != null) r.week.waits.push(w); }
      if (state === "open") r.unclosed.push({ kind: "CUR", day: arrDay, time: timeOf(c.visitArrivedAt), name: c.parentName || "", students: c.studentName || "", queueNo: null });
      if (!inPeriod(arrDay)) return;
      bump(r, arrDay, "curCame");
      // current parents check in themselves (QR): reception is who picked the interviewer, confirmed the meeting or booked another one
      const recv = c.visitInterviewerByName || c.visitConfirmedByName || c.visitNotMetByName || "";
      received(r, recv, "cur");
      const t = r.cur;
      t.total++;
      t.came++;
      if (state === "closed") t.closed++;
      if (state === "open") t.open++;
      if (state === "notMet") t.notMet++;
      t.rows.push({
        day: arrDay, time: timeOf(c.visitArrivedAt), queueNo: null, name: c.parentName || "", students: c.studentName || "", state,
        walkIn: !c.appointment?.id, purpose: c.complaintId ? `ملاحظة ${c.complaintId}` : "", metBy: String(c.visitMetByName || "").slice(0, 80), recv: String(recv).slice(0, 60),
        wait: state === "closed" ? w : null, rating: null, intent: "",
      });
    });

    // Current students' parents: booked appointments that did not (yet) turn into an arrival.
    const booked = apptSnap.docs.map((x) => x.data()).filter((a) => a.complaintDocId && a.kind !== "NEW_STUDENT" && ["REQUESTED", "CONFIRMED"].includes(a.status));
    const needNames = booked.filter((a) => dayOf(a.start) >= from);
    const recs = new Map();
    for (let i = 0; i < needNames.length; i += 300) {
      const snaps = await db.getAll(...needNames.slice(i, i + 300).map((a) => db.collection("complaints").doc(a.complaintDocId)));
      snaps.forEach((s) => { if (s.exists) recs.set(s.id, s.data()); });
    }
    booked.forEach((a) => {
      const aday = dayOf(a.start);
      const c = recs.get(a.complaintDocId) || {};
      const r = of(a.branch || c.branch);
      if (!r) return;
      const confirmed = a.status === "CONFIRMED";
      const past = aday < day || (aday === day && ms(a.start) < now);
      const row = { kind: "CUR", day: aday, time: timeOf(a.start), name: c.parentName || "", students: c.studentName || "", pending: !confirmed, purpose: c.complaintId ? `ملاحظة ${c.complaintId}` : "" };
      if (aday > day || (aday === day && !past)) {
        if (aday === day && confirmed) r.cur.later++;
        r.upcoming.push(row);
        return;
      }
      if (!confirmed || !inWindow(aday)) return; // an unconfirmed request that passed is not a missed visit
      if (inPeriod(aday)) {
        r.cur.total++;
        r.cur.notCame++;
        bump(r, aday, "curNotCame");
        r.cur.rows.push({ day: aday, time: row.time, queueNo: null, name: row.name, students: row.students, state: "notCame", walkIn: false, purpose: row.purpose, metBy: "", wait: null, rating: null, intent: "" });
      }
    });

    // Sorted, and long lists cut (the counts stay).
    const rows = [...per.values()].map((r) => {
      ["new", "cur"].forEach((k) => {
        r[k].rows.sort((a, z) => (a.day || "").localeCompare(z.day || "") || a.time.localeCompare(z.time));
        r[k].rowsN = r[k].rows.length;
        r[k].rows = r[k].rows.slice(0, listMax);
      });
      r.unclosedN = r.unclosed.length;
      r.unclosed = r.unclosed.sort((a, z) => z.day.localeCompare(a.day) || a.time.localeCompare(z.time)).slice(0, LIST_MAX);
      r.upcomingN = r.upcoming.length;
      r.upcoming = r.upcoming.sort((a, z) => a.day.localeCompare(z.day) || a.time.localeCompare(z.time)).slice(0, LIST_MAX);
      const rate = {
        todayN: r.rate.todayN, todayAvg: avg(r.rate.todayVals, 1),
        weekN: r.rate.weekVals.length, weekAvg: avg(r.rate.weekVals, 1), weekLow: r.rate.weekVals.filter((x) => x < 3).length,
        sent: r.rate.sent, answered: pct(r.rate.weekVals.length, r.rate.sent),
      };
      // The responsiveness of the week.
      const closeRate = r.week.arrived ? r.week.closed / r.week.arrived : null;
      const waitAvg = avg(r.week.waits);
      const speed = waitAvg == null ? null : Math.max(0, Math.min(1, 1 - (waitAvg - 5) / 55));
      const stars = rate.weekAvg == null ? null : rate.weekAvg / 5;
      const parts = [[closeRate, 0.5], [speed, 0.3], [stars, 0.2]].filter(([v]) => v != null);
      const score = r.week.arrived && parts.length ? Math.round((parts.reduce((s, [v, w]) => s + v * w, 0) / parts.reduce((s, [, w]) => s + w, 0)) * 100) : null;
      return {
        branch: r.branch, branchName: r.branchName, new: r.new, cur: r.cur, byDay: r.byDay,
        reception: Object.values(r.recv).map((x) => ({ ...x, n: x.new + x.cur })).sort((a, z) => z.n - a.n || a.name.localeCompare(z.name, "ar")).slice(0, 12),
        unclosed: r.unclosed, unclosedN: r.unclosedN, upcoming: r.upcoming, upcomingN: r.upcomingN, rate,
        perf: { arrived: r.week.arrived, closed: r.week.closed, closeRate: closeRate == null ? null : Math.round(closeRate * 100), waitAvg, score },
      };
    });
    rows.sort((a, z) => a.branchName.localeCompare(z.branchName, "ar"));
    const ranking = rows.filter((r) => r.perf.score != null)
      .sort((a, z) => z.perf.score - a.perf.score || z.perf.arrived - a.perf.arrived)
      .map((r, i) => ({ rank: i + 1, branch: r.branch, branchName: r.branchName, score: r.perf.score, arrived: r.perf.arrived, closed: r.perf.closed, closeRate: r.perf.closeRate, waitAvg: r.perf.waitAvg, ratingAvg: r.rate.weekAvg, ratingN: r.rate.weekN }));
    const tot = (k, f) => sum(rows, (r) => r[k][f]);
    const wk = (rows.flatMap((r) => (r.rate.weekN ? Array(r.rate.weekN).fill(r.rate.weekAvg) : [])));
    return {
      day, ...(from !== day ? { period: { from, to: day } } : {}), school: SCHOOL_NAME, window: { from: winFrom, to: day, days: WINDOW_DAYS }, aheadDays: AHEAD_DAYS,
      totals: {
        new: Object.fromEntries(["total", "came", "notCame", "closed", "open", "later"].map((f) => [f, tot("new", f)])),
        cur: Object.fromEntries(["total", "came", "notCame", "closed", "open", "notMet", "later"].map((f) => [f, tot("cur", f)])),
        unclosed: sum(rows, (r) => r.unclosedN), upcoming: sum(rows, (r) => r.upcomingN),
        rating: { avg: avg(wk, 1), n: sum(rows, (r) => r.rate.weekN), todayN: sum(rows, (r) => r.rate.todayN) },
      },
      visited, branches: rows, ranking,
    };
  }

  // --- the week: Friday → Thursday (the 7 days up to the report), against the week before.
  async function buildWeek(day, now = Date.now()) {
    const from = plusDays(day, -6);
    const prevDay = plusDays(day, -7);
    const [r, p] = await Promise.all([
      build(day, now, { from }),
      build(prevDay, Date.parse(`${prevDay}T23:59:59+03:00`), { from: plusDays(prevDay, -6), light: true }),
    ]);
    const pb = new Map(p.branches.map((b) => [b.branch, b]));
    r.prev = { period: p.period, totals: p.totals };
    r.branches.forEach((b) => {
      const x = pb.get(b.branch);
      b.prev = x ? { newCame: x.new.came, newTotal: x.new.total, newNotCame: x.new.notCame, curCame: x.cur.came, curTotal: x.cur.total, score: x.perf.score, rating: x.rate.weekAvg } : null;
    });
    r.days = Array.from({ length: 7 }, (_, i) => plusDays(from, i));
    r.weekly = true;
    return r;
  }
  const arrow = (cur, prev) => (prev == null || cur === prev ? "" : ` (${cur > prev ? "▲" : "▼"} ${Math.abs(cur - prev)})`);

  // The message: {{1}} the day, {{2}} new customers, {{3}} current students' parents,
  // {{4}} the scheduled ones and the rating, {{5}} the full report.
  const lines = (r) => {
    if (r.weekly) {
      const n = r.totals.new;
      const c = r.totals.cur;
      const pn = r.prev?.totals?.new || {};
      const pc = r.prev?.totals?.cur || {};
      const top = r.ranking.slice(0, 3).map((x, i) => `${i + 1}) ${x.branchName} ${x.score}%`).join("، ");
      const low = r.ranking.length > 3 ? r.ranking[r.ranking.length - 1] : null;
      const rt = r.totals.rating;
      return [
        `عملاء التسجيل الجدد: ${n.total} زيارة${arrow(n.total, pn.total)} — حضر ${n.came}${arrow(n.came, pn.came)}، لم يحضر ${n.notCame}، مقابلات مغلقة ${n.closed}، غير مغلقة ${n.open}${r.visited?.total ? ` — من حضر: سجّل ${r.visited.registered}، لم يسجل ${r.visited.notRegistered}${r.visited.partial ? `، سجّل بعضهم ${r.visited.partial}` : ""}` : ""}`,
        `العملاء الحاليون: ${c.total} زيارة${arrow(c.total, pc.total)} — حضر ${c.came}${arrow(c.came, pc.came)}، لم يحضر ${c.notCame}، مقابلات مغلقة ${c.closed}، غير مغلقة ${c.open}`,
        `مجدولة الأسبوع القادم: ${r.totals.upcoming} | تقييم ما بعد الزيارة: ${rt.avg == null ? "—" : `${rt.avg}/5 (${rt.n})`} | الأكثر تجاوباً: ${top || "—"}${low ? ` | الأقل: ${low.branchName} ${low.score}%` : ""}`,
      ];
    }
    const n = r.totals.new;
    const c = r.totals.cur;
    const top = r.ranking.slice(0, 3).map((x, i) => `${i + 1}) ${x.branchName} ${x.score}%`).join("، ");
    const low = r.ranking.length > 3 ? r.ranking[r.ranking.length - 1] : null;
    const rt = r.totals.rating;
    return [
      `عملاء التسجيل الجدد: ${n.total} زيارة — حضر ${n.came}، لم يحضر ${n.notCame}، مقابلات مغلقة ${n.closed}، غير مغلقة ${n.open}${r.visited?.total ? ` — من حضر: سجّل ${r.visited.registered}، لم يسجل ${r.visited.notRegistered}${r.visited.partial ? `، سجّل بعضهم ${r.visited.partial}` : ""}${r.visited.tested || r.visited.notTested ? `، اختبار القبول: تم ${r.visited.tested || 0} ولم يتم ${r.visited.notTested || 0}` : ""}` : ""}`,
      `العملاء الحاليون: ${c.total} زيارة — حضر ${c.came}، لم يحضر ${c.notCame}، مقابلات مغلقة ${c.closed}، غير مغلقة ${c.open}`,
      `مجدولة (${AHEAD_DAYS} أيام): ${r.totals.upcoming} | غير مغلقة في الأسبوع: ${r.totals.unclosed} | تقييم ما بعد الزيارة: ${rt.avg == null ? "—" : `${rt.avg}/5 (${rt.n})`} | الأكثر تجاوباً: ${top || "—"}${low ? ` | الأقل: ${low.branchName} ${low.score}%` : ""}`,
    ];
  };

  async function waSettings(weekly = false) {
    if (!WA_API_ENABLED) return null;
    const s = (await db.collection("settings").doc("whatsappApi").get()).data() || {};
    const tpl = s.templates || {};
    const name = (weekly && tpl.visitsWeeklyReport) || tpl.visitsDailyReport || "";
    return s.enabled && name ? { name, language: s.language || "ar" } : null;
  }
  async function save(r, extra = {}) {
    const tk = token();
    await db.collection("visitsReports").doc(tk).set({ ...r, ...extra, createdAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() + (r.weekly ? 35 : KEEP_DAYS) * 86400e3) });
    return tk;
  }
  // Saved and sent to every number; returns { sent, failed }.
  async function sendAll(r, phones, wa) {
    const tk = await save(r, { sentTo: phones.length });
    const link = `${PUBLIC_APP_URL}/visits-report/${tk}`;
    const res = { sent: 0, failed: 0, errors: [], link };
    if (!wa) return { ...res, noTemplate: true };
    const [l2, l3, l4] = lines(r);
    const when = r.weekly ? `الأسبوع من ${dayLabel(r.period.from)} إلى ${dayLabel(r.period.to)}` : dayLabel(r.day);
    const body = { type: "body", parameters: [when, l2, l3, l4, link].map((v) => ({ type: "text", text: waParam(v) })) };
    for (const to of phones) {
      try {
        await taqnyatSend({ to, type: "template", template: { name: wa.name, language: { code: wa.language } }, components: [body] }, { kind: r.weekly ? "visitsWeeklyReport" : "visitsReport" });
        res.sent++;
      } catch (err) {
        res.failed++;
        res.errors.push(`${to.slice(0, 5)}…${to.slice(-2)}: ${String(err.message || err).slice(0, 150)}`);
      }
    }
    return res;
  }
  // Daily: settings/visitsDailyReport; weekly: settings/visitsWeeklyReport (the same shape).
  async function runNow(day, weekly = false) {
    const key = weekly ? "visitsWeeklyReport" : "visitsDailyReport";
    const cfg = (await db.collection("settings").doc(key).get()).data() || {};
    const wa = await waSettings(weekly);
    const result = { day, sent: 0, failed: 0, noTemplate: !wa, errors: [] };
    const ids = [...new Set((cfg.users || []).filter((x) => typeof x === "string" && x))];
    const snaps = ids.length ? await db.getAll(...ids.map((id) => db.collection("users").doc(id))) : [];
    const people = snaps.filter((x) => x.exists).map((x) => x.data()).filter((u) => u.active !== false);
    people.filter((u) => !cleanPhone(u.phone)).forEach((u) => result.errors.push(`${u.name || u.email || "—"} — لا يوجد رقم جوال في حسابه`));
    const phones = [...new Set(people.map((u) => cleanPhone(u.phone)).filter(Boolean))];
    if (phones.length) {
      const x = await sendAll(weekly ? await buildWeek(day) : await build(day), phones, wa);
      result.sent = x.sent;
      result.failed = x.failed;
      result.errors.push(...x.errors);
    }
    await db.collection("settings").doc(key).set({ lastRun: { ...result, errors: result.errors.slice(0, 20), at: Timestamp.now() } }, { merge: true });
    return result;
  }

  // 15:00 from Saturday to Thursday.
  out.visitsReportRun = onSchedule({ schedule: "0 15 * * 6,0-4", timeZone: "Asia/Riyadh", secrets: WA_SECRETS, timeoutSeconds: 540, memory: "1GiB" }, async () => {
    const cfg = (await db.collection("settings").doc("visitsDailyReport").get()).data() || {};
    if (cfg.enabled !== true) return;
    const r = await runNow(riyadhDay());
    console.log("visits daily report", JSON.stringify({ ...r, errors: r.errors.length }));
    const old = await db.collection("visitsReports").where("expiresAt", "<", Timestamp.now()).limit(400).get();
    if (!old.empty) { const batch = db.batch(); old.docs.forEach((x) => batch.delete(x.ref)); await batch.commit(); }
  });

  // Thursday 15:00: the week of every branch.
  out.visitsWeeklyRun = onSchedule({ schedule: "0 15 * * 4", timeZone: "Asia/Riyadh", secrets: WA_SECRETS, timeoutSeconds: 540, memory: "1GiB" }, async () => {
    const cfg = (await db.collection("settings").doc("visitsWeeklyReport").get()).data() || {};
    if (cfg.enabled !== true) return;
    const r = await runNow(riyadhDay(), true);
    console.log("visits weekly report", JSON.stringify({ ...r, errors: r.errors.length }));
  });

  // { token } → the report (anyone with the link, until it expires).
  // { action: "preview", weekly? } → today's (or this week's) report built now, not sent (its link).
  // { action: "send", weekly? } → sent now to the picked accounts.
  // Preview and send: admins and the owner.
  out.visitsReport = onCall({ secrets: WA_SECRETS, timeoutSeconds: 540, memory: "1GiB" }, async (request) => {
    const dd = request.data || {};
    if (!dd.action) {
      const tk = String(dd.token || "");
      if (!/^[a-z0-9]{20,40}$/.test(tk)) throw new HttpsError("not-found", "الرابط غير صحيح.");
      const r = (await db.collection("visitsReports").doc(tk).get()).data();
      if (!r || ms(r.expiresAt) < Date.now()) throw new HttpsError("not-found", "انتهت صلاحية رابط التقرير.");
      const { createdAt, expiresAt, sentTo, ...data } = r; // eslint-disable-line no-unused-vars
      return { ...data, createdAt: ms(createdAt) };
    }
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!u || u.active === false || !(u.role === "ADMIN" || u.isOwner === true)) throw new HttpsError("permission-denied", "للإدارة فقط.");
    const day = riyadhDay();
    const weekly = dd.weekly === true;
    if (dd.action === "preview") {
      const r = weekly ? await buildWeek(day) : await build(day);
      const tk = await save(r, { preview: true });
      return { link: `${PUBLIC_APP_URL}/visits-report/${tk}`, token: tk, lines: lines(r) };
    }
    if (dd.action === "send") return runNow(day, weekly);
    throw new HttpsError("invalid-argument", "طلب غير صالح.");
  });

  return out;
};
