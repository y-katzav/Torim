import 'server-only';
import type { AccountInfo } from '@/components/AccountView';
import type { getSessionProfile } from '@/lib/supabase/server';

type Session = Awaited<ReturnType<typeof getSessionProfile>>;

/** Account details for the personal area (the layout already guarantees a profile). */
export function accountInfo({ user, profile }: Session, role: 'provider' | 'client'): AccountInfo {
  return {
    fullName: profile?.full_name ?? '',
    email: user?.email ?? profile?.email ?? '',
    phone: profile?.phone ?? '',
    roleLabel: role === 'provider' ? 'נותן שירות' : 'לקוח',
    createdAt: user?.created_at ?? profile?.created_at ?? new Date().toISOString(),
    lastSignInAt: user?.last_sign_in_at ?? null,
    dashboardHref: role === 'provider' ? '/provider' : '/client',
    phoneHint: role === 'provider' ? 'מוצג ללקוחות שלך' : 'מוצג לנותני השירות שלך',
  };
}
