'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, LockKeyhole, Mail, Sparkles, UserRound } from 'lucide-react';
import { safeReadJson } from '@/lib/safe-fetch';
import { createClient } from '@/lib/supabase/client';

type AuthMode = 'login' | 'signup';

export function AuthForm({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ageConsent, setAgeConsent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const isSignup = mode === 'signup';
  const rawNext = searchParams.get('next');
  const safeNext =
    rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//') && !rawNext.startsWith('/\\')
      ? rawNext
      : '/';

  const queryError = searchParams.get('error');
  const queryDeleted = searchParams.get('deleted');
  const derivedError =
    error ||
    (queryError === 'verification'
      ? 'Your verification or reset link is invalid or has expired. Please try again.'
      : queryError === 'configuration'
        ? 'Authentication service is not configured. Please check server environment variables.'
        : '');
  const derivedNotice =
    notice ||
    (queryDeleted === '1'
      ? 'Your account and associated data have been deleted and you have been signed out.'
      : '');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');

    if (isSignup && !ageConsent) {
      setError('Please confirm that you meet the minimum age requirement and agree to the Terms of Service and Privacy Policy.');
      return;
    }

    setLoading(true);

    try {
      const supabase = createClient();
      if (isSignup) {
        const res = await fetch('/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.trim(),
            password,
            fullName: name.trim() || undefined,
            ageConsent,
            redirectOrigin: window.location.origin,
          }),
        });
        const payload = await safeReadJson<{ success?: boolean; requiresVerification?: boolean; message?: string; error?: string }>(res);
        if (!res.ok || !payload?.success) {
          throw new Error(payload?.error || `Could not create account (HTTP ${res.status}).`);
        }
        if (!payload.requiresVerification) {
          router.replace('/');
          router.refresh();
          return;
        }
        setNotice(payload.message || 'Account created. Check your inbox for the verification link, then come back to sign in.');
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (authError) throw authError;
        router.replace(safeNext);
        router.refresh();
        return;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleAuth() {
    setError('');
    setNotice('');

    if (isSignup && !ageConsent) {
      setError('Please confirm that you meet the minimum age requirement and agree to the Terms of Service and Privacy Policy.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
        },
      });
      if (oauthError) throw oauthError;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Google sign-in.');
      setLoading(false);
    }
  }

  async function handleResetPassword() {
    setError('');
    setNotice('');
    if (!email.trim()) {
      setError('Enter your email address first, and we will send you a reset link.');
      return;
    }
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });
      if (resetError) throw resetError;
      setNotice('If an account exists for that email, a password reset link is on its way.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request a password reset.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-visual">
        <Link href="/" className="auth-brand">
          <span className="auth-brand-icon"><Sparkles size={22} aria-hidden="true" /></span>
          <span>Intel<span>Kit</span></span>
        </Link>
        <div className="auth-visual-copy">
          <div className="auth-eyebrow"><span /> FIND • EXTRACT • STAY INFORMED</div>
          <h1>Find the opportunity<br />that moves <span>you forward.</span></h1>
          <p>One workspace for finding, extracting, and tracking high-signal opportunities across Telegram, YouTube, and the web.</p>
          <div className="auth-feature-list">
            <div><CheckCircle2 size={17} aria-hidden="true" /> Discover opportunities that fit your goals</div>
            <div><CheckCircle2 size={17} aria-hidden="true" /> Save programs and track applications</div>
            <div><CheckCircle2 size={17} aria-hidden="true" /> Free access with no hidden fees</div>
          </div>
        </div>
        <div className="auth-visual-footer">Find • Extract • Stay Informed.</div>
        <div className="auth-glow auth-glow-one" aria-hidden="true" />
        <div className="auth-glow auth-glow-two" aria-hidden="true" />
      </section>
      <section className="auth-panel-wrap">
        <div className="auth-panel">
          <Link href="/" className="auth-back" style={{ color: '#3F524A' }}>
            <ArrowLeft size={15} aria-hidden="true" /> Back to IntelKit
          </Link>
          <div className="auth-mobile-brand">
            <Sparkles size={19} aria-hidden="true" /> Intel<span>Kit</span>
          </div>
          <div className="auth-heading">
            <div className="auth-heading-icon">
              {isSignup ? <UserRound size={22} aria-hidden="true" /> : <LockKeyhole size={22} aria-hidden="true" />}
            </div>
            <div className="auth-kicker" style={{ color: '#0E5842' }}>
              {isSignup ? 'CREATE YOUR WORKSPACE' : 'WELCOME BACK'}
            </div>
            <h2>{isSignup ? 'Create your account' : 'Sign in to your account'}</h2>
            <p>{isSignup ? 'Sign up with your email and password — free, with no hidden fees.' : 'Pick up where your next big move begins.'}</p>
          </div>
          {derivedError && <div className="auth-alert auth-alert-error" role="alert">{derivedError}</div>}
          {derivedNotice && <div className="auth-alert auth-alert-success" role="status">{derivedNotice}</div>}
          <form className="auth-form" onSubmit={handleSubmit}>
            {isSignup && (
              <label htmlFor="auth-full-name">
                Full name (optional)
                <div className="auth-input-wrap">
                  <UserRound size={17} aria-hidden="true" />
                  <input
                    id="auth-full-name"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name (optional)"
                    maxLength={80}
                  />
                </div>
              </label>
            )}
            <label htmlFor="auth-email">
              Email address
              <div className="auth-input-wrap">
                <Mail size={17} aria-hidden="true" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </div>
            </label>
            <label htmlFor="auth-password">
              Password
              <div className="auth-input-wrap">
                <LockKeyhole size={17} aria-hidden="true" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSignup ? 'At least 8 characters' : 'Enter your password'}
                  required
                  minLength={8}
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </button>
              </div>
            </label>
            {isSignup && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid #D5E0D9',
                  background: '#FFFFFF',
                }}
              >
                <input
                  id="signup-age-consent"
                  type="checkbox"
                  checked={ageConsent}
                  onChange={(e) => setAgeConsent(e.target.checked)}
                  required
                  style={{
                    width: '18px',
                    height: '18px',
                    marginTop: '2px',
                    accentColor: '#063D2E',
                    flexShrink: 0,
                    cursor: 'pointer',
                  }}
                />
                <label
                  htmlFor="signup-age-consent"
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    fontWeight: 500,
                    lineHeight: 1.55,
                    color: '#11221C',
                    cursor: 'pointer',
                  }}
                >
                  I confirm that I am at least 13 years old (or 16+ / have parental consent where required by local law) and I agree to the{' '}
                  <Link href="/terms" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
                    Terms of Service
                  </Link>{' '}
                  and{' '}
                  <Link href="/privacy" style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}>
                    Privacy Policy
                  </Link>
                  .
                </label>
              </div>
            )}
            {!isSignup && (
              <button type="button" className="auth-forgot" onClick={handleResetPassword} disabled={loading}>
                Forgot password?
              </button>
            )}
            <button className="auth-submit" type="submit" disabled={loading}>
              {loading ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}{' '}
              {!loading && <ArrowRight size={17} aria-hidden="true" />}
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '2px 0' }}>
              <span style={{ flex: 1, height: '1px', background: '#E1E8E4' }} aria-hidden="true" />
              <span style={{ fontSize: '11px', fontWeight: 600, color: '#3F524A' }}>or</span>
              <span style={{ flex: 1, height: '1px', background: '#E1E8E4' }} aria-hidden="true" />
            </div>
            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={loading}
              style={{
                height: '46px',
                borderRadius: '10px',
                border: '1px solid #D5E0D9',
                background: '#FFFFFF',
                color: '#11221C',
                fontSize: '12px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                cursor: loading ? 'wait' : 'pointer',
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
              </svg>
              Continue with Google
            </button>
          </form>
          <div className="auth-switch" style={{ color: '#3F524A' }}>
            {isSignup ? 'Already have an account?' : "Don't have an account?"}{' '}
            <Link href={isSignup ? '/login' : '/signup'}>{isSignup ? 'Sign in' : 'Create account'}</Link>
          </div>
          <div className="auth-security" style={{ color: '#3F524A' }}>
            <LockKeyhole size={13} aria-hidden="true" /> Secure authentication powered by Supabase ·{' '}
            <Link href="/privacy" style={{ color: '#063D2E', fontWeight: 600, textDecoration: 'underline' }}>Privacy</Link> ·{' '}
            <Link href="/terms" style={{ color: '#063D2E', fontWeight: 600, textDecoration: 'underline' }}>Terms</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
