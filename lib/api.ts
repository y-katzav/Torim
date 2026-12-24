import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { getSessionProfile } from '@/lib/supabase/server';
import type { UserRole } from '@/lib/types';

export const jsonError = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Blocks cross-site POSTs (CSRF) on cookie-authenticated routes. */
export function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  return !origin || origin === req.nextUrl.origin;
}

export function clientIp(req: NextRequest): string | null {
  const fwd = req.headers.get('x-forwarded-for');
  return fwd?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || null;
}

/** Authenticated caller with the given role, or an error response. */
export async function requireRole(req: NextRequest, role: UserRole) {
  if (!sameOrigin(req)) return { error: jsonError('בקשה לא מורשית', 403) } as const;
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || !profile) return { error: jsonError('יש להתחבר מחדש', 401) } as const;
  if (profile.role !== role) return { error: jsonError('אין הרשאה לפעולה זו', 403) } as const;
  return { supabase, user, profile } as const;
}

export async function readJson<T>(req: NextRequest): Promise<Partial<T>> {
  try {
    return (await req.json()) as Partial<T>;
  } catch {
    return {};
  }
}
