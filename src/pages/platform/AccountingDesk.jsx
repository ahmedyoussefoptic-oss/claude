import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { format } from 'date-fns';
import { Calculator, Loader2, RefreshCw, Hash, Clock, UserCheck, CheckCircle2, BadgeCheck, Search, X } from 'lucide-react';
import { functions } from '../../config/firebase';
import { useBranches } from '../../hooks/useOrgData';
import { branchLabel } from '../../config/platform';
import { Tile, Pill, btn, inputCls } from '../../components/platform/ui';
import PageHero from '../../components/common/PageHero';
import PhoneLink from '../../components/common/PhoneLink';
import AccountingForm from '../../components/visits/AccountingForm';

const time = (ms) => (ms ? `⁦${format(new Date(ms), 'h:mm a')}⁩` : '');

// المحاسبة — the new customers who want to meet the accounting and finance desk
// (functions/visitFlow.js accountingDesk). The accountant sees the family waiting,
// records why they came (fees inquiry, exam fee, seat booking, partial or full payment)
// and whether they registered; «تم التسجيل» moves the file to «تم التسجيل» at once.
export default function AccountingDesk() {
  const { t } = useTranslation();
  const branches = useBranches();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState('');
  const [busy, setBusy] = useState(false);
  // Search: a day (asked from the server), the branch, the student / parent, the accountant.
  const [day, setDay] = useState('');
  const [branchF, setBranchF] = useState('');
  const [q, setQ] = useState('');
  const [staffF, setStaffF] = useState('');
  const branchName = (id) => branchLabel(id, branches.find((b) => b.id === id)?.name);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const { data } = await httpsCallable(functions, 'accountingDesk')(day ? { day } : {});
      setRows(data.rows);
      setError(null);
    } catch (err) {
      setError(err.message);
      setRows((r) => r || []);
    } finally {
      setBusy(false);
    }
  }, [day]);
  useEffect(() => {
    load();
    const id = setInterval(load, 30000);
    return () => clearInterval(id);
  }, [load]);

  const staffOf = (r) => r.acc?.doneByName || r.acc?.userName || '';
  const staffNames = [...new Set((rows || []).map(staffOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const needle = q.trim().toLowerCase();
  const shown = (rows || []).filter((r) => (!branchF || r.branch === branchF) && (!staffF || staffOf(r) === staffF || r.acc?.userName === staffF)
    && (!needle || `${r.students} ${r.parent}`.toLowerCase().includes(needle) || (r.phone || '').includes(needle)));
  const filtering = Boolean(day || branchF || staffF || needle);
  const waiting = shown.filter((r) => !r.acc?.doneAt);
  const done = shown.filter((r) => r.acc?.doneAt);
  const today = format(new Date(), 'yyyy-MM-dd');
  const doneToday = done.filter((r) => format(new Date(r.acc.doneAt), 'yyyy-MM-dd') === today);
  const registeredToday = doneToday.filter((r) => r.acc.result === 'REGISTERED');

  const card = (r) => {
    const isOpen = open === r.id;
    return (
      <li key={r.id} className={`p-4 space-y-2 border-s-4 ${r.acc?.doneAt ? 'border-emerald-400' : 'border-amber-500 bg-amber-50/30'}`}>
        <div className="flex flex-wrap items-start gap-3">
          {r.queueNo && <span className="w-12 h-12 rounded-xl bg-rose-600 text-white flex flex-col items-center justify-center shrink-0 shadow"><Hash className="w-3 h-3 opacity-80" /><b className="text-lg leading-none">{r.queueNo}</b></span>}
          <div className="flex-1 min-w-0 space-y-0.5">
            <p className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
              {r.parent}
              {r.mine && <Pill className="bg-amber-100 text-amber-800 border-amber-200"><UserCheck className="w-3 h-3 ml-1" />{t('accounting.forYou')}</Pill>}
              {r.phone && <PhoneLink phone={r.phone} className="text-sm font-normal text-slate-500" />}
            </p>
            <p className="text-sm text-slate-600">{r.students || '—'} · {branchName(r.branch)}</p>
            <p className="text-xs text-slate-500 flex flex-wrap gap-x-3">
              {r.arrivedAt && <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{t('accounting.arrivedAt', { time: time(r.arrivedAt) })}</span>}
              {r.acc?.userName && <span>{t('accounting.officer')}: {r.acc.userName}</span>}
            </p>
            {r.acc?.doneAt && (
              <p className="text-sm pt-1 flex flex-wrap items-center gap-1.5">
                <Pill className="bg-amber-50 text-amber-800 border-amber-200">{t(`accounting.payReasons.${r.acc.payReason}`)}</Pill>
                {r.acc.exceptionNote && <span className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5">{r.acc.exceptionNote}</span>}
                <Pill className={r.acc.result === 'REGISTERED' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-100 text-slate-600 border-slate-200'}>{r.acc.result === 'REGISTERED' && <BadgeCheck className="w-3 h-3 ml-1" />}{t(`accounting.results.${r.acc.result}`)}</Pill>
                <span className="text-xs text-slate-500">{r.acc.doneByName} · {time(r.acc.doneAt)}</span>
              </p>
            )}
            {r.acc?.comment && <p className="text-xs text-slate-600">{r.acc.comment}</p>}
          </div>
          <button type="button" onClick={() => setOpen(isOpen ? '' : r.id)} className={r.acc?.doneAt ? btn.ghost : btn.primary}>{r.acc?.doneAt ? t('accounting.edit') : t('accounting.record')}</button>
        </div>
        {isOpen && <AccountingForm visitId={r.id} acc={r.acc} onSaved={() => { setOpen(''); load(); }} />}
      </li>
    );
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <PageHero
        icon={Calculator}
        title={t('accounting.title')}
        subtitle={t('accounting.subtitle')}
        facts={[{ label: t('accounting.waiting'), value: waiting.length, tone: 'amber' }, { label: t('accounting.doneToday'), value: doneToday.length }, { label: t('accounting.registeredToday'), value: registeredToday.length }]}
        actions={<button onClick={load} disabled={busy} className={btn.ghost}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}{t('common.refresh', 'تحديث')}</button>}
      />
      <div className="grid grid-cols-3 gap-3">
        <Tile label={t('accounting.waiting')} value={waiting.length} icon={Clock} tone="text-amber-600" />
        <Tile label={t('accounting.doneToday')} value={doneToday.length} icon={CheckCircle2} tone="text-sky-700" />
        <Tile label={t('accounting.registeredToday')} value={registeredToday.length} icon={BadgeCheck} tone="text-emerald-700" />
      </div>
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end">
        <label className="block text-xs text-slate-500">{t('accounting.search.day')}<input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} className={`${inputCls} mt-1`} /></label>
        <label className="block text-xs text-slate-500">{t('accounting.search.branch')}
          <select value={branchF} onChange={(e) => setBranchF(e.target.value)} className={`${inputCls} mt-1`}><option value="">{t('accounting.search.all')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{branchName(b.id)}</option>)}</select>
        </label>
        <label className="block text-xs text-slate-500">{t('accounting.search.staff')}
          <select value={staffF} onChange={(e) => setStaffF(e.target.value)} className={`${inputCls} mt-1`}><option value="">{t('accounting.search.all')}</option>{staffNames.map((n) => <option key={n} value={n}>{n}</option>)}</select>
        </label>
        <label className="block text-xs text-slate-500 lg:col-span-2">{t('accounting.search.student')}
          <span className="relative block mt-1"><Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('accounting.search.studentPh')} className={`${inputCls} ps-9`} /></span>
        </label>
        {filtering && <button type="button" onClick={() => { setDay(''); setBranchF(''); setStaffF(''); setQ(''); }} className="sm:col-span-2 lg:col-span-5 justify-self-start text-xs text-primary inline-flex items-center gap-1"><X className="w-3.5 h-3.5" />{t('accounting.search.clear')}</button>}
      </div>
      {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl p-3">{error}</p>}
      {!rows ? <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div> : (
        <>
          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <h2 className="px-4 py-3 font-bold text-slate-800 border-b border-slate-100 flex items-center gap-2"><Clock className="w-4 h-4 text-amber-600" />{t('accounting.waiting')} ({waiting.length})</h2>
            {waiting.length === 0 ? <p className="py-10 text-center text-sm text-slate-400">{t('accounting.emptyWaiting')}</p> : <ul className="divide-y divide-slate-100">{waiting.map(card)}</ul>}
          </section>
          <section className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            <h2 className="px-4 py-3 font-bold text-slate-800 border-b border-slate-100 flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" />{t('accounting.done')} ({done.length})</h2>
            {done.length === 0 ? <p className="py-10 text-center text-sm text-slate-400">{t('accounting.emptyDone')}</p> : <ul className="divide-y divide-slate-100">{done.map(card)}</ul>}
          </section>
        </>
      )}
    </div>
  );
}
