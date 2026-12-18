'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Globe,
  Plus,
  Search,
  SlidersHorizontal,
  ShieldCheck,
  CheckCircle2,
  Bell,
  BriefcaseBusiness,
  ArrowUpRight,
  CalendarDays,
  MapPin,
  Users,
  Sparkles,
  Check,
  X,
  AlertTriangle
} from 'lucide-react';
import type { Opportunity, OpportunitySubmission, ReminderType } from '@/lib/types';
import { SubmitOpportunityModal } from '@/components/submit-opportunity-modal';
import { createClient } from '@/lib/supabase/client';
import { dedupeOpportunities } from '@/lib/safe-fetch';
import { getUrgencyInfo } from '@/lib/tracker-reminders';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string | null | undefined): boolean {
  return Boolean(value && UUID_RE.test(value.trim()));
}

function toExternalUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return '#';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '#';
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.startsWith('//')
      ? `https:${trimmed}`
      : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : '#';
  } catch {
    return '#';
  }
}

const CATEGORY_CANONICAL_MAP: Record<string, string> = {
  hackathon: 'Hackathon',
  hackathons: 'Hackathon',
  competition: 'Competition',
  competitions: 'Competition',
  internship: 'Internship',
  internships: 'Internship',
  fellowship: 'Fellowship',
  fellowships: 'Fellowship',
  scholarship: 'Scholarship',
  scholarships: 'Scholarship',
  grant: 'Grant',
  grants: 'Grant',
  workshop: 'Workshop',
  workshops: 'Workshop',
  mentorship: 'Mentorship',
  mentorships: 'Mentorship',
  'open source': 'Open Source',
  'open-source': 'Open Source',
  opensource: 'Open Source',
  'full-time': 'Full-time',
  'full time': 'Full-time',
  fulltime: 'Full-time',
  research: 'Research',
};

function normalizeCategoryLabel(raw?: string | null): string {
  const cleaned = (raw || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (CATEGORY_CANONICAL_MAP[lower]) return CATEGORY_CANONICAL_MAP[lower];
  const singular =
    lower.length > 4 && lower.endsWith('s') && !/(ss|us|is)$/.test(lower)
      ? lower.slice(0, -1)
      : lower;
  if (CATEGORY_CANONICAL_MAP[singular]) return CATEGORY_CANONICAL_MAP[singular];
  return singular.replace(/\b\w/g, ch => ch.toUpperCase());
}

function matchesCategory(o: Opportunity, selected: string): boolean {
  if (selected === 'All categories') return true;
  const target = normalizeCategoryLabel(selected);
  return (
    normalizeCategoryLabel(o.category) === target ||
    normalizeCategoryLabel(o.type) === target
  );
}

function getContributorLabel(o: Opportunity): string {
  if (o.submitted_by_name && o.submitted_by_name.trim()) {
    return o.submitted_by_name.trim();
  }
  if (o.submitted_by && o.submitted_by.trim() && !isUuid(o.submitted_by)) {
    return o.submitted_by.trim();
  }
  return o.is_community ? 'Community Member' : 'IntelKit Team';
}

export default function CommunityPage() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All categories');
  const [modeFilter, setModeFilter] = useState<'All' | 'Online' | 'Offline' | 'Hybrid'>('All');
  const [locationFilter, setLocationFilter] = useState('All locations');
  const [costFilter, setCostFilter] = useState<'All' | 'Paid' | 'Free'>('All');
  const [deadlineFilter, setDeadlineFilter] = useState<'All' | 'Closing Soon' | 'This Month' | 'Rolling'>('All');
  const [statusFilter, setStatusFilter] = useState('All status');
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);

  // User state & tracking
  const [user, setUser] = useState<{ id: string } | null>(null);
  const [trackedIds, setTrackedIds] = useState<Set<string>>(new Set());
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [trackingLoadingId, setTrackingLoadingId] = useState<string | null>(null);
  const [completingLoadingId, setCompletingLoadingId] = useState<string | null>(null);
  const [mySubmissions, setMySubmissions] = useState<OpportunitySubmission[]>([]);
  const [showMySubmissions, setShowMySubmissions] = useState(false);

  // Reminder modal state
  const [reminderModalOpp, setReminderModalOpp] = useState<Opportunity | null>(null);
  const [reminderType, setReminderType] = useState<ReminderType>('3_days');
  const [customDate, setCustomDate] = useState('');
  const [reminderSubmitting, setReminderSubmitting] = useState(false);
  const [reminderSuccess, setReminderSuccess] = useState<string | null>(null);
  const [reminderError, setReminderError] = useState<string | null>(null);

  // Toast / notification message
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastIsError, setToastIsError] = useState(false);

  const showToast = useCallback((message: string, isError = false) => {
    setToastMessage(message);
    setToastIsError(isError);
    setTimeout(() => setToastMessage(null), 4500);
  }, []);

  useEffect(() => {
    if (!reminderModalOpp) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReminderModalOpp(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [reminderModalOpp]);

  const loadMySubmissions = useCallback(async () => {
    try {
      const res = await fetch('/api/submissions?user_only=true');
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (data?.ok && Array.isArray(data.submissions)) {
        setMySubmissions(data.submissions as OpportunitySubmission[]);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  // Load community opportunities & user applications
  const loadOpportunities = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data: { user: currentUser } } = await supabase.auth.getUser();
      setUser(currentUser ? { id: currentUser.id } : null);

      // Load tracked opportunities & user submissions for signed-in user
      if (currentUser) {
        const { data: appData } = await supabase
          .from('user_applications')
          .select('opportunity_id, application_status')
          .eq('user_id', currentUser.id);

        if (appData) {
          const completedStatuses = new Set(['applied', 'under review', 'shortlisted', 'interview round', 'selected', 'rejected', 'withdrawn', 'completed']);
          setTrackedIds(new Set(appData.map(a => a.opportunity_id)));
          setCompletedIds(new Set(appData.filter(a => completedStatuses.has(String((a as { application_status?: string }).application_status || '').trim().toLowerCase())).map(a => a.opportunity_id)));
        }

        void loadMySubmissions();
      }

      // 1. Try fetching from /api/submissions
      try {
        const subRes = await fetch('/api/submissions');
        if (subRes.ok) {
          const subData = await subRes.json().catch(() => null);
          if (Array.isArray(subData?.opportunities)) {
            setOpportunities(dedupeOpportunities(subData.opportunities as Opportunity[]));
            return;
          }
        }
      } catch {
        // Fallback to Supabase direct query
      }

      // 2. Query Supabase opportunities table
      const { data: oppData, error: oppErr } = await supabase
        .from('opportunities')
        .select('*')
        .eq('visibility_status', 'approved')
        .eq('is_community', true)
        .order('created_at', { ascending: false });

      if (!oppErr && oppData && oppData.length > 0) {
        const rawOpps = oppData as Opportunity[];
        const uuids = Array.from(
          new Set(rawOpps.filter(o => !o.submitted_by_name && isUuid(o.submitted_by)).map(o => o.submitted_by as string))
        );
        const nameMap = new Map<string, string>();
        if (uuids.length > 0) {
          const { data: profs } = await supabase
            .from('profiles')
            .select('id, full_name, display_name')
            .in('id', uuids);
          for (const p of profs || []) {
            const name =
              (typeof p.full_name === 'string' && p.full_name.trim()) ||
              (typeof p.display_name === 'string' && p.display_name.trim()) ||
              null;
            if (name && typeof p.id === 'string') nameMap.set(p.id, name);
          }
        }
        const enriched: Opportunity[] = rawOpps.map(o => ({
          ...o,
          submitted_by_name:
            o.submitted_by_name ||
            (o.submitted_by ? nameMap.get(o.submitted_by) : undefined) ||
            null,
        }));
        setOpportunities(dedupeOpportunities(enriched));
      } else {
        setOpportunities([]);
      }
    } catch (err) {
      console.warn('Could not load community items from Supabase:', err);
      setOpportunities([]);
    } finally {
      setLoading(false);
    }
  }, [loadMySubmissions]);

  useEffect(() => {
    void loadOpportunities();
  }, [loadOpportunities]);

  async function handleMarkCompleted(opp: Opportunity) {
    if (!user) {
      showToast('Please sign in to mark opportunities as completed.', true);
      return;
    }

    setCompletingLoadingId(opp.id);
    try {
      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunity_id: opp.id,
          application_status: 'Applied',
          applied_at: new Date().toISOString(),
          personal_notes: 'Marked completed from Community Pool',
          opportunity: opp,
        }),
      });

      if (!res.ok) {
        const supabase = createClient();
        const { error: dbErr } = await supabase
          .from('user_applications')
          .upsert(
            {
              user_id: user.id,
              opportunity_id: opp.id,
              application_status: 'Applied',
              applied_at: new Date().toISOString(),
              opportunity: opp,
              deadline: opp.deadline || null,
              personal_notes: 'Marked completed from Community Pool',
            },
            { onConflict: 'user_id,opportunity_id' },
          );
        if (dbErr) throw dbErr;
      }

      setTrackedIds(prev => new Set(prev).add(opp.id));
      setCompletedIds(prev => new Set(prev).add(opp.id));
      showToast(`Marked "${opp.title}" as completed!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not mark as completed.', true);
    } finally {
      setCompletingLoadingId(null);
    }
  }

  // Track Application Handler
  async function handleTrackApplication(opp: Opportunity) {
    if (!user) {
      setToastMessage('Please sign in to track this opportunity in your application tracker.');
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }

    setTrackingLoadingId(opp.id);
    try {
      // 1. Try /api/applications POST
      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunity_id: opp.id,
          application_status: 'Saved',
          personal_notes: 'Tracked from Community Pool',
          opportunity: opp
        })
      });

      if (!res.ok) {
        // Fallback to Supabase client directly
        const supabase = createClient();
        const { error: dbErr } = await supabase
          .from('user_applications')
          .upsert(
            {
              user_id: user.id,
              opportunity_id: opp.id,
              application_status: 'Saved',
              opportunity: opp,
              deadline: opp.deadline || null,
              personal_notes: 'Tracked from Community Pool',
              activity_history: [
                {
                  id: crypto.randomUUID(),
                  action: 'created_from_community',
                  from_status: undefined,
                  to_status: 'Saved',
                  description: 'Opportunity tracked from Community Public Pool',
                  timestamp: new Date().toISOString()
                }
              ]
            },
            { onConflict: 'user_id,opportunity_id' }
          );

        if (dbErr) throw dbErr;
      }

      setTrackedIds(prev => new Set(prev).add(opp.id));
      showToast(`"${opp.title}" added to your Application Tracker!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not track application.', true);
    } finally {
      setTrackingLoadingId(null);
    }
  }

  // Set Reminder Handler
  async function handleSaveReminder(e: React.FormEvent) {
    e.preventDefault();
    if (!reminderModalOpp || !user) return;

    setReminderSubmitting(true);
    setReminderError(null);
    setReminderSuccess(null);

    try {
      const res = await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunity_id: reminderModalOpp.id,
          reminder_type: reminderType,
          custom_date: reminderType === 'custom' ? customDate : undefined
        })
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to schedule reminder.');
      }

      setReminderSuccess(`Reminder set for "${reminderModalOpp.title}"!`);
      setTimeout(() => {
        setReminderModalOpp(null);
        setReminderSuccess(null);
      }, 1500);
    } catch (err) {
      setReminderError(err instanceof Error ? err.message : 'Error setting reminder.');
    } finally {
      setReminderSubmitting(false);
    }
  }

  // Categories & locations lists
  const categories = useMemo(() => {
    const set = new Set<string>();
    opportunities.forEach(o => {
      const cat = normalizeCategoryLabel(o.category);
      if (cat) set.add(cat);
      const typ = normalizeCategoryLabel(o.type);
      if (typ) set.add(typ);
    });
    return Array.from(set).sort();
  }, [opportunities]);

  const locations = useMemo(() => {
    const set = new Set<string>();
    opportunities.forEach(o => {
      if (o.location && o.location.trim() && o.location !== 'Not specified') {
        set.add(o.location.trim());
      }
    });
    return Array.from(set).sort();
  }, [opportunities]);

  const hasActiveFilters =
    search.trim() !== '' ||
    categoryFilter !== 'All categories' ||
    modeFilter !== 'All' ||
    locationFilter !== 'All locations' ||
    costFilter !== 'All' ||
    deadlineFilter !== 'All' ||
    statusFilter !== 'All status';

  function clearAllFilters() {
    setSearch('');
    setCategoryFilter('All categories');
    setModeFilter('All');
    setLocationFilter('All locations');
    setCostFilter('All');
    setDeadlineFilter('All');
    setStatusFilter('All status');
  }

  // Filtered opportunities
  const filtered = useMemo(() => {
    const now = new Date();
    const q = search.trim().toLowerCase();

    return opportunities.filter(o => {
      const matchQuery =
        !q ||
        `${o.title} ${o.organization} ${o.description} ${o.location || ''} ${(o.skills || []).join(' ')} ${(o.tags || []).join(' ')} ${o.category}`
          .toLowerCase()
          .includes(q);

      const matchCategory = matchesCategory(o, categoryFilter);

      const modeText = `${o.mode || ''} ${o.location || ''}`.toLowerCase();
      const matchMode =
        modeFilter === 'All' ||
        (modeFilter === 'Online' && /\b(remote|online|virtual|global)\b/i.test(modeText) && !/\b(on-?site|in-?person|offline)\b/i.test(o.mode || '')) ||
        (modeFilter === 'Offline' && /\b(on-?site|in-?person|offline)\b/i.test(o.mode || '')) ||
        (modeFilter === 'Hybrid' && /\bhybrid\b/i.test(o.mode || ''));

      const matchLocation =
        locationFilter === 'All locations' ||
        (o.location || '').toLowerCase().includes(locationFilter.toLowerCase());

      const stipendText = (o.stipend || '').trim();
      const hasPaidIndicator =
        (stipendText.length > 0 && !/^(none|n\/a|unpaid|free|no stipend)$/i.test(stipendText)) ||
        /\b(stipend|paid|salary|prize|bounty|bounties|grant|fellowship|compensation|\$|₹|€|£|chf)\b/i.test(
          `${stipendText} ${(o.tags || []).join(' ')} ${o.description || ''}`
        );
      const matchCost =
        costFilter === 'All' ||
        (costFilter === 'Paid' && hasPaidIndicator) ||
        (costFilter === 'Free' && !hasPaidIndicator);

      let matchDeadline = true;
      if (deadlineFilter !== 'All') {
        if (!o.deadline) {
          matchDeadline = deadlineFilter === 'Rolling';
        } else {
          const parsed = new Date(o.deadline.includes('T') ? o.deadline : `${o.deadline}T23:59:59Z`);
          if (Number.isNaN(parsed.getTime())) {
            matchDeadline = deadlineFilter === 'Rolling';
          } else {
            const diffDays = (parsed.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
            if (deadlineFilter === 'Closing Soon') {
              matchDeadline = diffDays >= 0 && diffDays <= 7;
            } else if (deadlineFilter === 'This Month') {
              matchDeadline = diffDays >= 0 && diffDays <= 30;
            } else if (deadlineFilter === 'Rolling') {
              matchDeadline = false;
            }
          }
        }
      }

      const matchStatus =
        statusFilter === 'All status' ||
        (statusFilter === 'Verified' && o.source !== 'Community Submission' && !o.is_community) ||
        (statusFilter === 'Community' && (o.is_community || o.source === 'Community Submission'));

      return matchQuery && matchCategory && matchMode && matchLocation && matchCost && matchDeadline && matchStatus;
    });
  }, [opportunities, search, categoryFilter, modeFilter, locationFilter, costFilter, deadlineFilter, statusFilter]);

  return (
    <>
      {/* Toast Alert */}
      {toastMessage && (
        <div
          className="community-toast"
          role={toastIsError ? 'alert' : 'status'}
          style={toastIsError ? { borderColor: 'rgba(239, 68, 68, 0.35)', background: '#fff5f5', color: '#991b1b' } : undefined}
        >
          {toastIsError ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
          <span>{toastMessage}</span>
          {!toastIsError && (
            <Link href="/tracker" className="toast-link">
              View Tracker ↗
            </Link>
          )}
        </div>
      )}

      {/* Page Header */}
      <div className="page-heading">
        <div>
          <div className="eyebrow">CROWDSOURCED & AI-VERIFIED</div>
          <h1>Community Opportunities Pool</h1>
          <p>
            Explore high-signal internships, hackathons, fellowships, and open-source programs
            submitted by ambitious builders and verified by IntelKit AI.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {user && (
            <button
              className="button button-secondary"
              onClick={() => {
                setShowMySubmissions(prev => !prev);
                if (!showMySubmissions) void loadMySubmissions();
              }}
            >
              My Submissions ({mySubmissions.length})
            </button>
          )}
          <button
            className="button button-primary"
            onClick={() => setIsSubmitModalOpen(true)}
          >
            <Plus size={16} /> Submit an Opportunity
          </button>
        </div>
      </div>

      {/* User Submissions Status Panel */}
      {user && showMySubmissions && (
        <div className="panel" style={{ marginBottom: 20, padding: '16px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16 }}>Your Community Submissions</h3>
              <small style={{ color: '#52665E' }}>Status of links you have submitted to the pool</small>
            </div>
            <button className="button button-light" onClick={() => setShowMySubmissions(false)}>
              Close
            </button>
          </div>
          {mySubmissions.length === 0 ? (
            <p style={{ margin: 0, color: '#52665E', fontSize: 14 }}>
              You haven&apos;t submitted any opportunities yet. Click &ldquo;Submit an Opportunity&rdquo; to share one!
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {mySubmissions.slice(0, 10).map(sub => (
                <div
                  key={sub.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                    flexWrap: 'wrap'
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <a
                      href={toExternalUrl(sub.submitted_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-link"
                      style={{ fontWeight: 600, fontSize: 13, display: 'inline-block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    >
                      {sub.submitted_url}
                    </a>
                    {sub.moderation_notes && (
                      <div><small style={{ color: '#52665E' }}>{sub.moderation_notes}</small></div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="soft-tag">{sub.submission_status}</span>
                    {sub.opportunity_id && (
                      <Link href={`/opportunities/${encodeURIComponent(sub.opportunity_id)}`} className="text-link">
                        View <ArrowUpRight size={13} />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Community Banner */}
      <div className="community-hero-banner">
        <div className="community-hero-content">
          <div className="community-hero-badge">
            <Globe size={14} />
            <span>OPEN INTELLIGENCE POOL</span>
          </div>
          <h2>Powering peer discovery across top engineering programs.</h2>
          <p>
            Every community submission is extracted and structured automatically from its source URL.
            Always verify official details on the original listing, and track opportunities or
            schedule deadline reminders in one click.
          </p>
        </div>
        <div className="community-hero-stats">
          <div className="c-stat-box">
            <b>{opportunities.length}</b>
            <span>Total Listings</span>
          </div>
          <div className="c-stat-box">
            <b>Auto</b>
            <span>AI Structured</span>
          </div>
          <div className="c-stat-box">
            <b>Free</b>
            <span>Open Access</span>
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="search-toolbar" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="search-box" style={{ flex: '1 1 260px' }}>
          <Search size={18} />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search roles, technologies, organizations, or locations…"
            aria-label="Search community opportunities"
          />
        </div>

        <div className="filter-control">
          <SlidersHorizontal size={16} />
          <select
            aria-label="Filter category"
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
          >
            <option>All categories</option>
            {categories.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="filter-control">
          <Globe size={16} />
          <select
            aria-label="Filter mode"
            value={modeFilter}
            onChange={e => setModeFilter(e.target.value as 'All' | 'Online' | 'Offline' | 'Hybrid')}
          >
            <option value="All">All modes</option>
            <option value="Online">Online / Remote</option>
            <option value="Offline">Offline / On-site</option>
            <option value="Hybrid">Hybrid</option>
          </select>
        </div>

        <div className="filter-control">
          <MapPin size={16} />
          <select
            aria-label="Filter location"
            value={locationFilter}
            onChange={e => setLocationFilter(e.target.value)}
          >
            <option value="All locations">All locations</option>
            {locations.map(loc => (
              <option key={loc} value={loc}>{loc}</option>
            ))}
          </select>
        </div>

        <div className="filter-control">
          <Sparkles size={16} />
          <select
            aria-label="Filter paid or free"
            value={costFilter}
            onChange={e => setCostFilter(e.target.value as 'All' | 'Paid' | 'Free')}
          >
            <option value="All">Paid & Free</option>
            <option value="Paid">Paid / Stipend / Prizes</option>
            <option value="Free">Free / Unpaid</option>
          </select>
        </div>

        <div className="filter-control">
          <CalendarDays size={16} />
          <select
            aria-label="Filter deadline urgency"
            value={deadlineFilter}
            onChange={e => setDeadlineFilter(e.target.value as 'All' | 'Closing Soon' | 'This Month' | 'Rolling')}
          >
            <option value="All">All deadlines</option>
            <option value="Closing Soon">Closing Soon (≤ 7d)</option>
            <option value="This Month">This Month (≤ 30d)</option>
            <option value="Rolling">Rolling / Open</option>
          </select>
        </div>

        <div className="filter-control">
          <ShieldCheck size={16} />
          <select
            aria-label="Filter verification status"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option>All status</option>
            <option value="Verified">Verified by IntelKit</option>
            <option value="Community">Community Sourced</option>
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '8px 0 16px', flexWrap: 'wrap', gap: 8 }}>
        <small style={{ color: '#52665E', fontWeight: 500 }}>
          Showing <b>{filtered.length}</b> of <b>{opportunities.length}</b> community opportunities
        </small>
        {hasActiveFilters && (
          <button
            type="button"
            className="button button-light"
            onClick={clearAllFilters}
            style={{ padding: '6px 12px', fontSize: 13 }}
          >
            <X size={14} /> Clear Filters
          </button>
        )}
      </div>

      {/* Listing Grid */}
      {loading ? (
        <div className="empty-state">
          <Globe size={32} className="spin-slow" style={{ color: '#20BF7A', margin: '0 auto 10px' }} />
          <p>Loading community opportunities...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Globe size={24} />
          </div>
          <h3>No Opportunities Match Your Criteria</h3>
          <p>Try adjusting your search terms or filter selections, or be the first to submit this opportunity!</p>
          <button
            className="button button-primary"
            onClick={() => setIsSubmitModalOpen(true)}
            style={{ marginTop: 12 }}
          >
            <Plus size={16} /> Submit an Opportunity
          </button>
        </div>
      ) : (
        <div className="opportunity-grid">
          {filtered.map(o => {
            const urgency = getUrgencyInfo(o.deadline);
            const isTracked = trackedIds.has(o.id);
            const isCommunitySourced = o.is_community || o.source === 'Community Submission';

            return (
              <article key={o.id} className="opportunity-card community-card">
                {/* Topline */}
                <div className="card-topline">
                  <span className={`category-icon category-${o.category.toLowerCase().replace(/[^a-z]/g, '-').slice(0, 12)}`}>
                    {o.category.toLowerCase().includes('hack') ? '⚡' : o.category.toLowerCase().includes('intern') ? '◈' : o.category.toLowerCase().includes('open') ? '⌘' : '✳'}
                  </span>

                  <div className="card-heading">
                    <div className="org-name">{o.organization}</div>
                    <h3>
                      <Link href={`/opportunities/${encodeURIComponent(o.id)}`}>
                        {o.title}
                      </Link>
                    </h3>
                  </div>

                  {/* Verification Status Pill */}
                  <div className="comm-status-badge">
                    {isCommunitySourced ? (
                      <span className="comm-badge-community" title="Community Contributed">
                        <Users size={11} /> Community
                      </span>
                    ) : (
                      <span className="comm-badge-verified" title="Verified by IntelKit">
                        <ShieldCheck size={11} /> Verified
                      </span>
                    )}
                  </div>
                </div>

                {/* Submitter Attribution (No private PII) */}
                <div className="submitter-attribution">
                  <Users size={12} />
                  <span>Pooled by {getContributorLabel(o)}</span>
                </div>

                {/* Description */}
                <p className="card-description">{o.description}</p>

                {/* Tags */}
                <div className="tag-row">
                  <span className="soft-tag">{o.category}</span>
                  <span className="soft-tag">{o.mode || 'Flexible'}</span>
                  {o.stipend && <span className="soft-tag">{o.stipend}</span>}
                  {urgency.level !== 'none' && (
                    <span
                      className="urgency-pill"
                      style={{
                        backgroundColor: urgency.bg,
                        color: urgency.color,
                        borderColor: urgency.borderColor
                      }}
                    >
                      <CalendarDays size={11} /> {urgency.badgeText}
                    </span>
                  )}
                </div>

                {/* Meta */}
                <div className="card-meta">
                  <span>
                    <MapPin size={14} />
                    {o.location || 'Location flexible'}
                  </span>
                  <span>
                    <CalendarDays size={14} />
                    {o.deadline ? new Date(o.deadline + 'T00:00:00Z').toLocaleDateString() : 'Flexible'}
                  </span>
                </div>

                {/* Action Bar */}
                <div className="comm-card-actions">
                  <button
                    className={`comm-track-btn ${isTracked ? 'tracked' : ''}`}
                    onClick={() => void handleTrackApplication(o)}
                    disabled={trackingLoadingId === o.id || isTracked}
                    aria-label={`Track application for ${o.title}`}
                  >
                    {isTracked ? (
                      <>
                        <Check size={13} /> Tracked
                      </>
                    ) : (
                      <>
                        <BriefcaseBusiness size={13} /> Track Application
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    className="comm-track-btn"
                    style={
                      completedIds.has(o.id)
                        ? { background: '#DCFCE7', color: '#166534', borderColor: '#86EFAC' }
                        : { background: '#ECFDF5', color: '#047857', borderColor: '#A7F3D0' }
                    }
                    onClick={() => void handleMarkCompleted(o)}
                    disabled={completingLoadingId === o.id || completedIds.has(o.id)}
                    aria-label={`Mark ${o.title} as completed`}
                  >
                    {completedIds.has(o.id) ? (
                      <>
                        <Check size={13} /> Completed
                      </>
                    ) : (
                      <>
                        <Check size={13} /> {completingLoadingId === o.id ? 'Saving…' : 'Mark Completed'}
                      </>
                    )}
                  </button>

                  <button
                    className="comm-reminder-btn"
                    onClick={() => {
                      if (!user) {
                        setToastMessage('Please sign in to set a deadline reminder.');
                        setTimeout(() => setToastMessage(null), 4000);
                        return;
                      }
                      setReminderModalOpp(o);
                      setReminderError(null);
                      setReminderSuccess(null);
                    }}
                    aria-label={`Set reminder for ${o.title}`}
                  >
                    <Bell size={13} /> Set Reminder
                  </button>

                  <Link
                    href={`/opportunities/${encodeURIComponent(o.id)}#ai-fit-report`}
                    className="comm-fit-link"
                    title="View AI Fit Analysis"
                  >
                    <Sparkles size={13} /> Fit Report
                  </Link>
                </div>

                <div className="card-footer" style={{ marginTop: 8, paddingTop: 8 }}>
                  <a
                    href={toExternalUrl(o.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-link"
                  >
                    Official link <ArrowUpRight size={14} />
                  </a>
                  <Link href={`/opportunities/${encodeURIComponent(o.id)}`} className="text-link">
                    Full details <ArrowUpRight size={14} />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Submission Modal */}
      <SubmitOpportunityModal
        isOpen={isSubmitModalOpen}
        onClose={() => setIsSubmitModalOpen(false)}
        currentUser={user}
        onSubmitted={newOpp => {
          if (newOpp) {
            setOpportunities(prev => [
              newOpp,
              ...prev.filter(item => item.id !== newOpp.id && item.url !== newOpp.url),
            ]);
            showToast(`"${newOpp.title}" has been published to the community pool!`);
          }
          void loadMySubmissions();
        }}
      />

      {/* Reminder Configuration Modal */}
      {reminderModalOpp && (
        <div className="modal-backdrop" onClick={() => setReminderModalOpp(null)}>
          <div className="modal-card" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="community-reminder-modal-title">
            <div className="modal-head">
              <div className="modal-title-wrap">
                <div className="modal-icon-badge" aria-hidden="true">
                  <Bell size={18} />
                </div>
                <div>
                  <span className="eyebrow">SMART DEADLINE REMINDER</span>
                  <h2 id="community-reminder-modal-title">Set Opportunity Reminder</h2>
                </div>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setReminderModalOpp(null)} aria-label="Close modal">
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveReminder} className="modal-form">
              <div className="reminder-opp-banner">
                <b>{reminderModalOpp.title}</b>
                <span>{reminderModalOpp.organization}</span>
                <small>
                  Deadline: {reminderModalOpp.deadline ? new Date(reminderModalOpp.deadline + 'T00:00:00Z').toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' }) : 'No fixed deadline'}
                </small>
              </div>

              {reminderSuccess && (
                <div className="auth-alert auth-alert-success">
                  <CheckCircle2 size={16} />
                  <span>{reminderSuccess}</span>
                </div>
              )}

              {reminderError && (
                <div className="fit-error-alert">
                  <AlertTriangle size={16} />
                  <span>{reminderError}</span>
                </div>
              )}

              <div className="form-field">
                <label>
                  <span>Select Notification Schedule</span>
                </label>
                <div className="reminder-options-grid">
                  <label className={`reminder-radio ${reminderType === '7_days' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="reminder_type"
                      value="7_days"
                      checked={reminderType === '7_days'}
                      onChange={() => setReminderType('7_days')}
                    />
                    <div>
                      <b>7 Days Before</b>
                      <small>Early heads-up to prepare documents</small>
                    </div>
                  </label>

                  <label className={`reminder-radio ${reminderType === '3_days' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="reminder_type"
                      value="3_days"
                      checked={reminderType === '3_days'}
                      onChange={() => setReminderType('3_days')}
                    />
                    <div>
                      <b>3 Days Before</b>
                      <small>Recommended: Final review & review checks</small>
                    </div>
                  </label>

                  <label className={`reminder-radio ${reminderType === '1_day' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="reminder_type"
                      value="1_day"
                      checked={reminderType === '1_day'}
                      onChange={() => setReminderType('1_day')}
                    />
                    <div>
                      <b>1 Day Before</b>
                      <small>Urgent reminder for tomorrow&apos;s cutoff</small>
                    </div>
                  </label>

                  <label className={`reminder-radio ${reminderType === 'deadline_day' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="reminder_type"
                      value="deadline_day"
                      checked={reminderType === 'deadline_day'}
                      onChange={() => setReminderType('deadline_day')}
                    />
                    <div>
                      <b>Deadline Morning</b>
                      <small>Alert at 09:00 AM on deadline day</small>
                    </div>
                  </label>

                  <label className={`reminder-radio ${reminderType === 'custom' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="reminder_type"
                      value="custom"
                      checked={reminderType === 'custom'}
                      onChange={() => setReminderType('custom')}
                    />
                    <div>
                      <b>Custom Date</b>
                      <small>Select an exact alert date</small>
                    </div>
                  </label>
                </div>
              </div>

              {reminderType === 'custom' && (
                <div className="form-field">
                  <label>Custom Alert Date</label>
                  <input
                    type="date"
                    required
                    value={customDate}
                    onChange={e => setCustomDate(e.target.value)}
                  />
                </div>
              )}

              <div className="modal-footer">
                <button
                  type="button"
                  className="button button-light"
                  onClick={() => setReminderModalOpp(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={reminderSubmitting}
                >
                  <Bell size={15} />
                  {reminderSubmitting ? 'Scheduling...' : 'Save Reminder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
