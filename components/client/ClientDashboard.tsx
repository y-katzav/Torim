'use client';
import { useEffect, useState } from 'react';
import { Alert, Avatar, Badge, Button, Card, DateBlock, Empty, Field, Input, Modal, SkeletonCards, Steps } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import {
  BOOKING_STATUS_LABEL, bookingFee, calcCancellationFee, formatDateTime, formatDuration, formatILS,
  freeCancelDeadline, relativeDayLabel, termsMatchCurrentPolicy,
  type Booking, type Provider, type ProviderClient, type Service,
} from '@/lib/types';
import { useClientData } from './useClientData';

type Notice = { kind: 'success' | 'warning' | 'error'; text: string };

function policyText(p: Provider) {
  const cap = p.cancellation_fee_cap != null ? ` ולא יותר מ-${formatILS(p.cancellation_fee_cap)}` : '';
  return `ביטול עד ${p.free_cancel_hours} שעות לפני מועד התור – ללא חיוב. ביטול מאוחר יותר, או אי-הגעה, יחויבו בדמי ביטול של ${p.default_cancellation_pct}% ממחיר השירות${cap}.`;
}

export function ClientDashboard({ clientId, mockPayments, notice }:
  { clientId: string; mockPayments: boolean; notice?: Notice }) {
  const { data, loading, error, reload } = useClientData(clientId);
  const [msg, setMsg] = useState<Notice | null>(notice ?? null);
  const [setupFor, setSetupFor] = useState<ProviderClient | null>(null);
  const [bookFor, setBookFor] = useState<Service | null>(null);
  const [cancelFor, setCancelFor] = useState<Booking | null>(null);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200/70" aria-hidden />
        <SkeletonCards rows={2} />
      </div>
    );
  }

  const providerName = (id: string) => data.providers[id]?.business_name || 'נותן שירות';
  const upcoming = data.bookings.filter((b) => b.status === 'scheduled' && new Date(b.scheduled_at).getTime() > Date.now());
  const past = data.bookings.filter((b) => !upcoming.includes(b)).reverse();

  return (
    <div className="space-y-8">
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {error && <Alert kind="error">{error}</Alert>}

      <section className="space-y-3">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">נותני השירות שלי</h1>
        {data.links.length === 0 ? (
          <Empty title="עדיין לא חוברת לאף נותן שירות">
            <p>נותני שירות מופיעים כאן רק אחרי שהם מזמינים אותך.</p>
            <p className="mt-1">בקשו מנותן השירות לשלוח לכם קישור הזמנה, או לצרף אתכם לפי כתובת האימייל שאיתה נרשמתם.</p>
          </Empty>
        ) : (
          data.links.map((link) => {
            const provider = data.providers[link.provider_id];
            if (!provider) return null;
            const services = data.services.filter((s) => s.provider_id === link.provider_id);
            const ready = link.has_payment_method && termsMatchCurrentPolicy(link, provider);
            return (
              <Card key={link.id} className="space-y-5 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <Avatar name={provider.business_name || 'נותן שירות'} className="size-12 text-base" />
                    <div className="min-w-0 space-y-1">
                      <h2 className="text-lg font-bold text-slate-900">{provider.business_name || 'נותן שירות'}</h2>
                      <p className="max-w-xl text-sm leading-relaxed text-slate-500">{policyText(provider)}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-stretch gap-2 sm:items-end">
                    {ready
                      ? <Badge color="green">אמצעי תשלום שמור:&nbsp;<span dir="ltr">**** {link.card_last4}</span></Badge>
                      : <Badge color="yellow">{link.has_payment_method ? 'המדיניות השתנתה – נדרש אישור מחדש' : 'עוד צעד אחד וקובעים תור'}</Badge>}
                    <Button variant={ready ? 'ghost' : 'primary'} onClick={() => setSetupFor(link)} className={ready ? '' : 'min-h-12 px-5 text-base'}>
                      {ready ? 'החלפת אמצעי תשלום' : 'אישור מדיניות ושמירת כרטיס'}
                    </Button>
                  </div>
                </div>

                {!ready && (
                  <div className="rounded-2xl bg-slate-50 px-4 py-4 ring-1 ring-inset ring-slate-100">
                    <Steps
                      steps={['אישור מדיניות ביטולים', 'שמירת כרטיס (בלי חיוב)', 'קביעת תור']}
                      current={0}
                    />
                    <p className="mt-3 text-center text-xs leading-relaxed text-slate-500">
                      שמירת הכרטיס אינה מחייבת דבר. חיוב יתבצע רק בביטול מאוחר או אי־הגעה, לפי המדיניות שאישרתם.
                    </p>
                  </div>
                )}

                {services.length === 0 ? (
                  <p className="text-sm text-slate-500">אין כרגע שירותים זמינים.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200">
                    {services.map((s) => (
                      <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5 transition hover:bg-slate-50/70">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-slate-900">{s.title}</p>
                          <p className="mt-1 flex flex-wrap gap-1.5 text-xs">
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{formatILS(s.price)}</span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">{formatDuration(s.duration_minutes)}</span>
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800 ring-1 ring-inset ring-amber-100">
                              ביטול מאוחר: {formatILS(calcCancellationFee(s.price, provider.default_cancellation_pct, provider.cancellation_fee_cap))}
                            </span>
                          </p>
                        </div>
                        <Button
                          variant={ready ? 'primary' : 'secondary'}
                          disabled={!ready}
                          aria-describedby={ready ? undefined : `setup-hint-${link.id}`}
                          onClick={() => setBookFor(s)}
                          className="shrink-0"
                        >
                          קביעת תור
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                {!ready && services.length > 0 && (
                  <p id={`setup-hint-${link.id}`} className="text-xs leading-relaxed text-slate-500">
                    כפתורי קביעת התור ייפתחו אחרי אישור המדיניות ושמירת הכרטיס למעלה.
                  </p>
                )}
              </Card>
            );
          })
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-extrabold tracking-tight text-slate-900">התורים שלי</h2>
        {upcoming.length === 0 && (
          <Empty title="אין תורים קרובים">
            {data.links.length > 0
              ? 'בחרו שירות למעלה וקבעו תור — זה לוקח פחות מדקה.'
              : 'אחרי שנותן שירות יזמין אתכם, תוכלו לקבוע כאן תורים.'}
          </Empty>
        )}
        {upcoming.map((b) => {
          const deadline = freeCancelDeadline(b);
          const freeStill = Date.now() <= deadline.getTime();
          const rel = relativeDayLabel(b.scheduled_at);
          return (
            <Card key={b.id} className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
              <DateBlock iso={b.scheduled_at} />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900">{b.service_title_snapshot}</span>
                  {rel && <Badge color="blue">{rel}</Badge>}
                </p>
                <p className="text-sm text-slate-500">
                  אצל {providerName(b.provider_id)} · {formatILS(b.service_price_snapshot)}
                </p>
                <p className={`text-xs font-medium ${freeStill ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {freeStill
                    ? `ביטול חינם עד ${formatDateTime(deadline)}`
                    : `חלף מועד הביטול החינמי — ביטול עכשיו יחויב ב־${formatILS(bookingFee(b))}`}
                </p>
              </div>
              <Button variant="secondary" className="text-red-700 hover:border-red-200 hover:bg-red-50" onClick={() => setCancelFor(b)}>
                ביטול תור
              </Button>
            </Card>
          );
        })}
        {past.length > 0 && (
          <details className="rounded-xl border border-slate-200 bg-white">
            <summary className="flex min-h-12 cursor-pointer items-center px-4 py-3 text-sm font-semibold text-slate-600 hover:text-slate-900">תורים קודמים ומבוטלים ({past.length})</summary>
            <ul className="divide-y divide-slate-100">
              {past.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <span>{formatDateTime(b.scheduled_at)} · {b.service_title_snapshot} · {providerName(b.provider_id)}</span>
                  <span className="flex items-center gap-2">
                    {b.status === 'cancelled_charged' && <span className="text-slate-600">חויב {formatILS(b.charged_amount)}</span>}
                    <Badge>{BOOKING_STATUS_LABEL[b.status]}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <Modal open={!!setupFor} onClose={() => setSetupFor(null)} title="אמצעי תשלום ומדיניות ביטולים">
        {setupFor && data.providers[setupFor.provider_id] && (
          <PaymentSetup
            link={setupFor}
            provider={data.providers[setupFor.provider_id]}
            mockPayments={mockPayments}
            onDone={async (last4) => {
              setSetupFor(null);
              setMsg({ kind: 'success', text: `אמצעי התשלום נשמר${last4 ? ` (**** ${last4})` : ''}. לא בוצע חיוב.` });
              await reload();
            }}
          />
        )}
      </Modal>

      <Modal open={!!bookFor} onClose={() => setBookFor(null)} title={`קביעת תור – ${bookFor?.title ?? ''}`}>
        {bookFor && (
          <BookForm service={bookFor} clientId={clientId} provider={data.providers[bookFor.provider_id]}
            onDone={async () => { setBookFor(null); setMsg({ kind: 'success', text: 'התור נקבע בהצלחה' }); await reload(); }} />
        )}
      </Modal>

      <Modal open={!!cancelFor} onClose={() => setCancelFor(null)} title="ביטול תור">
        {cancelFor && (
          <CancelDialog booking={cancelFor} providerName={providerName(cancelFor.provider_id)}
            onClose={() => setCancelFor(null)}
            onDone={async (n) => { setCancelFor(null); setMsg(n); await reload(); }} />
        )}
      </Modal>
    </div>
  );
}

function PaymentSetup({ link, provider, mockPayments, onDone }:
  { link: ProviderClient; provider: Provider; mockPayments: boolean; onDone: (last4?: string) => Promise<void> }) {
  const [agreed, setAgreed] = useState(false);
  const [iframeUrl, setIframeUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!iframeUrl) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'torim:payment-method') return;
      if (e.data.status === 'success') {
        // Live mode: Tranzila's server notify may land a moment after the redirect.
        setTimeout(() => void onDone(e.data.last4), mockPayments ? 0 : 1500);
      } else setError('שמירת הכרטיס נכשלה. נסו שוב.');
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [iframeUrl, mockPayments, onDone]);

  async function start() {
    setBusy(true);
    setError(null);
    const res = await fetch('/api/payments/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ providerClientId: link.id, acceptTerms: true }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(body.error ?? 'אירעה שגיאה');
    setIframeUrl(body.iframeUrl);
  }

  if (iframeUrl) {
    return (
      <div className="space-y-4">
        <Steps steps={['אישור מדיניות', 'שמירת כרטיס', 'קביעת תור']} current={1} />
        <p className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm leading-relaxed text-emerald-900 ring-1 ring-inset ring-emerald-100">
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 size-4.5 shrink-0">
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          פרטי הכרטיס מוזנים ישירות בדף המאובטח של חברת הסליקה ואינם נשמרים אצלנו. לא יבוצע חיוב כעת.
        </p>
        <iframe src={iframeUrl} title="הזנת פרטי כרטיס" className="h-[26rem] w-full rounded-2xl border border-slate-200" allow="payment" />
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Steps steps={['אישור מדיניות', 'שמירת כרטיס', 'קביעת תור']} current={0} />
      <div className="rounded-2xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 ring-1 ring-inset ring-slate-100">
        <p className="mb-1 font-bold text-slate-900">מדיניות הביטולים של {provider.business_name || 'נותן השירות'}</p>
        <p>{policyText(provider)}</p>
        <p className="mt-2">החיוב, אם יידרש, יבוצע מהכרטיס שתשמרו כעת ישירות למסוף הסליקה של נותן השירות.</p>
      </div>
      <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-sm leading-relaxed transition has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand-100 ${agreed ? 'border-brand-500 bg-brand-50' : 'border-slate-300 hover:border-slate-400'}`}>
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-brand-600" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>קראתי ואני מסכים/ה למדיניות הביטולים, כולל חיוב דמי ביטול של {provider.default_cancellation_pct}% בביטול מאוחר.</span>
      </label>
      {error && <Alert kind="error">{error}</Alert>}
      <Button className="min-h-12 w-full text-base" disabled={!agreed} loading={busy} onClick={start}>המשך להזנת כרטיס</Button>
    </div>
  );
}

function BookForm({ service, clientId, provider, onDone }:
  { service: Service; clientId: string; provider?: Provider; onDone: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const when = new Date(String(new FormData(e.currentTarget).get('when')));
    if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) return setError('יש לבחור מועד עתידי');
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().from('bookings').insert({
      client_id: clientId, service_id: service.id, scheduled_at: when.toISOString(),
    });
    setBusy(false);
    if (error) return setError(error.message.includes('overlap') ? 'המועד הזה כבר תפוס. בחרו מועד אחר.' : /[\u0590-\u05FF]/.test(error.message) ? error.message : 'קביעת התור נכשלה');
    await onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-inset ring-slate-100">
        <div>
          <p className="font-bold text-slate-900">{service.title}</p>
          <p className="text-sm text-slate-500">{provider?.business_name || 'נותן השירות'} · {formatDuration(service.duration_minutes)}</p>
        </div>
        <p className="text-lg font-extrabold text-slate-900">{formatILS(service.price)}</p>
      </div>
      <Field label="מועד התור" hint="המחיר ומדיניות הביטולים ננעלים ברגע הקביעה">
        <Input name="when" type="datetime-local" required />
      </Field>
      {provider && (
        <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 ring-1 ring-inset ring-amber-100">
          {policyText(provider)} דמי הביטול לשירות זה: <strong>{formatILS(calcCancellationFee(service.price, provider.default_cancellation_pct, provider.cancellation_fee_cap))}</strong>.
        </p>
      )}
      {error && <Alert kind="error">{error}</Alert>}
      <Button type="submit" loading={busy} className="min-h-12 w-full text-base">אישור וקביעת תור</Button>
    </form>
  );
}

function CancelDialog({ booking, providerName, onClose, onDone }:
  { booking: Booking; providerName: string; onClose: () => void; onDone: (n: Notice) => Promise<void> }) {
  const [quote, setQuote] = useState<{ is_free: boolean; fee: number; free_until: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabaseBrowser().rpc('get_cancellation_quote', { p_booking_id: booking.id }).then(({ data, error }) => {
      if (error || !data?.[0]) setError('לא ניתן לחשב את דמי הביטול');
      else setQuote(data[0]);
    });
  }, [booking.id]);

  async function confirmCancel() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/bookings/${booking.id}/cancel`, { method: 'POST' });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(body.error ?? 'הביטול נכשל');
    await onDone({ kind: body.status === 'cancelled_free' || body.status === 'cancelled_charged' ? 'success' : 'warning', text: body.message });
  }

  const fee = quote?.fee ?? bookingFee(booking);
  return (
    <div className="space-y-4">
      <p>{booking.service_title_snapshot} אצל {providerName}<br />
        <span className="text-sm text-slate-500">{formatDateTime(booking.scheduled_at)}</span></p>
      {!quote && !error && (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-500">
          <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-brand-600" />
          בודק אם הביטול חינם…
        </p>
      )}
      {quote && (quote.is_free ? (
        <Alert kind="success">הביטול ללא חיוב (ביטול חינם אפשרי עד {formatDateTime(quote.free_until)}).</Alert>
      ) : (
        <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p>חלף מועד הביטול החינמי ({formatDateTime(quote.free_until)}). יחויבו דמי ביטול:</p>
          <p className="text-base">
            {formatILS(booking.service_price_snapshot)} × {booking.cancellation_fee_pct_snapshot}%
            {booking.cancellation_fee_cap_snapshot != null && ` (תקרה ${formatILS(booking.cancellation_fee_cap_snapshot)})`}
            {' = '}<strong>{formatILS(fee)}</strong>
          </p>
        </div>
      ))}
      {error && <Alert kind="error">{error}</Alert>}
      <div className="flex gap-2">
        <Button variant="danger" className="min-h-12 flex-1" disabled={!quote} loading={busy} onClick={confirmCancel}>
          {busy ? 'מבטל…' : quote && !quote.is_free ? `ביטול וחיוב ${formatILS(fee)}` : 'אישור ביטול'}
        </Button>
        <Button variant="secondary" onClick={onClose}>חזרה</Button>
      </div>
    </div>
  );
}
