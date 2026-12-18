import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Shield, Trash2, Mail, Database, Cpu } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Privacy Policy — IntelKit',
  description: 'How IntelKit collects, processes, and protects your data, including third-party processors, AI processing, age requirements, and deletion rights.',
};

export default function PrivacyPolicyPage() {
  return (
    <article style={{ maxWidth: 880, margin: '0 auto', paddingBottom: 24 }}>
      <Link href="/" className="back-link">
        <ArrowLeft size={14} aria-hidden="true" />
        Back to workspace
      </Link>

      <header className="page-heading" style={{ marginBottom: 20 }}>
        <div>
          <div className="eyebrow">LEGAL &amp; PRIVACY</div>
          <h1>Privacy Policy</h1>
          <p>Effective date: December 18, 2026 · Last updated: December 18, 2026</p>
        </div>
        <span className="count-pill">Zero ad-tech trackers</span>
      </header>

      <div className="panel" style={{ display: 'grid', gap: 24, lineHeight: 1.75, color: '#2B3E36', fontSize: 14 }}>
        <section aria-labelledby="privacy-collect">
          <h2 id="privacy-collect" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <Database size={18} color="#063D2E" aria-hidden="true" />
            1. Data We Collect (Data Minimization)
          </h2>
          <p style={{ margin: '0 0 10px' }}>
            IntelKit collects only the information necessary to provide authentication, profile-based opportunity matching, and application tracking:
          </p>
          <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
            <li><strong>Account &amp; Authentication Data:</strong> Email address, authentication credentials (managed by Supabase Auth), and an optional display name.</li>
            <li><strong>Profile &amp; Resume Data (Optional):</strong> Skills, education, experience, target roles, portfolio/GitHub/LinkedIn URLs, and text extracted from PDF resumes you choose to upload.</li>
            <li><strong>Workspace Activity:</strong> Saved opportunities, application tracker stages, smart deadline reminders, AI fit reports, and community opportunities you voluntarily submit.</li>
          </ul>
        </section>

        <section aria-labelledby="privacy-ai">
          <h2 id="privacy-ai" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <Cpu size={18} color="#063D2E" aria-hidden="true" />
            2. How AI Extraction &amp; Fit Reports Process Data
          </h2>
          <p style={{ margin: '0 0 10px' }}>
            When you upload a resume PDF, parse an opportunity URL, or generate an AI Fit Report:
          </p>
          <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
            <li>Uploaded PDF resumes are parsed on our server using <code>pdf-parse</code> to extract plain text before AI structuring.</li>
            <li>Relevant profile fields and opportunity descriptions are sent to configured AI inference providers solely to generate your structured profile or fit report.</li>
            <li>We do not sell your personal data, and we do not run third-party behavioral advertising or cross-site tracking.</li>
          </ul>
        </section>

        <section aria-labelledby="privacy-processors">
          <h2 id="privacy-processors" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <Shield size={18} color="#063D2E" aria-hidden="true" />
            3. Verified Third-Party Processors
          </h2>
          <p style={{ margin: '0 0 10px' }}>
            Based on an audit of our application dependencies, IntelKit uses only the following processors and contains <strong>no hidden telemetry, analytics, or ad-tech SDKs</strong>:
          </p>
          <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
            <li><strong>Supabase</strong> (<code>@supabase/supabase-js</code>, <code>@supabase/ssr</code>) — User authentication, PostgreSQL database storage, and session cookies.</li>
            <li><strong>Google Gemini</strong> (<code>@google/generative-ai</code>), and optionally <strong>OpenRouter</strong> / <strong>Groq</strong> when configured — AI inference for resume extraction, opportunity parsing, and fit reports.</li>
            <li><strong>Firecrawl</strong> (when configured) — Extracts public webpage content from opportunity URLs you submit.</li>
            <li><strong>Telegram Bot API</strong> (when configured) — Optional opportunity ingestion and reminder notifications.</li>
            <li><strong>Google Fonts</strong> — Serves the <code>Plus Jakarta Sans</code> and <code>Inter</code> typefaces.</li>
          </ul>
        </section>

        <section aria-labelledby="privacy-age">
          <h2 id="privacy-age" style={{ fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            4. Age Requirements
          </h2>
          <p style={{ margin: 0 }}>
            IntelKit is intended for users who are at least <strong>13 years old</strong> (or <strong>16+</strong> / with verifiable parental consent where required by local law, such as in the EEA/UK). We do not knowingly collect personal data from children under the applicable minimum age.
          </p>
        </section>

        <section aria-labelledby="privacy-retention">
          <h2 id="privacy-retention" style={{ fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            5. Data Retention
          </h2>
          <p style={{ margin: 0 }}>
            We retain your account, profile, saved opportunities, application tracker entries, reminders, and fit reports for as long as your account remains active, or until you delete your account.
          </p>
        </section>

        <section aria-labelledby="privacy-rights">
          <h2 id="privacy-rights" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <Trash2 size={18} color="#063D2E" aria-hidden="true" />
            6. Your Rights: Data Deletion &amp; Unsubscribe
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8 }}>
            <li>
              <strong>Permanent Account &amp; Data Deletion:</strong> You can permanently delete your account and all associated records (profile, applications, saved opportunities, reminders, fit reports, and submissions) at any time from{' '}
              <Link href="/settings#data-deletion" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
                Settings → Data Deletion
              </Link>
              .
            </li>
            <li>
              <strong>Email &amp; Reminder Unsubscribe:</strong> You can opt out of reminder notifications at any time in{' '}
              <Link href="/settings" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
                Settings
              </Link>{' '}
              or by clicking the one-click unsubscribe link included in any outbound reminder email.
            </li>
            <li>
              <strong>Cookie &amp; Storage Preferences:</strong> Manage or withdraw optional storage consent at any time on our{' '}
              <Link href="/cookies" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
                Cookie Policy
              </Link>{' '}
              page or via &ldquo;Cookie Settings&rdquo; in the footer.
            </li>
          </ul>
        </section>

        <section aria-labelledby="privacy-contact">
          <h2 id="privacy-contact" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, color: '#11221C', margin: '0 0 10px' }}>
            <Mail size={18} color="#063D2E" aria-hidden="true" />
            7. Operator &amp; Business Contact Details
          </h2>
          <p style={{ margin: 0 }}>
            <strong>Operator:</strong> IntelKit / OpportunityKit Signal Desk<br />
            <strong>Privacy &amp; Data Requests:</strong>{' '}
            <a href="mailto:privacy@intelkit.app" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
              privacy@intelkit.app
            </a><br />
            <strong>General Support:</strong>{' '}
            <a href="mailto:support@intelkit.app" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
              support@intelkit.app
            </a>
          </p>
        </section>
      </div>
    </article>
  );
}
