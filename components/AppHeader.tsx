export function AppHeader({ name, roleLabel }: { name: string; roleLabel: string }) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-xl font-bold text-brand-700">תורים</span>
          <span className="text-sm text-slate-500">· {roleLabel}</span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-slate-600">{name}</span>
          <form action="/auth/signout" method="post">
            <button className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">התנתקות</button>
          </form>
        </div>
      </div>
    </header>
  );
}
