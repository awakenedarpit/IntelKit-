'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';

export const COOKIE_CONSENT_STORAGE_KEY = 'intelkit_cookie_consent_v1';
export const OPEN_COOKIE_SETTINGS_EVENT = 'intelkit:open-cookie-settings';

export interface CookieConsentState {
  version: 1;
  essential: true;
  preferences: boolean;
  analytics: boolean;
  updatedAt: string;
}

export function openCookieSettings(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_COOKIE_SETTINGS_EVENT));
  }
}

export function CookieManageButton({ label = 'Manage Cookie Preferences' }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={openCookieSettings}
      className="button button-primary"
      style={{ fontSize: 13, padding: '10px 16px' }}
    >
      <SlidersHorizontal size={15} aria-hidden="true" />
      {label}
    </button>
  );
}

export function readStoredConsent(): CookieConsentState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentState>;
    if (
      parsed &&
      parsed.version === 1 &&
      typeof parsed.preferences === 'boolean' &&
      typeof parsed.analytics === 'boolean'
    ) {
      return {
        version: 1,
        essential: true,
        preferences: parsed.preferences,
        analytics: parsed.analytics,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredConsent(preferences: boolean, analytics: boolean): CookieConsentState {
  const next: CookieConsentState = {
    version: 1,
    essential: true,
    preferences,
    analytics,
    updatedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
  return next;
}

export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);
  const [hasSavedConsent, setHasSavedConsent] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [preferences, setPreferences] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const existing = readStoredConsent();
    if (existing) {
      setPreferences(existing.preferences);
      setAnalytics(existing.analytics);
      setHasSavedConsent(true);
      setVisible(false);
    } else {
      // Unchecked by default — no dark patterns
      setPreferences(false);
      setAnalytics(false);
      setHasSavedConsent(false);
      setVisible(true);
    }

    function handleOpenSettings() {
      const current = readStoredConsent();
      if (current) {
        setPreferences(current.preferences);
        setAnalytics(current.analytics);
        setHasSavedConsent(true);
      } else {
        setPreferences(false);
        setAnalytics(false);
        setHasSavedConsent(false);
      }
      setCustomizeOpen(true);
      setVisible(true);
    }

    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, handleOpenSettings);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, handleOpenSettings);
  }, []);

  useEffect(() => {
    if (!visible) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (hasSavedConsent) {
          setVisible(false);
          setCustomizeOpen(false);
        } else if (customizeOpen) {
          setCustomizeOpen(false);
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, hasSavedConsent, customizeOpen]);

  function handleAcceptAll() {
    writeStoredConsent(true, true);
    setPreferences(true);
    setAnalytics(true);
    setHasSavedConsent(true);
    setCustomizeOpen(false);
    setVisible(false);
  }

  function handleEssentialOnly() {
    writeStoredConsent(false, false);
    setPreferences(false);
    setAnalytics(false);
    setHasSavedConsent(true);
    setCustomizeOpen(false);
    setVisible(false);
  }

  function handleSaveCustom() {
    writeStoredConsent(preferences, analytics);
    setHasSavedConsent(true);
    setCustomizeOpen(false);
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <>
      <style>{`
        .ik-cookie-wrap {
          position: fixed;
          right: 20px;
          bottom: 20px;
          left: 20px;
          z-index: 90;
          display: flex;
          justify-content: center;
          pointer-events: none;
        }
        .ik-cookie-card {
          pointer-events: auto;
          width: 100%;
          max-width: 780px;
          background: #ffffff;
          color: #11221C;
          border: 1px solid #C8E8D8;
          border-radius: 16px;
          box-shadow: 0 20px 48px rgba(6, 61, 46, 0.18);
          padding: 20px 22px;
          font-family: var(--font-body), 'Inter', sans-serif;
        }
        .ik-cookie-btn:focus-visible,
        .ik-cookie-link:focus-visible,
        .ik-cookie-close:focus-visible,
        .ik-cookie-checkbox:focus-visible {
          outline: 3px solid #063D2E;
          outline-offset: 2px;
        }
        .ik-cookie-actions {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
          margin-top: 16px;
        }
        .ik-cookie-btn-equal {
          flex: 1 1 160px;
          min-height: 42px;
          padding: 10px 16px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          cursor: pointer;
          transition: background 0.15s, border-color 0.15s;
        }
        .ik-cookie-btn-accept {
          background: #063D2E;
          color: #ffffff;
          border: 2px solid #063D2E;
        }
        .ik-cookie-btn-accept:hover {
          background: #0B4E3C;
          border-color: #0B4E3C;
        }
        .ik-cookie-btn-essential {
          background: #ffffff;
          color: #063D2E;
          border: 2px solid #063D2E;
        }
        .ik-cookie-btn-essential:hover {
          background: #EAF7F1;
        }
        .ik-cookie-btn-customize {
          flex: 0 1 auto;
          min-height: 42px;
          padding: 10px 14px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 700;
          background: #F1F5F3;
          color: #11221C;
          border: 1px solid #C8D6CF;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          cursor: pointer;
        }
        .ik-cookie-btn-customize:hover {
          background: #E1E8E4;
        }
      `}</style>

      <div className="ik-cookie-wrap">
        <div
          ref={dialogRef}
          className="ik-cookie-card"
          role="dialog"
          aria-modal="false"
          aria-labelledby="ik-cookie-title"
          aria-describedby="ik-cookie-desc"
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: '#EAF7F1',
                  color: '#063D2E',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
                aria-hidden="true"
              >
                <Cookie size={18} />
              </div>
              <div>
                <h2
                  id="ik-cookie-title"
                  style={{
                    margin: 0,
                    fontSize: 15,
                    fontWeight: 800,
                    fontFamily: "var(--font-display), 'Plus Jakarta Sans', sans-serif",
                    color: '#11221C',
                  }}
                >
                  Cookie &amp; Storage Preferences
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: '#3F524A' }}>
                  No third-party ad trackers or telemetry SDKs are used.
                </p>
              </div>
            </div>

            {hasSavedConsent && (
              <button
                type="button"
                className="ik-cookie-close"
                aria-label="Close cookie preferences"
                onClick={() => {
                  setVisible(false);
                  setCustomizeOpen(false);
                }}
                style={{
                  background: '#F1F5F3',
                  border: '1px solid #D5E0D9',
                  borderRadius: 8,
                  width: 32,
                  height: 32,
                  display: 'grid',
                  placeItems: 'center',
                  color: '#11221C',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          <p
            id="ik-cookie-desc"
            style={{
              margin: '12px 0 0',
              fontSize: 13,
              lineHeight: 1.6,
              color: '#2B3E36',
            }}
          >
            IntelKit uses strictly necessary Supabase authentication cookies to keep you signed in securely.
            Optional preference and first-party usage storage are disabled by default unless you choose to enable them.{' '}
            <Link
              href="/cookies"
              className="ik-cookie-link"
              style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}
            >
              Read our Cookie Policy
            </Link>
            .
          </p>

          {customizeOpen && (
            <div
              style={{
                marginTop: 14,
                padding: 14,
                borderRadius: 12,
                background: '#F8FAF9',
                border: '1px solid #D5E0D9',
                display: 'grid',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ShieldCheck size={15} color="#063D2E" aria-hidden="true" />
                    <strong style={{ fontSize: 13, color: '#11221C' }}>Strictly Necessary Cookies</strong>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: '#063D2E',
                        background: '#D5F5E3',
                        padding: '2px 8px',
                        borderRadius: 999,
                      }}
                    >
                      Always active
                    </span>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: '#3F524A', lineHeight: 1.5 }}>
                    Supabase session cookies (<code>sb-*-auth-token</code>) required for authentication, CSRF protection, and saving your consent choice.
                  </p>
                </div>
              </div>

              <label
                htmlFor="ik-consent-preferences"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  cursor: 'pointer',
                  paddingTop: 10,
                  borderTop: '1px solid #E1E8E4',
                }}
              >
                <input
                  id="ik-consent-preferences"
                  type="checkbox"
                  className="ik-cookie-checkbox"
                  checked={preferences}
                  onChange={e => setPreferences(e.target.checked)}
                  style={{ width: 18, height: 18, marginTop: 2, accentColor: '#063D2E', cursor: 'pointer' }}
                />
                <span>
                  <strong style={{ display: 'block', fontSize: 13, color: '#11221C' }}>
                    Optional UI Preferences
                  </strong>
                  <span style={{ display: 'block', fontSize: 12, color: '#3F524A', lineHeight: 1.5 }}>
                    Remembers non-essential workspace filters and display preferences locally in your browser.
                  </span>
                </span>
              </label>

              <label
                htmlFor="ik-consent-analytics"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  cursor: 'pointer',
                  paddingTop: 10,
                  borderTop: '1px solid #E1E8E4',
                }}
              >
                <input
                  id="ik-consent-analytics"
                  type="checkbox"
                  className="ik-cookie-checkbox"
                  checked={analytics}
                  onChange={e => setAnalytics(e.target.checked)}
                  style={{ width: 18, height: 18, marginTop: 2, accentColor: '#063D2E', cursor: 'pointer' }}
                />
                <span>
                  <strong style={{ display: 'block', fontSize: 13, color: '#11221C' }}>
                    Optional First-Party Diagnostics
                  </strong>
                  <span style={{ display: 'block', fontSize: 12, color: '#3F524A', lineHeight: 1.5 }}>
                    Allows minimal, privacy-preserving feature usage counts without third-party trackers or cross-site profiling.
                  </span>
                </span>
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 4 }}>
                <button
                  type="button"
                  onClick={handleSaveCustom}
                  className="ik-cookie-btn ik-cookie-btn-accept"
                  style={{
                    minHeight: 38,
                    padding: '8px 16px',
                    borderRadius: 9,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Save Preferences
                </button>
              </div>
            </div>
          )}

          <div className="ik-cookie-actions">
            <button
              type="button"
              onClick={handleEssentialOnly}
              className="ik-cookie-btn ik-cookie-btn-equal ik-cookie-btn-essential"
            >
              Essential Only
            </button>
            <button
              type="button"
              onClick={handleAcceptAll}
              className="ik-cookie-btn ik-cookie-btn-equal ik-cookie-btn-accept"
            >
              Accept All
            </button>
            <button
              type="button"
              onClick={() => setCustomizeOpen(prev => !prev)}
              aria-expanded={customizeOpen}
              className="ik-cookie-btn ik-cookie-btn-customize"
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              {customizeOpen ? 'Hide Customize' : 'Customize'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
