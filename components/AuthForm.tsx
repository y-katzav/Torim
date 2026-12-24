'use client';
import Link from 'next/link';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { UserRole } from '@/lib/types';
import { Alert, Button, Card, Field, Input } from './ui';

const AUTH_ERRORS: Record<string, string> = {
  'Invalid login credentials': 'אימייל או סיסמה שגויים',
  'Email not confirmed': 'יש לאשר את כתובת האימייל דרך הקישור שנשלח אליכם',
  'User already registered': 'כבר קיים חשבון עם האימייל הזה. נסו להתחבר.',
};
const translate = (msg: string) =>
  AUTH_ERRORS[msg] ?? (msg.toLowerCase().includes('password') ? 'הסיסמה חייבת להכיל לפחות 8 תווים' : 'אירעה שגיאה, נסו שוב');

export function AuthForm({ mode, invite, inviteBusiness, notice }: {
  mode: 'login' | 'signup';
  invite?: string;
  inviteBusiness?: string | null;
  notice?: string;
}) {
  const [role, setRole] = useState<UserRole>('client');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const effectiveRole: UserRole = invite ? 'client' : role;
  const inviteQs = invite ? `?invite=${encodeURIComponent(invite)}` : '';

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email')).trim();
    const password = String(f.get('password'));
    const supabase = supabaseBrowser();

    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setError(translate(error.message));
        setBusy(false);
        return;
      }
      window.location.assign(`/auth/finish${inviteQs}`);
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { role: effectiveRole, full_name: String(f.get('full_name')).trim(), phone: String(f.get('phone') ?? '').trim() },
        emailRedirectTo: `${window.location.origin}/auth/callback${inviteQs}`,
      },
    });
    if (error) {
      setError(translate(error.message));
      setBusy(false);
      return;
    }
    if (data.session) window.location.assign(`/auth/finish${inviteQs}`);
    else {
      setSent(true);
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Card className="space-y-3 text-center">
        <h1 className="text-xl font-semibold">כמעט סיימנו ✉️</h1>
        <p className="text-slate-600">שלחנו אליכם אימייל עם קישור לאישור החשבון. לחצו עליו כדי להשלים את ההרשמה{invite ? ' ולהצטרף לנותן השירות' : ''}.</p>
      </Card>
    );
  }

  return (
    <Card className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{mode === 'login' ? 'התחברות' : 'יצירת חשבון'}</h1>
        {inviteBusiness && (
          <Alert kind="info">הוזמנתם להצטרף ל<strong>{inviteBusiness}</strong>. {mode === 'login' ? 'התחברו' : 'הירשמו'} כדי לאשר את ההזמנה.</Alert>
        )}
        {invite && inviteBusiness === null && <Alert kind="warning">קישור ההזמנה אינו בתוקף או שכבר נוצל.</Alert>}
        {notice && <Alert kind="warning">{notice}</Alert>}
      </div>

      <form onSubmit={onSubmit} className="space-y-4">
        {mode === 'signup' && (
          <>
            {!invite && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-slate-700">אני…</legend>
                <div className="grid grid-cols-2 gap-2">
                  {([['provider', 'נותן שירות', 'מנהל לקוחות ושירותים'], ['client', 'לקוח', 'מקבל שירות']] as const).map(([value, label, sub]) => (
                    <label key={value} className={`cursor-pointer rounded-xl border p-3 text-center ${role === value ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-100' : 'border-slate-300'}`}>
                      <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} className="sr-only" />
                      <span className="block font-medium">{label}</span>
                      <span className="block text-xs text-slate-500">{sub}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <Field label={effectiveRole === 'provider' ? 'שם מלא / שם העסק' : 'שם מלא'}>
              <Input name="full_name" required autoComplete="name" />
            </Field>
            <Field label="טלפון" hint="לא חובה">
              <Input name="phone" type="tel" dir="ltr" autoComplete="tel" className="text-right" />
            </Field>
          </>
        )}
        <Field label="אימייל">
          <Input name="email" type="email" required dir="ltr" autoComplete="email" className="text-right" />
        </Field>
        <Field label="סיסמה" hint={mode === 'signup' ? 'לפחות 8 תווים' : undefined}>
          <Input name="password" type="password" required minLength={mode === 'signup' ? 8 : undefined}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'} dir="ltr" />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
        <Button type="submit" disabled={busy} className="w-full py-2.5">
          {busy ? 'רגע…' : mode === 'login' ? 'התחברות' : 'הרשמה'}
        </Button>
      </form>

      {mode === 'login' && (
        <p className="text-center text-sm">
          <Link className="text-slate-500 hover:underline" href="/forgot-password">שכחתי סיסמה</Link>
        </p>
      )}
      <p className="text-center text-sm text-slate-600">
        {mode === 'login' ? 'אין לכם חשבון? ' : 'כבר יש לכם חשבון? '}
        <Link className="font-medium text-brand-700 hover:underline" href={`/${mode === 'login' ? 'signup' : 'login'}${inviteQs}`}>
          {mode === 'login' ? 'להרשמה' : 'להתחברות'}
        </Link>
      </p>
    </Card>
  );
}
