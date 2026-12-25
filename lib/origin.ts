import { NextResponse } from 'next/server';
import { assertSitePath } from './origin-core';

// Behind a forwarding proxy (GitHub Codespaces, Docker, a VPS with nginx),
// Next.js builds request.nextUrl from its own listen address
// (http://localhost:3000), not from the address the browser used. So:
//   - redirects use a RELATIVE Location, which the browser resolves against
//     the address it is actually on;
//   - the CSRF check compares Origin with the hosts the browser really reached.
// (proxy.ts needs none of this: Next relativizes same-host proxy redirects itself.)

export { isSameOrigin, requestHosts } from './origin-core';

/** Redirect to a same-site path (e.g. "/provider?notice=x") with a relative Location header. */
export function redirectTo(path: string, status: 303 | 307 = 307): NextResponse {
  return new NextResponse(null, { status, headers: { Location: assertSitePath(path) } });
}
