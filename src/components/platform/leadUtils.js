import { businessMs, officialLate, OFFICIAL_HOURS } from '../../utils/businessTime';
import { LEAD_STAGES, LEAD_DOCUMENTS } from '../../config/platform';

export const tsMs = (ts) => (ts?.toMillis ? ts.toMillis() : typeof ts === 'number' ? ts : 0);

// A file is "open" until enrolled, lost or unqualified (postponed and
// waitlisted files are still followed up).
export const leadOpen = (l) => l.stage !== 'ENROLLED' && !['LOST', 'UNQUALIFIED'].includes(l.sideStatus);

// Working hours spent in the current stage vs that stage's limit.
// The family is at the branch right now (set when reception confirms the arrival — functions/leadSync.js):
// the file is not late while they are in the building. Never hides a file for more than a day.
export const onSiteNow = (l, now = Date.now()) => l.onSite === true && now - tsMs(l.onSiteAt) < 24 * 3600e3;

// Has anybody been in touch with this family? A call or a message by staff (answered or not), a call task's
// result, or the family itself coming to the branch. One definition for «لم يُتصل بها» everywhere.
export const contactedLead = (l) => !!(l.firstResponseAt || l.lastContactAt || l.callActivityAt || l.noAnswerCount > 0 || l.onSiteAt || l.visitedAt);

export function stageOverdue(l, settings, slaCfg, now = Date.now()) {
  if (!leadOpen(l) || l.sideStatus || onSiteNow(l, now)) return false;
  const limitH = settings.stageSla?.[l.stage];
  if (!limitH) return false;
  return businessMs(tsMs(l.stageEnteredAt), now, OFFICIAL_HOURS) > limitH * 3600e3; // official hours, Sunday–Thursday 7:30–14:00
}
export const followUpOverdue = (l, now = Date.now()) => leadOpen(l) && !onSiteNow(l, now) && officialLate(tsMs(l.nextFollowUp), now);

// A registered family's documents: what is still missing from the file (ticked on the file's checklist).
export const missingDocs = (l) => LEAD_DOCUMENTS.filter((k) => !(l.documents || {})[k]);
export const docsIncomplete = (l) => l.stage === 'ENROLLED' && missingDocs(l).length > 0;
// The students of a registered file that have not completed their documents (the file's checklist is shared).
export const docsStudents = (l) => ((l.students || []).length ? l.students : [{}]);

export const stageIndex = (s) => LEAD_STAGES.indexOf(s);
// Has the file actually been in `stage`? Only what the file's own history
// records counts (stageHistory, the current stage, and INQUIRY for every file):
// a file moved straight to «تم التسجيل» has NOT been through the admission test,
// the documents or the fees stages, so it is not counted there.
export const reached = (l, stage) => stage === 'INQUIRY' || l.stage === stage || !!(l.stageHistory || {})[stage];

// Has the family really visited the school? A met visit stamps `visitedAt`; the
// «تمت الزيارة» stage (with the academic meeting) counts too.
export const visitedLead = (l) => !!l.visitedAt || reached(l, 'VISITED');
