import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { Send, Loader2, Check } from 'lucide-react';
import { functions } from '../../config/firebase';
import { leadOpen, tsMs } from './leadUtils';

const GAP_MS = 6 * 3600e3; // the server refuses a second message to the same file within 6 hours

// The "no answer" WhatsApp (API) message of a new customer's file. Its wording
// follows the file: «استفسار جديد» gets the enquiry wording, every later stage
// (from «تم التواصل») the qualified wording.
export default function NoAnswerWaButton({ lead, compact = false }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  if (!leadOpen(lead) || !lead.phone) return null;
  const kind = lead.stage === 'INQUIRY' ? 'INQUIRY' : 'QUALIFIED';
  const lastAt = tsMs(lead.noAnswerWaAt);
  const recent = lastAt > 0 && Date.now() - lastAt < GAP_MS;
  const title = recent ? t('platform.leads.noAnswerWa.sentAt', { time: new Date(lastAt).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { dateStyle: 'short', timeStyle: 'short' }) }) : t('platform.leads.noAnswerWa.hint', { kind: t(`platform.leads.noAnswerWa.kind.${kind}`) });

  const send = async (e) => {
    e.stopPropagation();
    if (!window.confirm(t('platform.leads.noAnswerWa.confirm', { name: lead.parentName, kind: t(`platform.leads.noAnswerWa.kind.${kind}`) }))) return;
    setBusy(true);
    try {
      await httpsCallable(functions, 'sendLeadNoAnswerWa')({ leadId: lead.id });
      setSent(true);
      setTimeout(() => setSent(false), 4000);
    } catch (err) {
      window.alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const Icon = busy ? Loader2 : sent ? Check : Send;
  return (
    <button type="button" disabled={busy || recent} onClick={send} title={title}
      className={`inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium transition ${recent || sent ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50'} ${compact ? 'p-1.5' : 'px-3 py-2'} disabled:opacity-70`}>
      <Icon className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />{!compact && t('platform.leads.noAnswerWa.button')}
    </button>
  );
}
