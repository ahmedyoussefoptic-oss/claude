import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Printer, FileDown, ChevronDown, ChevronUp, Users, CheckCircle2, XCircle, Undo2, Layers, CalendarCheck, CalendarX, Clock, AlertTriangle, BarChart3, Trophy } from 'lucide-react';
import { callSupport, typeLabel, allPrograms } from '../../config/support';
import { printPage, escapeHtml as esc } from '../../utils/printPage';
import { Tile } from '../platform/ui';

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const pctText = (v) => (v == null ? '—' : `${v}%`);
const byGrade = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true });

// The figures of a set of students (one row each from supportOverview).
function tally(rows) {
  const r = { n: 0, rejected: 0, waiting: 0, pending: 0, consented: 0, declined: 0, withdrawn: 0, active: 0, inGroup: 0, noGroup: 0, pledgeSigned: 0, withdrawnUnanswered: 0, P: 0, L: 0, A: 0, E: 0, D: 0, S: 0, alerts: 0, calls: 0, CLEAR: 0, PARTIAL: 0, NONE: 0 };
  rows.forEach((x) => {
    if (x.s === 'REJECTED') { r.rejected++; return; }
    r.n++;
    if (['NOMINATED', 'APPROVED'].includes(x.s)) r.waiting++;
    if (x.s === 'PENDING_CONSENT') r.pending++;
    if (x.cs) r.consented++;
    else if (x.dc !== null) r.declined++;
    if (x.s === 'WITHDRAWN') { r.withdrawn++; if (!x.cs && x.dc === null) r.withdrawnUnanswered++; }
    if (x.s === 'CONSENTED') { r.active++; if (x.gr) r.inGroup++; else r.noGroup++; }
    if (x.ps) r.pledgeSigned++;
    r.P += x.P; r.L += x.L; r.A += x.A; r.E += x.E; r.D += x.D || 0; r.S += x.S || 0;
    if (x.al) r.alerts++;
    r.calls += x.ca;
    if (x.f && r[x.f] !== undefined) r[x.f]++;
  });
  r.answered = r.consented + r.declined;
  r.awaiting = r.waiting + r.pending;
  // Asked for consent: a student withdrawn before the parents answered no longer waits for
  // their answer, so is not counted as an unanswered request.
  r.sent = r.n - r.waiting - r.withdrawnUnanswered;
  r.marks = r.P + r.L + r.A + r.E + r.D + r.S;
  r.consentRate = pct(r.consented, r.answered);
  r.declineRate = pct(r.declined, r.answered);
  r.responseRate = pct(r.answered, r.sent);
  r.withdrawRate = pct(r.withdrawn, r.n);
  r.attendRate = pct(r.P + r.L + r.D, r.marks);
  r.absentRate = pct(r.A + r.E + r.S, r.marks);
  r.excusedRate = pct(r.E, r.marks);
  r.lateRate = pct(r.L, r.marks);
  return r;
}

// How well a cycle keeps to the system: attendance taken and classes written
// up by the teacher (of the classes due so far), parents' answers to the
// consent request, pledges signed by those who declined, and consenting
// students placed in a group — the average of those that apply.
function complianceOf(cmp, r) {
  const parts = [
    ['taken', cmp?.taken || 0, cmp?.due || 0], ['written', cmp?.written || 0, cmp?.due || 0],
    ['answered', r.answered, r.sent], ['pledged', r.pledgeSigned, r.declined], ['placed', r.inGroup, r.active],
  ].filter(([, , d]) => d > 0).map(([k, a, d]) => ({ k, rate: Math.min(100, Math.round((a / d) * 100)) }));
  return { parts, score: parts.length ? Math.round(parts.reduce((n, x) => n + x.rate, 0) / parts.length) : null };
}
const scoreTone = (v) => (v == null ? 'text-slate-400' : v >= 85 ? 'text-emerald-700' : v >= 65 ? 'text-amber-700' : 'text-rose-700');
const scoreBar = (v) => (v >= 85 ? 'bg-emerald-500' : v >= 65 ? 'bg-amber-500' : 'bg-rose-500');

const COLS = ['n', 'awaiting', 'consented', 'consentRate', 'declined', 'declineRate', 'withdrawn', 'withdrawRate', 'active', 'groups', 'attendRate', 'absentRate', 'excusedRate', 'alerts'];
const RATE = new Set(['consentRate', 'declineRate', 'withdrawRate', 'attendRate', 'absentRate', 'excusedRate']);
const cellOf = (r, k) => (RATE.has(k) ? pctText(r[k]) : r[k] ?? 0);

function FigTable({ list, totalRow, colLabel }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-slate-500 bg-slate-50"><tr><th className="px-2 py-1.5 text-start" />{COLS.map((k) => <th key={k} className="px-2 py-1.5 text-start whitespace-nowrap">{colLabel(k)}</th>)}</tr></thead>
        <tbody>
          {[...list, totalRow].map((r) => (
            <tr key={r.key} className={`border-t border-slate-100 ${r.key === '__t' ? 'font-bold bg-slate-50' : ''}`}>
              <td className="px-2 py-1.5 whitespace-nowrap">{r.label}</td>
              {COLS.map((k) => <td key={k} className={`px-2 py-1.5 tabular-nums ${k === 'consentRate' || k === 'attendRate' ? 'text-emerald-700' : k === 'declineRate' || k === 'absentRate' ? 'text-rose-700' : ''}`}>{cellOf(r, k)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


// «ملخص البرامج المدرسية» on the programmes page: the figures of every cycle
// the user sees (or one), by programme, cycle, branch and grade, the
// withdrawal and decline reasons and the final evaluation — and the same as a
// full PDF report and an Excel file.
// `only`: the cycles to count (a folder's); none = every cycle the user sees.
export default function SupportOverview({ branchName, reloadKey, only = null }) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [cycle, setCycle] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);
  const [type, setType] = useState('');
  const [branch, setBranch] = useState('');
  const [open, setOpen] = useState(false);

  const onlyKey = only ? only.join(',') : '';
  useEffect(() => {
    let alive = true;
    const keep = onlyKey ? new Set(onlyKey.split(',')) : null;
    const pick = (r) => (keep ? { ...r, cycles: (r.cycles || []).filter((c) => keep.has(c.id)), rows: (r.rows || []).filter((x) => keep.has(x.c)), groups: (r.groups || []).filter((x) => keep.has(x.c)) } : r);
    callSupport('supportOverview', {}).then((r) => { if (alive) { setData(pick(r)); setError(null); } }).catch((err) => { if (alive) setError(err.message); });
    return () => { alive = false; };
  }, [reloadKey, onlyKey]);

  const cycleById = useMemo(() => Object.fromEntries((data?.cycles || []).map((c) => [c.id, c])), [data]);
  const inScope = (x) => (!cycle || x.c === cycle) && (!onlyActive || cycleById[x.c]?.status === 'ACTIVE') && (!type || x.t === type) && (!branch || x.b === branch);
  const rows = useMemo(() => (data?.rows || []).filter(inScope), [data, cycle, onlyActive, type, branch]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => (data?.groups || []).filter(inScope), [data, cycle, onlyActive, type, branch]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = useMemo(() => tally(rows), [rows]);

  if (error) return <div className="bg-red-50 text-red-600 text-sm rounded-xl p-3">{error}</div>;
  if (!data) return <div className="flex justify-center p-6"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>;
  if (!data.rows.length) return null;

  const progOrder = allPrograms().map((p) => p.id);
  const branchesIn = [...new Set(data.rows.map((x) => x.b).filter(Boolean))];
  const typesIn = [...new Set(data.rows.map((x) => x.t))].sort((a, b) => progOrder.indexOf(a) - progOrder.indexOf(b));
  // Rows split by a key, each with its figures (and its groups).
  const split = (keyOf, labelOf, sort) => {
    const m = new Map();
    rows.forEach((x) => { const k = keyOf(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
    return [...m.entries()].sort(([a], [b]) => sort(a, b)).map(([k, list]) => ({ key: k, label: labelOf(k), ...tally(list), groups: groups.filter((g) => keyOf(g) === k).length }));
  };
  const tables = [
    ['byProgram', split((x) => x.t, typeLabel, (a, b) => progOrder.indexOf(a) - progOrder.indexOf(b))],
    ['byCycle', split((x) => x.c, (k) => cycleById[k]?.title || k, (a, b) => (cycleById[b]?.startDay || '').localeCompare(cycleById[a]?.startDay || ''))],
    ['byBranch', split((x) => x.b, (k) => branchName(k) || '—', (a, b) => String(branchName(a)).localeCompare(String(branchName(b)), 'ar'))],
    ['byGrade', split((x) => x.g, (k) => k || '—', byGrade)],
  ];
  // The cycles ranked by keeping to the system (the cycle / active filter only).
  const ranking = (data.cycles || []).filter((c) => (!cycle || c.id === cycle) && (!onlyActive || c.status === 'ACTIVE'))
    .map((c) => ({ c, ...complianceOf(data.compliance?.[c.id], tally((data.rows || []).filter((x) => x.c === c.id))) }))
    .filter((x) => x.score != null).sort((a, b) => b.score - a.score);
  const totalRow = { key: '__t', label: t('support.ov.total'), ...total, groups: groups.length };
  const withdrawals = rows.filter((x) => x.s === 'WITHDRAWN').sort((a, b) => b.wa - a.wa);
  const declines = rows.filter((x) => !x.cs && x.dc !== null && x.s !== 'REJECTED');
  const reasonCount = (list, f) => {
    const m = new Map();
    list.forEach((x) => { const k = (f(x) || '').trim() || t('support.noReason'); m.set(k, (m.get(k) || 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const cell = cellOf;
  const colLabel = (k) => t(`support.ov.col.${k}`);
  const scopeText = [cycle ? cycleById[cycle]?.title : onlyActive ? t('support.ov.activeOnly') : t('support.ov.allCycles'), type && typeLabel(type), branch && branchName(branch)].filter(Boolean).join(' · ');
  const day = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : '');

  const kpis = [
    [Users, 'students', total.n, t('support.ov.sub.groups', { n: groups.length })],
    [CheckCircle2, 'consented', total.consented, t('support.ov.sub.rate', { rate: pctText(total.consentRate) }), 'text-emerald-700'],
    [XCircle, 'declined', total.declined, t('support.ov.sub.rate', { rate: pctText(total.declineRate) }), 'text-rose-700'],
    [Clock, 'pending', total.awaiting, t('support.ov.sub.response', { rate: pctText(total.responseRate) }), 'text-amber-700'],
    [Undo2, 'withdrawn', total.withdrawn, t('support.ov.sub.rate', { rate: pctText(total.withdrawRate) }), 'text-slate-600'],
    [Layers, 'active', total.active, t('support.ov.sub.noGroup', { n: total.noGroup }), 'text-sky-700'],
    [CalendarCheck, 'attend', pctText(total.attendRate), t('support.ov.sub.marks', { n: total.marks }), 'text-emerald-700'],
    [CalendarX, 'absent', pctText(total.absentRate), t('support.ov.sub.excused', { rate: pctText(total.excusedRate) }), 'text-rose-700'],
    [AlertTriangle, 'alerts', total.alerts, t('support.ov.sub.calls', { n: total.calls }), total.alerts ? 'text-rose-700' : 'text-slate-900'],
    [BarChart3, 'final', `${total.CLEAR}/${total.PARTIAL}/${total.NONE}`, t('support.ov.sub.final')],
  ];

  const printReport = () => {
    const table = (title, list) => `<h3>${esc(title)}</h3><table><thead><tr><th></th>${COLS.map((k) => `<th>${esc(colLabel(k))}</th>`).join('')}</tr></thead><tbody>${[...list, totalRow].map((r) => `<tr class="${r.key === '__t' ? 'tot' : ''}"><td>${esc(r.label)}</td>${COLS.map((k) => `<td>${esc(cell(r, k))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    const reasons = (title, list) => `<div><h3>${esc(title)}</h3>${list.length ? `<table><tbody>${list.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${v}</td></tr>`).join('')}</tbody></table>` : '<p>—</p>'}</div>`;
    printPage({
      title: t('support.ov.reportTitle'), subtitle: `${scopeText} · ${new Date().toISOString().slice(0, 10)}`, school: t('trips.print.school'), dir: i18n.dir(), lang: i18n.language, landscape: true,
      body: `<div class="tiles">${kpis.map(([, k, v, sub]) => `<div class="tile"><div class="tl">${esc(t(`support.ov.k.${k}`))}</div><div class="tv">${esc(v)}</div><div class="ts">${esc(sub)}</div></div>`).join('')}</div>
        <p class="def">${esc(t('support.ov.definitions'))}</p>
        ${tables.map(([k, list]) => table(t(`support.ov.${k}`), list)).join('')}
        ${ranking.length ? `<h3>${esc(t('support.ov.cmp.title'))}</h3><table><thead><tr><th>#</th><th>${esc(t('support.ov.wcol.cycle'))}</th><th>${esc(t('support.ov.cmp.score'))}</th>${['taken', 'written', 'answered', 'pledged', 'placed'].map((k) => `<th>${esc(t(`support.ov.cmp.${k}`))}</th>`).join('')}</tr></thead><tbody>${ranking.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.c.title)}</td><td><b>${x.score}%</b></td>${['taken', 'written', 'answered', 'pledged', 'placed'].map((k) => `<td>${pctText(x.parts.find((p) => p.k === k)?.rate ?? null)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
        <h3>${esc(t('support.ov.attendDetail'))}</h3><table><thead><tr>${['present', 'late', 'early', 'absent', 'excused', 'dayAbsent', 'marks'].map((k) => `<th>${esc(t(`support.ov.att.${k}`))}</th>`).join('')}</tr></thead><tbody><tr><td>${total.P}</td><td>${total.L} (${pctText(total.lateRate)})</td><td>${total.D}</td><td>${total.A}</td><td>${total.E}</td><td>${total.S}</td><td>${total.marks}</td></tr></tbody></table>
        <h3>${esc(t('support.ov.finalTitle'))}</h3><table><tbody>${['CLEAR', 'PARTIAL', 'NONE'].map((k) => `<tr><td>${esc(t(`support.finals.${k}`))}</td><td class="n">${total[k]}</td></tr>`).join('')}</tbody></table>
        <div class="two">${reasons(t('support.ov.withdrawReasons'), reasonCount(withdrawals, (x) => x.wn))}${reasons(t('support.ov.declineReasons'), reasonCount(declines, (x) => x.dc))}</div>
        <h3>${esc(t('support.ov.withdrawList'))} (${withdrawals.length})</h3>${withdrawals.length ? `<table><thead><tr>${['student', 'cycle', 'program', 'branch', 'grade', 'reason', 'date'].map((k) => `<th>${esc(t(`support.ov.wcol.${k}`))}</th>`).join('')}</tr></thead><tbody>${withdrawals.map((x) => `<tr><td>${esc(x.n)}${x.ne ? `<br><small dir="ltr">${esc(x.ne)}</small>` : ''}</td><td>${esc(cycleById[x.c]?.title || '')}</td><td>${esc(typeLabel(x.t))}</td><td>${esc(branchName(x.b))}</td><td dir="ltr">${esc(`${x.g} ${x.cl}`.trim())}</td><td>${esc(x.wn || t('support.noReason'))}</td><td dir="ltr">${day(x.wa)}</td></tr>`).join('')}</tbody></table>` : '<p>—</p>'}`,
      css: `.tiles { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 8px } .tile { border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px } .tl { color: #64748b; font-size: 8pt } .tv { font-size: 15pt; font-weight: bold } .ts { color: #94a3b8; font-size: 7.5pt }
        .def { color: #64748b; font-size: 8pt; margin: 4px 0 8px } table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-bottom: 8px } th, td { border: 1px solid #cbd5e1; padding: 3px 5px; text-align: start } th { background: #f1f5f9 } tr.tot td { font-weight: bold; background: #f8fafc } td.n { width: 60px; font-weight: bold }
        h3 { color: #0369a1; font-size: 11pt; margin: 10px 0 4px; page-break-after: avoid } .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px }`,
    });
  };
  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const sheet = (list) => [...list, totalRow].map((r) => ({ '': r.label, ...Object.fromEntries(COLS.map((k) => [colLabel(k), cell(r, k)])) }));
    tables.forEach(([k, list]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet(list)), t(`support.ov.${k}`).slice(0, 31)));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(withdrawals.map((x) => ({
      [t('support.ov.wcol.student')]: x.n, [t('support.ov.wcol.nameEn')]: x.ne, ID: x.id, [t('support.ov.wcol.cycle')]: cycleById[x.c]?.title || '', [t('support.ov.wcol.program')]: typeLabel(x.t),
      [t('support.ov.wcol.branch')]: branchName(x.b), [t('support.ov.wcol.grade')]: `${x.g} ${x.cl}`.trim(), [t('support.ov.wcol.reason')]: x.wn || '', [t('support.ov.wcol.date')]: day(x.wa),
    }))), t('support.ov.withdrawList').slice(0, 31));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(declines.map((x) => ({
      [t('support.ov.wcol.student')]: x.n, [t('support.ov.wcol.nameEn')]: x.ne, ID: x.id, [t('support.ov.wcol.cycle')]: cycleById[x.c]?.title || '', [t('support.ov.wcol.program')]: typeLabel(x.t),
      [t('support.ov.wcol.branch')]: branchName(x.b), [t('support.ov.wcol.grade')]: `${x.g} ${x.cl}`.trim(), [t('support.ov.wcol.reason')]: x.dc || '',
    }))), t('support.ov.declineReasons').slice(0, 31));
    XLSX.writeFile(wb, `school-programmes-report-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const sel = 'px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white';

  return (
    <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold text-slate-900 flex items-center gap-1.5 me-auto"><BarChart3 className="w-5 h-5 text-primary" />{t('support.ov.title')}</h2>
        <select value={cycle} onChange={(e) => setCycle(e.target.value)} className={sel}><option value="">{t('support.ov.allCycles')}</option>{data.cycles.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
        {!cycle && <label className="flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} />{t('support.ov.activeOnly')}</label>}
        <select value={type} onChange={(e) => setType(e.target.value)} className={sel}><option value="">{t('support.allTypes')}</option>{typesIn.map((x) => <option key={x} value={x}>{typeLabel(x)}</option>)}</select>
        {branchesIn.length > 1 && <select value={branch} onChange={(e) => setBranch(e.target.value)} className={sel}><option value="">{t('common.allBranches')}</option>{branchesIn.map((b) => <option key={b} value={b}>{branchName(b)}</option>)}</select>}
        <button type="button" onClick={exportExcel} className="px-3 py-2 rounded-xl border border-slate-200 text-sm flex items-center gap-1.5 hover:bg-slate-50"><FileDown className="w-4 h-4" />Excel</button>
        <button type="button" onClick={printReport} className="px-3 py-2 rounded-xl bg-primary text-white text-sm flex items-center gap-1.5"><Printer className="w-4 h-4" />{t('support.ov.print')}</button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        {kpis.map(([Icon, k, v, sub, tone]) => <Tile key={k} icon={Icon} label={t(`support.ov.k.${k}`)} value={v} sub={sub} tone={tone} />)}
      </div>
      {ranking.length > 0 && (
        <div>
          <p className="text-sm font-bold text-slate-800 mb-1 flex items-center gap-1.5"><Trophy className="w-4 h-4 text-amber-500" />{t('support.ov.cmp.title')}</p>
          <p className="text-xs text-slate-500 mb-2">{t('support.ov.cmp.hint')}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
            {ranking.slice(0, 9).map((x, i) => (
              <div key={x.c.id} className="border border-slate-100 rounded-xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-slate-800 truncate"><span className={`inline-flex w-5 h-5 me-1.5 rounded-full text-[11px] items-center justify-center ${i < 3 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{i + 1}</span>{x.c.title}</p>
                  <b className={`tabular-nums ${scoreTone(x.score)}`}>{x.score}%</b>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 mt-1.5 overflow-hidden"><div className={`h-full ${scoreBar(x.score)}`} style={{ width: `${x.score}%` }} /></div>
                <div className="flex flex-wrap gap-x-2 gap-y-0.5 mt-1.5 text-[11px] text-slate-500">
                  {x.parts.map((p) => <span key={p.k}>{t(`support.ov.cmp.${p.k}`)} <b className={scoreTone(p.rate)}>{p.rate}%</b></span>)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div>
        <p className="text-sm font-bold text-slate-800 mb-1">{t('support.ov.byProgram')}</p>
        <FigTable list={tables[0][1]} totalRow={totalRow} colLabel={colLabel} />
      </div>
      <button type="button" onClick={() => setOpen(!open)} className="text-sm text-primary font-medium flex items-center gap-1">{open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}{t(open ? 'support.ov.less' : 'support.ov.more')}</button>
      {open && (
        <div className="space-y-4">
          <p className="text-xs text-slate-500">{t('support.ov.definitions')}</p>
          {tables.slice(1).map(([k, list]) => <div key={k}><p className="text-sm font-bold text-slate-800 mb-1">{t(`support.ov.${k}`)}</p><FigTable list={list} totalRow={totalRow} colLabel={colLabel} /></div>)}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[['withdrawReasons', reasonCount(withdrawals, (x) => x.wn)], ['declineReasons', reasonCount(declines, (x) => x.dc)]].map(([k, list]) => (
              <div key={k}>
                <p className="text-sm font-bold text-slate-800 mb-1">{t(`support.ov.${k}`)}</p>
                {!list.length ? <p className="text-sm text-slate-400">—</p> : <ul className="text-sm divide-y divide-slate-100 border border-slate-100 rounded-xl">{list.map(([r, v]) => <li key={r} className="px-3 py-1.5 flex justify-between gap-2"><span className="text-slate-700">{r}</span><b className="tabular-nums">{v}</b></li>)}</ul>}
              </div>
            ))}
          </div>
          <div>
            <p className="text-sm font-bold text-slate-800 mb-1">{t('support.ov.withdrawList')} ({withdrawals.length})</p>
            {!withdrawals.length ? <p className="text-sm text-slate-400">—</p> : (
              <div className="overflow-x-auto max-h-96 border border-slate-100 rounded-xl">
                <table className="w-full text-sm">
                  <thead className="text-xs text-slate-500 bg-slate-50 sticky top-0"><tr>{['student', 'cycle', 'program', 'branch', 'grade', 'reason', 'date'].map((k) => <th key={k} className="px-2 py-1.5 text-start whitespace-nowrap">{t(`support.ov.wcol.${k}`)}</th>)}</tr></thead>
                  <tbody>
                    {withdrawals.map((x) => (
                      <tr key={`${x.c}_${x.id}`} className="border-t border-slate-100">
                        <td className="px-2 py-1.5">{x.n}{x.ne && <span className="block text-xs text-slate-400" dir="ltr">{x.ne}</span>}</td>
                        <td className="px-2 py-1.5 text-xs">{cycleById[x.c]?.title}</td><td className="px-2 py-1.5 text-xs">{typeLabel(x.t)}</td><td className="px-2 py-1.5 text-xs">{branchName(x.b)}</td>
                        <td className="px-2 py-1.5 text-xs" dir="ltr">{`${x.g} ${x.cl}`.trim()}</td><td className="px-2 py-1.5 text-slate-700">{x.wn || <span className="text-slate-400">{t('support.noReason')}</span>}</td><td className="px-2 py-1.5 text-xs" dir="ltr">{day(x.wa)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
