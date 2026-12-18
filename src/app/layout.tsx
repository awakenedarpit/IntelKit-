import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppShell } from '@/components/app-shell';
import { CookieConsentBanner } from '@/components/cookie-consent-banner';

export const metadata: Metadata = {
  metadataBase: new URL('https://intelkit.awakenarpit.xyz'),
  title: 'IntelKit — Discover • Prepare • Grow',
  description: 'AI-powered opportunity discovery, resume profile extraction, fit reports, smart deadline reminders, and application tracking for students and builders.',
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
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
        <CookieConsentBanner />
      </body>
    </html>
  );
}
