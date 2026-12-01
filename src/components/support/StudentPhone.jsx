import PhoneLink from '../common/PhoneLink';

// A student's parent phone (05…) with a call button that opens the dialer.
export default function StudentPhone({ phone, className = '' }) {
  if (!phone) return null;
  return <span className={`text-xs text-slate-600 ${className}`}><PhoneLink phone={phone} /></span>;
}
