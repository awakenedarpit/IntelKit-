'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Bell, CheckCheck, ExternalLink, Sparkles } from 'lucide-react';
import { safeReadJson } from '@/lib/safe-fetch';
import type { NotificationItem } from '@/lib/types';

const READ_NOTIFS_STORAGE_KEY = 'intelkit_read_notifications_v1';

interface FeedNotification extends NotificationItem {
  type?: 'new_opportunity' | 'deadline_reminder';
  href?: string;
  sourceLabel?: string;
}

type FilterTab = 'all' | 'unread' | 'new_opportunity' | 'deadline_reminder';

function getReadNewOppIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(READ_NOTIFS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveReadNewOppIds(ids: string[]): void {
  if (typeof window === 'undefined' || ids.length === 0) return;
  try {
    const existing = getReadNewOppIds();
    for (const id of ids) existing.add(id);
    const trimmed = Array.from(existing).slice(-200);
    window.localStorage.setItem(READ_NOTIFS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

function timeAgo(dateStr: string): string {
  try {
    const diff = Date.now() - new Date(dateStr).getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days === 1) return 'Yesterday';
    return `${days}d ago`;
  } catch {
    return 'Recently';
  }
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<FeedNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const res = await fetch('/api/notifications');
        if (res.ok) {
          const data = await safeReadJson<{ notifications?: FeedNotification[] } | FeedNotification[]>(res);
          const list = Array.isArray(data) ? data : data?.notifications || [];
          const readIds = getReadNewOppIds();
          if (mounted) {
            setNotifications(
              list.map(item =>
                item.id.startsWith('new-opp-') && readIds.has(item.id)
                  ? { ...item, delivery_status: 'read' }
                  : item,
              ),
            );
          }
        }
      } catch {
        // Leave empty on network failure
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter(n => n.delivery_status === 'unread').length,
    [notifications],
  );

  const newOppCount = useMemo(
    () => notifications.filter(n => n.type === 'new_opportunity' || n.id.startsWith('new-opp-')).length,
    [notifications],
  );

  const reminderCount = useMemo(
    () => notifications.filter(n => n.type !== 'new_opportunity' && !n.id.startsWith('new-opp-')).length,
    [notifications],
  );

  const filtered = useMemo(() => {
    return notifications.filter(item => {
      const isNewOpp = item.type === 'new_opportunity' || item.id.startsWith('new-opp-');
      if (activeTab === 'unread') return item.delivery_status === 'unread';
      if (activeTab === 'new_opportunity') return isNewOpp;
      if (activeTab === 'deadline_reminder') return !isNewOpp;
      return true;
    });
  }, [notifications, activeTab]);

  async function markSingleRead(id: string) {
    if (id.startsWith('new-opp-')) {
      saveReadNewOppIds([id]);
    }
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, delivery_status: 'read' } : n)));
    window.dispatchEvent(new CustomEvent('intelkit:notifications-updated'));

    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'mark_read' }),
      });
    } catch {
      // Optimistic state retained
    }
  }

  async function markAllRead() {
    const newOppIds = notifications.filter(n => n.id.startsWith('new-opp-')).map(n => n.id);
    saveReadNewOppIds(newOppIds);
    setNotifications(prev => prev.map(n => ({ ...n, delivery_status: 'read' })));
    window.dispatchEvent(new CustomEvent('intelkit:notifications-updated'));

    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true, action: 'mark_all_read' }),
      });
    } catch {
      // Optimistic state retained
    }
  }

  const tabs: { id: FilterTab; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: notifications.length },
    { id: 'unread', label: 'Unread', count: unreadCount },
    { id: 'new_opportunity', label: 'New opportunities', count: newOppCount },
    { id: 'deadline_reminder', label: 'Reminders', count: reminderCount },
  ];

  return (
    <div style={{ maxWidth: 960, margin: '0 auto', paddingBottom: 24 }}>
      <header className="page-heading" style={{ marginBottom: 18 }}>
        <div>
          <div className="eyebrow">ALERTS &amp; UPDATES</div>
          <h1>Notifications</h1>
          <p>New admin &amp; community pool opportunities alongside your deadline reminders.</p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="count-pill">{unreadCount} unread</span>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="button button-secondary"
              style={{ padding: '8px 13px', fontSize: 12 }}
            >
              <CheckCheck size={14} aria-hidden="true" />
              Mark all read
            </button>
          )}
        </div>
      </header>

      <div
        role="tablist"
        aria-label="Filter notifications"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}
      >
        {tabs.map(tab => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '8px 14px',
                borderRadius: 10,
                fontSize: 12,
                fontWeight: 700,
                border: selected ? '2px solid #063D2E' : '1px solid #D5E0D9',
                background: selected ? '#063D2E' : '#FFFFFF',
                color: selected ? '#FFFFFF' : '#11221C',
                cursor: 'pointer',
              }}
            >
              <span>{tab.label}</span>
              <span
                style={{
                  fontSize: 11,
                  padding: '1px 7px',
                  borderRadius: 999,
                  background: selected ? 'rgba(255,255,255,0.2)' : '#F1F5F3',
                  color: selected ? '#FFFFFF' : '#3F524A',
                }}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="panel" style={{ textAlign: 'center', padding: '44px 20px', color: '#3F524A' }}>
          Loading notifications...
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon" aria-hidden="true">
            <Bell size={20} />
          </div>
          <h3>No notifications in this view</h3>
          <p>
            {activeTab === 'unread'
              ? 'You have read all your notifications.'
              : 'New opportunities and deadline alerts will appear here.'}
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Link href="/discover" className="button button-primary">
              Browse Discover
            </Link>
            <Link href="/reminders" className="button button-secondary">
              Open Smart Reminders
            </Link>
          </div>
        </div>
      ) : (
        <div className="panel" style={{ padding: 0, overflow: 'hidden' }}>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {filtered.map((item, idx) => {
              const isUnread = item.delivery_status === 'unread';
              const isNewOpp = item.type === 'new_opportunity' || item.id.startsWith('new-opp-');
              const targetHref =
                item.href || (item.opportunity_id ? `/opportunities/${item.opportunity_id}` : '/reminders');
              const badgeText = isNewOpp ? 'New opportunity' : 'Deadline reminder';
              const sourceText = item.sourceLabel || (isNewOpp ? 'Discover' : 'Deadline Reminder');
              const timestamp = item.sent_at || item.created_at || '';

              return (
                <li
                  key={item.id}
                  style={{
                    padding: '16px 20px',
                    borderTop: idx === 0 ? 'none' : '1px solid #E1E8E4',
                    background: isUnread ? '#F8FAF9' : '#FFFFFF',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 14,
                  }}
                >
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: isNewOpp
                        ? isUnread
                          ? '#D5F5E3'
                          : '#EAF7F1'
                        : isUnread
                          ? '#FFEDD5'
                          : '#F1F5F3',
                      color: isNewOpp ? '#063D2E' : isUnread ? '#C2410C' : '#52665E',
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                      marginTop: 2,
                    }}
                    aria-hidden="true"
                  >
                    {isNewOpp ? <Sparkles size={16} /> : <AlertCircle size={16} />}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginBottom: 6,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: isNewOpp ? '#EAF7F1' : '#FFF7ED',
                          color: isNewOpp ? '#063D2E' : '#9A3412',
                        }}
                      >
                        {badgeText} · {sourceText}
                      </span>
                      <span style={{ fontSize: 12, color: '#3F524A' }}>{timeAgo(timestamp)}</span>
                    </div>

                    <Link
                      href={targetHref}
                      onClick={() => {
                        if (isUnread) void markSingleRead(item.id);
                      }}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#11221C', textDecoration: 'none' }}
                    >
                      <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, fontFamily: "var(--font-display), 'Plus Jakarta Sans', sans-serif" }}>
                        {item.title}
                      </h2>
                      <ExternalLink size={13} color="#063D2E" aria-hidden="true" />
                    </Link>

                    <p style={{ margin: '5px 0 0', fontSize: 13, color: '#3F524A', lineHeight: 1.55 }}>
                      {item.message}
                    </p>
                  </div>

                  {isUnread && (
                    <button
                      type="button"
                      onClick={() => void markSingleRead(item.id)}
                      className="button button-secondary"
                      style={{ padding: '6px 10px', fontSize: 11, flexShrink: 0 }}
                    >
                      Mark as read
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
