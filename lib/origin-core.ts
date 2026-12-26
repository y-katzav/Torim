// Pure same-origin logic (no Next.js imports) so it is unit-testable with plain Node.
// See lib/origin.ts for why this exists.

type RequestLike = { headers: Headers; nextUrl: { host: string } };

function hostOf(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

/** Hosts this request legitimately came in on. */
export function requestHosts(req: RequestLike, appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim()): Set<string> {
  // (Codespaces: the browser's host also arrives as X-Forwarded-Host, so no special case here.)
  const hosts = new Set<string>();
  const add = (h: string | null | undefined) => {
    const v = h?.split(',')[0]?.trim().toLowerCase();
    if (v) hosts.add(v);
  };
  add(req.headers.get('host'));
  add(req.headers.get('x-forwarded-host'));
  add(req.nextUrl.host);
  add(hostOf(appUrl));
  return hosts;
}

/**
 * Blocks cross-site POSTs (CSRF) on cookie-authenticated routes.
 * Browsers always send Origin on cross-site POSTs, and a cross-site page
 * cannot set Host / X-Forwarded-Host on the user's browser request.
 */
export function isSameOrigin(req: RequestLike, appUrl?: string): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const originHost = hostOf(origin);
  return originHost !== null && requestHosts(req, appUrl ?? process.env.NEXT_PUBLIC_APP_URL?.trim()).has(originHost);
}

/** Only same-site paths like "/client?x=1"; rejects "https://…" and "//host". */
export function assertSitePath(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) {
    throw new Error(`redirect target must be a site-relative path: ${path}`);
  }
  return path;
}
