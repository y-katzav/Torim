import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isPlaceholder } from '@/lib/env-validation';

// Refreshes the Supabase session cookie on every navigation and guards
// the dashboards. Role checks happen in each dashboard's layout.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (isPlaceholder(supabaseUrl) || isPlaceholder(anonKey)) {
    // Not connected yet: let pages render their setup notice instead of crashing.
    return response;
  }

  const supabase = createServerClient(supabaseUrl!, anonKey!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  if (!user && (path.startsWith('/provider') || path.startsWith('/client'))) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  // _vercel/*: Web Analytics / Speed Insights beacons, which need no session.
  matcher: ['/((?!_next/static|_next/image|_vercel|favicon.ico|api/payments/tranzila/callback).*)'],
};
