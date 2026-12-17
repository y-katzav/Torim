import { NextResponse, type NextRequest } from 'next/server';
import { getSessionProfile } from '@/lib/supabase/server';

/**
 * Post-login hub. For clients:
 *   1. accept the ?invite=<token> (if any)
 *   2. claim invites matching their verified email/phone
 * Then route to the right dashboard.
 */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const invite = request.nextUrl.searchParams.get('invite');
  const { supabase, user, profile } = await getSessionProfile();

  if (!user) return NextResponse.redirect(new URL('/login', origin));
  if (!profile) return NextResponse.redirect(new URL('/login?notice=no_profile', origin));

  if (profile.role === 'provider') {
    return NextResponse.redirect(new URL(invite ? '/provider?notice=provider_invite' : '/provider', origin));
  }

  const dest = new URL('/client', origin);
  if (invite) {
    const { error } = await supabase.rpc('accept_invite', { p_token: invite });
    dest.searchParams.set('notice', error ? 'invite_failed' : 'invite_ok');
    if (error) console.warn('[invite] accept failed:', error.message);
  }
  await supabase.rpc('claim_pending_invites');
  return NextResponse.redirect(dest);
}
