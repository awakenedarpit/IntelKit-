'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BellOff,
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  MessageSquarePlus,
  Star,
  Trash2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { safeReadJson } from '@/lib/safe-fetch';

type FeedbackCategory =
  | 'Product Review'
  | 'New Feature Suggestion'
  | 'Bug Report'
  | 'UI / UX Improvement'
  | 'AI Fit Report / Resume Import'
  | 'General Feedback';

const FEEDBACK_CATEGORIES: FeedbackCategory[] = [
  'Product Review',
  'New Feature Suggestion',
  'Bug Report',
  'UI / UX Improvement',
  'AI Fit Report / Resume Import',
  'General Feedback',
];

export function AccountSettingsControls() {
  const router = useRouter();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  // Notification / unsubscribe state
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [savingPref, setSavingPref] = useState(false);
  const [prefMessage, setPrefMessage] = useState('');
  const [prefError, setPrefError] = useState('');

  // Change Email state
  const [newEmail, setNewEmail] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailMessage, setEmailMessage] = useState('');
  const [emailError, setEmailError] = useState('');

  // Change Password state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // Account deletion state
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Product feedback state
  const [feedbackCategory, setFeedbackCategory] = useState<FeedbackCategory>('General Feedback');
  const [feedbackRating, setFeedbackRating] = useState<number | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const [feedbackSuccess, setFeedbackSuccess] = useState('');
  const [feedbackMailtoHref, setFeedbackMailtoHref] = useState('');
  const [feedbackError, setFeedbackError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadUser() {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!active) return;
        if (user) {
          setUserEmail(user.email || 'Signed-in user');
          const enabled = user.user_metadata?.email_notifications_enabled !== false;
          setNotificationsEnabled(enabled);
        }
      } catch {
        // Supabase client may be unconfigured in local preview
      } finally {
        if (active) setLoadingAuth(false);
      }
    }
    loadUser();
    return () => {
      active = false;
    };
  }, []);

  async function handleToggleNotifications() {
    setPrefError('');
    setPrefMessage('');
    setSavingPref(true);
    const nextEnabled = !notificationsEnabled;
    try {
      const res = await fetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not update notification preferences.');
      }
      setNotificationsEnabled(nextEnabled);
      setPrefMessage(
        nextEnabled
          ? 'Reminder notifications are now enabled.'
          : 'You have unsubscribed from reminder notifications. Active reminders were paused.',
      );
    } catch (err) {
      setPrefError(err instanceof Error ? err.message : 'Failed to update preferences.');
    } finally {
      setSavingPref(false);
    }
  }

  async function handleChangeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailError('');
    setEmailMessage('');

    const trimmed = newEmail.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError('Please enter a valid email address.');
      return;
    }
    if (userEmail && trimmed.toLowerCase() === userEmail.toLowerCase()) {
      setEmailError('New email address must be different from your current email.');
      return;
    }

    setSavingEmail(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser(
        { email: trimmed },
        { emailRedirectTo: `${window.location.origin}/auth/callback?next=/settings` },
      );
      if (error) throw error;
      setNewEmail('');
      setEmailMessage(
        'Verification email sent. Please check both your new and current inbox to confirm the email change.',
      );
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Could not update email address.');
    } finally {
      setSavingEmail(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError('');
    setPasswordMessage('');

    if (newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('The passwords do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage('Your password has been updated.');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleDeleteAccount() {
    setDeleteError('');
    if (!confirmChecked || confirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Please check the confirmation box and type DELETE to confirm.');
      return;
    }

    setDeleting(true);
    try {
      const res = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not delete your account.');
      }
      router.replace('/login?deleted=1');
      router.refresh();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Account deletion failed.');
      setDeleting(false);
    }
  }

  async function handleSubmitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedbackError('');
    setFeedbackSuccess('');
    setFeedbackMailtoHref('');

    const trimmed = feedbackMessage.trim();
    if (trimmed.length < 3) {
      setFeedbackError('Please enter at least 3 characters of feedback.');
      return;
    }

    setSendingFeedback(true);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: feedbackCategory,
          rating: feedbackRating,
          message: trimmed,
        }),
      });
      const payload = await safeReadJson<{
        success?: boolean;
        data?: { emailForwarded?: boolean } | null;
        error?: { message?: string } | null;
      }>(res);
      if (!res.ok || !payload?.success) {
        throw new Error(payload?.error?.message || 'Could not submit feedback. Please try again.');
      }
      const forwarded = payload.data?.emailForwarded === true;
      if (!forwarded) {
        const subject = encodeURIComponent(
          `[IntelKit Feedback] ${feedbackCategory}${feedbackRating ? ` (${feedbackRating}/5)` : ''}`,
        );
        const bodyText = encodeURIComponent(trimmed);
        setFeedbackMailtoHref(`mailto:raj2010arpit@gmail.com?subject=${subject}&body=${bodyText}`);
      }
      setFeedbackMessage('');
      setFeedbackRating(null);
      setFeedbackCategory('General Feedback');
      setFeedbackSuccess(
        forwarded
          ? 'Thank you! Your feedback has been automatically sent to raj2010arpit@gmail.com.'
          : 'Thank you! Your feedback has been saved.',
      );
    } catch (err) {
      const subject = encodeURIComponent(
        `[IntelKit Feedback] ${feedbackCategory}${feedbackRating ? ` (${feedbackRating}/5)` : ''}`,
      );
      const bodyText = encodeURIComponent(trimmed);
      setFeedbackMailtoHref(`mailto:raj2010arpit@gmail.com?subject=${subject}&body=${bodyText}`);
      setFeedbackError(err instanceof Error ? err.message : 'Failed to submit feedback.');
    } finally {
      setSendingFeedback(false);
    }
  }

  const inputStyle = {
    height: '42px',
    padding: '0 12px',
    borderRadius: '9px',
    border: '1px solid #D5E0D9',
    fontSize: '13px',
    color: '#11221C',
    background: '#FFFFFF',
    width: '100%',
  } as const;

  const primaryBtnStyle = (disabled: boolean) =>
    ({
      display: 'inline-flex',
      alignItems: 'center',
      gap: '8px',
      padding: '10px 16px',
      borderRadius: '9px',
      border: 'none',
      background: '#063D2E',
      color: '#FFFFFF',
      fontSize: '13px',
      fontWeight: 700,
      cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.6 : 1,
    }) as const;

  return (
    <div style={{ display: 'grid', gap: '20px', maxWidth: '820px' }}>
      {/* 1. Reminder & Notification Preferences */}
      <section
        id="notifications"
        className="panel"
        aria-labelledby="notifications-heading"
        style={{ display: 'grid', gap: '14px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '11px',
                background: notificationsEnabled ? '#EAF7F1' : '#F1F5F9',
                color: '#063D2E',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              {notificationsEnabled ? <BellRing size={20} aria-hidden="true" /> : <BellOff size={20} aria-hidden="true" />}
            </div>
            <div>
              <h2 id="notifications-heading" style={{ margin: 0, fontSize: '16px', color: '#063D2E' }}>
                Reminder &amp; Notification Preferences
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#3F524A' }}>
                Control deadline reminders and notification emails{userEmail ? ` for ${userEmail}` : ''}.
              </p>
            </div>
          </div>

          <span
            style={{
              padding: '5px 12px',
              borderRadius: '999px',
              fontSize: '12px',
              fontWeight: 700,
              background: notificationsEnabled ? '#EAF7F1' : '#F3F4F6',
              color: notificationsEnabled ? '#063D2E' : '#374151',
              border: `1px solid ${notificationsEnabled ? '#C8E8D8' : '#D1D5DB'}`,
            }}
          >
            {loadingAuth ? 'Checking…' : notificationsEnabled ? 'Subscribed' : 'Unsubscribed'}
          </span>
        </div>

        <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.6, color: '#3F524A' }}>
          Every reminder notification includes a one-click unsubscribe link. You can opt out or re-enable reminder notifications here at any time.
        </p>

        {prefError && (
          <div role="alert" style={{ padding: '10px 12px', borderRadius: '9px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '13px' }}>
            {prefError}
          </div>
        )}
        {prefMessage && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '9px', background: '#EAF7F1', border: '1px solid #C8E8D8', color: '#063D2E', fontSize: '13px' }}>
            <CheckCircle2 size={16} aria-hidden="true" /> {prefMessage}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <button
            type="button"
            onClick={handleToggleNotifications}
            disabled={loadingAuth || savingPref || !userEmail}
            aria-busy={savingPref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 16px',
              borderRadius: '9px',
              border: '1px solid #063D2E',
              background: notificationsEnabled ? '#FFFFFF' : '#063D2E',
              color: notificationsEnabled ? '#063D2E' : '#FFFFFF',
              fontSize: '13px',
              fontWeight: 700,
              cursor: loadingAuth || savingPref || !userEmail ? 'not-allowed' : 'pointer',
              opacity: loadingAuth || !userEmail ? 0.65 : 1,
            }}
          >
            {notificationsEnabled ? <BellOff size={16} aria-hidden="true" /> : <BellRing size={16} aria-hidden="true" />}
            {savingPref
              ? 'Updating…'
              : notificationsEnabled
                ? 'Unsubscribe from reminder notifications'
                : 'Re-enable reminder notifications'}
          </button>

          <Link
            href="/reminders"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              fontWeight: 700,
              color: '#063D2E',
              textDecoration: 'underline',
            }}
          >
            Manage Smart Reminders <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* 2. Change Email ID */}
      <section
        id="change-email"
        className="panel"
        aria-labelledby="change-email-heading"
        style={{ display: 'grid', gap: '14px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '11px',
              background: '#EAF7F1',
              color: '#063D2E',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <Mail size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 id="change-email-heading" style={{ margin: 0, fontSize: '16px', color: '#063D2E' }}>
              Change Email Address
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#3F524A' }}>
              {userEmail ? `Current email: ${userEmail}` : 'Sign in to update your email address.'}
            </p>
          </div>
        </div>

        {emailError && (
          <div role="alert" style={{ padding: '10px 12px', borderRadius: '9px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '13px' }}>
            {emailError}
          </div>
        )}
        {emailMessage && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '9px', background: '#EAF7F1', border: '1px solid #C8E8D8', color: '#063D2E', fontSize: '13px' }}>
            <CheckCircle2 size={16} aria-hidden="true" /> {emailMessage}
          </div>
        )}

        <form onSubmit={handleChangeEmail} style={{ display: 'grid', gap: '12px', maxWidth: '400px' }}>
          <div style={{ display: 'grid', gap: '6px' }}>
            <label htmlFor="new-email-input" style={{ fontSize: '12px', fontWeight: 700, color: '#11221C' }}>
              New email address
            </label>
            <input
              id="new-email-input"
              type="email"
              autoComplete="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="new-email@example.com"
              disabled={loadingAuth || savingEmail || !userEmail}
              style={inputStyle}
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={loadingAuth || savingEmail || !userEmail}
              aria-busy={savingEmail}
              style={primaryBtnStyle(loadingAuth || savingEmail || !userEmail)}
            >
              {savingEmail ? 'Sending verification…' : 'Update email address'}
            </button>
          </div>
        </form>
      </section>

      {/* 3. Change Password */}
      <section
        id="change-password"
        className="panel"
        aria-labelledby="change-password-heading"
        style={{ display: 'grid', gap: '14px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '11px',
              background: '#EAF7F1',
              color: '#063D2E',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <LockKeyhole size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 id="change-password-heading" style={{ margin: 0, fontSize: '16px', color: '#063D2E' }}>
              Change Password
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#3F524A' }}>
              Choose a strong password with at least 8 characters.
            </p>
          </div>
        </div>

        {passwordError && (
          <div role="alert" style={{ padding: '10px 12px', borderRadius: '9px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '13px' }}>
            {passwordError}
          </div>
        )}
        {passwordMessage && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', borderRadius: '9px', background: '#EAF7F1', border: '1px solid #C8E8D8', color: '#063D2E', fontSize: '13px' }}>
            <CheckCircle2 size={16} aria-hidden="true" /> {passwordMessage}
          </div>
        )}

        <form onSubmit={handleChangePassword} style={{ display: 'grid', gap: '12px', maxWidth: '400px' }}>
          <div style={{ display: 'grid', gap: '6px' }}>
            <label htmlFor="settings-new-password" style={{ fontSize: '12px', fontWeight: 700, color: '#11221C' }}>
              New password
            </label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                id="settings-new-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                disabled={loadingAuth || savingPassword || !userEmail}
                style={{ ...inputStyle, paddingRight: '40px' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                style={{
                  position: 'absolute',
                  right: '8px',
                  border: 0,
                  background: 'transparent',
                  color: '#3F524A',
                  display: 'grid',
                  placeItems: 'center',
                  padding: '4px',
                  cursor: 'pointer',
                }}
              >
                {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gap: '6px' }}>
            <label htmlFor="settings-confirm-password" style={{ fontSize: '12px', fontWeight: 700, color: '#11221C' }}>
              Confirm new password
            </label>
            <input
              id="settings-confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={8}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              disabled={loadingAuth || savingPassword || !userEmail}
              style={inputStyle}
            />
          </div>

          <div>
            <button
              type="submit"
              disabled={loadingAuth || savingPassword || !userEmail}
              aria-busy={savingPassword}
              style={primaryBtnStyle(loadingAuth || savingPassword || !userEmail)}
            >
              {savingPassword ? 'Updating password…' : 'Update password'}
            </button>
          </div>
        </form>
      </section>

      {/* 4. Send Product Feedback */}
      <section
        id="feedback"
        className="panel"
        aria-labelledby="feedback-heading"
        style={{ display: 'grid', gap: '14px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '11px',
              background: '#EAF7F1',
              color: '#063D2E',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <MessageSquarePlus size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 id="feedback-heading" style={{ margin: 0, fontSize: '16px', color: '#063D2E' }}>
              Send Product Feedback
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#3F524A' }}>
              Share bug reports, feature ideas, or design suggestions to help improve IntelKit.
            </p>
          </div>
        </div>

        {feedbackError && (
          <div role="alert" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', padding: '10px 12px', borderRadius: '9px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '13px' }}>
            <span>{feedbackError}</span>
            {feedbackMailtoHref && (
              <a
                href={feedbackMailtoHref}
                style={{ color: '#991B1B', fontWeight: 700, textDecoration: 'underline' }}
              >
                Send via email to raj2010arpit@gmail.com
              </a>
            )}
          </div>
        )}
        {feedbackSuccess && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', padding: '10px 12px', borderRadius: '9px', background: '#EAF7F1', border: '1px solid #C8E8D8', color: '#063D2E', fontSize: '13px' }}>
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>{feedbackSuccess}</span>
            {feedbackMailtoHref && (
              <a
                href={feedbackMailtoHref}
                style={{ color: '#063D2E', fontWeight: 700, textDecoration: 'underline' }}
              >
                Also email raj2010arpit@gmail.com directly
              </a>
            )}
          </div>
        )}

        <form onSubmit={handleSubmitFeedback} style={{ display: 'grid', gap: '12px', maxWidth: '520px' }}>
          <div style={{ display: 'grid', gap: '6px' }}>
            <label htmlFor="feedback-category" style={{ fontSize: '12px', fontWeight: 700, color: '#11221C' }}>
              Category
            </label>
            <select
              id="feedback-category"
              value={feedbackCategory}
              onChange={(e) => setFeedbackCategory(e.target.value as FeedbackCategory)}
              disabled={loadingAuth || sendingFeedback || !userEmail}
              style={inputStyle}
            >
              {FEEDBACK_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gap: '6px' }}>
            <span id="feedback-rating-label" style={{ fontSize: '12px', fontWeight: 700, color: '#11221C' }}>
              Rating (optional)
            </span>
            <div role="group" aria-labelledby="feedback-rating-label" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {[1, 2, 3, 4, 5].map((value) => {
                const selected = feedbackRating === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`Rate ${value} out of 5`}
                    disabled={loadingAuth || sendingFeedback || !userEmail}
                    onClick={() => setFeedbackRating(selected ? null : value)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '7px 12px',
                      borderRadius: '8px',
                      border: `1px solid ${selected ? '#063D2E' : '#D5E0D9'}`,
                      background: selected ? '#063D2E' : '#FFFFFF',
                      color: selected ? '#FFFFFF' : '#11221C',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: loadingAuth || sendingFeedback || !userEmail ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <Star size={14} aria-hidden="true" fill={selected ? 'currentColor' : 'none'} />
                    {value}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'grid', gap: '6px' }}>
            <label htmlFor="feedback-message" style={{ fontSize: '12px', fontWeight: 700, color: '#11221C' }}>
              Your feedback
            </label>
            <textarea
              id="feedback-message"
              required
              minLength={3}
              maxLength={2000}
              rows={4}
              value={feedbackMessage}
              onChange={(e) => setFeedbackMessage(e.target.value)}
              placeholder="Tell us what works well or what we can improve…"
              disabled={loadingAuth || sendingFeedback || !userEmail}
              style={{
                padding: '10px 12px',
                borderRadius: '9px',
                border: '1px solid #D5E0D9',
                fontSize: '13px',
                color: '#11221C',
                background: '#FFFFFF',
                width: '100%',
                resize: 'vertical',
                lineHeight: 1.5,
              }}
            />
          </div>

          <div>
            <button
              type="submit"
              disabled={loadingAuth || sendingFeedback || !userEmail}
              aria-busy={sendingFeedback}
              style={primaryBtnStyle(loadingAuth || sendingFeedback || !userEmail)}
            >
              {sendingFeedback ? 'Sending feedback…' : 'Submit feedback'}
            </button>
          </div>
        </form>
      </section>

      {/* 5. Permanently Delete My Account Data */}
      <section
        id="data-deletion"
        className="panel"
        aria-labelledby="data-deletion-heading"
        style={{ display: 'grid', gap: '14px', borderColor: '#FECACA' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '11px',
              background: '#FEF2F2',
              color: '#991B1B',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <Trash2 size={20} aria-hidden="true" />
          </div>
          <div>
            <h2 id="data-deletion-heading" style={{ margin: 0, fontSize: '16px', color: '#991B1B' }}>
              Permanently Delete My Account Data
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#3F524A' }}>
              Permanently delete your account and all associated workspace data.
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            padding: '12px 14px',
            borderRadius: '10px',
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            color: '#7F1D1D',
            fontSize: '13px',
            lineHeight: 1.6,
          }}
        >
          <AlertTriangle size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>What will be deleted:</strong> Your profile, saved opportunities, application tracker entries, deadline reminders, notification history, AI fit reports, community submissions, and authentication account. This action is permanent and cannot be undone.
          </div>
        </div>

        {deleteError && (
          <div role="alert" style={{ padding: '10px 12px', borderRadius: '9px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '13px' }}>
            {deleteError}
          </div>
        )}

        <div style={{ display: 'grid', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
            <input
              id="confirm-account-deletion"
              type="checkbox"
              checked={confirmChecked}
              onChange={(e) => setConfirmChecked(e.target.checked)}
              disabled={deleting || !userEmail}
              style={{
                width: '18px',
                height: '18px',
                marginTop: '2px',
                accentColor: '#991B1B',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            />
            <label
              htmlFor="confirm-account-deletion"
              style={{ fontSize: '13px', color: '#11221C', lineHeight: 1.5, cursor: 'pointer' }}
            >
              I understand that deleting my account permanently removes all my saved data and cannot be reversed.
            </label>
          </div>

          <div style={{ display: 'grid', gap: '6px', maxWidth: '320px' }}>
            <label htmlFor="confirm-delete-text" style={{ fontSize: '12px', fontWeight: 700, color: '#11221C' }}>
              Type DELETE to confirm
            </label>
            <input
              id="confirm-delete-text"
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              disabled={deleting || !userEmail}
              autoComplete="off"
              style={inputStyle}
            />
          </div>

          <div>
            <button
              type="button"
              onClick={handleDeleteAccount}
              disabled={loadingAuth || deleting || !userEmail || !confirmChecked || confirmText.trim().toUpperCase() !== 'DELETE'}
              aria-busy={deleting}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 16px',
                borderRadius: '9px',
                border: 'none',
                background: '#991B1B',
                color: '#FFFFFF',
                fontSize: '13px',
                fontWeight: 700,
                cursor:
                  loadingAuth || deleting || !userEmail || !confirmChecked || confirmText.trim().toUpperCase() !== 'DELETE'
                    ? 'not-allowed'
                    : 'pointer',
                opacity:
                  loadingAuth || deleting || !userEmail || !confirmChecked || confirmText.trim().toUpperCase() !== 'DELETE'
                    ? 0.55
                    : 1,
              }}
            >
              <Trash2 size={16} aria-hidden="true" />
              {deleting ? 'Deleting account…' : 'Permanently delete my account & data'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
