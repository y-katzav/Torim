import { ClientDashboard } from '@/components/client/ClientDashboard';
import { env } from '@/lib/env';
import { getSessionProfile } from '@/lib/supabase/server';

const NOTICES: Record<string, { kind: 'success' | 'warning'; text: string }> = {
  invite_ok: { kind: 'success', text: 'ההזמנה אושרה! נותן השירות מופיע עכשיו ברשימה שלך.' },
  invite_failed: { kind: 'warning', text: 'לא ניתן היה לאשר את ההזמנה – ייתכן שהקישור כבר נוצל או בוטל. בקשו מנותן השירות קישור חדש.' },
};

export default async function ClientPage({ searchParams }: PageProps<'/client'>) {
  const sp = await searchParams;
  const { user } = await getSessionProfile();
  return (
    <ClientDashboard
      clientId={user!.id}
      mockPayments={env.useMockPayments()}
      notice={typeof sp.notice === 'string' ? NOTICES[sp.notice] : undefined}
    />
  );
}
