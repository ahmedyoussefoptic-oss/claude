import { studentCount } from '../../utils/leadStudents';
import { headOf } from '../../utils/leadCounts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { collection, query, where, orderBy, onSnapshot, doc, getDoc, updateDoc, Timestamp } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { SlidersHorizontal, Check, RotateCcw } from 'lucide-react';
import { db, functions } from '../../config/firebase';
import useAuthStore from '../../stores/useAuthStore';
import { HEADER_INDICATORS, ALERT_GRAD, allowedIndicators, defaultIndicators } from '../../config/headerIndicators';
import { callW, W_ACTIVE } from '../../config/withdrawals';
import { scopeConstraints, canSeeModule } from '../../utils/scope';
import { inGeneralList, isComplaintOverdue } from '../../config/complaintTypes';
import { leadOpen, tsMs } from '../platform/leadUtils';

const LS_KEY = 'mis-header-indicators';
const riyadhDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(d);
const dayStartMs = (day) => Date.parse(`${day}T00:00:00+03:00`);
const ms = (ts) => ts?.toMillis?.() || 0;
const gradOf = (k) => HEADER_INDICATORS.find((d) => d.key === k)?.grad;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

// One square on the strip: a label, the figure, a small line under it and
// (for progress) a bar. A tile with a destination is a button.
function Tile({ icon: Icon, label, value, sub, bar, grad, alert, onClick, wide }) {
  const body = (
    <>
      <span className="flex items-center gap-1 text-[10px] leading-4 text-white/85 whitespace-nowrap"><Icon className="w-3 h-3 shrink-0" />{label}</span>
      <span className="block text-base leading-5 font-bold tabular-nums whitespace-nowrap text-white">{value}</span>
      {sub && <span className="block text-[10px] leading-4 text-white/80 whitespace-nowrap">{sub}</span>}
      {bar != null && <span className="block h-1.5 mt-1 bg-white/30 rounded-full overflow-hidden"><span className="block h-full bg-white transition-all" style={{ width: `${Math.min(100, bar)}%` }} /></span>}
    </>
  );
  const cls = `shrink-0 text-start rounded-xl bg-gradient-to-br ${alert ? ALERT_GRAD : grad} px-2.5 py-1 shadow-sm ${wide ? 'min-w-[8.5rem]' : 'min-w-[5.5rem]'}`;
  return onClick
    ? <button type="button" onClick={onClick} className={`${cls} hover:brightness-110 transition`}>{body}</button>
    : <div className={cls}>{body}</div>;
}

// The strip beside the notification bell: indicators each user picks for
// themselves (saved on their account, kept on the device too). Only the data
// of the chosen tiles is loaded.
export default function HeaderIndicators({ mobile = false }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, userData } = useAuthStore();
  const uid = user?.uid;
  const allowed = useMemo(() => allowedIndicators(userData), [userData]);

  const [chosen, setChosen] = useState(() => {
    if (Array.isArray(userData?.headerIndicators)) return userData.headerIndicators;
    try { const v = JSON.parse(localStorage.getItem(`${LS_KEY}:${uid}`) || 'null'); if (Array.isArray(v)) return v; } catch { /* storage unavailable */ }
    return null; // never chosen → the defaults
  });
  // The choice saved on the account (made on another device) wins.
  const savedKey = Array.isArray(userData?.headerIndicators) ? userData.headerIndicators.join(',') : null;
  useEffect(() => { if (savedKey != null) setChosen(savedKey ? savedKey.split(',') : []); }, [savedKey]);

  const active = useMemo(() => {
    const base = chosen ?? defaultIndicators(userData);
    return HEADER_INDICATORS.map((d) => d.key).filter((k) => base.includes(k) && allowed.includes(k));
  }, [chosen, allowed, userData]); // eslint-disable-line react-hooks/exhaustive-deps
  const on = (k) => active.includes(k);
  const activeKey = active.join(',');

  const save = (list) => {
    setChosen(list);
    try { localStorage.setItem(`${LS_KEY}:${uid}`, JSON.stringify(list)); } catch { /* storage unavailable */ }
    if (uid) updateDoc(doc(db, 'users', uid), { headerIndicators: list }).catch(() => { /* kept on this device */ });
  };
  const toggle = (k) => save(HEADER_INDICATORS.map((d) => d.key).filter((x) => (x === k ? !on(k) : on(x))));

  // A minute-by-minute clock; the day (Riyadh) follows it.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30e3); return () => clearInterval(id); }, []);
  const today = riyadhDay(new Date(now));
  const todayStart = dayStartMs(today);
  const monthStart = dayStartMs(`${today.slice(0, 7)}-01`);

  // ── my calls today ───────────────────────────────────────────────────
  const [pendingTasks, setPendingTasks] = useState([]);
  const [touchedTasks, setTouchedTasks] = useState([]);
  const [campaigns, setCampaigns] = useState({});
  const myCalls = on('myCalls') && !!uid;
  useEffect(() => {
    if (!myCalls) return undefined;
    const rows = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
    const un = [
      onSnapshot(query(collection(db, 'callTasks'), where('assignedTo', '==', uid), where('status', '==', 'PENDING')), (s) => setPendingTasks(rows(s)), () => setPendingTasks([])),
      onSnapshot(query(collection(db, 'callTasks'), where('assignedTo', '==', uid), where('lastAttemptAt', '>=', Timestamp.fromMillis(todayStart))), (s) => setTouchedTasks(rows(s)), () => setTouchedTasks([])),
    ];
    return () => un.forEach((u) => u());
  }, [myCalls, uid, todayStart]);
  const campaignIds = useMemo(() => [...new Set(pendingTasks.map((x) => x.campaignId).filter(Boolean))].sort().join(','), [pendingTasks]);
  useEffect(() => {
    if (!myCalls) return;
    campaignIds.split(',').filter(Boolean).forEach((id) => {
      getDoc(doc(db, 'callCampaigns', id)).then((s) => { if (s.exists()) setCampaigns((c) => ({ ...c, [id]: s.data().status })); }).catch(() => {});
    });
  }, [myCalls, campaignIds]);
  const calls = useMemo(() => {
    if (!myCalls) return null;
    // Same counting as «مهامي»: what I attempted today + what is due now.
    const due = pendingTasks.filter((x) => (campaigns[x.campaignId] || 'ACTIVE') === 'ACTIVE' && x.dueDay <= today && (!x.dueAt || ms(x.dueAt) <= now)).length;
    const done = touchedTasks.filter((x) => (x.history || []).some((h) => h.byId === uid && ms(h.at) >= todayStart)).length;
    return { done, due, total: done + due, pct: pct(done, done + due) };
  }, [myCalls, pendingTasks, touchedTasks, campaigns, today, now, uid, todayStart]);

  // ── the call team today (every agent) ────────────────────────────────
  const [team, setTeam] = useState(null);
  const teamCalls = on('teamCalls');
  useEffect(() => {
    if (!teamCalls) return undefined;
    let alive = true;
    const load = () => httpsCallable(functions, 'callTeamStats')({ period: 'today' }).then((r) => { if (alive) setTeam(r.data?.totals || {}); }).catch(() => { if (alive) setTeam((v) => v || {}); });
    load();
    const id = setInterval(load, 180e3);
    return () => { alive = false; clearInterval(id); };
  }, [teamCalls]);

  // ── new customers: this month's files, today's reminders, visits ─────
  const [leadsMonth, setLeadsMonth] = useState(null);
  const [enrolledMonth, setEnrolledMonth] = useState(null);
  const [followLeads, setFollowLeads] = useState(null);
  const [visits, setVisits] = useState(null);
  const rowsOf = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
  useEffect(() => (on('newLeads') ? onSnapshot(query(collection(db, 'leads'), where('createdAt', '>=', Timestamp.fromMillis(monthStart))), (s) => setLeadsMonth(rowsOf(s)), () => setLeadsMonth([])) : undefined), [activeKey, monthStart]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (on('enrolled') ? onSnapshot(query(collection(db, 'leads'), where('enrolledAt', '>=', Timestamp.fromMillis(monthStart))), (s) => setEnrolledMonth(rowsOf(s).filter((l) => l.stage === 'ENROLLED')), () => setEnrolledMonth([])) : undefined), [activeKey, monthStart]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (on('followUps') ? onSnapshot(query(collection(db, 'leads'), where('nextFollowUp', '<=', Timestamp.fromMillis(todayStart + 86400e3 - 1))), (s) => setFollowLeads(rowsOf(s).filter(leadOpen)), () => setFollowLeads([])) : undefined), [activeKey, todayStart]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (on('leadVisits') ? onSnapshot(query(collection(db, 'leadVisits'), where('dayKey', '==', today)), (s) => setVisits(rowsOf(s).filter((v) => v.status !== 'CANCELLED')), () => setVisits([])) : undefined), [activeKey, today]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── withdrawal requests ──────────────────────────────────────────────
  const [wd, setWd] = useState(null);
  const withdrawals = on('withdrawals');
  useEffect(() => {
    if (!withdrawals) return undefined;
    let alive = true;
    const load = () => callW('withdrawalList').then((r) => { if (alive) setWd(r.requests || []); }).catch(() => { if (alive) setWd((v) => v || []); });
    load();
    const id = setInterval(load, 300e3);
    return () => { alive = false; clearInterval(id); };
  }, [withdrawals]);

  // ── open complaints (the same scope as the home page) ────────────────
  const [complaints, setComplaints] = useState(null);
  const complaintsOn = on('complaints') && !!userData;
  useEffect(() => {
    if (!complaintsOn) return undefined;
    const seesFinance = canSeeModule(userData, 'finance');
    return onSnapshot(query(collection(db, 'complaints'), ...scopeConstraints(userData), orderBy('createdAt', 'desc')),
      (s) => setComplaints(rowsOf(s).filter((c) => inGeneralList(c, seesFinance, uid) && !['SOLVED', 'CLOSED', 'REJECTED'].includes(c.status))), () => setComplaints([]));
  }, [complaintsOn, uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const lang = i18n.language === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB';
  const dash = '—';
  const go = (key) => { const to = HEADER_INDICATORS.find((d) => d.key === key)?.to; return to ? () => navigate(to) : undefined; };
  const tr = (k, o) => t(`headerInd.${k}`, o);

  const tiles = {
    clock: () => (
      <Tile grad={gradOf('clock')} key="clock" icon={HEADER_INDICATORS[0].icon} label={new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Riyadh' }).format(now)}
        value={<span dir="ltr">{new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Riyadh' }).format(now)}</span>} />
    ),
    myCalls: () => (
      <Tile grad={gradOf('myCalls')} key="myCalls" wide icon={HEADER_INDICATORS[1].icon} label={tr('myCalls.label')} onClick={go('myCalls')}
        value={calls ? <span dir="ltr">{calls.done} / {calls.total}</span> : dash}
        sub={calls ? tr('myCalls.sub', { left: calls.due, pct: calls.pct }) : ''} bar={calls ? calls.pct : null} />
    ),
    teamCalls: () => {
      const a = team?.attempts ?? 0;
      return (
        <Tile grad={gradOf('teamCalls')} key="teamCalls" wide icon={HEADER_INDICATORS[2].icon} label={tr('teamCalls.label')} onClick={go('teamCalls')} value={team ? a : dash}
          sub={team ? tr('teamCalls.sub', { rate: pct(team.answered || 0, a), left: team.pending || 0 }) : ''} />
      );
    },
    newLeads: () => {
      const day = headOf((leadsMonth || []).filter((l) => tsMs(l.createdAt) >= todayStart));
      const month = headOf(leadsMonth || []);
      return <Tile grad={gradOf('newLeads')} key="newLeads" icon={HEADER_INDICATORS[3].icon} label={tr('newLeads.label')} onClick={go('newLeads')} value={leadsMonth ? day.students : dash} sub={leadsMonth ? tr('newLeads.sub', { f: day.families, n: month.students, fm: month.families }) : ''} />;
    },
    followUps: () => {
      const day = (followLeads || []).filter((l) => tsMs(l.nextFollowUp) >= todayStart).length;
      const late = (followLeads || []).length - day;
      return <Tile grad={gradOf('followUps')} key="followUps" icon={HEADER_INDICATORS[4].icon} label={tr('followUps.label')} onClick={go('followUps')} value={followLeads ? day : dash} sub={followLeads ? tr('followUps.sub', { n: late }) : ''} alert={late > 0} />;
    },
    enrolled: () => {
      const day = studentCount((enrolledMonth || []).filter((l) => tsMs(l.enrolledAt) >= todayStart));
      return <Tile grad={gradOf('enrolled')} key="enrolled" icon={HEADER_INDICATORS[5].icon} label={tr('enrolled.label')} onClick={go('enrolled')} value={enrolledMonth ? studentCount(enrolledMonth) : dash} sub={enrolledMonth ? tr('enrolled.sub', { n: day, f: headOf(enrolledMonth).families }) : ''} />;
    },
    leadVisits: () => {
      const came = (visits || []).filter((v) => ['ARRIVED', 'ATTENDED'].includes(v.status)).length;
      return <Tile grad={gradOf('leadVisits')} key="leadVisits" icon={HEADER_INDICATORS[6].icon} label={tr('leadVisits.label')} onClick={go('leadVisits')} value={visits ? visits.length : dash} sub={visits ? tr('leadVisits.sub', { n: came }) : ''} />;
    },
    withdrawals: () => {
      const n = (s) => (wd || []).filter((r) => r.status === s).length;
      return <Tile grad={gradOf('withdrawals')} key="withdrawals" icon={HEADER_INDICATORS[7].icon} label={tr('withdrawals.label')} onClick={go('withdrawals')} value={wd ? wd.filter((r) => W_ACTIVE.includes(r.status)).length : dash} sub={wd ? tr('withdrawals.sub', { n: n('NEW') }) : ''} />;
    },
    complaints: () => {
      const late = (complaints || []).filter(isComplaintOverdue).length;
      return <Tile grad={gradOf('complaints')} key="complaints" icon={HEADER_INDICATORS[8].icon} label={tr('complaints.label')} onClick={go('complaints')} value={complaints ? complaints.length : dash} sub={complaints ? tr('complaints.sub', { n: late }) : ''} alert={late > 0} />;
    },
  };

  // The picker.
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  if (!userData) return null;
  return (
    <div className={`flex items-center gap-2 min-w-0 ${mobile ? 'w-full' : 'flex-1 px-3'}`}>
      <div className="flex items-stretch gap-2 min-w-0 overflow-x-auto py-0.5">
        {active.map((k) => tiles[k]())}
      </div>
      <div className="relative shrink-0" ref={boxRef}>
        <button type="button" onClick={() => setOpen((v) => !v)} title={tr('customize')} aria-label={tr('customize')} aria-expanded={open}
          className={`p-2 rounded-lg transition-colors ${open ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'}`}>
          <SlidersHorizontal className="w-4 h-4" />
        </button>
        {open && (
          <div className={`absolute top-full mt-2 z-50 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-2xl shadow-xl p-2 ${mobile ? 'end-0' : 'start-0'}`}>
            <p className="px-2 pt-1 pb-2 text-sm font-bold text-slate-800">{tr('pick')}</p>
            <ul className="max-h-80 overflow-y-auto space-y-0.5">
              {HEADER_INDICATORS.filter((d) => allowed.includes(d.key)).map((d) => {
                const Icon = d.icon;
                const checked = on(d.key);
                return (
                  <li key={d.key}>
                    <button type="button" onClick={() => toggle(d.key)} aria-pressed={checked}
                      className={`w-full flex items-center gap-2.5 px-2 py-2 rounded-xl text-start transition-colors ${checked ? 'bg-primary/5' : 'hover:bg-slate-50'}`}>
                      <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${checked ? 'bg-primary border-primary text-white' : 'border-slate-300 text-transparent'}`}><Check className="w-3.5 h-3.5" /></span>
                      <span className={`w-6 h-6 rounded-lg bg-gradient-to-br ${d.grad} text-white flex items-center justify-center shrink-0`}><Icon className="w-3.5 h-3.5" /></span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-slate-800">{tr(`${d.key}.name`)}</span>
                        <span className="block text-[11px] text-slate-500 leading-4">{tr(`${d.key}.hint`)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex justify-between items-center border-t border-slate-100 mt-2 pt-2 px-1">
              <button type="button" onClick={() => save(defaultIndicators(userData))} className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 px-2 py-1"><RotateCcw className="w-3 h-3" />{tr('reset')}</button>
              <button type="button" onClick={() => setOpen(false)} className="text-xs font-medium text-primary px-2 py-1">{tr('done')}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
