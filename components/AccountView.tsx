'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { formatDateTime } from '@/lib/types';
import { Alert, Avatar, Badge, Button, Card, Field, Input, PasswordInput } from './ui';

export type AccountInfo = {
  fullName: string;
  email: string;
  phone: string;
  roleLabel: string;
  createdAt: string;
  lastSignInAt: string | null;
  dashboardHref: string;
  phoneHint: string;
};

type Msg = { kind: 'success' | 'error'; text: string } | null;

/** Personal area shared by providers and clients: profile, login details, password. */
export function AccountView({ info, children }: { info: AccountInfo; children?: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Avatar name={info.fullName || info.email} className="size-14 text-lg" />
          <div className="space-y-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">האזור האישי</h1>
            <p className="text-sm text-slate-500">
              {info.fullName || info.email} · <Badge color="blue">{info.roleLabel}</Badge>
            </p>
          </div>
        </div>
        <Link href={info.dashboardHref}
          className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-brand-700 transition hover:bg-brand-50">
          → חזרה ללוח הבקרה
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <ProfileCard info={info} />
        <LoginCard info={info} />
      </div>
      {children}
    </div>
  );
}

function ProfileCard({ info }: { info: AccountInfo }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const fullName = String(f.get('full_name')).trim();
    const phone = String(f.get('phone')).trim();
    if (!fullName) return setMsg({ kind: 'error', text: 'יש להזין שם' });
    setBusy(true);
    setMsg(null);
    const db = supabaseBrowser();
    const { data: { user } } = await db.auth.getUser();
    const { error } = user
      ? await db.from('profiles').update({ full_name: fullName.slice(0, 200), phone: phone || null }).eq('id', user.id)
      : { error: new Error('no session') };
    setBusy(false);
    if (error) return setMsg({ kind: 'error', text: 'השמירה נכשלה. נסו שוב.' });
    setMsg({ kind: 'success', text: 'הפרטים נשמרו' });
    router.refresh();
  }

  return (
    <Card className="space-y-4">
      <h2 className="font-bold text-slate-900">פרטים אישיים</h2>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="שם מלא">
          <Input name="full_name" defaultValue={info.fullName} required maxLength={200} autoComplete="name" />
        </Field>
        <Field label="טלפון" hint={info.phoneHint}>
          <Input name="phone" defaultValue={info.phone} type="tel" dir="ltr" inputMode="tel" autoComplete="tel"
            maxLength={30} placeholder="050-0000000" className="text-right" />
        </Field>
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        <Button type="submit" loading={busy}>שמירת פרטים</Button>
      </form>
    </Card>
  );
}

function LoginCard({ info }: { info: AccountInfo }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const current = String(f.get('current'));
    const next = String(f.get('password'));
    if (next !== String(f.get('password2'))) return setMsg({ kind: 'error', text: 'הסיסמאות החדשות אינן זהות' });
    if (next === current) return setMsg({ kind: 'error', text: 'הסיסמה החדשה זהה לנוכחית' });
    setBusy(true);
    setMsg(null);
    const db = supabaseBrowser();
    // Confirm the current password first, so an unattended open session can't change it.
    const { error: authError } = await db.auth.signInWithPassword({ email: info.email, password: current });
    if (authError) {
      setBusy(false);
      return setMsg({ kind: 'error', text: 'הסיסמה הנוכחית שגויה' });
    }
    const { error } = await db.auth.updateUser({ password: next });
    setBusy(false);
    if (error) return setMsg({ kind: 'error', text: 'עדכון הסיסמה נכשל. ייתכן שהסיסמה החדשה קצרה או חלשה מדי.' });
    form.reset();
    setMsg({ kind: 'success', text: 'הסיסמה עודכנה' });
  }

  return (
    <Card className="space-y-4">
      <h2 className="font-bold text-slate-900">פרטי התחברות</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-slate-500">אימייל</dt>
        <dd className="font-medium text-slate-800" dir="ltr" style={{ textAlign: 'right' }}>{info.email}</dd>
        <dt className="text-slate-500">סוג חשבון</dt>
        <dd className="font-medium text-slate-800">{info.roleLabel}</dd>
        <dt className="text-slate-500">נרשמת</dt>
        <dd className="font-medium text-slate-800">{formatDateTime(info.createdAt)}</dd>
        {info.lastSignInAt && (
          <>
            <dt className="text-slate-500">התחברות אחרונה</dt>
            <dd className="font-medium text-slate-800">{formatDateTime(info.lastSignInAt)}</dd>
          </>
        )}
      </dl>
      <p className="text-xs leading-relaxed text-slate-500">כתובת האימייל משמשת להתחברות ואי אפשר לשנות אותה כאן.</p>

      <form onSubmit={onSubmit} className="space-y-4 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-bold text-slate-800">שינוי סיסמה</h3>
        <Field label="סיסמה נוכחית">
          <PasswordInput name="current" required autoComplete="current-password" />
        </Field>
        <Field label="סיסמה חדשה" hint="לפחות 8 תווים">
          <PasswordInput name="password" required minLength={8} autoComplete="new-password" />
        </Field>
        <Field label="אימות סיסמה חדשה">
          <PasswordInput name="password2" required minLength={8} autoComplete="new-password" />
        </Field>
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        <Button type="submit" variant="secondary" loading={busy}>עדכון סיסמה</Button>
      </form>
    </Card>
  );
}
