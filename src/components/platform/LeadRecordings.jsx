import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { Play, Loader2, Download } from 'lucide-react';
import { functions } from '../../config/firebase';

// Bevatel call recordings on a new-customer file (functions/leadRecordings.js):
// the audio is fetched only when asked for, and played from memory.
export function RecordingPlayer({ leadId, actId }) {
  const { t } = useTranslation();
  const [src, setSrc] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await httpsCallable(functions, 'leadCallRecording')({ leadId, actId });
      const bytes = Uint8Array.from(atob(data.data), (c) => c.charCodeAt(0));
      setSrc(URL.createObjectURL(new Blob([bytes], { type: data.mime || 'audio/mpeg' })));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  if (src) return <audio controls autoPlay src={src} className="w-full h-8 mt-1" />;
  return (
    <span className="block mt-1">
      <button type="button" disabled={busy} onClick={load} className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 hover:bg-violet-100">
        {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}{t('platform.leads.recordings.play')}
      </button>
      {error && <span className="block text-red-600">{error}</span>}
    </span>
  );
}

export function PullRecordingsButton({ leadId }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const pull = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const { data } = await httpsCallable(functions, 'leadPullRecordings')({ leadId });
      setMsg(data.added || data.failed ? [t('platform.leads.recordings.pulled', { added: data.added }), data.failed ? t('platform.leads.recordings.pulledFailed', { failed: data.failed }) : ''].filter(Boolean).join(' — ') : t('platform.leads.recordings.none'));
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <button type="button" disabled={busy} onClick={pull} title={t('platform.leads.recordings.pullHint')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:border-violet-300 hover:text-violet-700">
        {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}{t('platform.leads.recordings.pull')}
      </button>
      {msg && <span className="text-[11px] text-slate-500">{msg}</span>}
    </span>
  );
}
