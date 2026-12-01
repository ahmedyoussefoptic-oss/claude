import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { FileMinus2, ExternalLink } from 'lucide-react';
import { Pill } from '../platform/ui';
import { callW, W_STATUS_STYLE } from '../../config/withdrawals';
import { W_REASON_AR } from '../../utils/withdrawalForm';

const dt = (ms) => (ms ? format(ms, 'yyyy-MM-dd HH:mm') : '');

// The student's withdrawal requests in the student record: status, reasons,
// every contact with the parent, the decision and the file's handover.
export default function StudentWithdrawals({ studentId, className = 'bg-white rounded-xl border border-slate-100 shadow-sm p-4' }) {
  const { t } = useTranslation();
  const [items, setItems] = useState(null);
  useEffect(() => {
    let alive = true;
    callW('withdrawalForStudent', { studentId }).then((r) => { if (alive) setItems(r.items || []); }).catch(() => { if (alive) setItems([]); });
    return () => { alive = false; };
  }, [studentId]);
  if (!items?.length) return null;
  return (
    <div className={className}>
      <p className="font-bold text-slate-900 flex items-center gap-2 mb-2"><FileMinus2 className="w-5 h-5 text-rose-600" />{t('withdrawals.record.title')}</p>
      <div className="space-y-2">
        {items.map((r) => (
          <div key={r.id} className="border border-slate-100 rounded-lg p-2.5 text-sm space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-slate-500" dir="ltr">{r.code}</span>
              <Pill className={W_STATUS_STYLE[r.status]}>{t(`withdrawals.status.${r.status}`)}</Pill>
              <span className="text-xs text-slate-500">{t('withdrawals.record.sent', { day: dt(r.createdAt) })}</span>
            </div>
            <p className="text-xs text-slate-700">{(r.reasons || []).map((k) => W_REASON_AR[k]).join('، ')}{r.reasonNote ? ` — ${r.reasonNote}` : ''}{r.newSchool ? ` · ${t('withdraw.newSchool')}: ${r.newSchool}` : ''}</p>
            <p className="text-xs text-slate-500">{t('withdrawals.parent')}: {r.parent.name} · {t('withdrawals.assigned')}: {r.assignedToNames.join('، ') || '—'}</p>
            {r.contacts.map((c) => <p key={c.at} className="text-xs text-slate-600">• {t(`withdrawals.contactTypes.${c.type}`)} <span dir="ltr">{dt(c.at)}</span> — {c.byName}: {c.result}</p>)}
            {r.decision && <p className="text-xs"><b>{t('withdrawals.decisionLabel')}:</b> {t(`withdrawals.decisions.${r.decision.type}`)}{r.decision.requests || r.decision.note ? ` — ${r.decision.requests || r.decision.note}` : ''} ({r.decision.byName})</p>}
            {r.exec && <p className="text-xs text-violet-800"><b>{t('withdrawals.exec.title')}:</b> {t(`withdrawals.exec.decisions.${r.exec.decision}`)} — {r.exec.note}</p>}
            {r.handover && <p className="text-xs text-slate-700">{t('withdrawals.handedTo')} {r.handover.receiverName} · <span dir="ltr">{dt(r.handover.at)}</span></p>}
            <Link to={`/platform/withdrawals?openId=${r.id}`} className="text-xs text-primary inline-flex items-center gap-1"><ExternalLink className="w-3 h-3" />{t('withdrawals.record.open')}</Link>
          </div>
        ))}
      </div>
    </div>
  );
}
