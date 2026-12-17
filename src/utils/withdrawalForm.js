// The official withdrawal form (A4, the school's logo) — the parent's copy
// after sending, the staff's copy with the school's part filled in, and the
// example PDF (public/withdrawal-example.pdf, built from EXAMPLE_FORM).
// Plain strings only, so the example can be rendered outside the app too.

export const W_REASON_AR = {
  RELOCATION: 'الانتقال من المدينة', ABROAD: 'السفر خارج المملكة', FINAL_EXIT: 'الخروج النهائي', FEES: 'الرسوم الدراسية', ACADEMIC: 'المستوى الأكاديمي', TRANSPORT: 'النقل المدرسي',
  DISTANCE: 'بُعد المسافة', OTHER_SCHOOL: 'الانتقال لمدرسة أخرى', COMMUNICATION: 'صعوبة في التواصل مع المدرسة', HEALTH: 'أسباب صحية', SCHOOL_NOTES: 'ملاحظات على المدرسة', OTHER: 'أخرى',
};
// The reasons the form offers (HEALTH is kept above only for old requests).
const W_REASON_KEYS = Object.keys(W_REASON_AR).filter((k) => k !== 'HEALTH');
const RELATION_AR = { FATHER: 'الأب', MOTHER: 'الأم', GUARDIAN: 'ولي الأمر' };
const SECTION_AR = { AMERICAN: 'الأمريكي', BRITISH: 'البريطاني', SPECIAL_EDUCATION: 'التربية الخاصة' };
const CONTACT_AR = { MORNING: 'صباحاً', EVENING: 'مساءً', ANY: 'أي وقت' };
const DECISION_AR = { APPROVE: 'رفع الطلب لاعتماد الإدارة العليا', THINK: 'مهلة تفكير ومعاودة الاتصال', EXEC: 'طلبات تحتاج قرار الرئيس التنفيذي', RETAIN: 'عدول ولي الأمر — الطالب/ة مستمر' };
export const W_ACK_TEXTS = [
  'أقر بصحة البيانات أعلاه، وبأني ولي الأمر المخوّل بطلب سحب ملف الطالب/ة.',
  'أعلم أن المدرسة ستتواصل معي أو تحدد موعداً لمقابلتي قبل اعتماد الطلب.',
  'أتعهد بإحضار خطاب قبول من المدرسة الجديدة عند استلام الملف، وبتسوية أي التزامات مالية قائمة.',
  'أقر بأن عليّ الحصول على مخالصة مالية من المدرسة، وأنها شرط لتجهيز ملف الطالب/ة وتسليمه.',
  'أعلم أن الملف يُسلَّم لولي الأمر أو من يفوضه رسمياً مقابل التوقيع على إقرار الاستلام.',
];

export const W_NOTE = 'طلبات السحب مسؤولية مدير الفرع، ولا بد من تسليم نموذج الطلب موقعاً مع المخالصة المالية إلى قسم الملفات لتجهيز ملف الطالب.';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ltr = (s) => `<span dir="ltr">${esc(s)}</span>`;
const dateAr = (ms, time = false) => (ms ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit', ...(time ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}) }).format(new Date(ms)).replace(',', ' —') : '');
const isoDay = (d) => (d ? d.replace(/-/g, '/') : '');
const box = (on) => `<span class="box${on ? ' x' : ''}"></span>`;
const dots = (w = 120) => `<span class="dots" style="min-width:${w}px"></span>`;

const CSS = `
  @page { size: A4; margin: 11mm }
  * { box-sizing: border-box } body { margin: 0; font-family: Tahoma, Arial, sans-serif; color: #0f172a; font-size: 10pt; }
  .paper { position: relative; }
  .wm { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; opacity: .045; z-index: 0 } .wm img { width: 115mm }
  .p-head { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; border-bottom: 3px double #1f3c64; padding-bottom: 7px }
  .p-head .r { font-size: 9.5pt; line-height: 1.6 } .p-head .r b { font-size: 11.5pt; color: #1f3c64 }
  .p-head .l { text-align: left; font-size: 9pt; line-height: 1.7; color: #334155 } .p-head .l b { font-family: monospace; font-size: 10pt }
  .p-head img { height: 70px }
  .p-title { text-align: center; margin: 9px 0 2px; font-size: 16pt; font-weight: 800; color: #1f3c64 }
  .p-sub { text-align: center; font-size: 9pt; color: #64748b; margin-bottom: 6px }
  .tag-ex { display: block; width: max-content; margin: 0 auto 4px; background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; font-size: 9pt; padding: 1px 12px; border-radius: 999px; font-weight: 700 }
  .sec { margin-top: 8px; position: relative; z-index: 1 } .sec h4 { margin: 0; background: #1f3c64; color: #fff; font-size: 10pt; padding: 4px 10px; border-radius: 4px 4px 0 0 }
  table.t { width: 100%; border-collapse: collapse; background: rgba(255,255,255,.6) }
  table.t th, table.t td { border: 1px solid #94a3b8; padding: 4px 8px; text-align: right; vertical-align: top }
  table.t th { background: #f1f5f9; width: 22%; font-weight: 600; font-size: 9.5pt }
  table.t.list th { width: auto; text-align: center } table.t.list td { text-align: center }
  .box { display: inline-block; width: 11px; height: 11px; border: 1px solid #334155; margin-inline-end: 4px; vertical-align: -1px; position: relative }
  .box.x::after { content: "✓"; position: absolute; top: -5px; right: 0; font-size: 12px; font-weight: 800; color: #1f3c64 }
  .reasons { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px 10px; font-size: 9.5pt }
  .decl { font-size: 9.5pt; line-height: 1.7; padding: 5px 10px; border: 1px solid #94a3b8; border-top: 0 } .decl ol { margin: 0; padding-inline-start: 18px }
  .sigrow { display: grid; grid-template-columns: 1.2fr 1fr 1fr; border: 1px solid #94a3b8; border-top: 0 }
  .sigrow div { padding: 5px 10px; border-inline-start: 1px solid #94a3b8; min-height: 58px; font-size: 9.5pt } .sigrow div:first-child { border-inline-start: 0 }
  .sigrow small { color: #64748b; display: block } .sigimg { height: 44px; max-width: 100% }
  .office { border: 1.5px dashed #64748b; margin-top: 9px; border-radius: 6px } .office h4 { background: #e2e8f0; color: #1e293b; border-radius: 6px 6px 0 0 }
  .dots { border-bottom: 1px dotted #64748b; display: inline-block } .lines { padding: 5px 10px; font-size: 9.5pt; line-height: 1.9; border: 1px solid #94a3b8; border-top: 0 }
  .foot { margin-top: 8px; display: flex; justify-content: space-between; font-size: 8.5pt; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 4px }
  .filled { color: #0f172a; font-weight: 600 }
  .note-box { margin-top: 9px; border: 1.5px solid #1f3c64; border-radius: 6px; padding: 6px 10px; font-size: 9.5pt; line-height: 1.7; background: #f8fafc; position: relative; z-index: 1 }
  .note-box b { color: #1f3c64 }
  .sig2 { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #94a3b8; border-top: 0 }
  .sig2 div { padding: 5px 10px; min-height: 66px; font-size: 9.5pt } .sig2 div + div { border-inline-start: 1px solid #94a3b8 }
  .sig2 small { color: #64748b; display: block }
`;

const header = (f, logoUrl, title, sub) => `
<div class="p-head">
  <div class="r"><b>${esc(f.schoolName || 'مدارس المكتشف العالمية')}</b><br>${esc(f.branchName || '')}<br>إدارة شؤون الطلاب</div>
  <img src="${esc(logoUrl)}" alt="">
  <div class="l">رقم الطلب: <b>${esc(f.code || '')}</b><br>تاريخ الطلب: ${ltr(dateAr(f.createdAt))}<br>وسيلة التقديم: ${f.source === 'STAFF' ? 'الفرع' : 'الرابط الإلكتروني'}</div>
</div>
<div class="p-title">${esc(title)}</div>
<div class="p-sub">${esc(sub)}</div>`;

// `f`: the form (withdrawalParentForm / withdrawalSubmit / a staff request);
// `office`: the school's part (assignees, contacts, decision, handover) when printed by staff.
export function withdrawalFormHtml(f, { logoUrl, example = false, office = null } = {}) {
  const p = f.parent || {};
  const students = f.students || [];
  const reasons = new Set(f.reasons || []);
  const o = office || {};
  const contactLines = (o.contacts || []).map((c) => `${c.type === 'MEETING' ? 'مقابلة' : 'اتصال'} ${ltr(dateAr(c.at, true))} — ${esc(c.byName || '')}: ${esc(c.result || '')}`);
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(f.code || 'نموذج طلب سحب ملف طالب')}</title><style>${CSS}</style></head><body><div class="paper">
<div class="wm"><img src="${esc(logoUrl)}" alt=""></div>
${example ? '<span class="tag-ex">مثال للبيانات المطلوبة — بيانات توضيحية</span>' : ''}
${header(f, logoUrl, 'نموذج طلب سحب ملف طالب', `النسخة الرسمية من طلب ولي الأمر${f.academicYear ? ` — العام الدراسي ${f.academicYear}` : ''}`)}
<div class="sec"><h4>أولاً: بيانات ولي الأمر</h4>
<table class="t"><tr><th>الاسم الكامل</th><td>${esc(p.name)}</td><th>صلة القرابة</th><td>${esc(RELATION_AR[p.relation] || '')}</td></tr>
<tr><th>رقم الهوية</th><td>${ltr(p.nationalId)}</td><th>الجوال</th><td>${ltr(p.phone)}${p.altPhone ? ` · ${ltr(p.altPhone)}` : ''}</td></tr>
<tr><th>وقت التواصل المناسب</th><td colspan="3">${esc(CONTACT_AR[f.contactTime] || '')}</td></tr></table></div>
<div class="sec"><h4>ثانياً: الطلاب المطلوب سحب ملفاتهم</h4>
<table class="t list"><tr><th>#</th><th>اسم الطالب/ة</th><th>رقم الهوية</th><th>الصف / الشعبة</th><th>المنهج</th><th>رقم الطلب</th></tr>
${students.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td>${ltr(s.id)}</td><td>${esc([s.gradeName, s.className].filter(Boolean).join(' / '))}</td><td>${esc(SECTION_AR[s.section] || '—')}</td><td>${ltr(s.code || '')}</td></tr>`).join('')}
</table></div>
<div class="sec"><h4>ثالثاً: بيانات السحب</h4>
<table class="t"><tr><th>سبب السحب</th><td colspan="3"><div class="reasons">${[...W_REASON_KEYS, ...(reasons.has('HEALTH') ? ['HEALTH'] : [])].map((k) => `<span>${box(reasons.has(k))}${esc(W_REASON_AR[k])}</span>`).join('')}</div></td></tr>
<tr><th>توضيح السبب</th><td colspan="3">${esc(f.reasonNote || '—')}</td></tr>
${f.destination ? `<tr><th>الوجهة</th><td colspan="3">${esc(f.destination)}</td></tr>` : ''}<tr><th>المدرسة المنتقل إليها</th><td colspan="3">${esc(f.newSchool || '—')}</td></tr>
<tr><th>التاريخ المتوقع للسحب</th><td colspan="3">${ltr(isoDay(f.expectedDate))}</td></tr></table></div>
<div class="sec"><h4>رابعاً: إقرار ولي الأمر</h4>
<div class="decl"><ol>${W_ACK_TEXTS.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>
<div class="sigrow"><div><small>اسم ولي الأمر</small>${esc(p.name)}</div>
<div><small>التوقيع</small>${f.signatureUrl ? `<img class="sigimg" src="${esc(f.signatureUrl)}" alt="">` : ''}</div>
<div><small>التاريخ والوقت</small>${ltr(dateAr(f.signedAt || f.createdAt, true))}</div></div></div>
<div class="office"><div class="sec" style="margin:0"><h4>خامساً: لاستخدام المدرسة</h4>
<table class="t"><tr><th>أُسند إلى</th><td colspan="3">${o.assignedToNames?.length ? `<span class="filled">${esc(o.assignedToNames.join('، '))}</span>` : 'مدير المدرسة · المختص الأكاديمي (الفرع)'}</td></tr>
<tr><th>التواصل / المقابلة</th><td colspan="3">${box((o.contacts || []).some((c) => c.type !== 'MEETING'))}اتصال هاتفي &nbsp; ${box(!!o.meeting || (o.contacts || []).some((c) => c.type === 'MEETING'))}مقابلة بتاريخ ${o.meeting?.at ? `<span class="filled">${ltr(dateAr(o.meeting.at, true))}</span>` : dots()}</td></tr></table>
<div class="lines">نتيجة التواصل أو المقابلة: ${contactLines.length ? `<span class="filled">${contactLines.join('<br>')}</span>` : `${dots(420)}<br>${dots(640)}`}</div>
<table class="t"><tr><th>القرار</th><td colspan="3">${['APPROVE', 'THINK', 'EXEC', 'RETAIN'].map((k) => `${box(o.decision?.type === k)}${esc(DECISION_AR[k])}${k === 'THINK' ? ` ${o.decision?.type === 'THINK' && o.decision.followUpAt ? `(${ltr(dateAr(o.decision.followUpAt, true))})` : ''}` : ''}`).join(' &nbsp; ')}
${o.decision?.note || o.decision?.requests ? `<div class="filled" style="margin-top:3px">${esc(o.decision.requests || o.decision.note)}</div>` : ''}
${o.exec ? `<div class="filled" style="margin-top:3px">قرار الرئيس التنفيذي: ${esc(o.exec.note)} (${esc(o.exec.byName || '')} ${ltr(dateAr(o.exec.at))})</div>` : ''}</td></tr>
${o.signoff ? `<tr><th>تعليق ما بعد التواصل</th><td colspan="3" class="filled">${esc(o.signoff.comment)}</td></tr>` : ''}
<tr><th>المسؤول</th><td>${o.decision?.byName ? `<span class="filled">${esc(o.decision.byName)}</span>` : dots()}</td><th>التاريخ</th><td>${o.decision?.at ? ltr(dateAr(o.decision.at)) : dots()}</td></tr>
</table>
<div class="sec" style="margin:0"><div style="background:#e2e8f0;padding:3px 10px;font-size:9.5pt;font-weight:700">اعتماد قرار السحب — لا يُعتمد إلا بعد توقيع المديرين بخط اليد وبعد التواصل مع ولي الأمر</div></div>
<div class="sig2"><div><small>المدير الإداري${o.signoff?.admin?.name ? `: <span class="filled">${esc(o.signoff.admin.name)}</span>` : ''}</small>${o.signoff?.admin?.signatureUrl ? `<img class="sigimg" src="${esc(o.signoff.admin.signatureUrl)}" alt="">` : ''}</div>
<div><small>المدير الأكاديمي${o.signoff?.academic?.name ? `: <span class="filled">${esc(o.signoff.academic.name)}</span>` : ''}</small>${o.signoff?.academic?.signatureUrl ? `<img class="sigimg" src="${esc(o.signoff.academic.signatureUrl)}" alt="">` : ''}</div></div>
<table class="t" style="border-top:0"><tr><th>اعتماد الإدارة العليا</th><td colspan="3">${o.exec?.decision === 'APPROVE' ? `<span class="filled">تم الاعتماد — ${esc(o.exec.byName || '')} (${ltr(dateAr(o.exec.at))})${o.exec.note ? ` — ${esc(o.exec.note)}` : ''}</span>` : `${dots(420)}`}</td></tr>
<tr><th>إقرار استلام الملف</th><td colspan="3">${o.handover
    ? `استلمتُ ملف الطالب/ة كاملاً: <span class="filled">${esc(o.handover.receiverName)}</span> بتاريخ ${ltr(dateAr(o.handover.at, true))} ${o.handover.signature?.fileUrl ? `<img class="sigimg" style="height:34px;vertical-align:middle" src="${esc(o.handover.signature.fileUrl)}" alt="">` : ''} &nbsp; ${box(true)}خطاب القبول من المدرسة الجديدة`
    : `استلمتُ ملف الطالب/ة كاملاً بتاريخ ${dots()} &nbsp; التوقيع ${dots()} &nbsp; ${box(false)}خطاب القبول من المدرسة الجديدة مرفق`}</td></tr></table>
</div></div>
<div class="note-box"><b>ملحوظة:</b> ${esc(W_NOTE)}</div>
<div class="foot"><span>${esc(f.schoolName || 'مدارس المكتشف العالمية')} — نظام علاقات العملاء</span><span>${esc(f.code || '')}</span></div>
</div><script>window.onload = () => setTimeout(() => window.print(), 300)</script></body></html>`;
}

// For the CEO: the request, what the parent asked for and the contacts so far.
export function execMemoHtml(r, { logoUrl } = {}) {
  const f = { code: r.code, createdAt: r.createdAt, branchName: r.branchName, source: 'LINK' };
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(r.code)}</title><style>${CSS} .big { font-size: 11pt; line-height: 1.9; padding: 8px 10px; border: 1px solid #94a3b8; border-top: 0; white-space: pre-wrap }</style></head><body><div class="paper">
${header(f, logoUrl, 'طلب قرار الرئيس التنفيذي — طلب سحب ملف طالب', 'مرفوع من المسؤول عن الطلب بعد التواصل مع ولي الأمر')}
<div class="sec"><h4>الطالب/ة وولي الأمر</h4><table class="t">
<tr><th>الطالب/ة</th><td>${esc(r.student.name)} — ${esc([r.student.gradeName, r.student.className].filter(Boolean).join(' / '))}</td><th>الفرع</th><td>${esc(r.branchName)}</td></tr>
<tr><th>ولي الأمر</th><td>${esc(r.parent.name)} (${esc(RELATION_AR[r.parent.relation] || '')})</td><th>الجوال</th><td>${ltr(r.parent.phone)}</td></tr>
<tr><th>سبب السحب</th><td colspan="3">${esc((r.reasons || []).map((k) => W_REASON_AR[k]).join('، '))}${r.reasonNote ? ` — ${esc(r.reasonNote)}` : ''}</td></tr>
${r.destination ? `<tr><th>الوجهة</th><td colspan="3">${esc(r.destination)}</td></tr>` : ''}<tr><th>المدرسة المنتقل إليها</th><td colspan="3">${esc(r.newSchool || '—')}</td></tr>
${r.inquiry ? `<tr><th>المدرسة السابقة قبل المكتشف</th><td>${esc(r.inquiry.prevSchool)}</td><th>سنة الالتحاق بالمكتشف</th><td>${esc(r.inquiry.joinYear)}</td></tr>` : ''}</table></div>
<div class="sec"><h4>نتيجة التواصل مع ولي الأمر</h4><div class="big">${(r.contacts || []).map((c) => `${c.type === 'MEETING' ? 'مقابلة' : 'اتصال'} ${dateAr(c.at, true)} — ${esc(c.byName)}: ${esc(c.result)}`).join('\n') || '—'}</div></div>
<div class="sec"><h4>طلبات ولي الأمر التي تحتاج قرار الرئيس التنفيذي</h4><div class="big">${esc(r.decision?.requests || '')}</div></div>
${r.signoff ? `<div class="sec"><h4>تعليق ما بعد التواصل وتوقيع المديرين</h4><div class="big">${esc(r.signoff.comment)}</div>
<div class="sig2"><div><small>المدير الإداري: <span class="filled">${esc(r.signoff.admin?.name)}</span></small>${r.signoff.admin?.signatureUrl ? `<img class="sigimg" src="${esc(r.signoff.admin.signatureUrl)}" alt="">` : ''}</div>
<div><small>المدير الأكاديمي: <span class="filled">${esc(r.signoff.academic?.name)}</span></small>${r.signoff.academic?.signatureUrl ? `<img class="sigimg" src="${esc(r.signoff.academic.signatureUrl)}" alt="">` : ''}</div></div></div>` : ''}
<div class="sec"><h4>رافع الطلب</h4><table class="t"><tr><th>الاسم</th><td>${esc(r.decision?.byName || '')}</td><th>التاريخ</th><td>${ltr(dateAr(r.decision?.at, true))}</td></tr></table></div>
<div class="office"><div class="sec" style="margin:0"><h4>قرار الرئيس التنفيذي</h4>
<table class="t"><tr><th>القرار</th><td colspan="3">${box(false)}الموافقة على طلبات ولي الأمر (استمرار الطالب/ة) &nbsp; ${box(false)}اعتماد السحب &nbsp; ${box(false)}أخرى ${dots(160)}</td></tr></table>
<div class="lines">ملاحظات: ${dots(520)}<br>${dots(640)}</div>
<table class="t"><tr><th>التوقيع</th><td>${dots()}</td><th>التاريخ</th><td>${dots()}</td></tr></table></div></div>
<div class="note-box"><b>ملحوظة:</b> ${esc(W_NOTE)}</div>
<div class="foot"><span>مدارس المكتشف العالمية — نظام علاقات العملاء</span><span>${esc(r.code)}</span></div>
</div><script>window.onload = () => setTimeout(() => window.print(), 300)</script></body></html>`;
}

export function openPrint(html) {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  return true;
}

// Fictitious data for the example PDF.
export const EXAMPLE_FORM = {
  code: 'WD-2026-10001', createdAt: Date.UTC(2026, 11, 1, 7, 14), branchName: 'فرع النموذج', academicYear: '2026/2027', source: 'LINK',
  parent: { name: 'اسم ولي الأمر الرباعي', relation: 'FATHER', nationalId: '1000000000', phone: '0500000000', altPhone: '' },
  students: [
    { code: 'WD-2026-10001', name: 'اسم الطالب الأول', id: '1000000001', gradeName: 'Grade 4', className: 'A', section: 'AMERICAN' },
    { code: 'WD-2026-10002', name: 'اسم الطالبة الثانية', id: '1000000002', gradeName: 'Grade 2', className: 'B', section: 'AMERICAN' },
  ],
  reasons: ['RELOCATION'], reasonNote: 'انتقال عمل ولي الأمر إلى مدينة أخرى.', newSchool: 'اسم المدرسة الجديدة — المدينة',
  expectedDate: '2026-12-15', contactTime: 'EVENING', signatureUrl: `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40"><path d="M6 30 C 20 6, 30 6, 34 26 S 52 34, 60 14 S 78 8, 84 24 S 104 32, 118 12 S 140 20, 154 18" fill="none" stroke="#1f3c64" stroke-width="2"/></svg>')}`, signedAt: Date.UTC(2026, 11, 1, 7, 14),
};
