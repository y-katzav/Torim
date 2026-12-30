import { redirect } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { getSessionProfile } from '@/lib/supabase/server';

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await getSessionProfile();
  if (!profile) redirect('/login');
  if (profile.role !== 'client') redirect('/provider');
  return (
    <>
      <AppHeader name={profile.full_name || profile.email || ''} roleLabel="לקוח" homeHref="/client" accountHref="/client/account" />
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6">{children}</main>
    </>
  );
}
