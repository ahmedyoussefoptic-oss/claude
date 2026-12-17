import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { Link2, Copy, Check, QrCode, ChevronDown, Save, Trash2 } from 'lucide-react';
import { db } from '../../config/firebase';
import useAuthStore from '../../stores/useAuthStore';
import { useBranches } from '../../hooks/useOrgData';
import { btn } from './ui';
import { isSpecialBranch, branchLabel, LEAD_SOURCES } from '../../config/platform';

export const joinLink = (branchId, src, campaign) => {
  const q = new URLSearchParams();
  if (branchId) q.set('branch', branchId);
  if (src) q.set('src', src);
  if (campaign) q.set('c', campaign);
  const s = q.toString();
  return `${window.location.origin}/join${s ? `?${s}` : ''}`;
};

// «روابط التسجيل»: the registration link for all branches and one per branch
// (the branch is fixed on the parent's form), each to copy or as a QR code.
export default function JoinLinksMenu() {
  const { t } = useTranslation();
  const branches = useBranches();
  const [pos, setPos] = useState(null); // the open menu's place on screen
  const open = !!pos;
  const [copied, setCopied] = useState('');
  // A new link whose source the owner picks by hand: the branch (or all), the source, and a label (the campaign name) shown in the file.
  const [custom, setCustom] = useState({ branch: '', source: 'CAMPAIGN', label: '' });
  const ref = useRef(null);
  const menuRef = useRef(null);
  // The links made by hand and kept (platformSettings/joinLinks.links), for everyone on the platform to reuse.
  const { userData } = useAuthStore();
  const [saved, setSaved] = useState([]);
  const [saveErr, setSaveErr] = useState('');
  useEffect(() => onSnapshot(doc(db, 'platformSettings', 'joinLinks'), (s) => setSaved(s.data()?.links || []), () => {}), []);
  const writeLinks = async (links) => {
    setSaveErr('');
    try { await setDoc(doc(db, 'platformSettings', 'joinLinks'), { links }, { merge: true }); } catch (err) { setSaveErr(err.message); }
  };

  // The menu is drawn on the page itself, not inside the header: the navy
  // header card clips whatever leaves it (overflow-hidden).
  const place = () => {
    const r = ref.current.getBoundingClientRect();
    const width = Math.min(320, window.innerWidth - 16);
    const edge = document.documentElement.dir === 'rtl' ? r.left : r.right - width;
    const below = window.innerHeight - r.bottom - 12;
    const up = below < 240 && r.top > below;
    return {
      width, left: Math.max(8, Math.min(edge, window.innerWidth - width - 8)), maxHeight: up ? r.top - 12 : below,
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    };
  };

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setPos(null); };
    const move = (e) => { if (!menuRef.current?.contains(e.target)) setPos(place()); };
    document.addEventListener('mousedown', close);
    window.addEventListener('scroll', move, true);
    window.addEventListener('resize', move);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', move, true);
      window.removeEventListener('resize', move);
    };
  }, [open]);

  const copy = async (k, text) => { try { await navigator.clipboard.writeText(text); setCopied(k); setTimeout(() => setCopied(''), 1500); } catch { /* ignore */ } };
  const qr = async (name, link) => {
    const url = await QRCode.toDataURL(link, { width: 480, margin: 1 });
    const a = document.createElement('a');
    a.href = url;
    a.download = `join-${name}.png`;
    a.click();
  };
  const rows = [['', t('platform.leads.links.all')], ...branches.map((b) => [b.id, branchLabel(b.id, b.name)])];
  const customLink = joinLink(custom.branch, custom.source, custom.label.trim());
  const sameLink = (x) => x.branch === custom.branch && x.source === custom.source && x.label === custom.label.trim();
  const alreadySaved = saved.some(sameLink);
  const saveCustom = () => {
    if (alreadySaved) return;
    writeLinks([...saved, { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, branch: custom.branch, source: custom.source, label: custom.label.trim(), by: userData?.name || '', at: Date.now() }]);
  };
  const savedName = (x) => [x.label || t(`platform.leads.sources.${x.source}`), x.label ? t(`platform.leads.sources.${x.source}`) : '', x.branch ? branchLabel(x.branch, branches.find((b) => b.id === x.branch)?.name) : t('platform.leads.links.allShort')].filter(Boolean).join(' — ');
  const customName = `${custom.source}${custom.label.trim() ? `-${custom.label.trim().replace(/\s+/g, '_')}` : ''}${custom.branch ? `-${custom.branch}` : ''}`;

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setPos(open ? null : place())} className={btn.ghost}><Link2 className="w-4 h-4" />{t('platform.leads.links.title')}<ChevronDown className="w-3.5 h-3.5" /></button>
      {open && createPortal(
        <div ref={menuRef} style={pos} className="fixed z-50 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg p-2 space-y-1">
          <p className="text-[11px] text-slate-500 px-2 py-1">{t('platform.leads.links.hint')}</p>
          {rows.map(([id, name]) => {
            // A branch's link records «زيارة الفرع»; the all-branches link is the website's.
            const link = joinLink(id, id ? 'WALK_IN' : '');
            return (
              <div key={id || 'all'} className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-slate-50">
                <span className={`flex-1 min-w-0 text-sm truncate ${isSpecialBranch(id) ? 'text-violet-700 font-medium bg-violet-50 rounded-md px-1.5 py-0.5' : 'text-slate-800'}`} title={link}>{name}</span>
                <button type="button" onClick={() => copy(id || 'all', link)} title={t('platform.leads.links.copy')} className="p-1.5 text-slate-500 hover:text-primary">{copied === (id || 'all') ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}</button>
                <button type="button" onClick={() => qr(id || 'all', link)} title={t('platform.leads.links.qr')} className="p-1.5 text-slate-500 hover:text-primary"><QrCode className="w-4 h-4" /></button>
              </div>
            );
          })}
          {saved.length > 0 && (
            <div className="border-t border-slate-200 mt-2 pt-2 space-y-1">
              <p className="text-xs font-bold text-slate-700 px-2">{t('platform.leads.links.savedTitle')}</p>
              {saved.map((x) => {
                const link = joinLink(x.branch, x.source, x.label);
                const name = savedName(x);
                return (
                  <div key={x.id} className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-slate-50">
                    <span className="flex-1 min-w-0 text-sm truncate text-slate-800 bg-sky-50 rounded-md px-1.5 py-0.5" title={`${name}\n${link}`}>{name}</span>
                    <button type="button" onClick={() => copy(x.id, link)} title={t('platform.leads.links.copy')} className="p-1.5 text-slate-500 hover:text-primary">{copied === x.id ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}</button>
                    <button type="button" onClick={() => qr(`${x.source}-${x.label || x.id}`.replace(/\s+/g, '_'), link)} title={t('platform.leads.links.qr')} className="p-1.5 text-slate-500 hover:text-primary"><QrCode className="w-4 h-4" /></button>
                    <button type="button" onClick={() => { if (window.confirm(t('platform.leads.links.removeConfirm', { name }))) writeLinks(saved.filter((y) => y.id !== x.id)); }} title={t('platform.leads.links.remove')} className="p-1.5 text-slate-400 hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                  </div>
                );
              })}
            </div>
          )}
          <div className="border-t border-slate-200 mt-2 pt-2 px-2 pb-1 space-y-1.5">
            <p className="text-xs font-bold text-slate-700">{t('platform.leads.links.customTitle')}</p>
            <p className="text-[11px] text-slate-500">{t('platform.leads.links.customHint')}</p>
            <select value={custom.branch} onChange={(e) => setCustom((c) => ({ ...c, branch: e.target.value }))} className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white">
              {rows.map(([id, name]) => <option key={id || 'all'} value={id}>{name}</option>)}
            </select>
            <select value={custom.source} onChange={(e) => setCustom((c) => ({ ...c, source: e.target.value }))} className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white">
              {LEAD_SOURCES.map((s) => <option key={s} value={s}>{t(`platform.leads.sources.${s}`)}</option>)}
            </select>
            <input value={custom.label} onChange={(e) => setCustom((c) => ({ ...c, label: e.target.value }))} maxLength={60} placeholder={t('platform.leads.links.customLabel')} className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs" />
            <div className="flex items-center gap-1 bg-slate-50 rounded-lg px-2 py-1">
              <span className="flex-1 min-w-0 text-[11px] text-slate-500 truncate" dir="ltr" title={customLink}>{customLink}</span>
              <button type="button" onClick={() => copy('custom', customLink)} title={t('platform.leads.links.copy')} className="p-1.5 text-slate-500 hover:text-primary">{copied === 'custom' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}</button>
              <button type="button" onClick={() => qr(customName, customLink)} title={t('platform.leads.links.qr')} className="p-1.5 text-slate-500 hover:text-primary"><QrCode className="w-4 h-4" /></button>
            </div>
            <button type="button" onClick={saveCustom} disabled={alreadySaved} className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium bg-primary text-white disabled:opacity-50"><Save className="w-3.5 h-3.5" />{alreadySaved ? t('platform.leads.links.alreadySaved') : t('platform.leads.links.save')}</button>
            {saveErr && <p className="text-[11px] text-red-600">{saveErr}</p>}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
