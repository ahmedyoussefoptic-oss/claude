import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { BookOpenCheck, Plus, Loader2, CalendarDays, Clock, ArrowRight, Pencil, Lock, Unlock, Trash2, Users, UserCheck, ClipboardList, Layers, LayoutDashboard, FolderOpen, FolderInput, FolderMinus } from 'lucide-react';
import PageHero from '../components/common/PageHero';
import { useBranches } from '../hooks/useOrgData';
import { callSupport, time12, allPrograms, typeLabel, typeStyle } from '../config/support';
import ProgramsEditor from '../components/support/ProgramsEditor';
import SupportOverview from '../components/support/SupportOverview';
import CycleEditor from '../components/support/CycleEditor';
import SupportStudents from '../components/support/SupportStudents';
import SupportGroups, { SupportProgramTypes } from '../components/support/SupportGroups';
import SupportGroupPage from '../components/support/SupportGroupPage';
import SupportSupervisors from '../components/support/SupportSupervisors';
import SupportAttendance from '../components/support/SupportAttendance';
import SupportDashboard from '../components/support/SupportDashboard';
import { FolderCard, FoldersEditor, AddToFolder, foldTotals } from '../components/support/SupportFolders';
import { Pill, btn } from '../components/platform/ui';

export const weekdaysText = (t, list) => (list || []).map((w) => t(`support.weekdays.${w}`)).join(' و');

// «برامج الدعم»: the cycles of remedial / enrichment classes; one opens in
// its follow-up board, students, groups, supervisors and attendance.
export default function SupportPrograms() {
  const { t } = useTranslation();
  const branches = useBranches();
  const branchName = (b) => branches.find((x) => x.id === b)?.name || b;
  const [params, setParams] = useSearchParams();
  const openId = params.get('openId');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [programsOpen, setProgramsOpen] = useState(false);
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => callSupport('supportList', {}).then(setData).catch((err) => setError(err.message)), []);
  useEffect(() => { load(); }, [load]);

  // A folder («مجلد») groups cycles; `folder` in the address opens one.
  const folderParam = params.get('folder') || '';
  const keep = (p) => (folderParam ? { folder: folderParam, ...p } : p);
  if (openId) return <CycleDetails id={openId} branchName={branchName} folders={data?.folders || []} onBack={() => { setParams(keep({})); load(); }} groupId={params.get('group')} prog={params.get('prog')}
    openProg={(p) => setParams(keep(p ? { openId, prog: p } : { openId }))}
    openGroup={(g, p) => setParams(keep({ openId, ...(p ? { prog: p } : {}), ...(g ? { group: g } : {}) }))} />;
  const all = data?.cycles || [];
  const folders = data?.folders || [];
  const folder = folderParam ? folders.find((f) => f.id === folderParam) : null;
  const list = folder ? all.filter((c) => c.folderId === folder.id) : all;
  const loose = all.filter((c) => !c.folderId);
  const total = list.reduce((n, c) => n + (c.counts.total || 0), 0);
  const ft = foldTotals(list);
  const takeOut = async (c) => {
    if (!window.confirm(t('support.folders.takeOutConfirm', { title: c.title, name: folder.name }))) return;
    try { await callSupport('supportSetFolder', { folderId: '', cycleIds: [c.id] }); load(); } catch (err) { window.alert(err.message); }
  };
  const cards = (items, inFolder) => (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
      {items.map((c) => <CycleCard key={c.id} c={c} branchName={branchName} onOpen={() => setParams(keep({ openId: c.id }))} onTakeOut={inFolder && c.canManage ? () => takeOut(c) : null} />)}
    </div>
  );
  return (
    <div className="space-y-4">
      {folder ? (
        <PageHero icon={FolderOpen} title={folder.name} subtitle={folder.note || t('support.folders.pageHint')}
          facts={[
            { label: t('support.facts.cycles'), value: ft.cycles },
            { label: t('support.facts.students'), value: ft.students, tone: 'amber' },
            { label: t('support.facts.consented'), value: ft.consented, tone: 'green' },
            { label: t('support.card.withdrawn'), value: ft.withdrawn },
            { label: t('support.card.notConsented'), value: ft.notConsented, tone: 'red' },
          ]}
          actions={(
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setParams({})} className="px-4 py-2 bg-white/90 border border-slate-200 text-slate-800 rounded-xl text-sm flex items-center gap-2"><ArrowRight className="w-4 h-4" />{t('support.folders.back')}</button>
              {all.some((c) => c.canManage) && <button type="button" onClick={() => setAdding(true)} className="px-4 py-2 bg-white/90 border border-slate-200 text-slate-800 rounded-xl text-sm flex items-center gap-2"><FolderInput className="w-4 h-4" />{t('support.folders.addCycles')}</button>}
              {data?.canCreate && <button type="button" onClick={() => setCreating(true)} className="px-4 py-2 bg-primary text-white rounded-xl text-sm flex items-center gap-2"><Plus className="w-4 h-4" />{t('support.newCycle')}</button>}
            </div>
          )}
        />
      ) : (
        <PageHero icon={BookOpenCheck} title={t('support.title')} subtitle={t('support.subtitle')}
          facts={[
            { label: t('support.facts.cycles'), value: list.length },
            { label: t('support.facts.students'), value: total, tone: 'amber' },
            { label: t('support.facts.consented'), value: list.reduce((n, c) => n + (c.counts.CONSENTED || 0), 0), tone: 'green' },
          ]}
          actions={(data?.canCreate || data?.canPrograms) && (
            <div className="flex flex-wrap gap-2">
              {data.canFolders && <button type="button" onClick={() => setFoldersOpen(true)} className="px-4 py-2 bg-white/90 border border-slate-200 text-slate-800 rounded-xl text-sm flex items-center gap-2"><FolderOpen className="w-4 h-4" />{t('support.folders.button')}</button>}
              {data.canPrograms && <button type="button" onClick={() => setProgramsOpen(true)} className="px-4 py-2 bg-white/90 border border-slate-200 text-slate-800 rounded-xl text-sm flex items-center gap-2"><Layers className="w-4 h-4" />{t('support.progs.button')}</button>}
              {data.canCreate && <button type="button" onClick={() => setCreating(true)} className="px-4 py-2 bg-primary text-white rounded-xl text-sm flex items-center gap-2"><Plus className="w-4 h-4" />{t('support.newCycle')}</button>}
            </div>
          )}
        />
      )}
      {list.length > 0 && <SupportOverview branchName={branchName} reloadKey={data} only={folder ? list.map((c) => c.id) : null} />}
      {error ? <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-rose-600">{error}</div>
        : !data ? <div className="flex justify-center p-16"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
          : folderParam && !folder ? <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">{t('support.folders.missing')} <button type="button" onClick={() => setParams({})} className="text-primary underline">{t('support.folders.back')}</button></div>
            : folder ? (list.length ? cards(list, true) : <div className="bg-white border border-dashed border-amber-300 rounded-2xl p-10 text-center text-slate-500">{t('support.folders.empty')}</div>)
              : !all.length && !folders.length ? <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">{t('support.empty')}</div>
                : (
                  <>
                    {folders.length > 0 && (
                      <section className="space-y-2">
                        <h3 className="text-sm font-bold text-slate-700 flex items-center gap-1.5"><FolderOpen className="w-4 h-4 text-amber-600" />{t('support.folders.title')}</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                          {folders.map((f) => <FolderCard key={f.id} folder={f} cycles={all.filter((c) => c.folderId === f.id)} onOpen={() => setParams({ folder: f.id })} />)}
                        </div>
                      </section>
                    )}
                    {loose.length > 0 && (
                      <section className="space-y-2">
                        {folders.length > 0 && <h3 className="text-sm font-bold text-slate-700">{t('support.folders.loose')}</h3>}
                        {cards(loose, false)}
                      </section>
                    )}
                  </>
                )}
      {programsOpen && <ProgramsEditor onClose={() => setProgramsOpen(false)} onSaved={() => { setProgramsOpen(false); load(); }} />}
      {foldersOpen && <FoldersEditor folders={folders} cycles={all} onClose={() => setFoldersOpen(false)} onSaved={() => { setFoldersOpen(false); load(); }} />}
      {adding && folder && <AddToFolder folder={folder} cycles={all} folders={folders} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
      {creating && <CycleEditor folders={folders} defaultFolder={folder?.id || ''} onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); setParams(keep({ openId: id })); }} />}
    </div>
  );
}

// One cycle on the programmes page (or in a folder).
function CycleCard({ c, branchName, onOpen, onTakeOut }) {
  const { t } = useTranslation();
  return (
    <div className="bg-white border border-slate-200 rounded-2xl hover:border-primary/40 hover:shadow-sm transition flex flex-col">
      <button type="button" onClick={onOpen} className="text-start p-4 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="font-bold text-slate-900">{c.title}</p>
          <Pill className={c.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}>{t(`support.cycleStatus.${c.status}`)}</Pill>
        </div>
        <p className="text-xs text-slate-500 mt-1">{c.branches.length ? c.branches.map(branchName).join('، ') : t('common.allBranches')}</p>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 mt-2">
          <span className="flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5 text-primary" /><span dir="ltr">{c.startDay} → {c.endDay}</span></span>
          <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-primary" />{weekdaysText(t, c.weekdays)} <span dir="ltr">{time12(c.startTime)}–{time12(c.endTime)}</span></span>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-3 text-[11px]">
          {allPrograms().filter((p) => p.builtin || c.counts[p.id]).map((p) => <Pill key={p.id} className={typeStyle(p.id)}>{typeLabel(p.id)}: {c.counts[p.id] || 0}</Pill>)}
          <Pill className="bg-emerald-50 text-emerald-700 border-emerald-200">{t('support.status.CONSENTED')}: {c.counts.CONSENTED || 0}</Pill>
          {(c.counts.PENDING_CONSENT || 0) > 0 && <Pill className="bg-amber-50 text-amber-800 border-amber-200">{t('support.status.PENDING_CONSENT')}: {c.counts.PENDING_CONSENT}</Pill>}
        </div>
        {/* Who left the programme: withdrawn, and parents who did not consent (declined / pledge). */}
        <div className="grid grid-cols-2 gap-2 mt-3">
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-1.5 flex items-center justify-between text-xs"><span className="text-slate-600">{t('support.card.withdrawn')}</span><b className="text-slate-800 tabular-nums">{c.counts.WITHDRAWN || 0}</b></div>
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-1.5 flex items-center justify-between text-xs"><span className="text-rose-700">{t('support.card.notConsented')}</span><b className="text-rose-800 tabular-nums">{(c.counts.DECLINED || 0) + (c.counts.PLEDGE_SENT || 0) + (c.counts.PLEDGE_SIGNED || 0)}</b></div>
        </div>
      </button>
      {onTakeOut && <button type="button" onClick={onTakeOut} className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500 hover:text-rose-600 hover:bg-rose-50/50 flex items-center gap-1.5 rounded-b-2xl"><FolderMinus className="w-3.5 h-3.5" />{t('support.folders.takeOut')}</button>}
    </div>
  );
}

// A cycle's name as typed back to delete it: spaces, dashes, diacritics,
// Arabic letter forms (أ/إ/آ→ا، ة→ه، ى→ي) and digits don't count.
const titleKey = (x) => String(x || '').normalize('NFKC')
  .replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
  .replace(/[\s\-\u2010-\u2015_.،,«»"'()]+/g, '').toLowerCase();

function CycleDetails({ id, branchName, folders, onBack, groupId, prog, openProg, openGroup }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(groupId || prog ? 'groups' : 'dashboard');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => callSupport('supportGet', { id }).then((r) => { setData(r); setError(null); }).catch((err) => setError(err.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const groupName = useMemo(() => Object.fromEntries((data?.groups || []).map((g) => [g.id, g.name])), [data]);

  if (error) return <div className="space-y-3"><button type="button" onClick={onBack} className="text-sm text-primary flex items-center gap-1"><ArrowRight className="w-4 h-4" />{t('support.back')}</button><div className="bg-red-50 text-red-600 text-sm rounded-xl p-3">{error}</div></div>;
  if (!data) return <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>;
  const c = data.cycle;
  const setStatus = async (action) => { setBusy(true); try { await callSupport('supportAction', { id, action, studentIds: [] }); await load(); } catch (err) { window.alert(err.message); } finally { setBusy(false); } };
  // An active cycle asks for its title typed back; a closed one a plain yes.
  const remove = async () => {
    let confirmTitle = '';
    if (c.status === 'ACTIVE') {
      const typed = window.prompt(t('support.deleteActiveConfirm', { title: c.title, n: data.students.length }));
      if (typed === null) return;
      if (titleKey(typed) !== titleKey(c.title)) { window.alert(t('support.deleteTitleMismatch')); return; }
      confirmTitle = typed.trim();
    } else if (!window.confirm(t('support.deleteConfirm', { title: c.title, n: data.students.length }))) return;
    setBusy(true);
    try { await callSupport('supportDeleteCycle', { id, confirmTitle }); onBack(); } catch (err) { window.alert(err.message); setBusy(false); }
  };
  const openedGroup = groupId && data.groups.find((g) => g.id === groupId);
  if (openedGroup) return <SupportGroupPage data={data} group={openedGroup} branchName={branchName} reload={load} onBack={() => openGroup(null, prog || openedGroup.type)} />;
  const tabs = [['dashboard', LayoutDashboard], ['students', Users], ['groups', Layers], ...(c.canManage ? [['supervisors', UserCheck]] : []), ['attendance', ClipboardList]];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button type="button" onClick={onBack} className="text-sm text-primary flex items-center gap-1 mb-1"><ArrowRight className="w-4 h-4" />{t('support.back')}</button>
          <h2 className="text-xl font-bold text-slate-900 flex flex-wrap items-center gap-2">{c.title}<Pill className={c.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}>{t(`support.cycleStatus.${c.status}`)}</Pill></h2>
          <p className="text-sm text-slate-500"><span dir="ltr">{c.startDay} → {c.endDay}</span> · {weekdaysText(t, c.weekdays)} <span dir="ltr">{time12(c.startTime)}–{time12(c.endTime)}</span> · {t('support.sessionsN', { n: c.sessions.length })} · {c.branches.length ? c.branches.map(branchName).join('، ') : t('common.allBranches')}</p>
        </div>
        {c.canManage && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setEditing(true)} className={btn.ghost}><Pencil className="w-4 h-4" />{t('support.edit')}</button>
            {c.status === 'ACTIVE'
              ? <button type="button" disabled={busy} onClick={() => { if (window.confirm(t('support.closeConfirm'))) setStatus('close'); }} className={btn.ghost}><Lock className="w-4 h-4" />{t('support.close')}</button>
              : <button type="button" disabled={busy} onClick={() => setStatus('open')} className={btn.ghost}><Unlock className="w-4 h-4" />{t('support.reopen')}</button>}
            <button type="button" disabled={busy} onClick={remove} className={`${btn.ghost} text-rose-700 border-rose-200 hover:bg-rose-50`}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}{t('support.deleteCycle')}</button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-1 bg-white rounded-xl border border-slate-100 shadow-sm p-1 w-fit max-w-full">
        {tabs.map(([k, Icon]) => <button key={k} type="button" onClick={() => { setTab(k); if (k === 'groups' && prog) openProg(null); }} className={`px-4 py-2 rounded-lg text-sm flex items-center gap-1.5 ${tab === k ? 'bg-primary text-white' : 'text-slate-600 hover:bg-slate-100'}`}><Icon className="w-4 h-4" />{t(`support.tabs.${k}`)}</button>)}
      </div>
      {tab === 'dashboard' && <SupportDashboard data={data} branchName={branchName} groupName={groupName} reload={load} />}
      {tab === 'students' && <SupportStudents data={data} branchName={branchName} groupName={groupName} reload={load} />}
      {tab === 'groups' && (prog
        ? <SupportGroups data={data} type={prog} branchName={branchName} reload={load} onBack={() => openProg(null)} onOpen={(g) => openGroup(g, prog)} />
        : <SupportProgramTypes data={data} onOpen={openProg} branchName={branchName} reload={load} />)}
      {tab === 'supervisors' && c.canManage && <SupportSupervisors data={data} branchName={branchName} reload={load} />}
      {tab === 'attendance' && <SupportAttendance data={data} groupName={groupName} branchName={branchName} />}
      {editing && <CycleEditor initial={c} folders={folders} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />}
    </div>
  );
}
