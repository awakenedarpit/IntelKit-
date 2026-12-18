import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, FileText, AlertTriangle, Users, Scale } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Terms of Service — IntelKit',
  description: 'Terms of Service for IntelKit / OpportunityKit, including free access, acceptable use, AI disclaimers, community pool terms, and font/icon licenses.',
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
            1. Free &amp; Transparent Access
          </h2>
          <p style={{ margin: 0 }}>
            IntelKit (OpportunityKit) is provided <strong>free of charge with no hidden fees</strong>, no surprise subscriptions, and no undisclosed charges. By creating an account or using the workspace, you agree to these Terms and our{' '}
            <Link href="/privacy" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
              Privacy Policy
            </Link>
            . You must meet the minimum age requirement (13+, or 16+ / with parental consent where required by local law).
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
            4. User-Contributed Community Pool
          </h2>
          <p style={{ margin: 0 }}>
            When you submit an opportunity to the Community Pool, you confirm that the listing is publicly shareable and does not violate third-party rights. You grant IntelKit a non-exclusive, worldwide, royalty-free license to display, categorize, and surface that listing to other IntelKit users. We reserve the right to remove submissions that are expired, inaccurate, or violate these Terms.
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
              <strong>IntelKit Brand Assets:</strong> Original SVG marks (<code>intelkit-icon.svg</code>, <code>opportunitykit-icon.svg</code>) are copyright © 2026 IntelKit Signal Desk.
            </li>
          </ul>
        </section>

        <section aria-labelledby="terms-operator">
          <h2 id="terms-operator" style={{ fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            6. Business &amp; Operator Details
          </h2>
          <p style={{ margin: 0 }}>
            <strong>Operator:</strong> IntelKit / OpportunityKit Signal Desk<br />
            <strong>Contact Email:</strong>{' '}
            <a href="mailto:support@intelkit.app" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
              support@intelkit.app
            </a><br />
            <strong>Service Availability:</strong> Provided &ldquo;as is&rdquo; without warranties of uninterrupted availability. You may stop using the service and delete your account at any time via{' '}
            <Link href="/settings#data-deletion" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
              Settings → Data Deletion
            </Link>
            .
          </p>
        </section>
      </div>
    </article>
  );
}
