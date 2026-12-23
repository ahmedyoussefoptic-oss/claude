import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { collection, onSnapshot, query, orderBy, where } from 'firebase/firestore';
import { UserPlus, Plus, Loader2, Search, LayoutGrid, List, FileBarChart, AlertTriangle, CalendarClock, GraduationCap, TrendingUp, CalendarCheck, ArrowDownUp, Users } from 'lucide-react';
import { format, isThisWeek, isThisMonth } from 'date-fns';
import { db } from '../../config/firebase';
import { useBranches, useDepartments } from '../../hooks/useOrgData';
import { schoolStageOf, studentSearchText, studentCount as cnt } from '../../utils/leadStudents';
import { headOf, scheduledVisits, familyIndex } from '../../utils/leadCounts';
import { dupIndex } from '../../utils/leadDupes';
import HeadcountPanel from '../../components/platform/HeadcountPanel';
import { useSlaSettings } from '../../utils/businessTime';
import { LEAD_STAGES, LEAD_SOURCES, INTEREST_STYLES, STAGE_COLORS, SIDE_STYLES, SPECIAL_ED_STYLE, usePlatformSettings, branchLabel, isSpecialLead, ENROLL_FOR, ENROLL_FOR_STYLES, INTEREST_KEYS, interestOf, useSavedJoinLinks, matchesJoinLink, joinLinkName } from '../../config/platform';
import { Tile, Pill, btn } from '../../components/platform/ui';
import LeadForm from '../../components/platform/LeadForm';
import LeadDetails from '../../components/platform/LeadDetails';
import LeadsReport from '../../components/platform/LeadsReport';
import LeadsOverview from '../../components/platform/LeadsOverview';
import InterestSplit from '../../components/platform/InterestSplit';
import JoinLinksMenu from '../../components/platform/JoinLinksMenu';
import { LeadVisitsDay, dayKeyOf } from '../../components/platform/LeadVisits';
import { leadOpen, stageOverdue, followUpOverdue, onSiteNow, contactedLead, docsIncomplete, missingDocs, tsMs } from '../../components/platform/leadUtils';
import PageHero from '../../components/common/PageHero';
import PhoneLink from '../../components/common/PhoneLink';
import NoAnswerWaButton from '../../components/platform/NoAnswerWaButton';
import BulkAssignBar from '../../components/platform/BulkAssignBar';
import { logLeadTouch } from '../../utils/leadContact';
import useAuthStore from '../../stores/useAuthStore';

// العملاء الجدد — every enquiry about enrolling becomes a file that moves
// through nine stages until the student is enrolled (or is closed with a
// documented reason), with a mandatory next follow-up.
export default function Leads() {
  const { t } = useTranslation();
  const { user, userData } = useAuthStore();
  const branches = useBranches();
  const departments = useDepartments();
  const deptName = (id) => departments.find((d) => d.id === id)?.name || id || '';
  const stageLabel = (k) => t(`platform.leads.schoolStage.${k}`);
  // stage · curriculum · national ID of one student, for the cards and the list
  const studentMeta = (s) => [s.grade ? stageLabel(schoolStageOf(s.grade)) : '', deptName(s.curriculum), s.nationalId].filter(Boolean);
  const branchName = (id) => branchLabel(id, branches.find((b) => b.id === id)?.name);
  const settings = usePlatformSettings();
  const slaCfg = useSlaSettings();
  const [leads, setLeads] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [view, setView] = useState(() => (searchParams.get('view') === 'visits' ? 'visits' : 'board'));
  const [visitsToday, setVisitsToday] = useState([]);
  const [upcoming, setUpcoming] = useState({}); // leadId → the family's next booked visit (today or later)
  const [track, setTrack] = useState('GENERAL'); // GENERAL | SPECIAL | ALL — special education kept apart from general education
  const [branch, setBranch] = useState('');
  const [source, setSource] = useState('');
  const savedLinks = useSavedJoinLinks();
  const [assignee, setAssignee] = useState('');
  const [enrollFor, setEnrollFor] = useState(''); // '' = all, NONE = not recorded
  const [stage, setStage] = useState(''); // '' = every stage (classify the list by stage)
  const [stageSort, setStageSort] = useState(false); // list view: order the files by their stage
  const [interest, setInterest] = useState(''); // '' = all, NONE = not recorded
  const [term, setTerm] = useState('');
  const [quick, setQuick] = useState('OPEN'); // OPEN | OVERDUE | FOLLOWUP_TODAY | WAITLIST | ENROLLED | LOST | CLOSED | ALL
  const [showForm, setShowForm] = useState(false);
  const [picked, setPicked] = useState([]); // ids selected in the list for a bulk hand-over
  const openId = searchParams.get('openId');
  const setOpenId = (id) => setSearchParams(id ? { openId: id } : {});

  useEffect(() => onSnapshot(query(collection(db, 'leads'), orderBy('createdAt', 'desc')), (snap) => {
    setLeads(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }, () => setLeads([])), []);
  useEffect(() => onSnapshot(query(collection(db, 'leadVisits'), where('dayKey', '==', dayKeyOf(new Date()))), (snap) => {
    setVisitsToday(snap.docs.map((d) => d.data()).filter((v) => v.status !== 'CANCELLED'));
  }, () => {}), []);

  // Every booked visit from today on, one (the earliest) per file: the card shows its date (and that it was moved), and «متابعة المواعيد القادمة» lists them.
  useEffect(() => onSnapshot(query(collection(db, 'leadVisits'), where('dayKey', '>=', dayKeyOf(new Date()))), (snap) => {
    const next = {};
    snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((v) => v.leadId && ['REQUESTED', 'SCHEDULED', 'CONFIRMED'].includes(v.status) && v.at?.toMillis).forEach((v) => {
      if (!next[v.leadId] || v.at.toMillis() < next[v.leadId].at.toMillis()) next[v.leadId] = v;
    });
    setUpcoming(next);
  }, () => {}), []);

  const now = Date.now();
  const dayStart = new Date().setHours(0, 0, 0, 0);
  // The date of a file's upcoming visit: from its booked visit, else the file's own visit date.
  const visitMs = (l) => upcoming[l.id]?.at?.toMillis() || (l.visitAt?.toMillis && l.visitAt.toMillis() >= dayStart ? l.visitAt.toMillis() : 0);
  const lateText = (l) => {
    const h = Math.floor((now - tsMs(l.nextFollowUp)) / 3600e3);
    return h < 1 ? '' : h < 48 ? t('platform.leads.lateHours', { n: h }) : t('platform.leads.lateDays', { n: Math.floor(h / 24) });
  };
  const isLate = (l) => stageOverdue(l, settings, slaCfg, now) || followUpOverdue(l, now);
  const dueToday = (l) => leadOpen(l) && tsMs(l.nextFollowUp) && new Date(tsMs(l.nextFollowUp)).toDateString() === new Date().toDateString();
  const assignees = useMemo(() => [...new Set((leads || []).map((l) => l.assignedToName).filter(Boolean))].sort(), [leads]);

  // Every filter except «التسجيل لـ» and the interest level.
  // Possible duplicates: the same student in a file of another family (utils/leadDupes.js).
  const dups = useMemo(() => dupIndex(leads || []), [leads]);
  const found = useMemo(() => (leads || []).filter((l) => {
    if (track !== 'ALL' && isSpecialLead(l) !== (track === 'SPECIAL')) return false;
    if (branch && l.branch !== branch) return false;
    if (source && !(source.startsWith('link:') ? matchesJoinLink(l, savedLinks.find((x) => `link:${x.id}` === source) || { source: '__none' }) : l.source === source)) return false;
    if (assignee && l.assignedToName !== assignee) return false;
    const q = term.trim();
    if (q && !`${l.parentName} ${l.phone} 0${String(l.phone).slice(3)} ${l.code} ${(l.students || []).map((s) => studentSearchText(s, { stageLabel, curriculumName: deptName })).join(' ')}`.includes(q)) return false;
    return true;
  }), [leads, track, branch, source, savedLinks, assignee, term, departments]);
  // The overview counts the second term / new year files from this set.
  const baseFiltered = useMemo(() => (interest ? found.filter((l) => interestOf(l) === interest) : found), [found, interest]);
  const filtered = useMemo(() => (enrollFor ? baseFiltered.filter((l) => (l.enrollFor || 'NONE') === enrollFor) : baseFiltered), [baseFiltered, enrollFor]);
  const trackCount = useMemo(() => { const sp = (leads || []).filter((l) => isSpecialLead(l) && leadOpen(l)).length; return { SPECIAL: sp, GENERAL: (leads || []).filter(leadOpen).length - sp }; }, [leads]);

  const inQuick = (l) => ({
    OPEN: leadOpen(l), OVERDUE: leadOpen(l) && isLate(l), FOLLOWUP_TODAY: dueToday(l), CLOSED: !leadOpen(l), ALL: true,
    ENROLLED: l.stage === 'ENROLLED', LOST: l.stage !== 'ENROLLED' && l.sideStatus === 'LOST', WAITLIST: leadOpen(l) && l.sideStatus === 'WAITLIST',
    UPCOMING: leadOpen(l) && visitMs(l) > 0,
    // Open files nobody has called or messaged yet (no contact written on the timeline).
    NO_CONTACT: leadOpen(l) && !contactedLead(l),
    // Registered, but the documents are not all in.
    DOCS_MISSING: docsIncomplete(l),
    DUPES: dups.has(l.id),
  }[quick]);
  const inQuickList = filtered.filter(inQuick);
  const stageCount = Object.fromEntries(LEAD_STAGES.map((s) => [s, inQuickList.filter((l) => l.stage === s).length]));
  const stageRank = (l) => LEAD_STAGES.indexOf(l.stage);
  const shown = inQuickList.filter((l) => !stage || l.stage === stage)
    .sort((a, b) => (quick === 'UPCOMING' ? visitMs(a) - visitMs(b) : 0) || (stageSort ? stageRank(a) - stageRank(b) : 0));
  // The interest split: the listed files under every other filter, so the levels can be compared.
  const splitRows = found.filter((l) => (!enrollFor || (l.enrollFor || 'NONE') === enrollFor) && inQuick(l));
  const quickOptions = [['OVERDUE', t('platform.leads.statOverdue')], ['FOLLOWUP_TODAY', t('platform.leads.statToday')], ['UPCOMING', t('platform.leads.upcomingVisits')], ['NO_CONTACT', t('platform.leads.noContact')], ['DOCS_MISSING', t('platform.leads.docsMissingFilter')], ['DUPES', t('platform.leads.dup.filter', { n: dups.size })], ['WAITLIST', t('platform.leads.overview.waitlist')], ['ENROLLED', t('platform.leads.overview.enrolled')], ['LOST', t('platform.leads.overview.lost')], ['CLOSED', t('platform.leads.closed')], ['ALL', t('platform.leads.all')]];
  const quickName = quickOptions.find(([k]) => k === quick)?.[1] || t('platform.leads.statOpen');

  // The overview: every file in the filters (but not the quick filter) in one place.
  // total = open + enrolled + lost + unqualified (waiting list files are open ones).
  const overview = useMemo(() => {
    const isLost = (l) => l.stage !== 'ENROLLED' && l.sideStatus === 'LOST';
    return {
      total: cnt(filtered),
      heads: {
        total: headOf(filtered), open: headOf(filtered.filter(leadOpen)), waitlist: headOf(filtered.filter((l) => leadOpen(l) && l.sideStatus === 'WAITLIST')),
        enrolled: headOf(filtered.filter((l) => l.stage === 'ENROLLED')), lost: headOf(filtered.filter(isLost)),
        currentYear: headOf(baseFiltered.filter((l) => l.enrollFor === 'CURRENT_YEAR')), term2: headOf(baseFiltered.filter((l) => l.enrollFor === 'TERM2')), nextYear: headOf(baseFiltered.filter((l) => l.enrollFor === 'NEXT_YEAR')),
      },
      open: cnt(filtered.filter(leadOpen)),
      waitlist: cnt(filtered.filter((l) => leadOpen(l) && l.sideStatus === 'WAITLIST')),
      enrolled: cnt(filtered.filter((l) => l.stage === 'ENROLLED')),
      lost: cnt(filtered.filter(isLost)),
      unqualified: cnt(filtered.filter((l) => l.stage !== 'ENROLLED' && l.sideStatus === 'UNQUALIFIED')),
      currentYear: cnt(baseFiltered.filter((l) => l.enrollFor === 'CURRENT_YEAR')),
      term2: cnt(baseFiltered.filter((l) => l.enrollFor === 'TERM2')),
      nextYear: cnt(baseFiltered.filter((l) => l.enrollFor === 'NEXT_YEAR')),
      noEnrollFor: cnt(baseFiltered.filter((l) => !l.enrollFor)),
    };
  }, [filtered, baseFiltered]);

  const stats = {
    open: filtered.filter(leadOpen).length,
    overdue: filtered.filter((l) => leadOpen(l) && isLate(l)).length,
    today: filtered.filter(dueToday).length,
    newWeek: filtered.filter((l) => l.createdAt?.toDate && isThisWeek(l.createdAt.toDate(), { weekStartsOn: 0 })).length,
    enrolledMonth: filtered.filter((l) => l.stage === 'ENROLLED' && l.enrolledAt?.toDate && isThisMonth(l.enrolledAt.toDate())).length,
  };
  // Late files of the OTHER track (special education is kept apart from general education here, while
  // «متابعة التسجيلات» counts both): shown under the tile so the two pages' numbers can be reconciled.
  const lateOtherTrack = track === 'ALL' ? 0 : (leads || []).filter((l) => isSpecialLead(l) !== (track === 'SPECIAL') && (!branch || l.branch === branch) && leadOpen(l) && isLate(l)).length;
  const selected = (leads || []).find((l) => l.id === openId);
  // Each family's files: the children count beside the parent and the siblings in a file.
  const fam = useMemo(() => familyIndex(leads || []), [leads]);
  const select = (value, onChange, options, all) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white">
      <option value="">{all}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  const dupPill = (l) => (dups.has(l.id) ? (
    <Pill className="bg-amber-50 text-amber-800 border-amber-300 mr-1.5 align-middle" title={t('platform.leads.dup.hint', { codes: dups.get(l.id).map((x) => x.lead.code).join('، ') })}>{t('platform.leads.dup.badge')}</Pill>
  ) : null);
  const card = (l) => {
    const late = isLate(l);
    return (
      <div key={l.id} role="button" tabIndex={0} onClick={() => setOpenId(l.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpenId(l.id); }} className={`relative w-full cursor-pointer text-start border rounded-xl p-3 shadow-sm hover:shadow-md transition ${l.stage === 'ENROLLED' ? 'bg-emerald-50 border-emerald-300' : `bg-white ${late ? 'border-rose-200' : 'border-slate-100'}`}`}>
        <p className="font-medium text-slate-900 text-sm flex items-center gap-1.5">{(l.students || []).map((s) => s.name).filter(Boolean).join('، ') || l.parentName}{late && <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />}</p>
        <p className="text-xs text-slate-600 mt-0.5">{t('platform.leads.cardParent')}: {l.parentName}{dupPill(l)}</p>
        <p className="text-xs text-slate-500 mt-0.5" dir="ltr">{(l.students || []).map((s) => s.grade).filter(Boolean).join(' · ') || '—'}</p>
        {(l.students || []).map((s, i) => { const m = studentMeta(s); return m.length ? <p key={i} className="text-[11px] text-slate-500 mt-0.5">{m.map((x, j) => (/^\d{6,}$/.test(x) ? <span key={j} dir="ltr" className="font-mono">{j ? ' · ' : ''}{x}</span> : `${j ? ' · ' : ''}${x}`))}</p> : null; })}
        <p className="text-[11px] text-slate-400 mt-1">{branchName(l.branch)} · {t(`platform.leads.sources.${l.source}`, l.source)}</p>
        {l.heardFromSub && <Pill className="bg-violet-50 text-violet-800 border-violet-200 mt-1 me-1"><Users className="w-3 h-3 inline -mt-0.5 me-1" />{l.heardFromSub}</Pill>}
        {docsIncomplete(l) && <Pill className="bg-amber-100 text-amber-900 border-amber-300 mt-1 me-1">{t('platform.leads.docsMissing')}: {missingDocs(l).map((k) => t(`platform.leads.docs.${k}`)).join('، ')}</Pill>}
        {onSiteNow(l, now) && <Pill className="bg-emerald-100 text-emerald-800 border-emerald-200 mt-1 me-1">{t('platform.leads.onSite')}</Pill>}
        {l.interest && <Pill className={`${INTEREST_STYLES[l.interest] || ''} mt-1 me-1`}>{t('platform.leads.form.interest')}: {t(`platform.leads.interest.${l.interest}`)}</Pill>}
        {l.enrollFor && <Pill className={`${ENROLL_FOR_STYLES[l.enrollFor]} mt-1 me-1`}>{t(`platform.enrollFor.${l.enrollFor}`)}</Pill>}
        {isSpecialLead(l) && <Pill className={`${SPECIAL_ED_STYLE} mt-1`}>{t('platform.leads.trackSpecial')}</Pill>}
        {l.sideStatus && <Pill className={`${SIDE_STYLES[l.sideStatus]} border-transparent mt-1`}>{t(`platform.leads.side.${l.sideStatus}`)}</Pill>}
        {visitMs(l) > 0 && leadOpen(l) && (() => {
          const up = upcoming[l.id];
          const moved = up && (up.rescheduledCount > 0 || up.previousAt);
          return (
            <div className={`mt-1.5 rounded-lg border px-2 py-1 text-[11px] ${moved ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-cyan-50 border-cyan-200 text-cyan-800'}`}>
              <p className="flex items-center gap-1 font-semibold"><CalendarCheck className="w-3 h-3" />{t(moved ? 'platform.visits.cardNew' : 'platform.visits.upcoming')} <span dir="ltr">{format(new Date(visitMs(l)), 'dd/MM HH:mm')}</span></p>
              {moved && up.previousAt?.toMillis && <p className="text-[10px] opacity-80">{t('platform.visits.cardWas')} <span dir="ltr">{format(up.previousAt.toDate(), 'dd/MM HH:mm')}</span></p>}
              {up && <p className="text-[10px] opacity-80">{t(`platform.visits.statuses.${up.status}`)}</p>}
            </div>
          );
        })()}
        {l.nextFollowUp?.toDate && leadOpen(l) && <p className={`text-[11px] mt-1 flex items-center gap-1 ${followUpOverdue(l, now) ? 'text-rose-600' : 'text-slate-500'}`}><CalendarClock className="w-3 h-3" /><span dir="ltr">{format(l.nextFollowUp.toDate(), 'dd/MM HH:mm')}</span>{followUpOverdue(l, now) && lateText(l) && <b>{lateText(l)}</b>}</p>}
        {l.assignedToName && <p className="text-[11px] text-slate-500 mt-1">{l.assignedToName}</p>}
        <span className="absolute top-2 left-2"><NoAnswerWaButton lead={l} compact /></span>
      </div>
    );
  };

  return (
    <div className="max-w-[1400px] mx-auto space-y-6">
      <PageHero
        icon={UserPlus}
        title={t('platform.leads.title')}
        subtitle={t('platform.leads.subtitle')}
        facts={[{ label: t('platform.leads.statOpen'), value: stats.open }, { label: t('platform.leads.statOverdue'), value: stats.overdue, tone: 'red' }, { label: t('platform.leads.statToday'), value: stats.today, tone: 'amber' }]}
        actions={(
          <>
        <div className="flex flex-wrap gap-2">
          <JoinLinksMenu />
          <button onClick={() => setShowForm(true)} className={btn.primary}><Plus className="w-4 h-4" />{t('platform.leads.new')}</button>
        </div>
          </>
        )}
      />

      <LeadsOverview c={overview} quick={quick} enrollFor={enrollFor} onPick={setQuick} onEnroll={setEnrollFor} />
      <HeadcountPanel leads={filtered} sched={scheduledVisits(filtered, upcoming, Object.values(upcoming))} collapsible defaultOpen={false} />

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <Tile label={t('platform.leads.statOpen')} value={stats.open} icon={UserPlus} onClick={() => setQuick('OPEN')} active={quick === 'OPEN'} />
        <Tile label={t('platform.leads.statOverdue')} value={stats.overdue} sub={lateOtherTrack ? t('platform.leads.lateOtherTrack', { n: lateOtherTrack, track: t(track === 'SPECIAL' ? 'platform.leads.trackGeneral' : 'platform.leads.trackSpecial') }) : undefined} icon={AlertTriangle} tone="text-rose-600" onClick={() => setQuick('OVERDUE')} active={quick === 'OVERDUE'} />
        <Tile label={t('platform.leads.statToday')} value={stats.today} icon={CalendarClock} tone="text-amber-600" onClick={() => setQuick('FOLLOWUP_TODAY')} active={quick === 'FOLLOWUP_TODAY'} />
        <Tile label={t('platform.visits.statVisitsToday')} value={visitsToday.length} sub={`${t('platform.visits.statuses.ATTENDED')}: ${visitsToday.filter((v) => v.status === 'ATTENDED').length}`} icon={CalendarCheck} tone="text-cyan-700" onClick={() => setView('visits')} active={view === 'visits'} />
        <Tile label={t('platform.leads.statNewWeek')} value={stats.newWeek} icon={TrendingUp} tone="text-sky-700" />
        <Tile label={t('platform.leads.statEnrolledMonth')} value={stats.enrolledMonth} icon={GraduationCap} tone="text-emerald-700" />
      </div>

      <div className="flex flex-wrap gap-2">
        {[['GENERAL', 'trackGeneral', 'bg-primary text-white border-primary'], ['SPECIAL', 'trackSpecial', 'bg-violet-600 text-white border-violet-600'], ['ALL', 'trackAll', 'bg-slate-700 text-white border-slate-700']].map(([k, label, on]) => (
          <button key={k} onClick={() => setTrack(k)} className={`px-4 py-2 rounded-xl border text-sm font-medium ${track === k ? on : k === 'SPECIAL' ? 'bg-violet-50 text-violet-700 border-violet-200' : 'bg-white text-slate-600 border-slate-200'}`}>{t(`platform.leads.${label}`)}{k !== 'ALL' && <span className="ms-1.5 opacity-80">({trackCount[k]})</span>}</button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
        <p className="text-sm font-bold text-slate-800 mb-3">{t('platform.leads.interestSplit.title')} <span className="font-normal text-xs text-slate-400">— {quickName} ({splitRows.length})</span></p>
        <InterestSplit rows={splitRows} active={interest} onPick={(k) => setInterest(interest === k ? '' : k)} />
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-2">
          <div className="flex bg-slate-100 rounded-xl p-1">
            {[['board', LayoutGrid], ['list', List], ['visits', CalendarCheck], ['report', FileBarChart]].map(([v, Icon]) => (
              <button key={v} onClick={() => setView(v)} className={`px-3 py-1.5 rounded-lg text-sm flex items-center gap-1.5 ${view === v ? 'bg-white shadow-sm text-primary font-medium' : 'text-slate-600'}`}><Icon className="w-4 h-4" />{t(`platform.leads.view.${v}`)}</button>
            ))}
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-2.5" />
            <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('platform.leads.search')} className="pr-8 pl-3 py-1.5 border border-slate-200 rounded-lg text-sm w-52" />
          </div>
          {select(branch, setBranch, branches.map((b) => [b.id, branchLabel(b.id, b.name)]), t('common.allBranches'))}
          {select(source, setSource, [...LEAD_SOURCES.map((s) => [s, t(`platform.leads.sources.${s}`)]), ...savedLinks.map((x) => [`link:${x.id}`, `🔗 ${joinLinkName(x, t(`platform.leads.sources.${x.source}`), x.branch ? branchName(x.branch) : '')}`])], t('platform.leads.allSources'))}
          {select(assignee, setAssignee, assignees.map((a) => [a, a]), t('platform.leads.allAssignees'))}
          {select(interest, setInterest, INTEREST_KEYS.map((k) => [k, k === 'NONE' ? t('platform.leads.interestSplit.none') : t(`platform.leads.interest.${k}`)]), t('platform.leads.interestSplit.all'))}
          {select(enrollFor, setEnrollFor, [...ENROLL_FOR, 'NONE'].map((k) => [k, t(`platform.enrollFor.${k}`)]), t('platform.enrollFor.all'))}
          {!['report', 'visits'].includes(view) && select(stage, setStage, LEAD_STAGES.map((k) => [k, `${t(`platform.leads.stages.${k}`)} (${stageCount[k]})`]), t('platform.leads.allStages'))}
          {!['report', 'visits'].includes(view) && select(quick === 'OPEN' ? '' : quick, (v) => setQuick(v || 'OPEN'), quickOptions, t('platform.leads.statOpen'))}
        </div>

        {!leads ? <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>
          : view === 'visits' ? <LeadVisitsDay leads={leads} onOpenLead={setOpenId} />
          : view === 'report' ? <div className="p-4"><LeadsReport leads={filtered} settings={settings} slaCfg={slaCfg} branchName={branchName} /></div>
            : view === 'board' ? (
              <div className="p-4 overflow-x-auto">
                <div className="flex gap-3 min-w-max">
                  {LEAD_STAGES.map((s) => {
                    const col = shown.filter((l) => l.stage === s);
                    return (
                      <div key={s} className="w-56 shrink-0 bg-slate-50 rounded-2xl p-2">
                        <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5 px-1 mb-2"><span className={`w-2 h-2 rounded-full ${STAGE_COLORS[s]}`} />{t(`platform.leads.stages.${s}`)}<span className="text-slate-400 font-normal">({col.length})</span></p>
                        <div className="space-y-2 max-h-[60vh] overflow-y-auto">{col.map(card)}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : shown.length === 0 ? <p className="py-16 text-center text-slate-400 text-sm">{t('platform.leads.empty')}</p> : (
              <div className="overflow-x-auto">
                <BulkAssignBar ids={picked} onClear={() => setPicked([])} />
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-500 text-xs"><tr>
                    <th className="px-3 py-2 w-8"><input type="checkbox" aria-label={t('platform.leads.bulk.all')} checked={shown.length > 0 && shown.every((l) => picked.includes(l.id))} onChange={(e) => setPicked(e.target.checked ? shown.map((l) => l.id) : [])} /></th>
                    {[t('platform.code'), t('platform.leads.form.parentName'), t('platform.leads.form.students'), t('common.branch'), t('platform.enrollFor.title'), t('platform.leads.stage'), t('platform.leads.form.source'), t('platform.leads.form.assignedTo'), t('platform.leads.nextFollowUp')].map((h, i) => (i === 5
                      ? <th key={h} className="px-3 py-2 text-start font-medium"><button type="button" onClick={() => setStageSort((v) => !v)} title={t('platform.leads.sortByStage')} className={`inline-flex items-center gap-1 ${stageSort ? 'text-primary font-bold' : ''}`}>{h}<ArrowDownUp className="w-3 h-3" /></button></th>
                      : <th key={h} className="px-3 py-2 text-start font-medium">{h}</th>))}
                    <th className="px-3 py-2" />
                  </tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {shown.map((l) => (
                      <tr key={l.id} onClick={() => setOpenId(l.id)} className={`cursor-pointer ${l.stage === 'ENROLLED' ? 'bg-emerald-50 hover:bg-emerald-100/70' : `hover:bg-slate-50 ${isLate(l) ? 'bg-rose-50/40' : ''}`}`}>
                        <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={picked.includes(l.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, l.id] : p.filter((x) => x !== l.id)))} /></td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-500" dir="ltr">{l.code}</td>
                        <td className="px-3 py-2"><p className="font-medium text-slate-900">{l.parentName}{fam.kids(l) > 1 && <Pill className="bg-violet-50 text-violet-700 border-violet-200 mr-1.5 align-middle" title={t('platform.leads.sibling.kidsHint')}>{t('platform.leads.sibling.kids', { count: fam.kids(l) })}</Pill>}{dupPill(l)}</p><p className="text-xs text-slate-400"><PhoneLink phone={l.phone} onCall={() => logLeadTouch(l.id, 'DIAL', { byId: user?.uid, byName: userData?.name, text: t('platform.leads.touchText.DIAL') })} /></p></td>
                        <td className="px-3 py-2 text-slate-600">{(l.students || []).map((s, i) => { const m = studentMeta(s); return <div key={i}>{`${s.name || ''} ${s.grade || ''}`.trim()}{m.length > 0 && <p className="text-[11px] text-slate-400">{m.map((x, j) => (/^\d{6,}$/.test(x) ? <span key={j} dir="ltr" className="font-mono">{j ? ' · ' : ''}{x}</span> : `${j ? ' · ' : ''}${x}`))}</p>}</div>; })}</td>
                        <td className="px-3 py-2 text-slate-600">{branchName(l.branch)}</td>
                        <td className="px-3 py-2">{l.enrollFor ? <Pill className={ENROLL_FOR_STYLES[l.enrollFor]}>{t(`platform.enrollFor.${l.enrollFor}`)}</Pill> : <span className="text-slate-400">—</span>}</td>
                        <td className="px-3 py-2"><span className={`inline-flex items-center gap-1.5 text-xs ${l.stage === 'ENROLLED' ? 'text-emerald-700 font-semibold' : ''}`}><span className={`w-2 h-2 rounded-full ${STAGE_COLORS[l.stage]}`} />{t(`platform.leads.stages.${l.stage}`)}</span>{l.sideStatus && <Pill className={`${SIDE_STYLES[l.sideStatus]} border-transparent mr-1`}>{t(`platform.leads.side.${l.sideStatus}`)}</Pill>}</td>
                        <td className="px-3 py-2 text-slate-600">{t(`platform.leads.sources.${l.source}`, l.source)}{l.heardFromSub && <span className="block text-[11px] text-violet-700">{l.heardFromSub}</span>}</td>
                        <td className="px-3 py-2 text-slate-600">{l.assignedToName || '—'}</td>
                        <td className={`px-3 py-2 text-xs ${followUpOverdue(l, now) ? 'text-rose-600 font-medium' : 'text-slate-500'}`} dir="ltr">{l.nextFollowUp?.toDate ? format(l.nextFollowUp.toDate(), 'yyyy-MM-dd HH:mm') : '—'}{followUpOverdue(l, now) && lateText(l) && <span className="block text-[11px]" dir="rtl">{lateText(l)}</span>}</td>
                        <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><NoAnswerWaButton lead={l} compact /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
      </div>

      {showForm && <LeadForm allLeads={leads || []} onClose={() => setShowForm(false)} onSaved={(id) => { setShowForm(false); setOpenId(id); }} />}
      {selected && <LeadDetails lead={selected} family={fam.files(selected)} dupes={dups.get(selected.id) || []} allLeads={leads || []} onOpenLead={setOpenId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
