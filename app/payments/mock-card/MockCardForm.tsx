'use client';
import { useState } from 'react';

const notifyParent = (status: 'success' | 'fail', last4?: string) =>
  window.parent?.postMessage({ type: 'torim:payment-method', status, last4 }, window.location.origin);

export function MockCardForm({ state }: { state: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const digits = String(f.get('cc')).replace(/\D/g, '');
    const [mm, yy] = String(f.get('exp')).split('/').map((s) => s.trim());
    if (digits.length < 12) return setError('מספר כרטיס לא תקין');
    if (!/^(0[1-9]|1[0-2])$/.test(mm ?? '') || !/^\d{2}$/.test(yy ?? '')) return setError('תוקף בפורמט MM/YY');
    setBusy(true);
    setError(null);
    // Only the last 4 digits leave this page — like the real iframe, the full number is never sent to our server.
    const res = await fetch('/api/payments/tranzila/callback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mock: '1', pc_state: state, ccno: digits.slice(-4), expmonth: mm, expyear: yy }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok && data.ok) notifyParent('success', data.last4);
    else setError('שמירת הכרטיס נכשלה' + (data.error ? ` (${data.error})` : ''));
  }

  return (
    <main dir="rtl" className="mx-auto max-w-sm space-y-4 p-4">
      <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
        <strong>מצב הדגמה</strong> – טופס מדומה במקום דף הסליקה של טרנזילה. אין חיוב אמיתי.
        כרטיס שמסתיים ב־<span dir="ltr">0002</span> יידחה בעת חיוב, לבדיקת מסלול הכשל.
      </div>
      <form onSubmit={submit} className="space-y-3.5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="block space-y-1.5 text-sm font-semibold text-slate-700">מספר כרטיס
          <input name="cc" inputMode="numeric" autoComplete="cc-number" dir="ltr" defaultValue="4580 0000 0000 4242"
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base font-normal tracking-wide outline-none transition hover:border-slate-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-100" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1.5 text-sm font-semibold text-slate-700">תוקף (MM/YY)
            <input name="exp" dir="ltr" inputMode="numeric" autoComplete="cc-exp" defaultValue="12/29"
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base font-normal outline-none transition hover:border-slate-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-100" />
          </label>
          <label className="block space-y-1.5 text-sm font-semibold text-slate-700">CVV
            <input name="cvv" dir="ltr" inputMode="numeric" autoComplete="cc-csc" defaultValue="123"
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base font-normal outline-none transition hover:border-slate-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-100" />
          </label>
        </div>
        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">{error}</p>
        )}
        <button disabled={busy} aria-busy={busy || undefined}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white shadow-sm shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60">
          {busy && (
            <svg aria-hidden viewBox="0 0 24 24" fill="none" className="size-4 animate-spin">
              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
              <path d="M22 12a10 10 0 0 0-10-10v3a7 7 0 0 1 7 7h3Z" fill="currentColor" />
            </svg>
          )}
          {busy ? 'מאמת…' : 'שמירת כרטיס (ללא חיוב)'}
        </button>
        <p className="text-center text-xs text-slate-500">במערכת האמיתית הפרטים מוזנים בדף המאובטח של טרנזילה ואינם מגיעים לשרת שלנו.</p>
      </form>
    </main>
  );
}
