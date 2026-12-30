// Pure env validation helpers (no server-only / process.env access) so they
// can be unit-tested and reused by scripts/check-setup.mjs.

export type EnvMap = Record<string, string | undefined>;

const PLACEHOLDER = /(xxxx|your[-_]|example|placeholder|changeme|todo)/i;

export function isPlaceholder(v: string | undefined): boolean {
  return !v || PLACEHOLDER.test(v);
}

function parseUrl(v: string): URL | null {
  try {
    return new URL(v);
  } catch {
    return null;
  }
}

const isLocalHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]';

/** Public address of a GitHub Codespace's forwarded port, or null outside Codespaces. */
export function codespaceUrl(env: EnvMap): string | null {
  const name = env.CODESPACE_NAME?.trim();
  const domain = env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN?.trim();
  if (!name || !domain || !/^[a-z0-9-]+$/i.test(name) || !/^[a-z0-9.-]+$/i.test(domain)) return null;
  const port = /^\d{2,5}$/.test(env.PORT?.trim() ?? '') ? env.PORT!.trim() : '3000';
  return `https://${name}-${port}.${domain}`;
}

/**
 * The app's public base URL (no trailing slash), used for invite links and
 * payment iframes. An explicit NEXT_PUBLIC_APP_URL wins, except that a
 * localhost / empty value inside GitHub Codespaces is replaced by the
 * Codespace's own forwarded address (localhost does not open from the browser there).
 */
export function resolveAppUrl(env: EnvMap): string {
  const explicit = env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, '');
  const usable = explicit && !isPlaceholder(explicit) ? explicit : '';
  const host = usable ? parseUrl(usable)?.hostname : undefined;
  if (!usable || (host && isLocalHost(host))) {
    const cs = codespaceUrl(env);
    if (cs) return cs;
  }
  return usable || 'http://localhost:3000';
}

/** Returns a list of human-readable problems (Hebrew, no secret values). Empty = OK. */
export function validateEnv(env: EnvMap): string[] {
  const problems: string[] = [];
  const req = (name: string) => {
    const v = env[name]?.trim();
    if (!v) problems.push(`חסר ${name}`);
    else if (isPlaceholder(v)) problems.push(`${name} עדיין מכיל ערך דוגמה (placeholder)`);
    return v;
  };

  const supabaseUrl = req('NEXT_PUBLIC_SUPABASE_URL');
  if (supabaseUrl && !isPlaceholder(supabaseUrl)) {
    const u = parseUrl(supabaseUrl);
    if (!u) problems.push('NEXT_PUBLIC_SUPABASE_URL אינו URL תקין');
    else if (u.protocol !== 'https:' && !isLocalHost(u.hostname))
      problems.push('NEXT_PUBLIC_SUPABASE_URL חייב להיות https (אלא אם זה Supabase מקומי)');
  }

  const anon = req('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const service = req('SUPABASE_SERVICE_ROLE_KEY');
  for (const [name, v] of [['NEXT_PUBLIC_SUPABASE_ANON_KEY', anon], ['SUPABASE_SERVICE_ROLE_KEY', service]] as const) {
    if (v && !isPlaceholder(v) && v.length < 20) problems.push(`${name} קצר מדי — כנראה הועתק חלקית`);
  }
  if (anon && service && anon === service)
    problems.push('NEXT_PUBLIC_SUPABASE_ANON_KEY ו-SUPABASE_SERVICE_ROLE_KEY זהים — כנראה הועתק אותו מפתח פעמיים');

  const secret = req('PAYMENTS_SECRET_KEY');
  if (secret && !isPlaceholder(secret) && secret.length < 32)
    problems.push('PAYMENTS_SECRET_KEY קצר מ-32 תווים. צרו אחד עם: openssl rand -base64 32');

  const appUrl = env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl) {
    const u = parseUrl(appUrl);
    if (!u) problems.push('NEXT_PUBLIC_APP_URL אינו URL תקין');
    else if (u.protocol !== 'https:' && !isLocalHost(u.hostname))
      problems.push('NEXT_PUBLIC_APP_URL חייב להיות https בפרודקשן (טרנזילה לא תשלח callback ל-http)');
  }

  const mock = env.USE_MOCK_PAYMENTS?.trim().toLowerCase();
  if (mock !== undefined && mock !== '' && mock !== 'true' && mock !== 'false')
    problems.push('USE_MOCK_PAYMENTS חייב להיות true או false בלבד');

  for (const name of ['TRANZILA_IFRAME_BASE', 'TRANZILA_CHARGE_URL'] as const) {
    const v = env[name]?.trim();
    if (!v) continue;
    const u = parseUrl(v);
    if (!u || u.protocol !== 'https:') problems.push(`${name} חייב להיות URL של https`);
  }

  const verifyMode = env.TRANZILA_VERIFY_TRANMODE?.trim().toUpperCase();
  if (verifyMode && !['N', 'V', 'OFF'].includes(verifyMode))
    problems.push('TRANZILA_VERIFY_TRANMODE חייב להיות N, V או OFF');

  return problems;
}

/** Mock unless explicitly "false" — never charge real cards by accident or typo. */
export function parseUseMockPayments(v: string | undefined): boolean {
  return v?.trim().toLowerCase() !== 'false';
}
