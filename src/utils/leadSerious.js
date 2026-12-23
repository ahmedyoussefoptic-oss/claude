// The potential customers (open files): who visited and who did not, how the
// customer service is following them up, and how serious each one looks about
// registering. Seriousness = what the timeline comments say (read on the server,
// functions/leadSignals.js) + the parent's answer on the visit rating link +
// the file's own fields (interest, visit, stage, booked visit, answered calls).
// Used by the enrollment dashboard and its report. See ProspectsPanel.jsx.
import { tsMs, visitedLead, contactedLead, followUpOverdue } from '../components/platform/leadUtils';
import { headOf, studentsIn } from './leadCounts';

export const SERIOUS_LEVELS = ['HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'];
export const SERIOUS_STYLE = {
  HIGH: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200', hex: '#10b981' },
  MEDIUM: { pill: 'bg-amber-50 text-amber-800 border-amber-200', hex: '#f59e0b' },
  LOW: { pill: 'bg-rose-50 text-rose-700 border-rose-200', hex: '#f43f5e' },
  UNKNOWN: { pill: 'bg-slate-100 text-slate-600 border-slate-200', hex: '#94a3b8' },
};
const ADVANCED = ['TEST', 'RESULT', 'DOCUMENTS', 'PAYMENT'];
const INTEREST = { HIGH: 2, MEDIUM: 1, HESITANT: -1, LOW: -3 };
const INTENT = { YES: 3, THINKING: 0, NO: -3 };
const DAY = 86400e3;

// The last time anyone reached out (the file's fields or its timeline).
export const lastTouch = (l, sig) => Math.max(tsMs(l.lastContactAt), tsMs(l.callActivityAt), tsMs(l.firstResponseAt), sig?.lastAt || 0);

// One file → { score, level, factors: [{ k, v, words? }] }. `booked` = it has a visit booked ahead.
export function seriousOf(l, sig, { booked = false, now = Date.now() } = {}) {
  const f = [];
  const add = (k, v, extra) => { if (v) f.push({ k, v, ...extra }); };
  if (sig) {
    add('comments', sig.c, { pos: sig.pos || [], neg: sig.neg || [] });
    if (sig.intent) f.push({ k: `intent_${sig.intent}`, v: INTENT[sig.intent] || 0 });
  }
  if (INTEREST[l.interest] != null) f.push({ k: `interest_${l.interest}`, v: INTEREST[l.interest] });
  if (ADVANCED.includes(l.stage)) add('advanced', 3);
  else if (visitedLead(l)) add('visited', 2);
  else if (booked) add('booked', 1);
  if (sig?.answered > 0) add('reached', 1);
  else if ((sig?.noAnswer || l.noAnswerCount || 0) >= 3) add('noAnswer', -1);
  if (l.sideStatus === 'POSTPONED') add('postponed', -1);
  const touch = lastTouch(l, sig);
  if (touch && now - touch > 30 * DAY) add('stale', -1);
  const score = f.reduce((a, x) => a + x.v, 0);
  const level = !f.length ? 'UNKNOWN' : score >= 4 ? 'HIGH' : score >= 2 ? 'MEDIUM' : 'LOW';
  return { score: Math.round(score * 2) / 2, level, factors: f };
}

const cnt = (list) => list.reduce((a, l) => a + studentsIn(l), 0);

// The open files on screen → the figures of the panel and the report.
// `upcoming` = leadId → its next booked visit; `signals` = leadId → the server's reading (null while loading);
// `all` = every file on screen (open or not), for the contact averages.
export function prospectStats(open, signals, upcoming = {}, now = Date.now(), all = open) {
  const sigOf = (l) => signals?.[l.id];
  const serious = {};
  open.forEach((l) => { serious[l.id] = seriousOf(l, sigOf(l), { booked: !!upcoming[l.id], now }); });
  const contacted = open.filter((l) => contactedLead(l) || (sigOf(l)?.calls || 0) + (sigOf(l)?.messages || 0) > 0);
  const reachedL = open.filter((l) => (sigOf(l)?.answered || 0) > 0 || visitedLead(l) || !!l.onSiteAt);
  const recent = open.filter((l) => now - lastTouch(l, sigOf(l)) <= 7 * DAY);
  const onTime = open.filter((l) => !followUpOverdue(l, now));
  const never = open.filter((l) => !contacted.includes(l));
  const touches = open.reduce((a, l) => a + (sigOf(l)?.calls || 0) + (sigOf(l)?.messages || 0), 0);
  const byLevel = (list) => Object.fromEntries(SERIOUS_LEVELS.map((k) => [k, list.filter((l) => serious[l.id].level === k)]));
  const visited = open.filter(visitedLead);
  const notVisited = open.filter((l) => !visitedLead(l));
  const booked = notVisited.filter((l) => upcoming[l.id]);
  const unbooked = notVisited.filter((l) => !upcoming[l.id]);
  const group = (key, rows) => ({
    key, rows, n: cnt(rows), head: headOf(rows), levels: byLevel(rows),
    contacted: rows.filter((l) => contacted.includes(l)), reached: rows.filter((l) => reachedL.includes(l)),
  });
  // Contacts on every customer on screen: calls + messages per customer (family), and the days between two contacts.
  const sig = all.map(sigOf).filter(Boolean);
  const calls = sig.reduce((a, x) => a + (x.calls || 0), 0);
  const messages = sig.reduce((a, x) => a + (x.messages || 0), 0);
  const families = headOf(all).families;
  const gapN = sig.reduce((a, x) => a + (x.gapN || 0), 0);
  const comms = {
    calls, messages, families,
    perCustomer: families ? Math.round(((calls + messages) / families) * 10) / 10 : 0,
    callsPer: families ? Math.round((calls / families) * 10) / 10 : 0,
    messagesPer: families ? Math.round((messages / families) * 10) / 10 : 0,
    avgGap: gapN ? Math.round((sig.reduce((a, x) => a + (x.gapDays || 0), 0) / gapN) * 10) / 10 : null,
    gapFiles: sig.filter((x) => x.gapN > 0).length,
    // WhatsApp: the customers (families) messaged at least once, and how many messages.
    waRows: all.filter((l) => (sigOf(l)?.messages || 0) > 0),
  };
  comms.waHead = headOf(comms.waRows);
  const pctOf = (part) => (open.length ? Math.round((100 * cnt(part)) / cnt(open)) : null);
  return {
    ready: !!signals, serious, open, n: cnt(open), head: headOf(open),
    groups: [group('visited', visited), group('booked', booked), group('unbooked', unbooked)],
    visited, notVisited, booked, unbooked,
    levels: byLevel(open), comms,
    follow: {
      contacted, reached: reachedL, recent, onTime, never,
      pct: { contacted: pctOf(contacted), reached: pctOf(reachedL), recent: pctOf(recent), onTime: pctOf(onTime) },
      perFamily: open.length ? Math.round((touches / Math.max(1, headOf(open).families)) * 10) / 10 : 0,
      touches,
    },
  };
}

// A factor as words: «التعليقات (+2): سيسجل، مهتم».
export function factorText(t, x) {
  const sign = x.v > 0 ? `+${x.v}` : `${x.v}`;
  const words = x.k === 'comments' ? [...(x.pos || []), ...(x.neg || [])].join('، ') : '';
  return `${t(`enrollDash.serious.f.${x.k}`)} (${sign})${words ? `: ${words}` : ''}`;
}
