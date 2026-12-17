import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/lib/env';
import { handleTokenCallback, type TokenCallbackPayload } from '@/lib/payments/tranzila';

/**
 * Tranzila notify URL (server-to-server, form-urlencoded).
 * Authenticity: the signed `pc_state` field (HMAC + expiry) binds the payload
 * to one provider_clients row. No user session is involved.
 *
 * In mock mode the /payments/mock-card page posts here with mock=1, and the
 * token is generated server-side.
 */
export async function POST(req: NextRequest) {
  const payload: TokenCallbackPayload = {};
  const ct = req.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    Object.assign(payload, await req.json().catch(() => ({})));
  } else {
    (await req.formData().catch(() => new FormData())).forEach((v, k) => {
      if (typeof v === 'string') payload[k] = v;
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
