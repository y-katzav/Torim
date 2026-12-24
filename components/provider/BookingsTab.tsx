'use client';
import { useState } from 'react';
import { Alert, Badge, Button, Card, Empty, Field, Input, Modal } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/client';
import {
  BOOKING_STATUS_LABEL, bookingFee, formatDateTime, formatILS, freeCancelDeadline, type Booking, type BookingStatus,
} from '@/lib/types';
import { clientDisplayName, type ProviderData } from './useProviderData';

const STATUS_COLOR: Record<BookingStatus, 'green' | 'yellow' | 'red' | 'gray' | 'blue'> = {
  scheduled: 'blue', completed: 'green', cancelled_free: 'gray', cancelled_charged: 'yellow',
  charge_pending: 'yellow', charge_failed: 'red',
};

type Action = 'complete' | 'cancel_free' | 'cancel_charge' | 'resolve_pending_charged' | 'resolve_pending_failed';

export function BookingsTab({ data, reload }: { data: ProviderData; reload: () => Promise<void> }) {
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
    return (
      <Card key={b.id} className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{clientDisplayName(undefined, data.profiles, b.client_id)}</span>
            <Badge color={STATUS_COLOR[b.status]}>{BOOKING_STATUS_LABEL[b.status]}</Badge>
          </div>
          <p className="text-sm text-slate-500">
            {formatDateTime(b.scheduled_at)} · {b.service_title_snapshot} · {formatILS(b.service_price_snapshot)}
            {b.status === 'cancelled_charged' && <> · נגבו {formatILS(b.charged_amount)}</>}
            {b.tranzila_confirmation_code && <> · אישור <span dir="ltr">{b.tranzila_confirmation_code}</span></>}
            {(b.status === 'charge_failed' || b.status === 'charge_pending') && b.tranzila_response_code && <> · קוד <span dir="ltr">{b.tranzila_response_code}</span></>}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {b.status === 'scheduled' && (
            <>
              <Button variant="secondary" disabled={busy} onClick={() => act(b, 'complete')}>סמן כהושלם</Button>
              <Button variant="secondary" disabled={busy} onClick={() => confirm('לבטל את התור ללא חיוב?') && act(b, 'cancel_free')}>ביטול ללא חיוב</Button>
              <Button variant="danger" disabled={busy || Date.now() <= freeCancelDeadline(b).getTime()}
                title={Date.now() <= freeCancelDeadline(b).getTime() ? `חיוב אפשרי רק אחרי ${formatDateTime(freeCancelDeadline(b))} (סוף חלון הביטול החינמי)` : undefined}
                onClick={() => setConfirmCharge(b)}>ביטול וחיוב {b.cancellation_fee_pct_snapshot}%</Button>
            </>
          )}
          {b.status === 'charge_pending' && (
            <>
              <Button variant="secondary" disabled={busy}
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
              <Button variant="secondary" disabled={busy} onClick={() => setConfirmCharge(b)}>ניסיון חיוב חוזר ({formatILS(fee)})</Button>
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
      <div className="flex justify-end">
        <Button onClick={() => setNewOpen(true)}>+ תור חדש</Button>
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      {needsAttention.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold text-amber-800">דורשים טיפול</h2>
          {needsAttention.map(row)}
        </section>
      )}
      <section className="space-y-2">
        <h2 className="font-semibold">תורים קרובים</h2>
        {upcoming.length ? upcoming.map(row) : <Empty title="אין תורים קרובים" />}
      </section>
      {history.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold text-slate-600">היסטוריה</h2>
          {history.map(row)}
        </section>
      )}

      <Modal open={!!confirmCharge} onClose={() => setConfirmCharge(null)} title="ביטול וחיוב דמי ביטול">
        {confirmCharge && (
          <div className="space-y-4">
            <p>
              {formatILS(confirmCharge.service_price_snapshot)} × {confirmCharge.cancellation_fee_pct_snapshot}%
              {confirmCharge.cancellation_fee_cap_snapshot != null && ` (עד ${formatILS(confirmCharge.cancellation_fee_cap_snapshot)})`}
              {' = '}<strong className="text-lg">{formatILS(bookingFee(confirmCharge))}</strong>
            </p>
            {confirmLink?.has_payment_method
              ? <p className="text-sm text-slate-600">החיוב יבוצע מהכרטיס <span dir="ltr">**** {confirmLink.card_last4}</span> דרך מסוף הסליקה שלך.</p>
              : <Alert kind="warning">ללקוח אין אמצעי תשלום שמור – החיוב ייכשל.</Alert>}
            <div className="flex gap-2">
              <Button variant="danger" className="flex-1" disabled={busyId === confirmCharge.id} onClick={() => act(confirmCharge, 'cancel_charge')}>
                {busyId === confirmCharge.id ? 'מחייב…' : 'אישור חיוב'}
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
    return <p className="text-sm text-slate-500">כדי לקבוע תור צריך לפחות לקוח פעיל אחד ושירות פעיל אחד.</p>;
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="לקוח">
        <select name="client" required className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          {clients.map((l) => <option key={l.id} value={l.client_id!}>{clientDisplayName(l, data.profiles)}</option>)}
        </select>
      </Field>
      <Field label="שירות">
        <select name="service" required className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          {services.map((s) => <option key={s.id} value={s.id}>{s.title} – {formatILS(s.price)}</option>)}
        </select>
      </Field>
      <Field label="מועד"><Input name="when" type="datetime-local" required /></Field>
      {error && <Alert kind="error">{error}</Alert>}
      <Button type="submit" disabled={busy} className="w-full">קביעת תור</Button>
    </form>
  );
}
