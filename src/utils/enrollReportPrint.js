import { printPage, escapeHtml } from './printPage';

// The registration-follow-up report as a printable dashboard (the browser saves
// it as PDF): the summary lines, then one panel per section with its figures,
// bars and tables. Used by the report window and by the public report page.
const TONE = { emerald: '#059669', sky: '#0284c7', amber: '#d97706', rose: '#e11d48', violet: '#7c3aed', teal: '#0d9488', slate: '#475569' };
const PALETTE = ['#0284c7', '#10b981', '#8b5cf6', '#f59e0b', '#f43f5e', '#14b8a6', '#6366f1', '#d946ef'];

const CSS = `
  .lead { background: linear-gradient(135deg, #0f172a, #1e3a8a); color: #fff; border-radius: 12px; padding: 10px 14px; margin-bottom: 10px }
  .lead .lp { font-size: 8.5pt; opacity: .75 } .lead ul { margin: 4px 0 0; padding-inline-start: 16px; font-size: 9pt; line-height: 1.6 }
  .panel { border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px; margin-bottom: 10px; break-inside: avoid-page }
  .panel h2 { margin: 0 0 2px; font-size: 12pt; color: #0f172a; display: flex; align-items: center; gap: 6px } .panel h2::before { content: ""; width: 4px; height: 16px; border-radius: 2px; background: #0284c7; display: inline-block }
  .hint { color: #64748b; font-size: 8pt; margin: 0 0 6px }
  .kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; margin: 6px 0 }
  .kpi { border: 1px solid #e2e8f0; border-top: 3px solid var(--c); border-radius: 8px; padding: 6px 8px; text-align: center }
  .kpi b { display: block; font-size: 15pt; color: var(--c); line-height: 1.2 } .kpi span { font-size: 8pt; color: #475569 } .kpi i { display: block; font-style: normal; font-size: 7pt; color: #94a3b8 }
  .grid { display: grid; grid-template-columns: repeat(var(--n), 1fr); gap: 14px; margin: 6px 0 }
  .bt { font-size: 8.5pt; font-weight: bold; color: #334155; margin-bottom: 4px }
  .row { margin-bottom: 5px } .row .l { display: flex; justify-content: space-between; font-size: 8.5pt; gap: 6px } .row .l em { font-style: normal; color: #94a3b8; font-size: 7.5pt }
  .bar { height: 6px; border-radius: 3px; background: #f1f5f9; margin-top: 2px; overflow: hidden } .bar i { display: block; height: 100%; border-radius: 3px; background: var(--c) }
  table { width: 100%; border-collapse: collapse; font-size: 8pt; margin: 4px 0 } th, td { padding: 3px 5px; text-align: center; border-bottom: 1px solid #e2e8f0 } th { background: #f1f5f9; color: #475569 } td:first-child, th:first-child { text-align: start } tbody tr:nth-child(even) td { background: #f8fafc } tfoot td { font-weight: bold; background: #f1f5f9 }
  .foot { color: #94a3b8; font-size: 7.5pt; margin-top: 6px }`;

function bars(g) {
  const max = Math.max(1, ...g.rows.map((r) => r.value));
  if (!g.rows.some((r) => r.value)) return '';
  const rows = g.rows.map((r, i) => `<div class="row"><div class="l"><span>${escapeHtml(r.label)}</span><span><b>${r.value}</b>${g.total ? ` <em>${Math.round((100 * r.value) / g.total)}%</em>` : ''}</span></div><div class="bar"><i style="--c:${PALETTE[i % PALETTE.length]};width:${Math.max(2, (100 * r.value) / max)}%"></i></div></div>`).join('');
  return `<div><div class="bt">${escapeHtml(g.title)}</div>${rows}</div>`;
}
function table(tb) {
  if (!tb.rows.length) return '';
  return `${tb.title ? `<div class="bt">${escapeHtml(tb.title)}</div>` : ''}<table><thead><tr>${tb.head.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${tb.rows.map((r) => `<tr>${r.map((v) => `<td>${escapeHtml(v)}</td>`).join('')}</tr>`).join('')}</tbody>${tb.foot ? `<tfoot><tr>${tb.foot.map((v) => `<td>${escapeHtml(v)}</td>`).join('')}</tr></tfoot>` : ''}</table>`;
}

export function printEnrollReport(report, { t, i18n, schoolName }) {
  const e = escapeHtml;
  const lead = report.lines?.length ? `<div class="lead"><div class="lp">${e(report.period)}${report.filters?.length ? ` — ${e(report.filters.join(' · '))}` : ''}</div><ul>${report.lines.map((l) => `<li>${e(l)}</li>`).join('')}</ul></div>` : '';
  const panels = report.sections.map((s) => {
    const kp = (s.kpis || []).length ? `<div class="kpis">${s.kpis.map((k) => `<div class="kpi" style="--c:${TONE[k.tone] || TONE.slate}"><b>${e(k.value)}</b><span>${e(k.label)}</span>${k.sub ? `<i>${e(k.sub)}</i>` : ''}</div>`).join('')}</div>` : '';
    const groups = (s.bars || []).map(bars).filter(Boolean);
    const gr = groups.length ? `<div class="grid" style="--n:${Math.min(3, groups.length)}">${groups.join('')}</div>` : '';
    return `<section class="panel"><h2>${e(s.title)}</h2>${s.hint ? `<p class="hint">${e(s.hint)}</p>` : ''}${kp}${gr}${(s.tables || []).map(table).join('')}</section>`;
  }).join('');
  return printPage({
    title: report.title,
    subtitle: report.period,
    school: schoolName || t('trips.print.school'), dir: i18n.dir(), lang: i18n.language, landscape: true,
    body: `${lead}${panels}<p class="foot">${e(t('enrollReport.page.note'))}</p>`,
    css: CSS,
  });
}
