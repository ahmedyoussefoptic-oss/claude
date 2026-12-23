import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { PhoneIncoming, PhoneOutgoing } from 'lucide-react';
import { Modal } from '../platform/ui';
import PhoneLink from '../common/PhoneLink';

const atMs = (c) => c.at?.toMillis?.() || 0;
const mmss = (sec) => { const s = Math.max(0, Math.round(sec || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// The calls behind one employee's row on the call analysis page (calls page):
// every outbound call they made and every inbound call they answered, newest first.
export default function AgentCallsModal({ agent, calls, range, who = () => '', onClose }) {
  const { t } = useTranslation();
  const [dir, setDir] = useState('all');
  const sorted = useMemo(() => [...calls].sort((a, b) => atMs(b) - atMs(a)), [calls]);
  const out = sorted.filter((c) => c.dir === 'out');
  const inb = sorted.filter((c) => c.dir !== 'out');
  const rows = dir === 'out' ? out : dir === 'in' ? inb : sorted;
  const outAnswered = out.filter((c) => c.answered).length;
  const chip = (k, label, n) => (
    <button key={k} type="button" onClick={() => setDir(k)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${dir === k ? 'bg-primary text-white border-primary' : 'bg-white text-slate-600 border-slate-200 hover:border-primary/40'}`}>{label} <span className="tabular-nums">({n})</span></button>
  );
  return (
    <Modal title={t('calls.agentList.title', { name: agent })} subtitle={<span dir="ltr">{range}</span>} onClose={onClose} size="max-w-4xl">
      <div className="flex flex-wrap items-center gap-2">
        {chip('all', t('calls.agentList.all'), sorted.length)}
        {chip('out', t('calls.outbound'), out.length)}
        {chip('in', t('calls.agentList.inAnswered'), inb.length)}
        <span className="text-xs text-slate-500 ms-auto">{t('calls.agentList.outAnswered', { n: outAnswered, total: out.length })}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-slate-500 text-xs border-b border-slate-100">
              <th className="text-start py-2">{t('calls.agentList.time')}</th><th className="text-start">{t('calls.agentList.dir')}</th><th className="text-start">{t('calls.agentList.number')}</th><th className="text-start">{t('calls.col.parentOf')}</th>
              <th>{t('calls.agentList.result')}</th><th>{t('calls.agentList.talk')}</th><th className="text-start">{t('calls.agentList.queue')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id || `${c.dir}_${c.callId}`} className="border-b border-slate-50">
                <td className="py-2 whitespace-nowrap tabular-nums text-slate-700" dir="ltr">{atMs(c) ? format(new Date(atMs(c)), 'yyyy-MM-dd HH:mm') : c.day}</td>
                <td className="whitespace-nowrap">{c.dir === 'out'
                  ? <span className="inline-flex items-center gap-1 text-sky-700"><PhoneOutgoing className="w-3.5 h-3.5" />{t('calls.agentList.out')}</span>
                  : <span className="inline-flex items-center gap-1 text-emerald-700"><PhoneIncoming className="w-3.5 h-3.5" />{t('calls.agentList.in')}</span>}</td>
                <td><PhoneLink phone={c.phone} numberClassName="text-primary font-medium" /></td>
                <td className="text-slate-700 text-xs">{who(c.phone) || <span className="text-slate-400">—</span>}</td>
                <td className="text-center">{c.answered
                  ? <span className="px-2 py-0.5 rounded-lg text-[11px] bg-emerald-50 text-emerald-700">{t('calls.agentList.answered')}</span>
                  : <span className="px-2 py-0.5 rounded-lg text-[11px] bg-rose-50 text-rose-700">{t('calls.agentList.noAnswer')}</span>}</td>
                <td className="text-center tabular-nums" dir="ltr">{c.talkSec ? mmss(c.talkSec) : '—'}</td>
                <td className="text-slate-500 text-xs">{c.queueName || c.queue || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="text-sm text-slate-400 py-6 text-center">{t('calls.agentList.empty')}</p>}
      </div>
    </Modal>
  );
}
