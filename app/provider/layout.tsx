import { redirect } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { getSessionProfile } from '@/lib/supabase/server';

export default async function ProviderLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await getSessionProfile();
  if (!profile) redirect('/login');
  if (profile.role !== 'provider') redirect('/client');
  return (
    <>
      <AppHeader name={profile.full_name || profile.email || ''} roleLabel="נותן שירות" homeHref="/provider" accountHref="/provider/account" />
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6">{children}</main>
    </>
  );
}
