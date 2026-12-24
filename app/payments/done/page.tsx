import { DoneNotifier } from './DoneNotifier';

// Tranzila redirects the iframe here after tokenization (success/fail URL).
export default async function PaymentDonePage({ searchParams }: PageProps<'/payments/done'>) {
  const sp = await searchParams;
  const status = sp.status === 'success' ? 'success' : 'fail';
  return (
    <main dir="rtl" className="flex flex-col items-center gap-3 p-8 text-center">
      <DoneNotifier status={status} />
      <span
        aria-hidden
        className={`flex size-14 items-center justify-center rounded-full ring-1 ring-inset ${
          status === 'success'
            ? 'bg-emerald-50 text-emerald-600 ring-emerald-200'
            : 'bg-red-50 text-red-600 ring-red-200'
        }`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="size-7">
          {status === 'success' ? <path d="m5 13 4 4L19 7" /> : <path d="m7 7 10 10M17 7 7 17" />}
        </svg>
      </span>
      <p role="status" className="font-semibold text-slate-800">
        {status === 'success' ? 'הכרטיס נשמר בהצלחה. לא בוצע חיוב.' : 'שמירת הכרטיס נכשלה. אפשר לסגור ולנסות שוב.'}
      </p>
    </main>
  );
}
