import 'server-only';
import { env } from '@/lib/env';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { decryptSecret, nonceMatchesHash, signState, verifyState } from './crypto';
import { parseChargeResponse, parseTokenCallback, type TokenCallbackPayload } from './tranzila-payload';

export type { TokenCallbackPayload };

/*
 * Tranzila integration (one terminal per provider).
 *
 * USE_MOCK_PAYMENTS=true (default): no network calls. The "iframe" is our own
 * /payments/mock-card page, which posts a Tranzila-shaped payload to the same
 * callback route, so the token flow is exercised end-to-end.
 *
 * Live mode — confirm with Tranzila before going live (see SETUP.md):
 *   - tokenization (TranzilaTK) + VK verify enabled on the terminal
 *   - custom field `pc_state` is echoed back in the notify payload
 *   - token charges via tranzila31tk.cgi are enabled (TRANZILA_CHARGE_URL)
 *   - server-to-server verify tranmode (TRANZILA_VERIFY_TRANMODE, default N=J2)
 *   - the notify URL is allowed; optionally TRANZILA_NOTIFY_IPS allow-list
 *
 * Callback authenticity (defense in depth):
 *   1. Signed, expiring state binds the payload to one provider_clients row.
 *   2. One-time nonce: only its hash is stored (by the setup route) and it is
 *      consumed atomically on success, so a captured payload can't be replayed.
 *   3. The token is verified server-to-server against the provider's terminal
 *      (tranmode N/V with the terminal password) before it is stored, so a
 *      fabricated token posted by the client is rejected.
 *   4. Optional source-IP allow-list (TRANZILA_NOTIFY_IPS) in the route.
 */

// ---------- Types ----------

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
  /** true when we could not determine the outcome (network error / 5xx / timeout). */
  unknown?: boolean;
  /** true when Tranzila answered but recording the result in the DB failed. */
  dbError?: boolean;
}

/** Name of the custom field Tranzila echoes back to us. */
export const STATE_FIELD = 'pc_state';
export const TOKEN_SETUP_TTL_SECONDS = 30 * 60;

// ---------- 1. Tokenization iframe ----------

export function createTokenizationIframeUrl(
  supplier: string | null,
  providerClientId: string,
  nonce: string,
): string {
  const state = signState(providerClientId, nonce, TOKEN_SETUP_TTL_SECONDS);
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

/**
 * Verifies a token server-to-server against the provider's terminal without
 * charging (tranmode N = J2 validity check, V = J5 hold). A fabricated token
 * or a token from another terminal fails here.
 */
async function verifyTokenWithTranzila(args: {
  supplier: string;
  password: string;
  token: string;
  expdate: string;
  last4: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const mode = env.tranzilaVerifyTranmode();
  if (mode === 'OFF') return { ok: true };
  const body = new URLSearchParams({
    supplier: args.supplier,
    TranzilaPW: args.password,
    TranzilaTK: args.token,
    expdate: args.expdate,
    sum: '1',
    currency: '1',
    cred_type: '1',
    tranmode: mode,
    pdesc: 'Card verification',
  });
  try {
    const res = await fetch(env.tranzilaChargeUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(25_000),
      cache: 'no-store',
    });
    const text = await res.text();
    const parsed = parseChargeResponse(res.status, text);
    if (parsed.unknown) return { ok: false, error: 'TOKEN_VERIFY_UNAVAILABLE' };
    if (!parsed.success) return { ok: false, error: `TOKEN_VERIFY_FAILED_${parsed.responseCode}` };
    const echoedLast4 = (new URLSearchParams(text.trim()).get('ccno') ?? '').replace(/\D/g, '').slice(-4);
    if (echoedLast4 && echoedLast4 !== args.last4) return { ok: false, error: 'TOKEN_CARD_MISMATCH' };
    return { ok: true };
  } catch (err) {
    console.error('[tranzila] token verify failed', (err as Error).message);
    return { ok: false, error: 'TOKEN_VERIFY_UNAVAILABLE' };
  }
}

export async function handleTokenCallback(payload: TokenCallbackPayload): Promise<TokenCallbackResult> {
  const state = verifyState(payload[STATE_FIELD]);
  if (!state) return { ok: false, error: 'INVALID_STATE' };

  const db = supabaseAdmin();
  const { data: pc } = await db
    .from('provider_clients')
    .select('id, provider_id, status, terms_accepted_at, token_setup_nonce_hash, token_setup_expires_at')
    .eq('id', state.providerClientId)
    .maybeSingle();
  if (!pc || pc.status !== 'active') return { ok: false, error: 'LINK_NOT_ACTIVE' };
  if (!pc.terms_accepted_at) return { ok: false, error: 'TERMS_NOT_ACCEPTED' };
  if (!nonceMatchesHash(state.nonce, pc.token_setup_nonce_hash)) return { ok: false, error: 'INVALID_NONCE' };
  if (!pc.token_setup_expires_at || new Date(pc.token_setup_expires_at).getTime() < Date.now()) {
    return { ok: false, error: 'STATE_EXPIRED' };
  }

  const { data: provider } = await db
    .from('providers')
    .select('tranzila_supplier, tranzila_pw_encrypted')
    .eq('id', pc.provider_id)
    .maybeSingle();

  const parsed = parseTokenCallback(payload, { expectedSupplier: provider?.tranzila_supplier ?? null });
  if (!parsed.ok) return parsed; // decline/shape error: nonce stays usable for an iframe retry
  const { token, last4, expiry } = parsed.value;

  if (!env.useMockPayments()) {
    if (!provider?.tranzila_supplier || !provider.tranzila_pw_encrypted) {
      return { ok: false, error: 'TERMINAL_NOT_CONFIGURED' };
    }
    let password: string;
    try {
      password = decryptSecret(provider.tranzila_pw_encrypted);
    } catch {
      return { ok: false, error: 'DECRYPT_ERROR' };
    }
    const verified = await verifyTokenWithTranzila({
      supplier: provider.tranzila_supplier,
      password,
      token,
      expdate: expiry,
      last4,
    });
    if (!verified.ok) return verified;
  }

  // Consume the nonce atomically with storing the token (replay-safe).
  const { data: updated, error } = await db
    .from('provider_clients')
    .update({
      tranzila_token: token,
      card_expiry: expiry,
      card_last4: last4,
      token_setup_nonce_hash: null,
      token_setup_expires_at: null,
    })
    .eq('id', pc.id)
    .eq('token_setup_nonce_hash', pc.token_setup_nonce_hash!)
    .select('id')
    .maybeSingle();
  if (error) return { ok: false, error: 'DB_ERROR' };
  if (!updated) return { ok: false, error: 'INVALID_NONCE' };

  return { ok: true, providerClientId: pc.id, last4, expiry };
}

// ---------- 3. Cancellation fee charge ----------

async function callTranzila(p: ChargeParams): Promise<ChargeResult> {
  if (!Number.isFinite(p.amount) || p.amount <= 0 || !/^(0[1-9]|1[0-2])\d{2}$/.test(p.expdate)) {
    return { success: false, responseCode: 'INVALID_CHARGE_PARAMS', confirmationCode: null };
  }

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
    pdesc: `Cancellation fee ${p.bookingId}`.slice(0, 118),
  });
  // Duplicate-charge prevention keyed by booking (needs field 20 on the
  // terminal; see SETUP.md). A retry after a decline is not blocked by it.
  if (env.tranzilaDcDisable()) body.set('DCdisable', p.bookingId);

  try {
    const res = await fetch(env.tranzilaChargeUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(25_000),
      cache: 'no-store',
    });
    return parseChargeResponse(res.status, await res.text());
  } catch (err) {
    console.error('[tranzila] charge failed', p.bookingId, (err as Error).message);
    return { success: false, responseCode: 'NETWORK_ERROR', confirmationCode: null, unknown: true };
  }
}

/**
 * Charges the fee and records the outcome on the booking. The booking must
 * already be locked in 'charge_pending' (see lock_booking_for_charge).
 * Unknown outcome (network/5xx) or a DB recording failure leaves the booking
 * in 'charge_pending' for manual reconciliation — never silently "failed",
 * because retrying could double-charge.
 */
export async function chargeCancellationFee(p: ChargeParams): Promise<ChargeResult> {
  const result = await callTranzila(p);
  const db = supabaseAdmin();

  if (result.unknown) {
    const { error } = await db
      .from('bookings')
      .update({ tranzila_response_code: result.responseCode, tranzila_confirmation_code: null })
      .eq('id', p.bookingId)
      .eq('status', 'charge_pending');
    if (error) console.error('[tranzila] recording unknown outcome failed', p.bookingId, error.message);
    return result;
  }

  const { error } = await db.rpc('finalize_booking_charge', {
    p_booking_id: p.bookingId,
    p_success: result.success,
    p_amount: p.amount,
    p_response_code: result.responseCode,
    p_confirmation_code: result.confirmationCode,
  });
  if (error) {
    console.error('[tranzila] finalize failed', p.bookingId, error.message);
    return { ...result, dbError: true };
  }
  return result;
}
