import { NextResponse, type NextRequest } from 'next/server';
import { sameOrigin } from '@/lib/api';
import { redirectTo } from '@/lib/origin';
import { supabaseServer } from '@/lib/supabase/server';

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'בקשה לא מורשית' }, { status: 403 });
  }
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  return redirectTo('/login', 303);
}
