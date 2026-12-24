import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { doc, setDoc } from 'firebase/firestore';
import QRCode from 'qrcode';
import { Settings2, Save, Check, Loader2, Link2, Copy, QrCode, Plus, Trash2, ArrowUp, Eye, EyeOff } from 'lucide-react';
import { db } from '../../config/firebase';
import { useBranches } from '../../hooks/useOrgData';
import { LEAD_STAGES, LEAD_SOURCES, usePlatformSettings, useHeardFromOptions, saveHeardFromOptions, lossReasonList } from '../../config/platform';
import { joinLink as buildJoinLink } from '../../components/platform/JoinLinksMenu';
import { STAGES } from '../../config/complaintTypes';
import { Field, inputCls, btn } from '../../components/platform/ui';
import PageHero from '../../components/common/PageHero';
import MetaLeadsCard from '../../components/platform/MetaLeadsCard';
import useAuthStore from '../../stores/useAuthStore';

// Suggested WhatsApp template for visit confirmations / reminders
// (sendLeadVisitReminders fills the five variables and the button).
const VISIT_TEMPLATE = 'مرحباً {{1}}،\nموعد {{2}} في مدارس المكتشف العالمية\nالموعد: {{3}}\n{{4}}\nللتواصل مع الفرع: {{5}}\n\nهذا الرقم مخصص للإشعارات فقط ولا يستقبل الردود، للتواصل مع الفرع اضغط زر "تواصل مع الفرع".';
// The bilingual reminder (functions/visitReminder.js fills the ten variables in this order).
const REMINDER_TEMPLATE = 'الأستاذ/ة {{1}} المحترم/ة،\n\nيسرّنا تذكيركم بموعد زيارتكم وجولتكم المدرسية القادمة في مدارس المكتشف العالمية – فرع {{2}}.\n\n📅 {{3}}\n🕙 الساعة {{4}}\n\nنتطلع إلى استقبالكم والترحيب بكم، وتعريفكم بمدارسنا ومرافقها!\n\nوفي حال رغبتكم في تغيير موعد الزيارة، نرجو إبلاغنا من خلال الرابط أدناه:\n{{5}}\n\nDear Mr/Ms. {{6}},\n\nWe are pleased to remind you of your upcoming school visit and tour at Al Moktashef International Schools – {{7}} Branch.\n\n📅 {{8}}\n🕙 {{9}}\n\nWe look forward to welcoming you and introducing you to our school!\n\nIf you would like to reschedule your visit, kindly let us know through the link below:\n{{10}}\n\nمدارس المكتشف العالمية | Al Moktashef International Schools';
const VISIT_TEMPLATE_VARS = '{{1}} ولي الأمر · {{2}} نوع الموعد · {{3}} التاريخ والوقت · {{4}} نص التأكيد أو التذكير · {{5}} رابط التواصل مع الفرع — زر الرابط: ' + window.location.origin + '/contact/{{1}}';

// إعدادات المنصة — limits and deadlines for the platform modules, seats per
// grade, and the public links/QR codes for parents.
export default function PlatformSettings() {
  const { t } = useTranslation();
  const settings = usePlatformSettings();
  const isOwner = useAuthStore((s) => s.userData?.isOwner === true);
  const branches = useBranches();
  const [draft, setDraft] = useState(settings);
  const [capBranch, setCapBranch] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState('');
  const [qr, setQr] = useState({});
  const [linkSource, setLinkSource] = useState('WEBSITE');
  const [linkBranch, setLinkBranch] = useState('');
  const heardFrom = useHeardFromOptions();
  const [heard, setHeard] = useState(() => heardFrom.map((o) => ({ label: o.label, subs: o.subs.join('، ') })));

  useEffect(() => { setDraft(settings); }, [settings]);
  useEffect(() => { setHeard(heardFrom.map((o) => ({ label: o.label, subs: o.subs.join('، ') }))); }, [heardFrom]);
  const setHeardRow = (i, k, v) => setHeard((l) => l.map((o, j) => (j === i ? { ...o, [k]: v } : o)));
  const joinLink = buildJoinLink(linkBranch, linkSource);
  const leaveLink = `${window.location.origin}/leave`;
  useEffect(() => {
    Promise.all([QRCode.toDataURL(joinLink, { width: 320, margin: 1 }), QRCode.toDataURL(leaveLink, { width: 320, margin: 1 })]).then(([j, l]) => setQr({ join: j, leave: l }));
  }, [joinLink, leaveLink]);

  const save = async () => {
    setSaving(true);
    await setDoc(doc(db, 'platformSettings', 'main'), {
      leaveMonthlyLimit: Math.max(1, Number(draft.leaveMonthlyLimit) || 3),
      leaveUrgentMinutes: Math.max(1, Number(draft.leaveUrgentMinutes) || 15),
      academicYear: String(draft.academicYear || '').trim(),
      stageSla: Object.fromEntries(LEAD_STAGES.map((s) => [s, Math.max(0, Number(draft.stageSla[s]) || 0)])),
      capacity: draft.capacity || {},
      leadVisitTemplate: String(draft.leadVisitTemplate || '').trim(),
      leadVisitReminderTemplate: String(draft.leadVisitReminderTemplate || '').trim(),
      leadVisitAutoRemind: draft.leadVisitAutoRemind === true,
      leadAutoReassign: draft.leadAutoReassign === true,
      leadReassignHours: Math.max(1, Number(draft.leadReassignHours) || 24),
    }, { merge: true });
    await saveHeardFromOptions(heard.map((o) => ({ label: o.label, subs: o.subs.split(/[,،\n]/) })));
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };
  const [guides, setGuides] = useState([]);
  const [guidesState, setGuidesState] = useState(''); // '' | saving | saved
  useEffect(() => { setGuides(settings.tourGuides || []); }, [settings.tourGuides]);
  const setGuide = (i, k, v) => setGuides((l) => l.map((g, j) => (j === i ? { ...g, [k]: v } : g)));
  const saveGuides = async () => {
    setGuidesState('saving');
    try {
      await setDoc(doc(db, 'platformSettings', 'main'), { tourGuides: guides.map((g) => ({ name: g.name.trim(), branch: g.branch || '' })).filter((g) => g.name) }, { merge: true });
      setGuidesState('saved');
      setTimeout(() => setGuidesState(''), 2000);
    } catch (err) {
      setGuidesState('');
      window.alert(err.message);
    }
  };
  // «أسباب عدم الاهتمام»: rename, add, hide (a hidden reason still reads on the files that have it).
  const [losses, setLosses] = useState([]);
  const [lossState, setLossState] = useState('');
  useEffect(() => { setLosses(lossReasonList(settings, t)); }, [settings, t]);
  const setLoss = (i, patch) => setLosses((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const saveLosses = async () => {
    setLossState('saving');
    try {
      const list = losses.map((x) => ({ id: x.id, label: x.label.trim(), hidden: x.hidden === true })).filter((x) => x.label || x.id);
      await setDoc(doc(db, 'platformSettings', 'main'), { lossReasons: list }, { merge: true });
      setLossState('saved');
      setTimeout(() => setLossState(''), 2000);
    } catch (err) {
      setLossState('');
      window.alert(err.message);
    }
  };
  const [heardSaving, setHeardSaving] = useState(false);
  const [heardSaved, setHeardSaved] = useState(false);
  const saveHeard = async () => {
    setHeardSaving(true);
    try {
      await saveHeardFromOptions(heard.map((o) => ({ label: o.label, subs: o.subs.split(/[,،\n]/) })));
      setHeardSaved(true);
      setTimeout(() => setHeardSaved(false), 2000);
    } finally {
      setHeardSaving(false);
    }
  };
  const copy = async (k, text) => { try { await navigator.clipboard.writeText(text); setCopied(k); setTimeout(() => setCopied(''), 1500); } catch { /* ignore */ } };
  const setCap = (g, v) => setDraft((d) => ({ ...d, capacity: { ...(d.capacity || {}), [capBranch]: { ...((d.capacity || {})[capBranch] || {}), [g]: Number(v) || 0 } } }));
  const card = 'bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4';

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <PageHero
        icon={Settings2}
        title={t('platform.settings.title')}
        subtitle={t('platform.settings.subtitle')}
      />

      <section className={card}>
        <h3 className="font-bold text-slate-900">{t('platform.settings.links')}</h3>
        {[['join', t('platform.settings.joinLink'), joinLink, t('platform.settings.joinHint')], ['leave', t('platform.settings.leaveLink'), leaveLink, t('platform.settings.leaveHint')]].map(([k, label, link, hint]) => (
          <div key={k} className="flex flex-col sm:flex-row gap-4 items-start">
            {qr[k] && <img src={qr[k]} alt="" className="w-28 h-28 border border-slate-200 rounded-xl" />}
            <div className="flex-1 space-y-2">
              <p className="text-sm font-medium text-slate-800">{label}</p>
              <p className="text-xs text-slate-500">{hint}</p>
              {k === 'join' && (
                <div className="flex flex-wrap gap-2">
                  <select value={linkBranch} onChange={(e) => { const b = e.target.value; setLinkBranch(b); setLinkSource((s) => (b && s === 'WEBSITE' ? 'WALK_IN' : !b && s === 'WALK_IN' ? 'WEBSITE' : s)); }} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white"><option value="">{t('platform.leads.links.all')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                  <select value={linkSource} onChange={(e) => setLinkSource(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white">{LEAD_SOURCES.map((s) => <option key={s} value={s}>{t(`platform.leads.sources.${s}`)}</option>)}</select>
                </div>
              )}
              <div className="flex gap-2">
                <input readOnly value={link} dir="ltr" className={`${inputCls} font-mono text-xs`} />
                <button onClick={() => copy(k, link)} className={btn.ghost}>{copied === k ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}</button>
                {qr[k] && <a href={qr[k]} download={`${k}${k === 'join' && linkBranch ? `-${linkBranch}` : ''}-qr.png`} className={btn.ghost}><QrCode className="w-4 h-4" /></a>}
              </div>
            </div>
          </div>
        ))}
        <p className="text-xs text-slate-400 flex items-center gap-1"><Link2 className="w-3.5 h-3.5" />{t('platform.settings.referralHint')}</p>
      </section>

      {isOwner && <MetaLeadsCard />}

      <section className={card}>
        <h3 className="font-bold text-slate-900">{t('platform.settings.tourGuides')}</h3>
        <p className="text-xs text-slate-500">{t('platform.settings.tourGuidesHint')}</p>
        <div className="space-y-2">
          {guides.map((g, i) => (
            <div key={i} className="flex flex-wrap gap-2">
              <input value={g.name} maxLength={80} onChange={(e) => setGuide(i, 'name', e.target.value)} placeholder={t('platform.settings.tourGuideName')} className={`${inputCls} flex-1 min-w-[12rem]`} />
              <select value={g.branch || ''} onChange={(e) => setGuide(i, 'branch', e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white"><option value="">{t('common.allBranches')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
              <button type="button" onClick={() => setGuides((l) => l.filter((_, j) => j !== i))} className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setGuides((l) => [...l, { name: '', branch: l[l.length - 1]?.branch || '' }])} className="text-sm text-primary flex items-center gap-1"><Plus className="w-4 h-4" />{t('platform.settings.tourGuideAdd')}</button>
          {isOwner && <button type="button" onClick={saveGuides} disabled={guidesState === 'saving'} className={btn.primary}>{guidesState === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> : guidesState === 'saved' ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}{guidesState === 'saved' ? t('platform.settings.saved') : t('platform.settings.tourGuideSave')}</button>}
        </div>
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">{t('platform.settings.lossReasons')}</h3>
        <p className="text-xs text-slate-500">{t('platform.settings.lossReasonsHint')}</p>
        <div className="space-y-2">
          {losses.map((x, i) => (
            <div key={x.id} className={`flex items-center gap-2 ${x.hidden ? 'opacity-50' : ''}`}>
              <input value={x.label} maxLength={60} onChange={(e) => setLoss(i, { label: e.target.value })} className={`${inputCls} flex-1`} />
              <button type="button" disabled={i === 0} onClick={() => setLosses((l) => { const c = [...l]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; })} title={t('platform.settings.moveUp')} className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
              <button type="button" onClick={() => setLoss(i, { hidden: !x.hidden })} title={x.hidden ? t('platform.settings.lossShow') : t('platform.settings.lossHide')} className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg">{x.hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setLosses((l) => [...l, { id: `C${Date.now().toString(36)}`, label: '', hidden: false }])} className="text-sm text-primary flex items-center gap-1"><Plus className="w-4 h-4" />{t('platform.settings.lossAdd')}</button>
          {isOwner && <button type="button" onClick={saveLosses} disabled={lossState === 'saving' || losses.some((x) => !x.label.trim())} className={btn.primary}>{lossState === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> : lossState === 'saved' ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}{lossState === 'saved' ? t('platform.settings.saved') : t('platform.settings.lossSave')}</button>}
        </div>
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">{t('platform.settings.heardFrom')}</h3>
        <p className="text-xs text-slate-500">{t('platform.settings.heardFromHint')}</p>
        <div className="space-y-2">
          {heard.map((o, i) => (
            <div key={i} className="flex flex-col sm:flex-row gap-2 sm:items-center border border-slate-100 rounded-xl p-2">
              <input value={o.label} onChange={(e) => setHeardRow(i, 'label', e.target.value)} placeholder={t('platform.settings.heardFromOption')} className={`${inputCls} sm:w-56`} />
              <input value={o.subs} onChange={(e) => setHeardRow(i, 'subs', e.target.value)} placeholder={t('platform.settings.heardFromSubs')} className={`${inputCls} flex-1`} />
              <div className="flex gap-1 justify-end">
                <button type="button" disabled={i === 0} onClick={() => setHeard((l) => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} className="p-2 text-slate-400 hover:text-primary disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
                <button type="button" onClick={() => setHeard((l) => l.filter((_, j) => j !== i))} className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setHeard((l) => [...l, { label: '', subs: '' }])} className="text-sm text-primary flex items-center gap-1"><Plus className="w-4 h-4" />{t('platform.settings.heardFromAdd')}</button>
          <button type="button" onClick={saveHeard} disabled={heardSaving} className={btn.primary}>{heardSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : heardSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}{heardSaved ? t('platform.settings.saved') : t('platform.settings.heardFromSave')}</button>
        </div>
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">{t('platform.settings.leaves')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label={t('platform.settings.leaveMonthlyLimit')} hint={t('platform.settings.leaveMonthlyLimitHint')}><input type="number" min="1" value={draft.leaveMonthlyLimit} onChange={(e) => setDraft((d) => ({ ...d, leaveMonthlyLimit: e.target.value }))} className={inputCls} /></Field>
          <Field label={t('platform.settings.leaveUrgentMinutes')} hint={t('platform.settings.leaveUrgentHint')}><input type="number" min="1" value={draft.leaveUrgentMinutes} onChange={(e) => setDraft((d) => ({ ...d, leaveUrgentMinutes: e.target.value }))} className={inputCls} /></Field>
        </div>
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">{t('platform.settings.leadSla')}</h3>
        <p className="text-xs text-slate-500">{t('platform.settings.leadSlaHint')}</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {LEAD_STAGES.map((s) => (
            <Field key={s} label={t(`platform.leads.stages.${s}`)}><input type="number" min="0" step="0.5" value={draft.stageSla?.[s] ?? ''} onChange={(e) => setDraft((d) => ({ ...d, stageSla: { ...d.stageSla, [s]: e.target.value } }))} className={inputCls} /></Field>
          ))}
        </div>
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">{t('platform.settings.reassignTitle')}</h3>
        <p className="text-xs text-slate-500">{t('platform.settings.reassignHint')}</p>
        <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={draft.leadAutoReassign === true} onChange={(e) => setDraft((d) => ({ ...d, leadAutoReassign: e.target.checked }))} />{t('platform.settings.reassignOn')}</label>
        <Field label={t('platform.settings.reassignHours')} hint={t('platform.settings.reassignHoursHint')}><input type="number" min="1" value={draft.leadReassignHours ?? 24} onChange={(e) => setDraft((d) => ({ ...d, leadReassignHours: e.target.value }))} className={`${inputCls} max-w-[10rem]`} /></Field>
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">{t('platform.visits.settingsTitle')}</h3>
        <Field label={t('platform.visits.templateName')} hint={t('platform.visits.templateHint')}><input value={draft.leadVisitTemplate || ''} onChange={(e) => setDraft((d) => ({ ...d, leadVisitTemplate: e.target.value }))} className={`${inputCls} max-w-sm font-mono`} dir="ltr" placeholder="lead_visit_reminder" /></Field>
        <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={draft.leadVisitAutoRemind === true} onChange={(e) => setDraft((d) => ({ ...d, leadVisitAutoRemind: e.target.checked }))} />{t('platform.visits.autoRemind')}</label>
        <div className="space-y-1.5">
          <p className="text-xs text-slate-500">{t('platform.visits.suggested')}</p>
          <div className="relative">
            <pre className="whitespace-pre-wrap text-xs leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3 pl-10 text-slate-700 font-sans">{VISIT_TEMPLATE}</pre>
            <button onClick={() => copy('tpl', VISIT_TEMPLATE)} className="absolute top-2 left-2 p-1.5 text-slate-400 hover:text-primary">{copied === 'tpl' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}</button>
          </div>
          <p className="text-[11px] text-slate-400" dir="rtl">{VISIT_TEMPLATE_VARS}</p>
        </div>
        <Field label={t('platform.visits.reminderTemplateName')} hint={t('platform.visits.reminderTemplateHint')}><input value={draft.leadVisitReminderTemplate || ''} onChange={(e) => setDraft((d) => ({ ...d, leadVisitReminderTemplate: e.target.value }))} className={`${inputCls} max-w-sm font-mono`} dir="ltr" placeholder="lead_visit_reminder_bilingual" /></Field>
        <div className="relative">
          <pre className="whitespace-pre-wrap text-xs leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3 pl-10 text-slate-700 font-sans" dir="auto">{REMINDER_TEMPLATE}</pre>
          <button onClick={() => copy('rem', REMINDER_TEMPLATE)} className="absolute top-2 left-2 p-1.5 text-slate-400 hover:text-primary">{copied === 'rem' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}</button>
        </div>
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">{t('platform.settings.capacity')}</h3>
        <p className="text-xs text-slate-500">{t('platform.settings.capacityHint')}</p>
        <select value={capBranch} onChange={(e) => setCapBranch(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white">
          <option value="">{t('platform.settings.pickBranch')}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        {capBranch && (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {STAGES.map((g) => <Field key={g} label={g}><input type="number" min="0" value={(draft.capacity?.[capBranch] || {})[g] || ''} onChange={(e) => setCap(g, e.target.value)} className={inputCls} /></Field>)}
          </div>
        )}
      </section>

      <section className={card}>
        <h3 className="font-bold text-slate-900">{t('platform.settings.reenroll')}</h3>
        <Field label={t('platform.settings.academicYear')} hint={t('platform.settings.academicYearHint')}><input value={draft.academicYear} onChange={(e) => setDraft((d) => ({ ...d, academicYear: e.target.value }))} className={`${inputCls} max-w-xs`} dir="ltr" /></Field>
      </section>

      <button onClick={save} disabled={saving} className={btn.primary}>{saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}{saved ? t('platform.settings.saved') : t('common.save')}</button>
    </div>
  );
}
