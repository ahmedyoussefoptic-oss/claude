// «/visit-change/:id» — the link of the visit reminder: the parent moves
// their new-customer visit to another free slot of the same branch. The link
// carries the visit's own id (a random 20-character Firestore id, sent only
// to that family). The slot comes from the same pool as every visit
// appointment, so a full time can't be taken.
const OPEN = ["REQUESTED", "SCHEDULED", "CONFIRMED"];
const MAX_CHANGES = 3; // after that the family contacts the branch
const GRACE_MS = 7 * 86400e3; // a visit missed by up to a week can still be moved
const BY = "ولي الأمر (رابط تغيير الموعد)";

module.exports = function visitChangeModule(d) {
  const {
    db, Timestamp, FieldValue, HttpsError, onCall, WA_SECRETS, APPT_TZ_MS, reserveAppointment, formatRiyadh,
    loadActiveUsers, notifyUsers, coversBranch, leadVisitWa, sendLeadVisitMessage,
  } = d;

  const canChange = (v) => OPEN.includes(v.status) && v.walkIn !== true && v.at.toMillis() > Date.now() - GRACE_MS;

  async function notifyStaff(visit, visitId, lead, when, before) {
    const users = await loadActiveUsers();
    const to = users.filter((u) => u.isOwner === true || (u.isPrincipal === true && coversBranch(u, visit.branch))).map((u) => u.id);
    await notifyUsers([...new Set([...to, ...(lead?.assignedTo ? [lead.assignedTo] : [])])], {
      title: "ولي أمر غيّر موعد الزيارة",
      body: `${visit.parentName || ""} — من ${before} إلى ${when}.`,
      complaintId: visitId, type: "LEAD_VISIT_CHANGED",
    });
  }

  const visitChange = onCall({ secrets: WA_SECRETS }, async (request) => {
    const x = request.data || {};
    const id = String(x.visitId || "");
    const notFound = new HttpsError("not-found", "الرابط غير صحيح.");
    if (!/^[A-Za-z0-9]{20}$/.test(id)) throw notFound;
    const visitRef = db.collection("leadVisits").doc(id);
    const visit = (await visitRef.get()).data();
    if (!visit?.at) throw notFound;
    const branchName = (await db.collection("branches").doc(visit.branch || "_").get()).data()?.name || "";
    const used = visit.parentChanges || 0;
    const view = (v, changes) => ({
      branch: v.branch || "", branchName, at: v.at.toMillis(), pending: v.status === "REQUESTED",
      canChange: canChange(v) && changes < MAX_CHANGES, closed: !canChange(v),
    });
    if (x.action !== "change") return view(visit, used);

    if (!canChange(visit)) throw new HttpsError("failed-precondition", "لا يمكن تغيير هذا الموعد من الرابط، يرجى التواصل مع الفرع.");
    if (used >= MAX_CHANGES) throw new HttpsError("failed-precondition", "غُيّر الموعد أكثر من مرة، يرجى التواصل مع الفرع.");
    const slot = Number(x.slot);
    if (slot === visit.at.toMillis()) throw new HttpsError("invalid-argument", "هذا هو موعدكم الحالي، اختاروا موعداً آخر.");

    // A visit still waiting for the branch stays so; a booked one is now the parent's own choice.
    const status = visit.status === "REQUESTED" ? "REQUESTED" : "CONFIRMED";
    const oldAppt = visit.appointmentId || null;
    const reserved = await reserveAppointment({
      branch: visit.branch, startMs: slot, complaintDocId: null, complaintId: null,
      extra: {
        kind: "NEW_STUDENT", leadVisitId: id, leadId: visit.leadId || "", leadCode: visit.leadCode || "", parentName: visit.parentName || "",
        phone: visit.phone || "", students: visit.students || "", visitType: visit.type === "VISIT" ? "VISIT" : "VISIT_TOUR",
      },
    });
    const apptRef = db.collection("appointments").doc(reserved.id);
    const now = Timestamp.now();
    // Two taps (or the staff moving it meanwhile) must not leave two slots held.
    const moved = await db.runTransaction(async (tx) => {
      const fresh = (await tx.get(visitRef)).data();
      if (!fresh || fresh.at.toMillis() !== visit.at.toMillis() || (fresh.appointmentId || null) !== oldAppt || !canChange(fresh)) return false;
      tx.update(visitRef, {
        at: reserved.start, dayKey: new Date(reserved.start.toMillis() + APPT_TZ_MS).toISOString().slice(0, 10), appointmentId: reserved.id, status,
        previousAt: visit.at, rescheduledCount: FieldValue.increment(1), parentChanges: FieldValue.increment(1), parentChangedAt: now,
        moves: FieldValue.arrayUnion({ at: visit.at, dayKey: visit.dayKey || "", branch: visit.branch || "", to: reserved.start, byName: BY, by: "", movedAt: now }),
        autoRemindedFor: null, confirmationSentAt: null, updatedAt: now,
      });
      return true;
    });
    if (!moved) {
      await apptRef.update({ status: "CANCELLED", cancelledAt: now });
      throw new HttpsError("failed-precondition", "تغيّر الموعد للتو، حدّثوا الصفحة.");
    }
    if (status === "CONFIRMED") await apptRef.update({ status, decidedByName: "ولي الأمر", decidedAt: now });
    if (oldAppt) await db.collection("appointments").doc(oldAppt).update({ status: "CANCELLED", cancelledAt: now }).catch(() => {});

    const when = formatRiyadh(reserved.start.toMillis());
    const before = formatRiyadh(visit.at.toMillis());
    const leadRef = visit.leadId ? db.collection("leads").doc(visit.leadId) : null;
    const lead = leadRef ? (await leadRef.get()).data() : null;
    if (lead) {
      await leadRef.update({
        updatedAt: now, lastInboundAt: now,
        ...(!lead.nextVisitId || lead.nextVisitId === id ? { visitAt: reserved.start, nextVisitId: id, nextFollowUp: reserved.start } : {}),
      });
      await leadRef.collection("activity").add({ type: "VISIT", text: `غيّر ولي الأمر موعد الزيارة من الرابط: من ${before} إلى ${when}`, byName: BY, at: now });
    }
    // The move is saved; a failed notice or message must not report it as failed.
    await notifyStaff(visit, id, lead, when, before).catch((err) => console.error("visit change notify", err.message));
    if (status === "CONFIRMED") {
      try {
        const cfg = await leadVisitWa();
        if (cfg) {
          await sendLeadVisitMessage(cfg, { ...visit, at: reserved.start, id }, "confirm", branchName || "المدرسة");
          await visitRef.update({ confirmationSentAt: Timestamp.now() });
        }
      } catch (err) {
        console.error("visit change confirm", err.message);
      }
    }
    return view({ ...visit, at: reserved.start, status }, used + 1);
  });

  return { visitChange };
};
