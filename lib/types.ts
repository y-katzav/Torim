import type { BookingStatus, ProviderClientStatus, Tables } from './database.types';

export type { BookingStatus, ProviderClientStatus, UserRole } from './database.types';

// Column lists the browser is allowed to read (column-level grants in schema.sql).
// Never use select('*') on providers / provider_clients from the browser.
export const SAFE_PROVIDER_COLUMNS =
  'id, business_name, default_cancellation_pct, cancellation_fee_cap, free_cancel_hours, tranzila_supplier, has_tranzila_password, created_at';
export const SAFE_PROVIDER_CLIENT_COLUMNS =
  'id, provider_id, client_id, status, invite_token, invited_name, invited_email, invited_phone, hidden_service_ids, card_expiry, card_last4, has_payment_method, terms_accepted_at, created_at';

export type Profile = Tables<'profiles'>;
export type Service = Tables<'services'>;
export type Booking = Tables<'bookings'>;
export type Provider = Omit<Tables<'providers'>, 'tranzila_pw_encrypted'>;
export type ProviderClient = Omit<Tables<'provider_clients'>, 'tranzila_token' | 'terms_accepted_ip'>;

/** Same formula as private.calc_cancellation_fee in SQL. */
export function calcCancellationFee(price: number, pct: number, cap: number | null): number {
  const raw = (Number(price) * Number(pct)) / 100;
  const capped = cap == null ? raw : Math.min(raw, Number(cap));
  return Math.round(capped * 100) / 100;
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
