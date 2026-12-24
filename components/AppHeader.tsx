import { Avatar, Logo } from './ui';

export function AppHeader({ name, roleLabel }: { name: string; roleLabel: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="hidden rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-100 sm:inline-block">
            {roleLabel}
          </span>
        </div>
        <div className="flex items-center gap-2 text-sm sm:gap-3">
          {name && (
            <span className="flex min-w-0 items-center gap-2">
              <Avatar name={name} className="size-9 text-xs" />
              <span className="hidden max-w-40 truncate font-medium text-slate-700 sm:block">{name}</span>
            </span>
          )}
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
