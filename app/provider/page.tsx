import { ProviderDashboard } from '@/components/provider/ProviderDashboard';
import { env } from '@/lib/env';
import { getSessionProfile } from '@/lib/supabase/server';

const NOTICES: Record<string, string> = {
  provider_invite: 'קישורי הזמנה מיועדים ללקוחות. כדי להצטרף כלקוח יש להירשם עם אימייל אחר.',
};

export default async function ProviderPage({ searchParams }: PageProps<'/provider'>) {
  const sp = await searchParams;
  const { user } = await getSessionProfile();
  return (
    <ProviderDashboard
      providerId={user!.id}
      mockPayments={env.useMockPayments()}
      appUrl={env.appUrl()}
      notice={typeof sp.notice === 'string' ? NOTICES[sp.notice] : undefined}
    />
  );
}
