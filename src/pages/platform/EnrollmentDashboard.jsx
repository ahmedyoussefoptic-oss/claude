import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { collection, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import {
  ListOrdered, Headset, FileText, GaugeCircle, GraduationCap, UserPlus, Target, UserCheck, UserX, FileMinus2, Share2, Filter, TrendingUp, Building2, School, ArrowLeft, Loader2, AlertTriangle, CalendarRange, LayoutDashboard, Star,
} from 'lucide-react';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../../config/firebase';
import useAuthStore from '../../stores/useAuthStore';
import { canOverrideVisit } from '../../config/adminPermissions';
import { makeEnrollReport } from '../../utils/enrollReport';
import VisitStaffPanel from '../../components/platform/enrollDash/VisitStaffPanel';
import { roleTables } from '../../utils/visitStaff';
import EnrollReportModal from '../../components/platform/EnrollReportModal';
import { useBranches, useDepartments } from '../../hooks/useOrgData';
import { schoolStageOf, SCHOOL_STAGES, topPreviousSchools, leadsOfSchool, studentCount as cnt, studentCountBy } from '../../utils/leadStudents';
import { breakdown, headOf, groupHead, reasonKey, scheduledVisits, tileSub, familyIndex } from '../../utils/leadCounts';
import HeadcountPanel from '../../components/platform/HeadcountPanel';
import { useSlaSettings } from '../../utils/businessTime';
import { LEAD_DOCUMENTS, usePlatformSettings, isSpecialLead, isSpecialBranch, ENROLL_FOR, ENROLL_FOR_STYLES, LEAD_STAGES, LEAD_SOURCES, INTEREST_LEVELS, STAGE_COLORS, interestOf } from '../../config/platform';
import { callW, W_STATUSES, W_ACTIVE } from '../../config/withdrawals';
import { W_REASON_AR } from '../../utils/withdrawalForm';
import { leadOpen, reached, visitedLead, stageOverdue, followUpOverdue, contactedLead, docsIncomplete, missingDocs, docsStudents, tsMs } from '../../components/platform/leadUtils';
import PageHero from '../../components/common/PageHero';
import { btn } from '../../components/platform/ui';
import { Panel, Collapse, Stat, Ring, Donut, Bars, Stars, Info, num, pct } from '../../components/platform/enrollDash/widgets';
import { Slab, SlabGhost, SlabDisc, gradientOfTone } from '../../components/common/slab3d';
import InterestSplit from '../../components/platform/InterestSplit';
import DrillDrawer from '../../components/platform/enrollDash/DrillDrawer';
import ProspectsPanel from '../../components/platform/enrollDash/ProspectsPanel';
import { prospectStats } from '../../utils/leadSerious';
import VisitRatingsPanel from '../../components/platform/enrollDash/VisitRatingsPanel';
import { summariseRatings } from '../../utils/visitRatings';

// «متابعة التسجيلات» — the owner's registration dashboard: the school's
// current students, new customers and where they come from, prospects and
// their stages, lost customers and why, and the withdrawal requests (counts,
// reasons and where each one stands). Read-only: it reads the leads, the
// student roster and the withdrawals list the platform already holds.

const SOURCE_HEX = {
  CALL_CENTER: '#0ea5e9', WHATSAPP: '#10b981', WALK_IN: '#14b8a6', WEBSITE: '#6366f1', CAMPAIGN: '#d946ef', META: '#2563eb', REFERRAL: '#f59e0b', GROUP: '#8b5cf6', OTHER: '#94a3b8',
};
const W_PATH = ['NEW', 'THINKING', 'EXEC', 'APPROVED', 'READY', 'HANDED'];
const W_BAR = { NEW: 'bg-sky-500', THINKING: 'bg-amber-500', EXEC: 'bg-violet-500', APPROVED: 'bg-indigo-500', READY: 'bg-teal-500', HANDED: 'bg-slate-600', RETAINED: 'bg-emerald-500', CANCELLED: 'bg-slate-300' };
const PERIODS = ['ALL', 'MONTH', 'D90', 'YEAR', 'CUSTOM'];
const DAY = 86400e3;

const countBy = (list, key) => list.reduce((m, x) => { const k = key(x); m[k] = (m[k] || 0) + 1; return m; }, {});

// Each KPI is a raised 3D slab in its accent colour (see common/slab3d.jsx).
function Kpi({ icon: Icon, label, value, sub, accent = 'sky', to, onClick, info }) {
  const body = (
    <Slab gradient={gradientOfTone(`text-${accent}-600`)} clickable={!!(onClick || to)} className="h-full">
      <div className="relative p-4 h-full">
        <SlabGhost icon={Icon} />
        <SlabDisc icon={Icon} className="w-9 h-9" />
        <p className="relative text-3xl font-black mt-3 tabular-nums leading-none drop-shadow-[0_3px_3px_rgba(0,0,0,.25)]">{value}</p>
        <p className="relative text-xs font-medium text-white/90 mt-2">{label} {info && <span className="[&_*]:text-white/70"><Info text={info} /></span>}</p>
        {sub && <p className="relative text-[11px] text-white/80 mt-0.5 leading-snug">{sub}</p>}
      </div>
    </Slab>
  );
  if (onClick) return <button type="button" onClick={onClick} className="block w-full h-full text-start rounded-2xl">{body}</button>;
  return to ? <Link to={to} className="block h-full rounded-2xl">{body}</Link> : body;
}

// Counts by school stage for each row (branch / curriculum), with totals.
function Matrix({ title, stages, rows, t }) {
  return (
    <div className="overflow-x-auto">
      {title ? <p className="text-xs font-bold text-slate-500 mb-2">{title}</p> : null}
      <table className="w-full text-sm">
        <thead className="text-xs text-slate-500"><tr><th className="text-start font-medium pb-1.5" />{stages.map((k) => <th key={k} className="font-medium pb-1.5 px-2">{t(`platform.leads.schoolStage.${k}`)}</th>)}<th className="font-medium pb-1.5 px-2">{t('enrollDash.enrolled.total')}</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.key}><td className="py-1.5 text-slate-700">{r.label}</td>
              {stages.map((k) => <td key={k} className="py-1.5 px-2 text-center tabular-nums text-slate-600">{r.cells[k] || '·'}</td>)}
              <td className="py-1.5 px-2 text-center font-bold tabular-nums text-slate-900">{Object.values(r.cells).reduce((a, b) => a + b, 0)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// A figure that opens the records behind it (a dash when there are none).
const Cell = ({ n, onClick }) => (n ? <button type="button" onClick={onClick} className="underline decoration-dotted underline-offset-4 hover:text-primary">{num(n)}</button> : <span>{num(n)}</span>);

// Under a student figure: the customers (families) behind it.
const Fam = ({ n, t }) => <span className="block text-[10px] font-normal text-slate-400">{t('headcount.reasons.families', { n })}</span>;

// The customer-service table: their calls and WhatsApp on the new customers, and where their files stand.
function CsTable({ staff, t, onDrill, heads }) {
  const sum = (k) => staff.reduce((a, r) => a + (r[k] || 0), 0);
  const rate = (r) => (r.attempts ? `${Math.round((100 * r.answered) / r.attempts)}%` : '—');
  const cols = ['employee', 'owned', 'overdue', 'never', 'attempts', 'answered', 'noAnswer', 'rate', 'whatsapp', 'api', 'touched', 'enrolled', 'response'];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-slate-500 bg-slate-50"><tr>{cols.map((h) => <th key={h} className={`px-2 py-2 font-medium ${h === 'employee' ? 'text-start' : 'text-center'}`}>{t(`enrollDash.cs.${h}`)}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {staff.map((r) => { const h = heads(r); return (
            <tr key={r.id}>
              <td className="px-2 py-2 font-medium text-slate-800 whitespace-nowrap">{r.name}</td>
              <td className="px-2 py-2 text-center tabular-nums"><Cell n={h.owned.students} onClick={() => onDrill(r, 'owned')} /><Fam n={h.owned.families} t={t} /></td>
              <td className={`px-2 py-2 text-center tabular-nums ${h.overdue.students ? 'text-rose-600 font-bold' : ''}`}><Cell n={h.overdue.students} onClick={() => onDrill(r, 'overdue')} /><Fam n={h.overdue.families} t={t} /></td>
              <td className={`px-2 py-2 text-center tabular-nums ${h.never.students ? 'text-amber-600 font-bold' : ''}`}><Cell n={h.never.students} onClick={() => onDrill(r, 'never')} /><Fam n={h.never.families} t={t} /></td>
              <td className="px-2 py-2 text-center tabular-nums font-bold text-slate-900">{num(r.attempts)}</td>
              <td className="px-2 py-2 text-center tabular-nums text-emerald-700">{num(r.answered)}</td>
              <td className="px-2 py-2 text-center tabular-nums text-rose-600">{num(r.noAnswer)}</td>
              <td className="px-2 py-2 text-center tabular-nums">{rate(r)}</td>
              <td className="px-2 py-2 text-center tabular-nums font-bold text-slate-900">{num(r.whatsapp)}</td>
              <td className="px-2 py-2 text-center tabular-nums text-emerald-700">{num(r.apiMessages)}</td>
              <td className="px-2 py-2 text-center tabular-nums">{num(r.filesTouched)}</td>
              <td className="px-2 py-2 text-center tabular-nums text-teal-700 font-medium"><Cell n={h.enrolled.students} onClick={() => onDrill(r, 'enrolled')} /><Fam n={h.enrolled.families} t={t} /></td>
              <td className="px-2 py-2 text-center tabular-nums">{r.avgFirstResponseH == null ? '—' : t('enrollDash.cs.hours', { n: r.avgFirstResponseH })}</td>
            </tr>
          ); })}
        </tbody>
        <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-slate-900 font-bold">
          <tr>
            <td className="px-2 py-2">{t('enrollDash.cs.total')}</td>
            {['owned', 'overdue', 'never'].map((k) => <td key={k} className="px-2 py-2 text-center tabular-nums">{num(staff.reduce((a, r) => a + heads(r)[k].students, 0))}<Fam n={headOf(staff.flatMap((r) => heads(r)[k].rows)).families} t={t} /></td>)}
            {['attempts', 'answered', 'noAnswer'].map((k) => <td key={k} className="px-2 py-2 text-center tabular-nums">{num(sum(k))}</td>)}
            <td className="px-2 py-2 text-center tabular-nums">{sum('attempts') ? `${Math.round((100 * sum('answered')) / sum('attempts'))}%` : '—'}</td>
            {['whatsapp', 'apiMessages', 'filesTouched'].map((k) => <td key={k} className="px-2 py-2 text-center tabular-nums">{num(sum(k))}</td>)}
            <td className="px-2 py-2 text-center tabular-nums">{num(staff.reduce((a, r) => a + heads(r).enrolled.students, 0))}<Fam n={headOf(staff.flatMap((r) => heads(r).enrolled.rows)).families} t={t} /></td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export default function EnrollmentDashboard() {
  const { t } = useTranslation();
  const { userData } = useAuthStore();
  const branches = useBranches();
  const departments = useDepartments();
  const deptName = (id) => departments.find((d) => d.id === id)?.name || id || t('platform.leads.schoolStage.OTHER');
  const settings = usePlatformSettings();
  const slaCfg = useSlaSettings();
  const [leads, setLeads] = useState(null);
  const [students, setStudents] = useState(null);
  const [wData, setWData] = useState(null);
  const [wError, setWError] = useState(null);
  const [branch, setBranch] = useState('');
  const [track, setTrack] = useState('ALL'); // ALL | GENERAL | SPECIAL
  const [period, setPeriod] = useState('ALL');
  const [from, setFrom] = useState(''); // CUSTOM period: start and end day (YYYY-MM-DD)
  const [to, setTo] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [perf, setPerf] = useState(null);
  const [perfError, setPerfError] = useState(null);
  const [enroll, setEnroll] = useState(''); // '' | TERM2 | NEXT_YEAR | NONE
  const [tab, setTab] = useState('overview');
  const [fb, setFb] = useState(null);
  const [fbError, setFbError] = useState(null);
  const [vm, setVm] = useState(null); // who ran the tours / meetings of the finished visits, and who registered
  const [vmError, setVmError] = useState(null);
  const [drill, setDrill] = useState(null); // the records behind a clicked figure
  const [signals, setSignals] = useState(null); // leadId → what its timeline says (contacts, comments) — for the potential customers
  const [sigError, setSigError] = useState(null);
  const [aheadVisits, setAheadVisits] = useState([]); // the booked visits from today on (REQUESTED / SCHEDULED / CONFIRMED)

  useEffect(() => onSnapshot(collection(db, 'leads'), (s) => setLeads(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setLeads([])), []);
  const famIdx = useMemo(() => familyIndex(leads || []), [leads]);
  useEffect(() => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(Date.now());
    return onSnapshot(query(collection(db, 'leadVisits'), where('dayKey', '>=', today)),
      (s) => setAheadVisits(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((v) => v.leadId && ['REQUESTED', 'SCHEDULED', 'CONFIRMED'].includes(v.status) && v.at?.toMillis)), () => {});
  }, []);
  useEffect(() => { getDocs(collection(db, 'students')).then((s) => setStudents(s.docs.map((d) => d.data()).filter((x) => x.nationalId && x.active !== false && !x.withdrawn))).catch(() => setStudents([])); }, []);
  useEffect(() => { callW('withdrawalList').then(setWData).catch((err) => setWError(err.message)); }, []);

  const branchName = (id) => branches.find((b) => b.id === id)?.name || id || '—';
  const byName = useMemo(() => Object.fromEntries(branches.flatMap((b) => [[b.name.trim(), b.id], [b.name.replace(/^فرع\s+/, '').trim(), b.id]])), [branches]);
  const branchOfStudent = (s) => s.branch || byName[String(s.branchName || '').trim().replace(/^فرع\s+/, '')] || '';

  const since = useMemo(() => {
    const n = Date.now();
    const d = new Date(n);
    if (period === 'CUSTOM') return from ? new Date(`${from}T00:00:00`).getTime() : 0;
    return { ALL: 0, MONTH: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), D90: n - 90 * DAY, YEAR: new Date(d.getFullYear(), 0, 1).getTime() }[period];
  }, [period, from]);
  // The end of the chosen range (0 = until now).
  const until = useMemo(() => (period === 'CUSTOM' && to ? new Date(`${to}T23:59:59.999`).getTime() : 0), [period, to]);
  const inRange = (ms) => (!since || ms >= since) && (!until || ms <= until);

  // Customer-service performance: computed on the server from the files' timelines.
  useEffect(() => {
    let live = true;
    setPerf(null);
    setPerfError(null);
    httpsCallable(functions, 'enrollCsPerformance')({ since, until, branch }).then(({ data }) => { if (live) setPerf(data); }).catch((err) => { if (live) setPerfError(err.message); });
    return () => { live = false; };
  }, [since, until, branch]);

  // The open files' timelines: contacts and how serious the comments sound (the server reads them).
  useEffect(() => {
    let live = true;
    setSignals(null);
    setSigError(null);
    httpsCallable(functions, 'leadProspectSignals')({ branch }).then(({ data }) => { if (live) setSignals(data.signals || {}); }).catch((err) => { if (live) setSigError(err.message); });
    return () => { live = false; };
  }, [branch]);

  // The parents' ratings after the visits that finished in the period.
  useEffect(() => {
    let live = true;
    setFb(null);
    setFbError(null);
    httpsCallable(functions, 'enrollVisitFeedback')({ since, until }).then(({ data }) => { if (live) setFb(data); }).catch((err) => { if (live) setFbError(err.message); });
    return () => { live = false; };
  }, [since, until]);

  // The tours and the academic / administrative meetings of the visits in the period, by employee.
  useEffect(() => {
    let live = true;
    setVm(null);
    setVmError(null);
    const dayOf = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(ms);
    const todayKey = dayOf(Date.now());
    const fromKey = since ? dayOf(since) : dayOf(Date.now() - 800 * 86400e3);
    const toKey = until ? dayOf(until) : todayKey;
    httpsCallable(functions, 'visitMeetingsReport')({ from: fromKey, to: toKey < fromKey ? fromKey : toKey, branch })
      .then(({ data }) => { if (live) setVm(data); }).catch((err) => { if (live) setVmError(err.message); });
    return () => { live = false; };
  }, [since, until, branch]);

  // --- students -------------------------------------------------------------
  const stu = useMemo(() => {
    const list = (students || []).filter((s) => !branch || branchOfStudent(s) === branch);
    const byBranch = Object.entries(countBy(list, (s) => branchOfStudent(s) || '—')).sort((a, b) => b[1] - a[1]);
    const byStage = Object.entries(countBy(list, (s) => s.stageName || s.stage || '—')).sort((a, b) => b[1] - a[1]);
    return { total: list.length, byBranch, byStage };
  }, [students, branch, byName]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- leads ----------------------------------------------------------------
  const L = useMemo(() => {
    const all = (leads || []).filter((l) => (!branch || l.branch === branch)
      && (track === 'ALL' || isSpecialLead(l) === (track === 'SPECIAL'))
      && (!enroll || (l.enrollFor || 'NONE') === enroll)
      && inRange(tsMs(l.createdAt)));
    const open = all.filter(leadOpen);
    const enrolled = all.filter((l) => l.stage === 'ENROLLED');
    const lost = all.filter((l) => l.stage !== 'ENROLLED' && l.sideStatus === 'LOST');
    const unq = all.filter((l) => l.stage !== 'ENROLLED' && l.sideStatus === 'UNQUALIFIED');
    // Late files, and why: the follow-up date has passed, or the file stayed in its stage longer than the limit.
    const lateFollow = open.filter((l) => followUpOverdue(l));
    const lateStage = open.filter((l) => stageOverdue(l, settings, slaCfg));
    const overdueList = open.filter((l) => followUpOverdue(l) || stageOverdue(l, settings, slaCfg));
    const never = open.filter((l) => !contactedLead(l));
    const sources = LEAD_SOURCES.map((s) => [s, cnt(all.filter((l) => l.source === s))]).filter(([, n]) => n);
    const other = cnt(all.filter((l) => !LEAD_SOURCES.includes(l.source)));
    const funnel = LEAD_STAGES.map((s) => [s, cnt(all.filter((l) => reached(l, s)))]);
    // Where each source's files got to: for every source, the files that were really in each stage of the path.
    const pathCols = [
      { key: 'ALL', test: () => true },
      ...LEAD_STAGES.filter((s) => s !== 'INQUIRY' && s !== 'ENROLLED' && (s === 'VISITED' || all.some((l) => reached(l, s)))).map((s) => ({ key: s, test: s === 'VISITED' ? visitedLead : (l) => reached(l, s) })),
      { key: 'ENROLLED', test: (l) => l.stage === 'ENROLLED' },
      { key: 'LOST', test: (l) => l.stage !== 'ENROLLED' && l.sideStatus === 'LOST' },
    ];
    const srcKey = (l) => (LEAD_SOURCES.includes(l.source) ? l.source : 'OTHER');
    const pathRows = [...sources.map(([s]) => s), ...(other ? ['OTHER'] : [])]
      .filter((v, i, a) => a.indexOf(v) === i)
      .map((src) => { const mine = all.filter((l) => srcKey(l) === src); return { src, mine, cells: pathCols.map((c) => mine.filter(c.test)) }; })
      .sort((a, b) => cnt(b.mine) - cnt(a.mine));
    const sourcePath = { cols: pathCols.map((c) => c.key), rows: pathRows, total: pathCols.map((c) => all.filter(c.test)) };
    // The last six months, oldest first.
    const now = new Date();
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
      const pool = (leads || []).filter((l) => (!branch || l.branch === branch) && (track === 'ALL' || isSpecialLead(l) === (track === 'SPECIAL')) && (!enroll || (l.enrollFor || 'NONE') === enroll));
      return {
        key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString('en-GB', { month: 'short' }),
        created: cnt(pool.filter((l) => tsMs(l.createdAt) >= d.getTime() && tsMs(l.createdAt) < end)),
        enrolled: cnt(pool.filter((l) => l.stage === 'ENROLLED' && tsMs(l.enrolledAt) >= d.getTime() && tsMs(l.enrolledAt) < end)),
      };
    });
    return {
      all, open, enrolled, lost, unq, sourcePath, lateFollow, lateStage, overdueList, never,
      B: breakdown(all),
      head: headOf(all), headEnrolled: headOf(enrolled), headOpen: headOf(open), headLost: headOf(lost), headUnq: headOf(unq),
      sources: [...sources, ...(other ? [['OTHER', other]] : [])].sort((a, b) => b[1] - a[1]), funnel, months,
      schools: topPreviousSchools(all, 10), schoolsEnrolled: topPreviousSchools(enrolled, 10),
      unqualified: cnt(unq),
      postponed: cnt(open.filter((l) => l.sideStatus === 'POSTPONED')),
      waitlist: cnt(open.filter((l) => l.sideStatus === 'WAITLIST')),
      overdue: cnt(overdueList),
      n: { all: cnt(all), open: cnt(open), enrolled: cnt(enrolled), lost: cnt(lost), never: cnt(never), lateFollow: cnt(lateFollow), lateStage: cnt(lateStage) },
      byStage: LEAD_STAGES.filter((s) => s !== 'ENROLLED').map((s) => [s, cnt(open.filter((l) => l.stage === s))]),
      byInterest: [...INTEREST_LEVELS, ''].map((k) => [k, cnt(open.filter((l) => (l.interest || '') === k))]),
      // Why they were lost (a reason code) and why they were unqualified (the employee's own words): students, with the families.
      reasons: groupHead(lost, reasonKey).map(([r, h, rows]) => [r, h.students, h, rows]),
      unqReasons: groupHead(unq, reasonKey).map(([r, h, rows]) => [r, h.students, h, rows]),
      lostAt: LEAD_STAGES.map((s) => [s, cnt(lost.filter((l) => l.stage === s))]).filter(([, n]) => n),
      lostBySource: Object.entries(studentCountBy(lost, (l) => l.source || 'OTHER')).sort((a, b) => b[1] - a[1]),
    };
  }, [leads, branch, track, enroll, since, until, settings, slaCfg]); // eslint-disable-line react-hooks/exhaustive-deps

  // New customers by what they register for (the filter above is not applied, so the three can be compared).
  const E = useMemo(() => {
    const base = (leads || []).filter((l) => (!branch || l.branch === branch) && (track === 'ALL' || isSpecialLead(l) === (track === 'SPECIAL')) && inRange(tsMs(l.createdAt)));
    return [...ENROLL_FOR, 'NONE'].map((k) => {
      const list = base.filter((l) => (l.enrollFor || 'NONE') === k);
      const sources = Object.entries(studentCountBy(list, (l) => l.source || 'OTHER')).sort((a, b) => b[1] - a[1]).slice(0, 3);
      const lists = { total: list, open: list.filter(leadOpen), visited: list.filter(visitedLead), enrolled: list.filter((l) => l.stage === 'ENROLLED'), lost: list.filter((l) => l.stage !== 'ENROLLED' && l.sideStatus === 'LOST') };
      return { k, total: cnt(list), share: pct(cnt(list), cnt(base)), open: cnt(lists.open), enrolled: cnt(lists.enrolled), lost: cnt(lists.lost), visited: cnt(lists.visited), sources, lists, head: headOf(list) };
    });
  }, [leads, branch, track, since, until]); // eslint-disable-line react-hooks/exhaustive-deps

  // The booked visits ahead of the files on screen: how many appointments, and for how many customers (families) and students.
  const nextVisit = useMemo(() => {
    const next = {};
    aheadVisits.forEach((v) => { if (!next[v.leadId] || v.at.toMillis() < next[v.leadId].at.toMillis()) next[v.leadId] = v; });
    return next;
  }, [aheadVisits]);
  const V = useMemo(() => scheduledVisits(L.all, nextVisit, aheadVisits), [L, nextVisit, aheadVisits]);
  // The potential customers: visited or not, the follow-up, and how serious they look (utils/leadSerious.js).
  const P = useMemo(() => prospectStats(L.open, signals, nextVisit, Date.now(), L.all), [L, signals, nextVisit]);

  // --- withdrawals ----------------------------------------------------------
  const tally = (rows, key) => Object.entries(rows.reduce((m, r) => { const k = key(r); if (k) m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const W = useMemo(() => {
    if (!wData) return null;
    const reqs = (wData.requests || []).filter((r) => (!branch || r.student?.branch === branch) && inRange(r.createdAt));
    const withdrawn = (wData.withdrawn || []).filter((x) => (!branch || x.branch === branch) && inRange(x.withdrawnAt));
    const status = countBy(reqs, (r) => r.status);
    const counted = reqs.filter((r) => r.status !== 'CANCELLED');
    const reasons = Object.entries(counted.reduce((m, r) => { (r.reasons || []).forEach((k) => { m[k] = (m[k] || 0) + 1; }); return m; }, {})).sort((a, b) => b[1] - a[1]);
    const handed = reqs.filter((r) => r.status === 'HANDED' && r.handover?.at && r.createdAt);
    const avgDays = handed.length ? handed.reduce((s, r) => s + (r.handover.at - r.createdAt) / DAY, 0) / handed.length : null;
    const decided = (status.HANDED || 0) + (status.RETAINED || 0);
    const lateList = reqs.filter((r) => (r.status === 'NEW' && !r.contacts?.length && Date.now() - r.createdAt > DAY) || (r.status === 'THINKING' && r.decision?.followUpAt && r.decision.followUpAt < Date.now()));
    return {
      reqs, withdrawn, status, reasons, avgDays,
      active: reqs.filter((r) => W_ACTIVE.includes(r.status)).length,
      retention: decided ? Math.round((100 * (status.RETAINED || 0)) / decided) : null,
      lateList,
      late: lateList.length,
      byBranch: Object.entries(countBy(counted, (r) => r.student?.branch || '—')).sort((a, b) => b[1] - a[1]),
      // Where the leaving families go (travel reasons), and what the contact learnt about them.
      destinations: tally(counted, (r) => (r.destination || '').trim()),
      joinYears: tally(counted, (r) => (r.inquiry?.joinYear || '').match(/\d{4}/)?.[0]).sort((a, b) => a[0].localeCompare(b[0])),
      prevSchools: tally(counted, (r) => (r.inquiry?.prevSchool || '').trim()).slice(0, 12),
      notAsked: counted.filter((r) => W_ACTIVE.includes(r.status) && !r.inquiry),
    };
  }, [wData, branch, since, until]); // eslint-disable-line react-hooks/exhaustive-deps

  // The customers who were registered: the enrolled files of the period (the same files as «تم تسجيلهم»
  // everywhere else), counted as families (distinct parent mobiles) and students, by branch, school stage and curriculum.
  const R = useMemo(() => {
    const files = L.enrolled;
    const rows = files.flatMap((l) => ((l.students || []).length ? l.students : [{}]).map((s) => ({ lead: l, branch: l.branch || '', stage: s.grade ? schoolStageOf(s.grade) : 'OTHER', curriculum: s.curriculum || '' })));
    const stages = SCHOOL_STAGES.filter((k) => rows.some((r) => r.stage === k));
    const cell = (list) => Object.fromEntries(stages.map((k) => [k, list.filter((r) => r.stage === k).length]));
    const branchIds = [...new Set(rows.map((r) => r.branch))].sort((a, b) => rows.filter((r) => r.branch === b).length - rows.filter((r) => r.branch === a).length);
    const currIds = [...new Set(rows.map((r) => r.curriculum))].sort((a, b) => rows.filter((r) => r.curriculum === b).length - rows.filter((r) => r.curriculum === a).length);
    const filesOf = (pred) => [...new Map(rows.filter(pred).map((r) => [r.lead.id, r.lead])).values()];
    // Registrations that happened in the period (by the date of registration, whenever the file was opened).
    const inPeriod = (leads || []).filter((l) => l.stage === 'ENROLLED' && (!branch || l.branch === branch)
      && (track === 'ALL' || isSpecialLead(l) === (track === 'SPECIAL')) && (!enroll || (l.enrollFor || 'NONE') === enroll)
      && inRange(tsMs(l.enrolledAt)));
    return {
      files, filesOf, families: headOf(files).families, students: rows.length, stages,
      byBranch: branchIds.map((b) => [b, rows.filter((r) => r.branch === b).length]),
      byStage: stages.map((k) => [k, rows.filter((r) => r.stage === k).length]),
      byCurriculum: currIds.map((c) => [c, rows.filter((r) => r.curriculum === c).length]),
      branchMatrix: branchIds.map((b) => ({ key: b, cells: cell(rows.filter((r) => r.branch === b)) })),
      currMatrix: currIds.map((c) => ({ key: c, cells: cell(rows.filter((r) => r.curriculum === c)) })),
      inPeriod, inPeriodHead: headOf(inPeriod),
      // Registered students whose documents are not complete (the file's checklist), and what is missing.
      docsFiles: files.filter(docsIncomplete),
      docsStudents: files.filter(docsIncomplete).reduce((n, l) => n + docsStudents(l).length, 0),
      docsByType: LEAD_DOCUMENTS.map((k) => [k, files.filter((l) => l.stage === 'ENROLLED' && !(l.documents || {})[k])]).filter(([, list]) => list.length),
    };
  }, [leads, L, branch, track, enroll, since, until]); // eslint-disable-line react-hooks/exhaustive-deps

  // The ratings: the visits of the chosen branch / track / registration type.
  const RS = useMemo(() => {
    if (!fb || !leads) return null;
    const leadById = Object.fromEntries(leads.map((l) => [l.id, l]));
    return summariseRatings(fb.rows, {
      leadById,
      keep: (x, l) => (!branch || x.branch === branch)
        && (track === 'ALL' || (l ? isSpecialLead(l) : isSpecialBranch(x.branch)) === (track === 'SPECIAL'))
        && (!enroll || (l?.enrollFor || 'NONE') === enroll),
    });
  }, [fb, leads, branch, track, enroll]);

  // --- the records behind a figure ------------------------------------------
  const showLeads = (title, rows, hint, why) => setDrill({ kind: 'leads', title, hint, rows, why });
  const stageName = (s) => t(`platform.leads.stages.${s}`);
  const whyLate = (rows) => Object.fromEntries(rows.map((l) => [l.id, [followUpOverdue(l) ? t('enrollDash.why.followUp') : '', stageOverdue(l, settings, slaCfg) ? t('enrollDash.why.stage', { stage: stageName(l.stage) }) : ''].filter(Boolean).join(' · ')]));
  const showOverdue = () => showLeads(t('enrollDash.prospects.overdue'), L.overdueList, t('enrollDash.def.overdue'), whyLate(L.overdueList));
  const showVisits = (title, rows, hint) => setDrill({ kind: 'visits', title, hint, rows });
  const showW = (title, rows, hint) => setDrill({ kind: 'withdrawals', title, hint, rows });
  // The files of one customer-service employee, counted in customers (families) and students: those they follow up,
  // the late ones, the ones nobody has been in touch with, and the ones registered in the period.
  const staffHeads = (r) => {
    const mine = (leads || []).filter((l) => l.assignedTo === r.id && (!branch || l.branch === branch));
    const open = mine.filter(leadOpen);
    const lists = {
      owned: open, overdue: open.filter((l) => followUpOverdue(l)), never: open.filter((l) => !contactedLead(l)),
      enrolled: mine.filter((l) => l.stage === 'ENROLLED' && tsMs(l.enrolledAt) >= since && (!until || tsMs(l.enrolledAt) <= until)),
    };
    return Object.fromEntries(Object.entries(lists).map(([k, rows]) => [k, { rows, ...headOf(rows) }]));
  };
  // A customer-service employee's files (the server's counts, listed): the branch filter applies, the period does not.
  const showStaff = (r, what) => {
    const mine = (leads || []).filter((l) => l.assignedTo === r.id && (!branch || l.branch === branch));
    const open = mine.filter(leadOpen);
    const rows = {
      owned: open,
      overdue: open.filter((l) => followUpOverdue(l)),
      never: open.filter((l) => !contactedLead(l)),
      enrolled: mine.filter((l) => l.stage === 'ENROLLED' && tsMs(l.enrolledAt) >= since && (!until || tsMs(l.enrolledAt) <= until)),
    }[what];
    showLeads(`${r.name} — ${t(`enrollDash.cs.${{ owned: 'owned', overdue: 'overdue', never: 'never', enrolled: 'enrolled' }[what]}`)}`, rows, t(`enrollDash.def.cs.${what}`));
  };

  const loading = leads === null || students === null;
  const periodLabel = (p) => t(`enrollDash.periods.${p}`);

  // The report of what is on screen, built when the owner / a system admin opens «إصدار تقرير».
  const report = useMemo(() => {
    if (!reportOpen) return null;
    const periodText = period === 'CUSTOM' ? `\u2066${from || '…'} – ${to || '…'}\u2069` : periodLabel(period); // isolated so the dates keep their order inside Arabic text
    const filters = [
      branch ? `${t('common.branch')}: ${branchName(branch)}` : '',
      track !== 'ALL' ? t(`enrollDash.track.${track}`) : '',
      enroll ? t(`platform.enrollFor.${enroll}`) : '',
    ].filter(Boolean);
    return makeEnrollReport({ t, periodText, filters, L, R, E, V, P, stu, W, perf, RS, VS: vm ? roleTables(vm.rows, branchName) : null, branchName, deptName, reasonLabel: (k) => W_REASON_AR[k] || k });
  }, [reportOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const chip = (active, onClick, label) => (
    <button key={label} onClick={onClick} className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors ${active ? 'bg-primary text-white font-medium' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</button>
  );
  const maxMonth = Math.max(1, ...L.months.map((m) => Math.max(m.created, m.enrolled)));
  const funnelMax = Math.max(1, L.funnel[0]?.[1] || 0);

  const pathHead = (k) => (k === 'ALL' ? t('enrollDash.kpi.leads') : k === 'LOST' ? t('enrollDash.kpi.lost') : k === 'ENROLLED' ? t('enrollDash.kpi.enrolled') : k === 'VISITED' ? t('enrollDash.sourcePath.visited') : stageName(k));
  const tabs = [
    ['overview', LayoutDashboard], ['customers', UserPlus], ['visits', Star], ['enrolled', UserCheck], ['cs', Headset], ['withdrawals', FileMinus2],
  ];
  const tone = { rose: 'bg-rose-50 text-rose-700 border-rose-100', amber: 'bg-amber-50 text-amber-800 border-amber-100', violet: 'bg-violet-50 text-violet-700 border-violet-100' };
  const attention = [
    L.overdue > 0 && ['rose', `${t('enrollDash.attention.overdue', { n: L.overdue })}${track === 'ALL' && L.overdueList.some(isSpecialLead) ? ` (${t('enrollDash.attention.split', { g: L.overdueList.filter((l) => !isSpecialLead(l)).length, s: L.overdueList.filter(isSpecialLead).length })})` : ''}`, showOverdue],
    W && W.late > 0 && ['amber', t('enrollDash.attention.withdrawals', { n: W.late }), () => showW(t('enrollDash.withdrawals.late'), W.lateList, t('enrollDash.def.wLate'))],
    RS && RS.low.length > 0 && ['rose', t('enrollDash.attention.lowRatings', { n: RS.low.length }), () => showVisits(t('enrollDash.ratings.low'), RS.low, t('enrollDash.def.low'))],
    L.n.never > 0 && ['violet', t('enrollDash.attention.never', { n: L.n.never }), () => showLeads(t('enrollDash.cs.never'), L.never, t('enrollDash.def.never'))],
  ].filter(Boolean);

  const sourcesBlock = (
    <Donut size={160} stroke={24} empty={t('enrollDash.empty')}
      parts={L.sources.map(([s, n]) => ({ key: s, label: t(`platform.leads.sources.${s}`, s), value: n, color: SOURCE_HEX[s] || '#94a3b8', onClick: () => showLeads(`${t('enrollDash.sources.title')} — ${t(`platform.leads.sources.${s}`, s)}`, L.all.filter((l) => (LEAD_SOURCES.includes(l.source) ? l.source : 'OTHER') === s), t('enrollDash.def.leads')) }))}
      center={<div><p className="text-2xl font-extrabold text-slate-900 tabular-nums">{num(L.n.all)}</p><p className="text-[10px] text-slate-400">{t('enrollDash.kpi.leads')}</p></div>} />
  );
  const trendBlock = (
    <div>
      <div className="flex items-end justify-between gap-2 h-40">
        {L.months.map((m) => (
          <div key={m.key} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
            <div className="w-full flex items-end justify-center gap-1 flex-1">
              <div className="w-1/2 max-w-[20px] rounded-t-lg bg-gradient-to-t from-sky-500 to-sky-300" style={{ height: `${(100 * m.created) / maxMonth}%`, minHeight: m.created ? 3 : 0 }} title={`${t('enrollDash.sources.created')}: ${m.created}`} />
              <div className="w-1/2 max-w-[20px] rounded-t-lg bg-gradient-to-t from-emerald-600 to-emerald-300" style={{ height: `${(100 * m.enrolled) / maxMonth}%`, minHeight: m.enrolled ? 3 : 0 }} title={`${t('enrollDash.sources.enrolled')}: ${m.enrolled}`} />
            </div>
            <span className="text-[10px] text-slate-500 tabular-nums">{m.created}/{m.enrolled}</span>
            <span className="text-[11px] text-slate-400">{m.label}</span>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate-400 mt-2">{t('enrollDash.def.trend')}</p>
      <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-3"><span className="inline-flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-sky-500" />{t('enrollDash.sources.created')}</span><span className="inline-flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />{t('enrollDash.sources.enrolled')}</span></p>
    </div>
  );
  // Per stage: the files that were really in it (see `reached`). The stages no file went through are said so.
  const funnelBlock = (
    <div>
      <div className="space-y-1.5">
        {L.funnel.map(([s, n]) => (
          <button key={s} type="button" disabled={!n} onClick={() => showLeads(`${t('enrollDash.prospects.funnel')} — ${stageName(s)}`, L.all.filter((l) => reached(l, s)), t('enrollDash.funnel.row', { stage: stageName(s) }))} className="w-full flex items-center gap-3 text-xs rounded-lg px-1 py-0.5 hover:bg-slate-50 disabled:hover:bg-transparent disabled:cursor-default">
            <span className="w-28 shrink-0 text-slate-600 truncate text-start">{stageName(s)}</span>
            <div className="flex-1 h-6 bg-slate-100 rounded-lg overflow-hidden"><div className={`h-full rounded-lg ${STAGE_COLORS[s]} opacity-90`} style={{ width: `${(100 * n) / funnelMax}%`, minWidth: n ? 6 : 0 }} /></div>
            <span className="w-20 shrink-0 tabular-nums text-slate-700 text-end"><b>{num(n)}</b> <span className="text-slate-400">{pct(n, funnelMax)}</span></span>
          </button>
        ))}
      </div>
      <p className="text-[11px] text-slate-400 mt-3 leading-relaxed">{t('enrollDash.funnel.hint')}</p>
      {L.funnel.some(([s, n]) => !n && s !== 'INQUIRY') && <p className="text-[11px] text-amber-700 mt-1">{t('enrollDash.funnel.unused', { stages: L.funnel.filter(([s, n]) => !n && s !== 'INQUIRY').map(([s]) => stageName(s)).join('، ') })}</p>}
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <PageHero
        icon={GaugeCircle}
        title={t('enrollDash.title')}
        subtitle={t('enrollDash.subtitle')}
        actions={canOverrideVisit(userData) ? (
          <button type="button" onClick={() => setReportOpen(true)} disabled={loading || (!perf && !perfError)} className={btn.primary}><FileText className="w-4 h-4" />{t('enrollReport.button')}</button>
        ) : null}
      />
      {reportOpen && report && <EnrollReportModal report={report} onClose={() => setReportOpen(false)} />}
      {drill && <DrillDrawer key={drill.title} drill={drill} branchName={branchName} kidsOf={famIdx.kids} seriousOf={P.ready ? (r) => P.serious[r.id] : null} onClose={() => setDrill(null)} />}

      {/* the headline */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-900 text-white p-5 md:p-7 shadow-xl shadow-slate-300/40">
        <div aria-hidden className="absolute -top-24 -start-16 w-72 h-72 rounded-full bg-sky-500/20 blur-3xl" />
        <div aria-hidden className="absolute -bottom-28 -end-10 w-80 h-80 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="relative flex flex-col lg:flex-row lg:items-center gap-6">
          <div className="flex items-center gap-5 lg:pe-6 lg:border-e border-white/10">
            <Ring value={L.n.all ? (100 * L.n.enrolled) / L.n.all : 0} size={112} stroke={11} color="#34d399" track="rgba(255,255,255,.12)" textClass="text-white" sub={t('enrollDash.hero.conversion')} />
            <div>
              <p className="text-xs text-white/60">{t('enrollDash.hero.caption')}</p>
              <p className="text-lg font-bold mt-1">{period === 'CUSTOM' ? `⁦${from || '…'} – ${to || '…'}⁩` : periodLabel(period)}</p>
              <p className="text-xs text-white/60 mt-1">{[branch ? branchName(branch) : t('common.allBranches'), track !== 'ALL' ? t(`enrollDash.track.${track}`) : '', enroll ? t(`platform.enrollFor.${enroll}`) : ''].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          <div className="flex-1 grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              [t('enrollDash.kpi.leads'), num(L.n.all), tileSub(t, L.head), () => showLeads(t('enrollDash.kpi.leads'), L.all, t('enrollDash.def.leads'))],
              [t('enrollDash.kpi.enrolled'), num(L.n.enrolled), `${tileSub(t, L.headEnrolled)} · ${t('enrollDash.kpi.conversion', { pct: pct(L.n.enrolled, L.n.all) })}`, () => showLeads(t('enrollDash.kpi.enrolled'), L.enrolled, t('enrollDash.def.enrolled'))],
              [t('enrollDash.kpi.prospects'), num(L.n.open), `${tileSub(t, L.headOpen)} · ${t('enrollDash.kpi.prospectsSub', { n: L.overdue })}`, () => showLeads(t('enrollDash.kpi.prospects'), L.open, t('enrollDash.def.open'))],
              [t('enrollDash.ratings.title'), RS?.avg != null ? `\u2066${RS.avg} / 5\u2069` : '—', RS ? t('enrollDash.hero.ratingSub', { n: RS.answered, v: RS.attended }) : '', () => setTab('visits')],
            ].map(([label, value, sub, go]) => (
              <button key={label} type="button" onClick={go} className="text-start rounded-2xl bg-white/[0.07] border border-white/10 backdrop-blur px-4 py-3 hover:bg-white/[0.12] transition">
                <p className="text-[11px] text-white/60">{label}</p>
                <p className="text-2xl md:text-3xl font-extrabold tabular-nums mt-1">{value}</p>
                {sub && <p className="text-[11px] text-white/50 mt-0.5 leading-snug">{sub}</p>}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* the filters */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-500 flex items-center gap-1.5 px-1"><Filter className="w-4 h-4" />{t('enrollDash.filters')}</span>
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          <Building2 className="w-4 h-4" />
          <select value={branch} onChange={(e) => setBranch(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="">{t('common.allBranches')}</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <span className="w-px h-6 bg-slate-200 mx-1" />
        {['ALL', 'GENERAL', 'SPECIAL'].map((k) => chip(track === k, () => setTrack(k), t(`enrollDash.track.${k}`)))}
        <span className="w-px h-6 bg-slate-200 mx-1" />
        <CalendarRange className="w-4 h-4 text-slate-400" />
        {PERIODS.map((p) => chip(period === p, () => setPeriod(p), periodLabel(p)))}
        {period === 'CUSTOM' && (
          <span className="flex items-center gap-1.5 text-sm text-slate-600">
            <label className="flex items-center gap-1">{t('enrollDash.from')}<input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="px-2 py-1 border border-slate-200 rounded-lg text-sm bg-white" /></label>
            <label className="flex items-center gap-1">{t('enrollDash.to')}<input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="px-2 py-1 border border-slate-200 rounded-lg text-sm bg-white" /></label>
          </span>
        )}
        <span className="w-px h-6 bg-slate-200 mx-1" />
        {['', ...ENROLL_FOR, 'NONE'].map((k) => chip(enroll === k, () => setEnroll(k), k ? t(`platform.enrollFor.${k}`) : t('platform.enrollFor.all')))}
      </div>

      {/* the sections */}
      <nav className="flex gap-1 overflow-x-auto bg-white rounded-2xl border border-slate-100 shadow-sm p-1.5">
        {tabs.map(([k, Icon]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm whitespace-nowrap transition ${tab === k ? 'bg-slate-900 text-white font-medium shadow' : 'text-slate-600 hover:bg-slate-100'}`}>
            <Icon className="w-4 h-4" />{t(`enrollDash.tabs.${k}`)}
          </button>
        ))}
      </nav>

      {loading ? <div className="py-20 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div> : (
        <>
          {tab === 'overview' && (
            <div className="space-y-5">
              {attention.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-500 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 text-amber-500" />{t('enrollDash.attention.title')}</span>
                  {attention.map(([k, text, go]) => <button key={text} type="button" onClick={go} className={`px-3 py-1.5 rounded-xl border text-xs font-medium ${tone[k]} hover:shadow-sm`}>{text}</button>)}
                </div>
              )}
              <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
                <Kpi icon={GraduationCap} accent="emerald" label={t('enrollDash.kpi.students')} value={num(stu.total)} sub={t('enrollDash.kpi.studentsSub')} to="/platform/students" />
                <Kpi icon={UserPlus} accent="sky" label={t('enrollDash.kpi.leads')} value={num(L.n.all)} sub={tileSub(t, L.head)} onClick={() => showLeads(t('enrollDash.kpi.leads'), L.all, t('enrollDash.def.leads'))} />
                <Kpi icon={Target} accent="indigo" label={t('enrollDash.kpi.prospects')} value={num(L.n.open)} sub={`${tileSub(t, L.headOpen)} — ${t('enrollDash.kpi.prospectsSub', { n: L.overdue })}`} onClick={() => showLeads(t('enrollDash.kpi.prospects'), L.open, t('enrollDash.def.open'))} />
                <Kpi icon={UserCheck} accent="teal" label={t('enrollDash.kpi.enrolled')} value={num(L.n.enrolled)} sub={`${tileSub(t, L.headEnrolled)} — ${t('enrollDash.kpi.conversion', { pct: pct(L.n.enrolled, L.n.all) })}`} onClick={() => showLeads(t('enrollDash.kpi.enrolled'), L.enrolled, t('enrollDash.def.enrolled'))} />
                <Kpi icon={UserX} accent="rose" label={t('enrollDash.kpi.lost')} value={num(L.n.lost)} sub={`${tileSub(t, L.headLost)} — ${t('enrollDash.kpi.lostSub', { pct: pct(L.n.lost, L.n.all) })}`} onClick={() => showLeads(t('enrollDash.kpi.lost'), L.lost, t('enrollDash.def.lost'))} />
                <Kpi icon={FileMinus2} accent="amber" label={t('enrollDash.kpi.withdrawals')} value={W ? num(W.reqs.length) : wError ? '—' : '…'} sub={W ? `${t('enrollDash.kpi.withdrawalsSub', { n: W.active })} — ${t('enrollDash.kpi.withdrawalsDef')}` : ''} onClick={W ? () => showW(t('enrollDash.kpi.withdrawals'), W.reqs, t('enrollDash.def.withdrawals')) : undefined} to={W ? undefined : '/platform/withdrawals'} />
              </div>
              <HeadcountPanel leads={L.all} sched={V} onShow={(title, rows, hint) => showLeads(title, rows, hint)} />
              <ProspectsPanel P={P} error={sigError} onShow={showLeads} />

              <Panel title={t('platform.leads.interestSplit.title')} icon={Target} accent="indigo" hint={t('platform.leads.interestSplit.dashHint', { n: L.n.open })}>
                <InterestSplit rows={L.open} byEnroll onPick={(k, e) => showLeads(`${t('enrollDash.prospects.byInterest')} — ${k === 'NONE' ? t('platform.leads.interestSplit.none') : t(`platform.leads.interest.${k}`)}${e ? ` — ${t(`platform.enrollFor.short.${e}`)}` : ''}`, L.open.filter((l) => interestOf(l) === k && (!e || (ENROLL_FOR.includes(l.enrollFor) ? l.enrollFor : 'NONE') === e)), t('enrollDash.def.interest'))} />
              </Panel>

              <Panel title={t('enrollDash.enroll.title')} icon={CalendarRange} accent="teal" hint={t('enrollDash.enroll.hint')}>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                  {E.map((x) => (
                    <div key={x.k} className={`text-start rounded-2xl border p-4 transition ${enroll === x.k ? 'border-primary ring-2 ring-primary/20' : 'border-slate-100'} bg-slate-50/50`}>
                      <div className="flex items-start justify-between gap-2">
                        <button type="button" onClick={() => setEnroll(enroll === x.k ? '' : x.k)} title={t('enrollDash.enroll.filterHint')} className={`px-2.5 py-1 rounded-lg border text-xs font-medium ${ENROLL_FOR_STYLES[x.k] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>{t(`platform.enrollFor.${x.k}`)}</button>
                        <span className="text-xs text-slate-400 tabular-nums">{x.share}</span>
                      </div>
                      <button type="button" onClick={() => showLeads(t(`platform.enrollFor.${x.k}`), x.lists.total, t('enrollDash.def.leads'))} className="block text-start mt-3 hover:text-primary">
                        <span className="text-4xl font-extrabold text-slate-900 tabular-nums">{num(x.total)}</span><span className="text-sm font-normal text-slate-400 ms-2">{t('enrollDash.enroll.unit')}</span>
                        <span className="block text-[11px] text-slate-400 mt-0.5">{tileSub(t, x.head)}</span>
                      </button>
                      <div className="grid grid-cols-4 gap-1.5 mt-4 text-center">
                        {[['open', t('enrollDash.enroll.open'), x.open, 'text-indigo-700', 'open'], ['visited', t('enrollDash.enroll.visited'), x.visited, 'text-teal-700', 'visited'], ['enrolled', t('enrollDash.enroll.enrolled'), x.enrolled, 'text-emerald-700', 'enrolled'], ['lost', t('enrollDash.enroll.lost'), x.lost, 'text-rose-600', 'lost']].map(([k, label, n, c, def]) => (
                          <button key={k} type="button" onClick={() => showLeads(`${t(`platform.enrollFor.${x.k}`)} — ${label}`, x.lists[k], t(`enrollDash.def.${def}`))} className="rounded-lg bg-white border border-slate-100 py-1.5 hover:border-primary/40 hover:shadow-sm transition"><p className={`text-base font-bold tabular-nums ${c}`}>{num(n)}</p><p className="text-[10px] text-slate-500">{label}</p></button>
                        ))}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-3">{t('enrollDash.enroll.conversion', { pct: pct(x.enrolled, x.total) })}</p>
                      {x.sources.length > 0 && <p className="text-[11px] text-slate-500 mt-1">{x.sources.map(([src, n]) => `${t(`platform.leads.sources.${src}`, src)} ${n}`).join(' · ')}</p>}
                    </div>
                  ))}
                </div>
              </Panel>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <Panel title={t('enrollDash.prospects.funnel')} icon={Target} accent="indigo" className="lg:col-span-2">{funnelBlock}</Panel>
                <Panel title={t('enrollDash.sources.title')} icon={Share2} accent="sky" hint={t('enrollDash.sources.hint', { n: L.n.all })}>{sourcesBlock}</Panel>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <Panel title={t('enrollDash.sources.trend')} icon={TrendingUp} accent="emerald" className="lg:col-span-2">{trendBlock}</Panel>
                <Panel title={t('enrollDash.ratings.title')} icon={Star} accent="amber" action={<button type="button" onClick={() => setTab('visits')} className="text-xs text-primary hover:underline">{t('enrollDash.more')}</button>}>
                  {!RS ? <div className="py-8 flex justify-center">{fbError ? <p className="text-xs text-amber-700">{fbError}</p> : <Loader2 className="w-5 h-5 animate-spin text-primary" />}</div> : !RS.attended ? <p className="text-sm text-slate-400 py-6 text-center">{t('enrollDash.ratings.none')}</p> : (
                    <div className="flex flex-col items-center gap-3 py-1">
                      <p dir="ltr" className="text-5xl font-extrabold text-slate-900 tabular-nums leading-none">{RS.avg ?? '—'}<span className="text-base text-slate-400 font-medium"> / 5</span></p>
                      <Stars value={RS.avg} size={22} />
                      <p className="text-xs text-slate-500">{t('enrollDash.ratings.avgOf', { n: RS.answered })}</p>
                      <div className="grid grid-cols-2 gap-2 w-full mt-1">
                        <Stat label={t('enrollDash.ratings.responseRate')} value={pct(RS.answered, RS.sent)} sub={`${RS.answered} / ${RS.sent}`} onClick={() => setTab('visits')} />
                        <Stat label={t('enrollDash.ratings.yes')} value={RS.yesRate == null ? '—' : `${RS.yesRate}%`} sub={`${RS.intents.YES} / ${RS.answered}`} tone="text-emerald-700" onClick={() => showVisits(t('enrollDash.ratings.intents.YES'), RS.list.filter((x) => x.intent === 'YES'), t('enrollDash.def.yes', { a: RS.intents.YES, b: RS.answered }))} />
                      </div>
                    </div>
                  )}
                </Panel>
              </div>
              <Collapse title={t('enrollDash.glossary.title')}>
                <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3 text-sm">
                  {t('enrollDash.glossary.items', { returnObjects: true }).map((x) => <div key={x.k}><dt className="font-bold text-slate-800">{x.k}</dt><dd className="text-slate-500 text-xs leading-relaxed mt-0.5">{x.v}</dd></div>)}
                </dl>
              </Collapse>
            </div>
          )}

          {tab === 'customers' && (
            <div className="space-y-5">
              <Panel title={t('enrollDash.sourcePath.title')} icon={Share2} accent="sky" hint={t('enrollDash.sourcePath.hint')}>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs text-slate-500"><tr>
                      <th className="text-start font-medium pb-2">{t('enrollDash.sourcePath.source')}</th>
                      {L.sourcePath.cols.map((k) => <th key={k} className="font-medium pb-2 px-2 text-center whitespace-nowrap">{k === 'ALL' ? t('enrollDash.kpi.leads') : k === 'LOST' ? t('enrollDash.kpi.lost') : k === 'ENROLLED' ? t('enrollDash.kpi.enrolled') : k === 'VISITED' ? t('enrollDash.sourcePath.visited') : stageName(k)}</th>)}
                      <th className="font-medium pb-2 px-2 text-center whitespace-nowrap">{t('enrollDash.sourcePath.conv')}</th>
                    </tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {L.sourcePath.rows.map((r) => (
                        <tr key={r.src}>
                          <td className="py-2 text-slate-800 whitespace-nowrap"><i className="inline-block w-2.5 h-2.5 rounded-full me-2" style={{ background: SOURCE_HEX[r.src] || '#94a3b8' }} />{t(`platform.leads.sources.${r.src}`, r.src)}</td>
                          {r.cells.map((list, i) => <td key={i} className="py-2 px-2 text-center tabular-nums"><Cell n={cnt(list)} onClick={() => showLeads(`${t(`platform.leads.sources.${r.src}`, r.src)} — ${pathHead(L.sourcePath.cols[i])}`, list, t('enrollDash.sourcePath.cellHint'))} /></td>)}
                          <td className="py-2 px-2 text-center tabular-nums text-slate-500">{pct(cnt(r.cells[L.sourcePath.cols.indexOf('ENROLLED')]), cnt(r.mine))}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900"><tr>
                      <td className="py-2 px-1">{t('enrollDash.cs.total')}</td>
                      {L.sourcePath.total.map((list, i) => <td key={i} className="py-2 px-2 text-center tabular-nums"><Cell n={cnt(list)} onClick={() => showLeads(pathHead(L.sourcePath.cols[i]), list, t('enrollDash.sourcePath.cellHint'))} /></td>)}
                      <td className="py-2 px-2 text-center tabular-nums">{pct(L.n.enrolled, L.n.all)}</td>
                    </tr></tfoot>
                  </table>
                </div>
              </Panel>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Panel title={t('enrollDash.prospects.title')} icon={Target} accent="indigo" hint={t('enrollDash.prospects.hint')}>
                  <div className="grid grid-cols-4 gap-2 mb-5">
                    {[
                      [t('enrollDash.prospects.open'), L.n.open, 'text-indigo-700', t('enrollDash.def.openShort'), () => showLeads(t('enrollDash.prospects.open'), L.open, t('enrollDash.def.open'))],
                      [t('enrollDash.prospects.overdue'), L.overdue, 'text-rose-600', t('enrollDash.def.overdueShort', { a: L.n.lateFollow, b: L.n.lateStage }), showOverdue],
                      [t('enrollDash.prospects.postponed'), L.postponed, 'text-amber-600', t('enrollDash.def.postponedShort'), () => showLeads(t('enrollDash.prospects.postponed'), L.open.filter((l) => l.sideStatus === 'POSTPONED'), t('enrollDash.def.postponed'))],
                      [t('enrollDash.prospects.waitlist'), L.waitlist, 'text-violet-600', t('enrollDash.def.waitlistShort'), () => showLeads(t('enrollDash.prospects.waitlist'), L.open.filter((l) => l.sideStatus === 'WAITLIST'), t('enrollDash.def.waitlist'))],
                    ].map(([label, n, c, sub, go]) => (
                      <Stat key={label} label={label} value={num(n)} tone={c} sub={sub} className="text-center" onClick={go} />
                    ))}
                  </div>
                  <p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.prospects.byStage')} <Info text={t('enrollDash.def.byStage')} /></p>
                  <Bars rows={L.byStage.map(([s, n]) => ({ key: s, label: stageName(s), value: n, color: STAGE_COLORS[s], onClick: () => showLeads(`${t('enrollDash.prospects.byStage')} — ${stageName(s)}`, L.open.filter((l) => l.stage === s), t('enrollDash.def.byStage')) }))} total={L.n.open} empty={t('enrollDash.empty')} />
                  <div className="mt-5 space-y-2">
                    <Collapse title={t('enrollDash.prospects.byInterest')}>
                      <div className="flex flex-wrap gap-2">
                        {L.byInterest.map(([k, n]) => (
                          <button type="button" key={k || 'none'} onClick={() => showLeads(`${t('enrollDash.prospects.byInterest')} — ${k ? t(`platform.leads.interest.${k}`) : t('enrollDash.prospects.noInterest')}`, L.open.filter((l) => (l.interest || '') === k), t('enrollDash.def.interest'))} className={`px-3 py-1.5 rounded-xl text-sm border hover:shadow-sm ${{ HIGH: 'bg-emerald-50 border-emerald-200 text-emerald-800', MEDIUM: 'bg-sky-50 border-sky-200 text-sky-800', HESITANT: 'bg-amber-50 border-amber-200 text-amber-800', LOW: 'bg-rose-50 border-rose-200 text-rose-700', '': 'bg-white border-slate-200 text-slate-500' }[k]}`}>
                            {k ? t(`platform.leads.interest.${k}`) : t('enrollDash.prospects.noInterest')}: <b className="tabular-nums">{num(n)}</b>
                          </button>
                        ))}
                      </div>
                    </Collapse>
                    <Collapse title={t('enrollDash.prospects.funnel')}>{funnelBlock}</Collapse>
                  </div>
                </Panel>

                <Panel title={t('enrollDash.lost.title')} icon={UserX} accent="rose" hint={t('enrollDash.lost.hint')}>
                  <div className="grid grid-cols-3 gap-2 mb-5">
                    {[
                      [t('enrollDash.lost.count'), num(L.n.lost), 'text-rose-600', t('enrollDash.def.lostShort'), () => showLeads(t('enrollDash.lost.count'), L.lost, t('enrollDash.def.lost'))],
                      [t('enrollDash.lost.rate'), pct(L.n.lost, L.n.all), 'text-slate-800', t('enrollDash.def.lostRate', { a: L.n.lost, b: L.n.all }), () => showLeads(t('enrollDash.lost.count'), L.lost, t('enrollDash.def.lost'))],
                      [t('enrollDash.lost.unqualified'), num(L.unqualified), 'text-slate-500', t('enrollDash.def.unqShort'), () => showLeads(t('enrollDash.lost.unqualified'), L.unq, t('enrollDash.def.unq'))],
                    ].map(([label, v, c, sub, go]) => (
                      <Stat key={label} label={label} value={v} tone={c} sub={sub} className="text-center" onClick={go} />
                    ))}
                  </div>
                  <p className="text-xs font-bold text-slate-500 mb-1">{t('headcount.reasons.lost')}</p>
                  <p className="text-[11px] text-slate-400 mb-3">{tileSub(t, L.headLost)}</p>
                  <Bars rows={L.reasons.map(([r, n, h, rows]) => { const name = r ? t(`platform.leads.loss.${r}`, r) : t('enrollDash.lost.noReason'); return { key: r || 'none', label: `${name} · ${t('headcount.reasons.families', { n: h.families })}`, value: n, color: 'bg-rose-500', onClick: () => showLeads(`${t('headcount.reasons.lost')} — ${name}`, rows, t('enrollDash.def.lost')) }; })} total={L.n.lost} empty={t('enrollDash.lost.none')} />
                  <p className="text-xs font-bold text-slate-500 mt-6 mb-1">{t('headcount.reasons.unq')}</p>
                  <p className="text-[11px] text-slate-400 mb-3">{tileSub(t, L.headUnq)}</p>
                  <Bars rows={L.unqReasons.map(([r, n, h, rows]) => { const name = r || t('headcount.reasons.none'); return { key: r || 'none', label: `${name} · ${t('headcount.reasons.families', { n: h.families })}`, value: n, color: 'bg-slate-500', onClick: () => showLeads(`${t('headcount.reasons.unq')} — ${name}`, rows, t('enrollDash.def.unq')) }; })} total={L.unqualified} empty={t('headcount.reasons.noneUnq')} />
                  <div className="mt-5 space-y-2">
                    {L.lostAt.length > 0 && <Collapse title={t('enrollDash.lost.atStage')}><Bars rows={L.lostAt.map(([s, n]) => ({ key: s, label: stageName(s), value: n, color: 'bg-rose-300', onClick: () => showLeads(`${t('enrollDash.lost.atStage')} — ${stageName(s)}`, L.lost.filter((l) => l.stage === s), t('enrollDash.def.lostAt')) }))} total={L.n.lost} /></Collapse>}
                    {L.lostBySource.length > 0 && <Collapse title={t('enrollDash.lost.bySource')}><Bars rows={L.lostBySource.map(([s, n]) => ({ key: s, label: t(`platform.leads.sources.${s}`, s), value: n, color: 'bg-orange-400', onClick: () => showLeads(`${t('enrollDash.lost.bySource')} — ${t(`platform.leads.sources.${s}`, s)}`, L.lost.filter((l) => (l.source || 'OTHER') === s), t('enrollDash.def.lost')) }))} total={L.n.lost} /></Collapse>}
                  </div>
                </Panel>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Panel title={t('enrollDash.sources.title')} icon={Share2} accent="sky" hint={t('enrollDash.sources.hint', { n: L.n.all })}>
                  {sourcesBlock}
                  <div className="mt-5"><Collapse title={t('enrollDash.sources.trend')}>{trendBlock}</Collapse></div>
                </Panel>
                <Panel title={t('enrollDash.schools.title')} icon={School} accent="violet" hint={t('enrollDash.schools.hint')}>
                  <p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.schools.all')}</p>
                  <Bars rows={L.schools.slice(0, 6).map(([n, c]) => ({ key: n, label: n, value: c, colorHex: '#8b5cf6', max: L.schools[0]?.[1], onClick: () => showLeads(n, leadsOfSchool(L.all, n), t('enrollDash.schools.hint')) }))} empty={t('enrollDash.schools.none')} />
                  <div className="mt-5 space-y-2">
                    {L.schools.length > 6 && <Collapse title={t('enrollDash.schools.rest')} count={L.schools.length - 6}><Bars rows={L.schools.slice(6).map(([n, c]) => ({ key: n, label: n, value: c, colorHex: '#a78bfa', max: L.schools[0]?.[1], onClick: () => showLeads(n, leadsOfSchool(L.all, n), t('enrollDash.schools.hint')) }))} /></Collapse>}
                    <Collapse title={t('enrollDash.schools.enrolled')} count={L.schoolsEnrolled.length}><Bars rows={L.schoolsEnrolled.map(([n, c]) => ({ key: n, label: n, value: c, colorHex: '#10b981', max: L.schoolsEnrolled[0]?.[1], onClick: () => showLeads(n, leadsOfSchool(L.enrolled, n), t('enrollDash.schools.enrolled')) }))} empty={t('enrollDash.schools.none')} /></Collapse>
                  </div>
                </Panel>
              </div>
            </div>
          )}

          {tab === 'visits' && (
            <div className="space-y-5">
              <Panel title={t('headcount.visits.title')} icon={CalendarRange} accent="sky" hint={t('headcount.notes.appointed')}>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {[
                    [t('headcount.visits.appointed'), L.B.appointed, 'text-sky-700', t('headcount.notes.appointed')],
                    [t('headcount.visits.scheduled'), V, 'text-indigo-700', t('headcount.notes.scheduled', { n: V.visits })],
                    [t('headcount.visits.visited'), L.B.visited, 'text-teal-700', t('headcount.notes.visited')],
                  ].map(([label, h, c, sub]) => <Stat key={label} label={label} value={num(h.students)} tone={c} sub={`${tileSub(t, h)} — ${sub}`} onClick={() => showLeads(label, h.rows, sub)} />)}
                </div>
              </Panel>
              <VisitStaffPanel data={vm} error={vmError} branchName={branchName} t={t} />
              <VisitRatingsPanel s={RS} state={{ error: fbError }} branchName={branchName} t={t} onVisits={showVisits} />
            </div>
          )}

          {tab === 'enrolled' && (
            <div className="space-y-5">
              <Panel title={t('enrollDash.enrolled.title')} icon={UserCheck} accent="emerald" hint={t('enrollDash.enrolled.hint')}>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6">
                  <Stat label={t('enrollDash.enrolled.students')} value={num(R.students)} tone="text-emerald-700" sub={t('enrollDash.def.rStudents')} onClick={() => showLeads(t('enrollDash.enrolled.students'), R.files, t('enrollDash.def.rStudents'))} />
                  <Stat label={t('enrollDash.enrolled.families')} value={num(R.families)} tone="text-teal-700" sub={t('enrollDash.def.rFamilies')} onClick={() => showLeads(t('enrollDash.enrolled.families'), R.files, t('enrollDash.def.rFamilies'))} />
                  <Stat label={t('enrollDash.enrolled.inPeriod')} value={num(R.inPeriod.length)} tone="text-indigo-700" sub={t('enrollDash.enrolled.inPeriodSub', R.inPeriodHead)} onClick={() => showLeads(t('enrollDash.enrolled.inPeriod'), R.inPeriod, t('enrollDash.def.inPeriod'))} />
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div><p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.enrolled.byBranch')}</p><Bars rows={R.byBranch.map(([b, n]) => ({ key: b, label: branchName(b), value: n, color: 'bg-emerald-500', onClick: () => showLeads(`${t('enrollDash.enrolled.byBranch')} — ${branchName(b)}`, R.filesOf((r) => r.branch === b), t('enrollDash.def.rStudents')) }))} total={R.students} empty={t('enrollDash.empty')} /></div>
                  <div><p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.enrolled.byStage')}</p><Bars rows={R.byStage.map(([k, n]) => ({ key: k, label: t(`platform.leads.schoolStage.${k}`), value: n, color: 'bg-teal-500', onClick: () => showLeads(`${t('enrollDash.enrolled.byStage')} — ${t(`platform.leads.schoolStage.${k}`)}`, R.filesOf((r) => r.stage === k), t('enrollDash.def.rStudents')) }))} total={R.students} empty={t('enrollDash.empty')} /></div>
                  <div><p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.enrolled.byCurriculum')}</p><Bars rows={R.byCurriculum.map(([c, n]) => ({ key: c || '—', label: deptName(c), value: n, color: 'bg-indigo-500', onClick: () => showLeads(`${t('enrollDash.enrolled.byCurriculum')} — ${deptName(c)}`, R.filesOf((r) => r.curriculum === c), t('enrollDash.def.rStudents')) }))} total={R.students} empty={t('enrollDash.empty')} /></div>
                </div>
                {R.students > 0 && (
                  <div className="mt-6 space-y-2">
                    <Collapse title={t('enrollDash.enrolled.matrixBranch')}><Matrix title="" stages={R.stages} rows={R.branchMatrix.map((r) => ({ ...r, label: branchName(r.key) }))} t={t} /></Collapse>
                    <Collapse title={t('enrollDash.enrolled.matrixCurriculum')}><Matrix title="" stages={R.stages} rows={R.currMatrix.map((r) => ({ ...r, label: deptName(r.key) }))} t={t} /></Collapse>
                  </div>
                )}
              </Panel>
              <Panel title={t('enrollDash.docs.title')} icon={ListOrdered} accent="amber" hint={t('enrollDash.docs.hint')}>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-5">
                  <Stat label={t('enrollDash.docs.students')} value={num(R.docsStudents)} tone="text-amber-700" sub={t('enrollDash.docs.studentsSub')} onClick={() => showLeads(t('enrollDash.docs.students'), R.docsFiles, t('enrollDash.docs.studentsSub'), Object.fromEntries(R.docsFiles.map((l) => [l.id, `${t('platform.leads.docsMissing')}: ${missingDocs(l).map((k) => t(`platform.leads.docs.${k}`)).join('، ')}`])))} />
                  <Stat label={t('enrollDash.docs.files')} value={num(headOf(R.docsFiles).families)} sub={t('enrollDash.docs.filesSub', { total: R.families })} onClick={() => showLeads(t('enrollDash.docs.files'), R.docsFiles, t('enrollDash.docs.filesSub', { total: R.families }))} />
                  <Stat label={t('enrollDash.docs.complete')} value={num(headOf(R.files.filter((l) => !docsIncomplete(l))).families)} tone="text-emerald-700" sub={t('enrollDash.docs.completeSub')} onClick={() => showLeads(t('enrollDash.docs.complete'), R.files.filter((l) => !docsIncomplete(l)), t('enrollDash.docs.completeSub'))} />
                </div>
                <p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.docs.byType')}</p>
                <Bars rows={R.docsByType.map(([k, list]) => ({ key: k, label: t(`platform.leads.docs.${k}`), value: cnt(list), color: 'bg-amber-500', onClick: () => showLeads(`${t('enrollDash.docs.missing')}: ${t(`platform.leads.docs.${k}`)}`, list, t('enrollDash.docs.byType')) }))} total={R.students} empty={t('enrollDash.docs.allIn')} />
              </Panel>
              <Panel title={t('enrollDash.students.title')} icon={GraduationCap} accent="teal" hint={t('enrollDash.students.hint')}>
                <p className="text-4xl font-extrabold text-slate-900 tabular-nums mb-1">{num(stu.total)}<span className="text-sm font-normal text-slate-400 ms-2">{t('enrollDash.students.unit')}</span></p>
                <p className="text-[11px] text-slate-400 mb-5">{t('enrollDash.def.students')}</p>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div><p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.students.byBranch')}</p><Bars rows={stu.byBranch.map(([b, n]) => ({ key: b, label: branchName(b), value: n, color: 'bg-emerald-500' }))} total={stu.total} empty={t('enrollDash.empty')} /></div>
                  {stu.byStage.length > 1 && <div><p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.students.byStage')}</p><Bars rows={stu.byStage.map(([s, n]) => ({ key: s, label: s, value: n, color: 'bg-teal-400' }))} total={stu.total} /></div>}
                </div>
              </Panel>
            </div>
          )}

          {tab === 'cs' && (
            <Panel title={t('enrollDash.cs.title')} icon={Headset} accent="sky" hint={t('enrollDash.cs.hint')}>
              {perfError ? <p className="text-sm text-rose-600 py-4 text-center">{perfError}</p>
                : !perf ? <div className="py-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
                  : !perf.staff.length ? <p className="text-sm text-slate-400 py-4 text-center">{t('enrollDash.cs.empty')}</p> : <><p className="text-[11px] text-slate-400 mb-2">{t('headcount.csHint')}</p><CsTable staff={perf.staff} t={t} onDrill={showStaff} heads={staffHeads} /></>}
            </Panel>
          )}

          {tab === 'withdrawals' && (
            <Panel title={t('enrollDash.withdrawals.title')} icon={FileMinus2} accent="amber" hint={t('enrollDash.withdrawals.hint')}>
              {wError ? (
                <p className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-xl p-3 flex items-center gap-2"><AlertTriangle className="w-4 h-4" />{wError}</p>
              ) : !W ? <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div> : (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                    {[
                      [t('enrollDash.withdrawals.total'), num(W.reqs.length), 'text-slate-900', W.reqs, 'wTotal'],
                      [t('enrollDash.withdrawals.active'), num(W.active), 'text-sky-700', W.reqs.filter((r) => W_ACTIVE.includes(r.status)), 'wActive'],
                      [t('enrollDash.withdrawals.late'), num(W.late), 'text-rose-600', W.lateList, 'wLate'],
                      [t('enrollDash.withdrawals.withdrawn'), num(W.status.HANDED || 0), 'text-slate-800', W.reqs.filter((r) => r.status === 'HANDED'), 'wHanded'],
                      [t('enrollDash.withdrawals.retained'), num(W.status.RETAINED || 0), 'text-emerald-700', W.reqs.filter((r) => r.status === 'RETAINED'), 'wRetained'],
                      [t('enrollDash.withdrawals.retention'), W.retention == null ? '—' : `${W.retention}%`, 'text-emerald-700', null, 'wRetention'],
                    ].map(([label, v, c, rows, def]) => <Stat key={label} label={label} value={v} tone={c} sub={t(`enrollDash.def.${def}`)} className="text-center" onClick={rows ? () => showW(label, rows, t(`enrollDash.def.${def}`)) : undefined} />)}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.withdrawals.path')}{W.avgDays != null && <span className="text-slate-400 font-normal"> — {t('enrollDash.withdrawals.avgDays', { n: Math.round(W.avgDays * 10) / 10 })}</span>}</p>
                    <div className="flex flex-wrap items-stretch gap-1.5">
                      {W_PATH.map((s, i) => (
                        <div key={s} className="flex items-center gap-1.5">
                          <button type="button" disabled={!W.status[s]} onClick={() => showW(t(`withdrawals.status.${s}`), W.reqs.filter((r) => r.status === s), t('enrollDash.def.wStatus'))} className="rounded-2xl border border-slate-200 bg-white hover:shadow-md transition px-3.5 py-2.5 min-w-[110px] text-center disabled:hover:shadow-none">
                            <span className={`inline-block w-2 h-2 rounded-full ${W_BAR[s]} me-1.5`} /><span className="text-xs text-slate-600">{t(`withdrawals.status.${s}`)}</span>
                            <p className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">{num(W.status[s] || 0)}</p>
                          </button>
                          {i < W_PATH.length - 1 && <ArrowLeft className="w-4 h-4 text-slate-300 shrink-0" />}
                        </div>
                      ))}
                      <div className="flex items-center gap-1.5 ms-2 ps-3 border-s border-slate-200">
                        {['RETAINED', 'CANCELLED'].map((s) => (
                          <button key={s} type="button" disabled={!W.status[s]} onClick={() => showW(t(`withdrawals.status.${s}`), W.reqs.filter((r) => r.status === s), t('enrollDash.def.wStatus'))} className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 min-w-[110px] text-center hover:bg-white">
                            <span className={`inline-block w-2 h-2 rounded-full ${W_BAR[s]} me-1.5`} /><span className="text-xs text-slate-600">{t(`withdrawals.status.${s}`)}</span>
                            <p className="text-xl font-extrabold text-slate-700 tabular-nums mt-0.5">{num(W.status[s] || 0)}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex h-3 rounded-full overflow-hidden bg-slate-100 mt-4">
                      {W_STATUSES.map((s) => (W.status[s] ? <div key={s} className={W_BAR[s]} style={{ width: `${(100 * W.status[s]) / Math.max(1, W.reqs.length)}%` }} title={`${t(`withdrawals.status.${s}`)}: ${W.status[s]}`} /> : null))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Collapse title={t('enrollDash.withdrawals.reasons')} count={W.reasons.length} defaultOpen>
                      <Bars rows={W.reasons.map(([k, n]) => ({ key: k, label: W_REASON_AR[k] || k, value: n, color: 'bg-amber-500', onClick: () => showW(W_REASON_AR[k] || k, W.reqs.filter((r) => r.status !== 'CANCELLED' && (r.reasons || []).includes(k)), t('enrollDash.def.wReason')) }))} total={W.reqs.filter((r) => r.status !== 'CANCELLED').length} empty={t('enrollDash.withdrawals.none')} />
                    </Collapse>
                    {W.destinations.length > 0 && (
                      <Collapse title={t('enrollDash.withdrawals.destinations')} count={W.destinations.length} defaultOpen>
                        <Bars rows={W.destinations.map(([k, n]) => ({ key: k, label: k, value: n, color: 'bg-sky-500', onClick: () => showW(k, W.reqs.filter((r) => r.status !== 'CANCELLED' && (r.destination || '').trim() === k), t('enrollDash.def.wReason')) }))} total={W.reqs.filter((r) => r.status !== 'CANCELLED').length} empty={t('enrollDash.withdrawals.none')} />
                      </Collapse>
                    )}
                    <Collapse title={t('enrollDash.withdrawals.joinYears')} count={W.joinYears.length}>
                      <Bars rows={W.joinYears.map(([k, n]) => ({ key: k, label: k, value: n, color: 'bg-indigo-500', onClick: () => showW(`${t('enrollDash.withdrawals.joinYear')} ${k}`, W.reqs.filter((r) => r.status !== 'CANCELLED' && (r.inquiry?.joinYear || '').includes(k)), t('enrollDash.def.wReason')) }))} total={W.reqs.filter((r) => r.status !== 'CANCELLED').length} empty={t('enrollDash.withdrawals.none')} />
                      {W.notAsked.length > 0 && <button type="button" onClick={() => showW(t('enrollDash.withdrawals.notAsked'), W.notAsked, t('enrollDash.def.wReason'))} className="mt-3 text-xs text-amber-700 hover:underline">{t('enrollDash.withdrawals.notAskedN', { n: W.notAsked.length })}</button>}
                    </Collapse>
                    <Collapse title={t('enrollDash.withdrawals.prevSchools')} count={W.prevSchools.length}>
                      <Bars rows={W.prevSchools.map(([k, n]) => ({ key: k, label: k, value: n, color: 'bg-teal-500', onClick: () => showW(k, W.reqs.filter((r) => r.status !== 'CANCELLED' && (r.inquiry?.prevSchool || '').trim() === k), t('enrollDash.def.wReason')) }))} total={W.reqs.filter((r) => r.status !== 'CANCELLED').length} empty={t('enrollDash.withdrawals.none')} />
                    </Collapse>
                    <Collapse title={t('enrollDash.withdrawals.byBranch')} count={W.byBranch.length}>
                      <Bars rows={W.byBranch.map(([b, n]) => ({ key: b, label: branchName(b), value: n, color: 'bg-orange-400', onClick: () => showW(branchName(b), W.reqs.filter((r) => r.status !== 'CANCELLED' && (r.student?.branch || '—') === b), t('enrollDash.def.wReason')) }))} total={W.reqs.filter((r) => r.status !== 'CANCELLED').length} empty={t('enrollDash.withdrawals.none')} />
                      <p className="text-xs text-slate-500 mt-4">{t('enrollDash.withdrawals.studentsLeft', { n: W.withdrawn.length })}</p>
                    </Collapse>
                  </div>
                </div>
              )}
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
