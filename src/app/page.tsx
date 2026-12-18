import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  Bookmark,
  BrainCircuit,
  BriefcaseBusiness,
  CalendarClock,
  Compass,
  Globe2,
  Settings,
  UserRound,
  WandSparkles,
} from 'lucide-react';
import { getAdminSupabase } from '@/lib/supabase';
import { enrichOpportunitiesWithContributors } from '@/lib/opportunity-lookup';
import { createClient } from '@/lib/supabase/server';
import type { Opportunity } from '@/lib/types';
import { OpportunityCard } from '@/components/opportunity-card';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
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
};

const QUICK_NAV_ITEMS = [
  {
    href: '/discover',
    title: 'Discover Opportunities',
    desc: 'Filter by mode, location, compensation & deadline',
    icon: Compass,
  },
  {
    href: '/smart-filter',
    title: 'Smart Filter',
    desc: 'Opportunities sorted by Overdue, Today, Week & Upcoming',
    icon: CalendarClock,
  },
  {
    href: '/community',
    title: 'Community Pool',
    desc: 'Browse & share community-submitted opportunities',
    icon: Globe2,
  },
  {
    href: '/ai-reports',
    title: 'AI Fit Reports',
    desc: 'Compare your profile against opportunity criteria',
    icon: BrainCircuit,
  },
  {
    href: '/tracker',
    title: 'Application Tracker',
    desc: 'Manage stages, notes, and submission timelines',
    icon: BriefcaseBusiness,
  },
  {
    href: '/reminders',
    title: 'Smart Reminders',
    desc: 'Auto-sorted deadlines across overdue, today & upcoming',
    icon: Bell,
  },
  {
    href: '/saved',
    title: 'Saved Opportunities',
    desc: 'Review your bookmarked shortlist anytime',
    icon: Bookmark,
  },
  {
    href: '/profile',
    title: 'My Profile & Resume Import',
    desc: 'Import a PDF resume or edit your skills & projects',
    icon: UserRound,
  },
  {
    href: '/settings',
    title: 'Settings',
    desc: 'Notification preferences, email, password & data controls',
    icon: Settings,
  },
];

export default async function Home() {
  let isSignedIn = false;
  let featured: Opportunity[] = [];
  let totalOpportunities = 0;
  let savedCount: number | null = null;
  let trackedCount: number | null = null;
  let activeRemindersCount: number | null = null;

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      isSignedIn = true;
      const db = getAdminSupabase();
      const [latestRes, countRes, savedRes, trackedRes, remRes] = await Promise.all([
        db ? db.from('opportunities').select('*').order('created_at', { ascending: false }).limit(3) : Promise.resolve({ data: null }),
        db ? db.from('opportunities').select('*', { count: 'exact', head: true }) : Promise.resolve({ count: null }),
        supabase.from('saved_opportunities').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
        supabase.from('user_applications').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
        supabase.from('opportunity_reminders').select('*', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_enabled', true),
      ]);
      if (Array.isArray(latestRes.data)) {
        featured = db
          ? await enrichOpportunitiesWithContributors(db, latestRes.data as Opportunity[])
          : (latestRes.data as Opportunity[]);
      }
      if (typeof countRes.count === 'number') {
        totalOpportunities = countRes.count;
      }
      savedCount = savedRes.count ?? 0;
      trackedCount = trackedRes.count ?? 0;
      activeRemindersCount = remRes.count ?? 0;
    }
  } catch {
    // Render public homepage when SSR auth cookies are absent
  }

  if (!isSignedIn) {
    return (
      <div style={{ display: 'grid', gap: 32 }}>
        <section
          className="hero-banner"
          style={{
            minHeight: 'auto',
            padding: '44px 36px',
            borderRadius: 18,
            display: 'grid',
            gap: 18,
          }}
        >
          <div className="hero-copy" style={{ maxWidth: 680 }}>
            <span className="hero-kicker">
              <WandSparkles size={14} aria-hidden="true" /> INTELKIT · DISCOVER • PREPARE • GROW
            </span>
            <h1 style={{ marginTop: 10 }}>
              AI-Powered Opportunity Discovery
              <br />
              <span>&amp; Career Workspace.</span>
            </h1>
            <p style={{ maxWidth: 600 }}>
              IntelKit helps students, developers, and builders discover hackathons, internships, fellowships, grants,
              and competitions, extract structured profiles from PDF resumes, evaluate opportunity fit with AI, and track
              every application deadline in one place.
            </p>
            <div className="hero-actions" style={{ marginTop: 22, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Link className="button button-light" href="/signup">
                Get started free <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link className="hero-text-link" href="/login">
                Sign in with Google or Email <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="public-capabilities-heading" style={{ display: 'grid', gap: 16 }}>
          <div>
            <div className="eyebrow">WHAT INTELKIT DOES</div>
            <h2 id="public-capabilities-heading" style={{ margin: '4px 0 6px', fontSize: 22 }}>
              Built for focused opportunity discovery and preparation
            </h2>
            <p style={{ margin: 0, color: '#475569' }}>
              Everything you need from discovery to submission, with transparent data practices and zero hidden fees.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 16,
            }}
          >
            <div className="panel" style={{ display: 'grid', gap: 8 }}>
              <Compass size={20} color="#0F6593" aria-hidden="true" />
              <h3 style={{ margin: 0, fontSize: 16 }}>Opportunity Discovery &amp; Smart Filter</h3>
              <p style={{ margin: 0, color: '#475569', fontSize: 13, lineHeight: 1.6 }}>
                Browse opportunities filtered by mode (Online, Offline, Hybrid), location, compensation (Paid or Free),
                category, and deadline urgency (Overdue, Today, This Week, Upcoming).
              </p>
            </div>

            <div className="panel" style={{ display: 'grid', gap: 8 }}>
              <UserRound size={20} color="#0F6593" aria-hidden="true" />
              <h3 style={{ margin: 0, fontSize: 16 }}>Resume PDF Profile Extraction</h3>
              <p style={{ margin: 0, color: '#475569', fontSize: 13, lineHeight: 1.6 }}>
                Upload a PDF resume to extract education, technical skills, projects, experience, and certifications,
                review and resolve conflicts before saving, and edit every field manually anytime.
              </p>
            </div>

            <div className="panel" style={{ display: 'grid', gap: 8 }}>
              <BrainCircuit size={20} color="#0F6593" aria-hidden="true" />
              <h3 style={{ margin: 0, fontSize: 16 }}>AI Opportunity Fit Reports</h3>
              <p style={{ margin: 0, color: '#475569', fontSize: 13, lineHeight: 1.6 }}>
                Generate AI-assisted match scores, matched skills, skill gaps, and actionable next steps comparing your
                profile against opportunity requirements.
              </p>
            </div>

            <div className="panel" style={{ display: 'grid', gap: 8 }}>
              <BriefcaseBusiness size={20} color="#0F6593" aria-hidden="true" />
              <h3 style={{ margin: 0, fontSize: 16 }}>Application Tracker &amp; Smart Reminders</h3>
              <p style={{ margin: 0, color: '#475569', fontSize: 13, lineHeight: 1.6 }}>
                Track saved opportunities and application stages, export your tracker to CSV, and stay ahead of
                deadlines with automated reminder sorting and in-app notifications.
              </p>
            </div>

            <div className="panel" style={{ display: 'grid', gap: 8 }}>
              <Globe2 size={20} color="#0F6593" aria-hidden="true" />
              <h3 style={{ margin: 0, fontSize: 16 }}>Community Opportunity Pool</h3>
              <p style={{ margin: 0, color: '#475569', fontSize: 13, lineHeight: 1.6 }}>
                Discover and contribute public opportunities with contributor attribution so students can share verified
                hackathons, fellowships, and internships.
              </p>
            </div>

            <div className="panel" style={{ display: 'grid', gap: 8 }}>
              <Bell size={20} color="#0F6593" aria-hidden="true" />
              <h3 style={{ margin: 0, fontSize: 16 }}>Privacy-First Account Controls</h3>
              <p style={{ margin: 0, color: '#475569', fontSize: 13, lineHeight: 1.6 }}>
                Sign in securely via Google OAuth or email/password, manage email reminder preferences, and permanently
                delete your account and workspace data anytime.
              </p>
            </div>
          </div>
        </section>

        <section
          className="panel"
          aria-labelledby="public-trust-heading"
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}
        >
          <div style={{ maxWidth: 660 }}>
            <h2 id="public-trust-heading" style={{ margin: '0 0 6px', fontSize: 18 }}>
              Transparent Policies &amp; Contact
            </h2>
            <p style={{ margin: 0, color: '#475569', fontSize: 13, lineHeight: 1.6 }}>
              IntelKit is operated at <strong>https://intelkit.awakenedarpit.xyz</strong>. Review our{' '}
              <Link href="/privacy" style={{ color: '#0F6593', fontWeight: 700, textDecoration: 'underline' }}>
                Privacy Policy
              </Link>{' '}
              and{' '}
              <Link href="/terms" style={{ color: '#0F6593', fontWeight: 700, textDecoration: 'underline' }}>
                Terms of Service
              </Link>
              , or contact us at{' '}
              <a href="mailto:raj2010arpit@gmail.com" style={{ color: '#0F6593', fontWeight: 700, textDecoration: 'underline' }}>
                raj2010arpit@gmail.com
              </a>
              .
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link href="/privacy" className="button button-secondary">
              Privacy Policy
            </Link>
            <Link href="/terms" className="button button-secondary">
              Terms of Service
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <>
      <div className="hero-banner">
        <div className="hero-copy">
          <span className="hero-kicker">
            <WandSparkles size={14} aria-hidden="true" /> INTELLIGENCE AT SCALE
          </span>
          <h1>
            Find. Extract.
            <br />
            <span>Stay informed.</span>
          </h1>
          <p>
            High-signal opportunity discovery across community submissions and curated feeds. Your next hackathon,
            internship, or fellowship organized in one workspace.
          </p>
          <div className="hero-actions">
            <Link className="button button-light" href="/discover">
              Explore opportunities <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link className="hero-text-link" href="/profile">
              Build your profile <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="orbit-center">
            <Compass size={42} aria-hidden="true" />
          </div>
          <div className="orbit-bubble bubble-a">
            <span>✳</span>
            <small>Discover</small>
          </div>
          <div className="orbit-bubble bubble-b">
            <span>↗</span>
            <small>Grow</small>
          </div>
          <div className="orbit-bubble bubble-c">
            <span>⌘</span>
            <small>Build</small>
          </div>
        </div>
        <div className="hero-stats">
          <div>
            <b>01</b>
            <span>Discover</span>
          </div>
          <div>
            <b>02</b>
            <span>Apply</span>
          </div>
          <div>
            <b>03</b>
            <span>Achieve</span>
          </div>
        </div>
      </div>

      <div className="section-title-row">
        <div>
          <div className="eyebrow">YOUR WORKSPACE</div>
          <h2>Opportunity at a glance</h2>
          <p>Live counts from your IntelKit workspace.</p>
        </div>
        <Link className="text-link" href="/tracker">
          View tracker <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      <div className="stats-grid">
        <Link href="/discover" className="stat-card" style={{ textDecoration: 'none' }}>
          <div className="stat-icon stat-violet">
            <Compass size={19} aria-hidden="true" />
          </div>
          <span>Total opportunities</span>
          <b>{totalOpportunities}</b>
          <small>Available in Discover</small>
        </Link>
        <Link href="/saved" className="stat-card" style={{ textDecoration: 'none' }}>
          <div className="stat-icon stat-teal">
            <Bookmark size={19} aria-hidden="true" />
          </div>
          <span>Saved for later</span>
          <b>{savedCount !== null ? savedCount : 'Sign in'}</b>
          <small>{savedCount !== null ? 'Bookmarked opportunities' : 'Sign in to view shortlist'}</small>
        </Link>
        <Link href="/tracker" className="stat-card" style={{ textDecoration: 'none' }}>
          <div className="stat-icon stat-orange">
            <BriefcaseBusiness size={19} aria-hidden="true" />
          </div>
          <span>Applications</span>
          <b>{trackedCount !== null ? trackedCount : 'Sign in'}</b>
          <small>{trackedCount !== null ? 'Tracked in pipeline' : 'Sign in to track progress'}</small>
        </Link>
        <Link href="/reminders" className="stat-card" style={{ textDecoration: 'none' }}>
          <div className="stat-icon stat-blue">
            <Bell size={19} aria-hidden="true" />
          </div>
          <span>Active reminders</span>
          <b>{activeRemindersCount !== null ? activeRemindersCount : 'Sign in'}</b>
          <small>{activeRemindersCount !== null ? 'Scheduled deadline alerts' : 'Sign in for alerts'}</small>
        </Link>
      </div>

      <div className="section-title-row section-featured">
        <div>
          <div className="eyebrow">ONE-CLICK NAVIGATION</div>
          <h2>Quick Navigation</h2>
          <p>Jump straight to any section of your workspace in one click.</p>
        </div>
      </div>

      <div
        className="quick-links"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 14,
          marginBottom: 28,
        }}
      >
        {QUICK_NAV_ITEMS.map(({ href, title, desc, icon: Icon }) => (
          <Link key={href} href={href}>
            <Icon size={18} aria-hidden="true" />
            <span>
              <b>{title}</b>
              <small>{desc}</small>
            </span>
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        ))}
      </div>

      <div className="section-title-row section-featured">
        <div>
          <div className="eyebrow">LATEST IN YOUR FEED</div>
          <h2>Opportunities worth a look</h2>
          <p>Programs and deadlines recently added to IntelKit.</p>
        </div>
        <Link className="text-link" href="/discover">
          Browse all <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {featured.length > 0 ? (
        <div className="opportunity-grid">
          {featured.map((o) => (
            <OpportunityCard key={o.id} opportunity={o} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-icon">
            <Compass aria-hidden="true" />
          </div>
          <h3>No opportunities yet</h3>
          <p>Submit an opportunity in Community Pool or explore Discover once listings are added.</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link className="button button-primary" href="/community">
              Open Community Pool
            </Link>
            <Link className="button button-secondary" href="/discover">
              Explore Discover
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
