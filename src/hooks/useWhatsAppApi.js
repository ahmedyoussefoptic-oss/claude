import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';

export const DEFAULT_WA_API = {
  enabled: false,
  autoSend: true,
  tripAutoSend: false,
  language: 'ar',
  templates: {
    complaintReceipt: 'complaint_receipt',
    complaintResolution: 'complaint_resolution',
    techReceipt: 'tech_receipt',
    techResolution: 'tech_resolution',
    visitMet: 'visit_thanks',
    lostFoundReceipt: 'lostfound_receipt',
    lostFoundReturned: 'lostfound_returned',
    lostFoundFound: '', // empty until the template is approved: the record's WhatsApp button is used
    appointmentConfirmed: 'appointment_confirmed',
    appointmentRescheduled: 'appointment_rescheduled',
    appointmentReminder: '', // empty: reminders use the confirmation template
    tripNotice: 'trip_notice',
    meetingNotice: '', // empty until the template is approved: links are sent from the invitations list
    supportNotice: '', // empty: the meeting template is used (same five variables)
    supportConsent: '', // empty: the consent request goes on the support / meeting template
    mntTechAssigned: '', // empty until approved: managers send the technician's link from their own WhatsApp
    procPurchaseOrder: '', // empty until approved: procurement shares the order's link from their own WhatsApp
    visitFeedback: '', // empty: the thank-you + rating message goes on the support / meeting notice template
    visitorNotice: '', // empty until approved: a new customer's officers get the in-system notice only
    examAbsenceNotice: '', qualityReport: '', visitsWeeklyReport: '', // empty: final-exam absence notices are not sent (calls only)
    clinicNotice: '', // empty: clinic messages go on the support / meeting notice template
    withdrawalNotice: '', // empty: withdrawal messages go on the support / meeting notice template
    enrollReport: '', // empty: the registration report's link is still issued, but not sent, until its template is approved
    callDailyReport: '', // empty: the call centre's daily report is not sent until its template is approved
    visitsDailyReport: '', // empty: the branches' visits report is saved but not sent until its template is approved
    leadNoAnswerInquiry: '', // empty until approved: the no-answer WhatsApp for a file still at «استفسار جديد»
    leadNoAnswerQualified: '', // empty until approved: the no-answer WhatsApp for a qualified file
    branchDailyReport: '', // empty: no daily branch report is sent until its template is approved
  },
};

// Live-syncs settings/whatsappApi (Taqnyat WhatsApp Business API template
// names + on/off switch). Sending itself happens server-side in the
// sendWhatsAppApiMessage Cloud Function, which holds the API token.
export function useWhatsAppApi() {
  const [config, setConfig] = useState(DEFAULT_WA_API);
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'settings', 'whatsappApi'),
      (snap) => {
        const data = snap.exists() ? snap.data() : {};
        setConfig({ ...DEFAULT_WA_API, ...data, templates: { ...DEFAULT_WA_API.templates, ...(data.templates || {}) } });
      },
      () => setConfig(DEFAULT_WA_API)
    );
    return () => unsubscribe();
  }, []);
  return config;
}
