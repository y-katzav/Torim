'use client';
import { useCallback, useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import {
  SAFE_PROVIDER_CLIENT_COLUMNS, SAFE_PROVIDER_COLUMNS,
  type Booking, type Profile, type Provider, type ProviderClient, type Service,
} from '@/lib/types';

export type ProviderData = {
  provider: Provider | null;
  services: Service[];
  links: ProviderClient[];
  profiles: Record<string, Pick<Profile, 'id' | 'full_name' | 'email' | 'phone'>>;
  bookings: Booking[];
};

const EMPTY: ProviderData = { provider: null, services: [], links: [], profiles: {}, bookings: [] };

export function useProviderData(providerId: string) {
  const [data, setData] = useState<ProviderData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const db = supabaseBrowser();
    const [p, s, l, b] = await Promise.all([
      db.from('providers').select(SAFE_PROVIDER_COLUMNS).eq('id', providerId).single(),
      db.from('services').select('*').eq('provider_id', providerId).order('created_at'),
      db.from('provider_clients').select(SAFE_PROVIDER_CLIENT_COLUMNS).eq('provider_id', providerId).order('created_at', { ascending: false }),
      db.from('bookings').select('*').eq('provider_id', providerId).order('scheduled_at'),
    ]);
    const err = p.error ?? s.error ?? l.error ?? b.error;
    if (err) {
      setError('טעינת הנתונים נכשלה. רעננו את הדף.');
      setLoading(false);
      return;
    }
    const links = (l.data ?? []) as unknown as ProviderClient[];
    const ids = [...new Set([...links.map((x) => x.client_id), ...(b.data ?? []).map((x) => x.client_id)].filter(Boolean))] as string[];
    const profiles: ProviderData['profiles'] = {};
    if (ids.length) {
      const { data: profs } = await db.from('profiles').select('id, full_name, email, phone').in('id', ids);
      profs?.forEach((x) => (profiles[x.id] = x));
    }
    setData({ provider: p.data as unknown as Provider, services: s.data ?? [], links, profiles, bookings: b.data ?? [] });
    setError(null);
    setLoading(false);
  }, [providerId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload };
}

export function clientDisplayName(link: ProviderClient | undefined, profiles: ProviderData['profiles'], clientId?: string) {
  const p = profiles[clientId ?? link?.client_id ?? ''];
  return p?.full_name || link?.invited_name || p?.email || link?.invited_email || link?.invited_phone || 'לקוח';
}
