// Pure parsing/validation of Tranzila payloads (unit-testable, no I/O).

export type TokenCallbackPayload = Record<string, string | undefined>;

export interface ParsedTokenCallback {
  token: string;
  last4: string;
  expiry: string; // MMYY
  supplier: string | null;
  confirmationCode: string | null;
}

export type ParseResult =
  | { ok: true; value: ParsedTokenCallback }
  | { ok: false; error: string };

const pad2 = (s: string) => s.padStart(2, '0');

/**
 * Validates the shape of a tokenization notify payload. This does NOT prove
 * authenticity (anyone can POST this shape) — handleTokenCallback additionally
 * checks the one-time nonce and verifies the token server-to-server.
 * Fields Tranzila may or may not echo (supplier/sum/currency/tranmode) are
 * validated when present.
 */
export function parseTokenCallback(
  payload: TokenCallbackPayload,
  opts: { expectedSupplier?: string | null; now?: Date } = {},
): ParseResult {
  if (payload.Response !== '000' && payload.Response !== '0') {
    return { ok: false, error: `DECLINED_${(payload.Response ?? 'NONE').slice(0, 16)}` };
  }

  const supplier = payload.supplier?.trim() || null;
  if (supplier && opts.expectedSupplier && supplier !== opts.expectedSupplier) {
    return { ok: false, error: 'SUPPLIER_MISMATCH' };
  }
  if (payload.sum !== undefined && payload.sum !== '') {
    const sum = Number(payload.sum);
    if (!Number.isFinite(sum) || Math.abs(sum - 1) > 0.001) return { ok: false, error: 'SUM_MISMATCH' };
  }
  if (payload.currency !== undefined && payload.currency !== '' && !['1', 'ILS'].includes(payload.currency.trim())) {
    return { ok: false, error: 'CURRENCY_MISMATCH' };
  }
  if (payload.tranmode !== undefined && payload.tranmode !== '' && !['VK', 'V', 'NK', 'N', 'K'].includes(payload.tranmode.trim().toUpperCase())) {
    return { ok: false, error: 'TRANMODE_MISMATCH' };
  }

  const token = payload.TranzilaTK?.trim() ?? '';
  if (!/^[A-Za-z0-9-]{4,64}$/.test(token)) return { ok: false, error: 'MISSING_TOKEN' };

  const month = (payload.expmonth ?? '').trim();
  const year = (payload.expyear ?? '').trim();
  // Some terminals echo a combined expdate (MMYY) instead of expmonth/expyear.
  const combined = /^(\d{2})(\d{2})$/.exec((payload.expdate ?? '').trim());
  const mm = month || combined?.[1] || '';
  const yy = year ? year.slice(-2) : combined?.[2] || '';
  if (!/^\d{1,2}$/.test(mm) || +mm < 1 || +mm > 12 || !/^\d{2}$/.test(yy)) {
    return { ok: false, error: 'INVALID_EXPIRY' };
  }
  const now = opts.now ?? new Date();
  const expiryYear = 2000 + Number(yy);
  if (expiryYear < now.getFullYear() || (expiryYear === now.getFullYear() && Number(mm) < now.getMonth() + 1)) {
    return { ok: false, error: 'CARD_EXPIRED' };
  }

  const last4 = (payload.ccno ?? '').replace(/\D/g, '').slice(-4);
  if (!/^\d{4}$/.test(last4)) return { ok: false, error: 'INVALID_CARD' };

  const confirmationCode = (payload.ConfirmationCode ?? payload.index ?? '').trim().slice(0, 64) || null;
  return { ok: true, value: { token, last4, expiry: pad2(mm) + yy, supplier, confirmationCode } };
}

export interface ChargeResponse {
  success: boolean;
  responseCode: string;
  confirmationCode: string | null;
  /** Outcome unknown (5xx / unparseable): the charge may have gone through. */
  unknown: boolean;
}

/** Parses the CGI charge response body. Missing Response or HTTP 5xx = unknown, never a decline. */
export function parseChargeResponse(httpStatus: number, bodyText: string): ChargeResponse {
  const parsed = new URLSearchParams(bodyText.trim());
  const responseCode = parsed.get('Response')?.trim();
  if (!responseCode || httpStatus >= 500) {
    return {
      success: false,
      responseCode: responseCode || `HTTP_${httpStatus}`,
      confirmationCode: null,
      unknown: true,
    };
  }
  return {
    success: responseCode === '000' || responseCode === '0',
    responseCode,
    confirmationCode: parsed.get('ConfirmationCode') || parsed.get('index') || null,
    unknown: false,
  };
}
