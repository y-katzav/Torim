'use client';
import { useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { calcCancellationFee, formatILS } from '@/lib/types';
import type { ProviderData } from './useProviderData';

export function SettingsTab({ data, reload, mockPayments }:
  { data: ProviderData; reload: () => Promise<void>; mockPayments: boolean }) {
  const p = data.provider;
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string; section: 'business' | 'terminal' } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!p) return null;

  async function saveBusiness(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const pct = Number(f.get('pct'));
    const hours = Number(f.get('hours'));
    const capRaw = String(f.get('cap')).trim();
    const cap = capRaw === '' ? null : Number(capRaw);
    const name = String(f.get('name')).trim();
    if (!name || name.length > 200) return setMsg({ kind: 'error', text: 'יש להזין שם עסק (עד 200 תווים)', section: 'business' });
    if (!(pct >= 0 && pct <= 100)) return setMsg({ kind: 'error', text: 'אחוז דמי הביטול חייב להיות בין 0 ל-100', section: 'business' });
    if (!Number.isInteger(hours) || hours < 0 || hours > 8760) return setMsg({ kind: 'error', text: 'מספר השעות חייב להיות מספר שלם בין 0 ל-8760', section: 'business' });
    if (cap !== null && !(cap >= 0 && cap <= 100000)) return setMsg({ kind: 'error', text: 'תקרת דמי הביטול לא תקינה', section: 'business' });
    setBusy(true);
    const { error } = await supabaseBrowser().from('providers').update({
      business_name: name, default_cancellation_pct: pct, free_cancel_hours: hours, cancellation_fee_cap: cap,
    }).eq('id', p!.id);
    setBusy(false);
    setMsg(error
      ? { kind: 'error', text: 'השמירה נכשלה', section: 'business' }
      : { kind: 'success', text: 'ההגדרות נשמרו. הן יחולו על תורים חדשים בלבד.', section: 'business' });
    await reload();
  }

  async function saveTerminal(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    const payload = { supplier: String(f.get('supplier')), password: String(f.get('password') ?? ''), clearSavedCards: false };
    let res = await fetch('/api/provider/terminal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    let body = await res.json().catch(() => ({}));
    if (res.status === 409 && body.code === 'SUPPLIER_CHANGE_BLOCKED') {
      if (confirm(`${body.error}\n\nלהמשיך ולהחליף מסוף?`)) {
        res = await fetch('/api/provider/terminal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, clearSavedCards: true }),
        });
        body = await res.json().catch(() => ({}));
      }
    }
    setBusy(false);
    (form.elements.namedItem('password') as HTMLInputElement).value = '';
    setMsg(res.ok
      ? { kind: 'success', text: body.clearedSavedCards ? `פרטי המסוף נשמרו. נוקו ${body.clearedSavedCards} כרטיסים שמורים מהמסוף הקודם.` : 'פרטי המסוף נשמרו', section: 'terminal' }
      : { kind: 'error', text: body.error ?? 'השמירה נכשלה', section: 'terminal' });
    await reload();
  }

  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <Card className="p-6">
        <form onSubmit={saveBusiness} className="space-y-3.5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">פרטי העסק ומדיניות ביטולים</h2>
            <p className="mt-0.5 text-sm leading-relaxed text-slate-500">
              זו המדיניות שהלקוחות רואים ומאשרים לפני שמירת כרטיס. שינוי שלה יחייב לקוחות קיימים לאשר מחדש לפני קביעת תור נוסף.
            </p>
          </div>
          <Field label="שם העסק"><Input name="name" defaultValue={p.business_name} required /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="דמי ביטול (%)"><Input name="pct" type="number" min="0" max="100" step="0.1" inputMode="decimal" defaultValue={p.default_cancellation_pct} required /></Field>
            <Field label="תקרה (₪)" hint="ריק = ללא תקרה"><Input name="cap" type="number" min="0" step="1" inputMode="decimal" defaultValue={p.cancellation_fee_cap ?? ''} /></Field>
          </div>
          <Field label="ביטול חינם עד (שעות לפני התור)"><Input name="hours" type="number" min="0" step="1" inputMode="numeric" defaultValue={p.free_cancel_hours} required /></Field>
          <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm leading-relaxed text-slate-600 ring-1 ring-inset ring-slate-100">
            לדוגמה: שירות ב־{formatILS(200)} שיבוטל פחות מ־{p.free_cancel_hours} שעות לפני המועד
            יחויב ב־<strong className="text-slate-900">{formatILS(calcCancellationFee(200, p.default_cancellation_pct, p.cancellation_fee_cap))}</strong>.
          </p>
          {msg?.section === 'business' && <Alert kind={msg.kind}>{msg.text}</Alert>}
          <Button type="submit" loading={busy} className="min-h-12 w-full text-base sm:w-auto sm:px-8">שמירת הגדרות</Button>
        </form>
      </Card>

      <Card className="p-6">
        <form onSubmit={saveTerminal} className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">מסוף טרנזילה</h2>
            {p.tranzila_supplier && p.has_tranzila_password ? <Badge color="green">מוגדר</Badge> : <Badge color="yellow">לא הוגדר</Badge>}
          </div>
          {mockPayments && (
            <Alert kind="warning">
              המערכת פועלת כרגע <strong>במצב הדגמה</strong> (USE_MOCK_PAYMENTS=true): כרטיסים וחיובים מדומים, ופרטי המסוף אינם בשימוש.
            </Alert>
          )}
          <p className="text-sm text-slate-500">
            הכסף מדמי הביטול נכנס ישירות לחשבון הבנק שלך דרך מסוף הסליקה שלך. פרטים אלה מתקבלים מטרנזילה.
          </p>
          <Field label="שם מסוף (supplier)"><Input name="supplier" dir="ltr" autoCapitalize="none" autoCorrect="off" autoComplete="off" placeholder="mybusiness" defaultValue={p.tranzila_supplier ?? ''} /></Field>
          <Field label="סיסמת API (TranzilaPW)"
            hint={p.has_tranzila_password ? 'סיסמה שמורה ומוצפנת. השאירו ריק כדי לא לשנות.' : 'הסיסמה נשמרת מוצפנת ואינה מוצגת שוב.'}>
            <Input name="password" type="password" dir="ltr" autoComplete="off" placeholder={p.has_tranzila_password ? '••••••••' : ''} />
          </Field>
          {msg?.section === 'terminal' && <Alert kind={msg.kind}>{msg.text}</Alert>}
          <Button type="submit" loading={busy} className="min-h-12 w-full text-base sm:w-auto sm:px-8">שמירת פרטי מסוף</Button>
        </form>
      </Card>
    </div>
  );
}
