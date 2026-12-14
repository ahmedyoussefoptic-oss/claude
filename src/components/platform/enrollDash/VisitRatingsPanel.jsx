import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, Loader2, AlertTriangle, MessageSquareQuote, Building2, TrendingUp, ShieldAlert } from 'lucide-react';
import { Panel, Collapse, Stat, Ring, Donut, Bars, Stars, Info, num, pct } from './widgets';
import PhoneLink from '../../common/PhoneLink';

const INTENT_HEX = { YES: '#10b981', THINKING: '#f59e0b', NO: '#f43f5e', NONE: '#cbd5e1' };
const DIST_HEX = { 5: '#10b981', 4: '#34d399', 3: '#fbbf24', 2: '#fb923c', 1: '#f43f5e' };
const when = (ms) => (ms ? new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '');

// «تقييم أولياء الأمور بعد الزيارة»: the rating the parents gave through the link sent when a visit finished.
const STATE_STYLE = { RATED: 'bg-emerald-50 text-emerald-700', NO_REPLY: 'bg-amber-50 text-amber-700', NOT_SENT: 'bg-rose-50 text-rose-700', NO_FLOW: 'bg-slate-100 text-slate-500' };
const INTENT_STYLE = { YES: 'text-emerald-700', THINKING: 'text-amber-700', NO: 'text-rose-600' };

// Every visit that took place: who rated and what they intend, and who did not (and why not).
function AllVisits({ s, branchName, t }) {
  const [state, setState] = useState('ALL');
  const [intent, setIntent] = useState('');
  const [limit, setLimit] = useState(40);
  const rows = s.list.filter((x) => (state === 'ALL' || x.state === state) && (!intent || (intent === 'NONE' ? x.state === 'RATED' && !x.intent : x.intent === intent)));
  const count = (k) => (k === 'ALL' ? s.list.length : s.list.filter((x) => x.state === k).length);
  const chip = (active, on, label, n) => <button key={label} type="button" onClick={on} className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap ${active ? 'bg-slate-900 text-white font-medium' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{label} <span className="tabular-nums opacity-70">{n}</span></button>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {['ALL', 'RATED', 'NO_REPLY', 'NOT_SENT', 'NO_FLOW'].map((k) => chip(state === k, () => { setState(k); setLimit(40); }, t(`enrollDash.visits.filter.${k}`), count(k)))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-slate-400">{t('enrollDash.ratings.intent')}:</span>
        {chip(!intent, () => setIntent(''), t('enrollDash.visits.filter.ALL'), s.answered)}
        {['YES', 'THINKING', 'NO', 'NONE'].map((k) => chip(intent === k, () => { setIntent(k); setState('RATED'); setLimit(40); }, t(`enrollDash.ratings.intents.${k}`), s.intents[k]))}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-100">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500"><tr>{['date', 'branch', 'family', 'state', 'rating', 'intent', 'comment'].map((h) => <th key={h} className="px-3 py-2 text-start font-medium whitespace-nowrap">{t(`enrollDash.visits.col.${h}`)}</th>)}<th /></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.slice(0, limit).map((x) => (
              <tr key={x.id} className="align-top">
                <td className="px-3 py-2 tabular-nums text-xs text-slate-600 whitespace-nowrap" dir="ltr">{when(x.at)}</td>
                <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{branchName(x.branch)}</td>
                <td className="px-3 py-2"><p className="text-slate-900">{x.parent || '—'}</p><p className="text-xs text-slate-500">{x.students}</p>{x.state !== 'RATED' && x.phone && <PhoneLink phone={x.phone} className="text-xs text-slate-500" />}</td>
                <td className="px-3 py-2 whitespace-nowrap"><span className={`px-2 py-0.5 rounded-lg text-xs font-medium ${STATE_STYLE[x.state]}`}>{t(`enrollDash.visits.state.${x.state}`)}</span></td>
                <td className="px-3 py-2 tabular-nums" dir="ltr">{x.state === 'RATED' ? <span className="font-bold">{x.avg} ★</span> : '—'}</td>
                <td className={`px-3 py-2 whitespace-nowrap ${INTENT_STYLE[x.intent] || 'text-slate-400'}`}>{x.state === 'RATED' ? t(`enrollDash.ratings.intents.${x.intent || 'NONE'}`) : '—'}</td>
                <td className="px-3 py-2 text-xs text-slate-600 max-w-[260px]">{x.comment || ''}</td>
                <td className="px-3 py-2">{x.leadId && <Link to={`/platform/leads?openId=${x.leadId}`} target="_blank" className="text-xs text-primary hover:underline whitespace-nowrap">{t('enrollDash.ratings.openFile')}</Link>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400">{t('enrollDash.drill.none')}</td></tr>}
          </tbody>
        </table>
      </div>
      {rows.length > limit && <button type="button" onClick={() => setLimit((n) => n + 40)} className="block mx-auto text-sm text-primary hover:underline">{t('enrollDash.visits.more', { n: rows.length - limit })}</button>}
    </div>
  );
}

export default function VisitRatingsPanel({ s, state, branchName, t, onVisits }) {
  const waiting = !s && !state.error;
  let body;
  if (state.error) body = <p className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-xl p-3 flex items-center gap-2"><AlertTriangle className="w-4 h-4" />{state.error}</p>;
  else if (waiting) body = <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>;
  else if (!s.attended) body = <p className="text-sm text-slate-400 py-6 text-center">{t('enrollDash.ratings.none')}</p>;
  else {
    const rate = s.sent ? Math.round((100 * s.answered) / s.sent) : 0;
    const band = (key) => s.bands[key];
    body = (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-[auto,1fr] gap-6 items-center">
          <div className="flex items-center gap-5 justify-center lg:justify-start">
            <div className="text-center">
              <p dir="ltr" className="text-5xl font-extrabold text-slate-900 tabular-nums leading-none">{s.avg ?? '—'}<span className="text-lg text-slate-400 font-medium"> / 5</span></p>
              <div className="mt-2"><Stars value={s.avg} size={22} /></div>
              <p className="text-[11px] text-slate-400 mt-1.5">{t('enrollDash.ratings.avgOf', { n: s.answered })}</p>
            </div>
            <Ring value={rate} color="#0ea5e9" size={92} stroke={9} sub={t('enrollDash.ratings.responseRate')} />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <Stat label={t('enrollDash.visits.attended')} value={num(s.attended)} sub={t('enrollDash.def.attended')} onClick={() => onVisits(t('enrollDash.visits.attended'), s.list, t('enrollDash.def.attended'))} />
            <Stat label={t('enrollDash.ratings.sent')} value={num(s.sent)} sub={t('enrollDash.def.sent', { n: s.finished })} onClick={() => onVisits(t('enrollDash.ratings.sent'), s.list.filter((x) => x.sent), t('enrollDash.def.sent', { n: s.finished }))} />
            <Stat label={t('enrollDash.ratings.answered')} value={num(s.answered)} sub={t('enrollDash.def.answered', { pct: pct(s.answered, s.sent) })} tone="text-sky-700" onClick={() => onVisits(t('enrollDash.ratings.answered'), s.list.filter((x) => x.state === 'RATED'), t('enrollDash.def.answered', { pct: pct(s.answered, s.sent) }))} />
            <Stat label={t('enrollDash.visits.notRated')} value={num(s.notRated.length)} sub={t('enrollDash.def.notRated', { a: s.noReply.length, b: s.notSent.length, c: s.noFlow })} tone="text-rose-600" onClick={() => onVisits(t('enrollDash.visits.notRated'), s.notRated, t('enrollDash.def.notRated', { a: s.noReply.length, b: s.notSent.length, c: s.noFlow }))} />
            <Stat label={t('enrollDash.ratings.yes')} value={s.yesRate == null ? '—' : `${s.yesRate}%`} sub={t('enrollDash.def.yes', { a: s.intents.YES, b: s.answered })} tone="text-emerald-700" onClick={() => onVisits(t('enrollDash.ratings.intents.YES'), s.list.filter((x) => x.intent === 'YES'), t('enrollDash.def.yes', { a: s.intents.YES, b: s.answered }))} />
            <Stat label={t('enrollDash.ratings.intents.NO')} value={num(s.intents.NO)} sub={t('enrollDash.def.no')} tone="text-rose-600" onClick={() => onVisits(t('enrollDash.ratings.intents.NO'), s.list.filter((x) => x.intent === 'NO'), t('enrollDash.def.no'))} />
          </div>
        </div>

        {s.answered > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-1">
            <div>
              <p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.ratings.distribution')} <Info text={t('enrollDash.def.dist')} /></p>
              <Bars rows={[5, 4, 3, 2, 1].map((n) => ({ key: n, label: `${n} ★`, value: s.dist[n], colorHex: DIST_HEX[n], onClick: () => onVisits(`${t('enrollDash.ratings.distribution')} — ${n} ★`, s.list.filter((x) => x.state === 'RATED' && Math.round(x.ratings?.overall || 0) === n), t('enrollDash.def.dist')) }))} total={s.answered} />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.ratings.criteria')} <Info text={t('enrollDash.def.criteria')} /></p>
              <Bars rows={s.byCriterion.map((c) => ({ key: c.key, label: t(`enrollDash.ratings.criterion.${c.key}`), value: c.avg, max: 5, colorHex: c.avg >= 4 ? '#10b981' : c.avg >= 3 ? '#f59e0b' : '#f43f5e' }))} format={(v) => v.toFixed(1)} />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500 mb-3">{t('enrollDash.ratings.intent')} <Info text={t('enrollDash.def.intent')} /></p>
              <Donut size={120} stroke={18} parts={['YES', 'THINKING', 'NO', 'NONE'].map((k) => ({ key: k, label: t(`enrollDash.ratings.intents.${k}`), value: s.intents[k], color: INTENT_HEX[k], onClick: () => onVisits(t(`enrollDash.ratings.intents.${k}`), s.list.filter((x) => x.state === 'RATED' && (x.intent || 'NONE') === k), t('enrollDash.def.intent')) }))} />
            </div>
          </div>
        )}

        {s.answered > 0 && (
          <div className="rounded-2xl bg-gradient-to-l from-emerald-50 to-sky-50 border border-emerald-100 p-4">
            <p className="text-xs font-bold text-emerald-800 flex items-center gap-1.5 mb-2"><TrendingUp className="w-4 h-4" />{t('enrollDash.ratings.link')}</p>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[['high', '≥ 4'], ['mid', '3 – 3.9'], ['low', '< 3']].map(([k, label]) => (
                <div key={k} className="rounded-xl bg-white/80 border border-white py-2"><p className="text-lg font-extrabold text-slate-900 tabular-nums">{band(k).n ? pct(band(k).enrolled, band(k).n) : '—'}</p><p className="text-[11px] text-slate-400 tabular-nums" dir="ltr">{band(k).enrolled}/{band(k).n}</p><p className="text-[11px] text-slate-500" dir="ltr">{label} ★</p></div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-2">{t('enrollDash.ratings.linkHint')}</p>
          </div>
        )}

        <Collapse defaultOpen title={<span className="flex items-center gap-2 font-bold">{t('enrollDash.visits.all')}</span>} count={s.attended}><AllVisits s={s} branchName={branchName} t={t} /></Collapse>

        <div className="space-y-2">
          {s.byBranch.length > 0 && (
            <Collapse title={<span className="flex items-center gap-2"><Building2 className="w-4 h-4 text-slate-400" />{t('enrollDash.ratings.byBranch')}</span>} count={s.byBranch.length}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-slate-500"><tr>{['branch', 'attended', 'finished', 'answered', 'avg', 'yes', 'no'].map((h) => <th key={h} className={`pb-2 font-medium ${h === 'branch' ? 'text-start' : 'text-center'}`}>{t(`enrollDash.ratings.col.${h}`)}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {s.byBranch.map((b) => (
                      <tr key={b.branch}><td className="py-2 text-slate-800">{branchName(b.branch)}</td><td className="py-2 text-center tabular-nums">{b.attended}</td><td className="py-2 text-center tabular-nums">{b.finished}</td><td className="py-2 text-center tabular-nums">{b.answered}</td>
                        <td className="py-2 text-center"><b className="tabular-nums">{b.avg ?? '—'}</b></td><td className="py-2 text-center tabular-nums text-emerald-700">{b.yes}</td><td className={`py-2 text-center tabular-nums ${b.no ? 'text-rose-600 font-bold' : ''}`}>{b.no}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Collapse>
          )}
          {s.low.length > 0 && (
            <Collapse title={<span className="flex items-center gap-2 text-rose-700"><ShieldAlert className="w-4 h-4" />{t('enrollDash.ratings.low')}</span>} count={s.low.length}>
              <ul className="divide-y divide-slate-100">
                {s.low.slice(0, 20).map((x) => (
                  <li key={x.id} className="py-2.5 flex items-start gap-3">
                    <span className="mt-0.5 px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 text-xs font-bold tabular-nums shrink-0">{x.avg} ★</span>
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="text-slate-800 truncate">{x.parent}{x.students ? <span className="text-slate-400"> — {x.students}</span> : null} <span className="text-xs text-slate-400">· {branchName(x.branch)} · {when(x.submittedAt)}</span></p>
                      <p className="text-xs text-slate-500">{t(`enrollDash.ratings.intents.${x.intent || 'NONE'}`)}{x.comment ? ` — ${x.comment}` : ''}</p>
                    </div>
                    {x.leadId && <Link to={`/platform/leads?openId=${x.leadId}`} className="text-xs text-primary hover:underline shrink-0">{t('enrollDash.ratings.openFile')}</Link>}
                  </li>
                ))}
              </ul>
            </Collapse>
          )}
          {s.comments.length > 0 && (
            <Collapse title={<span className="flex items-center gap-2"><MessageSquareQuote className="w-4 h-4 text-slate-400" />{t('enrollDash.ratings.comments')}</span>} count={s.comments.length}>
              <ul className="space-y-2.5">
                {s.comments.slice(0, 15).map((x) => (
                  <li key={x.id} className="rounded-xl bg-white border border-slate-100 p-3 text-sm">
                    <div className="flex items-center justify-between gap-2 mb-1"><Stars value={x.avg} size={14} /><span className="text-[11px] text-slate-400">{branchName(x.branch)} · {when(x.submittedAt)}</span></div>
                    <p className="text-slate-700 leading-relaxed">{x.comment}</p>
                  </li>
                ))}
              </ul>
            </Collapse>
          )}
        </div>
      </div>
    );
  }
  return <Panel title={t('enrollDash.ratings.title')} icon={Star} accent="amber" hint={t('enrollDash.ratings.hint')}>{body}</Panel>;
}
