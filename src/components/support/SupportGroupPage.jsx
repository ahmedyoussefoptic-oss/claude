import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Printer, Users, DoorOpen, UserCheck, GraduationCap, Loader2, BookOpen, LogOut, Trash2, Lock, Unlock } from 'lucide-react';
import { closeGroups, deleteGroups } from './groupClose';
import { CURRICULUM_STYLE, attRate, attendedCount, absentCount, hasClasses, inGroup, groupsOf, callSupport, riyadhDay, MARKS, MARK_STYLE, roundLabel, RATINGS, RATING_STYLE, FINAL_STYLE, typeLabel, typeStyle } from '../../config/support';
import RoundPill from './RoundPill';
import StudentPhone from './StudentPhone';
import { printPage, escapeHtml as esc } from '../../utils/printPage';
import { Pill, btn } from '../platform/ui';
import { NameEn } from './StudentName';
import SubjectsModal from './SubjectsModal';

const STAGES = ['KG', 'PRIMARY', 'MIDDLE', 'SECONDARY', 'OTHER'];
// «G4», «4», «KG2» → its stage: KG, 1–6 primary, 7–9 middle, 10–12 secondary.
const stageOf = (grade) => {
  const g = String(grade || '').trim();
  if (/kg|روض|تمهيد/i.test(g)) return 'KG';
  const n = Number((g.match(/\d+/) || [])[0]);
  if (!n) return 'OTHER';
  return n <= 6 ? 'PRIMARY' : n <= 9 ? 'MIDDLE' : n <= 12 ? 'SECONDARY' : 'OTHER';
};
const byGrade = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true });
const RATING_SIGN = { EXCELLENT: '★', GOOD: '✓', WEAK: '!' };

// One support group on its own page: its details and its (consented)
// students, split by stage and then by grade, with their attendance totals
// and their mark at each of the group's classes so far; what the teacher
// wrote (the class teachers' link): each class's topic, each student's
// rating at it, and the final evaluation.
export default function SupportGroupPage({ data, group: g, branchName, onBack, reload }) {
  const { t, i18n } = useTranslation();
  const c = data.cycle;
  const supName = data.supervisors.find((s) => s.id === g.supervisorId)?.name || '';
  const [sessions, setSessions] = useState(null);
  const [lessonList, setLessonList] = useState([]);
  const [subjectsFor, setSubjectsFor] = useState(null);
  const [busy, setBusy] = useState('');
  const manage = c.canManage;
  const groupName = useMemo(() => Object.fromEntries(data.groups.map((x) => [x.id, x.name])), [data.groups]);
  // One student out of this group only (their other groups stay), or off the cycle's list.
  const studentAct = async (s, action, extra = {}) => {
    if (action === 'leaveGroup' && !window.confirm(t('support.groups.leaveConfirm', { name: s.name, group: g.name }))) return;
    if (action === 'remove') {
      if (!window.confirm(t('support.act.removeConfirm', { n: 1 }))) return;
      if (hasClasses(s) && !window.confirm(t('support.act.removeAttendedConfirm', { n: 1, names: s.name }))) return;
    }
    setBusy(`${action}:${s.id}`);
    try { await callSupport('supportAction', { id: c.id, action, studentIds: [s.id], groupId: g.id, force: action === 'remove', ...extra }); await reload?.(); } catch (err) { window.alert(err.message); } finally { setBusy(''); }
  };
  useEffect(() => {
    callSupport('supportAttendance', { id: c.id }).then((r) => { setSessions(r.sessions || []); setLessonList(r.lessons || []); }).catch(() => setSessions([]));
  }, [c.id]);
  const lessons = useMemo(() => lessonList.filter((x) => x.groupId === g.id).sort((a, b) => a.day.localeCompare(b.day)), [lessonList, g.id]);
  // One student's ratings: { day, topic, r, note } at the classes the teacher wrote.
  const ratingsOf = (st) => lessons.map((l) => ({ day: l.day, subject: l.subject, topic: l.topic, ...(l.ratings?.[st.studentId] || {}) }));
  const ratingTitle = (x) => [x.day, x.subject, x.topic, x.r ? t(`support.ratings.${x.r}`) : t('support.groups.notRated'), x.note].filter(Boolean).join(' — ');
  const finalText = (s) => (s.final ? `${t(`support.finals.${s.final.r}`)}${s.final.note ? ` — ${s.final.note}` : ''}` : '');
  const today = riyadhDay();
  const days = useMemo(() => c.sessions.filter((d) => d <= today), [c.sessions, today]);
  const byDay = useMemo(() => Object.fromEntries((sessions || []).filter((x) => x.groupId === g.id).map((x) => [x.day, x])), [sessions, g.id]);
  // One student's classes: { day, s } — s a mark, '' unmarked, null not taken.
  const marksOf = (st) => days.map((day) => { const x = byDay[day]; return { day, s: x ? x.marks?.[st.studentId]?.s || '' : null }; });
  const markLetter = (k) => (k === 'S' ? t('support.marksLetter.S') : t(`support.marks.${k}`).charAt(0));
  const list = useMemo(() => data.students.filter((s) => inGroup(s, g.id) && s.status === 'CONSENTED'), [data, g.id]);
  const stages = useMemo(() => STAGES.map((st) => {
    const inStage = list.filter((s) => stageOf(s.grade) === st);
    const grades = [...new Set(inStage.map((s) => s.grade || ''))].sort(byGrade)
      .map((gr) => ({ grade: gr, students: inStage.filter((s) => (s.grade || '') === gr).sort((a, b) => a.name.localeCompare(b.name, 'ar')) }));
    return { stage: st, count: inStage.length, grades };
  }).filter((x) => x.count), [list]);

  const rateText = (s) => { const r = attRate(s.att); return r == null ? '—' : `${r}%`; };
  // The group's curriculum, or — a group for both — its students' own, per row.
  const curName = (x) => (x ? t(`support.curriculum.${x}`) : '');
  const shared = [...new Set(list.map((s) => s.curriculum || ''))];
  const groupCur = g.curriculum || (shared.length === 1 ? shared[0] : '');
  const perRow = !g.curriculum && shared.length > 1;
  const info = [groupCur && `${t('support.curriculum.label')}: ${curName(groupCur)}`, g.subject && `${t('support.groups.subject')}: ${g.subject}`, g.grades?.length && `${t('support.groups.grades')}: ${g.grades.join('، ')}`,
    branchName(g.branch), g.room && `${t('support.groups.room')}: ${g.room}`, g.teacher && `${t('support.groups.teacher')}: ${g.teacher}`,
    `${t('support.groups.supervisor')}: ${supName || t('support.groups.noSupervisor')}`].filter(Boolean);

  const print = () => {
    const head = ['#', t('support.col.student'), t('support.col.grade'), ...(perRow ? [t('support.curriculum.label')] : []), t('support.marks.P'), t('support.marks.A'), t('support.col.rate'), ...(days.length ? [t('support.groups.attendance')] : []), ...(lessons.length ? [t('support.groups.perf')] : []), t('support.groups.final')];
    const rstrip = (s) => (lessons.length ? `<td class="m">${ratingsOf(s).map((x) => `<span class="k r${x.r || 'N'}" title="${esc(ratingTitle(x))}">${x.r ? RATING_SIGN[x.r] : '·'}</span>`).join('')}</td>` : '');
    const lessonTable = lessons.length ? `<h3>${esc(t('support.groups.lessons'))} (${lessons.length})</h3><table><thead><tr><th>${esc(t('support.groups.lessonDay'))}</th><th>${esc(t('support.cls.subject'))}</th><th>${esc(t('support.groups.lessonTopic'))}</th><th>${esc(t('support.groups.lessonNote'))}</th><th>${esc(t('support.groups.teacher'))}</th></tr></thead><tbody>${lessons.map((l) => `<tr><td><span dir="ltr">${esc(l.day)}</span></td><td>${esc(l.subject || '')}</td><td>${esc(l.topic)}</td><td>${esc(l.note || '')}</td><td>${esc(l.byName || '')}</td></tr>`).join('')}</tbody></table>` : '';
    const strip = (s) => (days.length ? `<td class="m">${marksOf(s).map((m) => `<span class="k k${m.s ?? 'N'}" title="${m.day}">${m.s ? esc(markLetter(m.s)) : m.s === '' ? '·' : '–'}</span>`).join('')}</td>` : '');
    const body = `<p class="meta">${esc(info.join(' · '))}</p><p class="meta">${esc(g.capacity ? t('support.groups.countOf', { n: list.length, cap: g.capacity }) : t('support.groups.count', { n: list.length }))}</p>
${stages.map((st) => `<h3>${esc(t(`support.groups.stages.${st.stage}`))} (${st.count})</h3>${st.grades.map((gr) => `<h4>${esc(gr.grade || '—')} (${gr.students.length})</h4><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${gr.students.map((s, i) => `<tr><td class="c">${i + 1}</td><td>${esc(s.name)}${s.round ? ` <small dir="ltr">(${esc(roundLabel(s.round))})</small>` : ''}</td><td><span dir="ltr">${esc(`${s.grade} ${s.className}`.trim())}</span></td>${perRow ? `<td>${esc(curName(s.curriculum) || '—')}</td>` : ''}<td class="c">${attendedCount(s.att)}</td><td class="c">${absentCount(s.att)}${s.att?.E > 0 ? `<br><small>${esc(t('support.excusedOf', { n: s.att.E }))}</small>` : ''}${s.att?.S > 0 ? `<br><small>${esc(t('support.dayAbsentOf', { n: s.att.S }))}</small>` : ''}</td><td class="c">${esc(rateText(s))}</td>${strip(s)}${rstrip(s)}<td>${esc(finalText(s))}</td></tr>`).join('')}</tbody></table>`).join('')}`).join('')}${lessonTable}`;
    printPage({
      title: g.name, subtitle: [c.title, typeLabel(g.type), curName(groupCur)].filter(Boolean).join(' · '), school: t('trips.print.school'), body, dir: i18n.dir(), lang: i18n.language,
      css: 'table{width:100%;border-collapse:collapse;margin:4px 0 10px}th,td{border:1px solid #cbd5e1;padding:3px 5px;text-align:start;font-size:9pt}th{background:#f1f5f9}h3{margin:12px 0 4px;color:#0369a1;font-size:12pt}h4{margin:6px 0 2px;font-size:10pt;color:#334155}.c{text-align:center}.meta{color:#475569;font-size:9pt;margin:0 0 4px}.m{white-space:nowrap}.k{display:inline-block;width:14px;text-align:center;font-size:8pt;border-radius:3px;margin:0 1px}.kP{background:#d1fae5;color:#047857}.kL{background:#fef3c7;color:#b45309}.kA{background:#ffe4e6;color:#be123c;font-weight:bold}.kE{background:#e2e8f0;color:#475569}.kS{background:#ffedd5;color:#c2410c}.kN,.k{color:#94a3b8}.rEXCELLENT{background:#d1fae5;color:#047857}.rGOOD{background:#e0f2fe;color:#0369a1}.rWEAK{background:#fef3c7;color:#b45309;font-weight:bold}',
      landscape: days.length > 8 || lessons.length > 0,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button type="button" onClick={onBack} className="text-sm text-primary flex items-center gap-1 mb-1"><ArrowRight className="w-4 h-4" />{t('support.groups.back')}</button>
          <h2 className="text-xl font-bold text-slate-900 flex flex-wrap items-center gap-2">{g.name}<Pill className={typeStyle(g.type)}>{typeLabel(g.type)}</Pill>{groupCur && <Pill className={CURRICULUM_STYLE[groupCur]}>{curName(groupCur)}</Pill>}</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 mt-1">
            {g.subject && <span className="flex items-center gap-1"><GraduationCap className="w-4 h-4 text-primary" />{g.subject}{g.grades?.length ? ` · ${g.grades.join('، ')}` : ''}</span>}
            <span className="flex items-center gap-1"><DoorOpen className="w-4 h-4 text-primary" />{[branchName(g.branch), g.room, g.teacher].filter(Boolean).join(' · ') || '—'}</span>
            <span className="flex items-center gap-1"><UserCheck className="w-4 h-4 text-primary" />{supName || <span className="text-amber-700">{t('support.groups.noSupervisor')}</span>}</span>
            <span className="flex items-center gap-1"><Users className="w-4 h-4 text-primary" />{g.capacity ? t('support.groups.countOf', { n: list.length, cap: g.capacity }) : t('support.groups.count', { n: list.length })}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {list.length > 0 && <button type="button" onClick={print} className={btn.ghost}><Printer className="w-4 h-4" />{t('support.groups.print')}</button>}
          {manage && (g.closed
            ? <button type="button" disabled={busy === 'group'} onClick={async () => { setBusy('group'); if (await closeGroups(t, c.id, [g], false)) await reload?.(); setBusy(''); }} className={`${btn.ghost} text-emerald-700`}><Unlock className="w-4 h-4" />{t('support.groups.reopen')}</button>
            : <button type="button" disabled={busy === 'group'} onClick={async () => { setBusy('group'); if (await closeGroups(t, c.id, [g], true)) await reload?.(); setBusy(''); }} className={btn.ghost}><Lock className="w-4 h-4" />{t('support.groups.close')}</button>)}
          {manage && <button type="button" disabled={busy === 'group'} onClick={async () => { setBusy('group'); if (await deleteGroups(t, c.id, [g])) { await reload?.(); onBack(); } setBusy(''); }} className={`${btn.ghost} text-rose-700 border-rose-200 hover:bg-rose-50`}><Trash2 className="w-4 h-4" />{t('support.groups.delete')}</button>}
        </div>
      </div>
      {g.closed && <p className="text-sm bg-slate-100 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 flex items-center gap-2"><Lock className="w-4 h-4" />{t('support.groups.closedBanner', { name: g.closedByName || '—' })}{g.closedAt ? <span dir="ltr">({new Date(g.closedAt).toISOString().slice(0, 10)})</span> : null}</p>}

      {list.length > 0 && days.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          {MARKS.map((k) => <span key={k} className="flex items-center gap-1"><span className={`w-5 h-5 rounded border flex items-center justify-center text-[11px] ${MARK_STYLE[k].on}`}>{markLetter(k)}</span>{t(`support.marks.${k}`)}</span>)}
          <span className="flex items-center gap-1"><span className="w-5 h-5 rounded border border-dashed border-slate-300 flex items-center justify-center text-slate-400">–</span>{t('support.att.notTaken')}</span>
          <span className="text-slate-400">· {t('support.groups.legend')}</span>
        </div>
      )}

      {lessons.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <p className="font-bold text-slate-900 flex items-center gap-2"><BookOpen className="w-4 h-4 text-primary" />{t('support.groups.lessons')} <span className="text-xs text-slate-500 font-normal">({lessons.length} / {days.length})</span></p>
          <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {[...lessons].reverse().map((l) => (
              <li key={l.id} className="py-1.5 text-sm flex flex-wrap gap-x-3 gap-y-0.5">
                <span className="text-xs text-slate-500 w-24 shrink-0" dir="ltr">{l.day}</span>
                {l.subject && <span className="text-xs px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600">{l.subject}</span>}
                <span className="font-medium text-slate-900">{l.topic}</span>
                {l.note && <span className="text-xs text-slate-500">— {l.note}</span>}
                <span className="text-xs text-slate-400 ms-auto">{l.byName}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 pt-1">
            {RATINGS.map((k) => <span key={k} className="flex items-center gap-1"><span className={`w-5 h-5 rounded border flex items-center justify-center text-[11px] ${RATING_STYLE[k].on}`}>{RATING_SIGN[k]}</span>{t(`support.ratings.${k}`)}</span>)}
          </div>
        </section>
      )}

      {(stages.length > 1 || list.some((s) => s.round)) && (
        <div className="flex flex-wrap gap-2">
          {stages.length > 1 && stages.map((st) => <Pill key={st.stage} className="bg-white text-slate-700 border-slate-200">{t(`support.groups.stages.${st.stage}`)}: {st.count}</Pill>)}
          {list.some((s) => s.round) && [...new Set(list.map((s) => s.round || 0))].sort().map((r) => <Pill key={`r${r}`} className="bg-white text-slate-700 border-slate-200">{r ? <span dir="ltr">{roundLabel(r)}</span> : t('support.round.untagged')}: {list.filter((s) => (s.round || 0) === r).length}</Pill>)}
        </div>
      )}

      {!list.length ? <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">{t('support.groups.noStudents')}</div> : stages.map((st) => (
        <section key={st.stage} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-bold text-slate-900">{t(`support.groups.stages.${st.stage}`)}</h3>
            <span className="text-xs text-slate-500">{t('support.groups.count', { n: st.count })}</span>
          </div>
          {st.grades.map((gr) => (
            <div key={gr.grade} className="border-b border-slate-100 last:border-0">
              <p className="px-4 pt-3 pb-1 text-sm font-semibold text-primary"><span dir="ltr">{gr.grade || '—'}</span> <span className="text-xs text-slate-500 font-normal">({gr.students.length})</span></p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-1.5 text-start w-10">#</th>
                      <th className="px-2 py-1.5 text-start">{t('support.col.student')}</th>
                      <th className="px-2 py-1.5 text-start">{t('support.col.grade')}</th>
                      <th className="px-2 py-1.5 text-center">{t('support.marks.P')}</th>
                      <th className="px-2 py-1.5 text-center">{t('support.marks.A')}</th>
                      <th className="px-2 py-1.5 text-center">{t('support.col.rate')}</th>
                      <th className="px-2 py-1.5 text-start">{t('support.groups.attendance')}</th>
                      {lessons.length > 0 && <th className="px-2 py-1.5 text-start">{t('support.groups.perf')}</th>}
                      <th className="px-2 py-1.5 text-start">{t('support.groups.final')}</th>
                      {manage && <th className="px-2 py-1.5" />}
                    </tr>
                  </thead>
                  <tbody>
                    {gr.students.map((s, i) => (
                      <tr key={s.id} className="border-t border-slate-100">
                        <td className="px-4 py-2 text-slate-400">{i + 1}</td>
                        <td className="px-2 py-2"><p className="font-medium text-slate-900">{s.name}{s.round > 0 && <RoundPill n={s.round} className="ms-1.5" />}</p><NameEn s={s} className="block text-xs text-slate-500" /><p className="text-xs text-slate-500" dir="ltr">{s.studentId}</p>{s.subjects?.length > 0 && <p className="text-xs text-slate-500">{s.subjects.join('، ')}</p>}{groupsOf(s).filter((x) => x !== g.id).length > 0 && <p className="text-[11px] text-sky-700">{t('support.groups.alsoIn')}: {groupsOf(s).filter((x) => x !== g.id).map((x) => groupName[x]).filter(Boolean).join('، ')}</p>}<StudentPhone phone={s.phone} /></td>
                        <td className="px-2 py-2 text-slate-600"><span dir="ltr">{`${s.grade} ${s.className}`.trim()}</span></td>
                        <td className="px-2 py-2 text-center text-emerald-700">{attendedCount(s.att)}</td>
                        <td className={`px-2 py-2 text-center ${absentCount(s.att) ? 'text-rose-700 font-bold' : 'text-slate-400'}`}>{absentCount(s.att)}{s.att?.E > 0 && <span className="block text-[11px] font-normal text-amber-700">{t('support.excusedOf', { n: s.att.E })}</span>}{s.att?.S > 0 && <span className="block text-[11px] font-normal text-orange-700">{t('support.dayAbsentOf', { n: s.att.S })}</span>}</td>
                        <td className="px-2 py-2 text-center">{rateText(s)}</td>
                        <td className="px-2 py-2">
                          {!sessions ? <Loader2 className="w-4 h-4 animate-spin text-slate-300" />
                            : !days.length ? <span className="text-xs text-slate-400">{t('support.groups.noSessions')}</span>
                              : (
                                <div className="flex flex-wrap gap-1 min-w-[8rem]">
                                  {marksOf(s).map((m) => (
                                    <span key={m.day} title={`${m.day} — ${m.s ? t(`support.marks.${m.s}`) : m.s === '' ? t('support.groups.notMarked') : t('support.groups.notTaken')}`}
                                      className={`w-6 h-6 rounded border flex items-center justify-center text-[11px] font-bold ${m.s ? MARK_STYLE[m.s].on : m.s === '' ? 'border-slate-200 text-slate-400' : 'border-dashed border-slate-300 text-slate-300'}`}>
                                      {m.s ? markLetter(m.s) : m.s === '' ? '·' : '–'}
                                    </span>
                                  ))}
                                </div>
                              )}
                        </td>
                        {lessons.length > 0 && (
                          <td className="px-2 py-2">
                            <div className="flex flex-wrap gap-1 min-w-[6rem]">
                              {ratingsOf(s).map((x) => (
                                <span key={x.day} title={ratingTitle(x)} className={`w-6 h-6 rounded border flex items-center justify-center text-[11px] font-bold ${x.r ? RATING_STYLE[x.r].on : 'border-slate-200 text-slate-300'}`}>{x.r ? RATING_SIGN[x.r] : '·'}</span>
                              ))}
                            </div>
                          </td>
                        )}
                        <td className="px-2 py-2 text-xs">
                          {s.final ? <span title={[s.final.note, s.final.byName].filter(Boolean).join(' — ')} className={`inline-block px-2 py-0.5 rounded-full border ${FINAL_STYLE[s.final.r]?.pill || ''}`}>{t(`support.finals.${s.final.r}`)}</span> : <span className="text-slate-300">—</span>}
                          {s.final?.note && <p className="text-[11px] text-slate-500 mt-0.5 max-w-48">{s.final.note}</p>}
                        </td>
                        {manage && (
                          <td className="px-2 py-2 whitespace-nowrap">
                            <span className="flex gap-1">
                              <button type="button" title={t('support.subj.button')} disabled={!!busy} onClick={() => setSubjectsFor([s])} className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-60"><BookOpen className="w-3.5 h-3.5" /></button>
                              <button type="button" title={t('support.groups.leave')} disabled={!!busy} onClick={() => studentAct(s, 'leaveGroup')} className="p-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 disabled:opacity-60">{busy === `leaveGroup:${s.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}</button>
                              <button type="button" title={t('support.act.remove')} disabled={!!busy} onClick={() => studentAct(s, 'remove')} className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-60">{busy === `remove:${s.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}</button>
                            </span>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      ))}
      {subjectsFor && <SubjectsModal cycleId={c.id} students={subjectsFor} onClose={() => setSubjectsFor(null)} onDone={async () => { setSubjectsFor(null); await reload?.(); }} />}
    </div>
  );
}
