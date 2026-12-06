import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, FileDown, AlertTriangle, UserCheck, UserX, ClipboardCheck, GraduationCap, ChevronDown, ChevronUp, Users } from 'lucide-react';
import { callSupport, riyadhDay, attRate, absentCount, absentText, MARKS, MARK_STYLE, localPhone, inGroup, groupNames, typeLabel, typeStyle } from '../../config/support';
import { Pill, Tile } from '../platform/ui';

const sel = 'px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white';
const rateTone = (r) => (r == null ? 'text-slate-400' : r >= 85 ? 'text-emerald-700' : r >= 70 ? 'text-amber-700' : 'text-rose-700');

// Attendance as a board: a class day picked (today by default), each group's
// card — its students, present / late / left early / absent / excused,
// whether attendance was taken and by whom (the class teacher or the
// supervisor), and whether the teacher wrote the class up. Below: the full
// record (days × groups) and the students absent most.
export default function SupportAttendance({ data, groupName, branchName = (b) => b }) {
  const { t } = useTranslation();
  const c = data.cycle;
  const [att, setAtt] = useState(null);
  const [open, setOpen] = useState('');
  const [showGrid, setShowGrid] = useState(false);
  const [prog, setProg] = useState('');
  const [branch, setBranch] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  useEffect(() => { callSupport('supportAttendance', { id: c.id }).then(setAtt).catch(() => setAtt({ sessions: [], lessons: [] })); }, [c.id]);
  const sessions = att?.sessions || null;
  const today = riyadhDay();
  const days = c.sessions.filter((d) => d <= today).reverse();
  const [day, setDay] = useState('');
  const theDay = days.includes(day) ? day : days[0] || '';
  const byKey = useMemo(() => Object.fromEntries((sessions || []).map((s) => [`${s.day}_${s.groupId}`, s])), [sessions]);
  const lessonByKey = useMemo(() => Object.fromEntries((att?.lessons || []).map((l) => [`${l.day}_${l.groupId}`, l])), [att]);
  const studentName = useMemo(() => Object.fromEntries(data.students.map((s) => [s.studentId, s.name])), [data]);
  const members = useMemo(() => Object.fromEntries(data.groups.map((g) => [g.id, data.students.filter((s) => s.status === 'CONSENTED' && inGroup(s, g.id))])), [data]);
  const absentees = data.students.filter((s) => absentCount(s.att) > 0).sort((a, b) => absentCount(b.att) - absentCount(a.att)).slice(0, 30);
  const count = (s, k) => Object.values(s?.marks || {}).filter((m) => m.s === k).length;
  const progsIn = [...new Set(data.groups.map((g) => g.type))];
  const branchesIn = [...new Set(data.groups.map((g) => g.branch).filter(Boolean))];

  // Each group on the chosen day, and over the whole cycle.
  const cards = useMemo(() => data.groups
    .filter((g) => (members[g.id] || []).length && (!prog || g.type === prog) && (!branch || g.branch === branch))
    .map((g) => {
      const s = byKey[`${theDay}_${g.id}`];
      const l = lessonByKey[`${theDay}_${g.id}`];
      const n = Object.fromEntries(MARKS.map((k) => [k, count(s, k)]));
      const all = { P: 0, L: 0, A: 0, E: 0, D: 0, S: 0 };
      (sessions || []).filter((x) => x.groupId === g.id).forEach((x) => Object.values(x.marks || {}).forEach((m) => { all[m.s] = (all[m.s] || 0) + 1; }));
      const taken = days.filter((d) => byKey[`${d}_${g.id}`]).length;
      const written = days.filter((d) => lessonByKey[`${d}_${g.id}`]).length;
      return { g, s, l, n, size: members[g.id].length, rate: attRate(all), dayRate: s ? attRate(n) : null, taken, written };
    })
    .filter((x) => !onlyMissing || !x.s || !x.l)
    .sort((a, b) => Number(!!a.s) - Number(!!b.s) || Number(!!a.l) - Number(!!b.l) || a.g.name.localeCompare(b.g.name, 'ar')), [data, members, prog, branch, byKey, lessonByKey, theDay, sessions, days, onlyMissing]); // eslint-disable-line react-hooks/exhaustive-deps

  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = [];
    (sessions || []).forEach((s) => Object.entries(s.marks || {}).forEach(([sid, m]) => rows.push({ [t('support.att.day')]: s.day, [t('support.col.group')]: groupName[s.groupId] || '', [t('support.col.student')]: studentName[sid] || sid, ID: sid, [t('support.att.mark')]: t(`support.marks.${m.s}`), [t('support.att.note')]: m.note || '', [t('support.att.by')]: s.byName, [t('support.att.byKind')]: t(`support.att.kind.${s.byKind || 'supervisor'}`), [t('support.att.teacherIn')]: lessonByKey[`${s.day}_${s.groupId}`]?.byName || '' })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Attendance');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.students.filter((s) => s.status === 'CONSENTED').map((s) => ({ [t('support.col.student')]: s.name, ID: s.studentId, [t('support.col.phone')]: localPhone(s.phone), [t('support.col.group')]: groupNames(s, groupName), ...Object.fromEntries(MARKS.map((k) => [t(`support.marks.${k}`), s.att[k] || 0])), [t('support.col.rate')]: attRate(s.att) ?? '' }))), 'Students');
    XLSX.writeFile(wb, `${c.title.slice(0, 30)}-attendance.xlsx`);
  };

  if (!sessions) return <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>;
  if (!data.groups.length) return <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">{t('support.att.noGroups')}</div>;
  const opened = open && byKey[open];
  const sum = (k) => cards.reduce((n, x) => n + x.n[k], 0);
  const takenN = cards.filter((x) => x.s).length;
  const teacherN = cards.filter((x) => x.l).length;
  const dayRate = attRate(Object.fromEntries(MARKS.map((k) => [k, sum(k)])));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {days.length > 0 && (
          <select value={theDay} onChange={(e) => { setDay(e.target.value); setOpen(''); }} className={sel} dir="ltr">
            {days.map((d) => <option key={d} value={d}>{d}{d === today ? ` — ${t('support.att.today')}` : ''}</option>)}
          </select>
        )}
        {progsIn.length > 1 && (
          <select value={prog} onChange={(e) => setProg(e.target.value)} className={sel}>
            <option value="">{t('support.att.allPrograms')}</option>
            {progsIn.map((p) => <option key={p} value={p}>{typeLabel(p)}</option>)}
          </select>
        )}
        {branchesIn.length > 1 && (
          <select value={branch} onChange={(e) => setBranch(e.target.value)} className={sel}>
            <option value="">{t('common.allBranches')}</option>
            {branchesIn.map((b) => <option key={b} value={b}>{branchName(b)}</option>)}
          </select>
        )}
        <label className="flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />{t('support.att.onlyMissing')}</label>
        <button type="button" onClick={exportExcel} className="ms-auto px-3 py-2 text-sm border border-slate-200 bg-white rounded-xl flex items-center gap-1.5"><FileDown className="w-4 h-4" />Excel</button>
      </div>

      {!days.length ? <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">{t('support.att.notStarted', { day: c.sessions[0] || c.startDay })}</div> : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
            <Tile label={t('support.att.tile.taken')} value={`${takenN}/${cards.length}`} icon={ClipboardCheck} tone={takenN < cards.length ? 'text-amber-700' : 'text-emerald-700'} />
            <Tile label={t('support.att.tile.teachers')} value={`${teacherN}/${cards.length}`} icon={GraduationCap} tone={teacherN < cards.length ? 'text-amber-700' : 'text-emerald-700'} />
            <Tile label={t('support.marks.P')} value={sum('P')} icon={UserCheck} tone="text-emerald-700" />
            <Tile label={t('support.marks.L')} value={sum('L')} tone="text-amber-700" />
            <Tile label={t('support.marks.D')} value={sum('D')} tone="text-violet-700" />
            <Tile label={t('support.marks.A')} value={sum('A')} icon={UserX} tone="text-rose-700" sub={[sum('E') ? `${t('support.marks.E')}: ${sum('E')}` : '', sum('S') ? `${t('support.marks.S')}: ${sum('S')}` : ''].filter(Boolean).join(' · ') || null} />
            <Tile label={t('support.att.tile.rate')} value={dayRate == null ? '—' : `${dayRate}%`} tone={rateTone(dayRate)} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {cards.map(({ g, s, l, n, size, rate, dayRate: r, taken, written }) => {
              const key = `${theDay}_${g.id}`;
              const notYet = theDay === today;
              return (
                <div key={g.id} className={`bg-white rounded-2xl border shadow-sm p-4 space-y-2.5 ${!s ? (notYet ? 'border-slate-200' : 'border-amber-300') : 'border-slate-100'} ${open === key ? 'ring-2 ring-primary/30' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">{g.name}</p>
                      <p className="text-xs text-slate-500">{[g.subject, g.branch && branchName(g.branch), g.room].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Pill className={typeStyle(g.type)}>{typeLabel(g.type)}</Pill>
                      <span className="text-xs text-slate-500 flex items-center gap-1"><Users className="w-3.5 h-3.5" />{size}</span>
                    </div>
                  </div>
                  <div className="text-xs space-y-1">
                    <p className="flex items-center gap-1.5">
                      <ClipboardCheck className={`w-3.5 h-3.5 ${s ? 'text-emerald-600' : 'text-amber-600'}`} />
                      {s ? <span>{t('support.att.takenBy', { kind: t(`support.att.kind.${s.byKind || 'supervisor'}`) })} <b>{s.byName || '—'}</b>{s.at ? <span className="text-slate-400" dir="ltr"> · {new Date(s.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' })}</span> : null}</span>
                        : <span className={notYet ? 'text-slate-500' : 'text-amber-700 font-medium'}>{t('support.att.notTaken')}</span>}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <GraduationCap className={`w-3.5 h-3.5 ${l ? 'text-emerald-600' : 'text-amber-600'}`} />
                      {l ? <span>{t('support.att.teacherCame')} <b>{l.byName}</b>{l.subject ? ` — ${l.subject}` : ''}{l.topic ? <span className="text-slate-500"> · {l.topic}</span> : null}</span>
                        : <span className={notYet ? 'text-slate-500' : 'text-amber-700 font-medium'}>{t('support.att.teacherNot')}{g.teacher ? <span className="text-slate-400 font-normal"> ({g.teacher})</span> : null}</span>}
                    </p>
                  </div>
                  {s && (
                    <>
                      <div className="flex h-2 rounded-full overflow-hidden bg-slate-100">
                        {['P', 'L', 'D', 'E', 'S', 'A'].map((k) => n[k] > 0 && <div key={k} className={MARK_STYLE[k].on.split(' ')[0]} style={{ width: `${(n[k] / Math.max(1, size)) * 100}%` }} title={`${t(`support.marks.${k}`)}: ${n[k]}`} />)}
                      </div>
                      <div className="flex flex-wrap gap-1 text-[11px]">
                        {MARKS.map((k) => n[k] > 0 && <span key={k} className={`px-1.5 py-0.5 rounded-md border ${MARK_STYLE[k].off}`}>{t(`support.marks.${k}`)}: <b>{n[k]}</b></span>)}
                        {size - MARKS.reduce((x, k) => x + n[k], 0) > 0 && <span className="px-1.5 py-0.5 rounded-md border border-dashed border-slate-300 text-slate-500">{t('support.att.unmarked')}: {size - MARKS.reduce((x, k) => x + n[k], 0)}</span>}
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-50">
                    <span>{t('support.att.cycleSoFar', { taken, written, due: days.length })} · <span className={rateTone(rate)}>{rate == null ? '—' : `${rate}%`}</span>{r != null && <> · {t('support.att.todayRate')} <span className={rateTone(r)}>{r}%</span></>}</span>
                    {s && <button type="button" onClick={() => setOpen(open === key ? '' : key)} className="text-primary flex items-center gap-0.5">{t('support.att.details')}{open === key ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}</button>}
                  </div>
                  {open === key && opened && (
                    <ul className="text-sm space-y-1 pt-1">
                      {Object.entries(opened.marks).map(([sid, m]) => <li key={sid} className="flex items-center gap-2"><span className={`px-2 py-0.5 rounded-md border text-xs ${MARK_STYLE[m.s]?.on || ''}`}>{t(`support.marks.${m.s}`)}</span>{studentName[sid] || sid}{m.note && <span className="text-xs text-slate-500">— {m.note}</span>}</li>)}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
          {!cards.length && <p className="text-center text-sm text-slate-400 py-6">{t('support.att.noCards')}</p>}
        </>
      )}

      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm">
        <button type="button" onClick={() => setShowGrid(!showGrid)} className="w-full px-4 py-3 flex items-center justify-between text-sm font-bold text-slate-800">{t('support.att.fullRecord')}{showGrid ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}</button>
        {showGrid && (
          <div className="overflow-x-auto border-t border-slate-100">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs"><tr><th className="px-3 py-2 text-start">{t('support.att.day')}</th>{data.groups.map((g) => <th key={g.id} className="px-3 py-2 text-start whitespace-nowrap">{g.name}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {days.map((d) => (
                  <tr key={d}>
                    <td className="px-3 py-2 whitespace-nowrap" dir="ltr">{d}{d === today && <span className="text-primary text-xs"> ●</span>}</td>
                    {data.groups.map((g) => {
                      const s = byKey[`${d}_${g.id}`];
                      return (
                        <td key={g.id} className="px-3 py-2">
                          {s ? (
                            <button type="button" onClick={() => { setDay(d); setOpen(`${d}_${g.id}`); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="flex gap-1 text-xs" title={`${t(`support.att.kind.${s.byKind || 'supervisor'}`)}: ${s.byName}`}>
                              <Pill className="bg-emerald-50 text-emerald-700 border-emerald-200">{count(s, 'P') + count(s, 'L') + count(s, 'D')}</Pill>
                              {count(s, 'A') + count(s, 'E') + count(s, 'S') > 0 && <Pill className="bg-rose-50 text-rose-700 border-rose-200">{count(s, 'A') + count(s, 'E') + count(s, 'S')}</Pill>}
                              {!lessonByKey[`${d}_${g.id}`] && <span className="text-amber-600" title={t('support.att.teacherNot')}>!</span>}
                            </button>
                          ) : <span className={`text-xs ${d < today ? 'text-amber-700' : 'text-slate-400'}`}>{d < today ? t('support.att.notTaken') : '—'}</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
        <p className="font-bold text-slate-800 mb-2 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 text-rose-600" />{t('support.att.mostAbsent')}</p>
        {absentees.length ? (
          <table className="w-full text-sm"><tbody>{absentees.map((s) => <tr key={s.id} className="border-t border-slate-50"><td className="py-1.5">{s.name}</td><td className="text-xs text-slate-500">{groupNames(s, groupName)}</td><td className="text-rose-700 font-bold">{absentText(s.att, t)}</td><td className="text-xs text-slate-500">{attRate(s.att)}%</td><td className="text-xs text-slate-400" dir="ltr">{s.att.lastAbsent || ''}</td></tr>)}</tbody></table>
        ) : <p className="text-sm text-emerald-700">{t('support.att.noAbsence')}</p>}
      </section>
    </div>
  );
}
