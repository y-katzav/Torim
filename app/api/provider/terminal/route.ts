import { NextResponse, type NextRequest } from 'next/server';
import { jsonError, readJson, requireRole } from '@/lib/api';
import { encryptSecret } from '@/lib/payments/crypto';
import { supabaseAdmin } from '@/lib/supabase/admin';

/**
 * Saves the provider's Tranzila terminal. The password is encrypted here and
 * written with the service role; it is never sent back to the browser.
 * Body: { supplier: string, password?: string, clearPassword?: boolean }
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'provider');
  if ('error' in auth) return auth.error;

  const body = await readJson<{ supplier: string; password: string; clearPassword: boolean }>(req);
  const supplier = typeof body.supplier === 'string' ? body.supplier.trim() : '';
  if (supplier && !/^[A-Za-z0-9_-]{2,40}$/.test(supplier)) return jsonError('שם המסוף יכול להכיל אותיות באנגלית, ספרות, מקף וקו תחתון בלבד');

  const update: { tranzila_supplier: string | null; tranzila_pw_encrypted?: string | null } = { tranzila_supplier: supplier || null };
  if (body.clearPassword) update.tranzila_pw_encrypted = null;
  else if (typeof body.password === 'string' && body.password.length > 0) {
    if (body.password.length > 200) return jsonError('הסיסמה ארוכה מדי');
    update.tranzila_pw_encrypted = encryptSecret(body.password);
  }

  const { error } = await supabaseAdmin().from('providers').update(update).eq('id', auth.user.id);
  if (error) return jsonError('שמירת פרטי המסוף נכשלה', 500);
  return NextResponse.json({ ok: true, hasPassword: update.tranzila_pw_encrypted !== undefined ? !!update.tranzila_pw_encrypted : undefined });
}
