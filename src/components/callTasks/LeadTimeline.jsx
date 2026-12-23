import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { format } from 'date-fns';
import { Loader2, Send, UserCheck, CalendarClock, History, Target } from 'lucide-react';
import { functions } from '../../config/firebase';
import { Modal, inputCls, btn, Pill } from '../platform/ui';

const day = (m) => (m ? format(new Date(m), 'yyyy-MM-dd HH:mm') : '');

// «هدفنا…»: the new-customers team's motto, above their calls.
export function LeadCallsMotto() {
  const { t } = useTranslation();
  return (
    <div className="rounded-2xl bg-gradient-to-l from-indigo-600 via-sky-600 to-emerald-500 text-white px-5 py-4 shadow-sm flex items-center gap-3">
      <span className="w-10 h-10 rounded-xl bg-white/15 grid place-items-center shrink-0"><Target className="w-5 h-5" /></span>
      <p className="font-bold leading-relaxed text-[15px]">{t('callTasks.lead.motto')}</p>
    </div>
  );
}

// Who follows the new customer's file up and when it was last contacted (from callLeadInfo).
export function LeadFileLine({ files }) {
  const { t } = useTranslation();
  if (!files?.length) return null;
  return (
    <div className="mx-4 mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {files.map((f) => (
        <span key={f.id} className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
          {files.length > 1 && <span className="font-mono text-slate-400" dir="ltr">{f.code}</span>}
          <span className="inline-flex items-center gap-1"><UserCheck className="w-3.5 h-3.5 text-primary" />{t('callTasks.lead.owner')}: <b className="text-slate-800">{f.assignedToName || t('callTasks.lead.noOwner')}</b></span>
          <span className="inline-flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5 text-primary" />{t('callTasks.lead.lastContact')}: <b className="text-slate-800" dir="ltr">{f.lastContactAt ? day(f.lastContactAt) : t('callTasks.lead.never')}</b></span>
          <span className="text-slate-400">{t(`platform.leads.stages.${f.stage}`, f.stage)}</span>
        </span>
      ))}
    </div>
  );
}

// The new customer's timeline behind a call task, with a comment box that writes to it.
export function LeadTimelineModal({ task, onClose }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    httpsCallable(functions, 'callLeadTimeline')({ taskId: task.id }).then((r) => setData(r.data)).catch((err) => setError(err.message));
  }, [task.id]);
  useEffect(() => { load(); }, [load]);
  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await httpsCallable(functions, 'callLeadNote')({ taskId: task.id, text: text.trim() });
      setText('');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const many = (data?.files || []).length > 1;
  return (
    <Modal title={t('callTasks.lead.timeline')} subtitle={`${task.studentName || ''}${data?.files?.length ? ` — ${data.files.map((f) => f.code).join('، ')}` : ''}`} onClose={onClose} size="max-w-2xl">
      {data?.files?.length > 0 && <LeadFileLine files={data.files} />}
      <div className="space-y-2">
        <textarea rows={2} maxLength={1500} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('callTasks.lead.notePh')} className={inputCls} />
        <div className="flex items-center gap-2">
          <button type="button" disabled={busy || !text.trim()} onClick={add} className={btn.primary}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}{t('callTasks.lead.addNote')}</button>
          <p className="text-xs text-slate-500">{t('callTasks.lead.noteHint')}</p>
        </div>
      </div>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {!data && !error ? <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div> : data && (
        !data.activity.length ? <p className="text-sm text-slate-400 text-center py-6">{t('callTasks.lead.empty')}</p> : (
          <ol className="relative border-s border-slate-200 ms-2 space-y-3">
            {data.activity.map((a, i) => (
              <li key={i} className="ms-4">
                <span className={`absolute -start-1.5 mt-1.5 w-3 h-3 rounded-full border-2 border-white ${a.viaTask ? 'bg-sky-500' : 'bg-slate-300'}`} />
                <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                  <b className="text-slate-700">{t(`platform.leads.activityTypes.${a.type}`, a.type)}</b>
                  {a.byName && <span>{a.byName}</span>}
                  <span dir="ltr">{day(a.at)}</span>
                  {many && <span className="font-mono" dir="ltr">{a.code}</span>}
                  {a.viaTask && <Pill className="bg-sky-50 text-sky-700 border-sky-200">{t('callTasks.lead.viaTask')}</Pill>}
                </p>
                <p className="text-sm text-slate-800 whitespace-pre-line">{a.text}</p>
              </li>
            ))}
          </ol>
        )
      )}
      <p className="text-[11px] text-slate-400 flex items-center gap-1"><History className="w-3.5 h-3.5" />{t('callTasks.lead.timelineHint')}</p>
    </Modal>
  );
}
