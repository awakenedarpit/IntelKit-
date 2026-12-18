'use client';
import Link from 'next/link';
import { Bookmark, MapPin, CalendarDays, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Opportunity } from '@/lib/types';
import { formatDeadlineDisplay, getContributorLabel } from '@/lib/safe-fetch';
import { createClient } from '@/lib/supabase/client';
import { OpportunityCardActions } from './opportunity-card-actions';

export function OpportunityCard({
  opportunity: o,
  initialSaved = false,
  initialTracked = false,
  initialReminderSet = false,
  onTracked,
  onReminderSet,
}: {
  opportunity: Opportunity;
  initialSaved?: boolean;
  initialTracked?: boolean;
  initialReminderSet?: boolean;
  onTracked?: (opportunityId: string) => void;
  onReminderSet?: (opportunityId: string) => void;
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [tracked, setTracked] = useState(initialTracked);
  const [reminderSet, setReminderSet] = useState(initialReminderSet);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const deadline = formatDeadlineDisplay(o.deadline, 'short', 'Not specified');
  const contributorLabel = getContributorLabel(o.submitted_by_name, o.submitted_by, o.is_community);

  useEffect(() => {
    setTracked(initialTracked);
  }, [initialTracked]);

  useEffect(() => {
    setReminderSet(initialReminderSet);
  }, [initialReminderSet]);

  useEffect(() => {
    let active = true;
    async function checkSavedAndTracked() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const [savedRes, appRes, remRes] = await Promise.all([
          supabase.from('saved_opportunities').select('id').eq('user_id', user.id).eq('opportunity_id', o.id).maybeSingle(),
          initialTracked
            ? Promise.resolve({ data: { id: 'tracked' } })
            : supabase.from('user_applications').select('id').eq('user_id', user.id).eq('opportunity_id', o.id).maybeSingle(),
          initialReminderSet
            ? Promise.resolve({ data: { id: 'rem' } })
            : supabase.from('opportunity_reminders').select('id').eq('user_id', user.id).eq('opportunity_id', o.id).eq('is_enabled', true).limit(1).maybeSingle(),
        ]);
        if (active) {
          setSaved(Boolean(savedRes.data));
          if (appRes.data) setTracked(true);
          if (remRes.data) setReminderSet(true);
        }
      } catch { /* Keep the card usable if saved/tracked/reminder data is not configured yet. */ }
    }
    void checkSavedAndTracked();
    return () => { active = false; };
  }, [o.id, initialTracked, initialReminderSet]);

  async function toggleSaved() {
    if (busy) return;
    setBusy(true); setNotice('');
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) { setNotice('Please sign in to save opportunities.'); return; }
      if (saved) {
        const { error } = await supabase.from('saved_opportunities').delete().eq('user_id', user.id).eq('opportunity_id', o.id);
        if (error) throw error;
        setSaved(false);
      } else {
        const { error } = await supabase.from('saved_opportunities').upsert({ user_id: user.id, opportunity_id: o.id, opportunity: o }, { onConflict: 'user_id,opportunity_id' });
        if (error) throw error;
        setSaved(true);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update bookmark. Run the Supabase migration first.');
    } finally { setBusy(false); }
  }

  return <article className="opportunity-card">
    <div className="card-topline"><span className={`category-icon category-${o.category.toLowerCase().replace(/[^a-z]/g, '-').slice(0, 12)}`}>{o.category.toLowerCase().includes('hack') ? '⚡' : o.category.toLowerCase().includes('intern') ? '◈' : o.category.toLowerCase().includes('open') ? '⌘' : '✳'}</span><div className="card-heading"><div className="org-name">{o.organization}</div><h3><Link href={`/opportunities/${encodeURIComponent(o.id)}`}>{o.title}</Link></h3></div><button className={`bookmark-button ${saved ? 'bookmarked' : ''}`} aria-label={saved ? 'Remove bookmark' : 'Save opportunity'} aria-pressed={saved} disabled={busy} onClick={() => void toggleSaved()}><Bookmark size={17} fill={saved ? 'currentColor' : 'none'}/></button></div>
    <p className="card-description">{o.description}</p><div className="tag-row"><span className="soft-tag">{o.category}</span><span className="soft-tag">{o.mode || 'Flexible'}</span>{o.featured && <span className="match-tag"><Sparkles size={12}/> Featured</span>}</div>
    <div className="card-meta"><span><MapPin size={14}/>{o.location || 'Location flexible'}</span><span><CalendarDays size={14}/>{deadline}</span></div>
    {notice && <p className="error-note" role="status">{notice}</p>}
    <div className="card-footer" style={{ flexWrap: 'wrap', gap: 10 }}>
      <span className="source-label">{contributorLabel || o.source || 'Verified source'}</span>
      <OpportunityCardActions
        opportunity={o}
        tracked={tracked}
        reminderSet={reminderSet}
        onTracked={(id) => {
          setTracked(true);
          onTracked?.(id);
        }}
        onReminderSet={(id) => {
          setReminderSet(true);
          onReminderSet?.(id);
        }}
        onNotice={setNotice}
      />
    </div>
  </article>;
}
