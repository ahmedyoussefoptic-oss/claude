import { businessMs } from '../../utils/businessTime';
import { LEAD_STAGES } from '../../config/platform';

export const tsMs = (ts) => (ts?.toMillis ? ts.toMillis() : typeof ts === 'number' ? ts : 0);

// A file is "open" until enrolled, lost or unqualified (postponed and
// waitlisted files are still followed up).
export const leadOpen = (l) => l.stage !== 'ENROLLED' && !['LOST', 'UNQUALIFIED'].includes(l.sideStatus);

// Working hours spent in the current stage vs that stage's limit.
export function stageOverdue(l, settings, slaCfg, now = Date.now()) {
  if (!leadOpen(l) || l.sideStatus) return false;
  const limitH = settings.stageSla?.[l.stage];
  if (!limitH) return false;
  return businessMs(tsMs(l.stageEnteredAt), now, slaCfg) > limitH * 3600e3;
}
export const followUpOverdue = (l, now = Date.now()) => leadOpen(l) && tsMs(l.nextFollowUp) > 0 && tsMs(l.nextFollowUp) < now;

export const stageIndex = (s) => LEAD_STAGES.indexOf(s);
// Has the file actually been in `stage`? Only what the file's own history
// records counts (stageHistory, the current stage, and INQUIRY for every file):
// a file moved straight to «تم التسجيل» has NOT been through the admission test,
// the documents or the fees stages, so it is not counted there.
export const reached = (l, stage) => stage === 'INQUIRY' || l.stage === stage || !!(l.stageHistory || {})[stage];

// Has the family really visited the school? A met visit stamps `visitedAt`; the
// «تمت الزيارة» stage (with the academic meeting) counts too.
export const visitedLead = (l) => !!l.visitedAt || reached(l, 'VISITED');
