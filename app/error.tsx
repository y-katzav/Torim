'use client';
import { Button, Logo } from '@/components/ui';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-5 px-4 text-center">
      <Logo size="lg" />
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-slate-900">משהו השתבש</h1>
        <p className="text-slate-600">אירעה תקלה בטעינת הדף. נסו שוב — אם הבעיה חוזרת, רעננו את הדף בעוד כמה דקות.</p>
      </div>
      <Button onClick={reset} className="min-h-12 px-8 text-base">ניסיון נוסף</Button>
    </main>
  );
}
