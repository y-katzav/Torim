import { NextResponse, type NextRequest } from 'next/server';
import { jsonError, readJson, requireRole } from '@/lib/api';
import { providerBookingAction, type ProviderBookingAction } from '@/lib/payments/cancellation';

const ACTIONS: ProviderBookingAction[] = ['complete', 'cancel_free', 'cancel_charge', 'resolve_pending_charged', 'resolve_pending_failed'];

/** Provider: { action: 'complete' | 'cancel_free' | 'cancel_charge' } */
export async function POST(req: NextRequest, { params }: RouteContext<'/api/bookings/[id]/action'>) {
  const auth = await requireRole(req, 'provider');
  if ('error' in auth) return auth.error;
  const { id } = await params;
  const { action } = await readJson<{ action: ProviderBookingAction }>(req);
  if (!action || !ACTIONS.includes(action)) return jsonError('פעולה לא מוכרת');
  const result = await providerBookingAction(auth.supabase, auth.user.id, id, action);
  return result.ok ? NextResponse.json(result) : jsonError(result.error, result.httpStatus);
}
