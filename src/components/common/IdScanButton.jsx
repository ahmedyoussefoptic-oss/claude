import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { Camera, Loader2 } from 'lucide-react';
import { functions } from '../../config/firebase';

// The photo scaled down to what the text reader needs, as base64 JPEG.
async function toJpegBase64(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

// «Scan the card»: opens the phone's camera and hands back { name, nationalId }
// read from the ID / residence card (functions/joinAssist.js).
export default function IdScanButton({ label, onRead }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setNote(null);
    try {
      const image = await toJpegBase64(file);
      const { data } = await httpsCallable(functions, 'scanIdCard')({ image });
      onRead(data);
      setNote({ warn: !data.checked || !data.name, text: t(!data.nationalId || !data.name ? 'join.scan.partial' : data.checked ? 'join.scan.done' : 'join.scan.checkNumber') });
    } catch (err) {
      setNote({ warn: true, text: err.code ? err.message : t('join.scan.failed') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <label className={`w-full py-2.5 px-3 border border-primary/30 bg-primary/5 rounded-xl text-sm text-primary font-medium flex items-center justify-center gap-2 cursor-pointer hover:bg-primary/10 focus-within:ring-2 focus-within:ring-primary/30 ${busy ? 'opacity-60 pointer-events-none' : ''}`}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
        {busy ? t('join.scan.reading') : label}
        <input type="file" accept="image/*" capture="environment" disabled={busy} className="sr-only" onChange={pick} />
      </label>
      {note && <p role="status" className={`text-[11px] mt-1 ${note.warn ? 'text-amber-700' : 'text-emerald-700'}`}>{note.text}</p>}
    </div>
  );
}
