import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eraser } from 'lucide-react';

// A finger / mouse signature. The parent reads `empty` and gets the PNG
// (base64, no data: prefix) through ref.current.toPng().
const SignaturePad = forwardRef(function SignaturePad({ height = 150, onChange }, ref) {
  const { t } = useTranslation();
  const canvas = useRef(null);
  const drawing = useRef(false);
  const ink = useRef(0); // length drawn (px)
  const last = useRef(null);
  const [empty, setEmpty] = useState(true);

  const setup = () => {
    const c = canvas.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    c.width = r.width * ratio;
    c.height = r.height * ratio;
    const ctx = c.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1f3c64';
  };
  useEffect(() => { setup(); }, []);
  const pos = (e) => { const r = canvas.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const clear = () => {
    const c = canvas.current;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    ink.current = 0;
    setEmpty(true);
    onChange?.(true);
  };
  useImperativeHandle(ref, () => ({
    clear,
    isEmpty: () => ink.current < 40,
    toPng: () => {
      // On a white background, so the printed copy shows it on any paper.
      const c = canvas.current;
      const out = document.createElement('canvas');
      out.width = c.width;
      out.height = c.height;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(c, 0, 0);
      return out.toDataURL('image/png').split(',')[1];
    },
  }));

  return (
    <div>
      <div className="relative border-2 border-dashed border-slate-300 rounded-xl bg-white" style={{ height, touchAction: 'none' }}>
        <canvas
          ref={canvas}
          className="w-full h-full block cursor-crosshair"
          onPointerDown={(e) => { drawing.current = true; const p = pos(e); last.current = p; const ctx = canvas.current.getContext('2d'); ctx.beginPath(); ctx.moveTo(...p); canvas.current.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => {
            if (!drawing.current) return;
            const p = pos(e);
            const ctx = canvas.current.getContext('2d');
            ctx.lineTo(...p);
            ctx.stroke();
            if (last.current) ink.current += Math.hypot(p[0] - last.current[0], p[1] - last.current[1]);
            last.current = p;
            if (empty && ink.current >= 40) { setEmpty(false); onChange?.(false); }
          }}
          onPointerUp={() => { drawing.current = false; }}
          onPointerCancel={() => { drawing.current = false; }}
        />
        {empty && <span className="absolute inset-x-0 bottom-2 text-center text-xs text-slate-400 pointer-events-none">{t('signature.hint')}</span>}
      </div>
      <button type="button" onClick={clear} className="mt-1 text-xs text-primary inline-flex items-center gap-1"><Eraser className="w-3.5 h-3.5" />{t('signature.clear')}</button>
    </div>
  );
});
export default SignaturePad;
