import Link from 'next/link';
import { Logo } from '@/components/ui';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-5 px-4 text-center">
      <Logo size="lg" />
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-slate-900">הדף הזה לא נמצא</h1>
        <p className="text-slate-600">ייתכן שהקישור שגוי או שהדף הועבר. אם הגעתם מקישור הזמנה, בקשו מהשולח קישור חדש.</p>
      </div>
      <Link
        href="/"
        className="inline-flex min-h-12 items-center rounded-2xl bg-brand-600 px-8 py-3 font-bold text-white shadow-lg shadow-brand-600/25 transition hover:bg-brand-700"
      >
        חזרה לדף הבית
      </Link>
    </main>
  );
}
