import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, FileText, AlertTriangle, Users, Scale } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Terms of Service — IntelKit',
  description: 'Terms of Service for IntelKit (https://intelkit.awakenedarpit.xyz), covering account responsibilities, permitted use, AI limitations, resume ownership, and contact info.',
  alternates: { canonical: 'https://intelkit.awakenedarpit.xyz/terms' },
  openGraph: {
    type: 'website',
    siteName: 'IntelKit',
    title: 'Terms of Service — IntelKit',
    description: 'Free and transparent access, acceptable use, AI disclaimers, and font/icon licensing for IntelKit.',
    url: 'https://intelkit.awakenedarpit.xyz/terms',
    images: [
      {
        url: 'https://intelkit.awakenedarpit.xyz/og-image.png',
        width: 1200,
        height: 630,
        alt: 'IntelKit Terms of Service',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Terms of Service — IntelKit',
    description: 'Free and transparent access, acceptable use, AI disclaimers, and font/icon licensing for IntelKit.',
    images: ['https://intelkit.awakenedarpit.xyz/og-image.png'],
  },
};

export default function TermsOfServicePage() {
  return (
    <article style={{ maxWidth: 880, margin: '0 auto', paddingBottom: 24 }}>
      <Link href="/" className="back-link">
        <ArrowLeft size={14} aria-hidden="true" />
        Back to workspace
      </Link>

      <header className="page-heading" style={{ marginBottom: 20 }}>
        <div>
          <div className="eyebrow">LEGAL &amp; LICENSING</div>
          <h1>Terms of Service</h1>
          <p>Effective date: December 18, 2026 · Last updated: December 18, 2026</p>
        </div>
        <span className="count-pill">100% Free · No hidden fees</span>
      </header>

      <div className="panel" style={{ display: 'grid', gap: 24, lineHeight: 1.75, color: '#2B3E36', fontSize: 14 }}>
        <section aria-labelledby="terms-free">
          <h2 id="terms-free" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <FileText size={18} color="#063D2E" aria-hidden="true" />
            1. Acceptance of Terms &amp; Account Responsibilities
          </h2>
          <p style={{ margin: 0 }}>
            By accessing or using IntelKit (<code>https://intelkit.awakenedarpit.xyz</code>), you agree to these Terms of Service and our{' '}
            <Link href="/privacy" style={{ color: '#0F6593', fontWeight: 700, textDecoration: 'underline' }}>
              Privacy Policy
            </Link>
            . IntelKit is provided <strong>free of charge with no hidden fees</strong>. You must meet the minimum age requirement (13+, or 16+ / with parental consent where required by local law) and are responsible for keeping your account credentials secure and providing accurate information.
          </p>
        </section>

        <section aria-labelledby="terms-use">
          <h2 id="terms-use" style={{ fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            2. Acceptable Use
          </h2>
          <p style={{ margin: '0 0 10px' }}>When using IntelKit, you agree not to:</p>
          <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
            <li>Submit spam, phishing links, malware, or intentionally false opportunity listings.</li>
            <li>Attempt to bypass authentication, rate limits, or access another user&apos;s private data.</li>
            <li>Use automated scripts to overload or disrupt IntelKit APIs or third-party AI/scraping quotas.</li>
          </ul>
        </section>

        <section aria-labelledby="terms-ai">
          <h2 id="terms-ai" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <AlertTriangle size={18} color="#B45309" aria-hidden="true" />
            3. AI Output &amp; Opportunity Disclaimers
          </h2>
          <p style={{ margin: 0 }}>
            AI Fit Reports, match scores, extracted deadlines, and opportunity summaries are provided as <strong>informational aids only</strong>. IntelKit makes <strong>no guarantee of accuracy, completeness, or eligibility</strong> for any AI-generated output or third-party listing. Always verify official deadlines, requirements, and application links directly on the host organization&apos;s website before applying.
          </p>
        </section>

        <section aria-labelledby="terms-community">
          <h2 id="terms-community" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <Users size={18} color="#063D2E" aria-hidden="true" />
            4. User Content, Resumes &amp; Community Pool
          </h2>
          <p style={{ margin: '0 0 10px' }}>
            <strong>Your Resumes &amp; Profile Ownership:</strong> You retain full ownership of any resume PDFs, profile details, projects, and notes you upload or enter into IntelKit. We process them solely to extract structured profile data and generate AI fit reports for your workspace.
          </p>
          <p style={{ margin: 0 }}>
            <strong>Community Pool &amp; External Links:</strong> When you submit an opportunity to the Community Pool, you confirm that the listing is publicly shareable and grant IntelKit a non-exclusive, royalty-free license to display that listing and your contributor name to other IntelKit users. IntelKit links to third-party opportunity websites and relies on third-party services (such as Supabase and AI providers); we are not responsible for external websites or their policies.
          </p>
        </section>

        <section aria-labelledby="terms-licenses">
          <h2 id="terms-licenses" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <Scale size={18} color="#063D2E" aria-hidden="true" />
            5. Font, Icon &amp; Asset Licensing
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
            <li>
              <strong>Google Fonts (Plus Jakarta Sans &amp; Inter):</strong> Used for interface typography under the{' '}
              <strong>SIL Open Font License, Version 1.1 (SIL OFL 1.1)</strong>.
            </li>
            <li>
              <strong>Lucide Icons (<code>lucide-react</code>):</strong> Used for interface icons under the{' '}
              <strong>ISC License</strong>.
            </li>
            <li>
              <strong>IntelKit Brand Assets:</strong> Original SVG marks (<code>intelkit-icon.svg</code>, <code>intelkit-logo.svg</code>) are copyright © 2026 IntelKit.
            </li>
          </ul>
        </section>

        <section aria-labelledby="terms-operator">
          <h2 id="terms-operator" style={{ fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            6. Service Availability, Suspension, Changes &amp; Contact
          </h2>
          <p style={{ margin: '0 0 10px' }}>
            <strong>Service Availability &amp; Termination:</strong> IntelKit is provided &ldquo;as is&rdquo; without warranties of uninterrupted availability. We may suspend or terminate accounts that violate these Terms or abuse platform resources. You may stop using the service and permanently delete your account at any time via{' '}
            <Link href="/settings#data-deletion" style={{ color: '#0F6593', fontWeight: 700, textDecoration: 'underline' }}>
              Settings → Data Deletion
            </Link>
            .
          </p>
          <p style={{ margin: 0 }}>
            <strong>Changes &amp; Contact:</strong> We may update these Terms from time to time by posting the revised version on this page. For questions, contact{' '}
            <a href="mailto:raj2010arpit@gmail.com" style={{ color: '#0F6593', fontWeight: 700, textDecoration: 'underline' }}>
              raj2010arpit@gmail.com
            </a>{' '}
            (<code>https://intelkit.awakenedarpit.xyz</code>).
          </p>
        </section>
      </div>
    </article>
  );
}
