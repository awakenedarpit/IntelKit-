'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, SlidersHorizontal, ArrowUpDown, Filter, Globe, MapPin, CalendarDays, Wallet, Layers, X } from 'lucide-react';
import type { Opportunity } from '@/lib/types';
import { dedupeOpportunities, safeReadJson, normalizeDeadlineIso } from '@/lib/safe-fetch';
import { createClient } from '@/lib/supabase/client';
import {
  matchesCategory,
  matchesCompensation,
  matchesDeadlineFilter,
  matchesMode,
  matchesSource,
  normalizeCategoryLabel,
  type CompensationFilter,
  type DeadlineFilter,
  type ModeFilter,
  type SourceFilter,
} from '@/lib/opportunity-filters';
import { OpportunityCard } from './opportunity-card';

export function OpportunitiesView({
  items,
  heading = 'Discover opportunities',
  subheading = 'Find your next internship, hackathon, scholarship or open-source program.',
  savedOnly = false,
}: {
  items: Opportunity[];
  heading?: string;
  subheading?: string;
  savedOnly?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All opportunities');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('All');
  const [locationQuery, setLocationQuery] = useState('');
  const [compensationFilter, setCompensationFilter] = useState<CompensationFilter>('All');
  const [deadlineFilter, setDeadlineFilter] = useState<DeadlineFilter>('All');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('All');
  const [sort, setSort] = useState('recommended');
  const [trackedIds, setTrackedIds] = useState<Set<string>>(new Set());
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    async function loadTrackedIds() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || !active) return;

        const completedStatuses = new Set(['applied', 'under review', 'shortlisted', 'interview round', 'selected', 'rejected', 'withdrawn', 'completed']);
        const res = await fetch('/api/applications');
        if (res.ok) {
          const json = await safeReadJson<{ applications?: Array<{ opportunity_id?: string; application_status?: string }> }>(res);
          if (active && Array.isArray(json?.applications)) {
            setTrackedIds(new Set(json.applications.map((a) => String(a.opportunity_id || '')).filter(Boolean)));
            setCompletedIds(new Set(json.applications.filter((a) => completedStatuses.has(String(a.application_status || '').trim().toLowerCase())).map((a) => String(a.opportunity_id || '')).filter(Boolean)));
            return;
          }
        }

        const { data } = await supabase
          .from('user_applications')
          .select('opportunity_id, application_status')
          .eq('user_id', user.id);
        if (active && Array.isArray(data)) {
          setTrackedIds(new Set(data.map((a) => String(a.opportunity_id || '')).filter(Boolean)));
          setCompletedIds(new Set(data.filter((a) => completedStatuses.has(String(a.application_status || '').trim().toLowerCase())).map((a) => String(a.opportunity_id || '')).filter(Boolean)));
        }
      } catch {
        // Keep Discover feed usable even if tracker lookup fails
      }
    }
    void loadTrackedIds();
    return () => { active = false; };
  }, []);

  const uniqueItems = useMemo(() => dedupeOpportunities(items), [items]);

  const categoryOptions = useMemo(
    () =>
      Array.from(
        new Set(
          uniqueItems
            .flatMap((o) => [normalizeCategoryLabel(o.category), normalizeCategoryLabel(o.type)])
            .filter(Boolean)
        )
      ).sort(),
    [uniqueItems]
  );

  const locationSuggestions = useMemo(
    () => Array.from(new Set(uniqueItems.map((o) => (o.location || '').trim()).filter(Boolean))).sort(),
    [uniqueItems]
  );

  const hasActiveFilters = Boolean(
    query.trim() ||
    category !== 'All opportunities' ||
    modeFilter !== 'All' ||
    locationQuery.trim() ||
    compensationFilter !== 'All' ||
    deadlineFilter !== 'All' ||
    sourceFilter !== 'All'
  );

  function clearAllFilters() {
    setQuery('');
    setCategory('All opportunities');
    setModeFilter('All');
    setLocationQuery('');
    setCompensationFilter('All');
    setDeadlineFilter('All');
    setSourceFilter('All');
  }

  const filtered = useMemo(
    () =>
      uniqueItems
        .filter((o) => {
          const q = query.trim().toLowerCase();
          const matchesQuery =
            !q ||
            `${o.title} ${o.organization} ${o.category} ${o.type || ''} ${o.description} ${o.location || ''} ${(o.skills || []).join(' ')} ${(o.tags || []).join(' ')}`
              .toLowerCase()
              .includes(q);
          const matchesCat = matchesCategory(o, category);
          const locQ = locationQuery.trim().toLowerCase();
          const matchesLoc = !locQ || (o.location || '').toLowerCase().includes(locQ);

          return (
            matchesQuery &&
            matchesCat &&
            matchesLoc &&
            matchesMode(o, modeFilter) &&
            matchesCompensation(o, compensationFilter) &&
            matchesDeadlineFilter(o, deadlineFilter) &&
            matchesSource(o, sourceFilter)
          );
        })
        .sort((a, b) => {
          if (sort === 'deadline') {
            const da = normalizeDeadlineIso(a.deadline) || '9999-12-31T23:59:59.999Z';
            const db = normalizeDeadlineIso(b.deadline) || '9999-12-31T23:59:59.999Z';
            return da.localeCompare(db);
          }
          if (sort === 'title') {
            return a.title.localeCompare(b.title);
          }
          return Number(Boolean(b.featured)) - Number(Boolean(a.featured));
        }),
    [uniqueItems, query, category, locationQuery, modeFilter, compensationFilter, deadlineFilter, sourceFilter, sort]
  );

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR NEXT BIG STEP</div>
          <h1>{heading}</h1>
          <p>{subheading}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {!savedOnly && (
            <Link href="/community" className="button button-secondary">
              <Globe size={14} /> Community Pool
            </Link>
          )}
          <span className="count-pill">{filtered.length} opportunities</span>
        </div>
      </div>

      <div className="search-toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="search-box" style={{ flex: '1 1 260px' }}>
          <Search size={18} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search roles, skills, tags, location…"
            aria-label="Search opportunities"
          />
        </div>
        <div className="filter-control">
          <SlidersHorizontal size={16} />
          <select
            aria-label="Filter category or type"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option>All opportunities</option>
            {categoryOptions.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="filter-control">
          <Layers size={16} />
          <select
            aria-label="Filter mode"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as ModeFilter)}
          >
            <option value="All">Mode: All</option>
            <option value="Online">Online / Remote</option>
            <option value="Offline">Offline / In-person</option>
            <option value="Hybrid">Hybrid</option>
          </select>
        </div>
        <div className="filter-control">
          <MapPin size={16} />
          <input
            list="opportunity-location-options"
            value={locationQuery}
            onChange={(e) => setLocationQuery(e.target.value)}
            placeholder="Location (e.g. Global, India)"
            aria-label="Filter by location"
            style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: 13, minWidth: 130 }}
          />
          <datalist id="opportunity-location-options">
            {locationSuggestions.map((loc) => (
              <option key={loc} value={loc} />
            ))}
          </datalist>
        </div>
        <div className="filter-control">
          <Wallet size={16} />
          <select
            aria-label="Filter paid or free"
            value={compensationFilter}
            onChange={(e) => setCompensationFilter(e.target.value as CompensationFilter)}
          >
            <option value="All">Paid / Free: All</option>
            <option value="Paid">Paid / Stipend / Prize</option>
            <option value="Free">Free / Unpaid</option>
          </select>
        </div>
        <div className="filter-control">
          <CalendarDays size={16} />
          <select
            aria-label="Filter deadline urgency"
            value={deadlineFilter}
            onChange={(e) => setDeadlineFilter(e.target.value as DeadlineFilter)}
          >
            <option value="All">All deadlines</option>
            <option value="Closing Soon">Closing Soon (≤ 7d)</option>
            <option value="This Month">This Month (≤ 30d)</option>
            <option value="Upcoming">Upcoming (&gt; 30d)</option>
            <option value="Rolling">Rolling / No Deadline</option>
          </select>
        </div>
        <div className="filter-control">
          <Globe size={16} />
          <select
            aria-label="Filter source"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
          >
            <option value="All">Source: All</option>
            <option value="Community">Community Pool</option>
            <option value="Curated">Curated</option>
          </select>
        </div>
        <div className="filter-control sort-control">
          <ArrowUpDown size={16} />
          <select
            aria-label="Sort opportunities"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="recommended">Recommended</option>
            <option value="deadline">Soonest Deadline</option>
            <option value="title">Title A–Z</option>
          </select>
        </div>
        {hasActiveFilters && (
          <button
            type="button"
            className="button button-secondary"
            onClick={clearAllFilters}
            style={{ padding: '8px 12px', fontSize: 13 }}
          >
            <X size={14} /> Clear all filters
          </button>
        )}
      </div>

      {filtered.length ? (
        <div className="opportunity-grid">
          {filtered.map((o) => (
            <OpportunityCard
              key={o.id}
              opportunity={o}
              initialSaved={savedOnly}
              initialTracked={trackedIds.has(o.id)}
              initialCompleted={completedIds.has(o.id)}
              onTracked={(id) => setTrackedIds((prev) => new Set(prev).add(id))}
              onCompleted={(id) => {
                setTrackedIds((prev) => new Set(prev).add(id));
                setCompletedIds((prev) => new Set(prev).add(id));
              }}
            />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-icon">
            <Filter aria-hidden="true" />
          </div>
          <h3>No opportunities found</h3>
          <p>
            {hasActiveFilters
              ? 'No listings match your current filters. Clear filters or contribute a new opportunity.'
              : 'No opportunities are in the catalog yet. Be the first to share one in Community Pool.'}
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            {hasActiveFilters && (
              <button
                type="button"
                className="button button-secondary"
                onClick={clearAllFilters}
              >
                Clear all filters
              </button>
            )}
            <Link href="/community" className="button button-primary">
              <Globe size={14} aria-hidden="true" /> Share to Community Pool
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
