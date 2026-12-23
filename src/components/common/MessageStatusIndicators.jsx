import { useTranslation } from 'react-i18next';
import { MessageCircle, CheckCheck } from 'lucide-react';
import { format } from 'date-fns';

// Delivery state from Taqnyat's reports (record.waStatus.<key>, kept by
// functions/index.js): sent → delivered → read, or failed with a reason.
const WA_STYLES = {
  accepted: 'bg-slate-100 text-slate-600', queued: 'bg-slate-100 text-slate-600', dispatched: 'bg-sky-100 text-sky-700', sent: 'bg-sky-100 text-sky-700',
  delivered: 'bg-emerald-100 text-emerald-700', read: 'bg-emerald-100 text-emerald-700',
  failed: 'bg-rose-100 text-rose-700', no_opt_in: 'bg-rose-100 text-rose-700', no_capability: 'bg-rose-100 text-rose-700', deleted: 'bg-rose-100 text-rose-700',
};

function WaPill({ wa }) {
  const { t } = useTranslation();
  if (!wa?.status) return null;
  const at = wa.at?.toDate ? format(wa.at.toDate(), 'MM-dd HH:mm') : '';
  const title = [t('messageStatus.waState', { at }), wa.details].filter(Boolean).join(' — ');
  return (
    <span title={title} className={`px-1.5 py-0.5 rounded text-[11px] whitespace-nowrap ${WA_STYLES[wa.status] || 'bg-slate-100 text-slate-600'}`}>
      {t(`waDiag.status.${wa.status}`, wa.status)}
    </span>
  );
}

// Shown next to each record in a list, so staff can see at a glance whether
// the parent was actually messaged (WhatsApp receipt / resolution) and by
// whom, without opening the record — green once sent, gray while pending —
// and, for messages sent through the WhatsApp API, whether it arrived.
// Records messaged before the sender was tracked just show the badge.
export default function MessageStatusIndicators({ record, showResolution = true }) {
  const { t } = useTranslation();
  const rows = [
    { key: 'receipt', Icon: MessageCircle, sentAt: record.receiptMessageSentAt, by: record.receiptMessageSentByName },
    ...(showResolution ? [{ key: 'resolution', Icon: CheckCheck, sentAt: record.resolutionMessageSentAt, by: record.resolutionMessageSentByName }] : []),
  ];
  return (
    <div className="flex flex-col gap-1">
      {rows.map(({ key, Icon, sentAt, by }) => (
        <div key={key} className="flex items-center gap-1.5">
          <span
            title={sentAt ? t(`messageStatus.${key}Sent`) : t(`messageStatus.${key}NotSent`)}
            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${sentAt ? 'bg-emerald-100 text-emerald-600' : 'bg-slate-100 text-slate-300'}`}
          >
            <Icon className="w-3.5 h-3.5" />
          </span>
          {sentAt && by && <span className="text-xs text-slate-600 whitespace-nowrap" title={t(`messageStatus.${key}SentBy`, { name: by })}>{by}</span>}
          <WaPill wa={record.waStatus?.[key]} />
        </div>
      ))}
    </div>
  );
}
