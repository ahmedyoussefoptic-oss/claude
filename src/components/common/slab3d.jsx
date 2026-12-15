// The raised "3D slab" look of the stat tiles: a coloured face (Tailwind gradient
// classes) sitting on a darker copy of itself that shows as its thickness, with a
// gloss across the top, a big ghost icon behind and an icon on a lifted disc.
// It tilts and rises on hover and presses down on click. Shared by StatCard and
// the platform Tile so every counter in the system looks the same.

// Face + edge shadow. The darker edge is the same gradient, dimmed.
export function Slab({ gradient, rounded = 'rounded-2xl', clickable, active, children, className = '', ...rest }) {
  return (
    <div className={`relative pb-1.5 group ${className}`} {...rest}>
      <span className={`pointer-events-none absolute inset-x-0 top-2 bottom-0 ${rounded} bg-gradient-to-br ${gradient} brightness-[.68] shadow-[0_14px_22px_-8px_rgba(15,23,42,.35)]`} />
      <div
        className={`relative overflow-hidden ${rounded} bg-gradient-to-br ${gradient} text-white shadow-[inset_0_1px_0_rgba(255,255,255,.45),inset_0_-10px_18px_rgba(0,0,0,.14)] transition-all duration-300 ease-out ${
          clickable ? 'cursor-pointer hover:[transform:perspective(800px)_rotateX(5deg)_translateY(-6px)] active:translate-y-1' : ''
        } ${active ? 'ring-4 ring-white/80 ring-offset-2 ring-offset-slate-200' : ''}`}
      >
        <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent" />
        {children}
      </div>
    </div>
  );
}

// The ghost icon behind the content and the lifted icon disc.
export const SlabGhost = ({ icon: Icon }) => Icon && <Icon className="pointer-events-none absolute -bottom-3 -end-2 w-20 h-20 text-white/15 rotate-12 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6" strokeWidth={1.5} />;
export const SlabDisc = ({ icon: Icon, className = 'w-10 h-10' }) => Icon && (
  <span className={`${className} shrink-0 rounded-xl bg-white/20 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,.5),0_6px_10px_rgba(0,0,0,.22)]`}><Icon className="w-5 h-5" /></span>
);

// A text colour class (text-rose-600) → the tile's gradient; anything else = indigo.
const TONE_GRADIENTS = {
  rose: 'from-rose-500 to-red-600', red: 'from-rose-500 to-red-600', amber: 'from-amber-400 to-orange-500', orange: 'from-orange-400 to-orange-600',
  emerald: 'from-emerald-500 to-teal-600', green: 'from-emerald-500 to-teal-600', teal: 'from-teal-500 to-cyan-600', cyan: 'from-cyan-500 to-sky-600',
  sky: 'from-sky-500 to-blue-600', blue: 'from-sky-500 to-blue-600', indigo: 'from-indigo-500 to-blue-700', violet: 'from-violet-500 to-purple-600',
  purple: 'from-violet-500 to-purple-600', fuchsia: 'from-fuchsia-500 to-pink-600', pink: 'from-pink-500 to-rose-600', primary: 'from-indigo-500 to-blue-700',
};
export const gradientOfTone = (tone) => TONE_GRADIENTS[(String(tone || '').match(/text-([a-z]+)-?\d*/) || [])[1]] || 'from-indigo-500 to-blue-700';
