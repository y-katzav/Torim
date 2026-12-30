// Server-only environment access. Import only from server code.
import 'server-only';
import { isPlaceholder, parseUseMockPayments, resolveAppUrl, validateEnv } from './env-validation';

function required(name: string): string {
  const v = process.env[name]?.trim();
  if (!v || isPlaceholder(v)) {
    throw new Error(
      `חסר או לא הוגדר ${name}. מלאו את .env.local לפי .env.example (ראו SETUP.md), או הריצו: npm run check-setup`,
    );
  }
  return v;
}

/** True when the public Supabase config is present (used for a friendly setup notice). */
export function isSupabaseConfigured(): boolean {
  return !isPlaceholder(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) &&
    !isPlaceholder(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim());
}

/** All env problems at once, for diagnostics. Never includes secret values. */
export function envProblems(): string[] {
  return validateEnv(process.env);
}

export const env = {
  supabaseUrl: () => required('NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/, ''),
  supabaseAnonKey: () => required('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  serviceRoleKey: () => required('SUPABASE_SERVICE_ROLE_KEY'),
  // NEXT_PUBLIC_APP_URL, or the Codespace's own address when that is localhost/empty.
  appUrl: () => resolveAppUrl(process.env),
  paymentsSecret: () => {
    const v = required('PAYMENTS_SECRET_KEY');
    if (v.length < 32) {
      throw new Error('PAYMENTS_SECRET_KEY קצר מ-32 תווים. צרו אחד עם: openssl rand -base64 32');
    }
    return v;
  },
  // Mock unless explicitly set to "false" — never charge real cards by accident.
  useMockPayments: () => parseUseMockPayments(process.env.USE_MOCK_PAYMENTS),
  // DirectNG host; the legacy direct.tranzila.com iframe loses support 2027-01-01.
  tranzilaIframeBase: () =>
    (process.env.TRANZILA_IFRAME_BASE?.trim() || 'https://directng.tranzila.com').replace(/\/$/, ''),
  // Token charges go to tranzila31tk.cgi (tranzila71u.cgi is the invoice/refund CGI).
  tranzilaChargeUrl: () =>
    process.env.TRANZILA_CHARGE_URL?.trim() || 'https://secure5.tranzila.com/cgi-bin/tranzila31tk.cgi',
  /** Server-to-server token verification tranmode after a callback: N (J2), V (J5) or OFF. */
  tranzilaVerifyTranmode: (): 'N' | 'V' | 'OFF' => {
    const v = process.env.TRANZILA_VERIFY_TRANMODE?.trim().toUpperCase();
    return v === 'V' || v === 'OFF' ? v : 'N';
  },
  /** Optional comma-separated IPs/CIDRs allowed to POST the notify callback. */
  tranzilaNotifyIps: () => process.env.TRANZILA_NOTIFY_IPS?.trim() || '',
  /** Send DCdisable=<booking id> on charges (requires field 20 defined on the terminal). */
  tranzilaDcDisable: () => process.env.TRANZILA_DCDISABLE?.trim().toLowerCase() === 'true',
};
