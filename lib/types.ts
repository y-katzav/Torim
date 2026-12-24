import type { BookingStatus, ProviderClientStatus, Tables } from './database.types';

export type { BookingStatus, ProviderClientStatus, UserRole } from './database.types';

// Column lists the browser is allowed to read (column-level grants in schema.sql).
// Never use select('*') on providers / provider_clients from the browser.
export const SAFE_PROVIDER_COLUMNS =
  'id, business_name, default_cancellation_pct, cancellation_fee_cap, free_cancel_hours, tranzila_supplier, has_tranzila_password, created_at';
export const SAFE_PROVIDER_CLIENT_COLUMNS =
  'id, provider_id, client_id, status, invite_token, invited_name, invited_email, invited_phone, hidden_service_ids, card_expiry, card_last4, has_payment_method, terms_accepted_at, terms_pct_snapshot, terms_cap_snapshot, terms_free_hours_snapshot, created_at';

export type Profile = Tables<'profiles'>;
export type Service = Tables<'services'>;
export type Booking = Tables<'bookings'>;
export type Provider = Omit<Tables<'providers'>, 'tranzila_pw_encrypted'>;
export type ProviderClient = Omit<
  Tables<'provider_clients'>,
  'tranzila_token' | 'terms_accepted_ip' | 'token_setup_nonce_hash' | 'token_setup_expires_at'
>;

/**
 * Same formula as private.calc_cancellation_fee in SQL:
 * round(least(price * pct / 100, cap), 2) with half-away-from-zero rounding.
 * Computed in integer cents (BigInt) so the displayed fee always matches the
 * charged fee — float math disagrees with Postgres numeric on x.xx5 cases.
 * Inputs are numeric(10,2)/numeric(5,2) in the DB, i.e. at most 2 decimals.
 */
export function calcCancellationFee(price: number, pct: number, cap: number | null): number {
  const priceCents = BigInt(Math.round(Number(price) * 100));
  const pctHundredths = BigInt(Math.round(Number(pct) * 100));
  // fee in cents = priceCents * pctHundredths / 10_000, rounded half up.
  const numerator = priceCents * pctHundredths;
  let feeCents = numerator / 10_000n;
  if (numerator % 10_000n >= 5_000n) feeCents += 1n;
  if (cap != null) {
    const capCents = BigInt(Math.round(Number(cap) * 100));
    if (feeCents > capCents) feeCents = capCents;
  }
  return Number(feeCents) / 100;
}

/** True when the client accepted the provider's CURRENT cancellation policy. */
export function termsMatchCurrentPolicy(link: ProviderClient, provider: Provider): boolean {
  return (
    !!link.terms_accepted_at &&
    link.terms_pct_snapshot != null &&
    Number(link.terms_pct_snapshot) === Number(provider.default_cancellation_pct) &&
    (link.terms_cap_snapshot == null
      ? provider.cancellation_fee_cap == null
      : provider.cancellation_fee_cap != null &&
        Number(link.terms_cap_snapshot) === Number(provider.cancellation_fee_cap)) &&
    link.terms_free_hours_snapshot === provider.free_cancel_hours
  );
}

export function bookingFee(b: Pick<Booking,
  'service_price_snapshot' | 'cancellation_fee_pct_snapshot' | 'cancellation_fee_cap_snapshot'>): number {
  return calcCancellationFee(b.service_price_snapshot, b.cancellation_fee_pct_snapshot, b.cancellation_fee_cap_snapshot);
}

export function freeCancelDeadline(b: Pick<Booking, 'scheduled_at' | 'free_cancel_hours_snapshot'>): Date {
  return new Date(new Date(b.scheduled_at).getTime() - b.free_cancel_hours_snapshot * 3_600_000);
}

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  scheduled: 'מתוכנן',
  completed: 'הושלם',
  cancelled_free: 'בוטל ללא חיוב',
  cancelled_charged: 'בוטל וחויב',
  charge_pending: 'חיוב בתהליך',
  charge_failed: 'בוטל – החיוב נכשל',
};

export const PC_STATUS_LABEL: Record<ProviderClientStatus, string> = {
  invited: 'הוזמן',
  active: 'פעיל',
  blocked: 'חסום',
};

const ils = new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS' });
export const formatILS = (n: number) => ils.format(Number(n));

const dt = new Intl.DateTimeFormat('he-IL', {
  timeZone: 'Asia/Jerusalem', weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit',
});
export const formatDateTime = (iso: string | Date) => dt.format(new Date(iso));

/** "45 דק׳" / "שעה" / "שעה וחצי" / "שעתיים" / "שעה ו־15 דק׳" / "3 שעות". */
export function formatDuration(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} דק׳`;
  const hours = Math.floor(m / 60);
  const rest = m % 60;
  const hoursLabel = hours === 1 ? 'שעה' : hours === 2 ? 'שעתיים' : `${hours} שעות`;
  if (rest === 0) return hoursLabel;
  if (hours === 1 && rest === 30) return 'שעה וחצי';
  return `${hoursLabel} ו־${rest} דק׳`;
}

const jerusalemDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** 'היום' / 'מחר' / 'אתמול' by Israel calendar day, else null. */
export function relativeDayLabel(iso: string | Date, now: Date = new Date()): string | null {
  const dayMs = 86_400_000;
  const diff = Math.round(
    (Date.parse(jerusalemDay.format(new Date(iso))) - Date.parse(jerusalemDay.format(now))) / dayMs,
  );
  if (diff === 0) return 'היום';
  if (diff === 1) return 'מחר';
  if (diff === -1) return 'אתמול';
  return null;
}
