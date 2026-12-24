'use client';
import { useState } from 'react';
import { Alert, Badge, Button, Card, SkeletonCards, Stat, Tabs } from '@/components/ui';
import { formatILS, relativeDayLabel } from '@/lib/types';
import { BookingsTab } from './BookingsTab';
import { ClientsTab } from './ClientsTab';
import { ServicesTab } from './ServicesTab';
import { SettingsTab } from './SettingsTab';
import { useProviderData } from './useProviderData';

type Tab = 'bookings' | 'clients' | 'services' | 'settings';

export function ProviderDashboard({ providerId, mockPayments, appUrl, notice }:
  { providerId: string; mockPayments: boolean; appUrl: string; notice?: string }) {
  const [tab, setTab] = useState<Tab>('bookings');
  const { data, loading, error, reload } = useProviderData(providerId);

  const now = Date.now();
  const upcoming = data.bookings.filter((b) => b.status === 'scheduled' && new Date(b.ends_at).getTime() >= now);
  const todayCount = upcoming.filter((b) => relativeDayLabel(b.scheduled_at) === 'היום').length;
  const needsAttention = data.bookings.filter((b) =>
    (b.status === 'scheduled' && new Date(b.ends_at).getTime() < now) || b.status === 'charge_failed' || b.status === 'charge_pending').length;
  const activeClients = data.links.filter((l) => l.status === 'active').length;
  const invitedClients = data.links.filter((l) => l.status === 'invited').length;
  const activeServices = data.services.filter((s) => s.is_active).length;
  const chargedTotal = data.bookings
    .filter((b) => b.status === 'cancelled_charged')
    .reduce((sum, b) => sum + Number(b.charged_amount ?? 0), 0);

  const terminalReady = !!(data.provider?.tranzila_supplier && data.provider?.has_tranzila_password);
  const setupSteps = [
    { done: activeServices > 0, label: 'הוספת שירות ראשון', tab: 'services' as Tab, cta: 'להוספת שירות' },
    { done: data.links.length > 0, label: 'הזמנת לקוח ראשון', tab: 'clients' as Tab, cta: 'להזמנת לקוח' },
    ...(mockPayments ? [] : [{ done: terminalReady, label: 'חיבור מסוף טרנזילה', tab: 'settings' as Tab, cta: 'להגדרות תשלום' }]),
  ];
  const setupDone = setupSteps.every((s) => s.done);
  const nextStep = setupSteps.find((s) => !s.done);

  const tabs: { id: Tab; label: string; count?: number; alert?: boolean }[] = [
    { id: 'bookings', label: 'תורים', count: needsAttention || upcoming.length, alert: needsAttention > 0 },
    { id: 'clients', label: 'לקוחות', count: invitedClients },
    { id: 'services', label: 'שירותים' },
    { id: 'settings', label: 'הגדרות תשלום' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {data.provider?.business_name || 'העסק שלי'}
          </h1>
          <p className="text-sm text-slate-500">
            דמי ביטול {data.provider?.default_cancellation_pct ?? 5}%
            {data.provider?.cancellation_fee_cap != null && <> (עד {formatILS(data.provider.cancellation_fee_cap)})</>}
            {' '}· ביטול חינם עד {data.provider?.free_cancel_hours ?? 24} שעות לפני התור
          </p>
        </div>
        {mockPayments && <Badge color="yellow">מצב הדגמה – ללא חיובים אמיתיים</Badge>}
      </div>

      {notice && <Alert kind="warning">{notice}</Alert>}
      {error && <Alert kind="error">{error}</Alert>}

      {!loading && !setupDone && (
        <Card className="space-y-4 border-brand-100 bg-gradient-to-bl from-brand-50/80 to-white">
          <div>
            <h2 className="font-bold text-slate-900">כמעט מוכנים לקבל תורים</h2>
            <p className="mt-0.5 text-sm text-slate-600">השלימו את הצעדים הבאים, והלקוחות יוכלו לקבוע תור בעצמם.</p>
          </div>
          <ol className="space-y-2.5">
            {setupSteps.map((step, i) => (
              <li key={step.label} className="flex items-center gap-3 text-sm">
                <span
                  aria-hidden
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    step.done ? 'bg-emerald-500 text-white' : 'bg-white text-slate-500 ring-1 ring-inset ring-slate-300'
                  }`}
                >
                  {step.done ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
                      <path d="m5 13 4 4L19 7" />
                    </svg>
                  ) : i + 1}
                </span>
                <span className={step.done ? 'text-slate-400 line-through' : 'font-medium text-slate-800'}>
                  {step.label}
                  <span className="sr-only">{step.done ? ' – הושלם' : ''}</span>
                </span>
              </li>
            ))}
          </ol>
          {nextStep && (
            <Button onClick={() => setTab(nextStep.tab)} className="w-full sm:w-auto">{nextStep.cta}</Button>
          )}
        </Card>
      )}

      {!loading && setupDone && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="תורים קרובים"
            value={upcoming.length}
            hint={todayCount > 0 ? `${todayCount} מהם היום` : 'אין תורים היום'}
            onClick={() => setTab('bookings')}
          />
          <Stat
            label="דורשים טיפול"
            value={needsAttention}
            hint={needsAttention > 0 ? 'חיובים או תורים שטרם נסגרו' : 'הכול מסודר'}
            tone={needsAttention > 0 ? 'amber' : 'green'}
            onClick={() => setTab('bookings')}
          />
          <Stat
            label="לקוחות פעילים"
            value={activeClients}
            hint={invitedClients > 0 ? `עוד ${invitedClients} ממתינים להצטרפות` : undefined}
            onClick={() => setTab('clients')}
          />
          <Stat
            label="דמי ביטול שנגבו"
            value={formatILS(chargedTotal)}
            hint="סך הכול עד היום"
            tone={chargedTotal > 0 ? 'green' : 'default'}
          />
        </div>
      )}

      <Tabs tabs={tabs} active={tab} onChange={setTab} />
      {loading ? (
        <SkeletonCards />
      ) : (
        <>
          {tab === 'bookings' && <BookingsTab data={data} reload={reload} onGoTo={setTab} />}
          {tab === 'clients' && <ClientsTab data={data} reload={reload} appUrl={appUrl} providerId={providerId} />}
          {tab === 'services' && <ServicesTab data={data} reload={reload} providerId={providerId} />}
          {tab === 'settings' && <SettingsTab data={data} reload={reload} mockPayments={mockPayments} />}
        </>
      )}
    </div>
  );
}
