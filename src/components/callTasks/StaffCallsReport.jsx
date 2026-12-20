import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { Loader2, FileDown, Printer, AlertTriangle } from 'lucide-react';
import { functions } from '../../config/firebase';
import { printPage, escapeHtml } from '../../utils/printPage';
import { Tile, inputCls, btn } from '../platform/ui';

const riyadhDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const mmss = (sec) => { const s = Math.max(0, Math.round(sec || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const avgTalk = (o) => (o.talked ? mmss(o.talkSec / o.talked) : '—');

// The three sources, as they come from the server, and how each column is read.
const GROUPS = [
  { id: 'tasks', cols: [['attempts'], ['answered'], ['noAnswer'], ['callback'], ['wrong'], ['done'], ['whatsapp'], ['talk', (o) => avgTalk(o)]] },
  { id: 'bev', cols: [['answered'], ['outbound'], ['talk', (o) => avgTalk(o)]] },
  { id: 'leads', cols: [['attempts'], ['answered'], ['noAnswer'], ['unlogged'], ['whatsapp'], ['files']] },
];

// «تقرير موظفي خدمة العملاء الشامل»: for every employee, all their calls between
// two days — the call tasks, the call analysis (the phone system) and the new
// customers. For admins and the owner.
export default function StaffCallsReport() {
  const { t, i18n } = useTranslation();
  const today = riyadhDay();
  const [range, setRange] = useState([`${today.slice(0, 7)}-01`, today]);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    if (!range[0] || !range[1] || range[1] < range[0]) return;
    setData(null);
    setError(null);
    httpsCallable(functions, 'staffCallsReport')({ from: range[0], to: range[1] })
      .then((r) => setData(r.data)).catch((err) => setError(err.message));
  }, [range]);
  useEffect(() => { load(); }, [load]);

  const label = (g, k) => t(`callTasks.staff.col.${g}.${k}`);
  const cell = (a, g, [k, fn]) => (fn ? fn(a[g]) : a[g][k] ?? 0);
  const totalRow = data && { name: t('callTasks.staff.total'), tasks: data.totals.tasks, bev: data.totals.bev, leads: data.totals.leads, logged: data.totals.logged, activeDays: '' };
  const tk = data?.totals.tasks;

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const rowOf = (a) => {
      const r = { [t('callTasks.staff.employee')]: a.name + (a.matched === false ? ` (${t('callTasks.staff.unmatchedShort')})` : '') };
      GROUPS.forEach((gr) => gr.cols.forEach((c) => { r[`${t(`callTasks.staff.group.${gr.id}`)} — ${label(gr.id, c[0])}`] = cell(a, gr.id, c); }));
      r[t('callTasks.staff.logged')] = a.logged;
      r[t('callTasks.staff.activeDays')] = a.activeDays;
      return r;
    };
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...data.agents.map(rowOf), rowOf(totalRow)]), t('callTasks.staff.sheetEmployees').slice(0, 31));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.days.map((d) => ({
      [t('callTasks.staff.day')]: d.day, [t('callTasks.staff.group.tasks')]: d.tasks, [t('callTasks.staff.group.leads')]: d.leads, [`${t('callTasks.staff.group.bev')} — ${label('bev', 'answered')}`]: d.bevIn, [`${t('callTasks.staff.group.bev')} — ${label('bev', 'outbound')}`]: d.bevOut,
    }))), t('callTasks.staff.sheetDays').slice(0, 31));
    XLSX.writeFile(wb, `staff-calls-${data.from}-${data.to}.xlsx`);
  };

  const printReport = () => {
    const e = escapeHtml;
    const head1 = `<tr><th rowspan="2">${e(t('callTasks.staff.employee'))}</th>${GROUPS.map((g) => `<th colspan="${g.cols.length}" class="grp">${e(t(`callTasks.staff.group.${g.id}`))}</th>`).join('')}<th rowspan="2">${e(t('callTasks.staff.logged'))}</th><th rowspan="2">${e(t('callTasks.staff.activeDays'))}</th></tr>`;
    const head2 = `<tr>${GROUPS.map((g) => g.cols.map((c) => `<th>${e(label(g.id, c[0]))}</th>`).join('')).join('')}</tr>`;
    const body = [...data.agents, totalRow].map((a, i) => `<tr class="${i === data.agents.length ? 'tot' : ''}"><td>${e(a.name || '—')}${a.matched === false ? ` <small>(${e(t('callTasks.staff.unmatchedShort'))})</small>` : ''}</td>${GROUPS.map((g) => g.cols.map((c) => `<td>${cell(a, g.id, c)}</td>`).join('')).join('')}<td><b>${a.logged}</b></td><td>${a.activeDays}</td></tr>`).join('');
    const days = `<h3>${e(t('callTasks.staff.byDay'))}</h3><table><thead><tr><th>${e(t('callTasks.staff.day'))}</th><th>${e(t('callTasks.staff.group.tasks'))}</th><th>${e(t('callTasks.staff.group.leads'))}</th><th>${e(label('bev', 'answered'))}</th><th>${e(label('bev', 'outbound'))}</th></tr></thead><tbody>${data.days.map((d) => `<tr><td dir="ltr">${d.day}</td><td>${d.tasks}</td><td>${d.leads}</td><td>${d.bevIn}</td><td>${d.bevOut}</td></tr>`).join('')}</tbody></table>`;
    printPage({
      title: t('callTasks.staff.title'),
      subtitle: `${data.from} — ${data.to}`,
      school: t('trips.print.school'), dir: i18n.dir(), lang: i18n.language, landscape: true,
      body: `<table><thead>${head1}${head2}</thead><tbody>${body}</tbody></table><p class="note">${e(t('callTasks.staff.note'))}</p>${days}`,
      css: 'table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-bottom: 8px } th, td { border: 1px solid #cbd5e1; padding: 3px 5px; text-align: center } td:first-child { text-align: start } th { background: #f1f5f9 } th.grp { background: #e0f2fe } tr.tot td { background: #f8fafc; font-weight: bold } h3 { margin: 12px 0 4px; font-size: 11pt; color: #0369a1 } .note { color: #64748b; font-size: 8pt; margin: 4px 0 10px }',
    });
  };

  const th = 'px-2 py-2 text-center font-medium whitespace-nowrap';
  const td = 'px-2 py-2 text-center whitespace-nowrap tabular-nums';
  const GROUP_BG = { tasks: 'bg-sky-50 text-sky-800', bev: 'bg-violet-50 text-violet-800', leads: 'bg-emerald-50 text-emerald-800' };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex flex-wrap items-end gap-3">
        <label className="text-xs text-slate-500">{t('common.fromDate')}<input type="date" value={range[0]} max={range[1]} onChange={(e) => setRange([e.target.value, range[1]])} className={`${inputCls} mt-1`} /></label>
        <label className="text-xs text-slate-500">{t('common.toDate')}<input type="date" value={range[1]} min={range[0]} max={today} onChange={(e) => setRange([range[0], e.target.value])} className={`${inputCls} mt-1`} /></label>
        <div className="flex-1" />
        <button type="button" onClick={printReport} disabled={!data} className={btn.ghost}><Printer className="w-4 h-4" />{t('callTasks.perf.pdf')}</button>
        <button type="button" onClick={exportExcel} disabled={!data} className={btn.ghost}><FileDown className="w-4 h-4" />{t('platform.exportExcel')}</button>
      </div>

      {error && <div className="bg-red-50 text-red-600 text-sm rounded-xl p-3">{error}</div>}
      {!data && !error ? <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div> : data && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Tile label={t('callTasks.staff.logged')} value={data.totals.logged} sub={t('callTasks.staff.loggedSub', { t: tk.attempts, l: data.totals.leads.attempts })} tone="text-slate-900" />
            <Tile label={t('callTasks.staff.group.tasks')} value={tk.attempts} sub={t('callTasks.staff.answerRate', { n: pct(tk.answered, tk.attempts) })} tone="text-sky-700" />
            <Tile label={t('callTasks.staff.group.leads')} value={data.totals.leads.attempts} sub={t('callTasks.staff.leadsSub', { f: data.totals.leads.files, s: data.totals.leads.students ?? '—', w: data.totals.leads.whatsapp })} tone="text-emerald-700" />
            <Tile label={t('callTasks.staff.group.bev')} value={data.totals.bev.answered + data.totals.bev.outbound} sub={t('callTasks.staff.bevSub', { i: data.totals.bev.answered, o: data.totals.bev.outbound })} tone="text-violet-700" />
          </div>
          {(!data.leadsAvailable || !data.bevAvailable) && (
            <div className="bg-amber-50 border border-amber-100 text-amber-800 text-sm rounded-xl p-3 flex items-start gap-2"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />{!data.leadsAvailable ? t('callTasks.staff.leadsMissing') : t('callTasks.staff.bevMissing')}</div>
          )}

          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs">
                <tr>
                  <th rowSpan={2} className="px-3 py-2 text-start font-medium text-slate-500 bg-slate-50">{t('callTasks.staff.employee')}</th>
                  {GROUPS.map((g) => <th key={g.id} colSpan={g.cols.length} className={`${th} ${GROUP_BG[g.id]}`}>{t(`callTasks.staff.group.${g.id}`)}</th>)}
                  <th rowSpan={2} className={`${th} bg-slate-50 text-slate-600`}>{t('callTasks.staff.logged')}</th>
                  <th rowSpan={2} className={`${th} bg-slate-50 text-slate-600`}>{t('callTasks.staff.activeDays')}</th>
                </tr>
                <tr className="text-slate-500 bg-slate-50/60">
                  {GROUPS.map((g) => g.cols.map((c) => <th key={`${g.id}${c[0]}`} className={`${th} font-normal`}>{label(g.id, c[0])}</th>))}
                </tr>
              </thead>
              <tbody>
                {data.agents.map((a) => (
                  <tr key={a.id} className="border-t border-slate-50 hover:bg-slate-50/50">
                    <td className="px-3 py-2 text-start text-slate-800 whitespace-nowrap">{a.name || '—'}{a.matched === false && <span className="ms-1.5 text-[10px] px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-100">{t('callTasks.staff.unmatchedShort')}</span>}{a.active === false && <span className="ms-1.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">{t('callTasks.staff.inactive')}</span>}</td>
                    {GROUPS.map((g) => g.cols.map((c) => <td key={`${g.id}${c[0]}`} className={td}>{cell(a, g.id, c)}</td>))}
                    <td className={`${td} font-bold text-slate-900`}>{a.logged}</td>
                    <td className={td}>{a.activeDays}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                  <td className="px-3 py-2 text-start">{totalRow.name}</td>
                  {GROUPS.map((g) => g.cols.map((c) => <td key={`${g.id}${c[0]}`} className={td}>{cell(totalRow, g.id, c)}</td>))}
                  <td className={td}>{totalRow.logged}</td><td className={td} />
                </tr>
              </tbody>
            </table>
            {!data.agents.length && <p className="text-center text-slate-400 text-sm py-10">{t('callTasks.staff.empty')}</p>}
          </section>

          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
            <p className="px-4 pt-3 text-sm font-bold text-slate-700">{t('callTasks.staff.byDay')}</p>
            <table className="w-full text-sm mt-2">
              <thead className="bg-slate-50 text-slate-500 text-xs"><tr><th className="px-3 py-2 text-start font-medium">{t('callTasks.staff.day')}</th><th className={th}>{t('callTasks.staff.group.tasks')}</th><th className={th}>{t('callTasks.staff.group.leads')}</th><th className={th}>{label('bev', 'answered')}</th><th className={th}>{label('bev', 'outbound')}</th></tr></thead>
              <tbody>{data.days.map((d) => <tr key={d.day} className="border-t border-slate-50"><td className="px-3 py-2 text-start" dir="ltr">{d.day}</td><td className={td}>{d.tasks}</td><td className={td}>{d.leads}</td><td className={td}>{d.bevIn}</td><td className={td}>{d.bevOut}</td></tr>)}</tbody>
            </table>
          </section>
          <p className="text-xs text-slate-400 leading-relaxed">{t('callTasks.staff.note')}</p>
        </>
      )}
    </div>
  );
}
