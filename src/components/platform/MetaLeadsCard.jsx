import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { httpsCallable } from 'firebase/functions';
import { format } from 'date-fns';
import { Megaphone, Loader2, Link2, Save, RefreshCw, Check, Unplug } from 'lucide-react';
import { functions } from '../../config/firebase';
import { useBranches } from '../../hooks/useOrgData';
import { branchLabel } from '../../config/platform';
import { Field, inputCls, btn } from './ui';

const call = (data) => httpsCallable(functions, 'metaLeadsConfig', { timeout: 300000 })(data).then((r) => r.data);

// «ربط إعلانات ميتا» (the owner only): the Page and its access token, which
// branch each form belongs to, and whether answers are pulled every 5 minutes.
export default function MetaLeadsCard() {
  const { t } = useTranslation();
  const branches = useBranches();
  const [cfg, setCfg] = useState(null);
  const [pageId, setPageId] = useState('');
  const [token, setToken] = useState('');
  const [formBranch, setFormBranch] = useState({});
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  const show = (c) => { setCfg(c); setPageId(c.pageId); setFormBranch(c.formBranch); setEnabled(c.enabled); };
  useEffect(() => { call({ action: 'get' }).then(show).catch((e) => setError(e.message)); }, []);

  const run = async (key, data, done) => {
    setBusy(key);
    setError('');
    setNote('');
    try {
      const c = await call(data);
      show(c);
      done?.(c);
    } catch (e) { setError(e.message); } finally { setBusy(''); }
  };
  const spin = (k, Icon) => (busy === k ? <Loader2 className="w-4 h-4 animate-spin" /> : <Icon className="w-4 h-4" />);

  return (
    <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
      <div>
        <h3 className="font-bold text-slate-900 flex items-center gap-2"><Megaphone className="w-5 h-5 text-primary" />{t('platform.meta.title')}</h3>
        <p className="text-xs text-slate-500 mt-1">{t('platform.meta.hint')}</p>
      </div>

      <details className="text-sm text-slate-700 bg-slate-50 rounded-xl p-3">
        <summary className="cursor-pointer font-medium">{t('platform.meta.how')}</summary>
        <ol className="list-decimal ps-5 mt-2 space-y-1.5 text-xs leading-6">
          {[1, 2, 3, 4, 5].map((i) => <li key={i}>{t(`platform.meta.step${i}`)}</li>)}
        </ol>
      </details>

      <div className="grid sm:grid-cols-2 gap-3">
        <Field label={t('platform.meta.pageId')} hint={cfg?.pageName ? `${t('platform.meta.connected')}: ${cfg.pageName}` : undefined}>
          <input value={pageId} onChange={(e) => setPageId(e.target.value)} inputMode="numeric" dir="ltr" className={inputCls} />
        </Field>
        <Field label={t('platform.meta.token')} hint={cfg?.hasToken ? t('platform.meta.tokenSaved') : t('platform.meta.tokenHint')}>
          <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} dir="ltr" placeholder={cfg?.hasToken ? '••••••••' : ''} className={inputCls} />
        </Field>
      </div>
      <button type="button" disabled={!!busy || !pageId.trim() || !(token.trim() || cfg?.hasToken)} onClick={() => run('connect', { action: 'connect', pageId, token }, (c) => { setToken(''); setNote(t('platform.meta.found', { n: c.forms.length })); })} className={btn.ghost}>
        {spin('connect', Link2)}{t('platform.meta.connect')}
      </button>

      {cfg?.forms.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-800">{t('platform.meta.forms')}</p>
          <p className="text-xs text-slate-500">{t('platform.meta.formsHint')}</p>
          {cfg.forms.map((f) => (
            <div key={f.id} className="flex flex-col sm:flex-row sm:items-center gap-2 border border-slate-100 rounded-xl p-2">
              <p className="flex-1 text-sm text-slate-800">{f.name}{f.status && f.status !== 'ACTIVE' && <span className="ms-2 text-xs text-slate-400">{t('platform.meta.inactive')}</span>}</p>
              <select value={formBranch[f.id] || ''} onChange={(e) => setFormBranch((m) => ({ ...m, [f.id]: e.target.value }))} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white">
                <option value="">{t('platform.meta.noBranch')}</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{branchLabel(b.id, b.name)}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}

      {cfg?.hasToken && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          <label className="flex items-center gap-2 text-sm text-slate-800"><input type="checkbox" className="accent-primary" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />{t('platform.meta.enabled')}</label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!!busy} onClick={() => run('save', { action: 'save', enabled, formBranch }, () => setNote(t('platform.settings.saved')))} className={btn.primary}>{spin('save', Save)}{t('common.save')}</button>
            <button type="button" disabled={!!busy} onClick={() => run('sync', { action: 'sync' }, (c) => { if (!c.result.error) setNote(t('platform.meta.pulled', { n: c.result.added })); })} className={btn.ghost}>{spin('sync', RefreshCw)}{t('platform.meta.syncNow')}</button>
            <button type="button" disabled={!!busy} onClick={() => { if (window.confirm(t('platform.meta.disconnectConfirm'))) run('disconnect', { action: 'disconnect' }); }} className={`${btn.ghost} ms-auto`}>{spin('disconnect', Unplug)}{t('platform.meta.disconnect')}</button>
          </div>
          <p className="text-xs text-slate-500">
            {cfg.lastRunMs ? <>{t('platform.meta.lastRun')}: <span dir="ltr">{format(cfg.lastRunMs, 'yyyy-MM-dd HH:mm')}</span> · </> : null}
            {t('platform.meta.total', { n: cfg.total })}
          </p>
        </div>
      )}

      {note && <p className="text-sm text-emerald-700 flex items-center gap-1.5"><Check className="w-4 h-4" />{note}</p>}
      {(error || cfg?.lastError) && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-100 rounded-xl p-3 break-words">{error || cfg.lastError}</p>}
    </section>
  );
}
