"use strict";
// One place that keeps a new customer's FILE (leads), the BRANCH VISIT
// (leadVisits) and the CALL TASKS (callTasks) telling the same story.
//
//   call result / WhatsApp from a call task  ->  the file: contact time, first
//        response, no-answer count, next follow-up date (so it leaves «متأخر»),
//        and the file's status when the outcome is final (not interested /
//        registered elsewhere)
//   family arrives at the branch              ->  the file is marked `onSite`
//        (never late while the family is in the building), the contact is
//        recorded, the follow-up moves forward and the family's pending
//        «لم يحضر» call is withdrawn
//   arrival undone / visit finished / no-show ->  the mark is cleared again
//   reconcile (every 30 minutes)              ->  fixes whatever was missed
//        (arrivals made before this existed, calls left for a family that
//        has since come or has a new visit)
//
// Wired from index.js: const leadSync = require("./leadSync")({ db, Timestamp, FieldValue, formatRiyadh });

const HOUR = 3600e3;
const ONSITE_MAX_MS = 24 * HOUR; // an arrival never hides a file for longer than a day
// How soon to follow up again after an answered call, by what the parent said.
const OUTCOME_HOURS = { "سيحضر لاحقاً": 48, "ما زال يفكر": 48, "سيكمل التسجيل": 48 };
// Outcomes that close the file as lost (it can be resumed from the file).
const OUTCOME_LOST = { "غير مهتم": "OTHER", "سجّل في مدرسة أخرى": "OTHER_SCHOOL" };
const LEAD_CAMPAIGNS = { noshow: "leads_noshow", visited: "leads_visited" };

module.exports = function leadSyncModule({ db, Timestamp, FieldValue, formatRiyadh }) {
  const ms = (t) => (t?.toMillis ? t.toMillis() : typeof t === "number" ? t : 0);
  const isOpen = (l) => l.stage !== "ENROLLED" && !["LOST", "UNQUALIFIED"].includes(l.sideStatus);
  const onSiteNow = (l, now = Date.now()) => l.onSite === true && now - ms(l.onSiteAt) < ONSITE_MAX_MS;
  const ltr = (s) => `⁦${s}⁩`;
  const when = (t) => ltr(formatRiyadh ? formatRiyadh(t) : new Date(t).toISOString());

  const idsOf = (lead) => [...new Set([lead?.leadId, ...(lead?.relatedLeadIds || [])].filter(Boolean))];

  // The date a file is next followed up after something happened to it.
  //   explicit: a date someone chose (call back at …, retry in two hours) — used as is.
  //   otherwise: the file's own later date is kept (e.g. the visit); a visit still
  //   to come is the next date; else `hours` from now.
  function nextFollow(lead, { explicit = null, hours = 24, nowMs }) {
    if (explicit) return explicit;
    if (ms(lead.nextFollowUp) > nowMs) return null; // already ahead: leave it
    if (lead.nextVisitId && ms(lead.visitAt) > nowMs) return ms(lead.visitAt);
    return nowMs + hours * HOUR;
  }

  // ---- a call task's result -> the file(s) --------------------------------
  // dueMs: when the task itself comes up again (no answer / call back), else null.
  async function applyCallResult({ task, result, entry, caller, now, dueMs = null }) {
    const ids = idsOf(task.lead);
    if (!ids.length) return;
    const nowMs = now.toMillis();
    const about = task.lead.kind === "VISITED" ? "اتصال متابعة بعد الزيارة" : "اتصال متابعة بعد عدم حضور الزيارة";
    const label = { ANSWERED: `تم الرد${entry.outcome ? ` — ${entry.outcome}` : ""}`, NO_ANSWER: "لم يرد", WRONG_NUMBER: "رقم غير صحيح", CALLBACK: "معاودة الاتصال مرة أخرى" }[result] || result;
    for (const id of ids) {
      const ref = db.collection("leads").doc(id);
      const lead = (await ref.get()).data();
      if (!lead) continue;
      const open = isOpen(lead);
      const patch = { updatedAt: now, callActivityAt: now };
      if (result !== "WRONG_NUMBER") patch.lastContactAt = now;
      if (["ANSWERED", "CALLBACK"].includes(result) && !lead.firstResponseAt) patch.firstResponseAt = now;
      if (result === "NO_ANSWER") patch.noAnswerCount = FieldValue.increment(1);
      let follow = null;
      let lost = null;
      if (open && result === "ANSWERED" && OUTCOME_LOST[entry.outcome] && !lead.sideStatus) lost = OUTCOME_LOST[entry.outcome];
      if (lost) {
        Object.assign(patch, { sideStatus: "LOST", sideReason: lost, sideAt: now, nextFollowUp: null });
      } else if (open && !onSiteNow(lead, nowMs)) {
        follow = nextFollow(lead, { explicit: dueMs, hours: OUTCOME_HOURS[entry.outcome] || 24, nowMs });
        if (follow) patch.nextFollowUp = Timestamp.fromMillis(follow);
      }
      await ref.update(patch).catch((err) => console.error("lead call sync", err.message));
      const text = `${about}: ${label}${entry.note ? ` — ${entry.note}` : ""}${follow ? ` — المتابعة القادمة: ${when(follow)}` : ""}`;
      await ref.collection("activity").add({
        type: ["NO_ANSWER", "CALLBACK"].includes(result) ? result : "CALL", text, byName: caller.name || "", byId: caller.uid, at: now, viaTask: true,
      }).catch((err) => console.error("lead call activity", err.message));
      if (lost) {
        await ref.collection("activity").add({
          type: "SIDE", side: "LOST", text: `أُغلق الملف بحسب نتيجة اتصال المتابعة: ${entry.outcome}`, byName: caller.name || "", byId: caller.uid, at: now, viaTask: true,
        }).catch(() => {});
      }
    }
  }

  // ---- WhatsApp opened from a call task -> the file ------------------------
  async function applyCallWhatsApp({ task, caller, now }) {
    const ids = idsOf(task.lead);
    if (!ids.length) return;
    const nowMs = now.toMillis();
    const recent = ms(task.lastWaAt) > nowMs - 30 * 60e3; // one line per half hour, not one per tap
    for (const id of ids) {
      const ref = db.collection("leads").doc(id);
      const lead = (await ref.get()).data();
      if (!lead) continue;
      const patch = { updatedAt: now, callActivityAt: now, lastContactAt: now };
      if (!lead.firstResponseAt) patch.firstResponseAt = now;
      if (isOpen(lead) && !onSiteNow(lead, nowMs) && ms(lead.nextFollowUp) < nowMs) {
        const f = nextFollow(lead, { nowMs });
        if (f) patch.nextFollowUp = Timestamp.fromMillis(f);
      }
      await ref.update(patch).catch((err) => console.error("lead wa sync", err.message));
      if (!recent) await ref.collection("activity").add({ type: "WHATSAPP", text: "فُتحت رسالة واتساب لولي الأمر من مهام الاتصال", byName: caller.name || "", byId: caller.uid, at: now, viaTask: true }).catch(() => {});
    }
  }

  // ---- the family at the branch -> the file --------------------------------
  // Patch for the file when reception confirms the arrival.
  function arrivalPatch(lead, now) {
    const patch = { onSite: true, onSiteAt: now, lastContactAt: now, updatedAt: now };
    if (!lead.firstResponseAt) patch.firstResponseAt = now;
    if (isOpen(lead)) {
      // kept to go back to when the arrival was pressed by mistake
      patch.arrivalPrevFollowUp = lead.nextFollowUp || null;
      patch.nextFollowUp = Timestamp.fromMillis(now.toMillis() + 24 * HOUR);
    }
    return patch;
  }
  // Patch for the file when the family is no longer «in the branch».
  // undo: the arrival was a mistake — the follow-up date goes back as it was.
  function leavePatch(lead, { undo = false } = {}) {
    const patch = { onSite: false, onSiteAt: null, arrivalPrevFollowUp: FieldValue.delete() };
    if (undo && isOpen(lead) && "arrivalPrevFollowUp" in lead) patch.nextFollowUp = lead.arrivalPrevFollowUp || null;
    return patch;
  }

  // A pending «لم يحضر» call (nobody has tried it yet) is of no use once the
  // family has come: it is withdrawn and the campaign's counters follow.
  async function dropNoShowCalls(leadIds) {
    const ids = [...new Set((leadIds || []).filter(Boolean))];
    if (!ids.length) return 0;
    const dropped = {};
    for (let i = 0; i < ids.length; i += 30) {
      const snap = await db.collection("callTasks").where("lead.leadId", "in", ids.slice(i, i + 30)).get();
      for (const x of snap.docs) {
        const k = x.data();
        if (k.campaignId !== LEAD_CAMPAIGNS.noshow || k.status !== "PENDING" || k.attempts || (k.history || []).length) continue;
        await x.ref.delete();
        (dropped[k.campaignId] ||= { n: 0, unassigned: 0 }).n++;
        if (!k.assignedTo) dropped[k.campaignId].unassigned++;
      }
    }
    let total = 0;
    for (const [campaignId, c] of Object.entries(dropped)) {
      total += c.n;
      await db.collection("callCampaigns").doc(campaignId).set({ counts: { total: FieldValue.increment(-c.n), pending: FieldValue.increment(-c.n), unassigned: FieldValue.increment(-c.unassigned) }, updatedAt: Timestamp.now() }, { merge: true }).catch(() => {});
    }
    return total;
  }

  // ---- every 30 minutes: catch what was missed ------------------------------
  async function reconcile() {
    const nowMs = Date.now();
    const now = Timestamp.now();
    const out = { onSite: 0, cleared: 0, dropped: 0 };
    // 1. families at the branch right now: their file must say so.
    const arrived = (await db.collection("leadVisits").where("status", "==", "ARRIVED").get()).docs.map((d) => ({ id: d.id, ...d.data() }));
    const here = new Set();
    for (const v of arrived) {
      if (nowMs - (ms(v.arrivedAt) || ms(v.at)) > ONSITE_MAX_MS) continue;
      for (const id of [v.leadId, ...(v.relatedLeadIds || [])].filter(Boolean)) {
        here.add(id);
        const ref = db.collection("leads").doc(id);
        const lead = (await ref.get()).data();
        if (!lead || onSiteNow(lead, nowMs)) continue;
        await ref.update({ ...arrivalPatch(lead, Timestamp.fromMillis(ms(v.arrivedAt) || nowMs)), onSiteAt: v.arrivedAt || now }).catch(() => {});
        out.onSite++;
      }
      out.dropped += await dropNoShowCalls([v.leadId, ...(v.relatedLeadIds || [])]);
    }
    // 2. files still marked on site although no visit is «وصلت» any more (or a day passed).
    const marked = await db.collection("leads").where("onSite", "==", true).get();
    for (const x of marked.docs) {
      const lead = x.data();
      if (here.has(x.id) && nowMs - ms(lead.onSiteAt) < ONSITE_MAX_MS) continue;
      await x.ref.update({ onSite: false, onSiteAt: null, arrivalPrevFollowUp: FieldValue.delete() }).catch(() => {});
      out.cleared++;
    }
    // 3. «لم يحضر» calls nobody has tried, for a family that has since come or has a visit booked ahead.
    const calls = await db.collection("callTasks").where("campaignId", "==", LEAD_CAMPAIGNS.noshow).where("status", "==", "PENDING").get();
    const stale = [];
    for (const x of calls.docs) {
      const k = x.data();
      if (k.attempts || (k.history || []).length || !k.lead?.leadId) continue;
      const lead = (await db.collection("leads").doc(k.lead.leadId).get()).data();
      if (!lead) continue;
      const upcoming = lead.nextVisitId && lead.nextVisitId !== k.lead.visitId && ms(lead.visitAt) > nowMs;
      const registered = !isOpen(lead);
      if (onSiteNow(lead, nowMs) || upcoming || registered) stale.push(k.lead.leadId);
    }
    if (stale.length) out.dropped += await dropNoShowCalls(stale);
    // 4. open files that say «never contacted» although the timeline shows a call or a message by staff
    //    (call-task results and visit messages written before the file was kept in step). Each file is checked once.
    out.contacts = await backfillContacts(nowMs, now);
    return out;
  }

  // The timeline entries that are a contact made by staff (or by a call task).
  const CONTACT_TYPES = ["CALL", "NO_ANSWER", "CALLBACK", "WHATSAPP", "DIAL", "MESSAGE"];
  async function backfillContacts(nowMs, now, limit = 150) {
    const snap = await db.collection("leads").where("stage", "!=", "ENROLLED").get();
    const todo = snap.docs.filter((x) => {
      const l = x.data();
      return isOpen(l) && !l.firstResponseAt && !l.lastContactAt && !l.contactCheckedAt;
    }).slice(0, limit);
    let fixed = 0;
    for (const x of todo) {
      const acts = (await x.ref.collection("activity").get()).docs.map((a) => a.data())
        .filter((a) => CONTACT_TYPES.includes(a.type) && (a.byId || a.viaTask) && ms(a.at));
      if (!acts.length) { await x.ref.update({ contactCheckedAt: now }).catch(() => {}); continue; }
      const times = acts.map((a) => ms(a.at));
      const real = acts.filter((a) => ["CALL", "CALLBACK", "WHATSAPP"].includes(a.type));
      await x.ref.update({
        contactCheckedAt: now, lastContactAt: Timestamp.fromMillis(Math.max(...times)), callActivityAt: Timestamp.fromMillis(Math.max(...times)),
        ...(real.length ? { firstResponseAt: Timestamp.fromMillis(Math.min(...real.map((a) => ms(a.at)))) } : {}),
      }).catch(() => {});
      fixed++;
    }
    return { checked: todo.length, fixed };
  }

  return { onSiteNow, applyCallResult, applyCallWhatsApp, arrivalPatch, leavePatch, dropNoShowCalls, reconcile };
};
