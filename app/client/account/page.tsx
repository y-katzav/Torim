import { redirect } from 'next/navigation';
import { AccountView } from '@/components/AccountView';
import { Badge, Card } from '@/components/ui';
import { accountInfo } from '@/lib/account';
import { getSessionProfile } from '@/lib/supabase/server';
import {
  PC_STATUS_LABEL, SAFE_PROVIDER_CLIENT_COLUMNS, SAFE_PROVIDER_COLUMNS, formatDateTime, formatILS,
  termsMatchCurrentPolicy, type Provider, type ProviderClient,
} from '@/lib/types';

export const metadata = { title: 'האזור האישי · תורים' };

export default async function ClientAccountPage() {
  const session = await getSessionProfile();
  const { supabase, user } = session;
  if (!user) redirect('/login'); // also covers Supabase not being configured yet
  const [{ data: links }, { data: providers }] = await Promise.all([
    supabase.from('provider_clients').select(SAFE_PROVIDER_CLIENT_COLUMNS).eq('client_id', user.id).order('created_at'),
    supabase.from('providers').select(SAFE_PROVIDER_COLUMNS),
  ]);
  const byId = new Map((providers as Provider[] | null ?? []).map((p) => [p.id, p]));
  const rows = (links as ProviderClient[] | null ?? []).filter((l) => l.status !== 'invited');

  return (
    <AccountView info={accountInfo(session, 'client')}>
      <Card className="space-y-4">
        <h2 className="font-bold text-slate-900">נותני השירות שלי</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-slate-500">עדיין לא חוברת לאף נותן שירות.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((l) => {
              const p = byId.get(l.provider_id);
              const upToDate = !!p && termsMatchCurrentPolicy(l, p);
              return (
                <li key={l.id} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{p?.business_name || 'נותן שירות'}</span>
                    <Badge color={l.status === 'active' ? 'green' : 'gray'}>{PC_STATUS_LABEL[l.status]}</Badge>
                  </div>
                  <p className="text-sm text-slate-600">
                    {l.has_payment_method && l.card_last4
                      ? <>כרטיס שמור: <span dir="ltr">**** {l.card_last4}</span></>
                      : 'אין כרטיס שמור'}
                  </p>
                  {l.terms_accepted_at && (
                    <p className="text-sm text-slate-600">
                      מדיניות שאושרה: דמי ביטול {Number(l.terms_pct_snapshot)}%
                      {l.terms_cap_snapshot != null && <> (עד {formatILS(Number(l.terms_cap_snapshot))})</>}
                      {', '}ביטול חינם עד {l.terms_free_hours_snapshot} שעות לפני · אושרה ב-{formatDateTime(l.terms_accepted_at)}
                      {p && !upToDate && <span className="font-semibold text-amber-700"> · המדיניות עודכנה מאז, יש לאשר מחדש לפני קביעת תור</span>}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs leading-relaxed text-slate-500">פרטי הכרטיס המלאים לא נשמרים אצלנו, רק 4 הספרות האחרונות.</p>
      </Card>
    </AccountView>
  );
}
