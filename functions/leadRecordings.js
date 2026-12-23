// Bevatel call recordings on new-customer files.
//
// Bevatel's «call ended» webhook carries data.call_record_url. saveBevatelEvent
// keeps it on the call (calls/<dir>_<id>.recUrl, recState PENDING), and every
// bevatelSync run (15 min) hands the pending ones to attachPending():
//   - the call's number is looked up in the new-customer files (main mobile,
//     second mobile, extra numbers); no file → recState NOLEAD (kept, so a file
//     opened later can still pull it: leadPullRecordings);
//   - the recording is copied once into Storage (leadCalls/<call>.<ext>),
//     since Bevatel's links may expire; a link that keeps failing → FAILED;
//   - each matching file gets one timeline entry, activity/rec_<call> (type
//     CALL_REC, no contact counted: the call itself is counted elsewhere).
// Listening goes through leadCallRecording, for new-customer page users only:
// the audio comes back inside the call, never as a shareable link.
module.exports = function leadRecordings({ db, Timestamp, FieldValue, HttpsError, onCall, getStorage, hasPage, callPhone, bevatelKey }) {
  const MAX_BYTES = 9 * 1024 * 1024;
  const MAX_TRIES = 6;
  const EXT = { "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/ogg": "ogg", "audio/webm": "webm", "audio/mp4": "m4a", "audio/aac": "aac" };

  const okUrl = (v) => /^https:\/\/\S{8,1500}$/i.test(String(v || ""));
  // The same mobile as the files may store it: 05xxxxxxxx, 9665xxxxxxxx, +9665xxxxxxxx.
  const phoneForms = (v) => {
    const p = callPhone(v);
    if (!/^05\d{8}$/.test(p)) return p ? [p] : [];
    return [p, `966${p.slice(1)}`, `+966${p.slice(1)}`];
  };
  const fmtTalk = (s) => { s = Math.max(0, Math.round(Number(s) || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  // From the webhook: keeps the link of an answered call's recording.
  async function keepLink(callRef, prev, url, answered) {
    if (!okUrl(url) || !answered) return;
    if (prev?.recUrl === url) return;
    await callRef.set({ recUrl: String(url), recState: prev?.recPath ? "DONE" : "PENDING", recTries: 0, recAt: Timestamp.now() }, { merge: true });
  }

  // The open files (and archived ones merged elsewhere: their kept file) with this number.
  async function leadsForPhone(phone) {
    const forms = phoneForms(phone);
    if (!forms.length) return [];
    const col = db.collection("leads");
    const snaps = await Promise.all([
      col.where("phone", "in", forms).get(),
      col.where("altPhone", "in", forms).get(),
      col.where("extraPhones", "array-contains-any", forms).get(),
    ]);
    const ids = new Set();
    for (const s of snaps) for (const d of s.docs) ids.add(d.data().mergedInto || d.id);
    return [...ids].slice(0, 10);
  }

  async function download(url) {
    const tryGet = async (headers) => fetch(url, { headers, redirect: "follow", signal: AbortSignal.timeout(60000) });
    let res = await tryGet({});
    if (res.status === 401 || res.status === 403) {
      const key = await bevatelKey();
      if (key) res = await tryGet({ Authorization: `Bearer ${key}` });
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = String(res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (type && !type.startsWith("audio/") && type !== "application/octet-stream" && type !== "binary/octet-stream") throw new Error(`not audio (${type})`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) throw new Error("empty");
    if (buf.length > MAX_BYTES) throw new Error("too large");
    const fromUrl = (/\.(mp3|wav|ogg|webm|m4a|aac)(\?|$)/i.exec(url) || [])[1];
    const ext = EXT[type] || (fromUrl || "mp3").toLowerCase();
    const mime = EXT[type] ? type : ({ mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", webm: "audio/webm", m4a: "audio/mp4", aac: "audio/aac" })[ext];
    return { buf, ext, mime };
  }

  // Copies the recording (once) and puts it on the files. Returns the files reached.
  async function attachCall(callSnap, leadIds) {
    const c = callSnap.data();
    const ref = callSnap.ref;
    const now = Timestamp.now();
    let { recPath, recMime } = c;
    if (!recPath) {
      try {
        const { buf, ext, mime } = await download(c.recUrl);
        recPath = `leadCalls/${callSnap.id}.${ext}`;
        recMime = mime;
        await getStorage().bucket().file(recPath).save(buf, { metadata: { contentType: mime }, resumable: false });
        await ref.set({ recPath, recMime, recSize: buf.length, recSavedAt: now }, { merge: true });
      } catch (err) {
        const tries = (c.recTries || 0) + 1;
        await ref.set({ recTries: tries, recError: String(err.message).slice(0, 200), ...(tries >= MAX_TRIES ? { recState: "FAILED" } : {}) }, { merge: true });
        return 0;
      }
    }
    const dirText = c.dir === "out" ? "مكالمة صادرة" : "مكالمة واردة";
    let reached = 0;
    for (const leadId of leadIds) {
      const actRef = db.collection("leads").doc(leadId).collection("activity").doc(`rec_${callSnap.id}`);
      if ((await actRef.get()).exists) { reached++; continue; }
      await actRef.set({
        type: "CALL_REC", callId: callSnap.id, dir: c.dir || "", talkSec: c.talkSec || 0, agent: c.agent || "",
        text: `${dirText} مسجّلة من بيفاتيل — المدة ${fmtTalk(c.talkSec)}${c.agent ? ` — ${c.agent}` : ""}`,
        byName: c.agent || "بيفاتيل", at: c.at || now, auto: true,
      });
      reached++;
    }
    await ref.set({ recState: "DONE", recLeadIds: FieldValue.arrayUnion(...leadIds), recError: FieldValue.delete() }, { merge: true });
    return reached;
  }

  // Every bevatelSync run: the recordings waiting for their files.
  async function attachPending(limit = 40) {
    const snap = await db.collection("calls").where("recState", "==", "PENDING").limit(limit).get();
    let attached = 0, noLead = 0;
    for (const d of snap.docs) {
      const leadIds = await leadsForPhone(d.data().phone);
      if (!leadIds.length) { await d.ref.set({ recState: "NOLEAD" }, { merge: true }); noLead++; continue; }
      attached += await attachCall(d, leadIds).catch((err) => { console.error("lead recording", d.id, err.message); return 0; });
    }
    return { pending: snap.size, attached, noLead };
  }

  async function leadsUser(request) {
    if (!request.auth) throw new HttpsError("unauthenticated", "يجب تسجيل الدخول.");
    const u = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (!u || u.active === false || !hasPage(u, "leads")) throw new HttpsError("permission-denied", "تسجيلات المكالمات لمستخدمي العملاء الجدد.");
    return u;
  }
  const leadIdOf = (v) => { const id = String(v || ""); if (!id || id.includes("/")) throw new HttpsError("invalid-argument", "الملف غير صحيح."); return id; };

  // A file's recordings that aren't on it yet (a call made before the file
  // was opened, or a number added later), from the last 90 days.
  const leadPullRecordings = onCall({ timeoutSeconds: 300, memory: "512MiB" }, async (request) => {
    await leadsUser(request);
    const leadId = leadIdOf(request.data?.leadId);
    const lead = (await db.collection("leads").doc(leadId).get()).data();
    if (!lead) throw new HttpsError("not-found", "لم يتم العثور على الملف.");
    const target = lead.mergedInto || leadId;
    const phones = [...new Set([lead.phone, lead.altPhone, ...(lead.extraPhones || [])].map((p) => callPhone(p)).filter((p) => /^05\d{8}$/.test(p)))].slice(0, 10);
    if (!phones.length) return { found: 0, added: 0, failed: 0 };
    const since = Timestamp.fromMillis(Date.now() - 90 * 86400e3);
    const snap = await db.collection("calls").where("phone", "in", phones).get();
    const withRec = snap.docs.filter((d) => { const c = d.data(); return (c.recUrl || c.recPath) && (c.at?.toMillis?.() || 0) >= since.toMillis(); });
    let added = 0, failed = 0;
    for (const d of withRec) {
      if ((await db.collection("leads").doc(target).collection("activity").doc(`rec_${d.id}`).get()).exists) continue;
      if (d.data().recState === "FAILED" && !d.data().recPath) await d.ref.set({ recTries: 0 }, { merge: true });
      const fresh = await d.ref.get();
      const n = await attachCall(fresh, [target]).catch(() => 0);
      if (n) added++; else failed++;
    }
    return { found: withRec.length, added, failed };
  });

  // The audio of one timeline entry (base64), for the player on the file.
  const leadCallRecording = onCall({ timeoutSeconds: 60, memory: "512MiB" }, async (request) => {
    await leadsUser(request);
    const leadId = leadIdOf(request.data?.leadId);
    const actId = String(request.data?.actId || "");
    if (!actId || actId.includes("/")) throw new HttpsError("invalid-argument", "التسجيل غير صحيح.");
    const act = (await db.collection("leads").doc(leadId).collection("activity").doc(actId).get()).data();
    if (!act || act.type !== "CALL_REC" || !act.callId || String(act.callId).includes("/")) throw new HttpsError("not-found", "لم يتم العثور على التسجيل.");
    const c = (await db.collection("calls").doc(String(act.callId)).get()).data();
    if (!c?.recPath) throw new HttpsError("not-found", "التسجيل غير محفوظ بعد.");
    const [buf] = await getStorage().bucket().file(c.recPath).download();
    return { mime: c.recMime || "audio/mpeg", data: buf.toString("base64") };
  });

  return { keepLink, attachPending, exports: { leadPullRecordings, leadCallRecording } };
};
