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
