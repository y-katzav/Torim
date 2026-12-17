import 'server-only';
import { env } from '@/lib/env';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { signState, verifyState } from './crypto';

/*
 * Tranzila integration (one terminal per provider).
 *
 * USE_MOCK_PAYMENTS=true (default): no network calls. The "iframe" is our own
 * /payments/mock-card page, which posts a Tranzila-shaped payload to the same
 * callback route, so the token flow is exercised end-to-end.
 *
 * Live mode — confirm with Tranzila before going live:
 *   - the terminal has tokenization (TranzilaTK) and "VK" (verify-only) enabled
 *   - the notify URL below is allowed for the terminal
 *   - field names below match your terminal's API version
 */

// ---------- Types ----------

export type TokenCallbackPayload = Record<string, string | undefined>;

export type TokenCallbackResult =
  | { ok: true; providerClientId: string; last4: string; expiry: string }
  | { ok: false; error: string };

export interface ChargeParams {
  supplier: string | null;
  password: string | null; // decrypted TranzilaPW
  token: string;           // TranzilaTK
  expdate: string;         // MMYY
  amount: number;          // ILS
  bookingId: string;
}

export interface ChargeResult {
  success: boolean;
  responseCode: string;
  confirmationCode: string | null;
  /** true when we could not determine the outcome (network error / timeout). */
  unknown?: boolean;
}

/** Name of the custom field Tranzila echoes back to us. */
export const STATE_FIELD = 'pc_state';

// ---------- 1. Tokenization iframe ----------

export function createTokenizationIframeUrl(supplier: string | null, providerClientId: string): string {
  const state = signState(providerClientId);
  const app = env.appUrl();

  if (env.useMockPayments()) {
    return `${app}/payments/mock-card?${new URLSearchParams({ [STATE_FIELD]: state })}`;
  }
  if (!supplier) throw new Error('TERMINAL_NOT_CONFIGURED');

  const params = new URLSearchParams({
    sum: '1',            // verification amount; VK = verify only, nothing is charged
    currency: '1',       // ILS
    cred_type: '1',      // regular credit
    tranmode: 'VK',      // verify + create token
    TranzilaTK: '1',     // ask Tranzila to return a token
    lang: 'il',
    nologo: '1',
    hidesum: '1',
    notify_url_address: `${app}/api/payments/tranzila/callback`,
    success_url_address: `${app}/payments/done?status=success`,
    fail_url_address: `${app}/payments/done?status=fail`,
    [STATE_FIELD]: state,
  });
  return `${env.tranzilaIframeBase()}/${encodeURIComponent(supplier)}/iframenew.php?${params}`;
}

// ---------- 2. Token callback ----------

const pad2 = (s: string) => s.padStart(2, '0');

/**
 * Parses Tranzila's notify payload and stores the token on provider_clients.
 *
 * TODO before going live: the signed state proves WHICH link the payload is for,
 * but the client can see that state in the iframe URL. Also confirm the
 * transaction with Tranzila (or accept notifies only from Tranzila's IPs) so a
 * client can't post a fabricated token for their own link.
 */
export async function handleTokenCallback(payload: TokenCallbackPayload): Promise<TokenCallbackResult> {
  const providerClientId = verifyState(payload[STATE_FIELD]);
  if (!providerClientId) return { ok: false, error: 'INVALID_STATE' };

  if (payload.Response !== '000') return { ok: false, error: `DECLINED_${payload.Response ?? 'NONE'}` };

  const token = payload.TranzilaTK?.trim();
  const month = (payload.expmonth ?? '').trim();
  const year = (payload.expyear ?? '').trim();
  const last4 = (payload.ccno ?? '').replace(/\D/g, '').slice(-4);
  if (!token || !/^[A-Za-z0-9-]{4,64}$/.test(token)) return { ok: false, error: 'MISSING_TOKEN' };
  if (!/^\d{1,2}$/.test(month) || +month < 1 || +month > 12 || !/^\d{2}(\d{2})?$/.test(year)) {
    return { ok: false, error: 'INVALID_EXPIRY' };
  }
  if (!/^\d{4}$/.test(last4)) return { ok: false, error: 'INVALID_CARD' };
  const expiry = pad2(month) + year.slice(-2); // MMYY

  const db = supabaseAdmin();
  const { data: pc } = await db
    .from('provider_clients')
    .select('id, status, terms_accepted_at')
    .eq('id', providerClientId)
    .single();
  if (!pc || pc.status !== 'active') return { ok: false, error: 'LINK_NOT_ACTIVE' };
  if (!pc.terms_accepted_at) return { ok: false, error: 'TERMS_NOT_ACCEPTED' };

  const { error } = await db
    .from('provider_clients')
    .update({ tranzila_token: token, card_expiry: expiry, card_last4: last4 })
    .eq('id', providerClientId);
  if (error) return { ok: false, error: 'DB_ERROR' };

  return { ok: true, providerClientId, last4, expiry };
}

// ---------- 3. Cancellation fee charge ----------

async function callTranzila(p: ChargeParams): Promise<ChargeResult> {
  if (env.useMockPayments()) {
    await new Promise((r) => setTimeout(r, 500));
    // Mock cards ending in 0002 get a mock token that always declines.
    if (p.token.endsWith('DECLINE')) return { success: false, responseCode: '004', confirmationCode: null };
    return { success: true, responseCode: '000', confirmationCode: 'MOCK-' + Date.now() };
  }

  if (!p.supplier || !p.password) return { success: false, responseCode: 'TERMINAL_NOT_CONFIGURED', confirmationCode: null };

  const body = new URLSearchParams({
    supplier: p.supplier,
    TranzilaPW: p.password,
    TranzilaTK: p.token,
    expdate: p.expdate,
    sum: p.amount.toFixed(2),
    currency: '1',
    cred_type: '1',
    tranmode: 'A',
    pdesc: `Cancellation fee ${p.bookingId}`,
  });
  try {
    const res = await fetch(env.tranzilaChargeUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(25_000),
      cache: 'no-store',
    });
    const parsed = new URLSearchParams((await res.text()).trim());
    const responseCode = parsed.get('Response') ?? `HTTP_${res.status}`;
    return {
      success: responseCode === '000',
      responseCode,
      confirmationCode: parsed.get('ConfirmationCode') || parsed.get('index') || null,
    };
  } catch (err) {
    console.error('[tranzila] charge failed', p.bookingId, (err as Error).message);
    return { success: false, responseCode: 'NETWORK_ERROR', confirmationCode: null, unknown: true };
  }
}

/**
 * Charges the fee and ALWAYS records tranzila_response_code /
 * tranzila_confirmation_code on the booking. The booking must already be
 * locked in 'charge_pending' (see lock_booking_for_charge).
 * If the outcome is unknown (network error), the booking stays in
 * 'charge_pending' for manual reconciliation in the Tranzila portal.
 */
export async function chargeCancellationFee(p: ChargeParams): Promise<ChargeResult> {
  const result = await callTranzila(p);
  const db = supabaseAdmin();

  if (result.unknown) {
    await db
      .from('bookings')
      .update({ tranzila_response_code: result.responseCode, tranzila_confirmation_code: null })
      .eq('id', p.bookingId);
    return result;
  }

  const { error } = await db.rpc('finalize_booking_charge', {
    p_booking_id: p.bookingId,
    p_success: result.success,
    p_amount: p.amount,
    p_response_code: result.responseCode,
    p_confirmation_code: result.confirmationCode,
  });
  if (error) console.error('[tranzila] finalize failed', p.bookingId, error.message);
  return result;
}
