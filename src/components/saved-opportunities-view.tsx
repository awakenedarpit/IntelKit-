'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bookmark, CalendarDays, MapPin, Sparkles, Trash2 } from 'lucide-react';
import type { Opportunity } from '@/lib/types';
import { dedupeByOpportunityId, formatDeadlineDisplay, getContributorLabel } from '@/lib/safe-fetch';
import { createClient } from '@/lib/supabase/client';
import { OpportunityCardActions } from './opportunity-card-actions';

type SavedRow = { id: string; opportunity_id: string; opportunity: Opportunity; created_at: string };

export default function SavedOpportunitiesView() {
  const [items, setItems] = useState<SavedRow[]>([]);
  const [trackedIds, setTrackedIds] = useState<Set<string>>(new Set());
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [reminderIds, setReminderIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  async function load() {
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) {
        setItems([]);
        return;
      }

      const [savedRes, appsRes, remRes] = await Promise.all([
        supabase
          .from('saved_opportunities')
          .select('id,opportunity_id,opportunity,created_at')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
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

      if (savedRes.error) throw savedRes.error;
      setItems(dedupeByOpportunityId((savedRes.data || []) as SavedRow[]));

      if (appsRes.data) {
        const completedStatuses = new Set(['applied', 'under review', 'shortlisted', 'interview round', 'selected', 'rejected', 'withdrawn', 'completed']);
        setTrackedIds(new Set(appsRes.data.map((r) => String(r.opportunity_id))));
        setCompletedIds(new Set(appsRes.data.filter((r) => completedStatuses.has(String((r as { application_status?: string }).application_status || '').trim().toLowerCase())).map((r) => String(r.opportunity_id))));
      }
      if (remRes.data) {
        setReminderIds(new Set(remRes.data.map((r) => String(r.opportunity_id))));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load saved opportunities. Make sure the Supabase migration has been run.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function remove(row: SavedRow) {
    const supabase = createClient();
    const { error } = await supabase.from('saved_opportunities').delete().eq('id', row.id);
    if (error) { setMessage(error.message); return; }
    setItems(current => current.filter(item => item.id !== row.id));
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR SHORTLIST</div>
          <h1>Saved opportunities</h1>
          <p>Bookmarks are saved to your account and follow you across devices.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link href="/discover" className="button button-secondary">
            Browse Discover
          </Link>
          <span className="count-pill">{items.length} saved</span>
        </div>
      </div>

      {message && <p className="error-note" role="alert">{message}</p>}

      {loading ? (
        <div className="empty-state"><p>Loading your saved opportunities…</p></div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><Bookmark /></div>
          <h3>Your shortlist starts here</h3>
          <p>Save an opportunity from Discover and it will appear here.</p>
          <Link className="button button-primary" href="/discover">Discover opportunities</Link>
        </div>
      ) : (
        <div className="opportunity-grid">
          {items.map((row) => {
            const o = row.opportunity;
            const deadline = formatDeadlineDisplay(o.deadline, 'short', 'Not specified');
            const contributorLabel = getContributorLabel(o.submitted_by_name, o.submitted_by, o.is_community);
            return (
              <article className="opportunity-card" key={row.id}>
                <div className="card-topline">
                  <span className={`category-icon category-${(o.category || 'general').toLowerCase().replace(/[^a-z]/g, '-').slice(0, 12)}`}>
                    {(o.category || '').toLowerCase().includes('hack')
                      ? '⚡'
                      : (o.category || '').toLowerCase().includes('intern')
                      ? '◈'
                      : (o.category || '').toLowerCase().includes('open')
                      ? '⌘'
                      : '✳'}
                  </span>
                  <div className="card-heading">
                    <div className="org-name">{o.organization}</div>
                    <h3>
                      <Link href={`/opportunities/${encodeURIComponent(o.id)}`}>{o.title}</Link>
                    </h3>
                  </div>
                  <button
                    type="button"
                    className="bookmark-button bookmarked"
                    onClick={() => void remove(row)}
                    aria-label="Remove saved opportunity"
                    title="Remove from saved"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                <p className="card-description">{o.description}</p>

                <div className="tag-row">
                  <span className="soft-tag">{o.category}</span>
                  <span className="soft-tag">{o.mode || 'Flexible'}</span>
                  {o.featured && <span className="match-tag"><Sparkles size={12} /> Featured</span>}
                </div>

                <div className="card-meta">
                  <span><MapPin size={14} />{o.location || 'Location flexible'}</span>
                  <span><CalendarDays size={14} />{deadline}</span>
                </div>

                <div className="card-footer" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <span className="source-label">
                    {contributorLabel || `Saved ${new Date(row.created_at).toLocaleDateString()}`}
                  </span>
                  <OpportunityCardActions
                    opportunity={o}
                    tracked={trackedIds.has(o.id)}
                    completed={completedIds.has(o.id)}
                    reminderSet={reminderIds.has(o.id)}
                    onTracked={(id) => setTrackedIds((prev) => new Set(prev).add(id))}
                    onCompleted={(id) => {
                      setTrackedIds((prev) => new Set(prev).add(id));
                      setCompletedIds((prev) => new Set(prev).add(id));
                    }}
                    onReminderSet={(id) => setReminderIds((prev) => new Set(prev).add(id))}
                    onNotice={setMessage}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
