// The parents' ratings after a new-customer visit (leadVisits.flow.feedback, read
// through the `enrollVisitFeedback` callable), counted for «متابعة التسجيلات».
//
// A row is one visit that took place (status ATTENDED). Only the visits that went
// through the visit flow and were finished get a rating link («finished»); the
// others («noFlow») cannot be rated. Every row gets a `state`:
//   RATED     the parent answered
//   NO_REPLY  the link was sent, no answer yet
//   NOT_SENT  the visit was finished but the link was not sent
//   NO_FLOW   the visit was not run through the flow (no link possible)

export const RATING_KEYS = ['reception', 'academic', 'admin', 'clarity', 'overall'];
export const INTENTS = ['YES', 'THINKING', 'NO'];
const r1 = (n) => Math.round(n * 10) / 10;
const mean = (list) => (list.length ? r1(list.reduce((a, b) => a + b, 0) / list.length) : null);
const lowRating = (x) => x.ratings?.overall <= 2 || x.avg < 3 || x.intent === 'NO';
export const visitState = (x) => (x.submittedAt ? 'RATED' : x.sent ? 'NO_REPLY' : x.flowDone ? 'NOT_SENT' : 'NO_FLOW');

// keep(row, lead): extra filter (branch, track, registration type…); lead is the file when it is loaded.
export function summariseRatings(rows, { leadById = {}, keep = () => true } = {}) {
  const list = (rows || []).filter((x) => keep(x, leadById[x.leadId])).map((x) => ({ ...x, state: visitState(x) }));
  const fin = list.filter((x) => x.flowDone);
  const done = list.filter((x) => x.submittedAt);
  const dist = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  done.forEach((x) => { const n = Math.round(x.ratings?.overall || 0); if (dist[n] !== undefined) dist[n]++; });
  const byCriterion = RATING_KEYS.map((k) => {
    const v = done.map((x) => x.ratings?.[k]).filter((n) => Number.isFinite(n));
    return { key: k, avg: mean(v), n: v.length };
  }).filter((c) => c.n);
  const intents = Object.fromEntries([...INTENTS, ''].map((k) => [k || 'NONE', done.filter((x) => (x.intent || '') === k).length]));
  const branches = {};
  list.forEach((x) => {
    const b = (branches[x.branch || ''] ||= { branch: x.branch || '', attended: 0, finished: 0, answered: 0, scores: [], yes: 0, no: 0 });
    b.attended++;
    if (x.flowDone) b.finished++;
    if (x.submittedAt) { b.answered++; if (Number.isFinite(x.avg)) b.scores.push(x.avg); if (x.intent === 'YES') b.yes++; if (x.intent === 'NO') b.no++; }
  });
  const byBranch = Object.values(branches).map(({ scores, ...b }) => ({ ...b, avg: mean(scores) })).sort((a, b) => b.attended - a.attended);
  // Does a better rating mean a registration? (files known and enrolled)
  const band = (test) => {
    const g = done.filter((x) => leadById[x.leadId] && test(x));
    return { n: g.length, enrolled: g.filter((x) => leadById[x.leadId].stage === 'ENROLLED').length };
  };
  const stamp = (x) => x.submittedAt || 0;
  const noReply = fin.filter((x) => x.sent && !x.submittedAt);
  const notSent = fin.filter((x) => !x.sent);
  return {
    list, // every visit that took place
    attended: list.length,
    finished: fin.length,
    noFlow: list.length - fin.length,
    sent: fin.filter((x) => x.sent).length,
    answered: done.length,
    noReply, notSent,
    notRated: list.filter((x) => !x.submittedAt),
    avg: mean(done.map((x) => x.avg).filter((n) => Number.isFinite(n))),
    dist, byCriterion, intents, byBranch,
    yesRate: done.length ? Math.round((100 * intents.YES) / done.length) : null,
    bands: { high: band((x) => x.avg >= 4), mid: band((x) => x.avg >= 3 && x.avg < 4), low: band((x) => x.avg < 3) },
    low: done.filter(lowRating).sort((a, b) => stamp(b) - stamp(a)),
    comments: done.filter((x) => x.comment).sort((a, b) => stamp(b) - stamp(a)),
  };
}
