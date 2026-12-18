# IntelKit

<p align="center">
  <img src="public/brand/intelkit-logo.svg" alt="IntelKit Logo" width="480" />
</p>

<p align="center">
  <strong>Discover • Prepare • Grow</strong>
</p>

<p align="center">
  AI-powered opportunity discovery, resume profile extraction, fit reports, smart deadline reminders, and application tracking for students, developers, and builders.
</p>

<p align="center">
  <a href="https://intelkit.awakenedarpit.xyz/">Production App</a> ·
  <a href="https://intelkit.awakenedarpit.xyz/privacy">Privacy Policy</a> ·
  <a href="https://intelkit.awakenedarpit.xyz/terms">Terms of Service</a> ·
  <a href="https://github.com/awakenedarpit/intelkit./issues">Report a Bug</a>
</p>

---

## Overview

IntelKit brings opportunity discovery, AI resume parsing, personalized fit evaluation, deadline tracking, and community sharing into one Next.js + Supabase workspace.

- **Public Homepage & Legal Pages**: `/`, `/privacy`, `/terms`, and `/cookies` are publicly accessible for visitors and Google OAuth verification.
- **Protected Workspace**: All workspace routes (`/discover`, `/smart-filter`, `/community`, `/saved`, `/tracker`, `/reminders`, `/ai-reports`, `/notifications`, `/profile`, `/settings`, `/opportunities/[id]`) require Supabase authentication (Email/Password or Google OAuth) via `src/middleware.ts`.

> **Project status:** Actively developed and ready for Vercel custom-domain deployment (`https://intelkit.awakenedarpit.xyz`). AI-extracted information is an informational aid; always verify official deadlines, eligibility, and application instructions on the host website.

---

## Features

### 1. Opportunity Discovery, Smart Filter & Community Pool
- **Discover (`/discover`)**: Search and filter opportunities by canonical category (merging singular/plural variants like `Hackathon`/`Hackathons`, `Competition`/`Competitions`), mode (`Online`, `Offline`, `Hybrid`), location, compensation (`Paid` vs `Free`), deadline urgency, and source (`Community Pool` vs `Curated`).
- **Smart Filter (`/smart-filter`)**: Dedicated view that automatically groups and sorts all opportunities by deadline urgency into **Overdue**, **Today**, **This Week**, **Upcoming**, and **Completed**.
- **Color-Coded Deadlines & Quick Actions**: Every opportunity card displays a color-coded deadline badge alongside distinct **Track Application**, **Set Reminder**, **Fit Report**, **Official site** (external redirect), and **View details** actions.
- **Community Pool (`/community`)**: Authenticated users can submit public opportunity URLs for extraction and sharing, with contributor attribution (`Pooled by <Name>`), duplicate URL detection, and a **My Submissions** status view.

### 2. AI Resume PDF Profile Extractor & Manual Profile Editor (`/profile`)
- **PDF Resume Import**: Upload text-based or scanned PDF resumes (`pdf-parse` + `Gemini -> Groq -> OpenRouter` fallback chain + multimodal PDF support).
- **Conflict Resolution & Review**: Compare extracted personal info, links, education, categorized technical skills, projects, experience, certifications, and extracurriculars/achievements against existing profile data before saving—never auto-overwriting without user approval.
- **Full Manual & Post-Import Editing**: Add, edit, and remove items across all 7 extended profile sections anytime, backed by a **Profile Completeness & AI Fit-Readiness** meter.

### 3. AI Opportunity Fit Reports (`/ai-reports`, `/opportunities/[id]`)
- Evaluates your full profile (skills breakdown, education, projects, experience, certifications, achievements) against any opportunity to generate a match score, matched skills, skill gaps, and actionable next steps.

### 4. Application Tracker, Smart Reminders & Notifications
- **Application Tracker (`/tracker`)**: Manage stages (`Interested`, `Saved`, `Applied`, `Assessment`, `Interview`, `Offer`, `Rejected`, `Withdrawn`), edit notes, and export filtered applications to CSV (with RFC 4180 quoting and formula-injection neutralization).
- **Saved Opportunities (`/saved`)**: Polished saved cards with synced **Track Application**, **Set Reminder**, **Fit Report**, **Official site**, and **Remove** actions.
- **Smart Reminders (`/reminders`)**: Automatically syncs and sorts tracked/saved deadlines into **Overdue**, **Today**, **This Week**, **Upcoming**, and **Completed** without duplicates.
- **Notifications (`/notifications` & Header Bell)**: In-app alerts for new Admin and Community Pool opportunities plus deadline reminders, with read-state persistence.

### 5. Authentication, Privacy, Accessibility & Account Controls
- **Supabase Auth (`/login`, `/signup`, `/reset-password`, `/auth/callback`)**: Email/password and **Continue with Google** OAuth (`signInWithOAuth`), PKCE `code` + `token_hash` email verification, `x-forwarded-host` custom domain redirect support, and an unchecked **Age Consent** gate on signup.
- **Settings (`/settings`)**:
  - **Reminder & Notification Preferences**: Opt out or re-enable email reminders (plus HMAC-signed one-click `/api/unsubscribe`).
  - **Change Email Address & Change Password**: Direct Supabase auth updates with validation.
  - **Send Product Feedback**: Categorized feedback with 1–5 rating saved to `product_feedback` and forwarded via Resend to `raj2010arpit@gmail.com`.
  - **Permanently Delete My Account Data**: Confirmed deletion via `POST /api/account/delete`.
- **Compliance & Accessibility**: Privacy Policy (`/privacy`), Terms of Service (`/terms`), Cookie Policy (`/cookies`), dark-pattern-free `<CookieConsentBanner />`, WCAG AA color contrast, keyboard navigation, and `Plus Jakarta Sans` + `Inter` typography (SIL OFL 1.1).

---

## Technology Stack

| Technology | Purpose |
| --- | --- |
| Next.js 15 (App Router) | Pages, Route Handlers, Middleware, SSR |
| React 19 & TypeScript | Interactive UI and strict static typing |
| Supabase (`@supabase/ssr`, `@supabase/supabase-js`) | Auth (Email + Google OAuth), PostgreSQL, Row Level Security |
| Google Gemini (`@google/generative-ai`) | Primary AI extraction & Fit Report inference |
| Groq / OpenRouter | Optional cross-provider AI fallbacks |
| `pdf-parse` | Server-side PDF resume text extraction |
| Firecrawl | Optional public webpage extraction for submitted URLs |
| Resend | Transactional/feedback email forwarding |
| Telegram Bot API | Optional opportunity link ingestion & reminder alerts |
| Lucide (`lucide-react`) | Interface icons (ISC License) |
| Vercel | Production hosting & custom domain deployment |

---

## Project Structure

```text
.
├── .github/workflows/
│   └── telegram-import-worker.yml      # Scheduled Telegram queue processor
├── public/brand/                       # IntelKit SVG logo & icon assets
├── scripts/
│   └── verify-resume-extractor.mjs     # End-to-end resume extractor verification suite
├── src/
│   ├── middleware.ts                   # Session refresh & public/protected route gating
│   ├── app/
│   │   ├── page.tsx                    # Public homepage (unauth) / Overview dashboard (auth)
│   │   ├── discover/                   # Multi-filter opportunity discovery
│   │   ├── smart-filter/               # Deadline-bucketed Smart Filter view
│   │   ├── community/                  # Community Pool & submissions
│   │   ├── saved/                      # Saved opportunities
│   │   ├── tracker/                    # Application tracker + CSV export
│   │   ├── reminders/                  # Smart deadline reminders
│   │   ├── ai-reports/                 # AI Opportunity Fit Reports
│   │   ├── notifications/              # Dedicated notifications inbox
│   │   ├── profile/                    # Profile editor + PDF Resume Import
│   │   ├── settings/                   # Email, password, reminders, feedback & data deletion
│   │   ├── login/, signup/, reset-password/, auth/callback/
│   │   ├── privacy/, terms/, cookies/  # Public legal & cookie policy pages
│   │   └── api/                        # extract, profile, fit-report, submissions, reminders,
│   │                                   # applications, notifications, feedback, account/delete, unsubscribe
│   ├── components/                     # AppShell, OpportunityCard, ResumeImportCard,
│   │                                   # ProfileExtendedEditor, CookieConsentBanner, etc.
│   └── lib/
│       ├── ai/                         # resume-extractor.ts, fit-report-engine.ts
│       ├── supabase/                   # Browser & SSR server clients
│       ├── opportunity-filters.ts      # Canonical category, mode, compensation & deadline filters
│       ├── pdf-parser.ts               # PDF parsing + stream fallback
│       ├── safe-fetch.ts               # Safe JSON parsing, URL normalization & deduplication
│       └── security.ts                 # SSRF protection & access validation
├── supabase/migrations/                # Ordered SQL migrations & RLS policies
├── .env.example                        # Environment variable template
└── package.json
```

---

## Getting Started

### 1. Clone and install

```bash
git clone https://github.com/awakenedarpit/OpportunityKit-v2.git
cd OpportunityKit-v2
npm install
```

### 2. Configure environment variables

```bash
cp .env.example .env.local
```

Add credentials only for the integrations you use. Never commit `.env.local` or expose secret keys in client code.

### 3. Apply Supabase Migrations

Run the SQL migrations in `supabase/migrations/` in filename order inside the Supabase SQL Editor:
1. `001_initial_schema.sql`
2. `20261019_user_workspace.sql`
3. `20261031_telegram_webhook_idempotency.sql`
4. `20261114_telegram_import_queue.sql`
5. `20261122_telegram_multi_link_idempotency.sql`
6. `20261129_fit_reports_reminders_community.sql`
7. `20261129_resume_profile_extension.sql`
8. `20261218_community_pool_rls_fix.sql`
9. `20261218_product_feedback.sql`

In **Supabase Dashboard → Authentication**:
- Enable **Google** provider under **Providers** (with your Google OAuth Client ID & Secret).
- Set **Site URL** to `https://intelkit.awakenedarpit.xyz` and add `https://intelkit.awakenedarpit.xyz/auth/callback` (and `http://localhost:3000/auth/callback` for local dev) to **Redirect URLs**.
- Optionally configure **Resend SMTP** under **Project Settings → Auth → SMTP Settings**.

### 4. Run & Verify

```bash
npm run dev          # Development server (http://localhost:3000)
npx tsc --noEmit     # TypeScript typecheck
npm run lint         # ESLint check
npm run build        # Production build
node scripts/verify-resume-extractor.mjs
```

---

## Environment Variables

See [`.env.example`](.env.example) for the complete template:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only admin key (never exposed to browser) |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Google Gemini API & models |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | Optional OpenRouter fallback |
| `GROQ_API_KEY`, `GROQ_MODEL` | Optional Groq fallback |
| `FIRECRAWL_API_KEY`, `FIRECRAWL_API_BASE_URL` | Optional Firecrawl scraping |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_ALLOWED_CHAT_IDS` | Optional Telegram bot integration |
| `APP_BASE_URL`, `NEXT_PUBLIC_SITE_URL` | Public app origin (`https://intelkit.awakenedarpit.xyz` in prod) |
| `CRON_SECRET` | Bearer secret for protected worker/cron endpoints |
| `RESEND_API_KEY`, `FEEDBACK_TO_EMAIL`, `FEEDBACK_FROM_EMAIL` | Optional Resend feedback & notification emails |
| `UNSUBSCRIBE_SECRET` | Optional HMAC secret for one-click unsubscribe links |
