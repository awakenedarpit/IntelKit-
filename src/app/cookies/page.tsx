import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Cookie, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { CookieManageButton } from '@/components/cookie-consent-banner';

export const metadata: Metadata = {
  title: 'Cookie Policy — IntelKit',
  description: 'Details on essential Supabase authentication cookies, optional browser storage, and how to manage or withdraw your consent.',
  alternates: {
    canonical: 'https://intelkit.awakenedarpit.xyz/cookies',
  },
  openGraph: {
    type: 'website',
    siteName: 'IntelKit',
    title: 'Cookie Policy — IntelKit',
    description: 'Details on essential Supabase authentication cookies and how to manage your consent preferences.',
    url: 'https://intelkit.awakenedarpit.xyz/cookies',
    images: [
      {
        url: 'https://intelkit.awakenedarpit.xyz/og-image.png',
        width: 1200,
        height: 630,
        alt: 'IntelKit Cookie Policy',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Cookie Policy — IntelKit',
    description: 'Details on essential Supabase authentication cookies and how to manage your consent preferences.',
    images: ['https://intelkit.awakenedarpit.xyz/og-image.png'],
  },
};

export default function CookiePolicyPage() {
  return (
    <article style={{ maxWidth: 880, margin: '0 auto', paddingBottom: 24 }}>
      <Link href="/" className="back-link">
        <ArrowLeft size={14} aria-hidden="true" />
        Back to workspace
      </Link>

      <header className="page-heading" style={{ marginBottom: 20 }}>
        <div>
          <div className="eyebrow">COOKIES &amp; LOCAL STORAGE</div>
          <h1>Cookie Policy</h1>
          <p>Effective date: December 18, 2026 · Transparent, consent-first storage</p>
        </div>
        <CookieManageButton label="Manage Cookie Preferences" />
      </header>

      <div className="panel" style={{ display: 'grid', gap: 24, lineHeight: 1.75, color: '#2B3E36', fontSize: 14 }}>
        <section aria-labelledby="cookies-essential">
          <h2 id="cookies-essential" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <ShieldCheck size={18} color="#063D2E" aria-hidden="true" />
            1. Strictly Necessary Cookies (Always Active)
          </h2>
          <p style={{ margin: '0 0 10px' }}>
            These cookies and local entries are required for IntelKit to function securely and cannot be disabled without breaking sign-in:
          </p>
          <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
            <li>
              <strong>Supabase Auth Session Cookies (<code>sb-*-auth-token</code>):</strong> Set by <code>@supabase/ssr</code> to keep you authenticated across pages and protect against unauthorized requests.
            </li>
            <li>
              <strong>Consent Preference Record (<code>intelkit_cookie_consent_v1</code>):</strong> Stored in your browser&apos;s <code>localStorage</code> so we remember your cookie consent choice and do not repeatedly prompt you.
            </li>
          </ul>
        </section>

        <section aria-labelledby="cookies-optional">
          <h2 id="cookies-optional" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <SlidersHorizontal size={18} color="#063D2E" aria-hidden="true" />
            2. Optional Storage (Off by Default)
          </h2>
          <p style={{ margin: '0 0 10px' }}>
            Optional categories are <strong>unchecked by default</strong> and only enabled if you explicitly choose &ldquo;Accept All&rdquo; or enable them in &ldquo;Customize&rdquo;:
          </p>
          <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
            <li><strong>Optional UI Preferences:</strong> Remembers non-essential workspace filter or layout preferences locally in your browser.</li>
            <li><strong>Optional First-Party Diagnostics:</strong> Minimal, privacy-preserving feature usage counts with zero third-party ad networks or cross-site tracking.</li>
          </ul>
        </section>

        <section aria-labelledby="cookies-withdraw">
          <h2 id="cookies-withdraw" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <Cookie size={18} color="#063D2E" aria-hidden="true" />
            3. How to Manage or Withdraw Consent
          </h2>
          <p style={{ margin: '0 0 14px' }}>
            You can change or withdraw your consent at any time by clicking the button below or using the <strong>Cookie Settings</strong> button in the footer. You can also clear cookies and site storage directly in your browser settings.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
            <CookieManageButton label="Open Cookie Settings" />
            <Link href="/privacy" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline', fontSize: 13 }}>
              Read Privacy Policy
            </Link>
          </div>
        </section>
      </div>
    </article>
  );
}
