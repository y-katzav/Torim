import { DoneNotifier } from './DoneNotifier';

// Tranzila redirects the iframe here after tokenization (success/fail URL).
export default async function PaymentDonePage({ searchParams }: PageProps<'/payments/done'>) {
  const sp = await searchParams;
  const status = sp.status === 'success' ? 'success' : 'fail';
  return (
    <main dir="rtl" className="p-6 text-center text-sm text-slate-700">
      <DoneNotifier status={status} />
      {status === 'success' ? 'הכרטיס נשמר בהצלחה.' : 'שמירת הכרטיס נכשלה. אפשר לנסות שוב.'}
    </main>
  );
}
