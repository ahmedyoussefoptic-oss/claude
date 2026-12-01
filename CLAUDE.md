# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# MIS-CRM — نظام علاقات العملاء لمدارس المكتشف العالمية

- الموقع: https://mis-complaints.web.app و https://mis-crm.web.app (نفس الإعداد، `hosting` مصفوفة موقعين في firebase.json)
- الرد على المستخدم بالعربية، باختصار. المستخدم هو مالك النظام (ADMIN, isOwner).

## التقنيات
- الواجهة: Vite + React 19 + Tailwind 4 + i18next. النصوص في `src/i18n/locales/ar.json` و `en.json` (أضف المفتاح في الملفين؛ JSON بمسافتين، `ensure_ascii=False`، سطر أخير فارغ).
- الخلفية: Firebase Functions v2 (`onCall` / `onSchedule`) في `functions/`. `index.js` كبير جداً — ابحث بـ grep ولا تقرأه كاملاً. وحدات منفصلة بنمط factory: `meetings.js`, `surveys.js`, `support.js`, `maintenance.js`, `procurement.js`, `withdrawals.js` (تُستدعى من index.js بتمرير db وأدوات مشتركة).
- Firestore: القواعد في `firestore.rules`؛ مجموعات الوحدات (مثل `supportCycles`, `supportLinks`) مستثناة من القاعدة العامة ولا تُقرأ إلا عبر الدوال.
- واتساب عبر قوالب Taqnyat (`taqnyatSend`, 5 متغيرات + زر فرع).
- الطباعة / PDF: `printPage({title, subtitle, school, body, css, landscape, dir, lang})`.
- الصلاحيات: `canSeeModule` / `moduleDefault` في `src/utils/scope.js` + `modules` و `perms` لكل مستخدم (صفحة المستخدمين).

## البنية (ما يحتاج قراءة أكثر من ملف لفهمه)
- **وحدة جديدة في الخادم**: ملف factory في `functions/` يُربط في index.js بـ `Object.assign(exports, require("./x")({ db, Timestamp, ..., WA_SECRETS }))`. أضف مجموعاتها إلى قائمة الاستثناء في `firestore.rules`. الواجهة تستدعيها عبر مساعد `httpsCallable` خاص بها (`callSupport`, `callW`، إلخ) في `src/config/<module>.js`.
- **الصفحات العامة لأولياء الأمور** (`/leave`, `/withdraw`, `/support/:token`...) خارج `ProtectedRoute` في `src/App.jsx`. التحقق يكون برقم هوية الطالب (و/أو آخر 4 أرقام من الجوال: `verifyStudentParent`)، مع حدّ للمحاولات في مجموعة `*Verify`.
- **سجل الطلاب**: مجموعة `students/{رقم الهوية}`. استيراد ملف المدرسة (`src/utils/students.js`) يدمج الحقول بـ merge ويعيد `active`، لذلك تُحفظ أي حالة خاصة في حقل مستقل (مثل `withdrawn`).
- **الإشعارات**: `notifyUsers(ids, {title, body, complaintId, type})` على الخادم. لكل `type` مسار في `NotificationBell.jsx` يُفتح بـ `?openId=<id>`.
- **قالب واتساب جديد**:
  - أضفه في `TEMPLATE_KEYS` و `SUGGESTED` و `VAR_HINT` في `WhatsAppApiSettings.jsx`.
  - أضف قيمته الافتراضية في `useWhatsAppApi.js`، واسمه في `waApi.templateNames` في ملفي الترجمة.
  - يقرأه الخادم من `settings/whatsappApi.templates`، مع الرجوع إلى `supportNotice` / `meetingNotice` إن لم يُحدد.
- **القائمة والمسارات**:
  - المجموعات في `NAV_GROUPS` في `AppLayout.jsx`. كل ما يبدأ بـ `/platform` يقع في مجموعة المنصة.
  - حراسة المسارات بدوال `canSee*` من `src/config/adminPermissions.js` أو ملف الوحدة.
  - صلاحية `perms` جديدة تُضاف في ثلاثة مواضع في `Users.jsx`: القيمة الافتراضية، والتحميل، ومربع الاختيار.
- **أرقام الهواتف**: كل رقم معروض يمر عبر `src/components/common/PhoneLink.jsx` (الرقم + زر اتصال `tel:+966…`).
- **وقت الدوام (SLA)**: نسختان متطابقتان يجب تعديلهما معاً: `src/utils/businessTime.js` و `functions/businessTime.js`.

## الأوامر
- البناء: `npm run build` — الفحص: `npm run lint` (oxlint، وفيه تحذيرات قديمة كثيرة؛ قارن قبل التعديل وبعده). لا توجد اختبارات آلية.
- فحص صياغة دالة: `node --check functions/<file>.js`
- النشر يقوم به المستخدم بنفسه. اكتب له الأمر فقط، بالصيغة:
  `npx firebase-tools deploy --only hosting,functions:<name>,...` (أمر `firebase` غير مثبت).
  انشر الدوال المتغيرة بالاسم لا كل الدوال (أكثر من 100 دالة → أخطاء 429 وفشل تفعيل الصفحات). أضف `firestore:rules` إذا تغيّرت القواعد.

## الاختبار بقاعدة وهمية
- البيئات التجريبية في `survey-design-preview/harnessN/` (خارج git). كل واحدة فيها:
  - `vite.config.js` يستبدل `firebase/*` و `config/firebase` و `useAuthStore` و `useOrgData` بملفات stub.
  - `backend.cjs` يشغّل وحدة الخادم الحقيقية على Firestore في الذاكرة ببيانات وهمية (`harness7` لطلبات السحب، و `harness5` للبرامج المدرسية).
- لتشغيل بيئة: أضف إعدادها مؤقتاً إلى `.claude/launch.json`، ثم أعِد الملف كما كان قبل الالتزام.

## Git
- الفرع الحالي `feature/trip-consent-v2`. بعد الالتزام: `git push -q origin HEAD:main && git branch -f main HEAD`
- رسالة الالتزام بالإنجليزية تصف الميزة، وتنتهي بـ `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- `survey-design-preview/` مستثنى من git (ملفات مقترحات ومعاينات).

## قواعد ثابتة
- لا تكتب في Firestore الإنتاج، ولا ترسل رسائل لأولياء أمور حقيقيين، ولا تنفّذ إجراءات حقيقية كتجربة.
- لا تُدخل كلمات مرور أو مفاتيح API أو أسرار (إعدادات بيفاتيل / Teams / كلمة الإعدادات يُدخلها المالك فقط)، ولا تطبعها.
- أخفِ أرقام الهويات والجوالات في التقارير والعروض. البيانات التجريبية فقط في العروض.
- ما هو للمالك فقط يبقى للمالك فقط.
- الاختبار: للتعديلات الصغيرة يكفي `npm run build` و `node --check`؛ الاختبار في المتصفح أو بقاعدة بيانات وهمية للميزات الكبيرة فقط أو عند الطلب.
- النصوص التي فيها أوقات داخل نص عربي: اعزلها بـ `<span dir="ltr">` (أو U+2066/U+2069 في نصوص الخادم).
- الميزات التي تحتاج موافقة المالك على الشكل (نماذج رسمية...): اعرض معاينة في `survey-design-preview/` قبل التنفيذ.
