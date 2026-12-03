// A student's English name from the roster, under the Arabic one.
export function NameEn({ s, className = 'block text-xs font-normal text-slate-400' }) {
  return s?.nameEn && s.nameEn !== s.name ? <span className={className} dir="ltr">{s.nameEn}</span> : null;
}

// A student's name in both languages: Arabic, the English under it.
export default function StudentName({ s, className = '' }) {
  return <span className={className}>{s.name || s.nameAr || s.nameEn}<NameEn s={s} /></span>;
}
