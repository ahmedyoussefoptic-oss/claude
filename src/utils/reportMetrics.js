import { isComplaintOverdue, isEscalatedResolved, wasComplaintEscalated } from '../config/complaintTypes';
import { RESOLVED_TICKET_STATUSES, TICKET_CHANNELS, isTicketOverdue, isTicketEscalatedResolved, ticketChannel } from '../config/techSupport';
import { businessMs } from './businessTime';

const isResolved = (c) => c.status === 'SOLVED' || c.status === 'CLOSED';
const ms = (ts) => (ts?.toMillis ? ts.toMillis() : null);

// Resolution time: working time from receipt to resolution.
export const complaintResolutionMs = (c, cfg) => (c.solvedAt && c.createdAt ? businessMs(ms(c.createdAt), ms(c.solvedAt), cfg) : null);
export const ticketResolutionMs = (tk, cfg) => (tk.resolutionMessageSentAt && tk.createdAt ? businessMs(ms(tk.createdAt), ms(tk.resolutionMessageSentAt), cfg) : null);

// Delay: working time past the due date (dueDate, set from the SLA
// settings) — until the record was resolved, until the SLA was paused
// waiting for the parent, or until now while it is still open.
// 0 = within the deadline, null = no deadline / not applicable.
export function complaintDelayMs(c, cfg, now = Date.now()) {
  if (!ms(c.dueDate) || c.status === 'REJECTED') return null;
  const done = ms(c.solvedAt) || ms(c.closedAt);
  const end = done || (isResolved(c) ? null : c.status === 'WAITING_PARENT_RESPONSE' && ms(c.slaPausedAt) ? ms(c.slaPausedAt) : now);
  if (!end) return null;
  const due = ms(c.dueDate);
  return end > due ? businessMs(due, end, cfg) : 0;
}
export function ticketDelayMs(tk, cfg, now = Date.now()) {
  if (!ms(tk.dueDate)) return null;
  const resolved = RESOLVED_TICKET_STATUSES.includes(tk.status);
  const end = ms(tk.resolutionMessageSentAt) || (resolved ? null : now);
  if (!end) return null;
  const due = ms(tk.dueDate);
  return end > due ? businessMs(due, end, cfg) : 0;
}

const median = (list) => {
  if (!list.length) return null;
  const a = [...list].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
// Shared timing indicators for a list of resolution times and delays.
// `open` holds the delays of the records not solved yet: until they run late
// they are in progress, not "on time" (null = no deadline).
function timingStats(resolutions, delays, open = []) {
  const late = delays.filter((d) => d > 0);
  const openInTime = open.filter((d) => d === 0).length;
  return {
    medianResolutionMs: median(resolutions),
    measuredCount: delays.length,
    onTimeCount: delays.length - late.length - openInTime,
    onTimeBase: delays.length - openInTime,
    inProgressCount: open.filter((d) => !(d > 0)).length,
    delayedCount: late.length,
    avgDelayMs: late.length ? late.reduce((s, d) => s + d, 0) / late.length : null,
    maxDelayMs: late.length ? Math.max(...late) : null,
    delayBuckets: {
      lt1d: late.filter((d) => d < 86400e3).length,
      d1to3: late.filter((d) => d >= 86400e3 && d <= 3 * 86400e3).length,
      gt3d: late.filter((d) => d > 3 * 86400e3).length,
    },
  };
}

// One row per record for the timing section, the per-employee table and
// the exports (complaints, plus tech tickets when merged).
export function timingRows(complaints, tickets, cfg, now = Date.now()) {
  return [
    ...complaints.map((c) => ({ kind: 'complaint', rec: c, number: c.complaintId, branch: c.branch, names: c.assignedToNames || [], resolved: isResolved(c), escalated: wasComplaintEscalated(c), resolutionMs: complaintResolutionMs(c, cfg), delayMs: complaintDelayMs(c, cfg, now) })),
    ...tickets.map((tk) => ({ kind: 'ticket', rec: tk, number: tk.ticketId, branch: tk.branch, names: tk.assignedToNames || [], resolved: RESOLVED_TICKET_STATUSES.includes(tk.status), escalated: Boolean(tk.escalation > 0 || tk.isOverdue), resolutionMs: ticketResolutionMs(tk, cfg), delayMs: ticketDelayMs(tk, cfg, now) })),
  ];
}

// Lateness and escalation are counted per branch, not per employee: a
// complaint usually has several assignees, so no single person can be held
// responsible for its delay. Each record counts once, in its branch.
export function timingByBranch(rows) {
  const map = new Map();
  rows.forEach((r) => {
    const key = r.branch || '';
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(r);
  });
  return [...map.entries()].map(([branch, list]) => {
    const res = list.map((r) => r.resolutionMs).filter((v) => v != null);
    const delays = list.map((r) => r.delayMs).filter((v) => v != null);
    return {
      branch, total: list.length, resolved: list.filter((r) => r.resolved).length,
      avgResolutionMs: res.length ? res.reduce((s, v) => s + v, 0) / res.length : null,
      openDelayed: list.filter((r) => !r.resolved && r.delayMs > 0).length,
      escalated: list.filter((r) => r.escalated).length,
      openEscalated: list.filter((r) => r.escalated && !r.resolved).length,
      ...timingStats(res, delays, list.filter((r) => !r.resolved).map((r) => r.delayMs)),
    };
  }).sort((a, b) => b.delayedCount - a.delayedCount || b.escalated - a.escalated || b.total - a.total);
}

// Every number the report shows for a set of complaints. The status
// buckets (resolved / in progress / escalated-open / rejected) add up to
// `total`; overdue and escalated-resolved are overlapping indicators.
// `cfg` (settings/sla) makes resolution times count working time only.
export function complaintMetrics(list, cfg) {
  const total = list.length;
  const resolved = list.filter(isResolved).length;
  const escalatedOpen = list.filter((c) => c.status === 'ESCALATED').length;
  const rejected = list.filter((c) => c.status === 'REJECTED').length;
  const solvedDocs = list.filter((c) => c.solvedAt && c.createdAt);
  const withDue = solvedDocs.filter((c) => c.dueDate);
  const rated = list.filter((c) => typeof c.satisfactionRate === 'number');
  return {
    total,
    resolved,
    inProgress: total - resolved - escalatedOpen - rejected,
    escalatedOpen,
    escalatedResolved: list.filter(isEscalatedResolved).length,
    overdue: list.filter(isComplaintOverdue).length,
    rejected,
    reopened: list.filter((c) => c.reopened).length,
    resolutionRate: total ? Math.round((resolved / total) * 100) : null,
    avgResolutionMs: solvedDocs.length ? solvedDocs.reduce((s, c) => s + businessMs(c.createdAt.toMillis(), c.solvedAt.toMillis(), cfg), 0) / solvedDocs.length : null,
    slaCompliance: withDue.length ? Math.round((withDue.filter((c) => c.solvedAt.toMillis() <= c.dueDate.toMillis()).length / withDue.length) * 100) : null,
    satisfaction: rated.length ? rated.reduce((s, c) => s + c.satisfactionRate, 0) / rated.length : null,
    satisfactionCount: rated.length,
    openDelayed: list.filter((c) => !isResolved(c) && complaintDelayMs(c, cfg) > 0).length,
    ...timingStats(solvedDocs.map((c) => complaintResolutionMs(c, cfg)), list.map((c) => complaintDelayMs(c, cfg)).filter((d) => d != null), list.filter((c) => !isResolved(c) && c.status !== 'REJECTED').map((c) => complaintDelayMs(c, cfg))),
  };
}

// Same shape for tech-support tickets (no REJECTED; "escalated-open" is
// the overdue flag, as on the dashboard).
export function ticketMetrics(list, cfg) {
  const total = list.length;
  const resolved = list.filter((tk) => RESOLVED_TICKET_STATUSES.includes(tk.status)).length;
  const overdue = list.filter(isTicketOverdue).length;
  const done = list.filter((tk) => tk.resolutionMessageSentAt && tk.createdAt);
  return {
    total,
    resolved,
    inProgress: total - resolved - overdue,
    escalatedOpen: overdue,
    escalatedResolved: list.filter(isTicketEscalatedResolved).length,
    overdue,
    rejected: 0,
    reopened: list.filter((tk) => (tk.reopenCount || 0) > 0).length,
    resolutionRate: total ? Math.round((resolved / total) * 100) : null,
    avgResolutionMs: done.length ? done.reduce((s, tk) => s + businessMs(tk.createdAt.toMillis(), tk.resolutionMessageSentAt.toMillis(), cfg), 0) / done.length : null,
    slaCompliance: null,
    satisfaction: null,
    satisfactionCount: 0,
    openDelayed: list.filter((tk) => !RESOLVED_TICKET_STATUSES.includes(tk.status) && ticketDelayMs(tk, cfg) > 0).length,
    ...timingStats(done.map((tk) => ticketResolutionMs(tk, cfg)), list.map((tk) => ticketDelayMs(tk, cfg)).filter((d) => d != null), list.filter((tk) => !RESOLVED_TICKET_STATUSES.includes(tk.status)).map((tk) => ticketDelayMs(tk, cfg))),
  };
}

// One row per way of solving a ticket. `resolved` adds up to the report's
// headline count, so a solved ticket whose message never went out is kept
// there and shown separately as `notSent`.
export function ticketChannelRows(tickets, cfg) {
  const allResolved = tickets.filter((tk) => RESOLVED_TICKET_STATUSES.includes(tk.status)).length;
  return TICKET_CHANNELS.map((id) => {
    const list = tickets.filter((tk) => ticketChannel(tk) === id);
    const m = ticketMetrics(list, cfg);
    return {
      ...m,
      id,
      share: allResolved ? Math.round((m.resolved / allResolved) * 100) : null,
      notSent: list.filter((tk) => RESOLVED_TICKET_STATUSES.includes(tk.status) && !tk.resolutionMessageSentAt).length,
    };
  });
}

// Who a solved ticket is credited to: the sender for «حسابات الطلاب», the IT
// assignees otherwise. Tickets also carry the quality officers added
// automatically (ensureQualityAssigned), who didn't solve them. assignedTo and
// assignedToNames line up by index.
function ticketSolvers(tk, itIds) {
  const names = tk.assignedToNames || [];
  const it = ticketChannel(tk) === 'ASSIGNED' ? names.filter((_, i) => itIds.has(tk.assignedTo?.[i])) : [];
  if (!it.length && tk.solvedByName) return [tk.solvedByName];
  return (it.length ? it : names.slice(0, 1)).filter(Boolean);
}

// Solved tickets per person and way of solving. A ticket with several IT
// assignees counts once for each of them.
export function ticketChannelByEmployee(tickets, itIds, unassignedLabel) {
  const map = new Map();
  tickets.filter((tk) => RESOLVED_TICKET_STATUSES.includes(tk.status)).forEach((tk) => {
    const names = ticketSolvers(tk, itIds);
    (names.length ? names : [unassignedLabel]).forEach((name) => {
      if (!map.has(name)) map.set(name, { name, ACCOUNTS: 0, ASSIGNED: 0 });
      map.get(name)[ticketChannel(tk)] += 1;
    });
  });
  return [...map.values()].sort((a, b) => (b.ACCOUNTS + b.ASSIGNED) - (a.ACCOUNTS + a.ASSIGNED));
}
