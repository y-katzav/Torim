import type { Metadata } from 'next';
import { Heebo } from 'next/font/google';
import './globals.css';

const heebo = Heebo({ subsets: ['hebrew', 'latin'], display: 'swap' });

export const metadata: Metadata = {
  title: 'תורים – ניהול לקוחות ודמי ביטול',
  description: 'ניהול לקוחות, שירותים ודמי ביטול לנותני שירות עצמאיים',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body className={`${heebo.className} min-h-screen antialiased`}>{children}</body>
    </html>
  );
}
