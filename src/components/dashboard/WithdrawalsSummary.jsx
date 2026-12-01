import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileMinus2, AlertTriangle, Crown, FolderOpen, PackageCheck, LogOut } from 'lucide-react';
import StatCard from './StatCard';
import { callW, W_ACTIVE } from '../../config/withdrawals';

// «طلبات السحب» on the home page: open requests, the late ones, those waiting
// for the CEO, files to prepare or hand over, and the students who left.
export default function WithdrawalsSummary() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    let alive = true;
    callW('withdrawalList').then((r) => { if (alive) { setData(r); setNow(Date.now()); } }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!data) return null;
  const req = data.requests || [];
  const n = (s) => req.filter((r) => r.status === s).length;
  const late = req.filter((r) => (r.status === 'NEW' && !r.contacts.length && now - r.createdAt > 24 * 3600e3) || (r.status === 'THINKING' && r.decision?.followUpAt < now)).length;
  const go = (q) => `/platform/withdrawals${q ? `?${q}` : ''}`;
  return (
    <div>
      <h2 className="text-sm font-bold text-slate-400 uppercase tracking-wide mb-3 flex items-center gap-1.5"><FileMinus2 className="w-4 h-4" />{t('withdrawals.title')}</h2>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <StatCard title={t('withdrawals.tiles.active')} value={String(req.filter((r) => W_ACTIVE.includes(r.status)).length)} sub={t('withdrawals.home.newSub', { n: n('NEW') })} icon={FileMinus2} gradient="from-sky-500 to-blue-600" to={go()} />
        <StatCard title={t('withdrawals.tiles.late')} value={String(late)} sub={t('withdrawals.home.lateSub')} icon={AlertTriangle} gradient={late ? 'from-red-500 to-rose-600' : 'from-slate-400 to-slate-500'} to={go()} />
        <StatCard title={t('withdrawals.tiles.exec')} value={String(n('EXEC'))} icon={Crown} gradient="from-violet-500 to-purple-600" to={go('status=EXEC')} />
        <StatCard title={t('withdrawals.tiles.approved')} value={String(n('APPROVED'))} icon={FolderOpen} gradient="from-indigo-500 to-blue-700" to={go('status=APPROVED')} />
        <StatCard title={t('withdrawals.tiles.ready')} value={String(n('READY'))} icon={PackageCheck} gradient="from-teal-500 to-emerald-600" to={go('status=READY')} />
        <StatCard title={t('withdrawals.tiles.withdrawn')} value={String((data.withdrawn || []).length)} sub={t('withdrawals.home.retainedSub', { n: n('RETAINED') })} icon={LogOut} gradient="from-slate-500 to-slate-700" to={go('tab=WITHDRAWN')} />
      </div>
    </div>
  );
}
