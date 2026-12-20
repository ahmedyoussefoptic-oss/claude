// «تقرير متابعة التسجيلات» — a report of the registration dashboard
// (/platform/enrollment) that the owner or a system admin issues BY HAND for
// the filters and period on screen, and may send on WhatsApp to chosen system
// accounts. It is sent the same way as the daily reports (functions/callReport.js,
// functions/branchReport.js): the message (template «enrollReport») carries
// three short lines and the link; the link opens the full report
// (enrollReports/{token}, kept 30 days).
//
// The page builds the report from the figures it already shows (counts only:
// no parent names, phones or IDs) as a list of sections — figures, bars,
// tables — and this module checks its shape and size, keeps it, and sends it.
// One function:
//   { token }                          → the report (anyone with the link, until it expires)
//   { action: "create", report, userIds? } → keeps it and returns its link; with
//        userIds also sends it now to those accounts (owner / system admins only).

const KEEP_DAYS = 30;
const MAX_BYTES = 90_000;
const TONES = ["emerald", "sky", "amber", "rose", "violet", "teal", "slate"];

module.exports = function enrollReportModule(d) {
  const {
    db, Timestamp, HttpsError, onCall, crypto, taqnyatSend, waParam, toIntlNumber,
    WA_API_ENABLED, WA_SECRETS = [], PUBLIC_APP_URL, canOverrideVisit,
  } = d;
  const out = {};
  const ms = (t) => (t?.toMillis ? t.toMillis() : 0);
  const token = () => Array.from(crypto.randomBytes(24), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  const text = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max);
  const cell = (v) => (typeof v === "number" && Number.isFinite(v) ? v : text(v, 200));
  const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

  // The report as the page sent it, cut to a safe shape.
  function clean(raw) {
    if (!raw || typeof raw !== "object") throw new HttpsError("invalid-argument", "التقرير غير صالح.");
    const sections = list(raw.sections, 14).map((s) => ({
      id: text(s?.id, 30).replace(/[^A-Za-z0-9_-]/g, ""),
      title: text(s?.title, 120),
      hint: text(s?.hint, 700),
      kpis: list(s?.kpis, 16).map((k) => ({ label: text(k?.label, 60), value: cell(k?.value), sub: text(k?.sub, 120), tone: TONES.includes(k?.tone) ? k.tone : "slate" })),
      bars: list(s?.bars, 6).map((g) => ({
        title: text(g?.title, 80),
        total: Number(g?.total) > 0 ? Number(g.total) : 0,
        rows: list(g?.rows, 40).map((r) => ({ label: text(r?.label, 80), value: Number(r?.value) || 0 })),
      })),
      tables: list(s?.tables, 6).map((tb) => ({
        title: text(tb?.title, 80),
        head: list(tb?.head, 16).map((h) => text(h, 40)),
        rows: list(tb?.rows, 60).map((row) => list(row, 16).map(cell)),
        foot: Array.isArray(tb?.foot) ? list(tb.foot, 16).map(cell) : null,
      })),
    })).filter((s) => s.title);
    if (!sections.length) throw new HttpsError("invalid-argument", "التقرير فارغ.");
    const r = {
      title: text(raw.title, 120) || "تقرير متابعة التسجيلات",
      period: text(raw.period, 160),
      filters: list(raw.filters, 6).map((f) => text(f, 100)).filter(Boolean),
      lines: list(raw.lines, 3).map((l) => text(l, 300)),
      sections,
    };
    if (JSON.stringify(r).length > MAX_BYTES) throw new HttpsError("invalid-argument", "التقرير كبير جداً.");
    return r;
  }

  async function waSettings() {
    if (!WA_API_ENABLED) return null;
    const s = (await db.collection("settings").doc("whatsappApi").get()).data() || {};
    const name = (s.templates || {}).enrollReport || "";
    return s.enabled && name ? { name, language: s.language || "ar" } : null;
  }

  out.enrollReport = onCall({ secrets: WA_SECRETS, timeoutSeconds: 120 }, async (request) => {
    const dd = request.data || {};
    // Anyone with the link.
    if (!dd.action) {
      const tk = String(dd.token || "");
      if (!/^[a-z0-9]{20,40}$/.test(tk)) throw new HttpsError("not-found", "الرابط غير صحيح.");
      const x = (await db.collection("enrollReports").doc(tk).get()).data();
      if (!x || ms(x.expiresAt) < Date.now()) throw new HttpsError("not-found", "انتهت صلاحية رابط التقرير.");
      return { ...x.report, createdAt: ms(x.createdAt), createdByName: x.createdByName || "" };
    }
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const me = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!me || me.active === false || !canOverrideVisit(me)) throw new HttpsError("permission-denied", "إصدار التقرير وإرساله للمالك ومدير النظام فقط.");
    if (dd.action !== "create") throw new HttpsError("invalid-argument", "طلب غير صالح.");

    const report = clean(dd.report);
    const ids = [...new Set(list(dd.userIds, 30).filter((x) => typeof x === "string" && x))];
    const tk = token();
    const link = `${PUBLIC_APP_URL}/enrollment-report/${tk}`;
    const result = { token: tk, link, sent: 0, failed: 0, noTemplate: false, errors: [], skipped: [] };

    // Who gets it: active accounts with a mobile number.
    const snaps = ids.length ? await db.getAll(...ids.map((id) => db.collection("users").doc(id))) : [];
    const people = snaps.filter((x) => x.exists).map((x) => ({ id: x.id, ...x.data() })).filter((u) => u.active !== false);
    const phones = new Map();
    for (const u of people) {
      const p = toIntlNumber(u.phone) || "";
      if (p) phones.set(p, u.name || u.email || u.id);
      else result.skipped.push(u.name || u.email || u.id); // no mobile on the profile
    }
    const wa = phones.size ? await waSettings() : null;
    result.noTemplate = phones.size > 0 && !wa;

    await db.collection("enrollReports").doc(tk).set({
      report, createdAt: Timestamp.now(), expiresAt: Timestamp.fromMillis(Date.now() + KEEP_DAYS * 86400e3),
      createdBy: request.auth.uid, createdByName: me.name || "", sentTo: wa ? [...phones.values()] : [],
    });

    if (wa) {
      const [l1, l2, l3] = [0, 1, 2].map((i) => report.lines[i] || "—");
      const body = { type: "body", parameters: [report.period || "—", l1, l2, l3, link].map((v) => ({ type: "text", text: waParam(v) })) };
      for (const [to, name] of phones) {
        try {
          await taqnyatSend({ to, type: "template", template: { name: wa.name, language: { code: wa.language } }, components: [body] }, { kind: "enrollReport" });
          result.sent++;
        } catch (err) {
          result.failed++;
          result.errors.push(`${name}: ${String(err.message || err).slice(0, 150)}`);
        }
      }
    }

    // Expired reports are removed when a new one is issued.
    const old = await db.collection("enrollReports").where("expiresAt", "<", Timestamp.now()).limit(100).get();
    if (!old.empty) { const batch = db.batch(); old.docs.forEach((x) => batch.delete(x.ref)); await batch.commit(); }
    return result;
  });

  return out;
};
