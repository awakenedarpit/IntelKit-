'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  Compass,
  Filter,
  Search,
} from 'lucide-react';
import type { Opportunity } from '@/lib/types';
import { computeUrgency } from '@/lib/reminders-calc';
import { dedupeOpportunities, normalizeDeadlineIso } from '@/lib/safe-fetch';
import { createClient } from '@/lib/supabase/client';
import { OpportunityCard } from './opportunity-card';

type BucketKey = 'all' | 'overdue' | 'today' | 'week' | 'upcoming' | 'completed';

const COMPLETED_STATUSES = new Set([
  'applied',
  'under review',
  'shortlisted',
  'interview round',
  'selected',
  'rejected',
  'withdrawn',
  'completed',
]);

export function SmartFilterView({ items }: { items: Opportunity[] }) {
  const [activeBucket, setActiveBucket] = useState<BucketKey>('all');
  const [query, setQuery] = useState('');
  const [trackedIds, setTrackedIds] = useState<Set<string>>(new Set());
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [reminderIds, setReminderIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    async function loadUserStates() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || !active) return;

        const [appsRes, remRes] = await Promise.all([
          supabase
            .from('user_applications')
            .select('opportunity_id, application_status')
            .eq('user_id', user.id),
          supabase
            .from('opportunity_reminders')
            .select('opportunity_id')
            .eq('user_id', user.id)
            .eq('is_enabled', true),
        ]);

        if (!active) return;

        if (Array.isArray(appsRes.data)) {
          const tracked = new Set<string>();
          const completed = new Set<string>();
          for (const row of appsRes.data) {
            const oppId = String(row.opportunity_id || '');
            if (!oppId) continue;
            tracked.add(oppId);
            const status = String(row.application_status || '').trim().toLowerCase();
            if (COMPLETED_STATUSES.has(status)) {
              completed.add(oppId);
            }
          }
          setTrackedIds(tracked);
          setCompletedIds(completed);
        }

        if (Array.isArray(remRes.data)) {
          setReminderIds(
            new Set(remRes.data.map((r) => String(r.opportunity_id || '')).filter(Boolean))
          );
        }
      } catch {
        // Keep Smart Filter usable even if user state queries fail
      }
    }
    void loadUserStates();
    return () => { active = false; };
  }, []);

  const uniqueItems = useMemo(() => dedupeOpportunities(items), [items]);

  const buckets = useMemo(() => {
    const overdue: Opportunity[] = [];
    const today: Opportunity[] = [];
    const week: Opportunity[] = [];
    const upcoming: Opportunity[] = [];
    const completed: Opportunity[] = [];

    const q = query.trim().toLowerCase();

    for (const o of uniqueItems) {
      if (q) {
        const hay = `${o.title} ${o.organization} ${o.category} ${o.location || ''} ${(o.skills || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      if (completedIds.has(o.id)) {
        completed.push(o);
        continue;
      }

      const { daysRemaining } = computeUrgency(o.deadline);
      if (daysRemaining !== null && daysRemaining < 0) {
        overdue.push(o);
      } else if (daysRemaining === 0) {
        today.push(o);
      } else if (daysRemaining !== null && daysRemaining <= 7) {
        week.push(o);
      } else {
        upcoming.push(o);
      }
    }

    const byDeadlineAsc = (a: Opportunity, b: Opportunity) => {
      const da = normalizeDeadlineIso(a.deadline) || '9999-12-31T23:59:59.999Z';
      const db = normalizeDeadlineIso(b.deadline) || '9999-12-31T23:59:59.999Z';
      return da.localeCompare(db);
    };

    overdue.sort(byDeadlineAsc);
    today.sort(byDeadlineAsc);
    week.sort(byDeadlineAsc);
    upcoming.sort(byDeadlineAsc);
    completed.sort(byDeadlineAsc);

    return {
      all: [...today, ...week, ...upcoming, ...overdue, ...completed],
      overdue,
      today,
      week,
      upcoming,
      completed,
    };
  }, [uniqueItems, query, completedIds]);

  const summaryCards: Array<{
    key: BucketKey;
    label: string;
    count: number;
    accent: string;
    bg: string;
    border: string;
    icon: typeof Clock;
  }> = [
    { key: 'all', label: 'All', count: buckets.all.length, accent: '#063D2E', bg: '#F8FAF9', border: '#D5E0D9', icon: Filter },
    { key: 'overdue', label: 'Overdue', count: buckets.overdue.length, accent: '#B91C1C', bg: '#FEF2F2', border: '#FECACA', icon: AlertTriangle },
    { key: 'today', label: 'Today', count: buckets.today.length, accent: '#C2410C', bg: '#FFF7ED', border: '#FED7AA', icon: Clock },
    { key: 'week', label: 'This Week', count: buckets.week.length, accent: '#B45309', bg: '#FFFBEB', border: '#FDE68A', icon: CalendarClock },
    { key: 'upcoming', label: 'Upcoming', count: buckets.upcoming.length, accent: '#065F46', bg: '#EAF7F1', border: '#A7F3D0', icon: CalendarDays },
    { key: 'completed', label: 'Completed', count: buckets.completed.length, accent: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE', icon: CheckCircle2 },
  ];

  const allSections: Array<{ key: BucketKey; title: string; items: Opportunity[]; badgeColor: string }> = [
    { key: 'today', title: 'Due Today', items: buckets.today, badgeColor: '#C2410C' },
    { key: 'week', title: 'This Week (1–7 days)', items: buckets.week, badgeColor: '#B45309' },
    { key: 'upcoming', title: 'Upcoming & Rolling', items: buckets.upcoming, badgeColor: '#065F46' },
    { key: 'overdue', title: 'Overdue', items: buckets.overdue, badgeColor: '#B91C1C' },
    { key: 'completed', title: 'Completed / Applied', items: buckets.completed, badgeColor: '#1D4ED8' },
  ];

  const sectionsToRender =
    activeBucket === 'all'
      ? allSections.filter((s) => s.items.length > 0)
      : [
          {
            key: activeBucket,
            title: summaryCards.find((c) => c.key === activeBucket)?.label || 'Opportunities',
            items: buckets[activeBucket],
            badgeColor: summaryCards.find((c) => c.key === activeBucket)?.accent || '#063D2E',
          },
        ];

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">DEADLINE-FIRST VIEW</div>
          <h1>Smart Filter</h1>
          <p>Opportunities automatically arranged by deadline urgency into Overdue, Today, This Week, Upcoming, and Completed.</p>
        </div>
        <span className="count-pill">{buckets[activeBucket].length} opportunities</span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
          gap: 12,
          marginBottom: 20,
        }}
      >
        {summaryCards.map(({ key, label, count, accent, bg, border, icon: Icon }) => {
          const isSelected = activeBucket === key;
          return (
            <div
              key={key}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              onClick={() => setActiveBucket(key)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActiveBucket(key);
                }
              }}
              style={{
                background: isSelected ? bg : '#fff',
                border: isSelected ? `2px solid ${accent}` : `1px solid ${border}`,
                borderRadius: 12,
                padding: '14px 16px',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                transition: 'border-color 0.15s, background 0.15s',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: accent }}>
                <span style={{ fontSize: 12, fontWeight: 700 }}>{label}</span>
                <Icon size={16} aria-hidden="true" />
              </div>
              <b style={{ fontSize: 22, color: '#11221C', fontFamily: 'Manrope, sans-serif' }}>{count}</b>
            </div>
          );
        })}
      </div>

      <div className="search-toolbar" style={{ marginBottom: 22 }}>
        <div className="search-box" style={{ flex: 1 }}>
          <Search size={18} aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter smart buckets by title, organization, skills, or location…"
            aria-label="Filter opportunities in Smart Filter"
          />
        </div>
      </div>

      {buckets[activeBucket].length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Compass aria-hidden="true" />
          </div>
          <h3>No opportunities in this bucket</h3>
          <p>
            {query.trim()
              ? 'Try clearing your search query or switching to All.'
              : 'No opportunities currently match this deadline group.'}
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            {activeBucket !== 'all' && (
              <button type="button" className="button button-secondary" onClick={() => setActiveBucket('all')}>
                Show All Buckets
              </button>
            )}
            <Link href="/discover" className="button button-primary">
              Browse Discover
            </Link>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 28 }}>
          {sectionsToRender.map((section) => (
            <section key={section.key}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                <h2 style={{ margin: 0, fontSize: 17, fontFamily: 'Manrope, sans-serif', color: '#11221C' }}>
                  {section.title}
                </h2>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '2px 9px',
                    borderRadius: 999,
                    background: '#F1F5F3',
                    color: section.badgeColor,
                  }}
                >
                  {section.items.length}
                </span>
              </div>
              <div className="opportunity-grid">
                {section.items.map((o) => (
                  <OpportunityCard
                    key={o.id}
                    opportunity={o}
                    initialTracked={trackedIds.has(o.id)}
                    initialCompleted={completedIds.has(o.id)}
                    initialReminderSet={reminderIds.has(o.id)}
                    onTracked={(id) => setTrackedIds((prev) => new Set(prev).add(id))}
                    onCompleted={(id) => {
                      setTrackedIds((prev) => new Set(prev).add(id));
                      setCompletedIds((prev) => new Set(prev).add(id));
                    }}
                    onReminderSet={(id) => setReminderIds((prev) => new Set(prev).add(id))}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
