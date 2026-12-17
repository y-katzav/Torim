import 'server-only';
import { supabaseServer } from '@/lib/supabase/server';

const NOTICES: Record<string, string> = {
  provider_invite: 'קישורי הזמנה מיועדים ללקוחות. התחברתם עם חשבון נותן שירות.',
  confirm_failed: 'אישור האימייל נכשל או שהקישור פג תוקף. נסו להתחבר שוב.',
  no_profile: 'לא נמצא פרופיל לחשבון. פנו לתמיכה.',
};

/** Shared data for /login and /signup: invite preview + notice text. */
export async function authPageProps(searchParams: Promise<Record<string, string | string[] | undefined>>) {
  const sp = await searchParams;
  const invite = typeof sp.invite === 'string' && /^[a-f0-9]{16,128}$/.test(sp.invite) ? sp.invite : undefined;
  let inviteBusiness: string | null | undefined;
  if (invite) {
    const supabase = await supabaseServer();
    const { data } = await supabase.rpc('get_invite_preview', { p_token: invite });
    inviteBusiness = data?.[0]?.business_name ?? null;
  }
  const notice = typeof sp.notice === 'string' ? NOTICES[sp.notice] : undefined;
  return { invite, inviteBusiness, notice };
}
