// Calls and messages on a new customer's timeline — the same counting as
// functions/leadReports.js: a written result counts once, and a press on the
// call / WhatsApp button counts when no result was written for it.
const ms = (x) => x.at?.toMillis?.() || 0;
const presses = (list) => list.reduce((acc, x) => (ms(x) - acc.last >= 120000 ? { n: acc.n + 1, last: ms(x) } : acc), { n: 0, last: 0 }).n;

export function contactCounts(activity) {
  const people = activity.reduce((m, x) => { (m[x.byId || ''] ||= []).push(x); return m; }, {});
  const total = { calls: 0, answered: 0, noAnswer: 0, callback: 0, messages: 0 };
  Object.values(people).forEach((list) => {
    const sorted = [...list].sort((a, b) => ms(a) - ms(b));
    const of = (type) => sorted.filter((x) => x.type === type);
    const answered = of('CALL').length;
    const noAnswer = of('NO_ANSWER').length;
    const callback = of('CALLBACK').length;
    total.answered += answered;
    total.noAnswer += noAnswer;
    total.callback += callback;
    total.calls += answered + noAnswer + callback + Math.max(0, presses(of('DIAL')) - answered - noAnswer - callback);
    total.messages += Math.max(of('WHATSAPP').length, presses(of('WA_OPEN')));
  });
  return total;
}
