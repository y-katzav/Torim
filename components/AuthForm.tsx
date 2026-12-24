'use client';
import Link from 'next/link';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { UserRole } from '@/lib/types';
import { Alert, Button, Card, Field, Input, Logo, PasswordInput } from './ui';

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
      <Card className="space-y-4 text-center">
        <div className="flex justify-center"><Logo /></div>
        <span aria-hidden className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-200">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-7">
            <rect x="3" y="5" width="18" height="14" rx="3" />
            <path d="m4 7 8 6 8-6" />
          </svg>
        </span>
        <h1 className="text-xl font-bold text-slate-900">כמעט סיימנו</h1>
        <p className="leading-relaxed text-slate-600">שלחנו אליכם אימייל עם קישור לאישור החשבון. לחצו עליו כדי להשלים את ההרשמה{invite ? ' ולהצטרף לנותן השירות' : ''}.</p>
        <p className="text-sm text-slate-500">לא הגיע? בדקו בתיקיית הספאם.</p>
      </Card>
    );
  }

  return (
    <Card className="space-y-5 p-6 sm:p-8">
      <div className="space-y-4">
        <div className="flex justify-center"><Logo /></div>
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-bold text-slate-900">{mode === 'login' ? 'ברוכים השבים' : 'יצירת חשבון'}</h1>
          <p className="text-sm text-slate-500">
            {mode === 'login' ? 'התחברו כדי לנהל את התורים שלכם' : 'דקה אחת ואתם בפנים'}
          </p>
        </div>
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
                <legend className="mb-2 text-sm font-semibold text-slate-700">אני…</legend>
                <div className="grid grid-cols-2 gap-2">
                  {([['provider', 'נותן שירות', 'מנהל לקוחות ושירותים'], ['client', 'לקוח', 'מקבל שירות']] as const).map(([value, label, sub]) => (
                    <label key={value} className={`cursor-pointer rounded-2xl border p-4 text-center transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-100 ${role === value ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-100' : 'border-slate-300 hover:border-slate-400 hover:bg-slate-50'}`}>
                      <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} className="sr-only" />
                      <span aria-hidden className={`mx-auto mb-2 flex size-10 items-center justify-center rounded-full ${role === value ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5">
                          {value === 'provider'
                            ? <><rect x="3" y="7" width="18" height="13" rx="3" /><path d="M9 7V5a3 3 0 0 1 3-3v0a3 3 0 0 1 3 3v2M3 13h18" /></>
                            : <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></>}
                        </svg>
                      </span>
                      <span className="block font-bold text-slate-800">{label}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">{sub}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <Field label={effectiveRole === 'provider' ? 'שם מלא / שם העסק' : 'שם מלא'}>
              <Input name="full_name" required autoComplete="name" />
            </Field>
            <Field label="טלפון" hint="לא חובה">
              <Input name="phone" type="tel" dir="ltr" autoComplete="tel" inputMode="tel" placeholder="050-0000000" className="text-right" />
            </Field>
          </>
        )}
        <Field label="אימייל">
          <Input name="email" type="email" required dir="ltr" autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" placeholder="name@example.com" className="text-right" />
        </Field>
        <Field label="סיסמה" hint={mode === 'signup' ? 'לפחות 8 תווים' : undefined}>
          <PasswordInput name="password" required minLength={mode === 'signup' ? 8 : undefined}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </Field>
        {error && <Alert kind="error">{error}</Alert>}
        <Button type="submit" loading={busy} className="min-h-12 w-full text-base">
          {mode === 'login' ? 'התחברות' : 'יצירת חשבון'}
        </Button>
      </form>

      {mode === 'login' && (
        <p className="text-center text-sm">
          <Link className="inline-flex min-h-11 items-center px-2 font-medium text-slate-500 hover:text-brand-700 hover:underline" href="/forgot-password">שכחתי סיסמה</Link>
        </p>
      )}
      <p className="text-center text-sm text-slate-600">
        {mode === 'login' ? 'אין לכם חשבון? ' : 'כבר יש לכם חשבון? '}
        <Link className="font-bold text-brand-700 hover:underline" href={`/${mode === 'login' ? 'signup' : 'login'}${inviteQs}`}>
          {mode === 'login' ? 'להרשמה' : 'להתחברות'}
        </Link>
      </p>
    </Card>
  );
}
