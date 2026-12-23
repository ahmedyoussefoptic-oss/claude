import { callSupport } from '../../config/support';

// Closing / opening again / deleting groups of a cycle (one or several), after a confirm.
// Returns true when it was done.
const names = (groups) => groups.map((g) => `«${g.name}»`).join('، ');

export async function closeGroups(t, cycleId, groups, close = true) {
  if (!groups.length) return false;
  if (!window.confirm(t(close ? 'support.groups.closeConfirm' : 'support.groups.reopenConfirm', { count: groups.length, names: names(groups) }))) return false;
  try { await callSupport('supportCloseGroups', { id: cycleId, groupIds: groups.map((g) => g.id), close }); return true; } catch (err) { window.alert(err.message); return false; }
}

export async function deleteGroups(t, cycleId, groups) {
  if (!groups.length) return false;
  if (!window.confirm(t('support.groups.deleteManyConfirm', { count: groups.length, names: names(groups) }))) return false;
  try { await callSupport('supportDeleteGroup', { id: cycleId, groupIds: groups.map((g) => g.id) }); return true; } catch (err) { window.alert(err.message); return false; }
}
