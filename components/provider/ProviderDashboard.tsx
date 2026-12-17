'use client';
import { useState } from 'react';
import { Alert, Tabs } from '@/components/ui';
import { BookingsTab } from './BookingsTab';
import { ClientsTab } from './ClientsTab';
import { ServicesTab } from './ServicesTab';
import { SettingsTab } from './SettingsTab';
import { useProviderData } from './useProviderData';

type Tab = 'bookings' | 'clients' | 'services' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'bookings', label: 'תורים' },
  { id: 'clients', label: 'לקוחות' },
  { id: 'services', label: 'שירותים' },
  { id: 'settings', label: 'הגדרות תשלום' },
];

export function ProviderDashboard({ providerId, mockPayments, appUrl, notice }:
  { providerId: string; mockPayments: boolean; appUrl: string; notice?: string }) {
  const [tab, setTab] = useState<Tab>('bookings');
  const { data, loading, error, reload } = useProviderData(providerId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">{data.provider?.business_name || 'העסק שלי'}</h1>
          <p className="text-sm text-slate-500">
            דמי ביטול: {data.provider?.default_cancellation_pct ?? 5}% · ביטול חינם עד {data.provider?.free_cancel_hours ?? 24} שעות לפני התור
          </p>
        </div>
        {mockPayments && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">מצב הדגמה – ללא חיובים אמיתיים</span>}
      </div>
      {notice && <Alert kind="warning">{notice}</Alert>}
      {error && <Alert kind="error">{error}</Alert>}
      <Tabs tabs={TABS} active={tab} onChange={setTab} />
      {loading ? (
        <p className="py-10 text-center text-slate-500">טוען…</p>
      ) : (
        <>
          {tab === 'bookings' && <BookingsTab data={data} reload={reload} />}
          {tab === 'clients' && <ClientsTab data={data} reload={reload} appUrl={appUrl} providerId={providerId} />}
          {tab === 'services' && <ServicesTab data={data} reload={reload} providerId={providerId} />}
          {tab === 'settings' && <SettingsTab data={data} reload={reload} mockPayments={mockPayments} />}
        </>
      )}
    </div>
  );
}
