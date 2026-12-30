import Link from 'next/link';
import { Avatar, Logo } from './ui';

export function AppHeader({ name, roleLabel, homeHref, accountHref }:
  { name: string; roleLabel: string; homeHref: string; accountHref: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <Link href={homeHref} aria-label="לוח הבקרה"><Logo /></Link>
          <span className="hidden rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-100 sm:inline-block">
            {roleLabel}
          </span>
        </div>
        <div className="flex items-center gap-2 text-sm sm:gap-3">
          <Link href={accountHref} title="האזור האישי"
            className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl px-1.5 transition hover:bg-slate-100">
            <Avatar name={name || '?'} className="size-9 text-xs" />
            <span className="hidden max-w-40 truncate font-medium text-slate-700 sm:block">{name || 'האזור האישי'}</span>
          </Link>
          <form action="/auth/signout" method="post">
            <button className="inline-flex min-h-11 items-center rounded-xl px-3 font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800">
              התנתקות
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
