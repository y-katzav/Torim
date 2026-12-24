'use client';
import { useEffect, useId, useRef, useState } from 'react';

/* ---------- Brand ---------- */

export function LogoMark({ className = 'size-9' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-bl from-brand-500 to-brand-700 text-white shadow-sm shadow-brand-600/30 ${className}`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-[62%]">
        <rect x="3" y="5" width="18" height="16" rx="3" />
        <path d="M3 10h18M8 3v4M16 3v4" />
        <path d="m9.5 15.5 2 2 3.5-4" />
      </svg>
    </span>
  );
}

export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark className={size === 'lg' ? 'size-12 rounded-2xl' : 'size-9'} />
      <span className={`font-bold tracking-tight text-brand-800 ${size === 'lg' ? 'text-4xl' : 'text-xl'}`}>תורים</span>
    </span>
  );
}

/* ---------- Buttons ---------- */

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white shadow-sm shadow-brand-600/25 hover:bg-brand-700 active:bg-brand-800 disabled:bg-brand-400 disabled:shadow-none',
  secondary: 'bg-white text-slate-800 border border-slate-300 hover:border-slate-400 hover:bg-slate-50 active:bg-slate-100 disabled:opacity-50',
  danger: 'bg-red-600 text-white shadow-sm shadow-red-600/25 hover:bg-red-700 active:bg-red-800 disabled:bg-red-300 disabled:shadow-none',
  ghost: 'text-brand-700 hover:bg-brand-50 active:bg-brand-100 disabled:opacity-50',
};

export function Spinner({ className = 'size-4' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" className={`animate-spin ${className}`}>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
      <path d="M22 12a10 10 0 0 0-10-10v3a7 7 0 0 1 7 7h3Z" fill="currentColor" />
    </svg>
  );
}

export function Button({ variant = 'primary', loading = false, className = '', children, disabled, ...props }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${VARIANT[variant]} ${className}`}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

/* ---------- Forms ---------- */

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold text-slate-700">{label}</span>
      {children}
      {hint && <span className="block text-xs leading-relaxed text-slate-500">{hint}</span>}
    </label>
  );
}

const CONTROL =
  'w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 shadow-sm shadow-slate-900/[0.02] outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-100 disabled:bg-slate-50 disabled:text-slate-500 sm:text-sm';

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${CONTROL} ${props.className ?? ''}`} />;
}

export function PasswordInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="relative block">
      <Input {...props} type={visible ? 'text' : 'password'} dir="ltr" className={`pl-12 ${props.className ?? ''}`} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'הסתרת הסיסמה' : 'הצגת הסיסמה'}
        aria-pressed={visible}
        className="absolute left-1 top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
      >
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5">
          <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
          <circle cx="12" cy="12" r="3" />
          {visible && <path d="m4 4 16 16" />}
        </svg>
      </button>
    </span>
  );
}

export function Select({ className = '', children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block">
      <select {...props} className={`${CONTROL} appearance-none ps-3.5 pe-10 ${className}`}>
        {children}
      </select>
      <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
        className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-slate-400">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </span>
  );
}

/* ---------- Surfaces ---------- */

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_8px_24px_-16px_rgb(15_23_42/0.18)] ${className}`}>
      {children}
    </div>
  );
}

const BADGE = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  yellow: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  gray: 'bg-slate-100 text-slate-600 ring-slate-200',
  blue: 'bg-brand-50 text-brand-700 ring-brand-100',
};
export function Badge({ color = 'gray', children }: { color?: keyof typeof BADGE; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${BADGE[color]}`}>
      {children}
    </span>
  );
}

const ALERT_ICON: Record<string, React.ReactNode> = {
  info: <path d="M12 11v5m0-9h.01" />,
  error: <path d="m9 9 6 6m0-6-6 6" />,
  success: <path d="m8.5 12.5 2.5 2.5 4.5-5.5" />,
  warning: <path d="M12 8v5m0 3h.01" />,
};

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'error' | 'success' | 'warning'; children: React.ReactNode }) {
  const cls = {
    info: 'bg-brand-50 text-brand-800 border-brand-100',
    error: 'bg-red-50 text-red-800 border-red-200',
    success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    warning: 'bg-amber-50 text-amber-900 border-amber-200',
  }[kind];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-relaxed ${cls}`}>
      <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 size-4.5 shrink-0">
        <circle cx="12" cy="12" r="9" />
        {ALERT_ICON[kind]}
      </svg>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/* ---------- Modal (bottom sheet on mobile) ---------- */

export function Modal({ open, onClose, title, children }:
  { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      className="m-auto max-h-[92dvh] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-3xl p-0 shadow-2xl max-sm:mb-0 max-sm:w-full max-sm:rounded-b-none"
    >
      <div className="sticky top-0 flex items-center justify-between gap-3 border-b border-slate-100 bg-white/95 px-5 py-3 backdrop-blur">
        <h2 id={titleId} className="text-lg font-bold text-slate-900">{title}</h2>
        <button
          onClick={onClose}
          aria-label="סגירה"
          className="-me-2 inline-flex size-11 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
        >
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-5">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="p-5">{open && children}</div>
    </dialog>
  );
}

/* ---------- Tabs (segmented control) ---------- */

export function Tabs<T extends string>({ tabs, active, onChange }:
  { tabs: { id: T; label: string; count?: number; alert?: boolean }[]; active: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" aria-label="אזורי ניהול" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((t) => {
        const selected = active === t.id;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(t.id)}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
              selected
                ? 'bg-brand-600 text-white shadow-sm shadow-brand-600/25'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            {t.label}
            {t.count != null && t.count > 0 && (
              <span className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                t.alert
                  ? 'bg-amber-400 text-amber-950'
                  : selected ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'
              }`}>
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Empty / loading states ---------- */

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 px-6 py-10 text-center">
      <span aria-hidden className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-500">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="size-6">
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
      </span>
      <p className="font-bold text-slate-800">{title}</p>
      {children && <div className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-500">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function SkeletonCards({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-busy="true" aria-label="טוען" className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="size-12 shrink-0 animate-pulse rounded-2xl bg-slate-100" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-1/3 animate-pulse rounded bg-slate-100" />
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-slate-100" />
          </div>
          <div className="hidden h-10 w-24 animate-pulse rounded-xl bg-slate-100 sm:block" />
        </div>
      ))}
    </div>
  );
}

/* ---------- People & dates ---------- */

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function Avatar({ name, className = 'size-11 text-sm' }: { name: string; className?: string }) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)!) % 360;
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold ${className}`}
      style={{ backgroundColor: `hsl(${hash} 65% 92%)`, color: `hsl(${hash} 55% 32%)` }}
    >
      {initials(name)}
    </span>
  );
}

const dayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric' });
const weekdayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'short' });
const monthFmt = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' });

/** Compact calendar block for a booking: weekday / day-of-month / month + time. */
export function DateBlock({ iso, tone = 'brand' }: { iso: string; tone?: 'brand' | 'amber' | 'slate' }) {
  const d = new Date(iso);
  const cls = {
    brand: 'bg-brand-50 text-brand-800 ring-brand-100',
    amber: 'bg-amber-50 text-amber-900 ring-amber-200',
    slate: 'bg-slate-100 text-slate-600 ring-slate-200',
  }[tone];
  return (
    <div className={`flex w-16 shrink-0 flex-col items-center rounded-2xl px-2 py-2 text-center ring-1 ring-inset ${cls}`}>
      <span className="text-[11px] font-semibold leading-tight">{weekdayFmt.format(d)}</span>
      <span className="text-xl font-extrabold leading-tight">{dayFmt.format(d)}</span>
      <span className="text-[11px] leading-tight">{monthFmt.format(d)} · <span dir="ltr">{timeFmt.format(d)}</span></span>
    </div>
  );
}

/* ---------- Dashboard bits ---------- */

export function Stat({ label, value, hint, tone = 'default', onClick }:
  { label: string; value: React.ReactNode; hint?: string; tone?: 'default' | 'amber' | 'green'; onClick?: () => void }) {
  const valueCls = { default: 'text-slate-900', amber: 'text-amber-700', green: 'text-emerald-700' }[tone];
  const body = (
    <>
      <span className="block text-xs font-semibold text-slate-500">{label}</span>
      <span className={`mt-1 block text-2xl font-extrabold leading-none ${valueCls}`}>{value}</span>
      {hint && <span className="mt-1.5 block text-xs text-slate-500">{hint}</span>}
    </>
  );
  const cls = 'rounded-2xl border border-slate-200/90 bg-white p-4 text-start shadow-[0_1px_2px_rgb(15_23_42/0.04)]';
  return onClick
    ? <button onClick={onClick} className={`${cls} transition hover:border-brand-200 hover:shadow-md`}>{body}</button>
    : <div className={cls}>{body}</div>;
}

/** Numbered progress steps, e.g. policy consent → card → booking. */
export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-start" aria-label={`שלב ${current + 1} מתוך ${steps.length}`}>
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className={`flex items-start ${i < steps.length - 1 ? 'flex-1' : ''}`} aria-current={active ? 'step' : undefined}>
            <span className="flex flex-col items-center gap-1.5 text-center">
              <span className={`flex size-8 items-center justify-center rounded-full text-sm font-bold ring-2 ring-inset transition ${
                done ? 'bg-emerald-500 text-white ring-emerald-500'
                : active ? 'bg-brand-600 text-white ring-brand-600'
                : 'bg-white text-slate-400 ring-slate-200'
              }`}>
                {done ? (
                  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                    <path d="m5 13 4 4L19 7" />
                  </svg>
                ) : i + 1}
              </span>
              <span className={`max-w-24 text-xs leading-tight ${active ? 'font-bold text-slate-800' : done ? 'font-medium text-slate-600' : 'text-slate-400'}`}>
                {label}
              </span>
            </span>
            {i < steps.length - 1 && (
              <span aria-hidden className={`mx-2 mt-4 h-0.5 flex-1 rounded ${done ? 'bg-emerald-400' : 'bg-slate-200'}`} />
            )}
          </li>
        );
      })}
    </ol>
  );
}
