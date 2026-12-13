import { useTranslation } from 'react-i18next';
import { PhoneCall } from 'lucide-react';

// Saudi numbers are stored as 9665XXXXXXXX or 05XXXXXXXX: shown as 05…, dialled as +966….
const phoneDisplay = (p) => {
  const d = String(p ?? '').replace(/[^\d+]/g, '').replace(/^\+/, '');
  return d.startsWith('966') ? `0${d.slice(3)}` : d;
};
const phoneTel = (p) => {
  const d = String(p ?? '').replace(/\D/g, '');
  if (d.startsWith('966')) return `+${d}`;
  if (/^05\d{8}$/.test(d)) return `+966${d.slice(1)}`;
  return d;
};

// A phone number with a call button beside it: tapping it opens the device's
// dialer (tel:). Clicks don't reach a clickable row around it.
export default function PhoneLink({ phone, className = '', numberClassName = '', iconOnly = false, fallback = null, onCall }) {
  const { t } = useTranslation();
  const tel = phoneTel(phone);
  if (!tel) return fallback;
  const shown = phoneDisplay(phone);
  return (
    <span className={`inline-flex items-center gap-1.5 align-middle ${className}`} dir="ltr">
      {!iconOnly && <span className={numberClassName}>{shown}</span>}
      <a
        href={`tel:${tel}`}
        onClick={(e) => { e.stopPropagation(); onCall?.(); }}
        title={t('common.callNumber', { phone: shown })}
        aria-label={t('common.callNumber', { phone: shown })}
        className="inline-flex items-center justify-center w-6 h-6 shrink-0 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-colors"
      >
        <PhoneCall className="w-3.5 h-3.5" />
      </a>
    </span>
  );
}
