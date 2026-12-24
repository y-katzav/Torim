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
    <main dir="rtl" className="mx-auto max-w-sm space-y-3 p-4">
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        מצב הדגמה – טופס מדומה במקום iframe של טרנזילה. אין חיוב אמיתי. כרטיס שמסתיים ב-0002 יידחה בעת חיוב.
      </div>
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-sm">מספר כרטיס
          <input name="cc" inputMode="numeric" autoComplete="cc-number" dir="ltr" defaultValue="4580 0000 0000 4242"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-sm">תוקף (MM/YY)
            <input name="exp" dir="ltr" autoComplete="cc-exp" defaultValue="12/29" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block text-sm">CVV
            <input name="cvv" dir="ltr" inputMode="numeric" autoComplete="cc-csc" defaultValue="123" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-emerald-600 py-2.5 font-medium text-white disabled:opacity-60">
          {busy ? 'מאמת…' : 'שמירת כרטיס (ללא חיוב)'}
        </button>
      </form>
    </main>
  );
}
