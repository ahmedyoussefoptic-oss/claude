import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { format } from 'date-fns';
import { FileMinus2, Loader2, Search, Link2, Copy, Check, QrCode, AlertTriangle, PauseCircle, Crown, FolderOpen, PackageCheck, UserCheck, LogOut, Inbox, FileDown, RefreshCw } from 'lucide-react';
import { useBranches } from '../../hooks/useOrgData';
import { Tile, Pill, btn } from '../../components/platform/ui';
import PageHero from '../../components/common/PageHero';
import PhoneLink from '../../components/common/PhoneLink';
import WithdrawalDetails from '../../components/withdrawals/WithdrawalDetails';
import { callW, withdrawLink, W_STATUSES, W_STATUS_STYLE, W_ACTIVE } from '../../config/withdrawals';
import { W_REASON_AR } from '../../utils/withdrawalForm';
import { exportXlsx } from '../../utils/exportXlsx';

const dt = (ms) => (ms ? format(ms, 'yyyy-MM-dd HH:mm') : '');
const d = (ms) => (ms ? format(ms, 'yyyy-MM-dd') : '');
const toSheet = (objs, name) => (objs.length ? exportXlsx(`${name}.xlsx`, name.slice(0, 30), Object.keys(objs[0]), objs.map((o) => Object.values(o))) : null);

// «طلبات السحب»: the parents' requests to withdraw a student, who follows each
// one and what is next, and the students who left (الطلاب المنسحبون).
export default function Withdrawals() {
  const { t } = useTranslation();
  const branches = useBranches();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  // The home page's cards open a status or the withdrawn students.
  const [tab, setTab] = useState(() => (searchParams.get('tab') === 'WITHDRAWN' ? 'WITHDRAWN' : 'ACTIVE')); // ACTIVE | ALL | WITHDRAWN
  const [status, setStatus] = useState(() => searchParams.get('status') || '');
  const [branch, setBranch] = useState('');
  const [term, setTerm] = useState('');
  const [copied, setCopied] = useState(false);
  const openId = searchParams.get('openId');

  const load = useCallback(() => {
    setError(null);
    callW('withdrawalList').then(setData).catch((err) => setError(err.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  const requests = useMemo(() => data?.requests || [], [data]);
  const now = Date.now();
  const nextOf = (r) => {
    if (r.status === 'NEW') return r.meeting?.at && !r.meeting.done ? ['meeting', r.meeting.at] : r.contacts.length ? ['decide'] : ['contact'];
    if (r.status === 'THINKING') return ['followUp', r.decision?.followUpAt];
    if (r.status === 'EXEC') return ['exec'];
    if (r.status === 'APPROVED') return ['prepare'];
    if (r.status === 'READY') return ['handover'];
    return null;
  };
  const late = (r) => (r.status === 'NEW' && !r.contacts.length && now - r.createdAt > 24 * 3600e3) || (r.status === 'THINKING' && r.decision?.followUpAt < now);
  const filtered = useMemo(() => requests.filter((r) => {
    if (tab === 'ACTIVE' && !W_ACTIVE.includes(r.status)) return false;
    if (status && r.status !== status) return false;
    if (branch && r.student.branch !== branch) return false;
    const q = term.trim();
    if (q && !`${r.code} ${r.student.name} ${r.student.id} ${r.parent.name} ${r.parent.phone}`.includes(q)) return false;
    return true;
  }), [requests, tab, status, branch, term]);
  const withdrawn = useMemo(() => (data?.withdrawn || []).filter((x) => (!branch || x.branch === branch) && (!term.trim() || `${x.name} ${x.studentId} ${x.code}`.includes(term.trim()))), [data, branch, term]);

  const count = (s) => requests.filter((r) => r.status === s).length;
  const yearStart = new Date(new Date().getMonth() >= 7 ? new Date().getFullYear() : new Date().getFullYear() - 1, 7, 1).getTime();
  const decided = requests.filter((r) => ['HANDED', 'RETAINED', 'APPROVED', 'READY'].includes(r.status) && r.createdAt >= yearStart);
  const retained = decided.filter((r) => r.status === 'RETAINED').length;
  const selected = requests.find((r) => r.id === openId);
  const setOpen = (id) => setSearchParams(id ? { openId: id } : {});
  const onDeleted = () => load();
  const onChanged = (r) => setData((x) => ({ ...x, requests: x.requests.map((y) => (y.id === r.id ? r : y)) }));

  const copy = async () => { try { await navigator.clipboard.writeText(withdrawLink()); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } };
  const qr = async () => {
    const a = document.createElement('a');
    a.href = await QRCode.toDataURL(withdrawLink(), { width: 600, margin: 1 });
    a.download = 'withdraw-qr.png';
    a.click();
  };
  const exportExcel = () => (tab === 'WITHDRAWN'
    ? toSheet(withdrawn.map((x) => ({ [t('withdrawals.col.student')]: x.name, ID: x.studentId, [t('withdrawals.col.grade')]: [x.gradeName, x.className].filter(Boolean).join(' / '), [t('common.branch')]: branches.find((b) => b.id === x.branch)?.name || x.branch, [t('withdrawals.col.date')]: d(x.withdrawnAt), [t('withdrawals.reasons')]: (x.reasons || []).map((k) => W_REASON_AR[k]).join('، '), [t('withdraw.destination')]: x.destination || '', [t('withdraw.newSchool')]: x.newSchool, [t('withdrawals.inquiry.prevSchool')]: x.prevSchool || '', [t('withdrawals.inquiry.joinYear')]: x.joinYear || '', [t('withdrawals.col.code')]: x.code, [t('withdrawals.handedTo')]: x.receiverName })), t('withdrawals.withdrawnTab'))
    : toSheet(filtered.map((r) => ({ [t('withdrawals.col.code')]: r.code, [t('withdrawals.col.student')]: r.student.name, ID: r.student.id, [t('withdrawals.col.grade')]: [r.student.gradeName, r.student.className].filter(Boolean).join(' / '), [t('common.branch')]: r.branchName, [t('withdrawals.parent')]: r.parent.name, [t('withdraw.phone')]: r.parent.phone, [t('withdrawals.reasons')]: (r.reasons || []).map((k) => W_REASON_AR[k]).join('، '), [t('withdraw.destination')]: r.destination || '', [t('withdraw.newSchool')]: r.newSchool, [t('withdrawals.inquiry.prevSchool')]: r.inquiry?.prevSchool || '', [t('withdrawals.inquiry.joinYear')]: r.inquiry?.joinYear || '', [t('withdrawals.col.status')]: t(`withdrawals.status.${r.status}`), [t('withdrawals.assigned')]: r.assignedToNames.join('، '), [t('withdrawals.col.contacts')]: r.contacts.map((c) => `${dt(c.at)} ${c.byName}: ${c.result}`).join(' | '), [t('withdrawals.decisionLabel')]: r.decision ? t(`withdrawals.decisions.${r.decision.type}`) : '', [t('withdrawals.col.date')]: dt(r.createdAt) })), t('withdrawals.title')));

  const th = 'px-3 py-2 text-start font-medium whitespace-nowrap';
  return (
    <div className="max-w-[1400px] mx-auto space-y-6">
      <PageHero
        icon={FileMinus2}
        title={t('withdrawals.title')}
        subtitle={t('withdrawals.subtitle')}
        facts={[{ label: t('withdrawals.tiles.active'), value: requests.filter((r) => W_ACTIVE.includes(r.status)).length }, { label: t('withdrawals.tiles.late'), value: requests.filter(late).length, tone: 'red' }]}
        actions={(
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className={btn.ghost}>{copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}{t('withdrawals.copyLink')}</button>
            <button type="button" onClick={qr} className={btn.ghost}><QrCode className="w-4 h-4" />{t('withdrawals.qr')}</button>
            <a href={withdrawLink()} target="_blank" rel="noreferrer" className={btn.ghost}><Link2 className="w-4 h-4" />{t('withdrawals.openLink')}</a>
          </div>
        )}
      />

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <Tile label={t('withdrawals.tiles.new')} value={count('NEW')} icon={Inbox} tone="text-sky-700" onClick={() => { setTab('ACTIVE'); setStatus('NEW'); }} active={status === 'NEW'} />
        <Tile label={t('withdrawals.tiles.late')} value={requests.filter(late).length} icon={AlertTriangle} tone="text-rose-600" />
        <Tile label={t('withdrawals.tiles.thinking')} value={count('THINKING')} icon={PauseCircle} tone="text-amber-600" onClick={() => { setTab('ACTIVE'); setStatus('THINKING'); }} active={status === 'THINKING'} />
        <Tile label={t('withdrawals.tiles.exec')} value={count('EXEC')} icon={Crown} tone="text-violet-700" onClick={() => { setTab('ACTIVE'); setStatus('EXEC'); }} active={status === 'EXEC'} />
        <Tile label={t('withdrawals.tiles.approved')} value={count('APPROVED')} icon={FolderOpen} tone="text-indigo-700" onClick={() => { setTab('ACTIVE'); setStatus('APPROVED'); }} active={status === 'APPROVED'} />
        <Tile label={t('withdrawals.tiles.ready')} value={count('READY')} icon={PackageCheck} tone="text-teal-700" onClick={() => { setTab('ACTIVE'); setStatus('READY'); }} active={status === 'READY'} />
        <Tile label={t('withdrawals.tiles.retained')} value={retained} sub={decided.length ? t('withdrawals.tiles.retainedSub', { pct: Math.round((100 * retained) / decided.length) }) : undefined} icon={UserCheck} tone="text-emerald-700" />
        <Tile label={t('withdrawals.tiles.withdrawn')} value={(data?.withdrawn || []).length} icon={LogOut} tone="text-slate-700" onClick={() => { setTab('WITHDRAWN'); setStatus(''); }} active={tab === 'WITHDRAWN'} />
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-2">
          <div className="flex bg-slate-100 rounded-xl p-1">
            {['ACTIVE', 'ALL', 'WITHDRAWN'].map((k) => <button key={k} type="button" onClick={() => { setTab(k); setStatus(''); }} className={`px-3 py-1.5 rounded-lg text-sm ${tab === k ? 'bg-white shadow-sm text-primary font-medium' : 'text-slate-600'}`}>{t(`withdrawals.tabs.${k}`)}</button>)}
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-2.5" />
            <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('withdrawals.search')} className="pr-8 pl-3 py-1.5 border border-slate-200 rounded-lg text-sm w-56" />
          </div>
          {branches.length > 1 && <select value={branch} onChange={(e) => setBranch(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white"><option value="">{t('common.allBranches')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
          {tab !== 'WITHDRAWN' && <select value={status} onChange={(e) => setStatus(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white"><option value="">{t('withdrawals.allStatuses')}</option>{W_STATUSES.filter((s) => tab === 'ALL' || W_ACTIVE.includes(s)).map((s) => <option key={s} value={s}>{t(`withdrawals.status.${s}`)}</option>)}</select>}
          <div className="ms-auto flex gap-2">
            <button type="button" onClick={load} className={btn.ghost}><RefreshCw className="w-4 h-4" /></button>
            <button type="button" onClick={exportExcel} className={btn.ghost}><FileDown className="w-4 h-4" />Excel</button>
          </div>
        </div>

        {error ? <p className="p-6 text-sm text-red-600">{error}</p> : !data ? <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div> : tab === 'WITHDRAWN' ? (
          withdrawn.length === 0 ? <p className="py-16 text-center text-sm text-slate-400">{t('withdrawals.noWithdrawn')}</p> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs"><tr>{[t('withdrawals.col.student'), t('withdrawals.col.grade'), t('common.branch'), t('withdrawals.col.date'), t('withdrawals.reasons'), t('withdraw.newSchool'), t('withdrawals.handedTo'), t('withdrawals.col.code')].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">{withdrawn.map((x) => (
                <tr key={x.studentId} onClick={() => x.requestId && setOpen(x.requestId)} className="cursor-pointer hover:bg-slate-50">
                  <td className="px-3 py-2"><p className="font-medium text-slate-900">{x.name}</p><p className="text-xs text-slate-400" dir="ltr">{x.studentId}</p></td>
                  <td className="px-3 py-2 text-slate-600" dir="ltr">{[x.gradeName, x.className].filter(Boolean).join(' / ')}</td>
                  <td className="px-3 py-2 text-slate-600">{branches.find((b) => b.id === x.branch)?.name || x.branch}</td>
                  <td className="px-3 py-2 text-slate-600" dir="ltr">{d(x.withdrawnAt)}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{(x.reasons || []).map((k) => W_REASON_AR[k]).join('، ')}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{x.newSchool || '—'}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{x.receiverName}</td>
                  <td className="px-3 py-2 text-xs font-mono text-slate-500" dir="ltr">{x.code}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )
        ) : filtered.length === 0 ? <p className="py-16 text-center text-sm text-slate-400">{t('withdrawals.empty')}</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs"><tr>{[t('withdrawals.col.code'), t('withdrawals.col.student'), t('common.branch'), t('withdrawals.parent'), t('withdrawals.reasons'), t('withdrawals.col.status'), t('withdrawals.col.next'), t('withdrawals.assigned'), t('withdrawals.col.date')].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">{filtered.map((r) => {
              const nx = nextOf(r);
              return (
                <tr key={r.id} onClick={() => setOpen(r.id)} className={`cursor-pointer hover:bg-slate-50 ${late(r) ? 'bg-rose-50/40' : ''}`}>
                  <td className="px-3 py-2 font-mono text-xs text-slate-500" dir="ltr">{r.code}</td>
                  <td className="px-3 py-2"><p className="font-medium text-slate-900">{r.student.name}</p><p className="text-xs text-slate-400" dir="ltr">{[r.student.gradeName, r.student.className].filter(Boolean).join(' / ')}</p></td>
                  <td className="px-3 py-2 text-slate-600">{r.branchName}</td>
                  <td className="px-3 py-2"><p className="text-slate-800">{r.parent.name}</p><PhoneLink phone={r.parent.phone} className="text-xs text-slate-500" /></td>
                  <td className="px-3 py-2 text-xs text-slate-600 max-w-48">{(r.reasons || []).map((k) => W_REASON_AR[k]).join('، ')}{r.destination && <span className="block text-slate-500">{t('withdraw.destination')}: {r.destination}</span>}</td>
                  <td className="px-3 py-2"><Pill className={W_STATUS_STYLE[r.status]}>{t(`withdrawals.status.${r.status}`)}</Pill></td>
                  <td className={`px-3 py-2 text-xs ${late(r) ? 'text-rose-600 font-medium' : 'text-slate-600'}`}>{nx ? <>{t(`withdrawals.next.${nx[0]}`)}{nx[1] ? <> <span dir="ltr">{dt(nx[1])}</span></> : ''}</> : '—'}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{r.assignedToNames.join('، ') || '—'}</td>
                  <td className="px-3 py-2 text-xs text-slate-500" dir="ltr">{dt(r.createdAt)}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </div>

      {selected && <WithdrawalDetails request={selected} all={requests} onClose={() => setOpen(null)} onChanged={onChanged} onDeleted={onDeleted} />}
    </div>
  );
}
