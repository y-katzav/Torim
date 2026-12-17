import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

// Email-confirmation link lands here (PKCE code), then continues to /auth/finish.
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get('code');
  const invite = url.searchParams.get('invite');
  if (code) {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const next = new URL('/auth/finish', url.origin);
      if (invite) next.searchParams.set('invite', invite);
      return NextResponse.redirect(next);
    }
  }
  return NextResponse.redirect(new URL('/login?notice=confirm_failed', url.origin));
}
