// The groups an agent's calls are split into (absence, collection, new
// customers…). The system's own campaigns are recognised by what made them; a
// campaign made by hand takes the type the supervisor picked, or is recognised
// by its title, and otherwise is a group of its own.
export const CALL_CATEGORIES = ['COLLECTION', 'ABSENCE', 'REGISTRATION', 'FOLLOWUP']; // mirrored in functions/index.js

export const CALL_GROUP_STYLES = {
  absence: 'border-rose-300 bg-rose-50 text-rose-900',
  collection: 'border-amber-300 bg-amber-50 text-amber-900',
  noshow: 'border-orange-300 bg-orange-50 text-orange-900',
  visited: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  meeting: 'border-violet-300 bg-violet-50 text-violet-900',
  support: 'border-indigo-300 bg-indigo-50 text-indigo-900',
  registration: 'border-teal-300 bg-teal-50 text-teal-900',
  followup: 'border-sky-300 bg-sky-50 text-sky-900',
  campaign: 'border-slate-300 bg-slate-50 text-slate-800',
};
const ORDER = Object.keys(CALL_GROUP_STYLES);

// { key, type, label? } — `type` picks the colour and the translated name;
// a group of its own carries the campaign's title as `label`.
export function callGroupOf(task, campaign) {
  const of = (type) => ({ key: type, type });
  if (task.support?.kind) return of(task.support.kind === 'ABSENT' ? 'absence' : 'support');
  if (task.campaignId === 'leads_noshow') return of('noshow');
  if (task.campaignId === 'leads_visited') return of('visited');
  if (task.meetingId) return of('meeting');
  if (CALL_CATEGORIES.includes(campaign?.category)) return of(campaign.category.toLowerCase());
  const title = campaign?.title || task.campaignTitle || '';
  const text = `${title} ${task.reason || ''}`;
  if (/تحصيل|الرسوم|أقساط|اقساط|القسط|سداد|متأخرات|مديوني/.test(text)) return of('collection');
  if (/غياب|الغائب|غائب/.test(text)) return of('absence');
  return { key: `c:${task.campaignId}`, type: 'campaign', label: title };
}

// The groups present in a list of calls, in a fixed order.
export function callGroups(tasks, campaigns) {
  const map = new Map();
  for (const task of tasks) {
    const g = callGroupOf(task, campaigns[task.campaignId]);
    if (!map.has(g.key)) map.set(g.key, { ...g, tasks: [] });
    map.get(g.key).tasks.push(task);
  }
  return [...map.values()].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || (a.label || '').localeCompare(b.label || '', 'ar'));
}
