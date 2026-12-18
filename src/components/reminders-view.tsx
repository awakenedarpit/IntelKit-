'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { dedupeByOpportunityId, dedupeOpportunities, normalizeDeadlineIso, safeReadJson, toExternalUrl } from '@/lib/safe-fetch';
import {
  Bell,
  BellRing,
  Calendar,
  CalendarDays,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  ExternalLink,
  Search,
  RefreshCw,
  Sparkles,
  X,
  Check,
} from 'lucide-react';
import type { Opportunity } from '@/lib/types';
import {
  type OpportunityReminder,
  type ReminderType,
  type UrgencyInfo,
  getUrgencyInfo,
  calculateReminderDate,
  formatFriendlyDate,
} from '@/lib/tracker-reminders';
import { createClient } from '@/lib/supabase/client';

interface ReminderWithOpportunity extends OpportunityReminder {
  opportunity: Opportunity;
}

const REMINDER_PRESETS: { type: ReminderType; label: string; offsetLabel: string }[] = [
  { type: '7_days', label: '7 days before', offsetLabel: '1 week prior to deadline' },
  { type: '3_days', label: '3 days before', offsetLabel: 'Prepare final submission' },
  { type: '1_day', label: '1 day before', offsetLabel: '24 hours notice for last checks' },
  { type: 'deadline_day', label: 'Deadline day', offsetLabel: 'Morning of the deadline' },
  { type: 'custom', label: 'Custom date', offsetLabel: 'Pick a specific alert date & time' },
];

export default function RemindersView() {
  const [reminders, setReminders] = useState<ReminderWithOpportunity[]>([]);
  const [trackedOpps, setTrackedOpps] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSection, setFilterSection] = useState<'all' | 'overdue' | 'today' | 'week' | 'upcoming' | 'completed'>('all');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedOppId, setSelectedOppId] = useState('');
  const [reminderType, setReminderType] = useState<ReminderType>('3_days');
  const [customDateTime, setCustomDateTime] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [savingReminder, setSavingReminder] = useState(false);

  // Load reminders and tracked opportunities
  async function loadData() {
    try {
      setLoading(true);
      setErrorMsg('');
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      // Collect available opportunities from DB
      const oppsMap = new Map<string, Opportunity>();

      if (user) {
        // Fetch saved, tracked, opportunities, and reminders in parallel (no waterfall)
        const [savedRes, appsRes, oppsRes, apiRes] = await Promise.all([
          supabase.from('saved_opportunities').select('opportunity_id, opportunity').eq('user_id', user.id),
          supabase.from('user_applications').select('opportunity_id, opportunity').eq('user_id', user.id),
          supabase.from('opportunities').select('*').limit(100),
          fetch('/api/reminders').catch(() => null),
        ]);

        if (oppsRes.data) {
          oppsRes.data.forEach((o: Opportunity) => oppsMap.set(o.id, o));
        }
        if (savedRes.data) {
          savedRes.data.forEach((r: { opportunity_id: string; opportunity: Opportunity }) => {
            if (r.opportunity) oppsMap.set(r.opportunity_id, r.opportunity);
          });
        }
        if (appsRes?.data) {
          appsRes.data.forEach((r: { opportunity_id: string; opportunity?: Opportunity }) => {
            if (r.opportunity) oppsMap.set(r.opportunity_id, r.opportunity);
          });
        }

        let loadedReminders: ReminderWithOpportunity[] = [];
        let apiLoaded = false;

        if (apiRes && apiRes.ok) {
          const json = await safeReadJson<{ reminders?: OpportunityReminder[]; data?: OpportunityReminder[] }>(apiRes);
          if (json) {
            const items = (json.reminders || json.data || []) as OpportunityReminder[];
            loadedReminders = items.map(item => {
              const opp = item.opportunity || oppsMap.get(item.opportunity_id) || {
                id: item.opportunity_id,
                title: 'Tracked Opportunity',
                organization: 'External Organization',
                category: 'General',
                type: 'Opportunity',
                location: 'Remote',
                mode: 'Online',
                deadline: null,
                url: '#',
                description: '',
                eligibility: [],
                skills: [],
                source: 'Workspace',
              };
              return { ...item, opportunity: opp };
            });
            apiLoaded = true;
          }
        }

        // Fallback to Supabase directly only if API route failed
        if (!apiLoaded) {
          const { data: dbReminders, error: remErr } = await supabase
            .from('opportunity_reminders')
            .select('*')
            .eq('user_id', user.id)
            .order('reminder_datetime', { ascending: true });

          if (!remErr && dbReminders) {
            loadedReminders = dbReminders.map((item: OpportunityReminder) => {
              const opp = oppsMap.get(item.opportunity_id) || {
                id: item.opportunity_id,
                title: 'Tracked Opportunity',
                organization: 'External Organization',
                category: 'General',
                type: 'Opportunity',
                location: 'Remote',
                mode: 'Online',
                deadline: null,
                url: '#',
                description: '',
                eligibility: [],
                skills: [],
                source: 'Workspace',
              };
              return { ...item, opportunity: opp };
            });
          }
        }

        // Render fetched reminders immediately before any background auto-sync
        const uniqueLoaded = dedupeByOpportunityId(loadedReminders);
        setReminders(uniqueLoaded);
        setTrackedOpps(dedupeOpportunities(Array.from(oppsMap.values())));
        setLoading(false);

        // Non-blocking batched auto-sync for tracked/saved opportunities with deadlines
        const userTrackedOrSavedIds = new Set<string>([
          ...((savedRes?.data || []).map((r: { opportunity_id: string }) => r.opportunity_id)),
          ...((appsRes?.data || []).map((r: { opportunity_id: string }) => r.opportunity_id)),
        ]);
        const existingOppIds = new Set(uniqueLoaded.map(r => r.opportunity_id));
        const missingOpps = Array.from(userTrackedOrSavedIds)
          .map(id => oppsMap.get(id))
          .filter((opp): opp is Opportunity => Boolean(opp?.deadline && !existingOppIds.has(opp.id)));

        if (missingOpps.length > 0) {
          const nowIso = new Date().toISOString();
          const batchPayloads = missingOpps
            .map(opp => {
              const remDate = calculateReminderDate(opp.deadline!, '3_days');
              if (!remDate) return null;
              return {
                user_id: user.id,
                opportunity_id: opp.id,
                reminder_type: '3_days' as const,
                reminder_datetime: remDate,
                is_enabled: true,
                delivery_status: 'scheduled' as const,
                updated_at: nowIso,
              };
            })
            .filter((row): row is NonNullable<typeof row> => row !== null);

          if (batchPayloads.length > 0) {
            void supabase
              .from('opportunity_reminders')
              .insert(batchPayloads)
              .select()
              .then(({ data: insertedRows }) => {
                if (Array.isArray(insertedRows) && insertedRows.length > 0) {
                  const synced: ReminderWithOpportunity[] = [];
                  for (const row of insertedRows) {
                    const opp = oppsMap.get(String(row.opportunity_id));
                    if (opp) {
                      synced.push({ ...(row as OpportunityReminder), opportunity: opp });
                    }
                  }
                  setReminders(prev => dedupeByOpportunityId([...prev, ...synced]));
                }
              });
          }
        }
        return;
      } else {
        setReminders([]);
      }

      setTrackedOpps(Array.from(oppsMap.values()));
    } catch (err) {
      console.error(err);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load reminders');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [modalOpen]);

  // Show temporary success feedback
  function notify(msg: string) {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 4000);
  }

  // Toggle reminder enabled status
  async function toggleReminder(reminder: ReminderWithOpportunity) {
    const updatedStatus = !reminder.is_enabled;
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (user) {
        // Try API
        let apiDone = false;
        try {
          const res = await fetch('/api/reminders', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: reminder.id, is_enabled: updatedStatus }),
          });
          if (res.ok) apiDone = true;
        } catch {
          apiDone = false;
        }

        if (!apiDone) {
          await supabase
            .from('opportunity_reminders')
            .update({ is_enabled: updatedStatus, updated_at: new Date().toISOString() })
            .eq('id', reminder.id);
        }
      }

      setReminders(prev =>
        prev.map(r => (r.id === reminder.id ? { ...r, is_enabled: updatedStatus } : r))
      );
      notify(updatedStatus ? 'Reminder enabled' : 'Reminder paused');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not toggle reminder');
    }
  }

  // Delete a reminder
  async function deleteReminder(id: string) {
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (user) {
        let apiDone = false;
        try {
          const res = await fetch(`/api/reminders?id=${id}`, { method: 'DELETE' });
          if (res.ok) apiDone = true;
        } catch {
          apiDone = false;
        }

        if (!apiDone) {
          await supabase.from('opportunity_reminders').delete().eq('id', id);
        }
      }

      setReminders(prev => prev.filter(r => r.id !== id));
      notify('Reminder deleted');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete reminder');
    }
  }

  // Create or update a reminder from modal
  async function saveReminder() {
    if (!selectedOppId) {
      setErrorMsg('Please select an opportunity.');
      return;
    }
    const opp = trackedOpps.find(o => o.id === selectedOppId);
    if (!opp) return;

    let targetDatetime = '';
    if (reminderType === 'custom') {
      if (!customDateTime) {
        setErrorMsg('Please choose a custom reminder date and time.');
        return;
      }
      targetDatetime = new Date(customDateTime).toISOString();
    } else {
      if (!opp.deadline) {
        setErrorMsg('This opportunity has no fixed deadline. Please select Custom Date.');
        return;
      }
      const calculated = calculateReminderDate(opp.deadline, reminderType);
      if (!calculated) {
        setErrorMsg('Unable to calculate reminder date from deadline.');
        return;
      }
      targetDatetime = calculated;
    }

    try {
      setSavingReminder(true);
      setErrorMsg('');
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      const newRecord = {
        opportunity_id: opp.id,
        reminder_datetime: targetDatetime,
        reminder_type: reminderType,
        is_enabled: reminderEnabled,
        delivery_status: 'scheduled' as const,
      };

      if (user) {
        let apiDone = false;
        try {
          const res = await fetch('/api/reminders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newRecord),
          });
          if (res.ok) {
            const data = await safeReadJson<{ reminder?: OpportunityReminder; data?: OpportunityReminder }>(res);
            const savedItem = (data?.reminder || data?.data || { ...newRecord, id: `rem-${Date.now()}` }) as OpportunityReminder;
            setReminders(prev => dedupeByOpportunityId([{ ...savedItem, opportunity: opp }, ...prev.filter(r => r.opportunity_id !== opp.id)]));
            apiDone = true;
          }
        } catch {
          apiDone = false;
        }

        if (!apiDone) {
          const { data: existingRow } = await supabase
            .from('opportunity_reminders')
            .select('id')
            .eq('user_id', user.id)
            .eq('opportunity_id', opp.id)
            .limit(1)
            .maybeSingle();

          const payload = {
            ...newRecord,
            user_id: user.id,
            updated_at: new Date().toISOString(),
          };

          const { data, error } = existingRow?.id
            ? await supabase
                .from('opportunity_reminders')
                .update(payload)
                .eq('id', existingRow.id)
                .select()
                .single()
            : await supabase
                .from('opportunity_reminders')
                .insert(payload)
                .select()
                .single();

          if (error) throw error;
          if (data) {
            setReminders(prev =>
              dedupeByOpportunityId([
                { ...(data as OpportunityReminder), opportunity: opp },
                ...prev.filter(r => r.id !== data.id && r.opportunity_id !== opp.id),
              ])
            );
          }
        }
      } else {
        // Local state for demo
        const localItem: ReminderWithOpportunity = {
          id: `local-rem-${Date.now()}`,
          user_id: 'guest',
          ...newRecord,
          created_at: new Date().toISOString(),
          opportunity: opp,
        };
        setReminders(prev => [localItem, ...prev]);
      }

      setModalOpen(false);
      notify(`Smart reminder set for ${opp.title}`);
    } catch (err) {
      console.error(err);
      setErrorMsg(err instanceof Error ? err.message : 'Could not save reminder');
    } finally {
      setSavingReminder(false);
    }
  }

  // Quick 1-click preset generator for all tracked opps with deadlines
  async function generateDefaultReminders() {
    if (loading) return;
    const oppsWithDeadlines = trackedOpps.filter(o => o.deadline);
    if (oppsWithDeadlines.length === 0) {
      setErrorMsg('No opportunities with deadlines found. Save or track opportunities first.');
      return;
    }

    try {
      setLoading(true);
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      const existingOppIds = new Set(reminders.map(r => r.opportunity_id));
      const nowIso = new Date().toISOString();
      const batchPayloads = oppsWithDeadlines
        .filter(opp => opp.deadline && !existingOppIds.has(opp.id))
        .map(opp => {
          const remDate = calculateReminderDate(opp.deadline!, '3_days');
          if (!remDate) return null;
          return {
            opp,
            row: {
              user_id: user?.id || 'guest',
              opportunity_id: opp.id,
              reminder_datetime: remDate,
              reminder_type: '3_days' as const,
              is_enabled: true,
              delivery_status: 'scheduled' as const,
              updated_at: nowIso,
            },
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      const created: ReminderWithOpportunity[] = [];
      if (batchPayloads.length > 0) {
        if (user) {
          const { data: existingDbRows } = await supabase
            .from('opportunity_reminders')
            .select('opportunity_id')
            .eq('user_id', user.id);
          const dbOppIds = new Set((existingDbRows || []).map(r => String(r.opportunity_id)));
          const toInsert = batchPayloads.filter(b => !dbOppIds.has(b.row.opportunity_id));

          if (toInsert.length > 0) {
            const { data: insertedRows, error: batchErr } = await supabase
              .from('opportunity_reminders')
              .insert(toInsert.map(b => b.row))
              .select();
            if (batchErr) throw batchErr;
            for (const row of insertedRows || []) {
              const matched = toInsert.find(b => b.row.opportunity_id === row.opportunity_id);
              if (matched) {
                created.push({ ...(row as OpportunityReminder), opportunity: matched.opp });
              }
            }
          }
        } else {
          for (const b of batchPayloads) {
            created.push({
              ...b.row,
              id: crypto.randomUUID(),
              created_at: nowIso,
              opportunity: b.opp,
            });
          }
        }
      }

      if (created.length > 0) {
        setReminders(prev => dedupeByOpportunityId([...created, ...prev]));
        notify(`Created ${created.length} smart deadline reminders`);
      } else {
        notify('All tracked opportunities already have reminders!');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Failed to generate reminders';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }

  // Categorize reminders by deadline urgency
  const categorized = useMemo(() => {
    const overdue: ReminderWithOpportunity[] = [];
    const today: ReminderWithOpportunity[] = [];
    const thisWeek: ReminderWithOpportunity[] = [];
    const upcoming: ReminderWithOpportunity[] = [];
    const completed: ReminderWithOpportunity[] = [];

    const query = searchQuery.trim().toLowerCase();

    reminders.forEach(r => {
      // Filter by search query
      if (query) {
        const title = r.opportunity?.title?.toLowerCase() || '';
        const org = r.opportunity?.organization?.toLowerCase() || '';
        const cat = r.opportunity?.category?.toLowerCase() || '';
        if (!title.includes(query) && !org.includes(query) && !cat.includes(query)) {
          return;
        }
      }

      if (r.delivery_status === 'sent' || r.delivery_status === 'dismissed' || !r.is_enabled) {
        completed.push(r);
        return;
      }

      const urgency = getUrgencyInfo(r.opportunity?.deadline);
      if (urgency.daysLeft !== null && urgency.daysLeft < 0) {
        overdue.push(r);
      } else if (urgency.daysLeft === 0) {
        today.push(r);
      } else if (urgency.daysLeft !== null && urgency.daysLeft <= 7) {
        thisWeek.push(r);
      } else {
        upcoming.push(r);
      }
    });

    const sortByDeadline = (a: ReminderWithOpportunity, b: ReminderWithOpportunity) => {
      const da = normalizeDeadlineIso(a.opportunity?.deadline) || a.reminder_datetime || '9999-12-31T23:59:59.999Z';
      const db = normalizeDeadlineIso(b.opportunity?.deadline) || b.reminder_datetime || '9999-12-31T23:59:59.999Z';
      return da.localeCompare(db);
    };

    overdue.sort(sortByDeadline);
    today.sort(sortByDeadline);
    thisWeek.sort(sortByDeadline);
    upcoming.sort(sortByDeadline);
    completed.sort(sortByDeadline);

    return { overdue, today, thisWeek, upcoming, completed };
  }, [reminders, searchQuery]);

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto', paddingBottom: 60 }}>
      {/* Page Header */}
      <div className="page-heading" style={{ marginBottom: 20 }}>
        <div>
          <div className="eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Clock size={12} style={{ color: '#20BF7A' }} />
            DEADLINE INTELLIGENCE & NOTIFICATIONS
          </div>
          <h1>Smart Reminders</h1>
          <p style={{ maxWidth: 650 }}>
            Never miss an application deadline. Automated alerts trigger at 7 days, 3 days, 1 day, and on deadline day with color-coded urgency tracking.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            className="button button-secondary"
            onClick={() => void generateDefaultReminders()}
            title="Auto-create 3-day reminders for all tracked opportunities"
          >
            <Sparkles size={15} style={{ color: '#20BF7A' }} />
            Sync All Deadlines
          </button>
          <button
            className="button button-primary"
            onClick={() => {
              setSelectedOppId(trackedOpps[0]?.id || '');
              setModalOpen(true);
            }}
          >
            <Plus size={16} />
            Set New Reminder
          </button>
        </div>
      </div>

      {/* Banner / Feedback Messages */}
      {successMsg && (
        <div
          role="status"
          style={{
            background: '#EAF7F1',
            border: '1px solid #A7F3D0',
            color: '#063D2E',
            padding: '12px 16px',
            borderRadius: 10,
            marginBottom: 20,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontWeight: 600,
            fontSize: 12,
          }}
        >
          <CheckCircle2 size={17} style={{ color: '#20BF7A' }} />
          {successMsg}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          style={{
            background: '#FEE2E2',
            border: '1px solid #FCA5A5',
            color: '#991B1B',
            padding: '12px 16px',
            borderRadius: 10,
            marginBottom: 20,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 12,
          }}
        >
          <AlertTriangle size={17} />
          {errorMsg}
          <button
            onClick={() => setErrorMsg('')}
            style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: '#991B1B' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Metric Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 14,
          marginBottom: 24,
        }}
      >
        {/* Overdue Card */}
        <div
          role="button"
          tabIndex={0}
          aria-pressed={filterSection === 'overdue'}
          onClick={() => setFilterSection(filterSection === 'overdue' ? 'all' : 'overdue')}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setFilterSection(filterSection === 'overdue' ? 'all' : 'overdue');
            }
          }}
          style={{
            background: '#fff',
            border: filterSection === 'overdue' ? '2px solid #EF4444' : '1px solid #E1E8E4',
            borderRadius: 12,
            padding: '16px 18px',
            cursor: 'pointer',
            boxShadow: 'var(--shadow)',
            transition: 'transform 0.15s, border-color 0.15s',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#991B1B', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#EF4444' }} />
              OVERDUE
            </span>
            <AlertTriangle size={16} style={{ color: '#EF4444' }} aria-hidden="true" />
          </div>
          <b style={{ fontSize: 26, fontFamily: 'Manrope, sans-serif', color: '#11221C', display: 'block', marginTop: 8 }}>
            {categorized.overdue.length}
          </b>
          <span style={{ fontSize: 10, color: '#52665E' }}>Deadline has passed</span>
        </div>

        {/* Today's Card */}
        <div
          role="button"
          tabIndex={0}
          aria-pressed={filterSection === 'today'}
          onClick={() => setFilterSection(filterSection === 'today' ? 'all' : 'today')}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setFilterSection(filterSection === 'today' ? 'all' : 'today');
            }
          }}
          style={{
            background: '#fff',
            border: filterSection === 'today' ? '2px solid #EA580C' : '1px solid #E1E8E4',
            borderRadius: 12,
            padding: '16px 18px',
            cursor: 'pointer',
            boxShadow: 'var(--shadow)',
            transition: 'transform 0.15s',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#C2410C', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#EA580C' }} />
              TODAY
            </span>
            <BellRing size={16} style={{ color: '#EA580C' }} aria-hidden="true" />
          </div>
          <b style={{ fontSize: 26, fontFamily: 'Manrope, sans-serif', color: '#11221C', display: 'block', marginTop: 8 }}>
            {categorized.today.length}
          </b>
          <span style={{ fontSize: 10, color: '#52665E' }}>Expiring within 24 hours</span>
        </div>

        {/* This Week Card */}
        <div
          role="button"
          tabIndex={0}
          aria-pressed={filterSection === 'week'}
          onClick={() => setFilterSection(filterSection === 'week' ? 'all' : 'week')}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setFilterSection(filterSection === 'week' ? 'all' : 'week');
            }
          }}
          style={{
            background: '#fff',
            border: filterSection === 'week' ? '2px solid #D97706' : '1px solid #E1E8E4',
            borderRadius: 12,
            padding: '16px 18px',
            cursor: 'pointer',
            boxShadow: 'var(--shadow)',
            transition: 'transform 0.15s',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#B45309', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#F59E0B' }} />
              THIS WEEK
            </span>
            <Clock size={16} style={{ color: '#D97706' }} aria-hidden="true" />
          </div>
          <b style={{ fontSize: 26, fontFamily: 'Manrope, sans-serif', color: '#11221C', display: 'block', marginTop: 8 }}>
            {categorized.thisWeek.length}
          </b>
          <span style={{ fontSize: 10, color: '#52665E' }}>3 to 7 days remaining</span>
        </div>

        {/* Upcoming Card */}
        <div
          role="button"
          tabIndex={0}
          aria-pressed={filterSection === 'upcoming'}
          onClick={() => setFilterSection(filterSection === 'upcoming' ? 'all' : 'upcoming')}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setFilterSection(filterSection === 'upcoming' ? 'all' : 'upcoming');
            }
          }}
          style={{
            background: '#fff',
            border: filterSection === 'upcoming' ? '2px solid #10B981' : '1px solid #E1E8E4',
            borderRadius: 12,
            padding: '16px 18px',
            cursor: 'pointer',
            boxShadow: 'var(--shadow)',
            transition: 'transform 0.15s',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#047857', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981' }} />
              UPCOMING
            </span>
            <CalendarDays size={16} style={{ color: '#0E7A4D' }} aria-hidden="true" />
          </div>
          <b style={{ fontSize: 26, fontFamily: 'Manrope, sans-serif', color: '#11221C', display: 'block', marginTop: 8 }}>
            {categorized.upcoming.length}
          </b>
          <span style={{ fontSize: 10, color: '#52665E' }}>More than 7 days left</span>
        </div>

        {/* Completed / Paused */}
        <div
          role="button"
          tabIndex={0}
          aria-pressed={filterSection === 'completed'}
          onClick={() => setFilterSection(filterSection === 'completed' ? 'all' : 'completed')}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setFilterSection(filterSection === 'completed' ? 'all' : 'completed');
            }
          }}
          style={{
            background: '#fff',
            border: filterSection === 'completed' ? '2px solid #6B7280' : '1px solid #E1E8E4',
            borderRadius: 12,
            padding: '16px 18px',
            cursor: 'pointer',
            boxShadow: 'var(--shadow)',
            transition: 'transform 0.15s',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#4B5563', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#9CA3AF' }} />
              COMPLETED
            </span>
            <CheckCircle2 size={16} style={{ color: '#6B7280' }} aria-hidden="true" />
          </div>
          <b style={{ fontSize: 26, fontFamily: 'Manrope, sans-serif', color: '#11221C', display: 'block', marginTop: 8 }}>
            {categorized.completed.length}
          </b>
          <span style={{ fontSize: 10, color: '#52665E' }}>Past or paused alerts</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="search-toolbar" style={{ marginBottom: 20 }}>
        <div className="search-box">
          <Search size={16} />
          <input
            type="text"
            placeholder="Search reminders by opportunity, organization, or tag…"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#52665E' }}
aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div
            style={{
              display: 'inline-flex',
              background: '#fff',
              border: '1px solid #E1E8E4',
              borderRadius: 10,
              padding: 3,
            }}
          >
            {(
              [
                { id: 'all', label: `All (${reminders.length})` },
                { id: 'overdue', label: `Overdue (${categorized.overdue.length})` },
                { id: 'today', label: `Today (${categorized.today.length})` },
                { id: 'week', label: `This Week (${categorized.thisWeek.length})` },
                { id: 'upcoming', label: `Upcoming (${categorized.upcoming.length})` },
                { id: 'completed', label: `Completed (${categorized.completed.length})` },
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                onClick={() => setFilterSection(tab.id)}
                style={{
                  border: 'none',
                  background: filterSection === tab.id ? '#063D2E' : 'transparent',
                  color: filterSection === tab.id ? '#fff' : '#5E736A',
                  padding: '7px 12px',
                  borderRadius: 7,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => void loadData()}
            className="icon-button"
            title="Refresh reminders"
            style={{ width: 38, height: 38, background: '#fff', border: '1px solid #E1E8E4', borderRadius: 9 }}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="empty-state">
          <p>Loading deadline reminders…</p>
        </div>
      ) : reminders.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Bell size={24} />
          </div>
          <h3>No Reminders Configured</h3>
          <p>Set deadline alerts for your opportunities so you never miss an application window.</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button className="button button-primary" onClick={() => setModalOpen(true)}>
              <Plus size={16} /> Set First Reminder
            </button>
            <button className="button button-secondary" onClick={() => void generateDefaultReminders()}>
              <Sparkles size={16} /> Auto-Sync from Tracked
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 28 }}>
          {/* Section: Overdue */}
          {(filterSection === 'all' || filterSection === 'overdue') && categorized.overdue.length > 0 && (
            <section>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 12,
                  color: '#991B1B',
                  fontWeight: 700,
                  fontSize: 13,
                }}
              >
                <AlertTriangle size={18} />
                <span>OVERDUE DEADLINES ({categorized.overdue.length})</span>
              </div>
              <div style={{ display: 'grid', gap: 10 }}>
                {categorized.overdue.map(item => (
                  <ReminderCard
                    key={item.id}
                    reminder={item}
                    onToggle={() => void toggleReminder(item)}
                    onDelete={() => void deleteReminder(item.id)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Section: Today */}
          {(filterSection === 'all' || filterSection === 'today') && categorized.today.length > 0 && (
            <section>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 12,
                  color: '#C2410C',
                  fontWeight: 700,
                  fontSize: 13,
                }}
              >
                <BellRing size={18} />
                <span>EXPIRING TODAY ({categorized.today.length})</span>
              </div>
              <div style={{ display: 'grid', gap: 10 }}>
                {categorized.today.map(item => (
                  <ReminderCard
                    key={item.id}
                    reminder={item}
                    onToggle={() => void toggleReminder(item)}
                    onDelete={() => void deleteReminder(item.id)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Section: This Week (3-7 days) */}
          {(filterSection === 'all' || filterSection === 'week') && categorized.thisWeek.length > 0 && (
            <section>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 12,
                  color: '#B45309',
                  fontWeight: 700,
                  fontSize: 13,
                }}
              >
                <Clock size={18} />
                <span>THIS WEEK (3–7 DAYS) ({categorized.thisWeek.length})</span>
              </div>
              <div style={{ display: 'grid', gap: 10 }}>
                {categorized.thisWeek.map(item => (
                  <ReminderCard
                    key={item.id}
                    reminder={item}
                    onToggle={() => void toggleReminder(item)}
                    onDelete={() => void deleteReminder(item.id)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Section: Upcoming (> 7 days) */}
          {(filterSection === 'all' || filterSection === 'upcoming') && categorized.upcoming.length > 0 && (
            <section>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 12,
                  color: '#065F46',
                  fontWeight: 700,
                  fontSize: 13,
                }}
              >
                <CalendarDays size={18} />
                <span>UPCOMING (&gt; 7 DAYS) ({categorized.upcoming.length})</span>
              </div>
              <div style={{ display: 'grid', gap: 10 }}>
                {categorized.upcoming.map(item => (
                  <ReminderCard
                    key={item.id}
                    reminder={item}
                    onToggle={() => void toggleReminder(item)}
                    onDelete={() => void deleteReminder(item.id)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Section: Completed & Paused */}
          {(filterSection === 'all' || filterSection === 'completed') && categorized.completed.length > 0 && (
            <section>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 12,
                  color: '#4B5563',
                  fontWeight: 700,
                  fontSize: 13,
                }}
              >
                <CheckCircle2 size={18} />
                <span>COMPLETED OR PAUSED ({categorized.completed.length})</span>
              </div>
              <div style={{ display: 'grid', gap: 10, opacity: 0.85 }}>
                {categorized.completed.map(item => (
                  <ReminderCard
                    key={item.id}
                    reminder={item}
                    onToggle={() => void toggleReminder(item)}
                    onDelete={() => void deleteReminder(item.id)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Empty search result */}
          {categorized.overdue.length === 0 &&
            categorized.today.length === 0 &&
            categorized.thisWeek.length === 0 &&
            categorized.upcoming.length === 0 &&
            categorized.completed.length === 0 && (
              <div className="empty-state">
                <p>No reminders matching your search criteria.</p>
                <button className="button button-secondary" onClick={() => { setSearchQuery(''); setFilterSection('all'); }}>
                  Clear Filters
                </button>
              </div>
            )}
        </div>
      )}

      {/* Configure / Set Reminder Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(6, 61, 46, 0.45)',
            backdropFilter: 'blur(4px)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 100,
            padding: 20,
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 16,
              width: '100%',
              maxWidth: 540,
              boxShadow: '0 20px 50px rgba(6,61,46,0.2)',
              border: '1px solid #E1E8E4',
              overflow: 'hidden',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '20px 24px',
                borderBottom: '1px solid #E1E8E4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <span className="eyebrow">ALERT SETTINGS</span>
                <h3 style={{ margin: '4px 0 0', fontSize: 18, fontFamily: 'Manrope, sans-serif' }}>
                  Configure Smart Reminder
                </h3>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="icon-button"
                aria-label="Close modal"
                style={{ width: 32, height: 32, borderRadius: 8, background: '#F1F5F3' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Form */}
            <div style={{ padding: '22px 24px', display: 'grid', gap: 18 }}>
              {/* Opportunity Selector */}
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#11221C', marginBottom: 6 }}>
                  Select Opportunity
                </label>
                <select
                  value={selectedOppId}
                  onChange={e => setSelectedOppId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid #D5E0D9',
                    fontSize: 12,
                    background: '#F8FAF9',
                  }}
                >
                  {trackedOpps.map(opp => (
                    <option key={opp.id} value={opp.id}>
                      {opp.title} — {opp.organization} {opp.deadline ? `(Deadline: ${opp.deadline})` : '(No deadline)'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Reminder Timing Preset */}
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#11221C', marginBottom: 8 }}>
                  When should we remind you?
                </label>
                <div style={{ display: 'grid', gap: 8 }}>
                  {REMINDER_PRESETS.map(preset => (
                    <label
                      key={preset.type}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 14px',
                        borderRadius: 9,
                        border: reminderType === preset.type ? '2px solid #20BF7A' : '1px solid #E1E8E4',
                        background: reminderType === preset.type ? '#EAF7F1' : '#fff',
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <input
                          type="radio"
                          name="reminder_preset"
                          checked={reminderType === preset.type}
                          onChange={() => setReminderType(preset.type)}
                          style={{ accentColor: '#20BF7A' }}
                        />
                        <div>
                          <b style={{ fontSize: 12, color: '#11221C', display: 'block' }}>{preset.label}</b>
                          <small style={{ fontSize: 10, color: '#5E736A' }}>{preset.offsetLabel}</small>
                        </div>
                      </div>
                      {reminderType === preset.type && <Check size={16} style={{ color: '#063D2E' }} />}
                    </label>
                  ))}
                </div>
              </div>

              {/* Custom Date Picker if Custom selected */}
              {reminderType === 'custom' && (
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#11221C', marginBottom: 6 }}>
                    Custom Reminder Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    value={customDateTime}
                    onChange={e => setCustomDateTime(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid #D5E0D9',
                      fontSize: 12,
                    }}
                  />
                </div>
              )}

              {/* Enable / Disable toggle */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: 9,
                  background: '#F8FAF9',
                  border: '1px solid #E1E8E4',
                }}
              >
                <div>
                  <b style={{ fontSize: 12, color: '#11221C', display: 'block' }}>Active notification</b>
                  <small style={{ fontSize: 10, color: '#5E736A' }}>Receive in-app alerts when due</small>
                </div>
                <button
                  type="button"
                  onClick={() => setReminderEnabled(!reminderEnabled)}
                  style={{
                    width: 44,
                    height: 24,
                    borderRadius: 12,
                    background: reminderEnabled ? '#20BF7A' : '#D1D5DB',
                    position: 'relative',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'background 0.2s',
                  }}
                >
                  <span
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      background: '#fff',
                      position: 'absolute',
                      top: 3,
                      left: reminderEnabled ? 23 : 3,
                      transition: 'left 0.2s',
                    }}
                  />
                </button>
              </div>
            </div>

            {/* Modal Actions */}
            <div
              style={{
                padding: '16px 24px',
                background: '#F8FAF9',
                borderTop: '1px solid #E1E8E4',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
              }}
            >
              <button className="button button-light" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button
                className="button button-primary"
                onClick={() => void saveReminder()}
                disabled={savingReminder}
              >
                {savingReminder ? 'Saving…' : 'Save Reminder'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Individual Reminder Card Component
function ReminderCard({
  reminder,
  onToggle,
  onDelete,
}: {
  reminder: ReminderWithOpportunity;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const o = reminder.opportunity;
  const urgency: UrgencyInfo = getUrgencyInfo(o?.deadline);

  const reminderDateDisplay = formatFriendlyDate(reminder.reminder_datetime);
  const deadlineDisplay = formatFriendlyDate(o?.deadline);

  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #E1E8E4',
        borderLeft: `4px solid ${urgency.color}`,
        borderRadius: 12,
        padding: '16px 20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
        boxShadow: 'var(--shadow)',
        flexWrap: 'wrap',
      }}
    >
      {/* Left Info */}
      <div style={{ flex: '1 1 360px', minWidth: 260 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <span className="soft-tag" style={{ fontSize: 9, padding: '3px 7px' }}>
            {o?.category || 'Opportunity'}
          </span>
          <span style={{ fontSize: 10, color: '#52665E' }}>{o?.organization}</span>
        </div>

        <h4 style={{ margin: '0 0 6px', fontSize: 14, fontFamily: 'Manrope, sans-serif' }}>
          <Link
            href={`/opportunities/${encodeURIComponent(o?.id || '')}`}
            style={{ color: '#11221C', textDecoration: 'none' }}
          >
            {o?.title}
          </Link>
        </h4>

        {/* Timestamps and Schedule info */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', fontSize: 11, color: '#5E736A' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Calendar size={13} style={{ color: urgency.color }} />
            Deadline: <strong style={{ color: '#11221C' }}>{deadlineDisplay}</strong>
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Clock size={13} style={{ color: '#20BF7A' }} />
            Alert: <strong style={{ color: '#063D2E' }}>{reminderDateDisplay}</strong> (
            {reminder.reminder_type.replace('_', ' ')})
          </span>
        </div>
      </div>

      {/* Urgency Badge */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <span
          style={{
            background: urgency.bg,
            color: urgency.color,
            border: `1px solid ${urgency.borderColor}`,
            padding: '5px 10px',
            borderRadius: 7,
            fontSize: 11,
            fontWeight: 700,
            whiteSpace: 'nowrap',
          }}
        >
          {urgency.badgeText}
        </span>

        {/* Mark Completed / Reopen toggle button */}
        <button
          type="button"
          onClick={onToggle}
          title={reminder.is_enabled ? 'Mark opportunity as completed' : 'Reopen reminder'}
          style={{
            background: reminder.is_enabled ? '#ECFDF5' : '#DCFCE7',
            color: reminder.is_enabled ? '#047857' : '#166534',
            border: `1px solid ${reminder.is_enabled ? '#A7F3D0' : '#86EFAC'}`,
            borderRadius: 8,
            padding: '7px 11px',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 11,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {reminder.is_enabled ? <CheckCircle2 size={14} style={{ color: '#047857' }} /> : <CheckCircle2 size={14} style={{ color: '#166534' }} />}
          <span>{reminder.is_enabled ? 'Mark Completed' : 'Completed'}</span>
        </button>

        {/* Open official link */}
        {o?.url && (
          <a
            href={toExternalUrl(o.url)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open official opportunity"
            style={{
              width: 32,
              height: 32,
              display: 'grid',
              placeItems: 'center',
              borderRadius: 8,
              border: '1px solid #E1E8E4',
              color: '#5E736A',
              background: '#fff',
            }}
          >
            <ExternalLink size={14} />
          </a>
        )}

        {/* Delete reminder */}
        <button
          onClick={onDelete}
          aria-label="Delete reminder"
          title="Delete reminder"
          style={{
            width: 32,
            height: 32,
            display: 'grid',
            placeItems: 'center',
            borderRadius: 8,
            border: '1px solid #FCA5A5',
            color: '#B91C1C',
            background: '#FFF5F5',
            cursor: 'pointer',
          }}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
