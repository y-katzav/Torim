import { NextResponse, type NextRequest } from 'next/server';
import { jsonError, readJson, requireRole } from '@/lib/api';
import { encryptSecret } from '@/lib/payments/crypto';
import { supabaseAdmin } from '@/lib/supabase/admin';

/**
 * Saves the provider's Tranzila terminal. The password is encrypted here and
 * written with the service role; it is never sent back to the browser.
 * Body: { supplier, password?, clearPassword?, clearSavedCards? }
 *
 * Saved card tokens are bound to the terminal that created them. Changing the
 * supplier while clients have saved cards therefore requires an explicit
 * clearSavedCards=true (clients will need to save their card again);
 * otherwise the request is refused with 409 + code SUPPLIER_CHANGE_BLOCKED.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, 'provider');
  if ('error' in auth) return auth.error;

  const body = await readJson<{
    supplier: string; password: string; clearPassword: boolean; clearSavedCards: boolean;
  }>(req);
  const supplier = typeof body.supplier === 'string' ? body.supplier.trim() : '';
  if (supplier && !/^[A-Za-z0-9_-]{2,40}$/.test(supplier)) return jsonError('שם המסוף יכול להכיל אותיות באנגלית, ספרות, מקף וקו תחתון בלבד');
  if (typeof body.password === 'string' && body.password.length > 200) return jsonError('הסיסמה ארוכה מדי');

  const admin = supabaseAdmin();
  const { data: current } = await admin
    .from('providers')
    .select('tranzila_supplier')
    .eq('id', auth.user.id)
    .maybeSingle();
  const supplierChanged = (current?.tranzila_supplier ?? null) !== (supplier || null);

  let savedCards = 0;
  if (supplierChanged) {
    const { count } = await admin
      .from('provider_clients')
      .select('id', { count: 'exact', head: true })
      .eq('provider_id', auth.user.id)
      .not('tranzila_token', 'is', null);
    savedCards = count ?? 0;
    if (savedCards > 0 && body.clearSavedCards !== true) {
      return NextResponse.json(
        {
          error: `ל-${savedCards} לקוחות יש כרטיס שמור במסוף הנוכחי. החלפת מסוף תבטל את הכרטיסים השמורים והלקוחות יצטרכו לשמור כרטיס מחדש.`,
          code: 'SUPPLIER_CHANGE_BLOCKED',
          savedCards,
        },
        { status: 409 },
      );
    }
  }

  const update: { tranzila_supplier: string | null; tranzila_pw_encrypted?: string | null } = { tranzila_supplier: supplier || null };
  if (body.clearPassword) update.tranzila_pw_encrypted = null;
  else if (typeof body.password === 'string' && body.password.length > 0) {
    update.tranzila_pw_encrypted = encryptSecret(body.password);
  }

  const { error } = await admin.from('providers').update(update).eq('id', auth.user.id);
  if (error) return jsonError('שמירת פרטי המסוף נכשלה', 500);

  if (supplierChanged && savedCards > 0) {
    const { error: clearErr } = await admin
      .from('provider_clients')
      .update({ tranzila_token: null, card_expiry: null, card_last4: null })
      .eq('provider_id', auth.user.id)
      .not('tranzila_token', 'is', null);
    if (clearErr) return jsonError('המסוף נשמר אך ניקוי הכרטיסים השמורים נכשל. פנו לתמיכה.', 500);
  }

  return NextResponse.json({
    ok: true,
    hasPassword: update.tranzila_pw_encrypted !== undefined ? !!update.tranzila_pw_encrypted : undefined,
    clearedSavedCards: supplierChanged ? savedCards : 0,
  });
}
