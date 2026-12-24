'use client';
import { useState } from 'react';
import { Alert, Avatar, Badge, Button, Card, Empty, Field, Input, Modal } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import { PC_STATUS_LABEL, SAFE_PROVIDER_CLIENT_COLUMNS, type ProviderClient } from '@/lib/types';
import { clientDisplayName, type ProviderData } from './useProviderData';

const STATUS_COLOR = { invited: 'yellow', active: 'green', blocked: 'red' } as const;

function inviteLink(appUrl: string, token: string) {
  return `${appUrl}/?invite=${token}`;
}

/** wa.me wants international digits only; Israeli 05x → 9725x. */
function whatsappUrl(text: string, phone?: string | null) {
  let digits = (phone ?? '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = '972' + digits.slice(1);
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function InviteShare({ link, businessName, phone }: { link: string; businessName: string; phone?: string | null }) {
  const [copied, setCopied] = useState(false);
  const message = `שלום! ${businessName} מזמין/ה אותך להצטרף לניהול התורים. להרשמה: ${link}`;
  return (
    <div className="space-y-3">
      <Input readOnly value={link} dir="ltr" onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2500); }}>
          {copied ? 'הועתק ✓' : 'העתקת קישור'}
        </Button>
        <a href={whatsappUrl(message, phone)} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-emerald-600/25 transition hover:bg-emerald-700">
          <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className="size-4.5">
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.5 2.6 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.2Z"/>
          </svg>
          שליחה בוואטסאפ
        </a>
      </div>
      <p className="text-xs text-slate-500">הקישור חד-פעמי. לקוח שנרשם עם האימייל שהזנתם יקושר אוטומטית גם בלי הקישור.</p>
    </div>
  );
}

export function ClientsTab({ data, reload, appUrl, providerId }:
  { data: ProviderData; reload: () => Promise<void>; appUrl: string; providerId: string }) {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [created, setCreated] = useState<ProviderClient | null>(null);
  const [shareFor, setShareFor] = useState<ProviderClient | null>(null);
  const [visibilityFor, setVisibilityFor] = useState<ProviderClient | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const businessName = data.provider?.business_name || 'נותן השירות';

  async function createInvite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get('name')).trim();
    const email = String(f.get('email')).trim();
    const phone = String(f.get('phone')).trim();
    if (!name && !email && !phone) return setError('יש להזין לפחות שם, אימייל או טלפון');
    setBusy(true);
    setError(null);
    const { data: row, error } = await supabaseBrowser()
      .from('provider_clients')
      .insert({ provider_id: providerId, invited_name: name || null, invited_email: email || null, invited_phone: phone || null })
      .select(SAFE_PROVIDER_CLIENT_COLUMNS)
      .single();
    setBusy(false);
    if (error || !row) return setError('יצירת ההזמנה נכשלה');
    setCreated(row as unknown as ProviderClient);
    await reload();
  }

  async function setStatus(link: ProviderClient, status: 'active' | 'blocked') {
    const msg = status === 'blocked'
      ? 'לחסום את הלקוח? הוא לא יוכל לראות את השירותים שלך או לקבוע תורים.'
      : 'לבטל את החסימה?';
    if (!confirm(msg)) return;
    const { error } = await supabaseBrowser().from('provider_clients').update({ status }).eq('id', link.id);
    if (error) setError('עדכון הסטטוס נכשל');
    await reload();
  }

  async function withdraw(link: ProviderClient) {
    if (!confirm('לבטל את ההזמנה? הקישור יפסיק לעבוד.')) return;
    await supabaseBrowser().from('provider_clients').delete().eq('id', link.id);
    await reload();
  }

  async function regenerate(link: ProviderClient) {
    const { data: token, error } = await supabaseBrowser().rpc('regenerate_invite_token', { p_provider_client_id: link.id });
    if (error || !token) return setError('יצירת קישור חדש נכשלה');
    await reload();
    setShareFor({ ...link, invite_token: token });
  }

  const q = query.trim().toLowerCase();
  const visibleLinks = q
    ? data.links.filter((link) => {
        const profile = link.client_id ? data.profiles[link.client_id] : undefined;
        return [clientDisplayName(link, data.profiles), profile?.email, link.invited_email, profile?.phone, link.invited_phone]
          .some((v) => v?.toLowerCase().includes(q));
      })
    : data.links;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-md text-sm leading-relaxed text-slate-500">
          לקוחות רואים אותך ואת השירותים שלך רק אחרי שהזמנת אותם. שלחו קישור הזמנה בוואטסאפ — והלקוח עושה את השאר.
        </p>
        <Button onClick={() => { setCreated(null); setError(null); setInviteOpen(true); }} className="shrink-0">
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="size-4">
            <path d="M12 5v14M5 12h14" />
          </svg>
          הזמנת לקוח
        </Button>
      </div>
      {data.links.length > 4 && (
        <div className="relative">
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="pointer-events-none absolute start-3.5 top-1/2 size-4.5 -translate-y-1/2 text-slate-400">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="חיפוש לקוח לפי שם, אימייל או טלפון"
            aria-label="חיפוש לקוח"
            className="ps-11"
          />
        </div>
      )}
      {error && !inviteOpen && <Alert kind="error">{error}</Alert>}

      {data.links.length === 0 && (
        <Empty
          title="עדיין אין לקוחות"
          action={<Button onClick={() => { setCreated(null); setError(null); setInviteOpen(true); }}>הזמנת הלקוח הראשון</Button>}
        >
          צרו קישור הזמנה ושלחו אותו בוואטסאפ. הלקוח נרשם, שומר כרטיס ומאשר את מדיניות הביטולים — ומאז יכול לקבוע תורים בעצמו.
        </Empty>
      )}
      {data.links.length > 0 && visibleLinks.length === 0 && (
        <Empty title="לא נמצאו לקוחות">אין לקוח שמתאים לחיפוש «{query}». נסו שם או מספר אחר.</Empty>
      )}

      <div className="space-y-2">
        {visibleLinks.map((link) => {
          const profile = link.client_id ? data.profiles[link.client_id] : undefined;
          return (
            <Card key={link.id} className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
              <Avatar name={clientDisplayName(link, data.profiles)} />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900">{clientDisplayName(link, data.profiles)}</span>
                  <Badge color={STATUS_COLOR[link.status]}>{PC_STATUS_LABEL[link.status]}</Badge>
                  {link.status !== 'invited' && (
                    link.has_payment_method
                      ? <Badge color="blue"><span dir="ltr">**** {link.card_last4}</span></Badge>
                      : <Badge color="gray">אין אמצעי תשלום</Badge>
                  )}
                  {link.hidden_service_ids.length > 0 && <Badge>{link.hidden_service_ids.length} שירותים מוסתרים</Badge>}
                </div>
                <p className="truncate text-sm text-slate-500" dir="auto">
                  {[profile?.email ?? link.invited_email, profile?.phone ?? link.invited_phone].filter(Boolean).join(' · ') || '—'}
                  {link.terms_accepted_at && ' · אישר/ה מדיניות ביטולים'}
                </p>
              </div>
              <div className="flex w-full flex-wrap gap-1 sm:w-auto sm:justify-end">
                {link.status === 'invited' && (
                  <>
                    {link.invite_token
                      ? <Button variant="ghost" onClick={() => setShareFor(link)}>קישור הזמנה</Button>
                      : <Button variant="ghost" onClick={() => regenerate(link)}>יצירת קישור</Button>}
                    <Button variant="ghost" onClick={() => regenerate(link)} title="הקישור הקודם יפסיק לעבוד">קישור חדש</Button>
                    <Button variant="ghost" className="text-red-600" onClick={() => withdraw(link)}>ביטול הזמנה</Button>
                  </>
                )}
                {link.status !== 'invited' && (
                  <Button variant="ghost" onClick={() => setVisibilityFor(link)}>שירותים גלויים</Button>
                )}
                {link.status === 'active' && <Button variant="ghost" className="text-red-600" onClick={() => setStatus(link, 'blocked')}>חסימה</Button>}
                {link.status === 'blocked' && <Button variant="ghost" onClick={() => setStatus(link, 'active')}>ביטול חסימה</Button>}
              </div>
            </Card>
          );
        })}
      </div>

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="הזמנת לקוח">
        {created?.invite_token ? (
          <div className="space-y-3">
            <Alert kind="success">ההזמנה נוצרה. שלחו את הקישור ללקוח:</Alert>
            <InviteShare link={inviteLink(appUrl, created.invite_token)} businessName={businessName} phone={created.invited_phone} />
          </div>
        ) : (
          <form onSubmit={createInvite} className="space-y-3">
            <Field label="שם הלקוח"><Input name="name" autoComplete="off" placeholder="למשל: דנה לוי" /></Field>
            <Field label="אימייל" hint="אם הלקוח יירשם עם האימייל הזה – הוא יקושר אליך אוטומטית">
              <Input name="email" type="email" dir="ltr" inputMode="email" autoCapitalize="none" autoCorrect="off" placeholder="name@example.com" className="text-right" />
            </Field>
            <Field label="טלפון" hint="לשליחת הקישור בוואטסאפ"><Input name="phone" type="tel" dir="ltr" inputMode="tel" placeholder="050-0000000" className="text-right" /></Field>
            {error && <Alert kind="error">{error}</Alert>}
            <Button type="submit" loading={busy} className="min-h-12 w-full text-base">יצירת קישור הזמנה</Button>
          </form>
        )}
      </Modal>

      <Modal open={!!shareFor} onClose={() => setShareFor(null)} title="קישור הזמנה">
        {shareFor?.invite_token && <InviteShare link={inviteLink(appUrl, shareFor.invite_token)} businessName={businessName} phone={shareFor.invited_phone} />}
      </Modal>

      <Modal open={!!visibilityFor} onClose={() => setVisibilityFor(null)} title="שירותים גלויים ללקוח">
        {visibilityFor && (
          <VisibilityEditor link={visibilityFor} data={data}
            onSaved={async () => { setVisibilityFor(null); await reload(); }} />
        )}
      </Modal>
    </div>
  );
}

function VisibilityEditor({ link, data, onSaved }: { link: ProviderClient; data: ProviderData; onSaved: () => Promise<void> }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set(link.hidden_service_ids));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const services = data.services.filter((s) => s.is_active);

  async function save() {
    setSaving(true);
    const { error } = await supabaseBrowser().from('provider_clients').update({ hidden_service_ids: [...hidden] }).eq('id', link.id);
    setSaving(false);
    if (error) return setError('השמירה נכשלה');
    await onSaved();
  }

  if (services.length === 0) return <p className="text-sm text-slate-500">אין שירותים פעילים.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">סמנו אילו שירותים {clientDisplayName(link, data.profiles)} יכול/ה לראות ולהזמין.</p>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {services.map((s) => (
          <li key={s.id}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2">
              <input type="checkbox" className="size-5 shrink-0 accent-brand-600" checked={!hidden.has(s.id)}
                onChange={(e) => {
                  const next = new Set(hidden);
                  if (e.target.checked) next.delete(s.id); else next.add(s.id);
                  setHidden(next);
                }} />
              <span className={hidden.has(s.id) ? 'text-slate-400' : 'font-medium text-slate-800'}>{s.title}</span>
            </label>
          </li>
        ))}
      </ul>
      {error && <Alert kind="error">{error}</Alert>}
      <Button onClick={save} loading={saving} className="min-h-12 w-full text-base">שמירה</Button>
    </div>
  );
}
