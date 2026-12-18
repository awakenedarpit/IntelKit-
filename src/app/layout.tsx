import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, Inter } from 'next/font/google';
import './globals.css';
import { AppShell } from '@/components/app-shell';
import { CookieConsentBanner } from '@/components/cookie-consent-banner';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'IntelKit — Find • Extract • Stay Informed',
  description: 'Automated intelligence workspace to find, extract, and track high-signal opportunities across Telegram, YouTube, and the web.',
  applicationName: 'IntelKit',
  icons: { icon: '/icon.svg' },
  verification: {
    google: 'mV-nR3_Q-EEzO_gHMgQUf9y2z7Vzy8YSkzQuJGB_1UU',
  },
};

export const viewport: Viewport = {
  themeColor: '#063D2E',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plusJakartaSans.variable} ${inter.variable}`}>
      <body>
        <AppShell>{children}</AppShell>
        <CookieConsentBanner />
      </body>
    </html>
  );
}
