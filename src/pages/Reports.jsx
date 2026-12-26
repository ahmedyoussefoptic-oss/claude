import { Fragment, useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { db, functions } from '../config/firebase';
import { httpsCallable } from 'firebase/functions';
import { useBranches, useComplaintTypes, useSubTypes, useProblemTypes, useItemCategories } from '../hooks/useOrgData';
import LostFoundReport from '../components/reports/LostFoundReport';
import LostFoundDetails from '../components/lostFound/LostFoundDetails';
import { lostFoundMetrics } from '../utils/lostFoundMetrics';
import useAuthStore from '../stores/useAuthStore';
import ComplaintDetails from '../components/complaints/ComplaintDetails';
import TechSupportDetails from '../components/techSupport/TechSupportDetails';
import { normalizeAssignees } from '../utils/assignees';
import { scopeConstraints } from '../utils/scope';
import { formatDuration, formatMinutes } from '../utils/duration';
import { RESOLVED_TICKET_STATUSES, TICKET_CHANNELS, isTicketOverdue, ticketChannel } from '../config/techSupport';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import logo from '../assets/logo.png';
import { Printer, FileSpreadsheet, RotateCcw, Star, Loader2, UserCheck } from 'lucide-react';
import VisitsReport, { reportVisits } from '../components/reports/VisitsReport';
import ComplaintsReport from '../components/reports/ComplaintsReport';
import TechResolutionReport from '../components/reports/TechResolutionReport';
import RecordContentRow from '../components/reports/RecordContentRow';
import { complaintMetrics, ticketMetrics, timingRows, timingByBranch, ticketChannelRows, ticketChannelByEmployee } from '../utils/reportMetrics';
import { useSlaSettings, elapsedMs, businessMs } from '../utils/businessTime';
import { canAccessTechSupport, canSeeModule } from '../utils/scope';
import { complaintStatusLabel, complaintHasType, complaintTypesLabel, isFinancePrimary } from '../config/complaintTypes';
import { complaintContent, ticketContent, solverOf } from '../utils/reportContent';
import { loadInternalComments } from '../utils/internalComments';
import VagueResolutionBadge from '../components/common/VagueResolutionBadge';
import { isVagueComplaint, isVagueTicket } from '../utils/vagueResolution';
import { matchesClass, classOptions, stageClassLabel } from '../utils/classFilter';
import { STAGES } from '../config/complaintTypes';
import { classOptionsForStage } from '../config/techSupport';
import PageHero from '../components/common/PageHero';
import MeetingsSummaryReport, { addMeetingsSheets } from '../components/reports/MeetingsSummaryReport';
import MeetingsAccessReport, { addAccessSheets } from '../components/reports/MeetingsAccessReport';
import PhoneLink from '../components/common/PhoneLink';

// Excel sheet names are capped at 31 chars and can't contain \ / ? * [ ] : —
// our translated labels are short enough in practice, but trim defensively.
function sheetName(label) {
  return label.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
}

// FINANCE is the complaints report on the financial notes only (the
// finance section); COMPLAINTS then covers the general notes only.
const REPORT_TYPE_IDS = ['COMPLAINTS', 'FINANCE', 'TECH_SUPPORT', 'VISITS', 'SURVEY', 'LOST_FOUND', 'MEETINGS', 'MEETINGS_ACCESS'];
const RATING_KEYS = ['resolutionSpeed', 'solutionQuality', 'staffProfessionalism'];

function average(list, getValue) {
  const values = list.map(getValue).filter((v) => typeof v === 'number');
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
}

function Stars({ value }) {
  return (
    <span className="inline-flex items-center gap-0.5" dir="ltr">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`w-3.5 h-3.5 ${n <= Math.round(value) ? 'fill-amber-400 text-amber-400' : 'text-slate-200'}`} />
      ))}
    </span>
  );
}

const emptyFilters = { from: '', to: '', complaintType: '', subType: '', branch: '', stage: '', grade: '', assignedTo: '', techChannel: '' };

export default function Reports() {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'ar' ? ar : enUS;
  const listSep = i18n.language === 'ar' ? '، ' : ', ';
  const { userData } = useAuthStore();
  // Owner: fill «القائم بالحل» on records solved before it was kept.
  const [backfill, setBackfill] = useState({ busy: false, msg: '' });
  const backfillSolvers = async () => {
    setBackfill({ busy: true, msg: '' });
    try {
      const { data } = await httpsCallable(functions, 'backfillSolvers')({});
      setBackfill({ busy: false, msg: data.left > 0 ? t('reports.backfillMore', { done: data.done, left: data.left }) : t('reports.backfillDone', { done: data.done }) });
    } catch (err) {
      setBackfill({ busy: false, msg: err.message });
    }
  };
  const branches = useBranches();
  const complaintTypes = useComplaintTypes();
  const subTypes = useSubTypes();
  const problemTypes = useProblemTypes();
  const [complaints, setComplaints] = useState([]);
  const [techTickets, setTechTickets] = useState([]);
  const [specialists, setSpecialists] = useState([]);
  const [itIds, setItIds] = useState(new Set());
  const [filters, setFilters] = useState(emptyFilters);
  const [reportType, setReportType] = useState('COMPLAINTS');
  // «الملاحظات المالية» runs the complaints report on the financial notes.
  const [financeOnly, setFinanceOnly] = useState(false);
  // The general report can take the financial notes in too.
  const [includeFinance, setIncludeFinance] = useState(false);
  const mergeFinance = includeFinance && !financeOnly && canSeeModule(userData, 'finance');
  const typeTitle = reportType === 'COMPLAINTS' && financeOnly ? t('reports.types.FINANCE')
    : `${t(`reports.types.${reportType}`)}${reportType === 'COMPLAINTS' && mergeFinance ? ` + ${t('reports.types.FINANCE')}` : ''}`;
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [lostItems, setLostItems] = useState([]);
  const [selectedLost, setSelectedLost] = useState(null);
  const itemCategories = useItemCategories();
  const canSeeLost = canSeeModule(userData, 'lostFound');
  const canSeeMeetings = canSeeModule(userData, 'meetings');
  const canSeeFinance = canSeeModule(userData, 'finance');
  const [meetingsData, setMeetingsData] = useState(null);
  const [newVisitRows, setNewVisitRows] = useState(null);
  const [accessData, setAccessData] = useState(null);
  // Complaints-report options: merging tech tickets in, and the full
  // per-record listing at the end, are both opt-in (the default report is
  // numbers only).
  const canSeeTech = canAccessTechSupport(userData);
  const [includeTech, setIncludeTech] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  // The complaint's text and the solution reply under each detailed row.
  const [showContent, setShowContent] = useState(false);
  const [showInternal, setShowInternal] = useState(false);
  const listDetails = showDetails || showContent || showInternal;
  const [includeVisits, setIncludeVisits] = useState(false);
  const [includeSurvey, setIncludeSurvey] = useState(false);
  const [includeLost, setIncludeLost] = useState(false);
  const mergeTech = includeTech && canSeeTech;
  const mergedSurvey = reportType === 'COMPLAINTS' && includeSurvey;
  const mergedLost = reportType === 'COMPLAINTS' && includeLost && canSeeLost;
  const showsTech = reportType === 'TECH_SUPPORT' || (reportType === 'COMPLAINTS' && mergeTech);
  const sla = useSlaSettings();

  // Keeps the open detail drawer's complaint in sync with live Firestore
  // data — otherwise it stays frozen at whatever it was when first opened.
  useEffect(() => {
    if (!selectedComplaint) return;
    const fresh = complaints.find((c) => c.id === selectedComplaint.id);
    setSelectedComplaint(fresh || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complaints]);

  useEffect(() => {
    if (!selectedTicket) return;
    const fresh = techTickets.find((tk) => tk.id === selectedTicket.id);
    setSelectedTicket(fresh || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [techTickets]);

  useEffect(() => {
    if (!userData) return;
    const constraints = [orderBy('createdAt', 'desc')];
    constraints.unshift(...scopeConstraints(userData));
    const q = query(collection(db, 'complaints'), ...constraints);
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setComplaints(snapshot.docs.map((d) => {
        const data = d.data();
        return { id: d.id, ...data, ...normalizeAssignees(data) };
      }));
    });
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userData?.access, userData?.branch, userData?.branches?.join(','), userData?.recordScope]);

  useEffect(() => {
    if (!userData) return;
    const constraints = [orderBy('createdAt', 'desc')];
    constraints.unshift(...scopeConstraints(userData));
    const q = query(collection(db, 'techSupportTickets'), ...constraints);
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setTechTickets(snapshot.docs.map((d) => {
        const data = d.data();
        return { id: d.id, ...data, ...normalizeAssignees(data) };
      }));
    });
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userData?.access, userData?.branch, userData?.branches?.join(','), userData?.recordScope]);

  useEffect(() => {
    if (!userData || !canSeeLost) return undefined;
    const q = query(collection(db, 'lostFoundItems'), ...scopeConstraints(userData), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snapshot) => {
      setLostItems(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    }, () => setLostItems([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canSeeLost, userData?.access, userData?.branch, userData?.branches?.join(','), userData?.recordScope]);
  useEffect(() => {
    if (!selectedLost) return;
    setSelectedLost(lostItems.find((i) => i.id === selectedLost.id) || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lostItems]);

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'users'), (snapshot) => {
      setItIds(new Set(snapshot.docs.filter((d) => d.data().department === 'IT').map((d) => d.id)));
      setSpecialists(
        snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((u) => ['SPECIALIST', 'UPPER_MANAGEMENT', 'ADMIN'].includes(u.role) && u.active !== false)
      );
    });
    return () => unsubscribe();
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFilters((prev) => ({ ...prev, [name]: value, ...(name === 'complaintType' ? { subType: '' } : {}), ...(name === 'stage' ? { grade: '' } : {}) }));
  };

  const resetFilters = () => setFilters(emptyFilters);

  const results = useMemo(() => {
    return complaints.filter((c) => {
      if (!mergeFinance && isFinancePrimary(c) !== financeOnly) return false;
      if (filters.branch && c.branch !== filters.branch) return false;
      if (!matchesClass(c, filters)) return false;
      if (filters.complaintType && !complaintHasType(c, filters.complaintType)) return false;
      if (filters.subType && c.subType !== filters.subType && !(c.extraTypes || []).some((x) => x.subType === filters.subType)) return false;
      if (filters.assignedTo && !c.assignedTo?.includes(filters.assignedTo)) return false;
      if (filters.from) {
        const createdAt = c.createdAt?.toDate?.();
        if (!createdAt || createdAt < new Date(filters.from)) return false;
      }
      if (filters.to) {
        const createdAt = c.createdAt?.toDate?.();
        const to = new Date(filters.to);
        to.setHours(23, 59, 59, 999);
        if (!createdAt || createdAt > to) return false;
      }
      return true;
    });
  }, [complaints, filters, financeOnly, mergeFinance]);

  // Lost & found report: date range, branch and assignee from the filters.
  const lostResults = useMemo(() => lostItems.filter((i) => {
    if (filters.branch && i.branch !== filters.branch) return false;
    if (!matchesClass(i, filters)) return false;
    if (filters.assignedTo && !(i.assignedTo || []).includes(filters.assignedTo)) return false;
    const createdAt = i.createdAt?.toDate?.();
    if (filters.from && (!createdAt || createdAt < new Date(filters.from))) return false;
    if (filters.to) {
      const to = new Date(filters.to);
      to.setHours(23, 59, 59, 999);
      if (!createdAt || createdAt > to) return false;
    }
    return true;
  }), [lostItems, filters]);
  const lostMetrics = useMemo(() => lostFoundMetrics(lostResults), [lostResults]);

  // Sub-type counts, including the sub-types of a complaint's extra categories.
  const bySubType = useMemo(() => {
    const map = {};
    results.forEach((c) => {
      [c.subType, ...(c.extraTypes || []).map((x) => x.subType)].filter(Boolean).forEach((st) => {
        map[st] = (map[st] || 0) + 1;
      });
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [results]);

  // Tech-support report data — a separate filtered set since tickets don't
  // have complaintType/subType fields, only date range/branch/assignedTo
  // from the shared filters panel apply.
  const ticketResults = useMemo(() => {
    return techTickets.filter((tk) => {
      if (filters.branch && tk.branch !== filters.branch) return false;
      if (!matchesClass(tk, filters)) return false;
      if (filters.assignedTo && !tk.assignedTo?.includes(filters.assignedTo)) return false;
      if (filters.techChannel && ticketChannel(tk) !== filters.techChannel) return false;
      if (filters.from) {
        const createdAt = tk.createdAt?.toDate?.();
        if (!createdAt || createdAt < new Date(filters.from)) return false;
      }
      if (filters.to) {
        const createdAt = tk.createdAt?.toDate?.();
        const to = new Date(filters.to);
        to.setHours(23, 59, 59, 999);
        if (!createdAt || createdAt > to) return false;
      }
      return true;
    });
  }, [techTickets, filters]);

  // The internal comments of the listed records, read only while «show internal comments» is ticked.
  const internalWanted = showInternal && ['COMPLAINTS', 'TECH_SUPPORT'].includes(reportType);
  const internalComplaints = internalWanted && reportType === 'COMPLAINTS' ? results : null;
  const internalTickets = internalWanted && (reportType === 'TECH_SUPPORT' || mergeTech) ? ticketResults : null;
  const [internal, setInternal] = useState({ for: null, complaints: new Map(), tickets: new Map() });
  useEffect(() => {
    if (!internalComplaints && !internalTickets) return undefined;
    let live = true;
    const forKey = { c: internalComplaints, t: internalTickets };
    Promise.all([loadInternalComments(internalComplaints || [], 'complaint'), loadInternalComments(internalTickets || [], 'ticket')])
      .then(([complaints, tickets]) => { if (live) setInternal({ for: forKey, complaints, tickets }); });
    return () => { live = false; };
  }, [internalComplaints, internalTickets]);
  const internalReady = !internalWanted || (internal.for && internal.for.c === internalComplaints && internal.for.t === internalTickets);
  const internalText = (map, id) => (map.get(id) || []).map((c) => `${c.by}${c.at ? ` (${format(c.at, 'yyyy-MM-dd HH:mm')})` : ''}: ${c.text}`).join(' | ');

  const ticketSummary = useMemo(() => {
    const total = ticketResults.length;
    // Resolved/overdue use the shared definitions so the three buckets
    // always add up to `total` with no double-counting.
    const resolved = ticketResults.filter((tk) => RESOLVED_TICKET_STATUSES.includes(tk.status)).length;
    const overdue = ticketResults.filter(isTicketOverdue).length;
    const inProgress = total - resolved - overdue;
    // resolutionMessageSentAt (not solvedAt/closedAt) marks when the team
    // actually finished their part — set the moment the resolution message
    // is sent, independent of whether/when the parent later confirms it.
    const resolvedDocs = ticketResults.filter((tk) => tk.resolutionMessageSentAt && tk.createdAt);
    const avgResolutionMs = resolvedDocs.length
      ? resolvedDocs.reduce((sum, tk) => sum + businessMs(tk.createdAt.toMillis(), tk.resolutionMessageSentAt.toMillis(), sla), 0) / resolvedDocs.length
      : null;
    return { total, resolved, inProgress, overdue, avgResolutionMs };
  }, [ticketResults, sla]);

  const byProblemType = useMemo(
    () => problemTypes.map((pt) => ({ ...pt, count: ticketResults.filter((tk) => tk.problemType === pt.id).length })).filter((pt) => pt.count > 0),
    [ticketResults, problemTypes]
  );

  // Per branch, with the same three buckets as the general summary.
  const ticketsByBranch = useMemo(() => {
    return branches
      .map((b) => {
        const list = ticketResults.filter((tk) => tk.branch === b.id);
        const resolved = list.filter((tk) => RESOLVED_TICKET_STATUSES.includes(tk.status)).length;
        const overdue = list.filter(isTicketOverdue).length;
        return { name: b.name, count: list.length, resolved, overdue, inProgress: list.length - resolved - overdue };
      })
      .filter((b) => b.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [ticketResults, branches]);
  const pctOf = (n, of) => (of ? Math.round((n / of) * 100) : 0);

  // Survey report data — anything rated, or reopened by a parent who left
  // feedback without a star rating (still worth surfacing as a signal).
  const surveyed = useMemo(() => results.filter((c) => typeof c.satisfactionRate === 'number'), [results]);
  const reopenedWithoutRating = useMemo(
    () => results.filter((c) => c.parentFeedback && typeof c.satisfactionRate !== 'number'),
    [results]
  );

  const surveyStats = useMemo(() => {
    // Rated complaints that were reopened since still count as answered.
    const resolvedCount = results.filter((c) => c.status === 'SOLVED' || c.status === 'CLOSED' || typeof c.satisfactionRate === 'number').length;
    const distribution = [5, 4, 3, 2, 1].map((star) => ({
      star,
      count: surveyed.filter((c) => Math.round(c.satisfactionRate) === star).length,
    }));
    const detailAverages = Object.fromEntries(
      RATING_KEYS.map((key) => [key, average(surveyed, (c) => c.satisfactionDetails?.[key])])
    );
    return {
      count: surveyed.length,
      average: average(surveyed, (c) => c.satisfactionRate),
      responseRate: resolvedCount ? Math.round((surveyed.length / resolvedCount) * 100) : null,
      distribution,
      detailAverages,
      reopenedWithoutRatingCount: reopenedWithoutRating.length,
    };
  }, [results, surveyed, reopenedWithoutRating]);

  const satisfactionByBranch = useMemo(() => {
    return branches
      .map((b) => {
        const list = surveyed.filter((c) => c.branch === b.id);
        return { name: b.name, count: list.length, avg: average(list, (c) => c.satisfactionRate) };
      })
      .filter((b) => b.count > 0)
      .sort((a, b) => b.avg - a.avg);
  }, [surveyed, branches]);

  const satisfactionByEmployee = useMemo(() => {
    const map = {};
    surveyed.forEach((c) => {
      const names = c.assignedToNames?.length ? c.assignedToNames : [t('reports.unassigned')];
      names.forEach((name) => {
        if (!map[name]) map[name] = [];
        map[name].push(c);
      });
    });
    return Object.entries(map)
      .map(([name, list]) => ({ name, count: list.length, avg: average(list, (c) => c.satisfactionRate) }))
      .sort((a, b) => b.avg - a.avg);
  }, [surveyed, t]);

  const branchName = (id) => branches.find((b) => b.id === id)?.name || id;
  const typeName = (id) => complaintTypes.find((ct) => ct.id === id)?.name || id;
  const problemTypeName = (id) => problemTypes.find((pt) => pt.id === id)?.name || id;

  // Class choices for the chosen grade level, including any other spelling
  // found in the loaded records.
  const gradeChoices = classOptions(filters.stage, [...complaints, ...techTickets, ...lostItems], classOptionsForStage(filters.stage));

  const activeFilterLabels = [];
  if (filters.from) activeFilterLabels.push(`${t('reports.fromShort')} ${filters.from}`);
  if (filters.to) activeFilterLabels.push(`${t('reports.toShort')} ${filters.to}`);
  if (reportType !== 'TECH_SUPPORT' && filters.complaintType) activeFilterLabels.push(`${t('reports.typeShort')} ${typeName(filters.complaintType)}`);
  if (reportType !== 'TECH_SUPPORT' && filters.subType) activeFilterLabels.push(`${t('complaintForm.subTypeLabel')}: ${filters.subType}`);
  if (filters.branch) activeFilterLabels.push(`${t('reports.branchShort')} ${branchName(filters.branch)}`);
  if (filters.stage) activeFilterLabels.push(`${t('complaintForm.stageLabel')}: ${filters.stage}`);
  if (filters.grade) activeFilterLabels.push(`${t('complaintForm.gradeLabel')}: ${filters.grade}`);
  if (filters.assignedTo) activeFilterLabels.push(`${t('reports.employeeShort')} ${specialists.find((s) => s.id === filters.assignedTo)?.name || ''}`);
  if (showsTech && filters.techChannel) activeFilterLabels.push(`${t('reports.channels.method')}: ${t(`reports.channels.short.${filters.techChannel}`)}`);

  const handlePrint = () => window.print();

  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    // A merged report repeats labels, and two sheets can't share a name.
    const addSheet = (sheet, label) => {
      const base = sheetName(label);
      let name = base;
      for (let i = 2; wb.SheetNames.includes(name); i++) name = `${base.slice(0, 28)} ${i}`;
      XLSX.utils.book_append_sheet(wb, sheet, name);
    };

    const addSurveySheets = (prefix = '', details = true) => {
      const label = (text) => `${prefix}${text}`;
      addSheet(XLSX.utils.aoa_to_sheet([
        [t('reports.respondentCount'), surveyStats.count],
        [t('reports.overallSatisfactionAvg'), surveyStats.average != null ? surveyStats.average.toFixed(1) : '—'],
        [t('reports.surveyResponseRate'), surveyStats.responseRate != null ? `${surveyStats.responseRate}%` : '—'],
        [t('reports.reopenedWithoutRating'), surveyStats.reopenedWithoutRatingCount],
        ...RATING_KEYS.map((key) => [t(`ratings.${key}`), surveyStats.detailAverages[key] != null ? surveyStats.detailAverages[key].toFixed(1) : '—']),
      ]), label(t('reports.generalSummary')));

      if (satisfactionByBranch.length) {
        addSheet(XLSX.utils.json_to_sheet(satisfactionByBranch.map((b) => ({
          [t('common.branch')]: b.name,
          [t('reports.respondentCount')]: b.count,
          [t('reports.satisfactionAvg')]: b.avg.toFixed(1),
        }))), label(t('reports.satisfactionByBranch')));
      }

      if (satisfactionByEmployee.length) {
        addSheet(XLSX.utils.json_to_sheet(satisfactionByEmployee.map((e) => ({
          [t('reports.employeeLabel')]: e.name,
          [t('reports.respondentCount')]: e.count,
          [t('reports.satisfactionAvg')]: e.avg.toFixed(1),
        }))), label(t('reports.satisfactionByEmployee')));
      }
      if (!details) return;

      addSheet(XLSX.utils.json_to_sheet(surveyed.map((c) => ({
        [t('reports.complaintNumber')]: c.complaintId,
        [t('common.date')]: c.createdAt?.toDate ? format(c.createdAt.toDate(), 'yyyy-MM-dd') : '',
        [t('common.branch')]: branchName(c.branch),
        [t('reports.specialistShort')]: c.assignedToNames?.join(listSep) || '',
        [t('reports.overallRating')]: c.satisfactionRate,
        ...Object.fromEntries(RATING_KEYS.map((key) => [t(`ratings.${key}`), c.satisfactionDetails?.[key] ?? ''])),
        [t('reports.parentFeedbackLabel')]: c.parentFeedback || '',
        [t('reports.studentNameColumn')]: c.studentName || '',
        [t('reports.studentIdColumn')]: c.studentId || '',
        [t('reports.studentPhoneColumn')]: c.parentPhone || '',
        [t('reports.stageColumn')]: stageClassLabel(c),
      }))), label(t('reports.surveyDetailsLabel')));

      if (reopenedWithoutRating.length) {
        addSheet(XLSX.utils.json_to_sheet(reopenedWithoutRating.map((c) => ({
          [t('reports.complaintNumber')]: c.complaintId,
          [t('common.branch')]: branchName(c.branch),
          [t('reports.specialistShort')]: c.assignedToNames?.join(listSep) || '',
          [t('reports.parentFeedbackLabel')]: c.parentFeedback || '',
        }))), label(t('reports.reopenedWithoutRating')));
      }
    };

    const addLostSheets = (prefix = '', details = true) => {
      const label = (text) => `${prefix}${text}`;
      const m = lostMetrics;
      const catName = (id) => itemCategories.find((c) => c.id === id)?.name || id || '';
      const dur = (v) => (v == null ? '' : formatDuration(v, t));
      addSheet(XLSX.utils.aoa_to_sheet([
        [t('lfReport.total'), m.total], [t('lfReport.lostFound'), `${m.lost} / ${m.found}`], [t('lfReport.returned'), m.returned], [t('lfReport.returnRate'), `${m.returnRate}%`],
        [t('lfReport.open'), m.open], [t('lfReport.notAcknowledged'), m.notAcknowledged], [t('lfReport.closed'), m.closed],
        [t('lfReport.avgAck'), dur(m.avgAck)], [t('lfReport.avgFound'), dur(m.avgFound)], [t('lfReport.avgReturn'), dur(m.avgReturn)],
      ]), label(t('reports.generalSummary')));
      const groupSheet = (rows, nameOf, title) => XLSX.utils.json_to_sheet(rows.map((r) => ({
        [title]: nameOf(r.key), [t('lfReport.total')]: r.total, [t('lfReport.returned')]: r.returned, [t('lfReport.open')]: r.open,
        [t('lfReport.returnRate')]: `${r.returnRate}%`, [t('lfReport.avgReturn')]: dur(r.avgReturn),
      })));
      addSheet(groupSheet(m.byBranch, branchName, t('common.branch')), label(t('common.branch')));
      addSheet(groupSheet(m.byCategory, catName, t('lfReport.category')), label(t('lfReport.category')));
      if (m.byStaff.length) {
        addSheet(XLSX.utils.json_to_sheet(m.byStaff.map((s) => ({
          [t('lfReport.staff')]: s.name, [t('lfReport.acknowledged')]: s.acknowledged, [t('lfReport.foundCol')]: s.found, [t('lfReport.returned')]: s.returned,
        }))), label(t('lfReport.byStaff')));
      }
      if (!details) return;
      const when = (ts) => (ts?.toDate ? format(ts.toDate(), 'yyyy-MM-dd HH:mm') : '');
      addSheet(XLSX.utils.json_to_sheet(lostResults.map((i) => ({
        [t('lfReport.code')]: i.itemCode, [t('lfReport.item')]: i.itemName || '', [t('lfReport.category')]: catName(i.category),
        [t('lfReport.type')]: t(`lostFoundCommon.reportTypes.${i.reportType}`, i.reportType || ''), [t('common.branch')]: branchName(i.branch),
        [t('lfReport.student')]: i.studentName || '', [t('lfReport.status')]: t(`statuses.lostFound.${i.status}`, i.status),
        [t('lfReport.createdAt')]: when(i.createdAt), [t('lfReport.acknowledged')]: [i.acknowledgedByName, when(i.acknowledgedAt)].filter(Boolean).join(' — '),
        [t('lfReport.foundCol')]: [i.foundByName, when(i.foundAt), i.foundPlace].filter(Boolean).join(' — '),
        [t('lfReport.returned')]: [i.returnedTo, i.returnedToRelation, when(i.returnedAt)].filter(Boolean).join(' — '),
        [t('lfReport.assignees')]: (i.assignedToNames || []).join(listSep),
      }))), label(t('reports.detailsLabel')));
    };

    const addNewVisitsSheet = () => newVisitRows?.length && addSheet(XLSX.utils.json_to_sheet(newVisitRows.map((r) => ({
      [t('newVisitsReport.when')]: r.when ? format(r.when, 'yyyy-MM-dd HH:mm') : r.v.dayKey,
      [t('common.branch')]: branchName(r.v.branch),
      [t('common.parent')]: r.v.parentName || '',
      [t('newVisitsReport.students')]: r.v.students || '',
      [t('visitsReport.reason')]: r.v.flow?.reason ? t(`branchVisits.flow.reasons.${r.v.flow.reason}`) : '',
      [t('newVisitsReport.walkIn')]: r.v.walkIn ? '✓' : '',
      [t('newVisitsReport.reception')]: r.v.arrivedByName || '',
      [t('visitsReport.metBy')]: r.metBy || '',
      [t('visitsReport.wait')]: r.wait == null ? '' : formatMinutes(r.wait, t),
      [t('common.status')]: t(`newVisitsReport.state.${r.state}`),
      [t('newVisitsReport.rating')]: r.rating ?? '',
    }))), t('newVisitsReport.sheet'));
    const addVisitsSheet = () => { addVisitsCurSheet(); addNewVisitsSheet(); };
    const addVisitsCurSheet = () => addSheet(XLSX.utils.json_to_sheet(reportVisits(complaints, filters).map((v) => ({
      [t('reports.full.recordNumber')]: v.c.complaintId,
      [t('visitsReport.arrival')]: format(v.arrived, 'yyyy-MM-dd HH:mm'),
      [t('common.branch')]: branchName(v.c.branch),
      [t('common.parent')]: v.c.parentName || '',
      [t('common.student')]: v.c.studentName || '',
      [t('visitsReport.reason')]: v.c.subject || complaintTypesLabel(v.c, typeName, listSep),
      [t('visitsReport.metBy')]: v.c.visitMetByName || '',
      [t('visitsReport.wait')]: v.met ? formatMinutes(v.wait, t) : t('visitsReport.notMetShort'),
      [t('common.status')]: complaintStatusLabel(v.c, t),
    }))), t('visitsReport.detailsTitle'));

    const channelName = (tk) => t(`reports.channels.short.${ticketChannel(tk)}`);
    const addChannelSheets = () => {
      addSheet(XLSX.utils.json_to_sheet(ticketChannelRows(ticketResults, sla).map((r) => ({
        [t('reports.channels.method')]: t(`reports.channels.${r.id}`),
        [t('reports.full.colTotal')]: r.total,
        [t('reports.resolvedCount')]: r.resolved,
        [t('reports.percentLabel')]: r.share == null ? '—' : `${r.share}%`,
        [t('reports.channels.notSent')]: r.notSent,
        [t('statuses.techSupport.IN_PROGRESS')]: r.inProgress,
        [t('dashboard.overdueTechTickets')]: r.overdue,
        [t('reports.avgResolutionTime')]: formatDuration(r.avgResolutionMs, t),
      }))), t('reports.channels.title'));
      const employees = ticketChannelByEmployee(ticketResults, itIds, t('reports.unassigned'));
      if (employees.length) {
        addSheet(XLSX.utils.json_to_sheet(employees.map((e) => ({
          [t('reports.employeeLabel')]: e.name,
          [t('reports.channels.short.ACCOUNTS')]: e.ACCOUNTS,
          [t('reports.channels.short.ASSIGNED')]: e.ASSIGNED,
          [t('reports.full.colTotal')]: e.ACCOUNTS + e.ASSIGNED,
        }))), t('reports.channels.byEmployee'));
      }
    };

    if (reportType === 'COMPLAINTS') {
      const m = complaintMetrics(results, sla);
      const tm = ticketMetrics(mergeTech ? ticketResults : [], sla);
      const pctText = (v) => (v == null ? '—' : `${v}%`);
      const satText = (v) => (v == null ? '—' : v.toFixed(1));
      const summaryRows = [
        [t('dashboard.totalComplaints'), m.total],
        [t('dashboard.inProgress'), m.inProgress],
        [t('dashboard.overdue'), m.overdue],
        [t('dashboard.solved'), m.resolved],
        [t('reports.full.resolutionRate'), pctText(m.resolutionRate)],
        [t('reports.full.escalatedOpen'), m.escalatedOpen],
        [t('statuses.complaint.ESCALATED_RESOLVED'), m.escalatedResolved],
        [t('statuses.complaint.REJECTED'), m.rejected],
        [t('dashboard.reopened'), m.reopened],
        [t('dashboard.avgResolution'), formatDuration(m.avgResolutionMs, t)],
        [t('reports.timing.medianResolution'), formatDuration(m.medianResolutionMs, t)],
        [t('reports.timing.onTime'), m.onTimeCount],
        [t('reports.timing.buckets.inProgress'), m.inProgressCount],
        [t('reports.timing.delayed'), m.delayedCount],
        [t('reports.timing.openDelayedCol'), m.openDelayed],
        [t('reports.timing.avgDelay'), formatDuration(m.avgDelayMs, t)],
        [t('reports.timing.maxDelay'), formatDuration(m.maxDelayMs, t)],
        [t('dashboard.slaCompliance'), pctText(m.slaCompliance)],
        [t('dashboard.satisfaction'), satText(m.satisfaction)],
        ...complaintTypes.map((ct) => [ct.name, results.filter((c) => complaintHasType(c, ct.id)).length]),
      ];
      if (mergeTech) {
        summaryRows.push(
          [t('reports.totalTickets'), tm.total],
          [`${t('dashboard.categories.techSupport')} — ${t('reports.resolvedCount')}`, tm.resolved],
          [t('dashboard.overdueTechTickets'), tm.overdue],
          [`${t('dashboard.categories.techSupport')} — ${t('reports.avgResolutionTime')}`, formatDuration(tm.avgResolutionMs, t)],
          [`${t('dashboard.categories.techSupport')} — ${t('reports.timing.delayed')}`, tm.delayedCount],
          [`${t('dashboard.categories.techSupport')} — ${t('reports.timing.avgDelay')}`, formatDuration(tm.avgDelayMs, t)],
        );
      }
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), sheetName(t('reports.generalSummary')));

      // One row per branch × category with every status count.
      const perBranch = [];
      const comparison = [];
      branches.forEach((b) => {
        const bc = results.filter((c) => c.branch === b.id);
        const bt = mergeTech ? ticketResults.filter((tk) => tk.branch === b.id) : [];
        if (!bc.length && !bt.length) return;
        const row = (label, mm) => ({
          [t('common.branch')]: b.name,
          [t('reports.full.category')]: label,
          [t('reports.full.colTotal')]: mm.total,
          [t('reports.resolvedCount')]: mm.resolved,
          [t('statuses.complaint.IN_PROGRESS')]: mm.inProgress,
          [t('reports.full.escalatedOpen')]: mm.escalatedOpen,
          [t('statuses.complaint.ESCALATED_RESOLVED')]: mm.escalatedResolved,
          [t('reports.full.overdue')]: mm.overdue,
          [t('statuses.complaint.REJECTED')]: mm.rejected,
        });
        complaintTypes.forEach((ct) => perBranch.push(row(ct.name, complaintMetrics(bc.filter((c) => complaintHasType(c, ct.id)), sla))));
        if (mergeTech) perBranch.push(row(t('dashboard.categories.techSupport'), ticketMetrics(bt, sla)));
        const bm = complaintMetrics(bc, sla);
        comparison.push({
          [t('common.branch')]: b.name,
          [t('reports.full.colTotal')]: bm.total,
          [t('reports.resolvedCount')]: bm.resolved,
          [t('reports.full.resolutionRate')]: pctText(bm.resolutionRate),
          [t('statuses.complaint.IN_PROGRESS')]: bm.inProgress,
          [t('reports.full.escalatedOpen')]: bm.escalatedOpen,
          [t('statuses.complaint.ESCALATED_RESOLVED')]: bm.escalatedResolved,
          [t('reports.full.overdue')]: bm.overdue,
          [t('reports.avgResolutionTime')]: formatDuration(bm.avgResolutionMs, t),
          [t('reports.timing.delayedCol')]: bm.delayedCount,
          [t('reports.timing.avgDelay')]: formatDuration(bm.avgDelayMs, t),
          [t('dashboard.slaCompliance')]: pctText(bm.slaCompliance),
          [t('reports.satisfactionAvg')]: satText(bm.satisfaction),
          ...(mergeTech ? { [t('reports.full.techTotalCol')]: bt.length, [t('reports.full.techResolvedCol')]: ticketMetrics(bt, sla).resolved } : {}),
        });
      });
      // Resolution, delay and escalation per branch (not per employee — a
      // complaint usually has several assignees).
      const timing = timingRows(results, mergeTech ? ticketResults : [], sla);
      const timingOf = new Map(timing.map((r) => [r.rec.id, r]));
      const delayText = (r) => (r?.delayMs == null ? '' : r.delayMs === 0 ? t('reports.timing.onTimeCell') : `${formatDuration(r.delayMs, t)}${r.resolved ? '' : ` (${t('reports.timing.ongoing')})`}`);
      const dueText = (rec) => (rec.dueDate?.toDate ? format(rec.dueDate.toDate(), 'yyyy-MM-dd HH:mm') : '');
      const byBranchTiming = timingByBranch(timing);
      if (byBranchTiming.length) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(byBranchTiming.map((a) => ({
          [t('common.branch')]: a.branch ? branchName(a.branch) : '—',
          [t('reports.full.colTotal')]: a.total,
          [t('reports.resolvedCount')]: a.resolved,
          [t('reports.avgResolutionTime')]: formatDuration(a.avgResolutionMs, t),
          [t('reports.timing.medianResolution')]: formatDuration(a.medianResolutionMs, t),
          [t('reports.timing.delayedCol')]: a.delayedCount,
          [t('reports.timing.delayRate')]: a.onTimeBase ? `${Math.round((100 * a.delayedCount) / a.onTimeBase)}%` : '—',
          [t('reports.timing.openDelayedCol')]: a.openDelayed,
          [t('reports.timing.escalatedCol')]: a.escalated,
          [t('reports.timing.openEscalatedCol')]: a.openEscalated,
          [t('reports.timing.avgDelay')]: formatDuration(a.avgDelayMs, t),
          [t('reports.timing.maxDelay')]: formatDuration(a.maxDelayMs, t),
        }))), sheetName(t('reports.timing.sheet')));
      }
      // Late, unresolved records per branch, with their details.
      const openLateRows = timing.filter((r) => !r.resolved && r.rec.status !== 'REJECTED' && (r.delayMs > 0 || r.escalated))
        .sort((a, b) => String(branchName(a.branch)).localeCompare(String(branchName(b.branch)), 'ar') || (b.delayMs || 0) - (a.delayMs || 0));
      if (openLateRows.length) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(openLateRows.map((r) => ({
          [t('common.branch')]: branchName(r.branch),
          [t('reports.full.recordNumber')]: r.number,
          [t('common.date')]: r.rec.createdAt?.toDate ? format(r.rec.createdAt.toDate(), 'yyyy-MM-dd') : '',
          [t('common.type')]: r.kind === 'ticket' ? `${t('dashboard.categories.techSupport')} — ${problemTypeName(r.rec.problemType)}` : complaintTypesLabel(r.rec, typeName, listSep),
          [t('complaintForm.subTypeLabel')]: r.kind === 'ticket' ? '' : (r.rec.subType || ''),
          [t('common.status')]: r.kind === 'ticket' ? t(`statuses.techSupport.${r.rec.status}`, r.rec.status) : complaintStatusLabel(r.rec, t),
          [t('reports.openLate.escalatedTag')]: r.escalated ? '✓' : '',
          [t('reports.studentNameColumn')]: r.rec.studentName || '',
          [t('reports.stageColumn')]: [r.rec.stage, r.rec.grade].filter(Boolean).join(' — '),
          [t('common.parent')]: r.rec.parentName || '',
          [t('reports.openLate.details')]: r.kind === 'ticket' ? (r.rec.details || '') : [r.rec.subject, r.rec.details].filter(Boolean).join(' — '),
          [t('reports.openLate.assignees')]: (r.names || []).join(listSep),
          [t('reports.timing.dueDate')]: dueText(r.rec),
          [t('reports.timing.delay')]: delayText(r),
        }))), sheetName(t('reports.openLate.sheet')));
      }
      if (perBranch.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(perBranch), sheetName(t('reports.full.perBranchTitle')));
      if (comparison.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(comparison), sheetName(t('reports.full.comparisonTitle')));

      if (bySubType.length) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bySubType.map(([name, count]) => ({
          [t('complaintForm.subTypeLabel')]: name,
          [t('reports.countLabel')]: count,
        }))), sheetName(t('reports.bySubType')));
      }

      if (listDetails) {
        const detailSheet = XLSX.utils.json_to_sheet([
          ...results.map((c) => ({
            [t('reports.full.recordNumber')]: c.complaintId,
            [t('common.date')]: c.createdAt?.toDate ? format(c.createdAt.toDate(), 'yyyy-MM-dd') : '',
            [t('common.branch')]: branchName(c.branch),
            [t('common.type')]: complaintTypesLabel(c, typeName, listSep),
            [t('complaintForm.subTypeLabel')]: c.subType || '',
            [t('reports.specialistShort')]: c.assignedToNames?.join(listSep) || '',
            [t('reports.solverColumn')]: solverOf(c),
            [t('common.status')]: complaintStatusLabel(c, t) + (isVagueComplaint(c) ? ` — ${t('vagueResolution.label')}` : ''),
            [t('reports.timing.dueDate')]: dueText(c),
            [t('reports.resolutionTime')]: c.solvedAt && c.createdAt ? formatDuration(elapsedMs(c.createdAt, c.solvedAt, sla), t) : '',
            [t('reports.timing.delay')]: delayText(timingOf.get(c.id)),
            [t('reports.studentNameColumn')]: c.studentName || '',
            [t('reports.stageColumn')]: stageClassLabel(c),
            ...(showContent ? { [t('reports.content.complaint')]: complaintContent(c).content, [t('reports.content.reply')]: complaintContent(c).reply } : {}),
            ...(showInternal ? { [t('reports.content.internal')]: internalText(internal.complaints, c.id) } : {}),
          })),
          ...(mergeTech ? ticketResults.map((tk) => ({
            [t('reports.full.recordNumber')]: tk.ticketId,
            [t('common.date')]: tk.createdAt?.toDate ? format(tk.createdAt.toDate(), 'yyyy-MM-dd') : '',
            [t('common.branch')]: branchName(tk.branch),
            [t('common.type')]: t('dashboard.categories.techSupport'),
            [t('complaintForm.subTypeLabel')]: problemTypeName(tk.problemType),
            [t('reports.channels.method')]: channelName(tk),
            [t('reports.specialistShort')]: tk.assignedToNames?.join(listSep) || '',
            [t('reports.solverColumn')]: solverOf(tk),
            [t('common.status')]: t(`statuses.techSupport.${tk.status}`, tk.status) + (isVagueTicket(tk) ? ` — ${t('vagueResolution.label')}` : ''),
            [t('reports.timing.dueDate')]: dueText(tk),
            [t('reports.resolutionTime')]: tk.resolutionMessageSentAt && tk.createdAt ? formatDuration(elapsedMs(tk.createdAt, tk.resolutionMessageSentAt, sla), t) : '',
            [t('reports.timing.delay')]: delayText(timingOf.get(tk.id)),
            [t('reports.studentNameColumn')]: tk.studentName || '',
            [t('reports.stageColumn')]: stageClassLabel(tk),
            ...(showContent ? { [t('reports.content.complaint')]: ticketContent(tk).content, [t('reports.content.reply')]: ticketContent(tk).reply } : {}),
            ...(showInternal ? { [t('reports.content.internal')]: internalText(internal.tickets, tk.id) } : {}),
          })) : []),
        ]);
        XLSX.utils.book_append_sheet(wb, detailSheet, sheetName(t('reports.detailsLabel')));
      }
      if (mergeTech) addChannelSheets();
      if (includeVisits) addVisitsSheet();
      if (mergedSurvey) addSurveySheets(`${t('reports.full.surveyTag')} - `, showDetails);
      if (mergedLost) addLostSheets(`${t('reports.full.lostTag')} - `, showDetails);
    } else if (reportType === 'TECH_SUPPORT') {
      const summarySheet = XLSX.utils.aoa_to_sheet([
        [t('reports.totalTickets'), ticketSummary.total],
        [t('reports.resolvedCount'), ticketSummary.resolved],
        [t('statuses.techSupport.IN_PROGRESS'), ticketSummary.inProgress],
        [t('dashboard.overdueTechTickets'), ticketSummary.overdue],
        [t('reports.avgResolutionTime'), formatDuration(ticketSummary.avgResolutionMs, t)],
      ]);
      XLSX.utils.book_append_sheet(wb, summarySheet, sheetName(t('reports.generalSummary')));

      if (ticketsByBranch.length) {
        const branchSheet = XLSX.utils.json_to_sheet(ticketsByBranch.map((b) => ({
          [t('common.branch')]: b.name,
          [t('reports.countLabel')]: b.count,
          [t('reports.branchSummary.share')]: `${pctOf(b.count, ticketSummary.total)}%`,
          [t('reports.resolvedCount')]: b.resolved,
          [`${t('reports.resolvedCount')} %`]: `${pctOf(b.resolved, b.count)}%`,
          [t('statuses.techSupport.IN_PROGRESS')]: b.inProgress,
          [`${t('statuses.techSupport.IN_PROGRESS')} %`]: `${pctOf(b.inProgress, b.count)}%`,
          [t('dashboard.overdueTechTickets')]: b.overdue,
          [`${t('dashboard.overdueTechTickets')} %`]: `${pctOf(b.overdue, b.count)}%`,
        })));
        XLSX.utils.book_append_sheet(wb, branchSheet, sheetName(t('reports.branchSummary.title')));
      }
      addChannelSheets();

      if (byProblemType.length) {
        const typeSheet = XLSX.utils.json_to_sheet(byProblemType.map((pt) => ({
          [t('techSupportList.problemType')]: pt.name,
          [t('reports.countLabel')]: pt.count,
          [t('reports.percentLabel')]: ticketSummary.total ? Math.round((pt.count / ticketSummary.total) * 100) : 0,
        })));
        XLSX.utils.book_append_sheet(wb, typeSheet, sheetName(t('reports.byProblemType')));
      }

      const detailSheet = XLSX.utils.json_to_sheet(ticketResults.map((tk) => ({
        [t('techSupportList.ticketNumber')]: tk.ticketId,
        [t('common.date')]: tk.createdAt?.toDate ? format(tk.createdAt.toDate(), 'yyyy-MM-dd') : '',
        [t('common.branch')]: branchName(tk.branch),
        [t('techSupportList.problemType')]: problemTypeName(tk.problemType),
        [t('reports.channels.method')]: channelName(tk),
        [t('reports.specialistShort')]: tk.assignedToNames?.join(listSep) || '',
        [t('reports.solverColumn')]: solverOf(tk),
        [t('common.status')]: t(`statuses.techSupport.${tk.status}`, tk.status) + (isVagueTicket(tk) ? ` — ${t('vagueResolution.label')}` : ''),
        [t('reports.resolutionTime')]: tk.resolutionMessageSentAt && tk.createdAt ? formatDuration(elapsedMs(tk.createdAt, tk.resolutionMessageSentAt, sla), t) : '',
        [t('techSupportDetails.student')]: tk.studentName || '',
        [t('reports.stageColumn')]: stageClassLabel(tk),
        ...(showContent ? { [t('reports.content.complaint')]: ticketContent(tk).content, [t('reports.content.reply')]: ticketContent(tk).reply } : {}),
        ...(showInternal ? { [t('reports.content.internal')]: internalText(internal.tickets, tk.id) } : {}),
      })));
      XLSX.utils.book_append_sheet(wb, detailSheet, sheetName(t('reports.detailsLabel')));
    } else if (reportType === 'MEETINGS') {
      if (!meetingsData) return;
      addMeetingsSheets(XLSX, addSheet, meetingsData, t, branchName);
    } else if (reportType === 'MEETINGS_ACCESS') {
      if (!accessData) return;
      addAccessSheets(XLSX, addSheet, accessData, t, i18n.language);
    } else if (reportType === 'SURVEY') {
      addSurveySheets();
    } else if (reportType === 'LOST_FOUND') {
      addLostSheets();
    } else {
      addVisitsSheet();
    }

    const fileName = `${typeTitle} - ${format(new Date(), 'yyyy-MM-dd')}.xlsx`;
    XLSX.writeFile(wb, fileName);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="no-print">
        <PageHero
          title={t('nav.reports')}
          subtitle={t('reports.pageSubtitle')}
          actions={(
          <>
        <div className="flex items-center gap-2 shrink-0">
          {(userData?.isOwner === true || userData?.role === 'ADMIN') && (
            <button onClick={backfillSolvers} disabled={backfill.busy} title={t('reports.backfillHint')} className="px-3 py-2.5 flex items-center gap-2 bg-white border border-slate-200 text-slate-700 rounded-xl hover:bg-slate-50 font-medium text-xs transition-colors disabled:opacity-60">
              {backfill.busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
              {backfill.msg || t('reports.backfillButton')}
            </button>
          )}
          <button
            onClick={handleExportExcel}
            className="px-4 py-2.5 flex items-center gap-2 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 font-medium text-sm transition-colors shadow-sm"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {t('reports.exportExcel')}
          </button>
          <button
            onClick={handlePrint}
            className="px-4 py-2.5 flex items-center gap-2 bg-primary text-white rounded-xl hover:bg-primary-dark font-medium text-sm transition-colors shadow-sm"
          >
            <Printer className="w-4 h-4" />
            {t('reports.printSavePdf')}
          </button>
        </div>
          </>
        )}
        />
      </div>

      {/* Report type */}
      <div className="flex flex-wrap gap-2 no-print">
        {REPORT_TYPE_IDS.filter((id) => (id !== 'LOST_FOUND' || canSeeLost) && (!id.startsWith('MEETINGS') || canSeeMeetings) && (id !== 'FINANCE' || canSeeFinance)).map((id) => (
          <button
            key={id}
            onClick={() => { setReportType(id === 'FINANCE' ? 'COMPLAINTS' : id); setFinanceOnly(id === 'FINANCE'); }}
            className={`px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
              (id === 'FINANCE' ? reportType === 'COMPLAINTS' && financeOnly : reportType === id && !(id === 'COMPLAINTS' && financeOnly))
                ? 'bg-primary text-white border-primary shadow-sm'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t(`reports.types.${id}`)}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 no-print">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-slate-700">{t('reports.criteriaTitle')}</h3>
          <button onClick={resetFilters} className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1">
            <RotateCcw className="w-3.5 h-3.5" />
            {t('common.reset')}
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('common.fromDate')}</label>
            <input type="date" name="from" value={filters.from} onChange={handleChange} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('common.toDate')}</label>
            <input type="date" name="to" value={filters.to} onChange={handleChange} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary" />
          </div>
          {!['TECH_SUPPORT', 'VISITS', 'LOST_FOUND', 'MEETINGS', 'MEETINGS_ACCESS'].includes(reportType) && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('reports.complaintTypeLabel')}</label>
              <select name="complaintType" value={filters.complaintType} onChange={handleChange} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white">
                <option value="">{t('common.allTypes')}</option>
                {complaintTypes.map((ct) => <option key={ct.id} value={ct.id}>{ct.name}</option>)}
              </select>
            </div>
          )}
          {!['TECH_SUPPORT', 'VISITS', 'LOST_FOUND', 'MEETINGS', 'MEETINGS_ACCESS'].includes(reportType) && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('complaintForm.subTypeLabel')}</label>
              <select name="subType" value={filters.subType} onChange={handleChange} disabled={!filters.complaintType} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white disabled:text-slate-400 disabled:bg-slate-50">
                <option value="">{t('reports.allSubTypes')}</option>
                {subTypes.filter((s) => s.parentType === filters.complaintType).map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('common.branch')}</label>
            <select name="branch" value={filters.branch} onChange={handleChange} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white">
              <option value="">{t('common.allBranches')}</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          {!reportType.startsWith('MEETINGS') && <>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('complaintForm.stageLabel')}</label>
            <select name="stage" value={filters.stage} onChange={handleChange} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white">
              <option value="">{t('reports.allStages')}</option>
              {STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('complaintForm.gradeLabel')}</label>
            <select name="grade" value={filters.grade} onChange={handleChange} disabled={!filters.stage} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white disabled:text-slate-400 disabled:bg-slate-50">
              <option value="">{t('reports.allClasses')}</option>
              {gradeChoices.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          </>}
          {!['VISITS', 'MEETINGS', 'MEETINGS_ACCESS'].includes(reportType) && <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('reports.specialistLabel')}</label>
            <select name="assignedTo" value={filters.assignedTo} onChange={handleChange} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white">
              <option value="">{t('reports.allSpecialists')}</option>
              {specialists.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>}
          {showsTech && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">{t('reports.channels.method')}</label>
              <select name="techChannel" value={filters.techChannel} onChange={handleChange} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-white">
                <option value="">{t('reports.channels.all')}</option>
                {TICKET_CHANNELS.map((id) => <option key={id} value={id}>{t(`reports.channels.short.${id}`)}</option>)}
              </select>
            </div>
          )}
        </div>
        {reportType === 'COMPLAINTS' && (
          <div className="flex flex-wrap gap-x-6 gap-y-2 mt-4 pt-4 border-t border-slate-100">
            {!financeOnly && canSeeFinance && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={includeFinance} onChange={(e) => setIncludeFinance(e.target.checked)} />
                {t('reports.full.optIncludeFinance')}
              </label>
            )}
            {canSeeTech && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={includeTech} onChange={(e) => setIncludeTech(e.target.checked)} />
                {t('reports.full.optIncludeTech')}
              </label>
            )}
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={includeVisits} onChange={(e) => setIncludeVisits(e.target.checked)} />
              {t('visitsReport.optInclude')}
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={includeSurvey} onChange={(e) => setIncludeSurvey(e.target.checked)} />
              {t('reports.full.optIncludeSurvey')}
            </label>
            {canSeeLost && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={includeLost} onChange={(e) => setIncludeLost(e.target.checked)} />
                {t('reports.full.optIncludeLost')}
              </label>
            )}
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={showDetails || showContent || showInternal} onChange={(e) => { setShowDetails(e.target.checked); if (!e.target.checked) { setShowContent(false); setShowInternal(false); } }} />
              {t('reports.full.optShowDetails')}
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={showContent} onChange={(e) => setShowContent(e.target.checked)} />
              {t('reports.full.optShowContent')}
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={showInternal} onChange={(e) => setShowInternal(e.target.checked)} />
              {t('reports.full.optShowInternal')}
              {internalWanted && !internalReady && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
            </label>
          </div>
        )}
        {reportType === 'TECH_SUPPORT' && (
          <div className="flex flex-wrap gap-x-6 gap-y-2 mt-4 pt-4 border-t border-slate-100">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={showContent} onChange={(e) => setShowContent(e.target.checked)} />
              {t('reports.full.optShowContentTech')}
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={showInternal} onChange={(e) => setShowInternal(e.target.checked)} />
              {t('reports.full.optShowInternal')}
              {internalWanted && !internalReady && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
            </label>
          </div>
        )}

      </div>

      {/* Printable report */}
      <div id="report-print-area" className="bg-white rounded-2xl border border-slate-100 shadow-sm p-8 space-y-8">
        <div className="flex items-center justify-between border-b border-slate-200 pb-6">
          <div className="flex items-center gap-4">
            <img src={logo} alt={t('reports.schoolFullName')} className="h-14 w-auto" />
            <div>
              <h2 className="text-xl font-bold text-slate-900">{t('reports.schoolFullName')}</h2>
              <p className="text-sm text-slate-500">
                {reportType === 'COMPLAINTS' && mergeTech ? t('reports.full.mergedTitle') : typeTitle}
                {reportType === 'COMPLAINTS' && includeVisits && ` + ${t('reports.types.VISITS')}`}
                {mergedSurvey && ` + ${t('reports.types.SURVEY')}`}
                {mergedLost && ` + ${t('reports.types.LOST_FOUND')}`}
              </p>
            </div>
          </div>
          <div className="text-left">
            <p className="text-xs text-slate-400">{t('reports.issueDate')}</p>
            <p className="text-sm font-medium text-slate-700" dir="ltr">{format(new Date(), 'yyyy-MM-dd HH:mm', { locale: dateLocale })}</p>
          </div>
        </div>

        {activeFilterLabels.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {activeFilterLabels.map((label) => (
              <span key={label} className="text-xs font-medium px-3 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200">{label}</span>
            ))}
          </div>
        )}

        {reportType === 'COMPLAINTS' && (
          <ComplaintsReport
            complaints={results}
            tickets={ticketResults}
            includeTech={mergeTech}
            showDetails={listDetails}
            showContent={showContent}
            showInternal={showInternal}
            internal={internalReady ? internal : null}
            branches={branches}
            complaintTypes={complaintTypes}
            singleBranch={filters.branch}
            onOpenComplaint={setSelectedComplaint}
            onOpenTicket={setSelectedTicket}
            problemTypeName={problemTypeName}
          />
        )}

        {reportType === 'MEETINGS' && <MeetingsSummaryReport filters={filters} branches={branches} onData={setMeetingsData} />}
        {reportType === 'MEETINGS_ACCESS' && <MeetingsAccessReport filters={filters} branches={branches} onData={setAccessData} />}

        {reportType === 'COMPLAINTS' && mergeTech && <TechResolutionReport tickets={ticketResults} itIds={itIds} sla={sla} />}

        {(reportType === 'VISITS' || (reportType === 'COMPLAINTS' && includeVisits)) && (
          <VisitsReport
            complaints={complaints}
            filters={filters}
            branches={branches}
            complaintTypes={complaintTypes}
            showDetails={showDetails}
            onOpenComplaint={setSelectedComplaint}
            merged={reportType === 'COMPLAINTS'}
            onNewData={setNewVisitRows}
          />
        )}

        {reportType === 'TECH_SUPPORT' && (
        <>
        {/* Summary */}
        <div>
          <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">{t('reports.generalSummary')}</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-2xl font-bold text-slate-900">{ticketSummary.total}</p>
              <p className="text-xs text-slate-500 mt-1">{t('reports.totalTickets')}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-2xl font-bold text-emerald-600">{ticketSummary.resolved}</p>
              <p className="text-xs text-slate-500 mt-1">{t('reports.resolvedCount')}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-2xl font-bold text-amber-600">{ticketSummary.inProgress}</p>
              <p className="text-xs text-slate-500 mt-1">{t('statuses.techSupport.IN_PROGRESS')}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-2xl font-bold text-orange-600">{ticketSummary.overdue}</p>
              <p className="text-xs text-slate-500 mt-1">{t('dashboard.overdueTechTickets')}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-2xl font-bold text-slate-900">{formatDuration(ticketSummary.avgResolutionMs, t)}</p>
              <p className="text-xs text-slate-500 mt-1">{t('reports.avgResolutionTime')}</p>
            </div>
          </div>
        </div>

        {/* Branch summary: each branch's share of the tickets and how its own tickets stand */}
        {ticketsByBranch.length > 0 && (
          <div className="break-inside-avoid">
            <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-1">{t('reports.branchSummary.title')}</h3>
            <p className="text-xs text-slate-400 mb-3">{t('reports.branchSummary.hint')}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 print:grid-cols-3">
              {ticketsByBranch.map((b) => {
                const share = pctOf(b.count, ticketSummary.total);
                const parts = [
                  ['resolved', t('reports.resolvedCount'), b.resolved, 'bg-emerald-500', 'text-emerald-700'],
                  ['inProgress', t('statuses.techSupport.IN_PROGRESS'), b.inProgress, 'bg-amber-400', 'text-amber-700'],
                  ['overdue', t('dashboard.overdueTechTickets'), b.overdue, 'bg-orange-500', 'text-orange-700'],
                ];
                return (
                  <div key={b.name} className="rounded-xl border border-slate-200 p-4 break-inside-avoid">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{b.name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{t('reports.branchSummary.tickets', { count: b.count })}</p>
                      </div>
                      <div className="text-left shrink-0">
                        <p className="text-2xl font-bold text-primary tabular-nums leading-none">{share}%</p>
                        <p className="text-[11px] text-slate-500 mt-1">{t('reports.branchSummary.share')}</p>
                      </div>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex mt-3 print:border print:border-slate-200">
                      {parts.filter(([, , n]) => n > 0).map(([k, , n, bar]) => <div key={k} className={`h-full ${bar}`} style={{ width: `${pctOf(n, b.count)}%` }} />)}
                    </div>
                    <div className="grid grid-cols-3 gap-2 mt-3 text-center">
                      {parts.map(([k, label, n, , text]) => (
                        <div key={k} className="rounded-lg bg-slate-50 py-2">
                          <p className={`text-lg font-bold tabular-nums ${text}`}>{pctOf(n, b.count)}%</p>
                          <p className="text-[11px] text-slate-500 leading-tight">{label}</p>
                          <p className="text-[11px] text-slate-400 tabular-nums">({n})</p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <TechResolutionReport tickets={ticketResults} itIds={itIds} sla={sla} />

        {/* By problem type */}
        {byProblemType.length > 0 && (
          <div>
            <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">{t('reports.byProblemType')}</h3>
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="text-right py-2 font-medium">{t('techSupportList.problemType')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.countLabel')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.percentLabel')}</th>
                </tr>
              </thead>
              <tbody>
                {byProblemType.map((pt) => (
                  <tr key={pt.id} className="border-b border-slate-100">
                    <td className="py-2 text-slate-800">{pt.name}</td>
                    <td className="py-2 text-slate-800 tabular-nums">{pt.count}</td>
                    <td className="py-2 text-slate-500 tabular-nums">{ticketSummary.total ? Math.round((pt.count / ticketSummary.total) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Detailed listing */}
        <div>
          <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">{t('reports.detailsLabel')} ({ticketResults.length})</h3>
          {ticketResults.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">{t('reports.noMatchingTickets')}</p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="text-right py-2 font-medium">{t('techSupportList.ticketNumber')}</th>
                  <th className="text-right py-2 font-medium">{t('common.date')}</th>
                  <th className="text-right py-2 font-medium">{t('common.branch')}</th>
                  <th className="text-right py-2 font-medium">{t('techSupportList.problemType')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.channels.method')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.specialistShort')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.solverColumn')}</th>
                  <th className="text-right py-2 font-medium">{t('common.status')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.resolutionTime')}</th>
                  <th className="text-right py-2 font-medium">{t('techSupportDetails.student')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.stageColumn')}</th>
                </tr>
              </thead>
              <tbody>
                {ticketResults.map((tk) => (
                  <Fragment key={tk.id}>
                  <tr onClick={() => setSelectedTicket(tk)} className={`${showContent || showInternal ? '' : 'border-b border-slate-100 '}cursor-pointer hover:bg-slate-50 transition-colors`}>
                    <td className="py-2 text-slate-800" dir="ltr">{tk.ticketId}</td>
                    <td className="py-2 text-slate-600" dir="ltr">{tk.createdAt?.toDate ? format(tk.createdAt.toDate(), 'yyyy-MM-dd') : '—'}</td>
                    <td className="py-2 text-slate-600">{branchName(tk.branch)}</td>
                    <td className="py-2 text-slate-600">{problemTypeName(tk.problemType)}</td>
                    <td className="py-2 text-slate-600">{t(`reports.channels.short.${ticketChannel(tk)}`)}</td>
                    <td className="py-2 text-slate-600">{tk.assignedToNames?.join(listSep) || '—'}</td>
                    <td className="py-2 text-slate-800 font-medium">{solverOf(tk) || '—'}</td>
                    <td className="py-2 text-slate-600">{t(`statuses.techSupport.${tk.status}`, tk.status)}{isVagueTicket(tk) && <div className="mt-0.5"><VagueResolutionBadge /></div>}</td>
                    <td className="py-2 text-slate-600">{tk.resolutionMessageSentAt && tk.createdAt ? formatDuration(elapsedMs(tk.createdAt, tk.resolutionMessageSentAt, sla), t) : '—'}</td>
                    <td className="py-2 text-slate-600">{tk.studentName || '—'}</td>
                    <td className="py-2 text-slate-600" dir="ltr">{stageClassLabel(tk) || '—'}</td>
                  </tr>
                  {(showContent || showInternal) && <RecordContentRow colSpan={11} {...ticketContent(tk)} showContent={showContent} showInternal={showInternal} internal={internalReady ? internal.tickets.get(tk.id) : null} />}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </div>
        </>
        )}

        {(reportType === 'SURVEY' || mergedSurvey) && (
        <div className={`space-y-8 ${mergedSurvey ? 'pt-8 border-t-4 border-amber-100' : ''}`}>
        {mergedSurvey && <h2 className="text-lg font-bold text-amber-800">{t('reports.types.SURVEY')}</h2>}
        {/* Survey summary */}
        <div>
          <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">{t('reports.generalSummary')}</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-2xl font-bold text-slate-900">{surveyStats.count}</p>
              <p className="text-xs text-slate-500 mt-1">{t('reports.respondentCount')}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-2xl font-bold text-amber-500">{surveyStats.average != null ? `${surveyStats.average.toFixed(1)} / 5` : '—'}</p>
              <p className="text-xs text-slate-500 mt-1">{t('reports.overallSatisfactionAvg')}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-2xl font-bold text-slate-900">{surveyStats.responseRate != null ? `${surveyStats.responseRate}%` : '—'}</p>
              <p className="text-xs text-slate-500 mt-1">{t('reports.surveyResponseRate')}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4 text-center">
              <p className="text-2xl font-bold text-red-500">{surveyStats.reopenedWithoutRatingCount}</p>
              <p className="text-xs text-slate-500 mt-1">{t('reports.reopenedWithoutRating')}</p>
            </div>
          </div>
        </div>

        {/* Detail metric averages */}
        {surveyStats.count > 0 && (
          <div>
            <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">{t('reports.avgRatingCriteria')}</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {RATING_KEYS.map((key) => (
                <div key={key} className="rounded-xl border border-slate-200 p-4 text-center">
                  <p className="text-2xl font-bold text-slate-900">{surveyStats.detailAverages[key] != null ? surveyStats.detailAverages[key].toFixed(1) : '—'}</p>
                  <p className="text-xs text-slate-500 mt-1">{t(`ratings.${key}`)}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Star distribution */}
        {surveyStats.count > 0 && (
          <div>
            <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">{t('reports.ratingDistribution')}</h3>
            <div className="space-y-2">
              {surveyStats.distribution.map(({ star, count }) => (
                <div key={star} className="flex items-center gap-3">
                  <span className="flex items-center gap-1 w-16 shrink-0 text-sm text-slate-600" dir="ltr">
                    {star} <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  </span>
                  <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500"
                      style={{ width: `${surveyStats.count ? Math.round((count / surveyStats.count) * 100) : 0}%` }}
                    />
                  </div>
                  <span className="w-8 shrink-0 text-sm text-slate-800 tabular-nums text-left">{count}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* By branch */}
        {!filters.branch && satisfactionByBranch.length > 0 && (
          <div>
            <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">{t('reports.satisfactionByBranch')}</h3>
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="text-right py-2 font-medium">{t('common.branch')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.respondentCount')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.satisfactionAvg')}</th>
                </tr>
              </thead>
              <tbody>
                {satisfactionByBranch.map((b) => (
                  <tr key={b.name} className="border-b border-slate-100">
                    <td className="py-2 text-slate-800">{b.name}</td>
                    <td className="py-2 text-slate-600 tabular-nums">{b.count}</td>
                    <td className="py-2 text-slate-800"><Stars value={b.avg} /> <span className="tabular-nums text-slate-500">({b.avg.toFixed(1)})</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* By employee */}
        {!filters.assignedTo && satisfactionByEmployee.length > 0 && (
          <div>
            <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">{t('reports.satisfactionByEmployee')}</h3>
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="text-right py-2 font-medium">{t('reports.employeeLabel')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.respondentCount')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.satisfactionAvg')}</th>
                </tr>
              </thead>
              <tbody>
                {satisfactionByEmployee.map((e) => (
                  <tr key={e.name} className="border-b border-slate-100">
                    <td className="py-2 text-slate-800">{e.name}</td>
                    <td className="py-2 text-slate-600 tabular-nums">{e.count}</td>
                    <td className="py-2 text-slate-800"><Stars value={e.avg} /> <span className="tabular-nums text-slate-500">({e.avg.toFixed(1)})</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Detailed listing */}
        {(!mergedSurvey || showDetails) && (
        <div>
          <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">{t('reports.surveyDetailsLabel')} ({surveyed.length})</h3>
          {surveyed.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">{t('reports.noMatchingSurveys')}</p>
          ) : (
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="text-right py-2 font-medium">{t('reports.complaintNumber')}</th>
                  <th className="text-right py-2 font-medium">{t('common.date')}</th>
                  <th className="text-right py-2 font-medium">{t('common.branch')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.specialistShort')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.overallRating')}</th>
                  {RATING_KEYS.map((key) => (
                    <th key={key} className="text-right py-2 font-medium">{t(`ratings.${key}`)}</th>
                  ))}
                  <th className="text-right py-2 font-medium">{t('reports.parentFeedbackLabel')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.studentNameColumn')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.studentIdColumn')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.studentPhoneColumn')}</th>
                  <th className="text-right py-2 font-medium">{t('reports.stageColumn')}</th>
                </tr>
              </thead>
              <tbody>
                {surveyed.map((c) => (
                  <tr key={c.id} onClick={() => setSelectedComplaint(c)} className="border-b border-slate-100 cursor-pointer hover:bg-slate-50 transition-colors">
                    <td className="py-2 text-slate-800" dir="ltr">{c.complaintId}</td>
                    <td className="py-2 text-slate-600" dir="ltr">{c.createdAt?.toDate ? format(c.createdAt.toDate(), 'yyyy-MM-dd') : '—'}</td>
                    <td className="py-2 text-slate-600">{branchName(c.branch)}</td>
                    <td className="py-2 text-slate-600">{c.assignedToNames?.join(listSep) || '—'}</td>
                    <td className="py-2"><Stars value={c.satisfactionRate} /></td>
                    {RATING_KEYS.map((key) => (
                      <td key={key} className="py-2 text-slate-600 tabular-nums">{c.satisfactionDetails?.[key] ?? '—'}</td>
                    ))}
                    <td className="py-2 text-slate-600 max-w-xs truncate">{c.parentFeedback || '—'}</td>
                    <td className="py-2 text-slate-600">{c.studentName || '—'}</td>
                    <td className="py-2 text-slate-600" dir="ltr">{c.studentId || '—'}</td>
                    <td className="py-2 text-slate-600"><PhoneLink phone={c.parentPhone} fallback="—" /></td>
                    <td className="py-2 text-slate-600" dir="ltr">{stageClassLabel(c) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {reopenedWithoutRating.length > 0 && (
            <div className="mt-6">
              <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide mb-3">
                {t('reports.reopenedWithoutRating')} ({reopenedWithoutRating.length})
              </h3>
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="text-right py-2 font-medium">{t('reports.complaintNumber')}</th>
                    <th className="text-right py-2 font-medium">{t('common.branch')}</th>
                    <th className="text-right py-2 font-medium">{t('reports.specialistShort')}</th>
                    <th className="text-right py-2 font-medium">{t('reports.parentFeedbackLabel')}</th>
                  </tr>
                </thead>
                <tbody>
                  {reopenedWithoutRating.map((c) => (
                    <tr key={c.id} onClick={() => setSelectedComplaint(c)} className="border-b border-slate-100 cursor-pointer hover:bg-slate-50 transition-colors">
                      <td className="py-2 text-slate-800" dir="ltr">{c.complaintId}</td>
                      <td className="py-2 text-slate-600">{branchName(c.branch)}</td>
                      <td className="py-2 text-slate-600">{c.assignedToNames?.join(listSep) || '—'}</td>
                      <td className="py-2 text-slate-600">{c.parentFeedback}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        )}
        </div>
        )}

        {(reportType === 'LOST_FOUND' || mergedLost) && (
          <LostFoundReport m={lostMetrics} branches={branches} categories={itemCategories} onOpen={setSelectedLost} merged={mergedLost} canRemind={!mergedLost && (userData?.role === 'ADMIN' || userData?.isPrincipal === true || userData?.perms?.edit === true || userData?.isQuality === true)} />
        )}
      </div>

      {selectedComplaint && (
        <ComplaintDetails complaint={selectedComplaint} onClose={() => setSelectedComplaint(null)} />
      )}
      {selectedLost && <LostFoundDetails item={selectedLost} onClose={() => setSelectedLost(null)} />}
      {selectedTicket && (
        <TechSupportDetails ticket={selectedTicket} onClose={() => setSelectedTicket(null)} />
      )}
    </div>
  );
}
