import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Logo } from '@/components/ui';
import { env, isSupabaseConfigured } from '@/lib/env';
import { getSessionProfile } from '@/lib/supabase/server';

const FEATURES = [
  {
    title: 'תורים בלי רדיפה אחרי הודעות',
    text: 'מזמינים לקוח בקישור אחד, והוא קובע תור בעצמו מהטלפון — בלי הלוך־ושוב בוואטסאפ.',
    icon: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="3" />
        <path d="M3 10h18M8 3v4M16 3v4M9 15h3" />
      </>
    ),
  },
  {
    title: 'דמי ביטול שנגבים באמת',
    text: 'הלקוח שומר כרטיס ומאשר מדיניות ביטולים מראש. ביטול מאוחר או אי־הגעה — החיוב מתבצע בלחיצה אחת.',
    icon: (
      <>
        <path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z" />
        <path d="m9 12 2 2 4-4.5" />
      </>
    ),
  },
  {
    title: 'הכסף ישירות אליכם',
    text: 'החיוב עובר למסוף הסליקה שלכם בטרנזילה, לחשבון הבנק שלכם. פרטי הכרטיס לא נשמרים אצלנו.',
    icon: (
      <>
        <rect x="2.5" y="6" width="19" height="13" rx="3" />
        <path d="M2.5 10.5h19M6 15.5h4" />
      </>
    ),
  },
];

const STEPS = [
  'נרשמים ומגדירים שירותים ומדיניות ביטולים',
  'שולחים ללקוח קישור הזמנה בוואטסאפ',
  'הלקוח שומר כרטיס, מאשר מדיניות — וקובע תורים',
];

export default async function Home({ searchParams }: PageProps<'/'>) {
  const sp = await searchParams;
  const invite = typeof sp.invite === 'string' ? sp.invite : undefined;
  const { user, profile } = await getSessionProfile();

  if (invite) redirect(user ? `/auth/finish?invite=${encodeURIComponent(invite)}` : `/signup?invite=${encodeURIComponent(invite)}`);
  if (profile) redirect(profile.role === 'provider' ? '/provider' : '/client');

  const configured = isSupabaseConfigured();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4">
        <Logo />
        {configured && (
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold text-brand-700 transition hover:bg-brand-50"
          >
            התחברות
          </Link>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center px-4 pb-16 pt-8 text-center sm:pt-14">
        <h1 className="max-w-2xl text-4xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-5xl">
          התורים מתנהלים לבד.
          <span className="block bg-gradient-to-l from-brand-600 to-emerald-600 bg-clip-text text-transparent">
            גם דמי הביטול.
          </span>
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">
          ניהול לקוחות, שירותים ותורים לנותני שירות עצמאיים — עם גביית דמי ביטול אוטומטית
          ישירות למסוף הסליקה שלכם.
        </p>

        {configured ? (
          <>
            <div className="mt-8 flex w-full max-w-sm flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row">
              <Link
                href="/signup"
                className="inline-flex min-h-12 items-center justify-center rounded-2xl bg-brand-600 px-8 py-3 font-bold text-white shadow-lg shadow-brand-600/25 transition hover:bg-brand-700 active:bg-brand-800"
              >
                יצירת חשבון
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-12 items-center justify-center rounded-2xl border border-slate-300 bg-white px-8 py-3 font-bold text-slate-800 transition hover:border-slate-400 hover:bg-slate-50"
              >
                כבר יש לי חשבון
              </Link>
            </div>
            {env.useMockPayments() && (
              <p className="mt-4 rounded-full bg-amber-100 px-3.5 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-inset ring-amber-200">
                מצב הדגמה – ללא חיובים אמיתיים
              </p>
            )}
          </>
        ) : (
          <div className="mt-8 max-w-xl rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-start text-sm leading-relaxed text-amber-900" role="status">
            <p className="font-bold">המערכת עדיין לא חוברה ל־Supabase</p>
            <p className="mt-1">
              מלאו את <span dir="ltr" className="font-mono">.env.local</span> לפי{' '}
              <span dir="ltr" className="font-mono">SETUP.md</span> והריצו{' '}
              <span dir="ltr" className="font-mono">npm run check-setup</span> לבדיקה.
            </p>
          </div>
        )}

        <section aria-label="יתרונות" className="mt-16 grid w-full gap-4 text-start sm:grid-cols-3">
          {FEATURES.map((f) => (
            <article
              key={f.title}
              className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_12px_32px_-20px_rgb(15_23_42/0.25)]"
            >
              <span aria-hidden className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-6">
                  {f.icon}
                </svg>
              </span>
              <h2 className="text-lg font-bold text-slate-900">{f.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{f.text}</p>
            </article>
          ))}
        </section>

        <section aria-label="איך זה עובד" className="mt-12 w-full max-w-3xl">
          <h2 className="text-xl font-bold text-slate-900">איך זה עובד?</h2>
          <ol className="mt-5 grid gap-3 text-start sm:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step} className="flex items-start gap-3 rounded-2xl bg-white/70 px-4 py-3.5 ring-1 ring-inset ring-slate-200/80">
                <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
                  {i + 1}
                </span>
                <span className="text-sm font-medium leading-relaxed text-slate-700">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="border-t border-slate-200/70 py-5 text-center text-xs text-slate-400">
        תורים · ניהול תורים ודמי ביטול לנותני שירות עצמאיים
      </footer>
    </div>
  );
}
