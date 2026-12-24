import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { Loader2, Printer } from 'lucide-react';
import { functions } from '../config/firebase';
import logo from '../assets/logo.png';

// «تقرير جودة الاستجابة لملاحظات أولياء الأمور» (functions/qualityReport.js),
// opened from the Thursday WhatsApp link. An official Arabic document laid
// out like the owner's sample report; the browser's print makes the PDF.

const NAVY = '#0b2a5b';
const V = {
  SOLVED: { t: 'حُلّت', c: 'bg-emerald-600 text-white', bar: '#2e9e5b' },
  PARTIAL: { t: 'حل جزئي', c: 'bg-amber-400 text-amber-950', bar: '#f2b33d' },
  NOT: { t: 'لم تُحل', c: 'bg-orange-500 text-white', bar: '#e8743b' },
  NONE: { t: 'بلا رد', c: 'bg-rose-700 text-white', bar: '#c0392b' },
};
const LEGEND = { SOLVED: 'حلّت المشكلة', PARTIAL: 'حل جزئي', NOT: 'لم تُحل', NONE: 'بلا رد' };
const PRIORITY = { URGENT: ['عاجل', 'bg-rose-600 text-white'], HIGH: ['عالية', 'bg-orange-500 text-white'], MEDIUM: ['متوسطة', 'bg-amber-400 text-amber-950'] };
const REOPEN = { ADDRESSED: 'عولجت', NOT_ADDRESSED: 'لم يُعالج', UNCLEAR: 'غير واضح', NA: '—' };
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const dt = (day) => new Date(`${day}T12:00:00Z`);
const dayAr = (day) => (day ? `${DAYS[dt(day).getUTCDay()]} ${dt(day).getUTCDate()} ${MONTHS[dt(day).getUTCMonth()]}` : '');
const dmy = (day) => (day ? `${dt(day).getUTCDate()}/${dt(day).getUTCMonth() + 1}/${dt(day).getUTCFullYear()}` : '');
const L = ({ children }) => <span dir="ltr" className="whitespace-nowrap">{children}</span>;
const P = (n) => <L>{n == null ? '—' : `${n}%`}</L>;

function Pill({ v }) {
  const x = V[v];
  return x ? <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] whitespace-nowrap ${x.c}`}>{x.t}</span> : null;
}

// ▲/▼ against last week; green when it moved the right way.
function Delta({ cur, prev, better = 'up', unit = '' }) {
  if (cur == null || prev == null) return <span className="text-slate-400">—</span>;
  const d = cur - prev;
  if (!d) return <span className="text-slate-500">=</span>;
  const good = better === 'up' ? d > 0 : d < 0;
  return <span className={`font-semibold whitespace-nowrap ${good ? 'text-emerald-600' : 'text-rose-600'}`}>{d > 0 ? '▲' : '▼'} <L>{Math.abs(d)}</L>{unit}</span>;
}

function Tile({ value, label, tone = 'navy', delta, solid }) {
  const border = { navy: NAVY, green: '#2e9e5b', red: '#d63031', gray: '#64748b' }[tone];
  const color = { navy: NAVY, green: '#2e9e5b', red: '#d63031', gray: '#475569' }[tone];
  return (
    <div className={`rounded-lg border border-slate-200 p-3 text-center break-inside-avoid ${solid ? 'text-white' : 'bg-white'}`} style={{ borderTop: `4px solid ${border}`, ...(solid ? { background: NAVY } : {}) }}>
      <p className="text-2xl font-extrabold" style={{ color: solid ? '#fff' : color }}>{value}</p>
      <p className={`text-[11px] leading-snug mt-1 ${solid ? 'text-slate-200' : 'text-slate-600'}`}>{label}</p>
      {delta && <p className="text-[11px] mt-0.5">{delta}</p>}
    </div>
  );
}

function Section({ n, title, children }) {
  return (
    <section className="mt-8 break-inside-avoid-page">
      <h2 className="text-xl font-extrabold mb-3 flex items-center gap-2" style={{ color: NAVY }}><span className="inline-block w-1.5 h-6 bg-rose-600 rounded" />{n}. {title}</h2>
      {children}
    </section>
  );
}
const Sub = ({ children }) => <h3 className="font-bold mt-4 mb-2" style={{ color: NAVY }}>{children}</h3>;
const Note = ({ children }) => <div className="mt-3 border-s-4 border-amber-400 bg-amber-50 p-3 text-sm text-slate-700 rounded">{children}</div>;

function Bars({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div className="space-y-1">
      {rows.map((r) => (
        <div key={r.k} className="grid grid-cols-[minmax(7rem,11rem)_1fr_2rem_2.5rem] items-center gap-2 text-sm">
          <span className="text-slate-700 truncate" title={r.k}>{r.k}</span>
          <span className="h-3 rounded bg-slate-100"><span className="block h-3 rounded" style={{ width: `${Math.max(2, (r.n / max) * 100)}%`, background: '#5b6f8f' }} /></span>
          <span className="font-bold text-slate-800 text-end">{r.n}</span>
          <span className="text-xs text-slate-500">{P(r.pct)}</span>
        </div>
      ))}
    </div>
  );
}

function Stack({ c }) {
  const n = Object.values(c).reduce((s, x) => s + x, 0);
  if (!n) return <p className="text-sm text-slate-400">لا توجد سجلات.</p>;
  return (
    <div>
      <div className="flex h-6 rounded overflow-hidden text-[11px] text-white font-bold" dir="ltr">
        {['NONE', 'NOT', 'PARTIAL', 'SOLVED'].filter((k) => c[k]).map((k) => <span key={k} className="flex items-center justify-center" style={{ width: `${(c[k] / n) * 100}%`, background: V[k].bar }}>{Math.round((c[k] / n) * 100)}%</span>)}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs text-slate-600">
        {['SOLVED', 'PARTIAL', 'NOT', 'NONE'].map((k) => <span key={k} className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full" style={{ background: V[k].bar }} />{LEGEND[k]}: {c[k]} ({P(Math.round((c[k] / n) * 100))})</span>)}
      </div>
    </div>
  );
}

function Table({ head, rows, empty = 'لا توجد سجلات.' }) {
  if (!rows.length) return <p className="text-sm text-slate-400">{empty}</p>;
  return (
    <table className="w-full text-sm border-collapse">
      <thead><tr>{head.map((h) => <th key={h} className="text-start text-white font-semibold px-2 py-2" style={{ background: NAVY }}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((cells, i) => <tr key={i} className="border-b border-slate-200 align-top break-inside-avoid">{cells.map((x, j) => <td key={j} className="px-2 py-1.5">{x}</td>)}</tr>)}</tbody>
    </table>
  );
}

const Num = ({ v }) => <L><span className="text-xs">{v}</span></L>;
const Subj = ({ r }) => (
  <div>
    {r.subject}
    {r.repeat && <p className="text-[11px] text-orange-600">⟲ مشكلة مكررة — {r.repeat.sameText ? 'النص نفسه' : 'للطالب نفسه'} {r.repeat.others.length} تذكرة أخرى: <L>{r.repeat.others.slice(0, 3).join('، ')}</L></p>}
  </div>
);
const recRows = (rows) => rows.map((r) => [<Num v={r.number} />, r.student, <L>{r.cls || '—'}</L>, <Subj r={r} />, <Pill v={r.verdict} />, <span className="text-xs text-slate-600">{r.reason}</span>, r.solver || '—']);
const REC_HEAD = ['الرقم', 'الطالب', 'الفصل', 'الموضوع', 'التقييم', 'سبب التقييم', 'القائم بالحل'];

function BranchView({ r, pre = '' }) {
  const sn = (k) => (pre ? `${pre}.${k}` : k);
  const h = r.headline;
  const p = r.prev || {};
  const s = r.survey;
  const cmp = [
    ['مؤشر جودة الحل', h.index, p.index, 'up', ' نقطة'], ['عدد السجلات', h.n, p.n, 'down', ''],
    ['الحل المعلن في النظام %', h.declaredPct, p.declaredPct, 'up', ' نقطة'], ['الحل الفعلي %', h.actualPct, p.actualPct, 'up', ' نقطة'],
    ['ردود وعدية أو شكلية %', h.notPct, p.notPct, 'down', ' نقطة'], ['بلا رد %', h.nonePct, p.nonePct, 'down', ' نقطة'],
    ['ملاحظات مالية (مغلقة ومحلولة)', h.finance, p.finance, 'down', ''], ['الحل الفعلي للدعم الفني %', h.techActualPct, p.techActualPct, 'up', ' نقطة'],
    ['زيارات تمت مقابلتها %', h.visitsPct, p.visitsPct, 'up', ' نقطة'], ['استجابة الاستبيان %', h.surveyPct, p.surveyPct, 'up', ' نقطة'],
    ['ملاحظات معاد فتحها', h.reopened, p.reopened, 'down', ''],
  ];
  const f = r.followUp;
  const re = r.reopened;
  return (
    <>
      <Section n={sn(1)} title="الخلاصة التنفيذية">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
          <Tile solid value={h.index ?? '—'} label="مؤشر جودة الحل (من 100)" delta={<Delta cur={h.index} prev={p.index} unit=" نقطة" />} />
          <Tile value={h.n} label={`إجمالي السجلات (${h.notes} ملاحظة و${h.tickets} بلاغاً تقنياً)`} delta={<Delta cur={h.n} prev={p.n} better="down" />} />
          <Tile value={P(h.declaredPct)} label="نسبة الحل المعلنة في النظام" delta={<Delta cur={h.declaredPct} prev={p.declaredPct} unit=" نقطة" />} />
          <Tile tone="green" value={P(h.actualPct)} label={`ردود حلّت المشكلة فعلاً (${r.counts.SOLVED})`} delta={<Delta cur={h.actualPct} prev={p.actualPct} unit=" نقطة" />} />
          <Tile tone="red" value={P(r.closedNotFullPct)} label={`مغلقة دون حل كامل (${h.closedNotFull})`} />
          <Tile tone="red" value={P(h.nonePct)} label={`بلا رد (${r.counts.NONE})، منها ${r.noReplyOld} مضى عليها يوم أو أكثر`} delta={<Delta cur={h.nonePct} prev={p.nonePct} better="down" unit=" نقطة" />} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 mt-2">
          <Tile tone="gray" value={h.finance} label={`ملاحظات مالية — مغلقة ومحلولة (${r.finance.pct}%)`} />
          <Tile tone="gray" value={P(h.techActualPct)} label={`الحل الفعلي للدعم الفني (${r.tech.n})`} />
          <Tile tone="gray" value={P(h.visitsPct)} label={`زيارات تمت مقابلتها (${r.visits.met} من ${r.visits.n})`} />
          <Tile tone="gray" value={P(h.surveyPct)} label={`استجابة الاستبيان (${s.n} من ${s.of})${s.avg ? ` · رضا ${s.avg}/5` : ''}`} />
          <Tile tone="gray" value={P(h.lostPct)} label={`مفقودات سُلّمت (${r.lost.returned} من ${r.lost.n})`} />
        </div>
        {h.n > 0 && (
          <Note>
            حالة الإغلاق في النظام {h.declaredPct - h.actualPct > 10 ? 'لا تعكس' : 'تقارب'} جودة الحل: {P(h.declaredPct)} من السجلات بحالة «تم الحل/مغلق»، بينما حلّ الرد المشكلة فعلاً في {P(h.actualPct)}{r.closedNotFullPct ? <>؛ و{P(r.closedNotFullPct)} من السجلات المغلقة أُغلقت بردود جزئية أو وعدية</> : ''}.
            {r.fastReplies.n > 0 && <> وسرعة الرد لا تضمن الحل: من الردود التي صدرت في أقل من ساعة ({r.fastReplies.n})، {P(r.fastReplies.solvedPct)} فقط حلّت المشكلة و{P(r.fastReplies.promisePct)} كانت وعداً أو إفادة شكلية.</>}
          </Note>
        )}
      </Section>

      <Section n={sn(2)} title="المقارنة بالأسبوع السابق">
        <p className="text-sm text-slate-600 mb-2">مقارنة بالأسبوع السابق ({dayAr(r.prevFrom)} – {dayAr(r.prevTo)})، بنفس معايير التقييم. ▲/▼ باللون الأخضر تحسّن وبالأحمر تراجع.{p.recomputed ? ' أرقام الأسبوع السابق محسوبة الآن من سجلاته.' : ''}</p>
        <Table head={['المؤشر', 'هذا الأسبوع', 'الأسبوع السابق', 'التغير']} rows={cmp.map(([k, a, b, better, unit]) => [k, a ?? '—', b ?? '—', <Delta cur={a} prev={b} better={better} unit={unit} />])} />
      </Section>

      <Section n={sn(3)} title="متابعة الأسبوع السابق">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <Tile value={f.n} label="سجلات الأسبوع السابق" />
          <Tile tone="red" value={P(f.n ? Math.round((f.notSolved / f.n) * 100) : 0)} label={`ما زالت بلا حل فعلي (${f.notSolved})`} />
          <Tile tone="red" value={P(f.n ? Math.round((f.none / f.n) * 100) : 0)} label={`ما زالت بلا رد (${f.none})`} />
          <Tile tone="green" value={P(f.n ? Math.round((f.solved / f.n) * 100) : 0)} label="حُلّت فعلاً حتى الآن" />
        </div>
        <Sub>متأخرات الأسبوع السابق التي ما زالت مفتوحة أو وعدية: {f.backlog}</Sub>
        <Table head={['الرقم', 'الطالب', 'الموضوع', 'عمر التذكرة', 'التقييم']} rows={f.rows.map((x) => [<Num v={x.number} />, x.student, x.subject, `${x.age} يوماً`, <Pill v={x.verdict} />])} empty="لا توجد متأخرات." />
        {f.more > 0 && <p className="text-sm text-slate-600 mt-1">و{f.more} سجلاً آخر في النظام.</p>}
      </Section>

      <Section n={sn(4)} title="مخاطر التصعيد">
        <div className="grid grid-cols-3 gap-2">
          <Tile tone="red" value={r.risks.n} label="ملاحظات بمخاطر تصعيد" />
          <Tile tone="red" value={P(r.risks.pct)} label="من سجلات الفرع" />
          <Tile tone="red" value={P(r.risks.multiPct)} label="بأكثر من مؤشر خطر" />
        </div>
        <div className="mt-3"><Table head={['الرقم', 'الطالب', 'الموضوع', 'مؤشرات الخطر', 'التقييم']} rows={r.risks.rows.map((x) => [<Num v={x.number} />, x.student, <Subj r={x} />, <ul className="text-xs space-y-0.5">{x.why.map((w) => <li key={w}>{w}</li>)}</ul>, <Pill v={x.verdict} />])} empty="لا توجد مخاطر تصعيد هذا الأسبوع." /></div>
      </Section>

      <Section n={sn(5)} title="الأعداد والتوزيع">
        <div className="grid md:grid-cols-2 gap-6">
          <div><Sub>حسب التصنيف الرئيسي</Sub><Bars rows={r.dist.cats} /></div>
          <div><Sub>حسب التصنيف الفرعي (الأعلى 8)</Sub><Bars rows={r.dist.subs} /></div>
        </div>
        <Sub>حسب يوم الإنشاء</Sub><Bars rows={r.dist.days} />
      </Section>

      <Section n={sn(6)} title="تحليل الردود: هل حلّت المشكلة؟">
        <Stack c={r.counts} />
        <p className="text-xs text-slate-600 mt-2">معيار التقييم: «حلّت المشكلة» إذا أجاب الرد أو نفّذ المطلوب (مثل تأكيد تسجيل عذر، أو خطوات واضحة)؛ «حل جزئي» إذا فسّر السبب أو أحال دون خطوة أو نتيجة؛ «لم تُحل» إذا اقتصر على وعد أو إفادة شكلية مثل «سيتم التواصل» أو «تم التواصل»؛ «بلا رد» إذا لم يُسجَّل رد حل.</p>
        <div className="mt-3"><Table head={['التصنيف', 'العدد', 'حلّت', 'جزئي', 'لم تُحل', 'بلا رد', 'الحل الفعلي']} rows={r.catRows.map((x) => [x.cat, <L>{x.n} ({x.pct}%)</L>, x.SOLVED, x.PARTIAL, x.NOT, x.NONE, <b>{P(x.actualPct)}</b>])} /></div>
        {(r.strong.length > 0 || r.weak.length > 0) && <p className="text-sm text-slate-700 mt-2">الأقوى أداءً: {r.strong.map((x) => <span key={x.cat}>{x.cat} ({P(x.pct)}) </span>)}{r.weak.length > 0 && <>؛ والأضعف: {r.weak.map((x) => <span key={x.cat}>{x.cat} ({P(x.pct)}) </span>)}</>}.</p>}
        <Sub>الملاحظات العامة (عدا المالية والدعم الفني): {r.general.n} ({P(r.general.pctOfAll)})</Sub>
        <Stack c={{ SOLVED: r.general.SOLVED, PARTIAL: r.general.PARTIAL, NOT: r.general.NOT, NONE: r.general.NONE }} />
        <Sub>السجلات التي تحتاج استكمال رد: {r.needReply.n} ({P(r.needReply.pct)})</Sub>
        <Table head={REC_HEAD} rows={recRows(r.needReply.rows)} empty="كل الملاحظات العامة حُلّت فعلاً." />
      </Section>

      <Section n={sn(7)} title="الملاحظات المعاد فتحها">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
          <Tile value={re.n} label="ملاحظات أعاد ولي الأمر فتحها" />
          <Tile tone="red" value={P(re.ofClosedPct)} label={`من الملاحظات المغلقة (${re.closed})`} />
          <Tile tone="red" value={P(re.origWeakPct)} label={`ردها الأصلي جزئي أو وعدي (${re.origWeak})`} />
          <Tile tone="red" value={P(re.notAddressedPct)} label={`لم يُعالج سبب إعادة الفتح (${re.notAddressed})`} />
          <Tile tone="green" value={P(re.okPct)} label="عولجت أو غير واضحة" />
        </div>
        {re.n > 0 && (
          <>
            <Sub>تقييم الرد الأصلي للملاحظات المعاد فتحها</Sub><Stack c={re.counts} />
            <Sub>حسب التصنيف</Sub><Bars rows={re.cats} />
            <Sub>تفاصيل الملاحظات المعاد فتحها</Sub>
            <Table head={['الرقم', 'الطالب', 'الموضوع', 'الرد الأصلي', 'سبب ولي الأمر', 'التحليل', 'المطلوب']} rows={re.rows.map((x) => [<Num v={x.number} />, x.student, x.subject, <div><Pill v={x.verdict} /><p className="text-xs text-slate-500 mt-1">{x.reply}</p></div>, <span className="text-xs">{x.parent}</span>, <b className="text-xs">{REOPEN[x.reopen]}</b>, <span className="text-xs">{x.required || '—'}</span>])} />
            {re.origWeakPct > 0 && <Note>الاستنتاج: إعادة الفتح ترتبط مباشرة بالردود الوعدية والشكلية — {P(re.origWeakPct)} منها كان ردها الأصلي جزئياً أو وعدياً، و{P(re.notAddressedPct)} لم يُعالج سببها حتى الآن. إغلاق التذكرة دون نتيجة يولّد تذكرة ثانية ويرفع احتمال التصعيد خارج المدرسة.</Note>}
          </>
        )}
      </Section>

      <Section n={sn(8)} title="الملاحظات المالية">
        <Note>الملاحظات المالية لا تخضع لتقييم نص الرد (تم الحل / تم التواصل / سيتم التواصل...)، وتُعدّ جميعها <b>مغلقة ومحلولة</b>؛ لذلك تُعرض هنا بالعدد والتصنيف والموضوع فقط، وتُحسب «حلّت» في مؤشر جودة الحل.</Note>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <Tile value={r.finance.n} label={`ملاحظات مالية — ${r.finance.pct}% من سجلات الفرع`} />
          <Tile tone="green" value={P(r.finance.n ? Math.round((r.finance.closed / r.finance.n) * 100) : 0)} label={`مغلقة ومحلولة (${r.finance.closed})`} />
        </div>
        {r.finance.n > 0 && (
          <>
            <Sub>حسب التصنيف الفرعي</Sub>
            <Table head={['التصنيف الفرعي', 'العدد']} rows={r.finance.subs.map((x) => [x.k, <L>{x.n} ({x.pct}%)</L>])} />
            <Sub>قائمة الملاحظات المالية</Sub>
            <Table head={['الرقم', 'الطالب', 'الفصل', 'الموضوع', 'الحالة', 'القائم بالحل']} rows={r.finance.rows.map((x) => [<Num v={x.number} />, x.student, <L>{x.cls || '—'}</L>, x.subject, <span className={`text-[11px] px-2 py-0.5 rounded-full ${x.status === 'مفتوحة' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-600 text-white'}`}>{x.status}</span>, x.solver || '—'])} />
          </>
        )}
      </Section>

      <Section n={sn(9)} title="الدعم الفني">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
          <Tile value={r.tech.n} label={`بلاغات تقنية — ${r.tech.pct}% من سجلات الفرع`} />
          <Tile value={P(r.tech.declaredPct)} label="نسبة الحل المعلنة في النظام" />
          <Tile tone="green" value={P(r.tech.actualPct)} label={`الحل الفعلي (${r.tech.SOLVED} من ${r.tech.n})`} />
          <Tile tone="red" value={P(r.tech.notPct)} label={`ردود وعدية أو شكلية (${r.tech.NOT})`} />
          <Tile tone="red" value={P(r.tech.nonePct)} label={`بلا رد (${r.tech.NONE})`} />
        </div>
        {r.tech.n > 0 && (
          <>
            <div className="mt-3"><Stack c={{ SOLVED: r.tech.SOLVED, PARTIAL: r.tech.PARTIAL, NOT: r.tech.NOT, NONE: r.tech.NONE }} /></div>
            <Sub>حسب التصنيف الفرعي</Sub>
            <Table head={['التصنيف الفرعي', 'العدد', 'حلّت', 'جزئي', 'لم تُحل', 'بلا رد']} rows={r.tech.subs.map((x) => [x.k, <L>{x.n} ({x.pct}%)</L>, x.SOLVED, x.PARTIAL, x.NOT, x.NONE])} />
            <Sub>السجلات التي تحتاج استكمال رد: {r.tech.need.n} ({P(r.tech.need.pct)})</Sub>
            <Table head={REC_HEAD} rows={recRows(r.tech.need.rows)} empty="كل البلاغات حُلّت فعلاً." />
          </>
        )}
      </Section>

      <Section n={sn(10)} title="زيارات الفروع">
        {r.visits.n ? <p className="text-sm">سُجّلت {r.visits.n} زيارة عبر رمز الاستقبال، تمت مقابلة {r.visits.met} منها ({P(Math.round((r.visits.met / r.visits.n) * 100))}).</p> : <p className="text-sm text-slate-600">لا توجد زيارات مسجلة في هذا الفرع خلال الفترة.</p>}
      </Section>

      <Section n={sn(11)} title="استبيان رضا أولياء الأمور">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
          <Tile value={s.n} label="استبيانات مستلمة" />
          <Tile tone="red" value={P(s.ratePct)} label={`معدل الاستجابة (من ${s.of} ملاحظة محلولة)`} />
          <Tile tone="green" value={P(s.avgPct)} label={`متوسط الرضا العام (${s.avg ?? '—'}/5)`} />
          <Tile tone="red" value={s.reopened} label="أُعيد فتحها لعدم الاقتناع" />
          <Tile tone="red" value={P(s.reopenPct)} label="نسبة إعادة الفتح من المحلولة" />
        </div>
        {s.n > 0 && (
          <>
            <Sub>متوسط معايير التقييم</Sub>
            <Bars rows={s.criteria.map((x) => ({ k: x.k, n: x.v ?? 0, pct: x.v ? Math.round((x.v / 5) * 100) : 0 }))} />
            <Sub>توزيع التقييم العام</Sub>
            <div className="flex flex-wrap gap-x-4 text-sm text-slate-700">{s.stars.map((x) => <span key={x.s}>{x.s} نجوم: {x.n} ({P(s.n ? Math.round((x.n / s.n) * 100) : 0)})</span>)}</div>
            <Sub>تعليقات أولياء الأمور</Sub>
            <Table head={['الملاحظة', 'التقييم', 'التعليق']} rows={s.comments.map((x) => [<Num v={x.number} />, x.rating, x.text])} empty="لا توجد تعليقات." />
          </>
        )}
      </Section>

      <Section n={sn(12)} title="المفقودات">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <Tile value={r.lost.n} label="بلاغات المفقودات" />
          <Tile tone="green" value={P(r.lost.n ? Math.round((r.lost.returned / r.lost.n) * 100) : 0)} label={`تم التسليم (${r.lost.returned})`} />
          <Tile tone="red" value={P(r.lost.n ? Math.round((r.lost.open / r.lost.n) * 100) : 0)} label={`مفتوحة (${r.lost.open})`} />
          <Tile tone="red" value={P(r.lost.n ? Math.round((r.lost.unconfirmed / r.lost.n) * 100) : 0)} label={`لم يُؤكَّد استلامها (${r.lost.unconfirmed})`} />
        </div>
        {r.lost.n > 0 && (
          <>
            <Sub>حسب الحالة</Sub><Bars rows={r.lost.statuses} />
            <Sub>حسب التصنيف</Sub><Bars rows={r.lost.cats} />
            <Sub>بلاغات مفتوحة: {r.lost.open}</Sub>
            <Table head={['البلاغ', 'الغرض', 'الحالة', 'تاريخ البلاغ', 'عمر البلاغ']} rows={r.lost.rows.map((x) => [<Num v={x.number} />, x.item, x.status, <L>{x.date}</L>, `${x.age} أيام`])} empty="لا توجد بلاغات مفتوحة." />
          </>
        )}
      </Section>

      <Section n={sn(13)} title="الأنماط والمشكلات الأكثر تكراراً">
        {r.patterns.length ? (
          <div className="space-y-2">
            {r.patterns.map((x) => (
              <div key={x.title} className="border border-slate-200 rounded-lg p-3 break-inside-avoid">
                <div className="flex justify-between gap-2 flex-wrap">
                  <p className="font-bold" style={{ color: NAVY }}>{x.title}{x.n != null && <>: <span className="text-orange-600">{x.n} (<L>{x.pct}%</L>)</span></>}</p>
                  <span className="text-xs font-bold text-orange-600">{x.badge}</span>
                </div>
                <p className="text-sm text-slate-700 mt-1">{x.note}</p>
                {x.due && <p className="text-xs text-slate-500 mt-2 pt-2 border-t border-dashed border-slate-200">الموعد: <b style={{ color: NAVY }}>{x.due}</b></p>}
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-slate-400">لا تتكرر مشكلة بعينها هذا الأسبوع.</p>}
      </Section>

      <Section n={sn(14)} title="ردود نموذجية مقترحة">
        {r.templates.length ? (
          <>
            <p className="text-sm text-slate-600 mb-2">ردود مقترحة «تحل فعلاً» لأكثر المشكلات تكراراً هذا الأسبوع؛ تُكمل الحقول بين الأقواس قبل الإرسال.</p>
            <div className="space-y-2">
              {r.templates.map((x) => (
                <div key={x.title} className="border-s-4 border-emerald-500 bg-emerald-50/60 rounded-lg p-3 break-inside-avoid">
                  <div className="flex justify-between gap-2 flex-wrap"><p className="font-bold" style={{ color: NAVY }}>{x.title}</p><span className="text-xs font-bold text-slate-600"><L>{x.n} ({x.pct}%)</L> · لم تُحل فعلاً <L>{x.notPct}%</L></span></div>
                  <p className="text-sm text-slate-700 mt-1 whitespace-pre-line">{x.text}</p>
                </div>
              ))}
            </div>
          </>
        ) : <p className="text-sm text-slate-400">لا توجد ردود مقترحة هذا الأسبوع.</p>}
      </Section>

      <Section n={sn(15)} title="الصفوف الأكثر ذكراً">
        {r.grades.rows.length ? (
          <>
            <div className="flex items-end gap-2 h-40 border-b border-slate-300 pb-1" dir="ltr">
              {r.grades.rows.map((g) => {
                const max = Math.max(...r.grades.rows.map((x) => x.n));
                return (
                  <div key={g.g} className="flex-1 flex flex-col items-center justify-end h-full">
                    <span className="text-xs font-bold" style={{ color: NAVY }}>{g.n}</span>
                    <span className="text-[10px] text-slate-500">{g.pct}%</span>
                    <span className="w-full max-w-[3rem] rounded-t" style={{ height: `${(g.n / max) * 70}%`, background: g.n === max ? NAVY : '#5b6f8f' }} />
                    <span className="text-xs text-slate-600 mt-1">{g.g}</span>
                  </div>
                );
              })}
            </div>
            <p className="text-sm text-slate-700 mt-2">
              حسب المرحلة: رياض الأطفال {r.grades.stages.KG}، الابتدائي (1–6) {r.grades.stages.PRI}، المتوسط (7–9) {r.grades.stages.MID}، الثانوي (10–12) {r.grades.stages.SEC}.
              {r.grades.classes.length > 0 && <> الفصول الأكثر تكراراً: {r.grades.classes.map((c) => <span key={c.c}><L>{c.c}</L> ({c.n})، </span>)}</>}
              {r.grades.weak.length > 0 && <> أضعف نسبة حل فعلي: {r.grades.weak.map((g) => <span key={g.g}><L>{g.g}</L> ({P(g.actualPct)} من {g.n})، </span>)}</>}
            </p>
          </>
        ) : <p className="text-sm text-slate-400">لا توجد صفوف مسجلة.</p>}
      </Section>

      <Section n={sn(16)} title="النقاط الحيوية المحتاجة متابعة">
        <Table head={['الأولوية', 'السجل', 'المطلوب', 'الموعد']} rows={r.points.map((x) => [
          <span className={`text-[11px] px-2 py-0.5 rounded-full ${PRIORITY[x.p][1]}`}>{PRIORITY[x.p][0]}</span>,
          x.rec ? <div><Num v={x.rec.number} /><p className="text-xs text-slate-500">{x.rec.student}{x.rec.cls ? <> · <L>{x.rec.cls}</L></> : ''}</p><p className="text-xs text-slate-500">{x.rec.subject}</p></div> : <b>{x.title}</b>,
          <span className="text-sm">{x.need}</span>, <span className="whitespace-nowrap text-sm">{x.due}</span>,
        ])} empty="لا توجد نقاط عاجلة." />
        <p className="text-xs text-slate-600 mt-3">ملاحظة منهجية: تقييم «حلّت المشكلة» حكم تحليلي على نص الشكوى والرد المسجل في النظام، ولا يعني بالضرورة رضا ولي الأمر. مؤشر جودة الحل = (حلّت × 100 + جزئي × 50) ÷ عدد السجلات. الملاحظات المالية لا تخضع لتقييم نص الرد وتُحسب مغلقة ومحلولة. جميع النسب محسوبة من إجمالي المجموعة المذكورة في كل قسم.{r.ai?.aiOff ? ' لم يُفعَّل التحليل النصي لهذا التقرير؛ استُعملت قواعد آلية.' : ''}</p>
      </Section>
    </>
  );
}

// The one report sent: all branches, the comparison between them, what they
// share, then each branch in full (numbered by branch letter).
const LETTERS = 'أبجدهوزحطيكلمنسعفصقرشت';
function CombinedView({ r }) {
  const h = r.headline;
  const p = r.prev || {};
  const k = r.ranking || {};
  const cmp = [
    ['مؤشر جودة الحل', h.index, p.index, 'up', ' نقطة'], ['عدد السجلات', h.n, p.n, 'down', ''],
    ['الحل المعلن في النظام %', h.declaredPct, p.declaredPct, 'up', ' نقطة'], ['الحل الفعلي %', h.actualPct, p.actualPct, 'up', ' نقطة'],
    ['ردود وعدية أو شكلية %', h.notPct, p.notPct, 'down', ' نقطة'], ['بلا رد %', h.nonePct, p.nonePct, 'down', ' نقطة'],
    ['الحل الفعلي للدعم الفني %', h.techActualPct, p.techActualPct, 'up', ' نقطة'], ['ملاحظات معاد فتحها', h.reopened, p.reopened, 'down', ''],
  ];
  const maxIdx = Math.max(1, ...r.rows.map((x) => x.index || 0));
  return (
    <>
      <Section n={1} title="الخلاصة التنفيذية — جميع الفروع">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
          <Tile solid value={h.index ?? '—'} label="مؤشر جودة الحل (من 100)" delta={<Delta cur={h.index} prev={p.index} unit=" نقطة" />} />
          <Tile value={h.n} label={`إجمالي السجلات (${h.notes} ملاحظة و${h.tickets} بلاغاً تقنياً) في ${h.branches} فروع`} />
          <Tile value={P(h.declaredPct)} label="نسبة الحل المعلنة في النظام" />
          <Tile tone="green" value={P(h.actualPct)} label={`ردود حلّت المشكلة فعلاً (${r.counts.SOLVED})`} delta={<Delta cur={h.actualPct} prev={p.actualPct} unit=" نقطة" />} />
          <Tile tone="red" value={P(h.nonePct)} label={`بلا رد (${r.counts.NONE})`} delta={<Delta cur={h.nonePct} prev={p.nonePct} better="down" unit=" نقطة" />} />
          <Tile tone="red" value={h.risks} label={`مخاطر تصعيد · ${h.backlog} متأخرة من الأسبوع السابق`} />
        </div>
        <div className="mt-3"><Stack c={r.counts} /></div>
        {(k.best || k.up || k.down) && (
          <Note>
            {k.best && <>الأعلى في جودة الحل: <b>{k.best.name}</b> (<L>{k.best.index}</L>){k.weakest ? <>، والأدنى: <b>{k.weakest.name}</b> (<L>{k.weakest.index}</L>)</> : ''}. </>}
            {k.up && <>الأكثر تحسناً: <b>{k.up.name}</b> (▲ <L>{k.up.d}</L> نقطة). </>}
            {k.down && <>الأكثر تراجعاً: <b>{k.down.name}</b> (▼ <L>{Math.abs(k.down.d)}</L> نقطة).</>}
          </Note>
        )}
      </Section>

      <Section n={2} title="المقارنة بالأسبوع السابق">
        <p className="text-sm text-slate-600 mb-2">جميع الفروع، مقارنة بالأسبوع السابق ({dayAr(r.prevFrom)} – {dayAr(r.prevTo)}). ▲/▼ باللون الأخضر تحسّن وبالأحمر تراجع.{p.recomputed ? ' أرقام الأسبوع السابق محسوبة الآن من سجلاته.' : ''}</p>
        <Table head={['المؤشر', 'هذا الأسبوع', 'الأسبوع السابق', 'التغير']} rows={cmp.map(([t, a, b, better, unit]) => [t, a ?? '—', b ?? '—', <Delta cur={a} prev={b} better={better} unit={unit} />])} />
      </Section>

      <Section n={3} title="مقارنة الفروع: جودة الحل">
        <div className="space-y-1 mb-4">
          {r.rows.map((x) => (
            <div key={x.branch} className="grid grid-cols-[minmax(7rem,10rem)_1fr_3rem] items-center gap-2 text-sm">
              <span className="font-semibold text-slate-700 truncate">{x.branchName}</span>
              <span className="h-4 rounded bg-slate-100"><span className="block h-4 rounded" style={{ width: `${Math.max(2, ((x.index || 0) / maxIdx) * 100)}%`, background: x.index >= 70 ? '#2e9e5b' : x.index >= 50 ? '#f2b33d' : '#c0392b' }} /></span>
              <b className="text-end" style={{ color: NAVY }}>{x.index ?? '—'}</b>
            </div>
          ))}
        </div>
        <Table head={['الفرع', 'المؤشر', 'التغير', 'السجلات', 'المعلن', 'الفعلي', 'وعدية', 'بلا رد', 'معاد فتحها', 'مخاطر تصعيد', 'متأخرات الأسبوع السابق']} rows={r.rows.map((x) => [
          <a href={`#b-${x.branch}`} className="font-bold hover:underline" style={{ color: NAVY }}>{x.branchName}</a>, <b style={{ color: NAVY }}>{x.index ?? '—'}</b>, <Delta cur={x.index} prev={x.prevIndex} />, x.n, P(x.declaredPct), P(x.actualPct), P(x.notPct), P(x.nonePct), x.reopened, x.risks, x.backlog,
        ])} />
      </Section>

      <Section n={4} title="مقارنة الفروع: الخدمات الأخرى">
        <Table head={['الفرع', 'ملاحظات', 'بلاغات تقنية', 'الحل الفعلي للدعم الفني', 'مالية', 'زيارات تمت مقابلتها', 'استجابة الاستبيان', 'متوسط الرضا', 'مفقودات سُلّمت', 'نقاط عاجلة']} rows={r.rows.map((x) => [
          <b>{x.branchName}</b>, x.notes, x.tickets, P(x.techActualPct), x.finance, P(x.visitsPct), P(x.surveyPct), x.rating ? <L>{x.rating}/5</L> : '—', P(x.lostPct), x.urgent ? <b className="text-rose-600">{x.urgent}</b> : 0,
        ])} />
      </Section>

      <Section n={5} title="مشكلات مشتركة بين الفروع">
        {r.shared?.length ? (
          <div className="space-y-2">
            {r.shared.map((t) => (
              <div key={t.title} className="border border-slate-200 rounded-lg p-3 break-inside-avoid">
                <p className="font-bold" style={{ color: NAVY }}>{t.title}: {t.n} سجلاً في {t.branches.length} فروع</p>
                <p className="text-sm text-slate-600 mt-1">{t.branches.map((b) => `${b.name} (${b.n}${b.badge ? ` — ${b.badge}` : ''})`).join('، ')}</p>
              </div>
            ))}
            <p className="text-xs text-slate-500">مشكلة تتكرر في أكثر من فرع تحتاج غالباً معالجة مركزية (إجراء أو رد موحد) لا معالجة كل فرع وحده.</p>
          </div>
        ) : <p className="text-sm text-slate-400">لا توجد مشكلات متكررة في أكثر من فرع هذا الأسبوع.</p>}
      </Section>

      <Section n={6} title="النقاط العاجلة والعالية في كل الفروع">
        <Table head={['الأولوية', 'الفرع', 'السجل', 'المطلوب', 'الموعد']} rows={(r.points || []).map((x) => [
          <span className={`text-[11px] px-2 py-0.5 rounded-full ${PRIORITY[x.p][1]}`}>{PRIORITY[x.p][0]}</span>, <b>{x.branchName}</b>,
          <div><Num v={x.rec.number} /><p className="text-xs text-slate-500">{x.rec.student}{x.rec.cls ? <> · <L>{x.rec.cls}</L></> : ''}</p><p className="text-xs text-slate-500">{x.rec.subject}</p></div>,
          <span className="text-sm">{x.need}</span>, <span className="whitespace-nowrap text-sm">{x.due}</span>,
        ])} empty="لا توجد نقاط عاجلة." />
        <p className="text-xs text-slate-600 mt-3">التفاصيل الكاملة لكل فرع (الأقسام الستة عشر) في الصفحات التالية.</p>
      </Section>

      {r.branches?.length > 0 && (
        <section className="mt-8 break-inside-avoid">
          <h2 className="text-xl font-extrabold mb-2" style={{ color: NAVY }}>تقارير الفروع</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            {r.branches.map((b, i) => <a key={b.branch} href={`#b-${b.branch}`} className="px-3 py-1 rounded-lg border border-slate-200 hover:bg-slate-50">{LETTERS[i] || i + 1}. {b.branchName} — <L>{b.headline.index ?? '—'}</L></a>)}
          </div>
        </section>
      )}
      {(r.branches || []).map((b, i) => (
        <div key={b.branch} id={`b-${b.branch}`} className="mt-10 break-before-page">
          <div className="rounded-xl px-5 py-3 flex items-center justify-between gap-3 flex-wrap" style={{ background: NAVY }}>
            <h2 className="text-xl font-extrabold text-white">{LETTERS[i] || i + 1}. تقرير الفرع: {b.branchName}</h2>
            <span className="bg-white rounded-lg px-3 py-1 font-extrabold text-sm" style={{ color: NAVY }}>{b.headline.n} سجلاً ({b.headline.notes} ملاحظة و{b.headline.tickets} بلاغاً تقنياً)</span>
          </div>
          <BranchView r={{ ...b, ai: r.ai }} pre={LETTERS[i] || String(i + 1)} />
        </div>
      ))}
    </>
  );
}

export default function QualityReport() {
  const { token } = useParams();
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    document.documentElement.dir = 'rtl';
    httpsCallable(functions, 'qualityReport')({ token }).then(({ data }) => setR(data)).catch((err) => setError(err.message));
  }, [token]);
  useEffect(() => { if (r) document.title = `جودة الاستجابة - ${r.branchName} - ${dmy(r.day)}`; }, [r]);

  if (error) return <div dir="rtl" className="min-h-screen flex items-center justify-center p-6 text-rose-600">{error}</div>;
  if (!r) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-slate-400" /></div>;
  const dataAt = new Date(r.dataAt + 3 * 3600e3).toISOString();
  return (
    <div dir="rtl" className="bg-slate-100 min-h-screen print:bg-white">
      <style>{'@page { size: A4; margin: 12mm 10mm; } @media print { .break-inside-avoid-page { break-inside: auto; } tr { break-inside: avoid; } }'}</style>
      <div className="max-w-5xl mx-auto bg-white p-6 md:p-10 shadow-sm print:shadow-none print:p-0 text-slate-800">
        <div className="flex justify-end print:hidden mb-2"><button type="button" onClick={() => window.print()} className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm flex items-center gap-1.5 hover:bg-slate-50"><Printer className="w-4 h-4" />طباعة / حفظ PDF</button></div>
        <header className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-3"><img src={logo} alt="" className="h-12" /><div><p className="font-extrabold" style={{ color: NAVY }}>مدارس المكتشف العالمية</p><p className="text-[11px] text-slate-500" dir="ltr">Al Moktashef International Schools</p></div></div>
          <div className="text-end"><p className="font-extrabold" style={{ color: NAVY }}>إدارة التواصل وعلاقات العملاء</p><p className="text-[11px] text-slate-500" dir="ltr">Customer Communication &amp; Relations Department</p></div>
        </header>
        <div className="mt-5 rounded-xl px-6 py-4 flex items-center justify-between gap-3 flex-wrap" style={{ background: NAVY }}>
          <h1 className="text-2xl md:text-3xl font-extrabold text-white">تقرير جودة الاستجابة لملاحظات أولياء الأمور</h1>
          <span className="bg-white rounded-lg px-4 py-1.5 font-extrabold" style={{ color: NAVY }}>{r.kind === 'ALL' ? 'جميع الفروع' : `الفرع: ${r.branchName}`}</span>
        </div>
        <p className="text-center text-slate-600 mt-3">تحليل ملاحظات أولياء الأمور وجودة الردود — نظام علاقات العملاء (CRM) · الفترة من {dayAr(r.from)} إلى {dayAr(r.to)} <L>{dt(r.to).getUTCFullYear()}</L>م</p>
        <p className="text-center text-slate-600">تقرير مقدم إلى د. أحمد عطا الله، مساعد الرئيس التنفيذي للجودة والتطوير المؤسسي</p>
        <div className="mt-4 border-s-4 border-rose-600 bg-slate-50 p-3 text-sm text-slate-700">
          إعداد إدارة التواصل وعلاقات العملاء · تاريخ التقرير: {DAYS[dt(r.day).getUTCDay()]} <L>{dmy(r.day)}</L>م · {r.kind === 'ALL' ? 'جميع الفروع' : <>الفرع: <b>{r.branchName}</b></>} · المصدر: بيانات النظام <L>{dmy(dataAt.slice(0, 10))} {dataAt.slice(11, 16)}</L> · {r.headline.n} سجلاً{r.kind !== 'ALL' && <> ({r.headline.notes} ملاحظة و{r.headline.tickets} بلاغاً تقنياً)</>}{r.preview ? ' · نسخة معاينة' : ''}
        </div>
        {r.kind === 'ALL' ? <CombinedView r={r} /> : <BranchView r={r} />}
        <p className="text-center font-bold mt-10" style={{ color: NAVY }}>إعداد: إدارة التواصل وعلاقات العملاء</p>
        <p className="text-center text-xs text-slate-400 mt-6 pt-3 border-t border-slate-200">مدارس المكتشف العالمية | إدارة التواصل وعلاقات العملاء</p>
      </div>
    </div>
  );
}
