import { useState } from 'react';
import { ChevronDown, ChevronLeft, Info as InfoIcon } from 'lucide-react';

// The pieces of the registration-follow-up dashboard.

export const num = (n) => Number(n || 0).toLocaleString('en-US');
export const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');

// A dashboard panel: a coloured icon chip, the title, an optional action, the body.
export function Panel({ title, icon: Icon, accent = 'sky', hint, action, children, className = '' }) {
  const chip = { sky: 'bg-sky-50 text-sky-600', emerald: 'bg-emerald-50 text-emerald-600', violet: 'bg-violet-50 text-violet-600', amber: 'bg-amber-50 text-amber-600', rose: 'bg-rose-50 text-rose-600', indigo: 'bg-indigo-50 text-indigo-600', teal: 'bg-teal-50 text-teal-600', slate: 'bg-slate-100 text-slate-600' }[accent];
  return (
    <section className={`bg-white rounded-3xl border border-slate-100 shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-12px_rgba(15,23,42,.10)] p-5 md:p-6 ${className}`}>
      <header className="flex items-start justify-between gap-3 mb-5">
        <div className="flex items-start gap-3 min-w-0">
          {Icon && <span className={`w-10 h-10 rounded-2xl grid place-items-center shrink-0 ${chip}`}><Icon className="w-5 h-5" /></span>}
          <div className="min-w-0">
            <h3 className="font-bold text-slate-900 leading-tight">{title}</h3>
            {hint && <p className="text-xs text-slate-400 mt-1 leading-relaxed">{hint}</p>}
          </div>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

// «تفاصيل إضافية»: the secondary figures behind a dropdown.
export function Collapse({ title, count, children, defaultOpen = false, className = '' }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`rounded-2xl border border-slate-100 bg-slate-50/50 ${className}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full flex items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-slate-700 hover:text-slate-900">
        <span className="flex items-center gap-2">{title}{count != null && <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-xs tabular-nums text-slate-500">{count}</span>}</span>
        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="px-4 pb-4 pt-1">{children}</div>}
    </div>
  );
}

// A big figure with its caption (and a note saying what the figure counts). With
// `onClick` it opens the records behind the figure.
export function Stat({ label, value, sub, tone = 'text-slate-900', className = '', onClick }) {
  const body = (
    <>
      <p className="text-[11px] text-slate-500 flex items-center justify-between gap-1">{label}{onClick && <ChevronLeft className="w-3 h-3 text-slate-300 group-hover:text-primary" />}</p>
      <p className={`text-2xl font-extrabold tabular-nums mt-0.5 ${tone}`}>{value}</p>
      {sub && <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{sub}</p>}
    </>
  );
  const cls = `rounded-2xl bg-slate-50/70 border border-slate-100 px-4 py-3 ${className}`;
  return onClick
    ? <button type="button" onClick={onClick} className={`group block w-full text-start ${cls} hover:border-primary/40 hover:bg-white hover:shadow-sm transition`}>{body}</button>
    : <div className={cls}>{body}</div>;
}

// ⓘ with an explanation of a figure (hover or focus).
export function Info({ text }) {
  return <span title={text} tabIndex={0} aria-label={text} className="inline-flex align-middle text-slate-300 hover:text-slate-500 cursor-help"><InfoIcon className="w-3.5 h-3.5" /></span>;
}

// A progress ring with the figure in the middle.
export function Ring({ value = 0, size = 96, stroke = 10, color = '#10b981', track = '#e2e8f0', label, sub, textClass = 'text-slate-900' }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(c * v) / 100} ${c}`} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center leading-none">
        <div><p className={`font-extrabold tabular-nums ${textClass}`} style={{ fontSize: size / 4.2 }}>{label ?? `${Math.round(v)}%`}</p>{sub && <p className="text-[10px] text-slate-400 mt-1">{sub}</p>}</div>
      </div>
    </div>
  );
}

// A donut of the parts of a whole, with its legend.
export function Donut({ parts, size = 150, stroke = 22, center, empty }) {
  const items = parts.filter((p) => p.value > 0);
  const total = items.reduce((a, p) => a + p.value, 0);
  if (!total) return <p className="text-sm text-slate-400 py-6 text-center">{empty}</p>;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const starts = items.map((_, i) => items.slice(0, i).reduce((a, p) => a + (c * p.value) / total, 0));
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f5f9" strokeWidth={stroke} />
          {items.map((p, i) => (
            <circle key={p.key || p.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={stroke} strokeDasharray={`${Math.max(0, (c * p.value) / total - 2)} ${c}`} strokeDashoffset={-starts[i]}><title>{`${p.label}: ${p.value}`}</title></circle>
          ))}
        </svg>
        {center && <div className="absolute inset-0 grid place-items-center text-center leading-tight">{center}</div>}
      </div>
      <ul className="space-y-1.5 text-sm min-w-[140px] flex-1">
        {items.map((p) => (
          <li key={p.key || p.label}>
            <button type="button" disabled={!p.onClick} onClick={p.onClick} className={`w-full flex items-center justify-between gap-3 rounded-lg px-1.5 py-0.5 text-start ${p.onClick ? 'hover:bg-slate-50 cursor-pointer' : 'cursor-default'}`}>
              <span className="flex items-center gap-2 text-slate-700 min-w-0"><i className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: p.color }} /><span className="truncate">{p.label}</span></span>
              <span className="tabular-nums shrink-0"><b className="text-slate-900">{num(p.value)}</b><span className="text-xs text-slate-400 ms-1.5">{pct(p.value, total)}</span></span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Horizontal bars: label, value, share. `colorHex` or a tailwind `color` class.
export function Bars({ rows, total, empty, format }) {
  const max = Math.max(1, ...rows.map((r) => r.max ?? r.value));
  if (!rows.length || !rows.some((r) => r.value)) return empty ? <p className="text-sm text-slate-400 py-4 text-center">{empty}</p> : null;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <div {...(r.onClick ? { role: 'button', tabIndex: 0, onClick: r.onClick, onKeyDown: (e) => { if (e.key === 'Enter') r.onClick(); } } : {})} className={r.onClick ? 'cursor-pointer rounded-lg -mx-1.5 px-1.5 py-0.5 hover:bg-slate-50' : ''}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-slate-700 truncate">{r.label}</span>
            <span className="tabular-nums shrink-0"><b className="text-slate-900">{format ? format(r.value) : num(r.value)}</b>{total ? <span className="text-xs text-slate-400 ms-1.5">{pct(r.value, total)}</span> : null}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 mt-1.5 overflow-hidden"><div className={`h-full rounded-full ${r.color || 'bg-primary'}`} style={{ width: `${Math.max(3, (100 * r.value) / max)}%`, ...(r.colorHex ? { background: r.colorHex } : {}) }} /></div>
          </div>
        </li>
      ))}
    </ul>
  );
}

// A smooth area line of a series (the last months).
export function Spark({ series, color = '#0ea5e9', height = 56 }) {
  const max = Math.max(1, ...series);
  const w = 100;
  const pts = series.map((v, i) => [(w * i) / Math.max(1, series.length - 1), height - 4 - ((height - 10) * v) / max]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      <path d={`${line} L${w},${height} L0,${height} Z`} fill={color} opacity=".12" />
      <path d={line} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// Stars for an average out of 5 (filled by the fraction).
export function Stars({ value, size = 18 }) {
  const v = Math.max(0, Math.min(5, Number(value) || 0));
  return (
    <span className="relative inline-block leading-none align-middle" style={{ fontSize: size, letterSpacing: 1 }} dir="ltr" aria-label={`${v} / 5`}>
      <span className="text-slate-200">★★★★★</span>
      <span className="absolute inset-y-0 start-0 overflow-hidden text-amber-400 whitespace-nowrap" style={{ width: `${(v / 5) * 100}%` }}>★★★★★</span>
    </span>
  );
}
