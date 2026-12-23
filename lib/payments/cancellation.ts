import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BookingStatus, Database } from '@/lib/database.types';
import { env } from '@/lib/env';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { calcCancellationFee } from '@/lib/types';
import { decryptSecret } from './crypto';
import { chargeCancellationFee } from './tranzila';

export type BookingActionResult =
  | { ok: true; status: BookingStatus; chargedAmount?: number; message: string }
  | { ok: false; error: string; httpStatus: number };

type UserClient = SupabaseClient<Database>;

const fail = (error: string, httpStatus = 400): BookingActionResult => ({ ok: false, error, httpStatus });

const LOCK_ERRORS: Record<string, string> = {
  BOOKING_NOT_FOUND: 'התור לא נמצא',
  BOOKING_NOT_CHARGEABLE: 'לא ניתן לחייב את התור הזה במצבו הנוכחי',
  FORBIDDEN: 'אין הרשאה לפעולה זו',
  TERMS_NOT_ACCEPTED: 'הלקוח טרם אישר את מדיניות הביטולים העדכנית',
  NO_PAYMENT_METHOD: 'ללקוח אין אמצעי תשלום שמור',
};

/** Free status change through the USER's client — DB triggers enforce who may do what. */
async function setStatus(db: UserClient, bookingId: string, status: BookingStatus): Promise<BookingActionResult> {
  const { data, error } = await db.from('bookings').update({ status }).eq('id', bookingId).select('status').maybeSingle();
  // DB triggers raise user-facing Hebrew messages; anything else stays generic.
  if (error) return fail(/[\u0590-\u05FF]/.test(error.message) ? error.message : 'עדכון התור נכשל');
  if (!data) return fail('התור לא נמצא', 404);
  return { ok: true, status: data.status, message: status === 'completed' ? 'התור סומן כהושלם' : 'התור בוטל ללא חיוב' };
}

/** Lock → charge through the provider's terminal → record result. */
async function chargeFlow(bookingId: string, actorId: string, actorIsClient: boolean): Promise<BookingActionResult> {
  const admin = supabaseAdmin();
  const live = !env.useMockPayments();

  // Live mode needs the provider's terminal credentials; check before locking.
  const { data: booking } = await admin.from('bookings').select('provider_id').eq('id', bookingId).maybeSingle();
  if (!booking) return fail('התור לא נמצא', 404);
  const { data: provider } = await admin
    .from('providers')
    .select('tranzila_supplier, tranzila_pw_encrypted')
    .eq('id', booking.provider_id)
    .maybeSingle();
  if (live && (!provider?.tranzila_supplier || !provider.tranzila_pw_encrypted)) {
    return fail(actorIsClient
      ? 'לא ניתן לבטל כרגע. אנא פנו לנותן השירות.'
      : 'יש להגדיר מסוף טרנזילה בהגדרות התשלום לפני חיוב');
  }

  const { data: rows, error } = await admin.rpc('lock_booking_for_charge', { p_booking_id: bookingId, p_actor: actorId });
  if (error) {
    const code = Object.keys(LOCK_ERRORS).find((k) => error.message.includes(k)) ?? '';
    // A late-cancelling client without a card/consent can still cancel; the fee is recorded as not collected.
    if (actorIsClient && (code === 'NO_PAYMENT_METHOD' || code === 'TERMS_NOT_ACCEPTED')) {
      const { data } = await admin
        .from('bookings')
        .update({ status: 'charge_failed', tranzila_response_code: code })
        .eq('id', bookingId)
        .eq('status', 'scheduled')
        .select('status')
        .maybeSingle();
      return data
        ? { ok: true, status: 'charge_failed', message: 'התור בוטל. נותן השירות יעודכן לגבי דמי הביטול.' }
        : fail('לא ניתן לבטל את התור הזה');
    }
    if (error.message.includes('WITHIN_FREE_WINDOW')) {
      return fail(actorIsClient
        ? 'הביטול עדיין בחלון החינמי'
        : 'עדיין לא חלף מועד הביטול החינמי — לא ניתן לחייב דמי ביטול. אפשר לבטל ללא חיוב.');
    }
    return fail(LOCK_ERRORS[code] ?? 'החיוב נכשל', code === 'FORBIDDEN' ? 403 : 400);
  }

  const lock = rows?.[0];
  if (!lock) return fail('החיוב נכשל');

  if (lock.amount <= 0) {
    const { data, error: updErr } = await admin
      .from('bookings')
      .update({ status: 'cancelled_free', charged_amount: 0 })
      .eq('id', bookingId)
      .eq('status', 'charge_pending')
      .select('status')
      .maybeSingle();
    if (updErr || !data) return fail('עדכון התור נכשל', 500);
    return { ok: true, status: 'cancelled_free', message: 'התור בוטל (דמי הביטול הם 0 ₪)' };
  }

  let password: string | null = null;
  if (live) {
    try {
      password = decryptSecret(lock.password_encrypted!);
    } catch {
      await admin
        .from('bookings')
        .update({ status: 'charge_failed', tranzila_response_code: 'DECRYPT_ERROR' })
        .eq('id', bookingId)
        .eq('status', 'charge_pending');
      return fail('שגיאה בפענוח פרטי המסוף. יש להזין מחדש את סיסמת טרנזילה.', 500);
    }
  }

  const result = await chargeCancellationFee({
    supplier: lock.supplier,
    password,
    token: lock.token,
    expdate: lock.expdate,
    amount: lock.amount,
    bookingId,
  });

  if (result.unknown || result.dbError) {
    return {
      ok: true,
      status: 'charge_pending',
      message: actorIsClient
        ? 'התור בוטל, אך לא התקבלה תשובה סופית מחברת הסליקה. נותן השירות יבדוק את החיוב.'
        : 'לא התקבלה תשובה סופית מחברת הסליקה. בדקו את העסקה בפורטל טרנזילה וסגרו את התור ידנית (חויב / לא חויב) — אל תחייבו שוב לפני הבדיקה.',
    };
  }
  if (result.success) {
    return { ok: true, status: 'cancelled_charged', chargedAmount: lock.amount, message: 'התור בוטל ונגבו דמי ביטול' };
  }
  return {
    ok: true,
    status: 'charge_failed',
    message: actorIsClient
      ? 'התור בוטל, אך חיוב דמי הביטול נכשל. נותן השירות יעודכן.'
      : `החיוב נדחה (קוד ${result.responseCode}). התור סומן כבוטל – ניתן לנסות שוב או לוותר על החיוב.`,
  };
}

/** Client presses "ביטול תור": free before the deadline, otherwise the fee is charged. */
export async function clientCancelBooking(db: UserClient, userId: string, bookingId: string): Promise<BookingActionResult> {
  const { data: b } = await db.from('bookings').select('client_id, status').eq('id', bookingId).maybeSingle();
  if (!b || b.client_id !== userId) return fail('אין הרשאה לפעולה זו', 403);
  if (b.status !== 'scheduled') return fail('התור כבר אינו פעיל');

  const { data: quote, error } = await db.rpc('get_cancellation_quote', { p_booking_id: bookingId });
  if (error || !quote?.[0]) return fail('התור לא נמצא', 404);

  if (quote[0].is_free) return setStatus(db, bookingId, 'cancelled_free');
  return chargeFlow(bookingId, userId, true);
}

export type ProviderBookingAction =
  | 'complete'
  | 'cancel_free'
  | 'cancel_charge'
  | 'resolve_pending_charged'
  | 'resolve_pending_failed';

/**
 * Manual reconciliation of a booking stuck in charge_pending (unknown charge
 * outcome). The provider checks the Tranzila portal first, then records what
 * actually happened. This never calls Tranzila.
 */
async function resolvePending(
  userId: string,
  bookingId: string,
  charged: boolean,
): Promise<BookingActionResult> {
  const admin = supabaseAdmin();
  const { data: b } = await admin
    .from('bookings')
    .select('provider_id, status, service_price_snapshot, cancellation_fee_pct_snapshot, cancellation_fee_cap_snapshot')
    .eq('id', bookingId)
    .maybeSingle();
  if (!b || b.provider_id !== userId) return fail('התור לא נמצא', 404);
  if (b.status !== 'charge_pending') return fail('התור אינו ממתין לבירור חיוב');

  const fee = calcCancellationFee(
    b.service_price_snapshot,
    b.cancellation_fee_pct_snapshot,
    b.cancellation_fee_cap_snapshot,
  );
  const { data, error } = await admin
    .from('bookings')
    .update({
      status: charged ? 'cancelled_charged' : 'charge_failed',
      charged_amount: charged ? fee : 0,
      tranzila_response_code: 'MANUAL_RECONCILED',
    })
    .eq('id', bookingId)
    .eq('status', 'charge_pending')
    .select('status')
    .maybeSingle();
  if (error || !data) return fail('עדכון התור נכשל', 500);
  return {
    ok: true,
    status: data.status,
    chargedAmount: charged ? fee : undefined,
    message: charged ? 'התור סומן כבוטל וחויב (בירור ידני)' : 'התור סומן כבוטל ללא חיוב שנגבה (בירור ידני)',
  };
}

export async function providerBookingAction(
  db: UserClient, userId: string, bookingId: string, action: ProviderBookingAction,
): Promise<BookingActionResult> {
  const { data: b } = await db.from('bookings').select('provider_id').eq('id', bookingId).maybeSingle();
  if (!b || b.provider_id !== userId) return fail('התור לא נמצא', 404);

  if (action === 'complete') return setStatus(db, bookingId, 'completed');
  if (action === 'cancel_free') return setStatus(db, bookingId, 'cancelled_free');
  if (action === 'resolve_pending_charged') return resolvePending(userId, bookingId, true);
  if (action === 'resolve_pending_failed') return resolvePending(userId, bookingId, false);
  return chargeFlow(bookingId, userId, false);
}
