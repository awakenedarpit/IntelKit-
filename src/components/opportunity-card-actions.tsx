'use client';

import Link from 'next/link';
import {
  ArrowUpRight,
  Bell,
  BellRing,
  BrainCircuit,
  BriefcaseBusiness,
  CheckCircle2,
  Clock,
  ExternalLink,
} from 'lucide-react';
import { useState } from 'react';
import type { Opportunity } from '@/lib/types';
import { formatDeadlineDisplay, safeReadJson, toExternalUrl } from '@/lib/safe-fetch';
import { computeUrgency } from '@/lib/reminders-calc';
import { createClient } from '@/lib/supabase/client';

export function OpportunityCardActions({
  opportunity: o,
  tracked,
  completed = false,
  reminderSet,
  onTracked,
  onCompleted,
  onReminderSet,
  onNotice,
}: {
  opportunity: Opportunity;
  tracked: boolean;
  completed?: boolean;
  reminderSet: boolean;
  onTracked?: (opportunityId: string) => void;
  onCompleted?: (opportunityId: string) => void;
  onReminderSet?: (opportunityId: string) => void;
  onNotice?: (message: string) => void;
}) {
  const [trackBusy, setTrackBusy] = useState(false);
  const [completeBusy, setCompleteBusy] = useState(false);
  const [reminderBusy, setReminderBusy] = useState(false);

  const deadline = formatDeadlineDisplay(o.deadline, 'short', 'Not specified');
  const externalUrl = toExternalUrl(o.url);
  const { daysRemaining } = computeUrgency(o.deadline);

  const deadlineBadge = (() => {
    if (!o.deadline || daysRemaining === null) {
      return { label: 'Rolling / Open', bg: '#F1F5F9', color: '#475569', border: '#CBD5E1' };
    }
    if (daysRemaining < 0) {
      return { label: 'Closed', bg: '#F3F4F6', color: '#6B7280', border: '#E5E7EB' };
    }
    if (daysRemaining === 0) {
      return { label: 'Due today', bg: '#FEE2E2', color: '#B91C1C', border: '#FCA5A5' };
    }
    if (daysRemaining <= 7) {
      return { label: `${daysRemaining}d left`, bg: '#FEE2E2', color: '#B91C1C', border: '#FCA5A5' };
    }
    if (daysRemaining <= 14) {
      return { label: `${daysRemaining}d left`, bg: '#FEF3C7', color: '#B45309', border: '#FCD34D' };
    }
    return { label: `${daysRemaining}d left`, bg: '#EAF7F1', color: '#065F46', border: '#A7F3D0' };
  })();

  async function handleTrackApplication() {
    if (trackBusy || tracked) return;
    setTrackBusy(true);
    onNotice?.('');
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) {
        onNotice?.('Please sign in to track applications.');
        return;
      }

      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunity_id: o.id,
          application_status: 'Interested',
          opportunity: o,
        }),
      });
      const data = await safeReadJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not track application. Please try again.');
      }
      onTracked?.(o.id);
    } catch (error) {
      onNotice?.(error instanceof Error ? error.message : 'Could not track application.');
    } finally {
      setTrackBusy(false);
    }
  }

  async function handleMarkCompleted() {
    if (completeBusy || completed) return;
    setCompleteBusy(true);
    onNotice?.('');
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) {
        onNotice?.('Please sign in to mark opportunities as completed.');
        return;
      }

      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunity_id: o.id,
          application_status: 'Applied',
          applied_at: new Date().toISOString(),
          opportunity: o,
        }),
      });
      const data = await safeReadJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not mark opportunity as completed.');
      }
      onTracked?.(o.id);
      onCompleted?.(o.id);
    } catch (error) {
      onNotice?.(error instanceof Error ? error.message : 'Could not mark opportunity as completed.');
    } finally {
      setCompleteBusy(false);
    }
  }

  async function handleSetReminder() {
    if (reminderBusy || reminderSet) return;
    setReminderBusy(true);
    onNotice?.('');
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) {
        onNotice?.('Please sign in to set deadline reminders.');
        return;
      }

      const reminderType =
        daysRemaining !== null && daysRemaining <= 1
          ? 'deadline_day'
          : daysRemaining !== null && daysRemaining <= 3
          ? '1_day'
          : '3_days';

      const res = await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunity_id: o.id,
          reminder_type: reminderType,
          is_enabled: true,
        }),
      });
      const data = await safeReadJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not set reminder. Please try again.');
      }
      onReminderSet?.(o.id);
    } catch (error) {
      onNotice?.(error instanceof Error ? error.message : 'Could not set reminder.');
    } finally {
      setReminderBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          padding: '4px 8px',
          borderRadius: 999,
          fontSize: 11,
          fontWeight: 600,
          background: deadlineBadge.bg,
          color: deadlineBadge.color,
          border: `1px solid ${deadlineBadge.border}`,
        }}
        title={o.deadline ? `Deadline: ${deadline}` : 'Rolling / No fixed deadline'}
      >
        <Clock size={11} /> {deadlineBadge.label}
      </span>

      {tracked ? (
        <Link
          href="/tracker"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '6px 10px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            textDecoration: 'none',
            background: '#DBEAFE',
            color: '#1E40AF',
            border: '1px solid #93C5FD',
          }}
        >
          <CheckCircle2 size={13} /> Tracked
        </Link>
      ) : (
        <button
          type="button"
          className="button"
          style={{
            padding: '6px 10px',
            fontSize: 12,
            gap: 5,
            background: '#EFF6FF',
            color: '#1D4ED8',
            border: '1px solid #BFDBFE',
          }}
          disabled={trackBusy}
          onClick={() => void handleTrackApplication()}
        >
          <BriefcaseBusiness size={13} /> {trackBusy ? 'Tracking…' : 'Track Application'}
        </button>
      )}

      {reminderSet ? (
        <Link
          href="/reminders"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '6px 10px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            textDecoration: 'none',
            background: '#FEF3C7',
            color: '#92400E',
            border: '1px solid #FCD34D',
          }}
        >
          <BellRing size={13} /> Reminder Set
        </Link>
      ) : (
        <button
          type="button"
          className="button"
          style={{
            padding: '6px 10px',
            fontSize: 12,
            gap: 5,
            background: '#FFFBEB',
            color: '#B45309',
            border: '1px solid #FDE68A',
          }}
          disabled={reminderBusy}
          onClick={() => void handleSetReminder()}
        >
          <Bell size={13} /> {reminderBusy ? 'Setting…' : 'Set Reminder'}
        </button>
      )}

      <Link
        href={`/opportunities/${encodeURIComponent(o.id)}#ai-fit-report`}
        className="button"
        style={{
          padding: '6px 10px',
          fontSize: 12,
          gap: 5,
          background: '#F5F3FF',
          color: '#6D28D9',
          border: '1px solid #DDD6FE',
          textDecoration: 'none',
        }}
      >
        <BrainCircuit size={13} /> Fit Report
      </Link>

      {completed ? (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '6px 10px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            background: '#DCFCE7',
            color: '#166534',
            border: '1px solid #86EFAC',
          }}
        >
          <CheckCircle2 size={13} /> Completed
        </span>
      ) : (
        <button
          type="button"
          className="button"
          style={{
            padding: '6px 10px',
            fontSize: 12,
            gap: 5,
            background: '#ECFDF5',
            color: '#047857',
            border: '1px solid #A7F3D0',
          }}
          disabled={completeBusy}
          onClick={() => void handleMarkCompleted()}
        >
          <CheckCircle2 size={13} /> {completeBusy ? 'Completing…' : 'Mark Completed'}
        </button>
      )}

      {externalUrl !== '#' && (
        <a
          href={externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-link"
        >
          Official site <ExternalLink size={14} />
        </a>
      )}

      <Link href={`/opportunities/${encodeURIComponent(o.id)}`} className="text-link">
        View details <ArrowUpRight size={15} />
      </Link>
    </div>
  );
}
