'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import {
  SAFE_PROVIDER_CLIENT_COLUMNS, SAFE_PROVIDER_COLUMNS,
  type Booking, type Provider, type ProviderClient, type Service,
} from '@/lib/types';

export type ClientData = {
  links: ProviderClient[];               // active links only
  providers: Record<string, Provider>;   // visible through an active link (RLS)
  services: Service[];                   // RLS: active, linked, not hidden
  bookings: Booking[];
};

export function useClientData(clientId: string) {
  const [data, setData] = useState<ClientData>({ links: [], providers: {}, services: [], bookings: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const db = supabaseBrowser();
    const [l, p, s, b] = await Promise.all([
      db.from('provider_clients').select(SAFE_PROVIDER_CLIENT_COLUMNS).eq('client_id', clientId).eq('status', 'active'),
      db.from('providers').select(SAFE_PROVIDER_COLUMNS),
      db.from('services').select('*').order('title'),
      db.from('bookings').select('*').eq('client_id', clientId).order('scheduled_at'),
    ]);
    if (l.error || p.error || s.error || b.error) {
      setError('טעינת הנתונים נכשלה. רעננו את הדף.');
    } else {
      const providers: ClientData['providers'] = {};
      (p.data as unknown as Provider[]).forEach((x) => (providers[x.id] = x));
      setData({ links: l.data as unknown as ProviderClient[], providers, services: s.data ?? [], bookings: b.data ?? [] });
      setError(null);
    }
    setLoading(false);
  }, [clientId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload };
}
