import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { collection, getDocs, onSnapshot } from 'firebase/firestore';
import {
  Headset, FileText, GaugeCircle, GraduationCap, UserPlus, Target, UserCheck, UserX, FileMinus2, Share2, Filter, TrendingUp, Building2, School, ArrowLeft, Loader2, AlertTriangle, CalendarRange,
} from 'lucide-react';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../../config/firebase';
import useAuthStore from '../../stores/useAuthStore';
import { canOverrideVisit } from '../../config/adminPermissions';
import { makeEnrollReport } from '../../utils/enrollReport';
import EnrollReportModal from '../../components/platform/EnrollReportModal';
import { useBranches, useDepartments } from '../../hooks/useOrgData';
import { schoolStageOf, SCHOOL_STAGES, topPreviousSchools } from '../../utils/leadStudents';
import { useSlaSettings } from '../../utils/businessTime';
import { usePlatformSettings, isSpecialLead, ENROLL_FOR, ENROLL_FOR_STYLES, LEAD_STAGES, LOSS_REASONS, LEAD_SOURCES, INTEREST_LEVELS, STAGE_COLORS } from '../../config/platform';
import { callW, W_STATUSES, W_ACTIVE } from '../../config/withdrawals';
import { W_REASON_AR } from '../../utils/withdrawalForm';
import { leadOpen, reached, stageOverdue, followUpOverdue, tsMs } from '../../components/platform/leadUtils';
import PageHero from '../../components/common/PageHero';
import { btn } from '../../components/platform/ui';

// «متابعة التسجيلات» — the owner's registration dashboard: the school's
// current students, new customers and where they come from, prospects and
// their stages, lost customers and why, and the withdrawal requests (counts,
// reasons and where each one stands). Read-only: it reads the leads, the
// student roster and the withdrawals list the platform already holds.

const SOURCE_COLORS = {
  CALL_CENTER: 'bg-sky-500', WHATSAPP: 'bg-emerald-500', WALK_IN: 'bg-teal-500', WEBSITE: 'bg-indigo-500', CAMPAIGN: 'bg-fuchsia-500', META: 'bg-blue-600', REFERRAL: 'bg-amber-500', OTHER: 'bg-slate-400',
};
const W_PATH = ['NEW', 'THINKING', 'EXEC', 'APPROVED', 'READY', 'HANDED'];
const W_BAR = { NEW: 'bg-sky-500', THINKING: 'bg-amber-500', EXEC: 'bg-violet-500', APPROVED: 'bg-indigo-500', READY: 'bg-teal-500', HANDED: 'bg-slate-600', RETAINED: 'bg-emerald-500', CANCELLED: 'bg-slate-300' };
const PERIODS = ['ALL', 'MONTH', 'D90', 'YEAR', 'CUSTOM'];
const DAY = 86400e3;

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');
const num = (n) => Number(n || 0).toLocaleString('en-US');
const countBy = (list, key) => list.reduce((m, x) => { const k = key(x); m[k] = (m[k] || 0) + 1; return m; }, {});

function Card({ title, icon: Icon, tone = 'text-slate-700', hint, children, className = '' }) {
  return (
    <section className={`bg-white rounded-2xl border border-slate-100 shadow-sm p-5 ${className}`}>
      <div className="mb-4">
        <h3 className={`font-bold text-sm flex items-center gap-2 ${tone}`}>{Icon && <Icon className="w-4 h-4" />}{title}</h3>
        {hint && <p className="text-xs text-slate-400 mt-0.5">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

// Horizontal bars: label, value, share of the total.
function Bars({ rows, total, empty }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length || !rows.some((r) => r.value)) return <p className="text-sm text-slate-400 py-4 text-center">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-slate-700 truncate">{r.label}</span>
            <span className="tabular-nums shrink-0"><b className="text-slate-900">{num(r.value)}</b>{total ? <span className="text-xs text-slate-400 ms-1.5">{pct(r.value, total)}</span> : null}</span>
          </div>
          <div className="h-2.5 rounded-full bg-slate-100 mt-1 overflow-hidden"><div className={`h-full rounded-full ${r.color || 'bg-primary'}`} style={{ width: `${Math.max(2, (100 * r.value) / max)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

function Kpi({ icon: Icon, label, value, sub, gradient, to }) {
  const body = (
    <div className={`relative overflow-hidden rounded-2xl p-4 text-white shadow-sm bg-gradient-to-br ${gradient} h-full`}>
      <Icon className="absolute -bottom-3 -start-3 w-20 h-20 text-white/10" />
      <p className="text-xs text-white/80 flex items-center gap-1.5"><Icon className="w-4 h-4" />{label}</p>
      <p className="text-3xl font-bold mt-1.5 tabular-nums">{value}</p>
      {sub && <p className="text-[11px] text-white/80 mt-0.5">{sub}</p>}
    </div>
  );
  return to ? <Link to={to} className="block hover:-translate-y-0.5 transition">{body}</Link> : body;
}

// Counts by school stage for each row (branch / curriculum), with totals.
function Matrix({ title, stages, rows, t }) {
  return (
    <div className="overflow-x-auto">
      <p className="text-xs font-bold text-slate-500 mb-2">{title}</p>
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

// The customer-service table: their calls and WhatsApp on the new customers, and where their files stand.
function CsTable({ staff, t }) {
  const sum = (k) => staff.reduce((a, r) => a + (r[k] || 0), 0);
  const rate = (r) => (r.attempts ? `${Math.round((100 * r.answered) / r.attempts)}%` : '—');
  const heads = ['employee', 'owned', 'overdue', 'never', 'attempts', 'answered', 'noAnswer', 'rate', 'whatsapp', 'api', 'touched', 'enrolled', 'response'];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-slate-500 bg-slate-50"><tr>{heads.map((h) => <th key={h} className={`px-2 py-2 font-medium ${h === 'employee' ? 'text-start' : 'text-center'}`}>{t(`enrollDash.cs.${h}`)}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {staff.map((r) => (
            <tr key={r.id}>
              <td className="px-2 py-2 font-medium text-slate-800 whitespace-nowrap">{r.name}</td>
              <td className="px-2 py-2 text-center tabular-nums">{num(r.owned)}</td>
              <td className={`px-2 py-2 text-center tabular-nums ${r.overdue ? 'text-rose-600 font-bold' : ''}`}>{num(r.overdue)}</td>
              <td className={`px-2 py-2 text-center tabular-nums ${r.neverContacted ? 'text-amber-600 font-bold' : ''}`}>{num(r.neverContacted)}</td>
              <td className="px-2 py-2 text-center tabular-nums font-bold text-slate-900">{num(r.attempts)}</td>
              <td className="px-2 py-2 text-center tabular-nums text-emerald-700">{num(r.answered)}</td>
              <td className="px-2 py-2 text-center tabular-nums text-rose-600">{num(r.noAnswer)}</td>
              <td className="px-2 py-2 text-center tabular-nums">{rate(r)}</td>
              <td className="px-2 py-2 text-center tabular-nums font-bold text-slate-900">{num(r.whatsapp)}</td>
              <td className="px-2 py-2 text-center tabular-nums text-emerald-700">{num(r.apiMessages)}</td>
              <td className="px-2 py-2 text-center tabular-nums">{num(r.filesTouched)}</td>
              <td className="px-2 py-2 text-center tabular-nums text-teal-700 font-medium">{num(r.enrolled)}</td>
              <td className="px-2 py-2 text-center tabular-nums">{r.avgFirstResponseH == null ? '—' : t('enrollDash.cs.hours', { n: r.avgFirstResponseH })}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-slate-900 font-bold">
          <tr>
            <td className="px-2 py-2">{t('enrollDash.cs.total')}</td>
            {['owned', 'overdue', 'neverContacted', 'attempts', 'answered', 'noAnswer'].map((k) => <td key={k} className="px-2 py-2 text-center tabular-nums">{num(sum(k))}</td>)}
            <td className="px-2 py-2 text-center tabular-nums">{sum('attempts') ? `${Math.round((100 * sum('answered')) / sum('attempts'))}%` : '—'}</td>
            {['whatsapp', 'apiMessages', 'filesTouched', 'enrolled'].map((k) => <td key={k} className="px-2 py-2 text-center tabular-nums">{num(sum(k))}</td>)}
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

  useEffect(() => onSnapshot(collection(db, 'leads'), (s) => setLeads(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setLeads([])), []);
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
    const lost = all.filter((l) => l.sideStatus === 'LOST');
    const sources = LEAD_SOURCES.map((s) => [s, all.filter((l) => l.source === s).length]).filter(([, n]) => n);
    const other = all.filter((l) => !LEAD_SOURCES.includes(l.source)).length;
    const funnel = LEAD_STAGES.map((s) => [s, all.filter((l) => reached(l, s)).length]);
    // The last six months, oldest first.
    const now = new Date();
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
      const pool = (leads || []).filter((l) => (!branch || l.branch === branch) && (track === 'ALL' || isSpecialLead(l) === (track === 'SPECIAL')) && (!enroll || (l.enrollFor || 'NONE') === enroll));
      return {
        key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString('en-GB', { month: 'short' }),
        created: pool.filter((l) => tsMs(l.createdAt) >= d.getTime() && tsMs(l.createdAt) < end).length,
        enrolled: pool.filter((l) => l.stage === 'ENROLLED' && tsMs(l.enrolledAt) >= d.getTime() && tsMs(l.enrolledAt) < end).length,
      };
    });
    return {
      all, open, enrolled, lost, sources: [...sources, ...(other ? [['OTHER', other]] : [])].sort((a, b) => b[1] - a[1]), funnel, months,
      schools: topPreviousSchools(all, 10), schoolsEnrolled: topPreviousSchools(enrolled, 10),
      unqualified: all.filter((l) => l.sideStatus === 'UNQUALIFIED').length,
      postponed: open.filter((l) => l.sideStatus === 'POSTPONED').length,
      waitlist: open.filter((l) => l.sideStatus === 'WAITLIST').length,
      overdue: open.filter((l) => stageOverdue(l, settings, slaCfg) || followUpOverdue(l)).length,
      byStage: LEAD_STAGES.filter((s) => s !== 'ENROLLED').map((s) => [s, open.filter((l) => l.stage === s).length]),
      byInterest: [...INTEREST_LEVELS, ''].map((k) => [k, open.filter((l) => (l.interest || '') === k).length]),
      reasons: [...LOSS_REASONS, ''].map((r) => [r, lost.filter((l) => (l.sideReason || '') === r).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]),
      lostAt: LEAD_STAGES.map((s) => [s, lost.filter((l) => l.stage === s).length]).filter(([, n]) => n),
      lostBySource: Object.entries(countBy(lost, (l) => l.source || 'OTHER')).sort((a, b) => b[1] - a[1]),
    };
  }, [leads, branch, track, enroll, since, until, settings, slaCfg]); // eslint-disable-line react-hooks/exhaustive-deps

  // New customers by what they register for (the filter above is not applied, so the three can be compared).
  const E = useMemo(() => {
    const base = (leads || []).filter((l) => (!branch || l.branch === branch) && (track === 'ALL' || isSpecialLead(l) === (track === 'SPECIAL')) && inRange(tsMs(l.createdAt)));
    return [...ENROLL_FOR, 'NONE'].map((k) => {
      const list = base.filter((l) => (l.enrollFor || 'NONE') === k);
      const sources = Object.entries(countBy(list, (l) => l.source || 'OTHER')).sort((a, b) => b[1] - a[1]).slice(0, 3);
      return { k, total: list.length, share: pct(list.length, base.length), open: list.filter(leadOpen).length, enrolled: list.filter((l) => l.stage === 'ENROLLED').length, lost: list.filter((l) => l.sideStatus === 'LOST').length, visited: list.filter((l) => reached(l, 'VISITED')).length, sources };
    });
  }, [leads, branch, track, since, until]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- withdrawals ----------------------------------------------------------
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
    return {
      reqs, withdrawn, status, reasons, avgDays,
      active: reqs.filter((r) => W_ACTIVE.includes(r.status)).length,
      retention: decided ? Math.round((100 * (status.RETAINED || 0)) / decided) : null,
      late: reqs.filter((r) => (r.status === 'NEW' && !r.contacts?.length && Date.now() - r.createdAt > DAY) || (r.status === 'THINKING' && r.decision?.followUpAt && r.decision.followUpAt < Date.now())).length,
      byBranch: Object.entries(countBy(counted, (r) => r.student?.branch || '—')).sort((a, b) => b[1] - a[1]),
    };
  }, [wData, branch, since, until]); // eslint-disable-line react-hooks/exhaustive-deps

  // The customers who were registered (the students of every enrolled file) by branch, school stage and curriculum.
  const R = useMemo(() => {
    const files = (leads || []).filter((l) => l.stage === 'ENROLLED' && (!branch || l.branch === branch)
      && (track === 'ALL' || isSpecialLead(l) === (track === 'SPECIAL')) && (!enroll || (l.enrollFor || 'NONE') === enroll)
      && inRange(tsMs(l.enrolledAt)));
    const rows = files.flatMap((l) => ((l.students || []).length ? l.students : [{}]).map((s) => ({ branch: l.branch || '', stage: s.grade ? schoolStageOf(s.grade) : 'OTHER', curriculum: s.curriculum || '' })));
    const stages = SCHOOL_STAGES.filter((k) => rows.some((r) => r.stage === k));
    const cell = (list) => Object.fromEntries(stages.map((k) => [k, list.filter((r) => r.stage === k).length]));
    const branchIds = [...new Set(rows.map((r) => r.branch))].sort((a, b) => rows.filter((r) => r.branch === b).length - rows.filter((r) => r.branch === a).length);
    const currIds = [...new Set(rows.map((r) => r.curriculum))].sort((a, b) => rows.filter((r) => r.curriculum === b).length - rows.filter((r) => r.curriculum === a).length);
    return {
      families: files.length, students: rows.length, stages,
      byBranch: branchIds.map((b) => [b, rows.filter((r) => r.branch === b).length]),
      byStage: stages.map((k) => [k, rows.filter((r) => r.stage === k).length]),
      byCurriculum: currIds.map((c) => [c, rows.filter((r) => r.curriculum === c).length]),
      branchMatrix: branchIds.map((b) => ({ key: b, cells: cell(rows.filter((r) => r.branch === b)) })),
      currMatrix: currIds.map((c) => ({ key: c, cells: cell(rows.filter((r) => r.curriculum === c)) })),
    };
  }, [leads, branch, track, enroll, since, until]); // eslint-disable-line react-hooks/exhaustive-deps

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
    return makeEnrollReport({ t, periodText, filters, L, R, E, stu, W, perf, branchName, deptName, reasonLabel: (k) => W_REASON_AR[k] || k });
  }, [reportOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const chip = (active, onClick, label) => (
    <button key={label} onClick={onClick} className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors ${active ? 'bg-primary text-white font-medium' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</button>
  );
  const maxMonth = Math.max(1, ...L.months.map((m) => Math.max(m.created, m.enrolled)));
  const funnelMax = Math.max(1, L.funnel[0]?.[1] || 0);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <PageHero
        icon={GaugeCircle}
        title={t('enrollDash.title')}
        subtitle={t('enrollDash.subtitle')}
        actions={canOverrideVisit(userData) ? (
          <button type="button" onClick={() => setReportOpen(true)} disabled={loading || (!perf && !perfError)} className={btn.primary}><FileText className="w-4 h-4" />{t('enrollReport.button')}</button>
        ) : null}
      />
      {reportOpen && report && <EnrollReportModal report={report} onClose={() => setReportOpen(false)} />}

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

      {loading ? <div className="py-20 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <Kpi icon={GraduationCap} label={t('enrollDash.kpi.students')} value={num(stu.total)} sub={t('enrollDash.kpi.studentsSub')} gradient="from-emerald-500 to-teal-600" to="/platform/students" />
            <Kpi icon={UserPlus} label={t('enrollDash.kpi.leads')} value={num(L.all.length)} sub={t(`enrollDash.periods.${period}`)} gradient="from-sky-500 to-blue-600" to="/platform/leads" />
            <Kpi icon={Target} label={t('enrollDash.kpi.prospects')} value={num(L.open.length)} sub={t('enrollDash.kpi.prospectsSub', { n: L.overdue })} gradient="from-indigo-500 to-violet-600" to="/platform/leads" />
            <Kpi icon={UserCheck} label={t('enrollDash.kpi.enrolled')} value={num(L.enrolled.length)} sub={t('enrollDash.kpi.conversion', { pct: pct(L.enrolled.length, L.all.length) })} gradient="from-teal-500 to-emerald-700" />
            <Kpi icon={UserX} label={t('enrollDash.kpi.lost')} value={num(L.lost.length)} sub={t('enrollDash.kpi.lostSub', { pct: pct(L.lost.length, L.all.length) })} gradient="from-rose-500 to-red-600" />
            <Kpi icon={FileMinus2} label={t('enrollDash.kpi.withdrawals')} value={W ? num(W.reqs.length) : wError ? '—' : '…'} sub={W ? t('enrollDash.kpi.withdrawalsSub', { n: W.active }) : ''} gradient="from-amber-500 to-orange-600" to="/platform/withdrawals" />
          </div>

          <Card title={t('enrollDash.enroll.title')} icon={CalendarRange} tone="text-teal-700" hint={t('enrollDash.enroll.hint')}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {E.map((x) => (
                <button key={x.k} type="button" onClick={() => setEnroll(enroll === x.k ? '' : x.k)} className={`text-start rounded-2xl border p-4 transition hover:shadow-md ${enroll === x.k ? 'border-primary ring-2 ring-primary/20' : 'border-slate-100'} bg-slate-50/50`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className={`px-2.5 py-1 rounded-lg border text-xs font-medium ${ENROLL_FOR_STYLES[x.k] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>{t(`platform.enrollFor.${x.k}`)}</span>
                    <span className="text-xs text-slate-400 tabular-nums">{x.share}</span>
                  </div>
                  <p className="text-4xl font-bold text-slate-900 tabular-nums mt-3">{num(x.total)}<span className="text-sm font-normal text-slate-400 ms-2">{t('enrollDash.enroll.unit')}</span></p>
                  <div className="grid grid-cols-4 gap-1.5 mt-4 text-center">
                    {[[t('enrollDash.enroll.open'), x.open, 'text-indigo-700'], [t('enrollDash.enroll.visited'), x.visited, 'text-teal-700'], [t('enrollDash.enroll.enrolled'), x.enrolled, 'text-emerald-700'], [t('enrollDash.enroll.lost'), x.lost, 'text-rose-600']].map(([label, n, tone]) => (
                      <div key={label} className="rounded-lg bg-white border border-slate-100 py-1.5"><p className={`text-base font-bold tabular-nums ${tone}`}>{num(n)}</p><p className="text-[10px] text-slate-500">{label}</p></div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-3">{t('enrollDash.enroll.conversion', { pct: pct(x.enrolled, x.total) })}</p>
                  {x.sources.length > 0 && <p className="text-[11px] text-slate-500 mt-1">{x.sources.map(([s, n]) => `${t(`platform.leads.sources.${s}`, s)} ${n}`).join(' · ')}</p>}
                </button>
              ))}
            </div>
          </Card>

          <Card title={t('enrollDash.enrolled.title')} icon={UserCheck} tone="text-emerald-700" hint={t('enrollDash.enrolled.hint')}>
            <div className="flex flex-wrap gap-6 mb-5">
              <p className="text-3xl font-bold text-slate-900 tabular-nums">{num(R.students)}<span className="text-sm font-normal text-slate-400 ms-2">{t('enrollDash.enrolled.students')}</span></p>
              <p className="text-3xl font-bold text-slate-900 tabular-nums">{num(R.families)}<span className="text-sm font-normal text-slate-400 ms-2">{t('enrollDash.enrolled.families')}</span></p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div><p className="text-xs font-bold text-slate-500 mb-2">{t('enrollDash.enrolled.byBranch')}</p><Bars rows={R.byBranch.map(([b, n]) => ({ key: b, label: branchName(b), value: n, color: 'bg-emerald-500' }))} total={R.students} empty={t('enrollDash.empty')} /></div>
              <div><p className="text-xs font-bold text-slate-500 mb-2">{t('enrollDash.enrolled.byStage')}</p><Bars rows={R.byStage.map(([k, n]) => ({ key: k, label: t(`platform.leads.schoolStage.${k}`), value: n, color: 'bg-teal-500' }))} total={R.students} empty={t('enrollDash.empty')} /></div>
              <div><p className="text-xs font-bold text-slate-500 mb-2">{t('enrollDash.enrolled.byCurriculum')}</p><Bars rows={R.byCurriculum.map(([c, n]) => ({ key: c || '—', label: deptName(c), value: n, color: 'bg-indigo-500' }))} total={R.students} empty={t('enrollDash.empty')} /></div>
            </div>
            {R.students > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
                <Matrix title={t('enrollDash.enrolled.matrixBranch')} stages={R.stages} rows={R.branchMatrix.map((r) => ({ ...r, label: branchName(r.key) }))} t={t} />
                <Matrix title={t('enrollDash.enrolled.matrixCurriculum')} stages={R.stages} rows={R.currMatrix.map((r) => ({ ...r, label: deptName(r.key) }))} t={t} />
              </div>
            )}
          </Card>

          <Card title={t('enrollDash.cs.title')} icon={Headset} tone="text-sky-700" hint={t('enrollDash.cs.hint')}>
            {perfError ? <p className="text-sm text-rose-600 py-4 text-center">{perfError}</p>
              : !perf ? <div className="py-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
                : !perf.staff.length ? <p className="text-sm text-slate-400 py-4 text-center">{t('enrollDash.cs.empty')}</p> : <CsTable staff={perf.staff} t={t} />}
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card title={t('enrollDash.students.title')} icon={GraduationCap} tone="text-emerald-700" hint={t('enrollDash.students.hint')}>
              <p className="text-4xl font-bold text-slate-900 tabular-nums mb-4">{num(stu.total)}<span className="text-sm font-normal text-slate-400 ms-2">{t('enrollDash.students.unit')}</span></p>
              <p className="text-xs font-medium text-slate-500 mb-2">{t('enrollDash.students.byBranch')}</p>
              <Bars rows={stu.byBranch.map(([b, n]) => ({ key: b, label: branchName(b), value: n, color: 'bg-emerald-500' }))} total={stu.total} empty={t('enrollDash.empty')} />
              {stu.byStage.length > 1 && (
                <>
                  <p className="text-xs font-medium text-slate-500 mt-5 mb-2">{t('enrollDash.students.byStage')}</p>
                  <Bars rows={stu.byStage.map(([s, n]) => ({ key: s, label: s, value: n, color: 'bg-teal-400' }))} total={stu.total} empty="" />
                </>
              )}
            </Card>

            <Card title={t('enrollDash.sources.title')} icon={Share2} tone="text-sky-700" hint={t('enrollDash.sources.hint', { n: L.all.length })} className="lg:col-span-2">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <div className="flex h-4 rounded-full overflow-hidden bg-slate-100 mb-4">
                    {L.sources.map(([s, n]) => <div key={s} className={SOURCE_COLORS[s]} style={{ width: `${(100 * n) / Math.max(1, L.all.length)}%` }} title={`${t(`platform.leads.sources.${s}`, s)}: ${n}`} />)}
                  </div>
                  <Bars rows={L.sources.map(([s, n]) => ({ key: s, label: t(`platform.leads.sources.${s}`, s), value: n, color: SOURCE_COLORS[s] }))} total={L.all.length} empty={t('enrollDash.empty')} />
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500 mb-3 flex items-center gap-1.5"><TrendingUp className="w-3.5 h-3.5" />{t('enrollDash.sources.trend')}</p>
                  <div className="flex items-end justify-between gap-2 h-40">
                    {L.months.map((m) => (
                      <div key={m.key} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                        <div className="w-full flex items-end justify-center gap-1 flex-1">
                          <div className="w-1/2 max-w-[18px] rounded-t-md bg-sky-500" style={{ height: `${(100 * m.created) / maxMonth}%`, minHeight: m.created ? 3 : 0 }} title={`${t('enrollDash.sources.created')}: ${m.created}`} />
                          <div className="w-1/2 max-w-[18px] rounded-t-md bg-emerald-500" style={{ height: `${(100 * m.enrolled) / maxMonth}%`, minHeight: m.enrolled ? 3 : 0 }} title={`${t('enrollDash.sources.enrolled')}: ${m.enrolled}`} />
                        </div>
                        <span className="text-[10px] text-slate-500 tabular-nums">{m.created}/{m.enrolled}</span>
                        <span className="text-[11px] text-slate-400">{m.label}</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-2 flex items-center gap-3"><span className="inline-flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-sky-500" />{t('enrollDash.sources.created')}</span><span className="inline-flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />{t('enrollDash.sources.enrolled')}</span></p>
                </div>
              </div>
            </Card>
          </div>

          <Card title={t('enrollDash.schools.title')} icon={School} tone="text-violet-700" hint={t('enrollDash.schools.hint')}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <p className="text-xs font-bold text-slate-500 mb-2">{t('enrollDash.schools.all')}</p>
                <Bars rows={L.schools.map(([n, c]) => ({ key: n, label: n, value: c, color: 'bg-violet-500' }))} total={L.schools[0]?.[1] || 0} empty={t('enrollDash.schools.none')} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 mb-2">{t('enrollDash.schools.enrolled')}</p>
                <Bars rows={L.schoolsEnrolled.map(([n, c]) => ({ key: n, label: n, value: c, color: 'bg-emerald-500' }))} total={L.schoolsEnrolled[0]?.[1] || 0} empty={t('enrollDash.schools.none')} />
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card title={t('enrollDash.prospects.title')} icon={Target} tone="text-indigo-700" hint={t('enrollDash.prospects.hint')}>
              <div className="grid grid-cols-4 gap-2 mb-5">
                {[[t('enrollDash.prospects.open'), L.open.length, 'text-indigo-700'], [t('enrollDash.prospects.overdue'), L.overdue, 'text-rose-600'], [t('enrollDash.prospects.postponed'), L.postponed, 'text-amber-600'], [t('enrollDash.prospects.waitlist'), L.waitlist, 'text-violet-600']].map(([label, n, tone]) => (
                  <div key={label} className="rounded-xl border border-slate-100 bg-slate-50/60 p-2.5 text-center"><p className={`text-xl font-bold tabular-nums ${tone}`}>{num(n)}</p><p className="text-[11px] text-slate-500 mt-0.5">{label}</p></div>
                ))}
              </div>
              <p className="text-xs font-medium text-slate-500 mb-2">{t('enrollDash.prospects.byStage')}</p>
              <Bars rows={L.byStage.map(([s, n]) => ({ key: s, label: t(`platform.leads.stages.${s}`), value: n, color: STAGE_COLORS[s] }))} total={L.open.length} empty={t('enrollDash.empty')} />
              <p className="text-xs font-medium text-slate-500 mt-5 mb-2">{t('enrollDash.prospects.byInterest')}</p>
              <div className="flex flex-wrap gap-2">
                {L.byInterest.map(([k, n]) => (
                  <span key={k || 'none'} className={`px-3 py-1.5 rounded-xl text-sm border ${{ HIGH: 'bg-emerald-50 border-emerald-200 text-emerald-800', MEDIUM: 'bg-amber-50 border-amber-200 text-amber-800', LOW: 'bg-slate-100 border-slate-200 text-slate-700', '': 'bg-white border-slate-200 text-slate-500' }[k]}`}>
                    {k ? t(`platform.leads.interest.${k}`) : t('enrollDash.prospects.noInterest')}: <b className="tabular-nums">{num(n)}</b>
                  </span>
                ))}
              </div>
              <p className="text-xs font-medium text-slate-500 mt-5 mb-2">{t('enrollDash.prospects.funnel')}</p>
              <div className="space-y-1">
                {L.funnel.map(([s, n]) => (
                  <div key={s} className="flex items-center gap-2 text-xs">
                    <span className="w-24 shrink-0 text-slate-600 truncate">{t(`platform.leads.stages.${s}`)}</span>
                    <div className="flex-1 h-5 bg-slate-100 rounded-md overflow-hidden"><div className={`h-full ${STAGE_COLORS[s]} opacity-80`} style={{ width: `${(100 * n) / funnelMax}%`, minWidth: n ? 4 : 0 }} /></div>
                    <span className="w-16 shrink-0 tabular-nums text-slate-700 text-end"><b>{num(n)}</b> <span className="text-slate-400">{pct(n, funnelMax)}</span></span>
                  </div>
                ))}
              </div>
            </Card>

            <Card title={t('enrollDash.lost.title')} icon={UserX} tone="text-rose-700" hint={t('enrollDash.lost.hint')}>
              <div className="grid grid-cols-3 gap-2 mb-5">
                {[[t('enrollDash.lost.count'), L.lost.length, 'text-rose-600'], [t('enrollDash.lost.rate'), pct(L.lost.length, L.all.length), 'text-slate-800'], [t('enrollDash.lost.unqualified'), L.unqualified, 'text-slate-500']].map(([label, n, tone]) => (
                  <div key={label} className="rounded-xl border border-slate-100 bg-slate-50/60 p-2.5 text-center"><p className={`text-xl font-bold tabular-nums ${tone}`}>{typeof n === 'number' ? num(n) : n}</p><p className="text-[11px] text-slate-500 mt-0.5">{label}</p></div>
                ))}
              </div>
              <p className="text-xs font-medium text-slate-500 mb-2">{t('enrollDash.lost.reasons')}</p>
              <Bars rows={L.reasons.map(([r, n]) => ({ key: r || 'none', label: r ? t(`platform.leads.loss.${r}`, r) : t('enrollDash.lost.noReason'), value: n, color: 'bg-rose-500' }))} total={L.lost.length} empty={t('enrollDash.lost.none')} />
              {L.lostAt.length > 0 && (
                <>
                  <p className="text-xs font-medium text-slate-500 mt-5 mb-2">{t('enrollDash.lost.atStage')}</p>
                  <Bars rows={L.lostAt.map(([s, n]) => ({ key: s, label: t(`platform.leads.stages.${s}`), value: n, color: 'bg-rose-300' }))} total={L.lost.length} empty="" />
                </>
              )}
              {L.lostBySource.length > 0 && (
                <>
                  <p className="text-xs font-medium text-slate-500 mt-5 mb-2">{t('enrollDash.lost.bySource')}</p>
                  <Bars rows={L.lostBySource.map(([s, n]) => ({ key: s, label: t(`platform.leads.sources.${s}`, s), value: n, color: 'bg-orange-400' }))} total={L.lost.length} empty="" />
                </>
              )}
            </Card>
          </div>

          <Card title={t('enrollDash.withdrawals.title')} icon={FileMinus2} tone="text-amber-700" hint={t('enrollDash.withdrawals.hint')}>
            {wError ? (
              <p className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-xl p-3 flex items-center gap-2"><AlertTriangle className="w-4 h-4" />{wError}</p>
            ) : !W ? <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div> : (
              <div className="space-y-6">
                <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
                  {[
                    [t('enrollDash.withdrawals.total'), W.reqs.length, 'text-slate-900'],
                    [t('enrollDash.withdrawals.active'), W.active, 'text-sky-700'],
                    [t('enrollDash.withdrawals.late'), W.late, 'text-rose-600'],
                    [t('enrollDash.withdrawals.withdrawn'), W.status.HANDED || 0, 'text-slate-800'],
                    [t('enrollDash.withdrawals.retained'), W.status.RETAINED || 0, 'text-emerald-700'],
                    [t('enrollDash.withdrawals.retention'), W.retention == null ? '—' : `${W.retention}%`, 'text-emerald-700'],
                  ].map(([label, n, tone]) => (
                    <div key={label} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-center"><p className={`text-2xl font-bold tabular-nums ${tone}`}>{typeof n === 'number' ? num(n) : n}</p><p className="text-[11px] text-slate-500 mt-0.5">{label}</p></div>
                  ))}
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500 mb-2">{t('enrollDash.withdrawals.path')}{W.avgDays != null && <span className="text-slate-400 font-normal"> — {t('enrollDash.withdrawals.avgDays', { n: Math.round(W.avgDays * 10) / 10 })}</span>}</p>
                  <div className="flex flex-wrap items-stretch gap-1.5">
                    {W_PATH.map((s, i) => (
                      <div key={s} className="flex items-center gap-1.5">
                        <Link to={`/platform/withdrawals?status=${s}`} className="rounded-xl border border-slate-200 bg-white hover:shadow-md transition px-3.5 py-2.5 min-w-[110px] text-center">
                          <span className={`inline-block w-2 h-2 rounded-full ${W_BAR[s]} me-1.5`} /><span className="text-xs text-slate-600">{t(`withdrawals.status.${s}`)}</span>
                          <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{num(W.status[s] || 0)}</p>
                        </Link>
                        {i < W_PATH.length - 1 && <ArrowLeft className="w-4 h-4 text-slate-300 shrink-0" />}
                      </div>
                    ))}
                    <div className="flex items-center gap-1.5 ms-2 ps-3 border-s border-slate-200">
                      {['RETAINED', 'CANCELLED'].map((s) => (
                        <div key={s} className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 min-w-[110px] text-center">
                          <span className={`inline-block w-2 h-2 rounded-full ${W_BAR[s]} me-1.5`} /><span className="text-xs text-slate-600">{t(`withdrawals.status.${s}`)}</span>
                          <p className="text-xl font-bold text-slate-700 tabular-nums mt-0.5">{num(W.status[s] || 0)}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex h-3 rounded-full overflow-hidden bg-slate-100 mt-4">
                    {W_STATUSES.map((s) => (W.status[s] ? <div key={s} className={W_BAR[s]} style={{ width: `${(100 * W.status[s]) / Math.max(1, W.reqs.length)}%` }} title={`${t(`withdrawals.status.${s}`)}: ${W.status[s]}`} /> : null))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-2">{t('enrollDash.withdrawals.reasons')}</p>
                    <Bars rows={W.reasons.map(([k, n]) => ({ key: k, label: W_REASON_AR[k] || k, value: n, color: 'bg-amber-500' }))} total={W.reqs.filter((r) => r.status !== 'CANCELLED').length} empty={t('enrollDash.withdrawals.none')} />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-2">{t('enrollDash.withdrawals.byBranch')}</p>
                    <Bars rows={W.byBranch.map(([b, n]) => ({ key: b, label: branchName(b), value: n, color: 'bg-orange-400' }))} total={W.reqs.filter((r) => r.status !== 'CANCELLED').length} empty={t('enrollDash.withdrawals.none')} />
                    <p className="text-xs text-slate-500 mt-4">{t('enrollDash.withdrawals.studentsLeft', { n: W.withdrawn.length })}</p>
                  </div>
                </div>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
