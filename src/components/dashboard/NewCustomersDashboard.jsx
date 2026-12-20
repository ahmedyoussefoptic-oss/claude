import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { format, addDays, startOfDay, endOfDay, startOfMonth, isToday, isTomorrow } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { UserPlus, AlertTriangle, BellRing, CalendarCheck, UserX, PhoneOff, GraduationCap, Sparkles, ChevronLeft, Users } from 'lucide-react';
import { db } from '../../config/firebase';
import { useBranches } from '../../hooks/useOrgData';
import { useSlaSettings } from '../../utils/businessTime';
import { LEAD_STAGES, STAGE_COLORS, VISIT_STATUS_STYLES, usePlatformSettings, isSpecialLead, branchLabel, ENROLL_FOR, ENROLL_FOR_STYLES } from '../../config/platform';
import { leadOpen, stageOverdue, followUpOverdue, contactedLead, tsMs } from '../platform/leadUtils';
import { dayKeyOf } from '../platform/LeadVisits';
import { Tile, Pill } from '../platform/ui';
import PhoneLink from '../common/PhoneLink';
import { logLeadTouch } from '../../utils/leadContact';
import { headOf, studentsIn, tileSub, scheduledVisits } from '../../utils/leadCounts';
import HeadcountPanel from '../platform/HeadcountPanel';
import useAuthStore from '../../stores/useAuthStore';

const NO_ONE = '__none__';
const LTR = ({ children }) => <span dir="ltr">{children}</span>;

// «العملاء الجدد» on the home page: how many files there are, today's
// follow-up reminders, the coming visit appointments and, per customer-
// service agent, what she is following up — for the users of the platform.
export default function NewCustomersDashboard() {
  const { t, i18n } = useTranslation();
  const { user, userData } = useAuthStore();
  const dialled = (leadId) => () => logLeadTouch(leadId, 'DIAL', { byId: user?.uid, byName: userData?.name, text: t('platform.leads.touchText.DIAL') });
  const navigate = useNavigate();
  const dateLocale = i18n.language === 'ar' ? ar : enUS;
  const branches = useBranches();
  const branchName = (id) => branchLabel(id, branches.find((b) => b.id === id)?.name);
  const settings = usePlatformSettings();
  const slaCfg = useSlaSettings();
  const [leads, setLeads] = useState(null);
  const [visits, setVisits] = useState([]);
  const [branch, setBranch] = useState('');
  const [track, setTrack] = useState('GENERAL'); // GENERAL | SPECIAL | ALL — special education kept apart
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60e3); return () => clearInterval(id); }, []);

  useEffect(() => onSnapshot(collection(db, 'leads'), (s) => setLeads(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setLeads([])), []);
  useEffect(() => {
    const from = dayKeyOf(new Date());
    const to = dayKeyOf(addDays(new Date(), 6));
    return onSnapshot(query(collection(db, 'leadVisits'), where('dayKey', '>=', from), where('dayKey', '<=', to)),
      (s) => setVisits(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((v) => v.status !== 'CANCELLED')), () => {});
  }, []);

  const d = useMemo(() => {
    if (!leads) return null;
    const todayStart = startOfDay(now).getTime();
    const todayEnd = endOfDay(now).getTime();
    const weekStart = startOfDay(addDays(now, -6)).getTime();
    const monthStart = startOfMonth(now).getTime();
    const inTrack = (l) => track === 'ALL' || isSpecialLead(l) === (track === 'SPECIAL');
    const list = leads.filter((l) => (!branch || l.branch === branch) && inTrack(l));
    const byId = Object.fromEntries(leads.map((l) => [l.id, l]));
    const vis = visits.filter((v) => (!branch || v.branch === branch) && (!byId[v.leadId] || inTrack(byId[v.leadId]))).sort((a, b) => tsMs(a.at) - tsMs(b.at));
    const open = list.filter(leadOpen);
    const late = (l) => stageOverdue(l, settings, slaCfg, now) || followUpOverdue(l, now);
    const followAt = (l) => tsMs(l.nextFollowUp);
    const dueToday = (l) => followAt(l) >= todayStart && followAt(l) <= todayEnd;
    const created = (l) => tsMs(l.createdAt);
    const noContact = (l) => !contactedLead(l);
    const enrolledMonth = (l) => l.stage === 'ENROLLED' && tsMs(l.enrolledAt) >= monthStart;
    const ownerOf = (l) => (l?.assignedToName ? l.assignedToName : NO_ONE);
    const visitOwner = (v) => (byId[v.leadId]?.assignedToName || v.assignedToName || NO_ONE);
    const visitsToday = vis.filter((v) => v.dayKey === dayKeyOf(new Date(now)));

    // Today's reminders: follow-ups due today and the ones already past.
    const reminders = open.filter((l) => followAt(l) > 0 && followAt(l) <= todayEnd).sort((a, b) => followAt(a) - followAt(b));

    // Per agent.
    const staff = new Map();
    const row = (name) => {
      if (!staff.has(name)) staff.set(name, { name, open: 0, newWeek: 0, dueToday: 0, overdue: 0, visits: 0, visitsToday: 0, noContact: 0, enrolled: 0, lastContact: 0 });
      return staff.get(name);
    };
    // Counted in students, like every other new-customer figure (a family file counts each child).
    list.forEach((l) => {
      const r = row(ownerOf(l));
      const w = studentsIn(l);
      if (created(l) >= weekStart) r.newWeek += w;
      if (enrolledMonth(l)) r.enrolled += w;
      r.lastContact = Math.max(r.lastContact, tsMs(l.lastContactAt));
      if (!leadOpen(l)) return;
      r.open += w;
      if (dueToday(l)) r.dueToday += w;
      if (late(l)) r.overdue += w;
      if (noContact(l)) r.noContact += w;
    });
    vis.forEach((v) => { const r = row(visitOwner(v)); r.visits++; if (visitsToday.includes(v)) r.visitsToday++; });
    const staffRows = [...staff.values()].filter((r) => r.open || r.visits || r.newWeek || r.enrolled)
      .sort((a, b) => (a.name === NO_ONE) - (b.name === NO_ONE) || b.overdue - a.overdue || b.dueToday - a.dueToday || b.open - a.open);

    return {
      // Each figure in students ({ families, students }); the tile shows the students with the families under them.
      list,
      sched: (() => { const next = {}; vis.filter((v) => v.leadId && ['REQUESTED', 'SCHEDULED', 'CONFIRMED'].includes(v.status)).forEach((v) => { if (!next[v.leadId] || tsMs(v.at) < tsMs(next[v.leadId].at)) next[v.leadId] = v; }); return scheduledVisits(list, next, vis.filter((v) => ['REQUESTED', 'SCHEDULED', 'CONFIRMED'].includes(v.status))); })(),
      open: headOf(open),
      newToday: headOf(list.filter((l) => created(l) >= todayStart)),
      newWeek: headOf(list.filter((l) => created(l) >= weekStart)),
      dueToday: headOf(open.filter(dueToday)),
      overdue: headOf(open.filter(late)),
      unassigned: headOf(open.filter((l) => !l.assignedTo && !l.assignedToName)),
      noContact: headOf(open.filter(noContact)),
      enrolledMonth: headOf(list.filter(enrolledMonth)),
      visitsToday: visitsToday.length,
      visitsAttended: visitsToday.filter((v) => v.status === 'ATTENDED').length,
      visitsLeft: visitsToday.filter((v) => ['SCHEDULED', 'CONFIRMED', 'REQUESTED', 'ARRIVED'].includes(v.status)).length,
      reminders, visits: vis, staffRows, byId, ownerOf, visitOwner, late, todayStart,
      stages: LEAD_STAGES.filter((s) => s !== 'ENROLLED').map((s) => [s, headOf(open.filter((l) => l.stage === s && !l.sideStatus)).students]),
      side: headOf(open.filter((l) => l.sideStatus)).students,
      enroll: [...ENROLL_FOR, 'NONE'].map((k) => {
        const of = (l) => (l.enrollFor || 'NONE') === k;
        return [k, headOf(open.filter(of)).students, headOf(list.filter((l) => of(l) && l.stage === 'ENROLLED')).students];
      }),
    };
  }, [leads, visits, branch, track, settings, slaCfg, now]);

  if (!d) return null;
  const openLead = (id) => id && navigate(`/platform/leads?openId=${id}`);
  const who = (name) => (name === NO_ONE ? <span className="text-rose-600">{t('dashboard.leads.unassignedName')}</span> : name);
  const dayLabel = (ms) => (isToday(ms) ? t('dashboard.leads.today') : isTomorrow(ms) ? t('dashboard.leads.tomorrow') : format(ms, 'EEEE d MMMM', { locale: dateLocale }));
  const time = (ms) => format(ms, 'h:mm a', { locale: dateLocale });
  const grades = (l) => (l?.students || []).map((s) => [s.name, s.grade].filter(Boolean).join(' ')).filter(Boolean).join('، ');
  const maxStage = Math.max(1, ...d.stages.map(([, n]) => n));
  const visitDays = [...new Set(d.visits.map((v) => v.dayKey))];
  const th = 'px-3 py-2 text-start font-medium whitespace-nowrap';
  const td = 'px-3 py-2 tabular-nums';

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-400 uppercase tracking-wide flex items-center gap-1.5"><UserPlus className="w-4 h-4" />{t('dashboard.leads.title')}</h2>
          <p className="text-xs text-slate-400 mt-0.5">{t('dashboard.leads.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-slate-100 rounded-lg p-0.5">
            {[['GENERAL', 'trackGeneral', 'bg-white shadow-sm text-primary'], ['SPECIAL', 'trackSpecial', 'bg-violet-600 text-white'], ['ALL', 'trackAll', 'bg-white shadow-sm text-slate-700']].map(([k, label, on]) => (
              <button key={k} type="button" onClick={() => setTrack(k)} className={`px-3 py-1 rounded-md text-xs font-medium ${track === k ? on : k === 'SPECIAL' ? 'text-violet-700' : 'text-slate-600'}`}>{t(`platform.leads.${label}`)}</button>
            ))}
          </div>
          {branches.length > 1 && (
            <select value={branch} onChange={(e) => setBranch(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white">
              <option value="">{t('common.allBranches')}</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{branchLabel(b.id, b.name)}</option>)}
            </select>
          )}
          <button type="button" onClick={() => navigate('/platform/leads')} className="text-sm text-primary font-medium flex items-center gap-1 hover:underline">{t('dashboard.leads.openAll')}<ChevronLeft className="w-4 h-4 ltr:rotate-180" /></button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <Tile label={t('dashboard.leads.open')} value={d.open.students} sub={tileSub(t, d.open)} icon={UserPlus} tone="text-sky-700" onClick={() => navigate('/platform/leads')} />
        <Tile label={t('dashboard.leads.newToday')} value={d.newToday.students} sub={`${tileSub(t, d.newToday)} · ${t('dashboard.leads.newWeekSub', { n: d.newWeek.students })}`} icon={Sparkles} tone="text-indigo-700" />
        <Tile label={t('dashboard.leads.dueToday')} value={d.dueToday.students} sub={tileSub(t, d.dueToday)} icon={BellRing} tone="text-amber-600" />
        <Tile label={t('dashboard.leads.overdue')} value={d.overdue.students} sub={tileSub(t, d.overdue)} icon={AlertTriangle} tone={d.overdue.students ? 'text-rose-600' : 'text-slate-900'} />
        <Tile label={t('dashboard.leads.visitsToday')} value={d.visitsToday} sub={t('dashboard.leads.visitsSub', { a: d.visitsAttended, r: d.visitsLeft })} icon={CalendarCheck} tone="text-cyan-700" onClick={() => navigate('/platform/leads?view=visits')} />
        <Tile label={t('dashboard.leads.unassigned')} value={d.unassigned.students} sub={tileSub(t, d.unassigned)} icon={UserX} tone={d.unassigned.students ? 'text-rose-600' : 'text-slate-900'} />
        <Tile label={t('dashboard.leads.noContact')} value={d.noContact.students} sub={`${tileSub(t, d.noContact)} · ${t('dashboard.leads.noContactSub')}`} icon={PhoneOff} tone={d.noContact.students ? 'text-orange-600' : 'text-slate-900'} />
        <Tile label={t('dashboard.leads.enrolledMonth')} value={d.enrolledMonth.students} sub={tileSub(t, d.enrolledMonth)} icon={GraduationCap} tone="text-emerald-700" />
      </div>
      <HeadcountPanel leads={d.list} sched={d.sched} collapsible defaultOpen={false} />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500 font-medium">{t('platform.enrollFor.title')}:</span>
        {d.enroll.map(([k, openN, enrolledN]) => (
          <Pill key={k} className={ENROLL_FOR_STYLES[k] || 'bg-slate-100 text-slate-600 border-slate-200'}>{t(`platform.enrollFor.${k}`)} — {t('platform.enrollFor.counts', { open: openN, enrolled: enrolledN })}</Pill>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Today's reminders */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100">
            <p className="font-bold text-slate-800 text-sm flex items-center gap-1.5"><BellRing className="w-4 h-4 text-amber-500" />{t('dashboard.leads.remindersTitle')} <span className="text-slate-400 font-normal">({d.reminders.length})</span></p>
            <p className="text-xs text-slate-400 mt-0.5">{t('dashboard.leads.remindersHint')}</p>
          </div>
          {d.reminders.length === 0 ? <p className="py-8 text-center text-sm text-emerald-700">{t('dashboard.leads.noReminders')}</p> : (
            <ul className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {d.reminders.slice(0, 60).map((l) => {
                const at = tsMs(l.nextFollowUp);
                const past = at < d.todayStart;
                const lateNow = at < now;
                return (
                  <li key={l.id} onClick={() => openLead(l.id)} className={`px-4 py-2.5 flex items-start gap-3 cursor-pointer hover:bg-slate-50 ${past ? 'bg-rose-50/40' : ''}`}>
                    <div className={`w-20 shrink-0 text-xs font-medium ${lateNow ? 'text-rose-600' : 'text-slate-600'}`}>
                      <LTR>{time(at)}</LTR>
                      {past && <p className="text-[11px] font-normal"><LTR>{format(at, 'dd/MM')}</LTR></p>}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900 flex flex-wrap items-center gap-x-2 gap-y-1">{l.parentName}<PhoneLink phone={l.phone} onCall={dialled(l.id)} className="text-xs font-normal text-slate-500" /></p>
                      <p className="text-xs text-slate-500 truncate">{[grades(l), branchName(l.branch)].filter(Boolean).join(' · ')}</p>
                      <p className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 mt-0.5">
                        <span className="inline-flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${STAGE_COLORS[l.stage]}`} />{t(`platform.leads.stages.${l.stage}`)}</span>
                        <span className="inline-flex items-center gap-1"><Users className="w-3 h-3" />{who(d.ownerOf(l))}</span>
                        {lateNow && <span className="text-rose-600 font-medium">{t('dashboard.leads.lateTag')}</span>}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Visit appointments, today and the next 6 days */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100">
            <p className="font-bold text-slate-800 text-sm flex items-center gap-1.5"><CalendarCheck className="w-4 h-4 text-cyan-600" />{t('dashboard.leads.visitsTitle')} <span className="text-slate-400 font-normal">({d.visits.length})</span></p>
            <p className="text-xs text-slate-400 mt-0.5">{t('dashboard.leads.visitsHint')}</p>
          </div>
          {d.visits.length === 0 ? <p className="py-8 text-center text-sm text-slate-400">{t('dashboard.leads.noVisits')}</p> : (
            <div className="max-h-[420px] overflow-y-auto">
              {visitDays.map((day) => {
                const dayVisits = d.visits.filter((v) => v.dayKey === day);
                return (
                  <div key={day}>
                    <p className="px-4 py-1.5 bg-slate-50 text-xs font-bold text-slate-600 sticky top-0">{dayLabel(tsMs(dayVisits[0].at) || new Date(`${day}T12:00:00`).getTime())} <span className="font-normal text-slate-400">({dayVisits.length})</span></p>
                    <ul className="divide-y divide-slate-100">
                      {dayVisits.map((v) => {
                        const lead = d.byId[v.leadId];
                        return (
                          <li key={v.id} onClick={() => openLead(v.leadId)} className="px-4 py-2.5 flex items-start gap-3 cursor-pointer hover:bg-slate-50">
                            <div className="w-20 shrink-0 text-xs font-medium text-slate-700">{v.at?.toDate && <LTR>{time(tsMs(v.at))}</LTR>}</div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-slate-900 flex flex-wrap items-center gap-x-2 gap-y-1">{v.parentName || lead?.parentName}<PhoneLink phone={v.phone || lead?.phone} onCall={dialled(v.leadId)} className="text-xs font-normal text-slate-500" /></p>
                              <p className="text-xs text-slate-500 truncate">{[t(`platform.visits.types.${v.type}`, v.type || ''), branchName(v.branch), grades(lead)].filter(Boolean).join(' · ')}</p>
                              <p className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-2 mt-0.5">
                                <Pill className={VISIT_STATUS_STYLES[v.status]}>{t(`platform.visits.statuses.${v.status}`)}</Pill>
                                <span className="inline-flex items-center gap-1"><Users className="w-3 h-3" />{who(d.visitOwner(v))}</span>
                                {['SCHEDULED', 'CONFIRMED'].includes(v.status) && (v.reminderCount > 0
                                  ? <span className="text-emerald-700">{t('dashboard.leads.reminded')}</span>
                                  : <span className="text-amber-700">{t('platform.visits.notReminded')}</span>)}
                              </p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Who follows up what */}
        <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-100">
            <p className="font-bold text-slate-800 text-sm flex items-center gap-1.5"><Users className="w-4 h-4 text-primary" />{t('dashboard.leads.staffTitle')}</p>
            <p className="text-xs text-slate-400 mt-0.5">{t('dashboard.leads.staffHint')}</p>
          </div>
          {d.staffRows.length === 0 ? <p className="py-8 text-center text-sm text-slate-400">{t('dashboard.leads.noStaff')}</p> : (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs">
                <tr>{['agent', 'open', 'dueToday', 'overdue', 'visits', 'noContact', 'newWeek', 'enrolled', 'lastContact'].map((k) => <th key={k} className={th}>{t(`dashboard.leads.col.${k}`)}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {d.staffRows.map((r) => (
                  <tr key={r.name} className={r.name === NO_ONE ? 'bg-rose-50/40' : ''}>
                    <td className="px-3 py-2 font-medium text-slate-900 whitespace-nowrap">{who(r.name)}</td>
                    <td className={td}>{r.open}</td>
                    <td className={`${td} ${r.dueToday ? 'text-amber-700 font-bold' : 'text-slate-400'}`}>{r.dueToday}</td>
                    <td className={`${td} ${r.overdue ? 'text-rose-600 font-bold' : 'text-slate-400'}`}>{r.overdue}</td>
                    <td className={td}>{r.visits}{r.visitsToday > 0 && <span className="text-[11px] text-cyan-700"> ({t('dashboard.leads.todayN', { n: r.visitsToday })})</span>}</td>
                    <td className={`${td} ${r.noContact ? 'text-orange-600 font-bold' : 'text-slate-400'}`}>{r.noContact}</td>
                    <td className={td}>{r.newWeek}</td>
                    <td className={`${td} text-emerald-700`}>{r.enrolled}</td>
                    <td className="px-3 py-2 text-xs text-slate-500 whitespace-nowrap">{r.lastContact ? <LTR>{format(r.lastContact, 'dd/MM h:mm a', { locale: dateLocale })}</LTR> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Open files by stage */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
          <p className="font-bold text-slate-800 text-sm mb-3">{t('dashboard.leads.stagesTitle')}</p>
          <div className="space-y-2">
            {d.stages.map(([s, n]) => (
              <div key={s} className="flex items-center gap-2 text-xs">
                <span className="w-28 shrink-0 text-slate-600 flex items-center gap-1.5"><span className={`w-2 h-2 rounded-full ${STAGE_COLORS[s]}`} />{t(`platform.leads.stages.${s}`)}</span>
                <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${STAGE_COLORS[s]}`} style={{ width: `${(n / maxStage) * 100}%` }} /></div>
                <span className="w-8 text-end tabular-nums text-slate-700 font-medium">{n}</span>
              </div>
            ))}
            {d.side > 0 && <p className="text-[11px] text-slate-400 pt-1">{t('dashboard.leads.sideNote', { n: d.side })}</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
