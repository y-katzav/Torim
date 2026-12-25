import { type NextRequest } from 'next/server';
import { redirectTo } from '@/lib/origin';
import { getSessionProfile } from '@/lib/supabase/server';

/**
 * Post-login hub. For clients:
 *   1. accept the ?invite=<token> (if any)
 *   2. claim invites matching their verified email/phone
 * Then route to the right dashboard.
 */
export async function GET(request: NextRequest) {
  const invite = request.nextUrl.searchParams.get('invite');
  const { supabase, user, profile } = await getSessionProfile();

  if (!user) return redirectTo('/login');
  if (!profile) return redirectTo('/login?notice=no_profile');

  if (profile.role === 'provider') {
    return redirectTo(invite ? '/provider?notice=provider_invite' : '/provider');
  }

  const dest = new URLSearchParams();
  if (invite) {
    const { error } = await supabase.rpc('accept_invite', { p_token: invite });
    dest.set('notice', error ? 'invite_failed' : 'invite_ok');
    if (error) console.warn('[invite] accept failed:', error.message);
  }
  await supabase.rpc('claim_pending_invites');
  const qs = dest.toString();
  return redirectTo(qs ? `/client?${qs}` : '/client');
}
