import Link from 'next/link';
import { redirect } from 'next/navigation';
import { env, isSupabaseConfigured } from '@/lib/env';
import { getSessionProfile } from '@/lib/supabase/server';

export default async function Home({ searchParams }: PageProps<'/'>) {
  const sp = await searchParams;
  const invite = typeof sp.invite === 'string' ? sp.invite : undefined;
  const { user, profile } = await getSessionProfile();

  if (invite) redirect(user ? `/auth/finish?invite=${encodeURIComponent(invite)}` : `/signup?invite=${encodeURIComponent(invite)}`);
  if (profile) redirect(profile.role === 'provider' ? '/provider' : '/client');

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-6 px-4 text-center">
      <h1 className="text-4xl font-bold text-brand-700">תורים</h1>
      <p className="max-w-xl text-lg text-slate-600">
        ניהול לקוחות, שירותים ותורים לנותני שירות עצמאיים – עם גביית דמי ביטול אוטומטית ישירות למסוף הסליקה שלכם.
      </p>
      {isSupabaseConfigured() ? (
        <div className="flex gap-3">
          <Link href="/signup" className="rounded-lg bg-brand-600 px-5 py-2.5 font-medium text-white hover:bg-brand-700">הרשמה</Link>
          <Link href="/login" className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 font-medium hover:bg-slate-50">התחברות</Link>
        </div>
      ) : (
        <div className="max-w-xl rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          המערכת עדיין לא חוברה ל-Supabase. מלאו את <span dir="ltr">.env.local</span> לפי{' '}
          <span dir="ltr">SETUP.md</span> והריצו <span dir="ltr">npm run check-setup</span> לבדיקה.
        </div>
      )}
      {env.useMockPayments() && isSupabaseConfigured() && (
        <p className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">
          מצב הדגמה – ללא חיובים אמיתיים
        </p>
      )}
    </main>
  );
}
