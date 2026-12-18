'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { safeReadJson } from '@/lib/safe-fetch';
import {
  Bell,
  Bookmark,
  BriefcaseBusiness,
  CalendarClock,
  ChartNoAxesCombined,
  Clock,
  Compass,
  Globe2,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  UserRound,
  X,
  CheckCheck,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { useEffect, useState, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { openCookieSettings } from '@/components/cookie-consent-banner';
import type { NotificationItem } from '@/lib/types';

const nav = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/discover', label: 'Discover', icon: Compass },
  { href: '/smart-filter', label: 'Smart filter', icon: CalendarClock },
  { href: '/community', label: 'Community', icon: Globe2 },
  { href: '/saved', label: 'Saved opportunities', icon: Bookmark },
  { href: '/tracker', label: 'Application tracker', icon: BriefcaseBusiness },
  { href: '/reminders', label: 'Smart reminders', icon: Clock },
  { href: '/ai-reports', label: 'AI fit reports', icon: ChartNoAxesCombined },
  { href: '/notifications', label: 'Notifications', icon: Bell },
];

function displayName(user: { user_metadata?: Record<string, unknown>; email?: string }) {
  const metadataName = user.user_metadata?.full_name || user.user_metadata?.name;
  if (typeof metadataName === 'string' && metadataName.trim()) return metadataName.trim();
  return user.email?.split('@')[0] || 'IntelKit user';
}

function initials(name: string) {
  return name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('') || 'IK';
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

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [userName, setUserName] = useState('IntelKit user');

  // Notifications state
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const notifRef = useRef<HTMLDivElement>(null);

  // Close notifications on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch notifications
  useEffect(() => {
    let mounted = true;
    async function loadNotifications() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();

        let loaded = false;
        if (user) {
          try {
            const res = await fetch('/api/notifications');
            if (res.ok) {
              const data = await safeReadJson<{ notifications?: NotificationItem[] } | NotificationItem[]>(res);
              const list = Array.isArray(data) ? data : data?.notifications;
              if (mounted && Array.isArray(list)) {
                setNotifications(list);
                loaded = true;
              }
            }
          } catch {
            loaded = false;
          }

          if (!loaded) {
            const { data } = await supabase
              .from('notification_history')
              .select('*')
              .eq('user_id', user.id)
              .order('sent_at', { ascending: false })
              .limit(10);
            if (mounted && data) {
              setNotifications(data as NotificationItem[]);
              loaded = true;
            }
          }
        }

        if (!loaded && mounted) {
          setNotifications([]);
        }
      } catch (err) {
        console.error('Notifications error:', err);
      }
    }

    void loadNotifications();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const supabase = createClient();
    let mounted = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (mounted && data.user) setUserName(displayName(data.user));
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted && session?.user) setUserName(displayName(session.user));
      else if (mounted) setUserName('IntelKit user');
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  if (path === '/login' || path === '/signup' || path === '/reset-password') return <>{children}</>;

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.href = '/login';
  }

  async function markAllRead() {
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        void fetch('/api/notifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ all: true, action: 'mark_all_read' }),
        }).catch(() => null);

        void supabase
          .from('notification_history')
          .update({ delivery_status: 'read' })
          .eq('user_id', user.id);
      }
      setNotifications(prev => prev.map(n => ({ ...n, delivery_status: 'read' })));
    } catch {
      setNotifications(prev => prev.map(n => ({ ...n, delivery_status: 'read' })));
    }
  }

  async function markSingleRead(id: string) {
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        void fetch('/api/notifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, action: 'mark_read' }),
        }).catch(() => null);

        void supabase
          .from('notification_history')
          .update({ delivery_status: 'read' })
          .eq('id', id);
      }
      setNotifications(prev => prev.map(n => (n.id === id ? { ...n, delivery_status: 'read' } : n)));
    } catch {
      setNotifications(prev => prev.map(n => (n.id === id ? { ...n, delivery_status: 'read' } : n)));
    }
  }

  const unreadCount = notifications.filter(n => n.delivery_status === 'unread').length;

  const breadcrumbTitle: Record<string, string> = {
    '/discover': 'Discover opportunities',
    '/community': 'Community opportunities',
    '/profile': 'My profile',
    '/settings': 'Settings',
    '/saved': 'Saved opportunities',
    '/tracker': 'Application tracker',
    '/smart-filter': 'Smart filter',
    '/reminders': 'Smart reminders',
    '/ai-reports': 'AI fit reports',
    '/notifications': 'Notifications',
    '/privacy': 'Privacy policy',
    '/terms': 'Terms of service',
    '/cookies': 'Cookie policy',
  };

  return (
    <div className="app-layout">
      <style>{`
        .ik-skip-link {
          position: absolute;
          left: -9999px;
          top: 12px;
          z-index: 200;
          background: #063D2E;
          color: #ffffff;
          padding: 10px 16px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 700;
          text-decoration: none;
          box-shadow: 0 8px 20px rgba(6, 61, 46, 0.25);
        }
        .ik-skip-link:focus {
          left: 16px;
          outline: 3px solid #20BF7A;
          outline-offset: 2px;
        }
        .ik-footer-link:focus-visible,
        .ik-footer-btn:focus-visible {
          outline: 2px solid #063D2E;
          outline-offset: 2px;
          border-radius: 4px;
        }
      `}</style>
      <a href="#main-content" className="ik-skip-link">
        Skip to main content
      </a>
      {/* Sidebar Navigation */}
      <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
        <Link href="/" className="brand" onClick={() => setOpen(false)}>
          <span className="brand-mark">
            <Image src="/brand/intelkit-icon.svg" alt="IntelKit" width={42} height={42} priority />
          </span>
          <span>
            Intel<span className="brand-accent">Kit</span>
            <small>FIND • EXTRACT • STAY INFORMED</small>
          </span>
        </Link>

        <div className="nav-label">WORKSPACE</div>
        <nav>
          {nav.map(n => {
            const Icon = n.icon;
            const active = n.href === '/' ? path === '/' : path === n.href || path.startsWith(n.href + '/');
            return (
              <Link
                key={n.href}
                href={n.href}
                className={`nav-link ${active ? 'active' : ''}`}
                onClick={() => setOpen(false)}
              >
                <Icon size={18} />
                <span>{n.label}</span>
                {n.href === '/saved' && <span className="nav-dot" />}
                {n.href === '/notifications' && unreadCount > 0 && (
                  <span
                    style={{
                      marginLeft: 'auto',
                      background: '#DC2626',
                      color: '#fff',
                      fontSize: 9,
                      fontWeight: 800,
                      padding: '1px 5px',
                      borderRadius: 10,
                    }}
                  >
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="nav-label tools-label">PERSONAL</div>
        <nav>
          <Link className={`nav-link ${path === '/profile' ? 'active' : ''}`} href="/profile" onClick={() => setOpen(false)}>
            <UserRound size={18} />
            <span>My profile</span>
          </Link>
          <Link className={`nav-link ${path === '/settings' ? 'active' : ''}`} href="/settings" onClick={() => setOpen(false)}>
            <Settings size={18} aria-hidden="true" />
            <span>Settings</span>
          </Link>
        </nav>

        <div className="sidebar-bottom">
          <div className="user-mini">
            <div className="avatar">{initials(userName)}</div>
            <div>
              <b>{userName}</b>
              <small>IntelKit Signal Workspace</small>
            </div>
            <button className="auth-signout" onClick={signOut} aria-label="Sign out" title="Sign out">
              <LogOut size={15} />
            </button>
            <span className="status-dot" />
          </div>
        </div>
      </aside>

      {open && <button aria-label="Close navigation" className="mobile-scrim" onClick={() => setOpen(false)}><X /></button>}

      {/* Main Content Area */}
      <main className="main-area">
        <header className="topbar">
          <button aria-label="Open menu" className="mobile-menu" onClick={() => setOpen(true)}>
            <Menu />
          </button>

          <div className="breadcrumb">
            Workspace <span>/</span> <b>{breadcrumbTitle[path] || nav.find(n => n.href === path)?.label || 'Opportunity details'}</b>
          </div>

          <div className="top-actions">
            <span className="live-pill">
              <i /> Opportunity feed
            </span>

            {/* In-app Notification Bell Dropdown */}
            <div style={{ position: 'relative' }} ref={notifRef}>
              <button
                className="icon-button"
                aria-label="Notifications"
                title="Deadline alerts"
                onClick={() => setNotifOpen(!notifOpen)}
                style={{
                  position: 'relative',
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: notifOpen ? '#EAF7F1' : 'transparent',
                  color: notifOpen ? '#063D2E' : '#777b91',
                  transition: 'all 0.15s',
                }}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: '#DC2626',
                      border: '2px solid #fff',
                    }}
                  />
                )}
              </button>

              {/* Notification Dropdown Panel */}
              {notifOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 10px)',
                    right: 0,
                    width: 360,
                    maxWidth: '90vw',
                    background: '#fff',
                    borderRadius: 14,
                    border: '1px solid #E1E8E4',
                    boxShadow: '0 16px 36px rgba(6,61,46,0.12)',
                    zIndex: 100,
                    overflow: 'hidden',
                  }}
                >
                  {/* Dropdown Header */}
                  <div
                    style={{
                      padding: '14px 16px',
                      borderBottom: '1px solid #E1E8E4',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: '#F8FAF9',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <b style={{ fontSize: 13, fontFamily: "var(--font-display), 'Plus Jakarta Sans', sans-serif", color: '#11221C' }}>
                        Deadline Alerts
                      </b>
                      {unreadCount > 0 && (
                        <span
                          style={{
                            background: '#FEE2E2',
                            color: '#991B1B',
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 10,
                          }}
                        >
                          {unreadCount} unread
                        </span>
                      )}
                    </div>
                    {unreadCount > 0 && (
                      <button
                        onClick={markAllRead}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#20BF7A',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <CheckCheck size={13} /> Mark all read
                      </button>
                    )}
                  </div>

                  {/* Notification Items */}
                  <div style={{ maxHeight: 360, overflowY: 'auto' }}>
                    {notifications.length === 0 ? (
                      <div style={{ padding: '36px 20px', textAlign: 'center', color: '#788A83' }}>
                        <Bell size={24} style={{ margin: '0 auto 8px', opacity: 0.4 }} />
                        <p style={{ margin: 0, fontSize: 12 }}>No alerts right now. You&apos;re caught up!</p>
                      </div>
                    ) : (
                      notifications.map(item => {
                        const isUnread = item.delivery_status === 'unread';
                        return (
                          <div
                            key={item.id}
                            style={{
                              padding: '12px 16px',
                              borderBottom: '1px solid #F1F5F3',
                              background: isUnread ? '#FAFBF9' : '#fff',
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 12,
                              transition: 'background 0.15s',
                            }}
                          >
                            <div
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 8,
                                background: isUnread ? '#FFEDD5' : '#F1F5F3',
                                color: isUnread ? '#C2410C' : '#788A83',
                                display: 'grid',
                                placeItems: 'center',
                                flexShrink: 0,
                                marginTop: 2,
                              }}
                            >
                              <AlertCircle size={14} />
                            </div>

                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                                <h5 style={{ margin: 0, fontSize: 12, fontWeight: 700, color: '#11221C' }}>
                                  {item.title}
                                </h5>
                                <span style={{ fontSize: 9, color: '#788A83', whiteSpace: 'nowrap' }}>
                                  {timeAgo(item.sent_at)}
                                </span>
                              </div>
                              <p style={{ margin: '4px 0 0', fontSize: 11, color: '#5E736A', lineHeight: 1.5 }}>
                                {item.message}
                              </p>
                            </div>

                            {isUnread && (
                              <button
                                onClick={() => void markSingleRead(item.id)}
                                title="Mark as read"
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: '#20BF7A',
                                  cursor: 'pointer',
                                  padding: 2,
                                  marginTop: 2,
                                }}
                              >
                                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#20BF7A', display: 'block' }} />
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Dropdown Footer */}
                  <div
                    style={{
                      padding: '10px 16px',
                      background: '#F8FAF9',
                      borderTop: '1px solid #E1E8E4',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: 11,
                    }}
                  >
                    <Link
                      href="/reminders"
                      onClick={() => setNotifOpen(false)}
                      style={{
                        color: '#063D2E',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        textDecoration: 'none',
                      }}
                    >
                      View all reminders <ExternalLink size={12} />
                    </Link>
                    <span style={{ color: '#788A83', fontSize: 10 }}>IntelKit Signal Alert</span>
                  </div>
                </div>
              )}
            </div>

            <div className="avatar avatar-small">{initials(userName)}</div>
          </div>
        </header>

        <div id="main-content" tabIndex={-1} className="page-content">
          {children}
          <footer
            className="footer"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              color: '#3F524A',
              fontSize: 12,
              paddingTop: 20,
              paddingBottom: 16,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px 18px',
              }}
            >
              <span style={{ fontWeight: 700, color: '#11221C' }}>
                © 2026 IntelKit / OpportunityKit Signal Desk · Find • Extract • Stay Informed
              </span>
              <nav aria-label="Legal and privacy links" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px' }}>
                <Link href="/privacy" className="ik-footer-link" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
                  Privacy Policy
                </Link>
                <Link href="/terms" className="ik-footer-link" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
                  Terms of Service
                </Link>
                <Link href="/cookies" className="ik-footer-link" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
                  Cookie Policy
                </Link>
                <button
                  type="button"
                  onClick={openCookieSettings}
                  className="ik-footer-btn"
                  style={{
                    background: 'none',
                    border: '1px solid #C8D6CF',
                    borderRadius: 6,
                    padding: '4px 10px',
                    color: '#063D2E',
                    fontWeight: 700,
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  Cookie Settings
                </button>
              </nav>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '6px 18px',
                fontSize: 11,
                color: '#3F524A',
                borderTop: '1px solid #E1E8E4',
                paddingTop: 10,
              }}
            >
              <span>
                <strong>Business Details:</strong> IntelKit / OpportunityKit Signal Desk · Operator: IntelKit · Contact:{' '}
                <a href="mailto:support@intelkit.app" className="ik-footer-link" style={{ color: '#063D2E', textDecoration: 'underline' }}>
                  support@intelkit.app
                </a>{' '}
                · Jurisdiction: Global / Remote-First
              </span>
              <span>
                <strong>Font &amp; Icon Licenses:</strong> Google Fonts (SIL OFL 1.1) · Lucide Icons (ISC License)
              </span>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
