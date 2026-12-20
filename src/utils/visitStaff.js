// Who ran the school tours and the academic / administrative meetings of the
// new-customer visits, how many each did and how many of those families
// registered. `rows` are visitMeetingsReport's rows (one per finished visit).
export const STAFF_ROLES = ['tour', 'academic', 'admin'];

export function staffTable(rows) {
  const people = new Map();
  (rows || []).forEach((r) => {
    STAFF_ROLES.forEach((role) => {
      const name = String(r[role] || '').trim();
      if (!name) return;
      if (!people.has(name)) people.set(name, { name, tour: 0, academic: 0, admin: 0, visits: new Map() });
      const p = people.get(name);
      p[role] += 1;
      if (!p.visits.has(r.id)) p.visits.set(r.id, { ...r, roles: [] });
      p.visits.get(r.id).roles.push(role);
    });
  });
  return [...people.values()].map((p) => {
    const list = [...p.visits.values()];
    const registered = list.filter((r) => r.registered).length;
    return { name: p.name, tour: p.tour, academic: p.academic, admin: p.admin, meetings: p.academic + p.admin, families: list.length, registered, notRegistered: list.length - registered, rows: list };
  }).sort((a, b) => b.meetings + b.tour - (a.meetings + a.tour) || a.name.localeCompare(b.name, 'ar'));
}

export const ratePct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
