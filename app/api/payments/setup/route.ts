import { NextResponse, type NextRequest } from 'next/server';
import { clientIp, jsonError, readJson, requireRole } from '@/lib/api';
import { env } from '@/lib/env';
import { createTokenizationIframeUrl } from '@/lib/payments/tranzila';
import { supabaseAdmin } from '@/lib/supabase/admin';

/**
 * Client accepts the cancellation policy for ONE provider and receives the
 * tokenization iframe URL for that provider's terminal.
 * Body: { providerClientId: string, acceptTerms: true }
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
  const { data: provider } = await admin.from('providers').select('tranzila_supplier').eq('id', link.provider_id).single();
  const mock = env.useMockPayments();
  if (!mock && !provider?.tranzila_supplier) {
    return jsonError('נותן השירות עדיין לא הגדיר מסוף סליקה. נסו שוב מאוחר יותר.', 409);
  }

  const { error } = await admin
    .from('provider_clients')
    .update({ terms_accepted_at: new Date().toISOString(), terms_accepted_ip: clientIp(req) })
    .eq('id', link.id);
  if (error) return jsonError('שמירת האישור נכשלה', 500);

  return NextResponse.json({ iframeUrl: createTokenizationIframeUrl(provider?.tranzila_supplier ?? null, link.id), mock });
}
