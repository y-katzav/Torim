import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AccountView } from '@/components/AccountView';
import { Badge, Card } from '@/components/ui';
import { accountInfo } from '@/lib/account';
import { env } from '@/lib/env';
import { getSessionProfile } from '@/lib/supabase/server';
import { SAFE_PROVIDER_COLUMNS, formatILS, type Provider } from '@/lib/types';

export const metadata = { title: 'האזור האישי · תורים' };

export default async function ProviderAccountPage() {
  const session = await getSessionProfile();
  const { supabase, user } = session;
  if (!user) redirect('/login'); // also covers Supabase not being configured yet
  const [{ data: provider }, { count: clients }, { count: services }] = await Promise.all([
    supabase.from('providers').select(SAFE_PROVIDER_COLUMNS).eq('id', user.id).maybeSingle(),
    supabase.from('provider_clients').select('id', { count: 'exact', head: true }).eq('provider_id', user.id).eq('status', 'active'),
    supabase.from('services').select('id', { count: 'exact', head: true }).eq('provider_id', user.id).eq('is_active', true),
  ]);
  const p = provider as Provider | null;
  const terminalReady = !!(p?.tranzila_supplier && p.has_tranzila_password);

  return (
    <AccountView info={accountInfo(session, 'provider')}>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-slate-900">העסק שלי</h2>
          <Link href="/provider" className="text-sm font-semibold text-brand-700 hover:underline">לעריכה בלוח הבקרה</Link>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-slate-500">שם העסק</dt>
          <dd className="font-medium text-slate-800">{p?.business_name || '—'}</dd>
          <dt className="text-slate-500">מדיניות ביטול</dt>
          <dd className="font-medium text-slate-800">
            דמי ביטול {p?.default_cancellation_pct ?? 5}%
            {p?.cancellation_fee_cap != null && <> (עד {formatILS(p.cancellation_fee_cap)})</>}
            {', '}ביטול חינם עד {p?.free_cancel_hours ?? 24} שעות לפני
          </dd>
          <dt className="text-slate-500">לקוחות פעילים</dt>
          <dd className="font-medium text-slate-800">{clients ?? 0}</dd>
          <dt className="text-slate-500">שירותים פעילים</dt>
          <dd className="font-medium text-slate-800">{services ?? 0}</dd>
          <dt className="text-slate-500">מסוף סליקה</dt>
          <dd>
            {env.useMockPayments()
              ? <Badge color="yellow">מצב הדגמה – ללא חיובים אמיתיים</Badge>
              : terminalReady
                ? <Badge color="green">מחובר · {p!.tranzila_supplier}</Badge>
                : <Badge color="red">לא מחובר</Badge>}
          </dd>
        </dl>
      </Card>
    </AccountView>
  );
}
