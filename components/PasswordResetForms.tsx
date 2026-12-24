'use client';
import Link from 'next/link';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { Alert, Button, Card, Field, Input, Logo, PasswordInput } from './ui';

/** Step 1: request a password-reset email. Always shows the same message. */
export function ForgotPasswordForm() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const email = String(new FormData(e.currentTarget).get('email')).trim();
    await supabaseBrowser().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/auth/reset`,
    });
    setBusy(false);
    setSent(true);
  }

  return (
    <Card className="space-y-5 p-6 sm:p-8">
      <div className="flex justify-center"><Logo /></div>
      <div className="space-y-1 text-center">
        <h1 className="text-2xl font-bold text-slate-900">איפוס סיסמה</h1>
        <p className="text-sm text-slate-500">נשלח אליכם קישור לבחירת סיסמה חדשה</p>
      </div>
      {sent ? (
        <Alert kind="success">אם קיים חשבון עם האימייל הזה, נשלח אליו קישור לאיפוס הסיסמה.</Alert>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="אימייל">
            <Input name="email" type="email" required dir="ltr" autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" placeholder="name@example.com" className="text-right" />
          </Field>
          <Button type="submit" loading={busy} className="min-h-12 w-full text-base">
            שליחת קישור לאיפוס
          </Button>
        </form>
      )}
      <p className="text-center text-sm text-slate-600">
        <Link className="font-bold text-brand-700 hover:underline" href="/login">חזרה להתחברות</Link>
      </p>
    </Card>
  );
}

/** Step 2: set a new password (arrives here from the reset email link). */
export function ResetPasswordForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get('password'));
    if (password !== String(f.get('password2'))) return setError('הסיסמאות אינן זהות');
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().auth.updateUser({ password });
    setBusy(false);
    if (error) return setError('עדכון הסיסמה נכשל. ייתכן שהקישור פג תוקף — בקשו קישור חדש.');
    window.location.assign('/auth/finish');
  }

  return (
    <Card className="space-y-5 p-6 sm:p-8">
      <div className="flex justify-center"><Logo /></div>
      <h1 className="text-center text-2xl font-bold text-slate-900">בחירת סיסמה חדשה</h1>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="סיסמה חדשה" hint="לפחות 8 תווים">
          <PasswordInput name="password" required minLength={8} autoComplete="new-password" />
        </Field>
        <Field label="אימות סיסמה">
          <PasswordInput name="password2" required minLength={8} autoComplete="new-password" />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
        <Button type="submit" loading={busy} className="min-h-12 w-full text-base">
          עדכון הסיסמה
        </Button>
      </form>
      <p className="text-center text-sm text-slate-600">
        <Link className="font-bold text-brand-700 hover:underline" href="/forgot-password">שליחת קישור חדש</Link>
      </p>
    </Card>
  );
}
