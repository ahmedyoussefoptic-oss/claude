import { useTranslation } from 'react-i18next';
import { Users, FolderOpen, Hourglass, GraduationCap, UserMinus, CalendarRange, CalendarPlus, CalendarCheck } from 'lucide-react';

// A raised, glossy tile: a coloured slab with a darker "edge" under it, a gloss
// across the top, the icon on a lifted disc and a big ghost icon behind the
// number. It tilts toward the pointer's side on hover and presses down on click.
// from / to = the face gradient, edge = the thickness, glow = the cast shadow.
function Tile3D({ label, value, sub, icon: Icon, from, to, edge, glow, onClick, active, title }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      title={title}
      className={`group relative text-start rounded-2xl p-4 text-white overflow-hidden transition-all duration-300 ease-out enabled:hover:-translate-y-1.5 enabled:hover:[transform:perspective(800px)_rotateX(5deg)_translateY(-6px)] enabled:active:translate-y-1 enabled:active:shadow-none ${onClick ? 'cursor-pointer' : 'cursor-default'} ${active ? 'ring-4 ring-offset-2 ring-offset-slate-50' : ''}`}
      style={{
        background: `linear-gradient(150deg, ${from}, ${to})`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,.45), inset 0 -10px 18px rgba(0,0,0,.14), 0 7px 0 -1px ${edge}, 0 16px 26px -6px ${glow}`,
        ...(active ? { '--tw-ring-color': edge } : {}),
      }}
    >
      <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent" />
      <Icon className="pointer-events-none absolute -bottom-3 -end-2 w-20 h-20 text-white/15 rotate-12 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6" strokeWidth={1.5} />
      <span className="relative flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-white/90 leading-snug">{label}</span>
        <span className="w-9 h-9 shrink-0 rounded-xl bg-white/20 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,.5),0_6px_10px_rgba(0,0,0,.22)]"><Icon className="w-[18px] h-[18px]" /></span>
      </span>
      <span className="relative block text-4xl font-black tabular-nums mt-2 leading-none drop-shadow-[0_3px_3px_rgba(0,0,0,.25)]">{value}</span>
      {sub && <span className="relative block text-[11px] text-white/85 mt-2 leading-snug">{sub}</span>}
    </button>
  );
}

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '0%');

// The whole picture of the new customers in one strip: how many files there are
// and where they stand, and how many are for the second term / the new year.
// `c` = counts (see Leads.jsx); onPick(quick) / onEnroll(kind) apply the filters.
export default function LeadsOverview({ c, quick, enrollFor, onPick, onEnroll }) {
  const { t } = useTranslation();
  const k = (key, vars) => t(`platform.leads.overview.${key}`, vars);
  const fam = (key) => t('headcount.tileSub', { families: c.heads[key].families });
  return (
    <div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pb-2">
        <Tile3D label={k('total')} value={c.total} icon={Users} from="#6366f1" to="#4338ca" edge="#312e81" glow="rgba(67,56,202,.45)" onClick={() => { onPick('ALL'); onEnroll(''); }} active={quick === 'ALL' && !enrollFor}
          sub={fam('total')} title={k('totalHint')} />
        <Tile3D label={k('open')} value={c.open} icon={FolderOpen} from="#38bdf8" to="#0369a1" edge="#075985" glow="rgba(3,105,161,.45)" onClick={() => onPick('OPEN')} active={quick === 'OPEN'}
          sub={`${fam('open')} · ${k('openSub', { n: c.waitlist })}`} title={k('openHint')} />
        <Tile3D label={k('waitlist')} value={c.waitlist} icon={Hourglass} from="#a78bfa" to="#6d28d9" edge="#4c1d95" glow="rgba(109,40,217,.45)" onClick={() => onPick('WAITLIST')} active={quick === 'WAITLIST'}
          sub={`${fam('waitlist')} · ${k('waitlistSub')}`} title={k('waitlistHint')} />
        <Tile3D label={k('enrolled')} value={c.enrolled} icon={GraduationCap} from="#34d399" to="#047857" edge="#065f46" glow="rgba(4,120,87,.45)" onClick={() => onPick('ENROLLED')} active={quick === 'ENROLLED'}
          sub={`${fam('enrolled')} · ${k('rateSub', { p: pct(c.enrolled, c.total) })}`} title={k('enrolledHint')} />
        <Tile3D label={k('lost')} value={c.lost} icon={UserMinus} from="#fb7185" to="#be123c" edge="#881337" glow="rgba(190,18,60,.45)" onClick={() => onPick('LOST')} active={quick === 'LOST'}
          sub={`${fam('lost')} · ${k('rateSub', { p: pct(c.lost, c.total) })}`} title={k('lostHint')} />
        <Tile3D label={t('platform.enrollFor.CURRENT_YEAR')} value={c.currentYear} icon={CalendarCheck} from="#38bdf8" to="#0e7490" edge="#164e63" glow="rgba(14,116,144,.45)" onClick={() => onEnroll(enrollFor === 'CURRENT_YEAR' ? '' : 'CURRENT_YEAR')} active={enrollFor === 'CURRENT_YEAR'}
          sub={`${fam('currentYear')} · ${k('forSub', { p: pct(c.currentYear, c.total) })}`} title={k('forHint')} />
        <Tile3D label={t('platform.enrollFor.TERM2')} value={c.term2} icon={CalendarRange} from="#fbbf24" to="#b45309" edge="#78350f" glow="rgba(180,83,9,.45)" onClick={() => onEnroll(enrollFor === 'TERM2' ? '' : 'TERM2')} active={enrollFor === 'TERM2'}
          sub={`${fam('term2')} · ${k('forSub', { p: pct(c.term2, c.total) })}`} title={k('forHint')} />
        <Tile3D label={t('platform.enrollFor.NEXT_YEAR')} value={c.nextYear} icon={CalendarPlus} from="#2dd4bf" to="#0f766e" edge="#134e4a" glow="rgba(15,118,110,.45)" onClick={() => onEnroll(enrollFor === 'NEXT_YEAR' ? '' : 'NEXT_YEAR')} active={enrollFor === 'NEXT_YEAR'}
          sub={`${fam('nextYear')} · ${k('forSub', { p: pct(c.nextYear, c.total) })}`} title={k('forHint')} />
      </div>
      <p className="text-[11px] text-slate-400 mt-2">{k('reconcile', { total: c.total, open: c.open, enrolled: c.enrolled, lost: c.lost, unq: c.unqualified, none: c.noEnrollFor })}</p>
    </div>
  );
}
