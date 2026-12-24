import { notFound } from 'next/navigation';
import { env } from '@/lib/env';
import { MockCardForm } from './MockCardForm';

// Stand-in for Tranzila's hosted iframe. Only exists in mock mode.
export default async function MockCardPage({ searchParams }: PageProps<'/payments/mock-card'>) {
  if (!env.useMockPayments()) notFound();
  const sp = await searchParams;
  const state = typeof sp.pc_state === 'string' ? sp.pc_state : '';
  return <MockCardForm state={state} />;
}
