'use client';
import { useState } from 'react';
import { Alert, Avatar, Badge, Button, Card, DateBlock, Empty, Field, Input, Modal, Select } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import {
  BOOKING_STATUS_LABEL, bookingFee, formatDateTime, formatDuration, formatILS, freeCancelDeadline, relativeDayLabel,
  type Booking, type BookingStatus,
} from '@/lib/types';
import { clientDisplayName, type ProviderData } from './useProviderData';

const STATUS_COLOR: Record<BookingStatus, 'green' | 'yellow' | 'red' | 'gray' | 'blue'> = {
  scheduled: 'blue', completed: 'green', cancelled_free: 'gray', cancelled_charged: 'yellow',
  charge_pending: 'yellow', charge_failed: 'red',
};

type Action = 'complete' | 'cancel_free' | 'cancel_charge' | 'resolve_pending_charged' | 'resolve_pending_failed';

export function BookingsTab({ data, reload, onGoTo }: {
  data: ProviderData;
  reload: () => Promise<void>;
  onGoTo?: (tab: 'clients' | 'services') => void;
}) {
  const [msg, setMsg] = useState<{ kind: 'success' | 'error' | 'warning'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmCharge, setConfirmCharge] = useState<Booking | null>(null);
  const [newOpen, setNewOpen] = useState(false);

  const now = Date.now();
  const upcoming = data.bookings.filter((b) => b.status === 'scheduled' && new Date(b.ends_at).getTime() >= now);
  const needsAttention = data.bookings.filter((b) =>
    (b.status === 'scheduled' && new Date(b.ends_at).getTime() < now) || b.status === 'charge_failed' || b.status === 'charge_pending');
  const history = data.bookings
    .filter((b) => !upcoming.includes(b) && !needsAttention.includes(b))
    .reverse();

  async function act(b: Booking, action: Action) {
    setBusyId(b.id);
    setMsg(null);
    const res = await fetch(`/api/bookings/${b.id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const body = await res.json().catch(() => ({}));
    setBusyId(null);
    setConfirmCharge(null);
    if (!res.ok) setMsg({ kind: 'error', text: body.error ?? 'הפעולה נכשלה' });
    else setMsg({ kind: body.status === 'cancelled_charged' || body.status === 'completed' || body.status === 'cancelled_free' ? 'success' : 'warning', text: body.message });
    await reload();
  }

  function row(b: Booking) {
    const fee = bookingFee(b);
    const busy = busyId === b.id;
    const clientName = clientDisplayName(undefined, data.profiles, b.client_id);
    const rel = relativeDayLabel(b.scheduled_at);
    return (
      <Card key={b.id} className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
        <DateBlock
          iso={b.scheduled_at}
          tone={b.status === 'charge_failed' || b.status === 'charge_pending' ? 'amber' : b.status === 'scheduled' ? 'brand' : 'slate'}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Avatar name={clientName} className="size-7 text-[11px]" />
            <span className="font-bold text-slate-900">{clientName}</span>
            {rel && b.status === 'scheduled' && <Badge color="blue">{rel}</Badge>}
            <Badge color={STATUS_COLOR[b.status]}>{BOOKING_STATUS_LABEL[b.status]}</Badge>
          </div>
          <p className="text-sm leading-relaxed text-slate-500">
            {b.service_title_snapshot} · {formatILS(b.service_price_snapshot)}
            {b.status === 'cancelled_charged' && <> · נגבו {formatILS(b.charged_amount)}</>}
            {b.tranzila_confirmation_code && <> · אישור <span dir="ltr">{b.tranzila_confirmation_code}</span></>}
            {(b.status === 'charge_failed' || b.status === 'charge_pending') && b.tranzila_response_code && <> · קוד <span dir="ltr">{b.tranzila_response_code}</span></>}
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
          {b.status === 'scheduled' && (
            <>
              <Button variant="secondary" loading={busy} onClick={() => act(b, 'complete')}>סמן כהושלם</Button>
              <Button variant="secondary" disabled={busy} onClick={() => confirm('לבטל את התור ללא חיוב?') && act(b, 'cancel_free')}>ביטול ללא חיוב</Button>
              <Button variant="danger" loading={busy} disabled={Date.now() <= freeCancelDeadline(b).getTime()}
                title={Date.now() <= freeCancelDeadline(b).getTime() ? `חיוב אפשרי רק אחרי ${formatDateTime(freeCancelDeadline(b))} (סוף חלון הביטול החינמי)` : undefined}
                onClick={() => setConfirmCharge(b)}>ביטול וחיוב {b.cancellation_fee_pct_snapshot}%</Button>
            </>
          )}
          {b.status === 'charge_pending' && (
            <>
              <Button variant="secondary" loading={busy}
                onClick={() => confirm('בדקתם בפורטל טרנזילה שהחיוב אכן בוצע? התור יסומן כבוטל וחויב.') && act(b, 'resolve_pending_charged')}>
                בדקתי בטרנזילה – חויב
              </Button>
              <Button variant="ghost" disabled={busy}
                onClick={() => confirm('בדקתם בפורטל טרנזילה שלא בוצע חיוב? התור יסומן כבוטל ללא חיוב שנגבה, ואפשר יהיה לנסות לחייב שוב.') && act(b, 'resolve_pending_failed')}>
                בדקתי בטרנזילה – לא חויב
              </Button>
            </>
          )}
          {b.status === 'charge_failed' && (
            <>
              <Button variant="secondary" loading={busy} onClick={() => setConfirmCharge(b)}>ניסיון חיוב חוזר ({formatILS(fee)})</Button>
              <Button variant="ghost" disabled={busy} onClick={() => confirm('לוותר על דמי הביטול?') && act(b, 'cancel_free')}>ויתור על החיוב</Button>
            </>
          )}
        </div>
      </Card>
    );
  }

  const confirmLink = confirmCharge && data.links.find((l) => l.client_id === confirmCharge.client_id);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {upcoming.length > 0
            ? <>התור הבא: <strong className="text-slate-800">{formatDateTime(upcoming[0].scheduled_at)}</strong></>
            : 'כאן יופיעו התורים שלכם'}
        </p>
        <Button onClick={() => setNewOpen(true)} className="shrink-0">
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="size-4">
            <path d="M12 5v14M5 12h14" />
          </svg>
          תור חדש
        </Button>
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      {needsAttention.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="flex items-center gap-2 font-bold text-amber-800">
            דורשים טיפול
            <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-amber-400 px-1.5 py-0.5 text-xs font-bold text-amber-950">{needsAttention.length}</span>
          </h2>
          {needsAttention.map(row)}
        </section>
      )}
      <section className="space-y-2.5">
        <h2 className="font-bold text-slate-900">
          תורים קרובים{upcoming.length > 0 && <span className="font-semibold text-slate-400"> · {upcoming.length}</span>}
        </h2>
        {upcoming.length ? upcoming.map(row) : (
          <Empty
            title="אין תורים קרובים"
            action={
              data.services.some((sv) => sv.is_active) && data.links.some((l) => l.status === 'active')
                ? <Button onClick={() => setNewOpen(true)}>קביעת תור ראשון</Button>
                : onGoTo && (
                    <Button onClick={() => onGoTo(data.services.some((sv) => sv.is_active) ? 'clients' : 'services')}>
                      {data.services.some((sv) => sv.is_active) ? 'הזמנת לקוח' : 'הוספת שירות'}
                    </Button>
                  )
            }
          >
            {data.services.some((sv) => sv.is_active)
              ? 'קבעו תור ידנית, או שלחו ללקוח קישור הזמנה כדי שיקבע בעצמו.'
              : 'הוסיפו שירות ראשון, ואז תוכלו להזמין לקוחות ולקבוע תורים.'}
          </Empty>
        )}
      </section>
      {history.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="font-bold text-slate-600">
            היסטוריה<span className="font-semibold text-slate-400"> · {history.length}</span>
          </h2>
          {history.map(row)}
        </section>
      )}

      <Modal open={!!confirmCharge} onClose={() => setConfirmCharge(null)} title="ביטול וחיוב דמי ביטול">
        {confirmCharge && (
          <div className="space-y-4">
            <p className="text-slate-700">
              {clientDisplayName(undefined, data.profiles, confirmCharge.client_id)} · {confirmCharge.service_title_snapshot}
              <span className="block text-sm text-slate-500">{formatDateTime(confirmCharge.scheduled_at)}</span>
            </p>
            <p className="rounded-xl bg-red-50 px-4 py-3 text-center text-red-900 ring-1 ring-inset ring-red-100">
              {formatILS(confirmCharge.service_price_snapshot)} × {confirmCharge.cancellation_fee_pct_snapshot}%
              {confirmCharge.cancellation_fee_cap_snapshot != null && ` (עד ${formatILS(confirmCharge.cancellation_fee_cap_snapshot)})`}
              {' = '}<strong className="text-lg">{formatILS(bookingFee(confirmCharge))}</strong>
            </p>
            {confirmLink?.has_payment_method
              ? <p className="text-sm text-slate-600">החיוב יבוצע מהכרטיס <span dir="ltr">**** {confirmLink.card_last4}</span> דרך מסוף הסליקה שלך.</p>
              : <Alert kind="warning">ללקוח אין אמצעי תשלום שמור – החיוב ייכשל.</Alert>}
            <div className="flex gap-2">
              <Button variant="danger" className="min-h-12 flex-1" loading={busyId === confirmCharge.id} onClick={() => act(confirmCharge, 'cancel_charge')}>
                {busyId === confirmCharge.id ? 'מחייב…' : `אישור חיוב ${formatILS(bookingFee(confirmCharge))}`}
              </Button>
              <Button variant="secondary" onClick={() => setConfirmCharge(null)}>חזרה</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="תור חדש">
        <NewBookingForm data={data} onDone={async () => { setNewOpen(false); setMsg({ kind: 'success', text: 'התור נקבע' }); await reload(); }} />
      </Modal>
    </div>
  );
}

function NewBookingForm({ data, onDone }: { data: ProviderData; onDone: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const clients = data.links.filter((l) => l.status === 'active');
  const services = data.services.filter((s) => s.is_active);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const when = new Date(String(f.get('when')));
    if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) return setError('יש לבחור מועד עתידי');
    setBusy(true);
    setError(null);
    const { error } = await supabaseBrowser().from('bookings').insert({
      client_id: String(f.get('client')),
      service_id: String(f.get('service')),
      scheduled_at: when.toISOString(),
    });
    setBusy(false);
    if (error) return setError(error.message.includes('overlap') ? 'יש כבר תור בזמן הזה' : /[\u0590-\u05FF]/.test(error.message) ? error.message : 'קביעת התור נכשלה');
    await onDone();
  }

  if (!clients.length || !services.length) {
    return (
      <div className="space-y-2 text-sm leading-relaxed text-slate-600">
        <p className="font-semibold text-slate-800">עוד לא אפשר לקבוע תור</p>
        <p>
          {!services.length && 'צריך שירות פעיל אחד לפחות. '}
          {!clients.length && 'צריך לקוח פעיל אחד לפחות — לקוח שהוזמן והצטרף. '}
          השלימו את החסר בלשוניות המתאימות וחזרו לכאן.
        </p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="לקוח">
        <Select name="client" required>
          {clients.map((l) => <option key={l.id} value={l.client_id!}>{clientDisplayName(l, data.profiles)}</option>)}
        </Select>
      </Field>
      <Field label="שירות">
        <Select name="service" required>
          {services.map((s) => (
            <option key={s.id} value={s.id}>{s.title} · {formatDuration(s.duration_minutes)} · {formatILS(s.price)}</option>
          ))}
        </Select>
      </Field>
      <Field label="מועד"><Input name="when" type="datetime-local" required /></Field>
      {error && <Alert kind="error">{error}</Alert>}
      <Button type="submit" loading={busy} className="min-h-12 w-full text-base">קביעת תור</Button>
    </form>
  );
}
