import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppShell } from '@/components/app-shell';
import { CookieConsentBanner } from '@/components/cookie-consent-banner';

export const metadata: Metadata = {
  metadataBase: new URL('https://intelkit.awakenedarpit.xyz'),
  applicationName: 'IntelKit',
  title: 'IntelKit – Discover Opportunities with AI',
  description: 'Discover opportunities, analyze your resume with AI, track applications, and never miss a deadline.',
  alternates: {
    canonical: 'https://intelkit.awakenedarpit.xyz/',
  },
  openGraph: {
    type: 'website',
    siteName: 'IntelKit',
    title: 'IntelKit – Discover Opportunities with AI',
    description: 'AI-powered opportunity discovery and career intelligence.',
    url: 'https://intelkit.awakenedarpit.xyz/',
    images: [
      {
        url: 'https://intelkit.awakenedarpit.xyz/og-image.png',
        width: 1200,
        height: 630,
        alt: 'IntelKit — AI-powered opportunity discovery and career intelligence platform',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'IntelKit – Discover Opportunities with AI',
    description: 'AI-powered opportunity discovery and career intelligence.',
    images: ['https://intelkit.awakenedarpit.xyz/og-image.png'],
  },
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
