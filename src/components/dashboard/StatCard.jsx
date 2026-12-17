import { useNavigate } from 'react-router-dom';
import { useNavy } from '../../stores/useDesignStore';
import { Slab, SlabGhost, SlabDisc } from '../common/slab3d';

// The counter tile used across the system: a raised 3D slab in the given
// gradient (see common/slab3d.jsx).
export default function StatCard({ title, value, icon: Icon, trend, trendLabel, sub, gradient = 'from-sky-500 to-blue-600', to, onClick }) {
  const navigate = useNavigate();
  const navy = useNavy();
  const clickable = !!to || !!onClick;
  const go = () => (onClick ? onClick() : navigate(to));

  return (
    <Slab
      gradient={gradient}
      rounded={navy ? 'rounded-3xl' : 'rounded-2xl'}
      clickable={clickable}
      onClick={clickable ? go : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } } : undefined}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      className={clickable ? 'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-2xl transition-transform duration-300 hover:-translate-y-0.5' : ''}
    >
      <SlabGhost icon={Icon} />
      <div className={`relative flex items-start justify-between gap-3 ${navy ? 'p-5' : 'p-5'}`}>
        <div className="min-w-0">
          <p className="text-sm font-medium text-white/90 mb-1 leading-snug break-words">{title}</p>
          <h3 className="text-4xl font-black tabular-nums leading-none drop-shadow-[0_3px_3px_rgba(0,0,0,.25)]">{value}</h3>
          {trend != null && (
            <div className="mt-2 flex items-center gap-1.5">
              <span className="text-sm font-semibold text-white">{trend > 0 ? '+' : ''}{trend}%</span>
              <span className="text-xs text-white/75">{trendLabel}</span>
            </div>
          )}
          {sub && !trend && <p className="text-xs text-white/80 mt-2 leading-snug">{sub}</p>}
        </div>
        <SlabDisc icon={Icon} className="w-12 h-12" />
      </div>
    </Slab>
  );
}
