import { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Search, Plus, ChevronLeft, Loader2, Package, Link2 } from 'lucide-react';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';
import LostFoundDetails from '../components/lostFound/LostFoundDetails';
import LostFoundForm from '../components/lostFound/LostFoundForm';
import useAuthStore from '../stores/useAuthStore';
import { useBranches, useItemCategories } from '../hooks/useOrgData';
import { ITEM_STATUS_BADGE } from '../config/lostFound';
import ReminderButton from '../components/common/ReminderButton';
import MessageStatusIndicators from '../components/common/MessageStatusIndicators';
import { scopeConstraints } from '../utils/scope';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import PageHero from '../components/common/PageHero';

const FILTER_IDS = ['ALL', 'UNCLAIMED', 'SEARCHING', 'MATCHED', 'RETURNED'];

export default function LostFound() {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'ar' ? ar : enUS;
  const { userData } = useAuthStore();
  const branches = useBranches();
  const itemCategories = useItemCategories();
  const location = useLocation();
  const [selectedItem, setSelectedItem] = useState(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [publicLinkOnly, setPublicLinkOnly] = useState(false);

  // Dashboard KPI cards deep-link here with ?filter=UNCLAIMED / ?filter=RETURNED.
  useEffect(() => {
    const filter = new URLSearchParams(location.search).get('filter');
    if (filter) setStatusFilter(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

  // Keeps the open detail drawer's item in sync with live Firestore data —
  // otherwise it stays frozen at whatever it was when first opened.
  useEffect(() => {
    if (!selectedItem) return;
    const fresh = items.find((it) => it.id === selectedItem.id);
    setSelectedItem(fresh || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  // Opens the linked item (?openId=<doc id> — notification clicks and any
  // future share links) once it shows up in the branch-scoped live list.
  // One-time via the ref so closing the drawer afterward doesn't reopen it.
  const openedFromLinkRef = useRef(false);
  useEffect(() => {
    if (openedFromLinkRef.current) return;
    const openId = new URLSearchParams(location.search).get('openId');
    if (!openId) return;
    const match = items.find((it) => it.id === openId);
    if (match) {
      setSelectedItem(match);
      openedFromLinkRef.current = true;
    }
  }, [items, location.search]);

  useEffect(() => {
    if (!userData) return;
    const constraints = [orderBy('createdAt', 'desc')];
    constraints.unshift(...scopeConstraints(userData));
    const q = query(collection(db, 'lostFoundItems'), ...constraints);
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setItems(snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
      setLoading(false);
    });
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userData?.access, userData?.branch, userData?.branches?.join(','), userData?.recordScope]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter === 'PENDING') { if (item.status === 'RETURNED') return false; } else if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (publicLinkOnly && item.source !== 'PARENT_PORTAL') return false;
      if (search) {
        const term = search.toLowerCase();
        const haystack = `${item.itemCode} ${item.itemName} ${item.reporterName || ''} ${item.studentName || ''}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [items, search, statusFilter, publicLinkOnly, userData]);

  const reportTypeName = (id) => t(`lostFoundCommon.reportTypes.${id}`, id);
  const categoryName = (id) => itemCategories.find((c) => c.id === id)?.name || id;
  const branchName = (id) => branches.find((b) => b.id === id)?.name || id;

  return (
    <div className="max-w-7xl mx-auto">
      <div className="mb-6">
      <PageHero
        title={t('lostFound.title')}
        subtitle={t('lostFound.subtitle')}
        facts={[
          { label: t('hero.total'), value: items.length },
          { label: t('hero.searching'), value: items.filter((x) => x.status !== 'RETURNED').length, tone: 'amber' },
          { label: t('hero.returned'), value: items.filter((x) => x.status === 'RETURNED').length, tone: 'green' },
        ]}
        pill={t('hero.shown', { count: filteredItems.length })}
        actions={(
          <button onClick={() => setShowNewForm(true)} className="px-4 py-2.5 bg-primary text-white rounded-xl hover:bg-primary-dark font-medium text-sm transition-colors shadow-sm flex items-center gap-2">
            <Plus className="w-4 h-4" />
            {t('lostFound.newRecord')}
          </button>
        )}
      />
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden flex flex-col min-h-[400px]">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-4 items-center justify-between bg-slate-50/50">
          <div className="relative w-full sm:w-96">
            <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
              <Search className="w-5 h-5" />
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('lostFound.searchPlaceholder')}
              className="block w-full pr-10 pl-3 py-2 border border-slate-200 rounded-xl bg-white text-slate-900 focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors outline-none text-sm"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
            {FILTER_IDS.map((id) => (
              <button
                key={id}
                onClick={() => setStatusFilter(id)}
                className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors ${statusFilter === id ? 'bg-primary text-white font-medium' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {t(`lostFound.filters.${id}`)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPublicLinkOnly((v) => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors border ${
                publicLinkOnly ? 'bg-primary text-white border-primary font-medium' : 'text-slate-600 border-transparent hover:bg-slate-100'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              {t('common.publicLinkOnly')}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto flex-1">
          {loading ? (
            <div className="h-full flex items-center justify-center p-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : (
            <table className="w-full text-right">
              <thead className="bg-slate-50 text-slate-500 text-sm border-b border-slate-100">
                <tr>
                  <th className="px-6 py-4 font-medium whitespace-nowrap">{t('lostFound.recordNumber')}</th>
                  <th className="px-6 py-4 font-medium whitespace-nowrap">{t('lostFound.reportType')}</th>
                  <th className="px-6 py-4 font-medium whitespace-nowrap">{t('lostFound.item')}</th>
                  <th className="px-6 py-4 font-medium whitespace-nowrap">{t('common.branch')}</th>
                  <th className="px-6 py-4 font-medium whitespace-nowrap">{t('common.date')}</th>
                  <th className="px-6 py-4 font-medium whitespace-nowrap">{t('common.status')}</th>
                  <th className="px-6 py-4 font-medium whitespace-nowrap">{t('complaintsList.parentMessages')}</th>
                  <th className="px-6 py-4"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors cursor-pointer group" onClick={() => setSelectedItem(item)}>
                    <td className="px-6 py-4 font-medium text-slate-900" dir="ltr">
                      <div className="flex items-center gap-2">
                        {item.itemCode}
                        {item.source === 'PARENT_PORTAL' && (
                          <span title={t('lostFound.submittedViaPublicLink')} className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary/10 text-primary shrink-0">
                            <Link2 className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-slate-600 flex items-center gap-2">
                      <Package className="w-4 h-4 text-slate-400" />
                      {reportTypeName(item.reportType)}
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-slate-900">{item.itemName}</div>
                      <div className="text-slate-500 text-xs mt-0.5">{categoryName(item.category)}</div>
                    </td>
                    <td className="px-6 py-4 text-slate-600">{branchName(item.branch)}</td>
                    <td className="px-6 py-4 text-slate-600" dir="ltr">
                      {item.createdAt ? format(item.createdAt.toDate(), 'PP p', { locale: dateLocale }) : ''}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium border ${ITEM_STATUS_BADGE[item.status]}`}>
                        {t(`statuses.lostFound.${item.status}`, item.status)}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <MessageStatusIndicators
                        record={item}
                        showResolution={item.status === 'RETURNED'}
                      />
                    </td>
                    <td className="px-6 py-4 text-left">
                      <div className="flex items-center justify-end gap-1">
                        <ReminderButton kind="lostFound" record={item} />
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 group-hover:text-primary group-hover:bg-primary/10 transition-colors">
                          <ChevronLeft className="w-5 h-5" />
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredItems.length === 0 && (
                  <tr>
                    <td colSpan="8" className="px-6 py-12 text-center text-slate-500">
                      {t('lostFound.noResults')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {selectedItem && (
        <LostFoundDetails item={selectedItem} onClose={() => setSelectedItem(null)} />
      )}

      {showNewForm && (
        <LostFoundForm onClose={() => setShowNewForm(false)} />
      )}
    </div>
  );
}
