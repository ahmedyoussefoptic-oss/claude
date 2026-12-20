// Who ran the school tours and the academic / administrative / accounting
// meetings of the new-customer visits — each kind apart, and inside it branch by
// branch — how many each did and how many of those families registered.
// `rows` are visitMeetingsReport's rows (one per finished visit).
export const STAFF_ROLES = ['tour', 'academic', 'admin', 'accounting'];

// { tour: [{ branch, count, registered, people: [{ name, count, registered, notRegistered, rows }] }], ... }
export function roleTables(rows, nameOf = (b) => b) {
  const out = {};
  STAFF_ROLES.forEach((role) => {
    const branches = new Map();
    (rows || []).forEach((r) => {
      // The academic meeting may have had more than one officer (r.academicAlso): each is credited with the visit.
      const names = [...new Set([r[role], ...(r[`${role}Also`] || [])].map((x) => String(x || '').trim()).filter(Boolean))];
      names.forEach((name) => {
        const b = r.branch || '';
        if (!branches.has(b)) branches.set(b, { branch: b, people: new Map() });
        const people = branches.get(b).people;
        if (!people.has(name)) people.set(name, { name, rows: [] });
        people.get(name).rows.push(r);
      });
    });
    out[role] = [...branches.values()].map((br) => {
      const people = [...br.people.values()].map((p) => {
        const registered = p.rows.filter((r) => r.registered).length;
        return { name: p.name, count: p.rows.length, registered, notRegistered: p.rows.length - registered, rows: p.rows };
      }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ar'));
      return { branch: br.branch, count: people.reduce((n, p) => n + p.count, 0), registered: people.reduce((n, p) => n + p.registered, 0), people };
    }).sort((a, b) => String(nameOf(a.branch)).localeCompare(String(nameOf(b.branch)), 'ar'));
  });
  return out;
}

export const ratePct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
