import { Phone } from 'lucide-react';
import { localPhone } from '../../config/support';

// The parent's mobile as written locally (9665… → 05…), tappable to call.

export default function StudentPhone({ phone, className = '' }) {
  if (!phone) return null;
  const n = localPhone(phone);
  return (
    <a href={`tel:${n}`} onClick={(e) => e.stopPropagation()} dir="ltr" className={`inline-flex items-center gap-1 text-xs text-slate-600 hover:text-primary ${className}`}>
      <Phone className="w-3 h-3" />{n}
    </a>
  );
}
