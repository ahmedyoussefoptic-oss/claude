import { useTranslation } from 'react-i18next';
import { AlertOctagon } from 'lucide-react';

// «حل غير موضح» — the resolution only says «تم الحل» and the like, with no detail.
export default function VagueResolutionBadge({ className = '' }) {
  const { t } = useTranslation();
  return (
    <span title={t('vagueResolution.hint')} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-600 text-white whitespace-nowrap [print-color-adjust:exact] [-webkit-print-color-adjust:exact] ${className}`}>
      <AlertOctagon className="w-3 h-3" />
      {t('vagueResolution.label')}
    </span>
  );
}
