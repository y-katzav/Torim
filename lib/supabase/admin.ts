import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import { env } from '@/lib/env';

/**
 * Service-role client: BYPASSES RLS. Server-side only, and only for:
 *  - reading/writing Tranzila secrets (terminal password, card tokens)
 *  - recording terms acceptance and charge results.
 * Always verify the caller's identity with supabaseServer() first.
 */
export function supabaseAdmin() {
  return createClient<Database>(env.supabaseUrl(), env.serviceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
