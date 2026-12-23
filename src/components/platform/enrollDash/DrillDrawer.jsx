import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { X, Search, ExternalLink } from 'lucide-react';
import PhoneLink from '../../common/PhoneLink';
import { STAGE_COLORS } from '../../../config/platform';
import { headOf, studentsIn } from '../../../utils/leadCounts';
import { tsMs, missingDocs } from '../leadUtils';
import { SERIOUS_STYLE, factorText } from '../../../utils/leadSerious';
import { W_REASON_AR } from '../../../utils/withdrawalForm';

const day = (ms) => (ms ? new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }) : '—');
const stud = (l) => (l.students || []).map((s) => [s.name, s.grade].filter(Boolean).join(' ')).filter(Boolean).join('، ');

// The records behind a figure of «متابعة التسجيلات», in a side panel so the page
// (filters, tab, scroll) stays where it was. kind: 'leads' | 'visits' | 'withdrawals'.
// `why` (leads): { [leadId]: text } — why the file is in this list.
export default function DrillDrawer({ drill, branchName, onClose, kidsOf = null, seriousOf = null }) {
  const { t } = useTranslation();
  const [term, setTerm] = useState('');
  const { title, hint, kind = 'leads', rows = [], why = {} } = drill;
  const q = term.trim().toLowerCase();
  const text = (r) => (kind === 'leads' ? `${r.code} ${r.parentName} ${r.phone} ${stud(r)} ${r.assignedToName || ''}` : kind === 'visits' ? `${r.parent} ${r.students} ${r.phone}` : `${r.code} ${r.student?.name || ''} ${r.parent?.name || ''}`).toLowerCase();
  const shown = useMemo(() => (q ? rows.filter((r) => text(r).includes(q)) : rows), [rows, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const head = kind === 'leads' ? headOf(shown) : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/30" onClick={onClose}>
      <aside className="absolute inset-y-0 end-0 w-full max-w-xl bg-white shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <header className="p-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-bold text-slate-900 leading-snug">{title}</h3>
            {hint && <p className="text-xs text-slate-400 mt-1 leading-relaxed">{hint}</p>}
            <p className="text-xs text-slate-600 mt-2 font-medium">
              {kind === 'leads' ? t('headcount.pair', head) : t('enrollDash.drill.count', { n: shown.length })}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 shrink-0" aria-label={t('common.close')}><X className="w-5 h-5 text-slate-500" /></button>
        </header>
        <div className="px-4 py-2.5 border-b border-slate-100 relative">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 end-7" />
          <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t('enrollDash.drill.search')} className="w-full ps-3 pe-8 py-1.5 border border-slate-200 rounded-lg text-sm" />
        </div>
        <div className="flex-1 overflow-y-auto">
          {!shown.length ? <p className="text-sm text-slate-400 text-center py-12">{t('enrollDash.drill.none')}</p> : (
            <ul className="divide-y divide-slate-100">
              {shown.slice(0, 300).map((r) => (
                <li key={r.id} className="px-4 py-3 text-sm">
                  {kind === 'leads' && <LeadRow l={r} why={why[r.id]} branchName={branchName} t={t} kids={kidsOf ? kidsOf(r) : studentsIn(r)} serious={seriousOf ? seriousOf(r) : null} />}
                  {kind === 'visits' && <VisitRow v={r} branchName={branchName} t={t} />}
                  {kind === 'withdrawals' && <WithdrawalRow w={r} branchName={branchName} t={t} />}
                </li>
              ))}
            </ul>
          )}
          {shown.length > 300 && <p className="text-xs text-slate-400 text-center py-3">{t('enrollDash.drill.capped', { n: 300, total: shown.length })}</p>}
        </div>
      </aside>
    </div>
  );
}

function LeadRow({ l, why, branchName, t, kids, serious }) {
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium text-slate-900 flex flex-wrap items-center gap-x-2">
          {l.parentName}
          <span className="text-[11px] font-mono font-normal text-slate-400" dir="ltr">{l.code}</span>
          {kids > 1 && <span className="px-1.5 py-0.5 rounded-md bg-violet-50 text-violet-700 text-[10px] font-medium" title={t('platform.leads.sibling.kidsHint')}>{t('platform.leads.sibling.kids', { count: kids })}</span>}
        </p>
        <p className="text-slate-600">{stud(l) || '—'}</p>
        <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5"><i className={`w-2 h-2 rounded-full ${STAGE_COLORS[l.stage] || 'bg-slate-300'}`} />{t(`platform.leads.stages.${l.stage}`)}{l.sideStatus ? ` · ${t(`platform.leads.side.${l.sideStatus}`)}` : ''}</span>
          <span>{branchName(l.branch)}</span>
          <span>{t(`platform.leads.sources.${l.source}`, l.source || '')}</span>
          <span>{l.assignedToName || t('enrollDash.drill.unassigned')}</span>
          {l.nextFollowUp && tsMs(l.nextFollowUp) > 0 && <span dir="ltr">{day(tsMs(l.nextFollowUp))}</span>}
        </p>
        {why && <p className="text-xs text-rose-600">{why}</p>}
        {serious && (
          <p className="text-xs flex flex-wrap items-center gap-1.5">
            <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-medium ${SERIOUS_STYLE[serious.level].pill}`}>{t(`enrollDash.serious.level.${serious.level}`)}{serious.factors.length ? ` · ${serious.score > 0 ? '+' : ''}${serious.score}` : ''}</span>
            {serious.factors.length > 0 && <span className="text-slate-500">{serious.factors.map((x) => factorText(t, x)).join(' — ')}</span>}
          </p>
        )}
        {l.stage === 'ENROLLED' && (missingDocs(l).length
          ? <p className="text-xs rounded-lg bg-amber-50 border border-amber-200 text-amber-900 px-2 py-1"><span className="font-medium">{t('platform.leads.docsMissing')}: </span>{missingDocs(l).map((k) => t(`platform.leads.docs.${k}`)).join('، ')}</p>
          : <p className="text-xs text-emerald-700">{t('platform.leads.docsComplete')}</p>)}
        {l.sideStatus && (
          <p className="text-xs rounded-lg bg-rose-50 border border-rose-100 text-rose-700 px-2 py-1">
            <span className="font-medium">{t(l.sideStatus === 'LOST' ? 'enrollDash.drill.lostReason' : 'enrollDash.drill.sideReason', { status: t(`platform.leads.side.${l.sideStatus}`, l.sideStatus) })}: </span>
            {l.sideReason ? (l.sideStatus === 'LOST' ? t(`platform.leads.loss.${l.sideReason}`, l.sideReason) : l.sideReason) : t('enrollDash.lost.noReason')}
          </p>
        )}
        <PhoneLink phone={l.phone} className="text-xs text-slate-500" />
      </div>
      <Link to={`/platform/leads?openId=${l.id}`} target="_blank" className="shrink-0 text-xs text-primary hover:underline flex items-center gap-1"><ExternalLink className="w-3.5 h-3.5" />{t('enrollDash.ratings.openFile')}</Link>
    </div>
  );
}

function VisitRow({ v, branchName, t }) {
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium text-slate-900">{v.parent || '—'} {v.students ? <span className="text-slate-500 font-normal">— {v.students}</span> : null}</p>
        <p className="text-xs text-slate-500 flex flex-wrap gap-x-3"><span dir="ltr">{day(v.at)}</span><span>{branchName(v.branch)}</span><span className="font-medium text-slate-700">{t(`enrollDash.visits.state.${v.state}`)}</span>
          {v.state === 'RATED' && <span dir="ltr">{v.avg} ★</span>}{v.intent ? <span>{t(`enrollDash.ratings.intents.${v.intent}`)}</span> : null}</p>
        {v.comment && <p className="text-xs text-slate-600">{v.comment}</p>}
        <PhoneLink phone={v.phone} className="text-xs text-slate-500" />
      </div>
      {v.leadId && <Link to={`/platform/leads?openId=${v.leadId}`} target="_blank" className="shrink-0 text-xs text-primary hover:underline flex items-center gap-1"><ExternalLink className="w-3.5 h-3.5" />{t('enrollDash.ratings.openFile')}</Link>}
    </div>
  );
}

function WithdrawalRow({ w, branchName, t }) {
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium text-slate-900">{w.student?.name || '—'} <span className="text-[11px] font-mono font-normal text-slate-400" dir="ltr">{w.code}</span></p>
        <p className="text-xs text-slate-500 flex flex-wrap gap-x-3"><span>{t(`withdrawals.status.${w.status}`)}</span><span>{w.branchName || branchName(w.student?.branch)}</span><span dir="ltr">{day(w.createdAt)}</span></p>
        <div className="text-xs rounded-lg bg-amber-50 border border-amber-100 text-amber-900 px-2 py-1.5 space-y-0.5">
          <p><span className="font-medium">{t('enrollDash.drill.wReason')}: </span>{(w.reasons || []).length ? w.reasons.map((k) => W_REASON_AR[k] || k).join('، ') : t('enrollDash.lost.noReason')}</p>
          {w.reasonNote && <p className="text-amber-800">{w.reasonNote}</p>}
          {w.destination && <p><span className="font-medium">{t('withdraw.destination')}: </span>{w.destination}</p>}
          {w.newSchool && <p><span className="font-medium">{t('enrollDash.drill.wNewSchool')}: </span>{w.newSchool}</p>}
          {w.inquiry && <p><span className="font-medium">{t('withdrawals.inquiry.prevSchool')}: </span>{w.inquiry.prevSchool} · <span className="font-medium">{t('withdrawals.inquiry.joinYear')}: </span><span dir="ltr">{w.inquiry.joinYear}</span></p>}
        </div>
        <PhoneLink phone={w.registeredPhone} className="text-xs text-slate-500" />
      </div>
      <Link to={`/platform/withdrawals?status=${w.status}`} target="_blank" className="shrink-0 text-xs text-primary hover:underline flex items-center gap-1"><ExternalLink className="w-3.5 h-3.5" />{t('enrollDash.drill.openList')}</Link>
    </div>
  );
}
