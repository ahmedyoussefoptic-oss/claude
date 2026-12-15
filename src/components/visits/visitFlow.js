// «مسار زيارة العميل الجديد» — shared by the visits page and its dialog.
// Keep in step with functions/visitFlow.js.
export const FLOW_REASONS = ['TOUR', 'ACADEMIC', 'FINANCE', 'FULL', 'INQUIRY'];
export const FLOW_TRACKS = ['academic', 'admin'];
// The meetings each reason needs (reception may also notify the other one).
export const REASON_TRACKS = { TOUR: ['academic'], ACADEMIC: ['academic'], FINANCE: ['admin'], FULL: ['academic', 'admin'], INQUIRY: ['admin'] };
export const FLOW_CHECKS = {
  academic: ['profile', 'stage', 'programs', 'platforms', 'comms', 'videos'],
  admin: ['structure', 'conduct', 'comms', 'clearance'],
};

// The checks a track needs before it can finish (grades 10–12 add «certs»).
export const checksOf = (track, needsCerts) => [...FLOW_CHECKS[track], ...(track === 'academic' && needsCerts ? ['certs'] : [])];
export const requiredTracks = (flow) => [...new Set([...(REASON_TRACKS[flow?.reason] || []), ...FLOW_TRACKS.filter((t) => flow?.tracks?.[t]?.userId)])];
// Where one officer's part is: SENT (notified) → ACK (confirmed receipt) → DONE.
export const trackState = (x) => (!x ? 'NONE' : x.doneAt ? 'DONE' : x.ackAt ? 'ACK' : 'SENT');
export const allTracksDone = (flow) => !!flow?.reason && requiredTracks(flow).every((t) => flow.tracks?.[t]?.doneAt && flow.tracks[t].userId);
