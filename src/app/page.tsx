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
import { createClient } from '@/lib/supabase/server';
import type { Opportunity } from '@/lib/types';
import { OpportunityCard } from '@/components/opportunity-card';

export const dynamic = 'force-dynamic';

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
  let featured: Opportunity[] = [];
  let totalOpportunities = 0;
  let savedCount: number | null = null;
  let trackedCount: number | null = null;
  let activeRemindersCount: number | null = null;

  const db = getAdminSupabase();
  if (db) {
    const [latestRes, countRes] = await Promise.all([
      db.from('opportunities').select('*').order('created_at', { ascending: false }).limit(3),
      db.from('opportunities').select('*', { count: 'exact', head: true }),
    ]);
    if (Array.isArray(latestRes.data)) {
      featured = latestRes.data as Opportunity[];
    }
    if (typeof countRes.count === 'number') {
      totalOpportunities = countRes.count;
    }
  }

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const [savedRes, trackedRes, remRes] = await Promise.all([
        supabase.from('saved_opportunities').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
        supabase.from('user_applications').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
        supabase.from('opportunity_reminders').select('*', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_enabled', true),
      ]);
      savedCount = savedRes.count ?? 0;
      trackedCount = trackedRes.count ?? 0;
      activeRemindersCount = remRes.count ?? 0;
    }
  } catch {
    // Keep public overview functional when SSR auth cookies are absent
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
