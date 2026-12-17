import { NextResponse, type NextRequest } from 'next/server';
import { jsonError, requireRole } from '@/lib/api';
import { clientCancelBooking } from '@/lib/payments/cancellation';

/** Client cancels own booking: free before the deadline, otherwise charged. */
export async function POST(req: NextRequest, { params }: RouteContext<'/api/bookings/[id]/cancel'>) {
  const auth = await requireRole(req, 'client');
  if ('error' in auth) return auth.error;
  const { id } = await params;
  const result = await clientCancelBooking(auth.supabase, auth.user.id, id);
  return result.ok ? NextResponse.json(result) : jsonError(result.error, result.httpStatus);
}
