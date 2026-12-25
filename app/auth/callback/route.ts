import { type NextRequest } from 'next/server';
import { redirectTo } from '@/lib/origin';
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
      const qs = invite && nextPath === '/auth/finish' ? `?${new URLSearchParams({ invite })}` : '';
      return redirectTo(nextPath + qs);
    }
  }
  return redirectTo('/login?notice=confirm_failed');
}
