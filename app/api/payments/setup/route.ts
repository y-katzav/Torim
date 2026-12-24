import { NextResponse, type NextRequest } from 'next/server';
import { clientIp, jsonError, readJson, requireRole } from '@/lib/api';
import { env } from '@/lib/env';
import { hashNonce, newNonce } from '@/lib/payments/crypto';
import { createTokenizationIframeUrl, TOKEN_SETUP_TTL_SECONDS } from '@/lib/payments/tranzila';
import { supabaseAdmin } from '@/lib/supabase/admin';

/**
 * Client accepts the cancellation policy for ONE provider and receives the
 * tokenization iframe URL for that provider's terminal.
 * Body: { providerClientId: string, acceptTerms: true }
 *
 * Records the acceptance together with a snapshot of the policy accepted
 * (pct/cap/free hours), so a later policy change requires re-acceptance.
 * Also stores the hash of a one-time nonce that the Tranzila callback must
 * present (inside the signed state) exactly once.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'client');
  if ('error' in auth) return auth.error;
  const { supabase, user } = auth;

  const body = await readJson<{ providerClientId: string; acceptTerms: boolean }>(req);
  if (typeof body.providerClientId !== 'string') return jsonError('בקשה לא תקינה');
  if (body.acceptTerms !== true) return jsonError('יש לאשר את מדיניות הביטולים');

  // RLS: the client can only read its own link rows.
  const { data: link } = await supabase
    .from('provider_clients')
    .select('id, provider_id, client_id, status')
    .eq('id', body.providerClientId)
    .maybeSingle();
  if (!link || link.client_id !== user.id || link.status !== 'active') return jsonError('נותן השירות לא נמצא', 404);

  const admin = supabaseAdmin();
  const { data: provider } = await admin
    .from('providers')
    .select('tranzila_supplier, tranzila_pw_encrypted, default_cancellation_pct, cancellation_fee_cap, free_cancel_hours')
    .eq('id', link.provider_id)
    .maybeSingle();
  if (!provider) return jsonError('נותן השירות לא נמצא', 404);
  const mock = env.useMockPayments();
  if (!mock && (!provider.tranzila_supplier || !provider.tranzila_pw_encrypted)) {
    return jsonError('נותן השירות עדיין לא הגדיר מסוף סליקה. נסו שוב מאוחר יותר.', 409);
  }

  const nonce = newNonce();
  const { error } = await admin
    .from('provider_clients')
    .update({
      terms_accepted_at: new Date().toISOString(),
      terms_accepted_ip: clientIp(req),
      terms_pct_snapshot: provider.default_cancellation_pct,
      terms_cap_snapshot: provider.cancellation_fee_cap,
      terms_free_hours_snapshot: provider.free_cancel_hours,
      token_setup_nonce_hash: hashNonce(nonce),
      token_setup_expires_at: new Date(Date.now() + TOKEN_SETUP_TTL_SECONDS * 1000).toISOString(),
    })
    .eq('id', link.id)
    .eq('status', 'active');
  if (error) return jsonError('שמירת האישור נכשלה', 500);

  return NextResponse.json({
    iframeUrl: createTokenizationIframeUrl(provider.tranzila_supplier, link.id, nonce),
    mock,
  });
}
