import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { clientIp } from '@/lib/api';
import { env } from '@/lib/env';
import { ipAllowed, parseAllowList } from '@/lib/payments/ip-allowlist';
import { handleTokenCallback, type TokenCallbackPayload } from '@/lib/payments/tranzila';

const MAX_BODY_BYTES = 16_384;
const MAX_FIELDS = 64;
const MAX_VALUE_LENGTH = 512;

/**
 * Tranzila notify URL (server-to-server, form-urlencoded). No user session.
 * Authenticity is enforced in handleTokenCallback (signed state + one-time
 * nonce + server-to-server token verification), plus an optional source-IP
 * allow-list here (TRANZILA_NOTIFY_IPS).
 *
 * In mock mode the /payments/mock-card page posts JSON here with mock=1, and
 * the token is generated server-side. JSON is accepted only in mock mode.
 */
export async function POST(req: NextRequest) {
  const allowList = parseAllowList(env.tranzilaNotifyIps());
  if (!ipAllowed(clientIp(req), allowList)) {
    console.warn('[tranzila callback] rejected: IP_NOT_ALLOWED');
    return NextResponse.json({ ok: false, error: 'IP_NOT_ALLOWED' }, { status: 403 });
  }

  const contentLength = Number(req.headers.get('content-length') ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: 'PAYLOAD_TOO_LARGE' }, { status: 413 });
  }

  const payload: TokenCallbackPayload = {};
  const ct = req.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    if (!env.useMockPayments()) {
      return NextResponse.json({ ok: false, error: 'JSON_NOT_ACCEPTED' }, { status: 415 });
    }
    const json = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    for (const [k, v] of Object.entries(json).slice(0, MAX_FIELDS)) {
      if (typeof v === 'string') payload[k] = v.slice(0, MAX_VALUE_LENGTH);
    }
  } else {
    let fields = 0;
    (await req.formData().catch(() => new FormData())).forEach((v, k) => {
      if (typeof v === 'string' && fields++ < MAX_FIELDS) payload[k] = v.slice(0, MAX_VALUE_LENGTH);
    });
  }

  if (payload.mock === '1') {
    if (!env.useMockPayments()) return NextResponse.json({ ok: false, error: 'MOCK_DISABLED' }, { status: 403 });
    const last4 = (payload.ccno ?? '').replace(/\D/g, '').slice(-4);
    payload.Response = '000';
    payload.TranzilaTK = 'MOCKTK' + randomBytes(8).toString('hex') + (last4 === '0002' ? 'DECLINE' : '');
  }

  const result = await handleTokenCallback(payload);
  if (!result.ok) console.warn('[tranzila callback] rejected:', result.error);
  // Tranzila only needs a 200; the mock page reads the JSON.
  return NextResponse.json(result.ok ? { ok: true, last4: result.last4 } : { ok: false, error: result.error },
    { status: result.ok ? 200 : 400 });
}
