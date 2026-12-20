// «مسار زيارة العميل الجديد» — shared by the visits page and its dialog.
// Keep in step with functions/visitFlow.js.
export const FLOW_REASONS = ['TOUR', 'ACADEMIC', 'FINANCE', 'FULL', 'INQUIRY'];
export const FLOW_TRACKS = ['academic', 'admin', 'accounting'];
// The meetings each reason needs (reception may also notify the others). The administrative one is never required.
export const REASON_TRACKS = { TOUR: ['academic'], ACADEMIC: ['academic'], FINANCE: ['accounting'], FULL: ['academic'], INQUIRY: [] };
// The checklists are guidance only: nothing is required to finish a meeting.
export const FLOW_CHECKS = {
  academic: ['profile', 'stage', 'programs', 'platforms', 'comms', 'videos'],
  admin: ['structure', 'conduct', 'comms', 'clearance'],
  accounting: [],
};
// The accounting meeting: why the family came, and how it ended.
export const PAY_REASONS = ['FEE_INQUIRY', 'EXAM_FEE', 'SEAT_BOOKING', 'PARTIAL_PAYMENT', 'FULL_PAYMENT', 'EXCEPTION'];
export const PAY_RESULTS = ['REGISTERED', 'NOT_REGISTERED'];
// The reasons that need the school tour: its guide's name (or a reason for having none) is required to finish.
export const TOUR_REASONS = ['TOUR', 'FULL'];

// The checks a track needs before it can finish (grades 10–12 add «certs»).
export const checksOf = (track, needsCerts) => [...FLOW_CHECKS[track], ...(track === 'academic' && needsCerts ? ['certs'] : [])];
export const requiredTracks = (flow) => [...new Set([...(REASON_TRACKS[flow?.reason] || []), ...FLOW_TRACKS.filter((t) => flow?.tracks?.[t]?.userId)])];
// Where one officer's part is: SENT (notified) → ACK (confirmed receipt) → DONE.
export const trackState = (x) => (!x ? 'NONE' : x.doneAt ? 'DONE' : x.ackAt ? 'ACK' : 'SENT');
export const allTracksDone = (flow) => !!flow?.reason && requiredTracks(flow).every((t) => flow.tracks?.[t]?.doneAt && flow.tracks[t].userId);
// The officers whose meeting with the family has started (receipt confirmed) and is not finished: the family is «في المقابلة الآن».
// Works on the raw visit (Timestamps) and on listBranchLeadVisits' output (milliseconds).
// The extra academic officers of the academic meeting (who confirmed receipt) are in it too.
export const officersInMeeting = (flow) => FLOW_TRACKS.filter((t) => flow?.tracks?.[t]?.ackAt && !flow.tracks[t].doneAt)
  .flatMap((t) => [flow.tracks[t].userName, ...(t === 'academic' ? (flow.tracks[t].also || []).filter((a) => a.ackAt).map((a) => a.userName) : [])]).filter(Boolean);
export const inMeetingNow = (flow) => FLOW_TRACKS.some((t) => flow?.tracks?.[t]?.ackAt && !flow.tracks[t].doneAt);
