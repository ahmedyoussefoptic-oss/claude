// «إعلانات ميتا» — the instant forms of the school's Facebook / Instagram ads.
// Every 5 minutes the server asks Meta for the new answers of the Page's forms
// and opens a new-customer file for each (one file per mobile; a family that
// already has one gets the answers on its timeline). Nothing is dropped: an
// answer the system cannot place stays on the file as the parent wrote it.
//   secureConfig/metaLeads   the owner's token, the Page, each form's branch, last run
//   metaLeadIds/{leadId}     answers already taken in (so none is added twice)
// Read and written only here (firestore.rules deny both collections).

const GRAPH = "https://graph.facebook.com/v27.0";
const MAX_FORMS = 50;
const FIRST_DAYS = 90; // Meta keeps an answer for 90 days
const OVERLAP_MS = 2 * 3600e3;
const NOTIFY_EACH = 5; // more than this in one run → one summary notification

// Arabic text as typed → one spelling, Western digits, no underscores.
const norm = (v) => String(v == null ? "" : v).toLowerCase()
  .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf))
  .replace(/[ً-ٰٟـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
  .replace(/[_\-.؟?:()]+/g, " ").replace(/\s+/g, " ").trim();

// «أول متوسط», «الصف الخامس», "grade 5", "KG2" … → the system's grade code; "" if unsure.
function gradeOf(value) {
  const v = norm(value);
  if (!v) return "";
  if (/تربيه خاصه|\bsen\b|special/.test(v)) return "SEN";
  const kg = /(?:\bkg|روضه|رياض)\D{0,12}?([123])(?!\d)/.exec(v);
  if (kg) return `KG${kg[1]}`;
  if (/تمهيدي/.test(v)) return "KG3";
  if (/\bkg\b|روضه|رياض/.test(v)) return /ثاني/.test(v) ? "KG2" : /ثالث/.test(v) ? "KG3" : /اول/.test(v) ? "KG1" : "";
  if (/\byear\b/.test(v)) return ""; // British years don't match our grade numbers
  let n = 0;
  const digits = /(\d{1,2})/.exec(v);
  if (digits) n = Number(digits[1]);
  else if (/(ثاني|ثانيه) عشر/.test(v)) n = 12;
  else if (/(حادي|حاديه) عشر/.test(v)) n = 11;
  else {
    const words = ["اول", "ثاني", "ثالث", "رابع", "خامس", "سادس", "سابع", "ثامن", "تاسع", "عاشر"];
    // «ثاني ثانوي»: the stage word is not the number.
    const rest = v.replace(/(ال)?ثانوي(ه)?/g, " ");
    n = words.findIndex((w) => rest.includes(w)) + 1;
  }
  if (/ثانوي|secondary|high/.test(v) && n >= 1 && n <= 3) n += 9;
  else if (/متوسط|middle|intermediate/.test(v) && n >= 1 && n <= 3) n += 6;
  return n >= 1 && n <= 12 ? `G${n}` : "";
}
const curriculumOf = (value) => {
  const v = norm(value);
  return /امريك|american/.test(v) ? "AMERICAN" : /بريطان|british/.test(v) ? "BRITISH" : "";
};
const enrollOf = (value) => {
  const v = norm(value);
  return /(فصل|ترم|term|semester).{0,12}(ثاني|2|second)|second (term|semester)/.test(v) ? "TERM2"
    : /(عام|سنه|year).{0,24}(حالي|current|this)|(current|this).{0,12}year/.test(v) ? "CURRENT_YEAR"
    : /(عام|سنه|year).{0,24}(جديد|قادم|مقبل|next|new)|(next|new).{0,12}year/.test(v) ? "NEXT_YEAR" : "";
};
// The branch the parent chose, when exactly one of ours matches the words.
function branchOf(value, branches) {
  const bare = (x) => norm(x).replace(/(^| )(ال)?فرع( |$)/g, " ").trim();
  const v = bare(value);
  if (!v) return "";
  const exact = branches.filter((b) => bare(b.name) === v);
  const near = exact.length ? exact : branches.filter((b) => { const n = bare(b.name); return n && (n.includes(v) || v.includes(n)); });
  return near.length === 1 ? near[0].id : "";
}

// Which question is which: Meta's own types first, then the words of the question.
function kindOf(key, question) {
  const type = question?.type || "";
  const t = `${norm(key)} ${norm(question?.label)}`;
  if (type === "PHONE" || key === "phone_number") return "phone";
  if (type === "EMAIL" || key === "email") return "email";
  if (type === "CITY" || key === "city") return "city";
  if (type === "FULL_NAME" || key === "full_name") return "name";
  if (type === "FIRST_NAME" || key === "first_name") return "first";
  if (type === "LAST_NAME" || key === "last_name") return "last";
  if (/فرع|branch|campus/.test(t)) return "branch";
  if (/اسم.{0,12}(طالب|ابن|طفل|ابنا)|(student|child).{0,6}name/.test(t)) return "student";
  if (/مدرسه الحاليه|current school/.test(t)) return "school";
  if (/منهج|مسار|curriculum|track/.test(t)) return "curriculum";
  if (/(^| )(ال)?صف( |$)|مرحله|grade|class level/.test(t)) return "grade";
  if (/فصل الدراسي|ترم|عام الدراسي|سنه الدراسيه|term|academic year/.test(t)) return "enroll";
  if (/جوال|هاتف|واتس|phone|mobile|whats/.test(t)) return "phone";
  if (/ولي الامر|اسمك|parent name|your name/.test(t)) return "name";
  return "other";
}

// One Meta lead + its form → what a new-customer file needs.
function readLead(lead, form, branches) {
  const questions = new Map((form.questions || []).map((q) => [q.key, q]));
  const got = {};
  const answers = [];
  for (const f of lead.field_data || []) {
    const q = questions.get(f.name);
    const options = new Map((q?.options || []).map((o) => [o.key, o.value]));
    const value = (f.values || []).map((v) => options.get(v) || v).join("، ").slice(0, 500);
    if (!value) continue;
    answers.push({ q: String(q?.label || f.name).slice(0, 200), a: value });
    const kind = kindOf(f.name, q);
    if (kind !== "other" && !got[kind]) got[kind] = value;
  }
  return {
    parentName: (got.name || [got.first, got.last].filter(Boolean).join(" ")).trim().slice(0, 80),
    rawPhone: (got.phone || "").slice(0, 30),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(got.email || "") ? got.email.toLowerCase().slice(0, 120) : "",
    district: (got.city || "").slice(0, 60),
    student: { name: (got.student || "").slice(0, 80), gender: "", birthDate: "", grade: gradeOf(got.grade), curriculum: curriculumOf(got.curriculum), currentSchool: (got.school || "").slice(0, 80) },
    branch: branchOf(got.branch, branches),
    enrollFor: enrollOf(got.enroll),
    answers,
  };
}

module.exports = function metaLeadsModule(d) {
  const {
    db, Timestamp, HttpsError, onCall, onSchedule, str, toIntlNumber, newCode, notifyUsers, loadActiveUsers, hasPage,
    fetch: http = globalThis.fetch,
  } = d;
  const out = {};
  const cfgRef = () => db.collection("secureConfig").doc("metaLeads");
  const readCfg = async () => (await cfgRef().get()).data() || {};

  // --- Meta ---------------------------------------------------------------
  // The address carries the token: it is never written to a log or an error.
  // A pasted key often carries a space, a line break, quotes, an invisible mark or a
  // label in front: keep the token itself (Meta's start with EAA).
  const cleanToken = (v) => {
    const text = String(v || "").replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\s]+/g, "");
    const found = text.match(/EAA[A-Za-z0-9_|.-]+/g);
    return (found ? found.sort((a, b) => b.length - a.length)[0] : text.replace(/[^A-Za-z0-9_|.-]/g, "")).slice(0, 600);
  };
  async function graph(pathOrUrl, token, params = {}) {
    const url = new URL(pathOrUrl.startsWith("https://") ? pathOrUrl : `${GRAPH}/${pathOrUrl}`);
    if (url.hostname !== "graph.facebook.com") throw new Error("unexpected address");
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    url.searchParams.set("access_token", token);
    let res;
    try {
      res = await http(url, { signal: AbortSignal.timeout(20000) });
    } catch {
      throw new Error("تعذر الاتصال بخوادم ميتا.");
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) {
      // Meta may echo the token it was given in its error text: it is never passed on.
      const msg = String(body.error?.message || `HTTP ${res.status}`).split(token).join("***").replace(/EAA[A-Za-z0-9]{20,}/g, "***");
      const e = new Error(msg.slice(0, 300));
      e.code = body.error?.code;
      throw e;
    }
    return body;
  }
  async function all(path, token, params) {
    let page = await graph(path, token, params);
    const items = [...(page.data || [])];
    for (let i = 0; i < 50 && page.paging?.next; i++) {
      page = await graph(page.paging.next, token);
      items.push(...(page.data || []));
    }
    return items;
  }
  // A system user's token gives the Page's own token; a Page token is used as is.
  async function pageAccess(token, pageId) {
    const page = await graph(pageId, token, { fields: "name,access_token" }).catch((err) => {
      if (err.code === 100) return graph(pageId, token, { fields: "name" });
      throw err;
    });
    return { token: page.access_token || token, name: page.name || "" };
  }
  const formsOf = async (token, pageId) => {
    const list = await all(`${pageId}/leadgen_forms`, token, { fields: "id,name,status,questions", limit: "50" })
      .catch((err) => { if (err.code === 100) return all(`${pageId}/leadgen_forms`, token, { fields: "id,name,status", limit: "50" }); throw err; });
    return list.slice(0, MAX_FORMS);
  };
  const leadsOf = async (token, formId, sinceMs) => {
    const params = { limit: "100", filtering: JSON.stringify([{ field: "time_created", operator: "GREATER_THAN", value: Math.floor(sinceMs / 1000) }]) };
    const base = "id,created_time,field_data";
    // The campaign's name needs the ad account's permission; the answers come without it.
    return all(`${formId}/leads`, token, { ...params, fields: `${base},campaign_name,ad_name,platform` })
      .catch((err) => { if (err.code === 190) throw err; return all(`${formId}/leads`, token, { ...params, fields: base }); });
  };

  // --- the new-customer file ----------------------------------------------
  async function takeIn(lead, form, formBranch, branches) {
    const claim = db.collection("metaLeadIds").doc(String(lead.id));
    try {
      await claim.create({ formId: form.id, at: Timestamp.now() });
    } catch {
      return null; // already taken in
    }
    try {
      const x = readLead(lead, form, branches);
      const now = Timestamp.now();
      const phone = toIntlNumber(x.rawPhone);
      const valid = /^\d{10,15}$/.test(phone);
      const formName = String(form.name || "").slice(0, 80);
      const campaign = String(lead.campaign_name || formName).slice(0, 60);
      const students = x.student.name || x.student.grade || x.student.curriculum ? [x.student] : [];
      const text = [`نموذج «${formName}»${lead.campaign_name ? ` — حملة ${lead.campaign_name}` : ""}`, ...x.answers.map((a) => `${a.q}: ${a.a}`)].join("\n").slice(0, 1800);
      const meta = { leadId: String(lead.id), formId: form.id, formName, campaign: String(lead.campaign_name || "").slice(0, 120), ad: String(lead.ad_name || "").slice(0, 120), platform: String(lead.platform || "").slice(0, 10), answers: x.answers.slice(0, 20) };
      const old = valid ? (await db.collection("leads").where("phone", "==", phone).limit(1).get()).docs[0] : null;
      let ref = old?.ref;
      let parentName = x.parentName;
      if (old) {
        const o = old.data();
        parentName = o.parentName || x.parentName;
        await ref.collection("activity").add({ type: "INQUIRY_AGAIN", text: `سجّل مرة أخرى من إعلان ميتا — ${text}`, byName: "إعلان ميتا", at: now });
        await ref.update({ updatedAt: now, lastInboundAt: now, meta, ...(!o.email && x.email ? { email: x.email } : {}), ...(!o.branch && (x.branch || formBranch) ? { branch: x.branch || formBranch } : {}) });
      } else {
        parentName = x.parentName || "ولي أمر (إعلان ميتا)";
        const sent = Date.parse(lead.created_time || "") || now.toMillis();
        ref = db.collection("leads").doc();
        await ref.set({
          code: await newCode("leads", "code", "LD"), parentName, phone: valid ? phone : x.rawPhone, altPhone: "", email: x.email, district: x.district, preferredContact: "",
          students, branch: x.branch || formBranch || "", suggestedBranch: "", source: "META", campaign, referrer: "", heardFrom: "", heardFromSub: "", enrollFor: x.enrollFor,
          stage: "INQUIRY", sideStatus: null, sideReason: "", interest: "", assignedTo: null, assignedToName: "",
          nextFollowUp: Timestamp.fromMillis(now.toMillis() + 24 * 3600e3), stageEnteredAt: now, noAnswerCount: 0,
          createdAt: Timestamp.fromMillis(sent), updatedAt: now, lastInboundAt: now, firstResponseAt: null, meta,
        });
        await ref.collection("activity").add({ type: "CREATED", text: `فتح الملف — وصل من إعلان ميتا: ${text}`, byName: "إعلان ميتا", at: now });
      }
      await claim.set({ formId: form.id, at: now, leadDoc: ref.id });
      return { id: ref.id, parentName, again: !!old, grade: x.student.grade, campaign };
    } catch (err) {
      await claim.delete(); // taken in on the next run
      throw err;
    }
  }

  async function announce(list) {
    if (!list.length) return;
    const to = (await loadActiveUsers()).filter((u) => hasPage(u, "leads")).map((u) => u.id);
    if (!to.length) return;
    const fresh = list.filter((x) => !x.again).length;
    if (list.length > NOTIFY_EACH) {
      await notifyUsers(to, { title: "عملاء من إعلانات ميتا", body: `وصل ${list.length} طلباً (منها ${fresh} ملفاً جديداً). تواصلوا معهم من «العملاء الجدد».`, complaintId: "", type: "LEAD_NEW" });
      return;
    }
    for (const x of list) {
      await notifyUsers(to, {
        title: x.again ? "ولي أمر له ملف سجّل من إعلان ميتا" : "عميل جديد من إعلان ميتا",
        body: [x.parentName, x.grade, x.campaign].filter(Boolean).join(" — "), complaintId: x.id, type: "LEAD_NEW",
      });
    }
  }

  async function sync() {
    const cfg = await readCfg();
    if (!cfg.token || !cfg.pageId) throw new HttpsError("failed-precondition", "احفظ مفتاح ميتا ورقم الصفحة أولاً.");
    const started = Date.now();
    const since = cfg.lastOkMs ? cfg.lastOkMs - OVERLAP_MS : started - FIRST_DAYS * 86400e3;
    const added = [];
    const errors = [];
    try {
      const page = await pageAccess(cfg.token, cfg.pageId);
      const forms = await formsOf(page.token, cfg.pageId);
      const branches = (await db.collection("branches").get()).docs.map((x) => ({ id: x.id, name: x.data().name || x.id }));
      for (const form of forms) {
        try {
          // Oldest first, so a family's first answer opens its file.
          const leads = (await leadsOf(page.token, form.id, since)).sort((a, b) => String(a.created_time).localeCompare(String(b.created_time)));
          for (const lead of leads) {
            const r = await takeIn(lead, form, cfg.formBranch?.[form.id] || "", branches);
            if (r) added.push(r);
          }
        } catch (err) {
          errors.push(`${form.name || form.id}: ${err.message}`);
        }
      }
    } catch (err) {
      errors.push(err.message);
    }
    const lastError = errors.join(" | ").slice(0, 500);
    await cfgRef().set({
      lastRunMs: started, lastError, total: (cfg.total || 0) + added.length,
      // A run with a failure is asked for again from the same point.
      ...(errors.length ? {} : { lastOkMs: started }),
    }, { merge: true });
    await announce(added).catch((err) => console.error("meta leads notify", err.message));
    // The owner is told once when the connection stops working.
    if (lastError && !cfg.lastError) {
      const owners = (await loadActiveUsers()).filter((u) => u.isOwner === true).map((u) => u.id);
      await notifyUsers(owners, { title: "تعذر سحب عملاء إعلانات ميتا", body: lastError.slice(0, 200), complaintId: "", type: "LEAD_NEW" }).catch(() => {});
    }
    return { added: added.length, error: lastError };
  }

  // --- settings (the owner only) -------------------------------------------
  async function owner(request) {
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (u?.isOwner !== true) throw new HttpsError("permission-denied", "ربط إعلانات ميتا للمالك فقط.");
  }
  const view = (c) => ({
    enabled: c.enabled === true, pageId: c.pageId || "", pageName: c.pageName || "", hasToken: !!c.token,
    forms: c.forms || [], formBranch: c.formBranch || {}, lastRunMs: c.lastRunMs || 0, lastError: c.lastError || "", total: c.total || 0,
  });

  out.metaLeadsConfig = onCall({ timeoutSeconds: 300 }, async (request) => {
    await owner(request);
    const x = request.data || {};
    const cfg = await readCfg();
    if (x.action === "connect") {
      const token = cleanToken(x.token) || cfg.token || "";
      const pageId = str(x.pageId, 40).replace(/\D/g, "");
      if (!token || !pageId) throw new HttpsError("invalid-argument", "أدخل رقم صفحة فيسبوك ومفتاح الوصول.");
      let page;
      let forms;
      try {
        page = await pageAccess(token, pageId);
        forms = (await formsOf(page.token, pageId)).map((f) => ({ id: f.id, name: f.name || f.id, status: f.status || "" }));
      } catch (err) {
        throw new HttpsError("failed-precondition", `رفضت ميتا الاتصال: ${err.message}${err.code === 190 ? " — انسخ المفتاح كاملاً من صفحة أداة تصحيح الرموز (Access Token Debugger) أو من مستخدم النظام، دون مسافات أو أسطر زائدة." : ""}`);
      }
      await cfgRef().set({ token, pageId, pageName: page.name, forms, lastError: "" }, { merge: true });
    } else if (x.action === "save") {
      const branches = new Set((await db.collection("branches").get()).docs.map((b) => b.id));
      const formBranch = Object.fromEntries(Object.entries(x.formBranch || {}).filter(([k, v]) => /^\d{1,40}$/.test(k) && branches.has(v)).slice(0, MAX_FORMS));
      if (x.enabled === true && (!cfg.token || !cfg.pageId)) throw new HttpsError("failed-precondition", "اتصل بميتا أولاً.");
      // update, not merge: a form set back to «بلا فرع» must lose its branch.
      await cfgRef().set({ enabled: x.enabled === true }, { merge: true });
      await cfgRef().update({ formBranch });
    } else if (x.action === "sync") {
      const result = await sync();
      return { ...view(await readCfg()), result };
    } else if (x.action === "disconnect") {
      await cfgRef().delete();
    }
    return view(await readCfg());
  });

  out.metaLeadsSync = onSchedule({ schedule: "every 5 minutes", timeoutSeconds: 300 }, async () => {
    const cfg = await readCfg();
    if (cfg.enabled !== true) return;
    const r = await sync();
    if (r.error) console.error("meta leads sync", r.error);
  });

  return out;
};
Object.assign(module.exports, { gradeOf, curriculumOf, enrollOf, branchOf, kindOf, readLead });
