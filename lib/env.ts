// Server-only environment access. Import only from server code.
import 'server-only';

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

export const env = {
  supabaseUrl: () => required('NEXT_PUBLIC_SUPABASE_URL'),
  supabaseAnonKey: () => required('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  serviceRoleKey: () => required('SUPABASE_SERVICE_ROLE_KEY'),
  appUrl: () => (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, ''),
  paymentsSecret: () => required('PAYMENTS_SECRET_KEY'),
  // Mock unless explicitly set to "false" — never charge real cards by accident.
  useMockPayments: () => process.env.USE_MOCK_PAYMENTS !== 'false',
  tranzilaIframeBase: () => (process.env.TRANZILA_IFRAME_BASE || 'https://direct.tranzila.com').replace(/\/$/, ''),
  tranzilaChargeUrl: () => process.env.TRANZILA_CHARGE_URL || 'https://secure5.tranzila.com/cgi-bin/tranzila71u.cgi',
};
