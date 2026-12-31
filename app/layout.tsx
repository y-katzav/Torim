import type { Metadata, Viewport } from 'next';
import { Heebo } from 'next/font/google';
import { VercelInsights } from '@/components/VercelInsights';
import './globals.css';

const heebo = Heebo({ subsets: ['hebrew', 'latin'], display: 'swap' });

export const metadata: Metadata = {
  title: {
    default: 'תורים – ניהול תורים ודמי ביטול',
    template: '%s · תורים',
  },
  description: 'ניהול לקוחות, שירותים ותורים לנותני שירות עצמאיים, עם גביית דמי ביטול ישירות למסוף הסליקה שלכם',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1f57d6',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body className={`${heebo.className} min-h-dvh font-sans antialiased`}>
        {children}
        <VercelInsights />
      </body>
    </html>
  );
}
