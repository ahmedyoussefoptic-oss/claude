import { cleanNationalId } from '../utils/leadStudents';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { School, Loader2, CheckCircle2, Plus, Trash2, AlertTriangle, MessageCircleQuestion, UserPlus, Search, UserCheck } from 'lucide-react';
import { functions } from '../config/firebase';
import { useBranches, useDepartments } from '../hooks/useOrgData';
import { STAGES } from '../config/complaintTypes';
import { LEAD_SOURCES, isSpecialBranch, branchLabel } from '../config/platform';
import PublicHeader from '../components/common/PublicHeader';
import HeardFromField from '../components/platform/HeardFromField';
import EnrollForField from '../components/platform/EnrollForField';
import IdScanButton from '../components/common/IdScanButton';

const inputCls = 'w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary';
const emptyStudent = () => ({ name: '', nationalId: '', gender: '', birthDate: '', grade: '', curriculum: '', currentSchool: '' });

// Public enrollment inquiry (/join?branch=<id>&src=CAMPAIGN&c=<campaign>&ref=<referrer>):
// from the website, ad campaigns, a branch QR code or a parent's referral
// link. A branch's link (?branch=) fixes the branch. Opens (or adds to) the
// family's file in العملاء الجدد.
export default function JoinInquiry() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const branches = useBranches();
  const departments = useDepartments();
  const lockedBranch = params.get('branch') || '';
  const [form, setForm] = useState({ parentName: '', parentNationalId: '', phone: '', email: '', district: '', branch: lockedBranch, preferredContact: 'CALL', heardFrom: params.get('h') || '', heardFromSub: params.get('h') ? params.get('hs') || '' : '', enrollFor: '' });
  // On a branch's own link: registering, or only asking a question (the family meets an administrative officer).
  const [inquiry, setInquiry] = useState(false);
  const [students, setStudents] = useState([emptyStudent()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  // Branch link: has the family visited before? If so its file is looked up by mobile or parent ID.
  const [visited, setVisited] = useState('');
  const [key, setKey] = useState('');
  const [looking, setLooking] = useState(false);
  const [found, setFound] = useState(null);
  const [manual, setManual] = useState(false);
  const [picked, setPicked] = useState([]);
  const returning = !!lockedBranch && visited === 'BEFORE' && !!found;
  // «Visited before» with nothing looked up yet: only the search box shows.
  const searching = !!lockedBranch && visited === 'BEFORE' && !found && !manual;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setStudent = (i, k, v) => setStudents((l) => l.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  // Only what the card gave replaces what was typed.
  const fillStudent = (i, c) => setStudents((l) => l.map((s, j) => (j === i ? { ...s, name: c.name || s.name, nationalId: cleanNationalId(c.nationalId) || s.nationalId } : s)));

  const restart = () => { setFound(null); setManual(false); setPicked([]); setError(null); setStudents((l) => (l.length ? l : [emptyStudent()])); };

  const lookup = async () => {
    setLooking(true);
    setError(null);
    try {
      const { data } = await httpsCallable(functions, 'joinReturningLookup')({ key });
      if (data.found) {
        setFound(data);
        setPicked(data.students.map((s) => s.ref));
        setStudents([]);
      } else {
        setManual(true);
        setError(t('join.lookup.notFound'));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLooking(false);
    }
  };

  useEffect(() => {
    const prev = document.title;
    document.title = t('join.pageTitle');
    return () => { document.title = prev; };
  }, [t]);

  const submit = async (e) => {
    e.preventDefault();
    if (searching) { if (key.trim()) lookup(); return; }
    if (returning && !picked.length && !students.length) { setError(t('join.lookup.pickOne')); return; }
    setBusy(true);
    setError(null);
    try {
      const src = params.get('src');
      let source = LEAD_SOURCES.includes(src) ? src : (params.get('ref') ? 'REFERRAL' : 'WEBSITE');
      // A link that fixes the branch (?branch=) is the branch's own link given to parents there: a branch visit, not the website.
      if (lockedBranch && source === 'WEBSITE') source = 'WALK_IN';
      const { data } = await httpsCallable(functions, 'submitLeadInquiry')({
        ...form, students, source, campaign: params.get('c') || '', ref: params.get('ref') || '',
        ...(returning ? { returning: true, key, studentRefs: picked } : {}),
        visitedBefore: !!lockedBranch && visited === 'BEFORE',
        // Registered through the branch's own link: the family is at the branch, so reception sees the visit now.
        walkIn: !!lockedBranch && source === 'WALK_IN',
        inquiry: inquiry && !!lockedBranch && source === 'WALK_IN',
      });
      setDone(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const card = 'w-full max-w-2xl bg-white p-6 md:p-8 rounded-2xl shadow-xl shadow-slate-200/50 border border-slate-100';
  return (
    <div className="relative min-h-screen bg-slate-50 flex flex-col">
      <PublicHeader width="max-w-2xl" title={t('join.title')} icon={School} />
      <main className="relative z-10 flex-1 flex flex-col items-center p-4 md:p-6 gap-4">
        <h1 className="public-title text-2xl md:text-3xl font-bold text-primary mt-4 text-center flex items-center gap-2"><School className="w-8 h-8" />{t('join.title')}</h1>
        <p className="text-sm text-slate-500 text-center max-w-lg">{t('join.subtitle')}</p>
        {done ? (
          <div className={`${card} text-center`}>
            <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4"><CheckCircle2 className="w-7 h-7" /></div>
            <h2 className="text-xl font-bold text-slate-900 mb-2">{t('join.doneTitle')}</h2>
            <p className="text-sm text-slate-600">{done.walkIn ? t(inquiry ? 'join.doneInquiry' : 'join.doneWalkIn') : done.existing ? t('join.doneExisting') : t('join.doneBody')}</p>
            {done.queueNo && (
              <div className="mt-4 mx-auto w-40 rounded-2xl bg-rose-600 text-white py-3 shadow-lg">
                <p className="text-xs opacity-90">{t('join.queueLabel')}</p>
                <p className="text-5xl font-black tabular-nums leading-tight">{done.queueNo}</p>
              </div>
            )}
            {done.queueNo && <p className="text-xs text-slate-500 mt-2">{t('join.queueHint')}</p>}
            <p className="font-mono font-bold text-lg mt-3" dir="ltr">{done.code}</p>
          </div>
        ) : (
          <form onSubmit={submit} className={`${card} space-y-5`}>
            {lockedBranch && (
              <fieldset>
                <legend className="block text-sm font-medium text-slate-700 mb-1">{t('join.purpose.title')}</legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[[false, UserPlus, 'register'], [true, MessageCircleQuestion, 'inquiry']].map(([v, Icon, k]) => (
                    <label key={k} className={`flex items-start gap-2 px-3 py-2.5 rounded-xl border text-sm cursor-pointer ${inquiry === v ? 'border-primary bg-primary/5 text-primary font-medium' : 'border-slate-200 text-slate-700'}`}>
                      <input type="radio" name="purpose" checked={inquiry === v} onChange={() => { setInquiry(v); if (v) setForm((f) => ({ ...f, enrollFor: '' })); }} className="accent-primary mt-1" />
                      <span><span className="flex items-center gap-1.5"><Icon className="w-4 h-4" />{t(`join.purpose.${k}`)}</span><span className="block text-[11px] font-normal text-slate-500 mt-0.5">{t(`join.purpose.${k}Hint`)}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {lockedBranch && (
              <fieldset>
                <legend className="block text-sm font-medium text-slate-700 mb-1">{t('join.visit.title')} *</legend>
                <div className="grid grid-cols-2 gap-2">
                  {[['FIRST', 'first'], ['BEFORE', 'before']].map(([v, k]) => (
                    <label key={v} className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm cursor-pointer ${visited === v ? 'border-primary bg-primary/5 text-primary font-medium' : 'border-slate-200 text-slate-700'}`}>
                      <input type="radio" name="visited" required checked={visited === v} onChange={() => { setVisited(v); restart(); }} className="accent-primary" />
                      {t(`join.visit.${k}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {lockedBranch && visited === 'BEFORE' && !found && (
              <div className="border border-slate-100 bg-slate-50/60 rounded-xl p-3 space-y-2">
                <label htmlFor="join-key" className="block text-sm font-medium text-slate-700">{t('join.lookup.label')}</label>
                <div className="flex gap-2">
                  <input id="join-key" inputMode="numeric" dir="ltr" placeholder="05xxxxxxxx" maxLength={15} value={key} onChange={(e) => setKey(cleanNationalId(e.target.value))} className={inputCls} />
                  <button type="button" onClick={lookup} disabled={looking || key.length < 9} className="shrink-0 px-4 bg-primary text-white rounded-xl text-sm font-medium flex items-center gap-1.5 disabled:opacity-50">{looking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}{t('join.lookup.button')}</button>
                </div>
                {!manual && <button type="button" onClick={() => { setManual(true); setError(null); }} className="text-xs text-primary underline">{t('join.lookup.manual')}</button>}
              </div>
            )}
            {returning && (
              <section className="border border-emerald-200 bg-emerald-50/60 rounded-xl p-3 space-y-2">
                <h2 className="text-sm font-bold text-slate-800 flex items-center gap-1.5"><UserCheck className="w-4 h-4 text-emerald-600" />{t('join.lookup.found')}</h2>
                <p className="text-sm text-slate-700">{t('platform.leads.form.parentName')}: <b>{found.parentName}</b></p>
                {found.lastVisitDay && <p className="text-xs text-slate-500">{t('join.lookup.lastVisit')}: <span dir="ltr">{found.lastVisitDay}</span></p>}
                {found.students.length > 0 && <p className="text-xs text-slate-500">{t('join.lookup.pick')}</p>}
                {found.students.map((s) => (
                  <label key={s.ref} className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm cursor-pointer">
                    <input type="checkbox" className="accent-primary" checked={picked.includes(s.ref)} onChange={(e) => setPicked((l) => (e.target.checked ? [...l, s.ref] : l.filter((r) => r !== s.ref)))} />
                    <span className="flex-1">{s.name || s.grade}</span>
                    {s.grade && <span className="text-xs text-slate-500">{s.grade}</span>}
                    {s.idTail && <span className="text-xs font-mono text-slate-400" dir="ltr">•••{s.idTail}</span>}
                  </label>
                ))}
                <button type="button" onClick={() => { restart(); setManual(true); setStudents([emptyStudent()]); }} className="text-xs text-primary underline">{t('join.lookup.edit')}</button>
              </section>
            )}
            {!searching && !(lockedBranch && inquiry) && <EnrollForField required value={form.enrollFor} onChange={(enrollFor) => setForm((f) => ({ ...f, enrollFor }))} />}
            {!searching && !returning && (
              <section className="space-y-3">
                <h2 className="text-sm font-bold text-slate-800">{t('join.parent')}</h2>
                <IdScanButton label={t('join.scan.parent')} onRead={(c) => setForm((f) => ({ ...f, parentName: c.name || f.parentName, parentNationalId: cleanNationalId(c.nationalId).slice(0, 10) || f.parentNationalId }))} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">{t('platform.leads.form.parentName')} *</label><input required value={form.parentName} onChange={set('parentName')} className={inputCls} /></div>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">{t('join.parentId')}{lockedBranch ? ' *' : ''}</label><input required={!!lockedBranch} inputMode="numeric" dir="ltr" pattern="[12][0-9]{9}" title={t('join.parentIdHint')} maxLength={10} value={form.parentNationalId} onChange={(e) => setForm((f) => ({ ...f, parentNationalId: cleanNationalId(e.target.value) }))} className={inputCls} /></div>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">{t('platform.leads.form.phone')} *</label><input required inputMode="tel" dir="ltr" placeholder="05xxxxxxxx" value={form.phone} onChange={set('phone')} className={inputCls} /></div>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">{t('join.email')}</label><input type="email" dir="ltr" placeholder="name@example.com" value={form.email} onChange={set('email')} className={inputCls} /></div>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">{t('platform.leads.form.district')} *</label><input required value={form.district} onChange={set('district')} className={inputCls} /></div>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">{t('join.branch')} *</label><select required value={form.branch} onChange={set('branch')} disabled={!!lockedBranch && branches.some((b) => b.id === lockedBranch)} className={`${inputCls} disabled:bg-slate-50 disabled:text-slate-700`}><option value="">—</option>{branches.map((b) => <option key={b.id} value={b.id} style={isSpecialBranch(b.id) ? { color: '#6d28d9', fontWeight: 600 } : undefined}>{branchLabel(b.id, t(`businessData.branches.${b.id}`, b.name))}</option>)}</select>{isSpecialBranch(form.branch) && <span className="inline-block mt-1.5 px-2 py-0.5 rounded-md border text-xs font-medium bg-violet-50 text-violet-700 border-violet-200">{t('join.specialEd')}</span>}</div>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">{t('platform.leads.form.preferredContact')} *</label><select required value={form.preferredContact} onChange={set('preferredContact')} className={inputCls}>{['CALL', 'WHATSAPP'].map((c) => <option key={c} value={c}>{t(`platform.leads.contact.${c}`)}</option>)}</select></div>
                  {!params.get('h') && <HeardFromField required ads={params.get('src') === 'CAMPAIGN' || !!params.get('c')} value={form.heardFrom} sub={form.heardFromSub} onChange={(heardFrom, heardFromSub) => setForm((f) => ({ ...f, heardFrom, heardFromSub }))} inputCls={inputCls} />}
                </div>
              </section>
            )}
            {!searching && (
              <section className="space-y-3">
                {!returning && <h2 className="text-sm font-bold text-slate-800">{t('join.students')}</h2>}
                {students.map((s, i) => (
                  <div key={i} className="border border-slate-100 rounded-xl p-3 grid grid-cols-2 gap-2">
                    <div className="col-span-2"><IdScanButton label={t('join.scan.student')} onRead={(c) => fillStudent(i, c)} /></div>
                    <div className="col-span-2"><label className="block text-xs text-slate-600 mb-1">{t('platform.leads.form.studentName')} *</label><input required value={s.name} onChange={(e) => setStudent(i, 'name', e.target.value)} className={inputCls} /><p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-2 py-1.5 mt-1.5 leading-relaxed">{t('join.studentNameNote')}</p></div>
                    <div className="col-span-2"><label className="block text-xs text-slate-600 mb-1">{t('join.studentIdRequired')} *</label><input required minLength={10} inputMode="numeric" maxLength={15} value={s.nationalId} onChange={(e) => setStudent(i, 'nationalId', cleanNationalId(e.target.value))} className={inputCls} dir="ltr" /></div>
                    <div><label className="block text-xs text-slate-600 mb-1">{t('join.currentGrade')} *</label><select required value={s.grade} onChange={(e) => setStudent(i, 'grade', e.target.value)} className={inputCls}><option value="">—</option>{STAGES.map((g) => <option key={g} value={g}>{g}</option>)}</select></div>
                    <div><label className="block text-xs text-slate-600 mb-1">{t('platform.leads.form.curriculum')} *</label><select required value={s.curriculum} onChange={(e) => setStudent(i, 'curriculum', e.target.value)} className={inputCls}><option value="">—</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
                    <div><label className="block text-xs text-slate-600 mb-1">{t('platform.leads.form.gender')} *</label><select required value={s.gender} onChange={(e) => setStudent(i, 'gender', e.target.value)} className={inputCls}><option value="">—</option><option value="M">{t('platform.gender.M')}</option><option value="F">{t('platform.gender.F')}</option></select></div>
                    <div><label className="block text-xs text-slate-600 mb-1">{t('platform.leads.form.birthDate')} *</label><input required type="date" value={s.birthDate} onChange={(e) => setStudent(i, 'birthDate', e.target.value)} className={inputCls} /></div>
                    <div className="col-span-2 flex items-end gap-2">
                      <div className="flex-1"><label className="block text-xs text-slate-600 mb-1">{t('platform.leads.form.currentSchool')} *</label><input required value={s.currentSchool} onChange={(e) => setStudent(i, 'currentSchool', e.target.value)} className={inputCls} /></div>
                      {(students.length > 1 || returning) && <button type="button" onClick={() => setStudents((l) => l.filter((_, j) => j !== i))} className="p-2.5 text-rose-500"><Trash2 className="w-4 h-4" /></button>}
                    </div>
                  </div>
                ))}
                {students.length < 6 && <button type="button" onClick={() => setStudents((l) => [...l, emptyStudent()])} className="w-full py-2.5 border-2 border-dashed border-primary/30 rounded-xl text-sm text-primary flex items-center justify-center gap-1 hover:bg-primary/5"><Plus className="w-4 h-4" />{t(returning ? 'join.lookup.addChild' : 'platform.leads.form.addStudent')}</button>}
              </section>
            )}
            {error && <p className="text-sm text-red-600 flex items-center gap-1"><AlertTriangle className="w-4 h-4" />{error}</p>}
            {!searching && <button disabled={busy} className="w-full py-3 bg-primary text-white rounded-xl font-medium flex items-center justify-center gap-2 disabled:opacity-60">{busy && <Loader2 className="w-4 h-4 animate-spin" />}{t(returning ? 'join.lookup.submit' : 'join.submit')}</button>}
            <p className="text-[11px] text-slate-400 text-center">{t('join.privacy')}</p>
          </form>
        )}
      </main>
    </div>
  );
}
