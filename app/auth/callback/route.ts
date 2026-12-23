import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

// Email-confirmation / password-reset links land here (PKCE code), then
// continue to /auth/finish (or /auth/reset for a password reset).
// `next` is allow-listed to prevent open redirects.
const ALLOWED_NEXT = new Set(['/auth/finish', '/auth/reset']);

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get('code');
  const invite = url.searchParams.get('invite');
  const nextParam = url.searchParams.get('next');
  const nextPath = nextParam && ALLOWED_NEXT.has(nextParam) ? nextParam : '/auth/finish';
  if (code) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const next = new URL(nextPath, url.origin);
      if (invite && nextPath === '/auth/finish') next.searchParams.set('invite', invite);
      return NextResponse.redirect(next);
    }
  }
  return NextResponse.redirect(new URL('/login?notice=confirm_failed', url.origin));
}
