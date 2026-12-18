'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  X,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Globe,
  Tag,
  FileText,
  ArrowRight,
  Loader2,
  Check
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Opportunity } from '@/lib/types';

interface SubmitOpportunityModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitted?: (opportunity?: Opportunity) => void;
  currentUser?: { id: string } | null;
}

interface DuplicateOpportunityPreview {
  id: string;
  title: string;
  organization: string;
  url?: string;
  category?: string;
}

const CATEGORIES = [
  'Internship',
  'Hackathon',
  'Open Source',
  'Fellowship',
  'Research',
  'Scholarship',
  'Competition',
  'Full-time'
];

type ProgressStage = 'idle' | 'fetching' | 'extracting' | 'validating' | 'done' | 'error';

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

function prepareUrl(raw: string): { valid: boolean; url: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, url: '', error: 'Please enter a valid opportunity URL.' };
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { valid: false, url: withProtocol, error: 'URL must use http:// or https://' };
    }
    if (['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(parsed.hostname)) {
      return { valid: false, url: withProtocol, error: 'Please enter a publicly reachable URL, not a local address.' };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return { valid: false, url: trimmed, error: 'Please enter a valid URL including http:// or https://' };
  }
}

export function SubmitOpportunityModal({ isOpen, onClose, onSubmitted, currentUser }: SubmitOpportunityModalProps) {
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('Internship');
  const [notes, setNotes] = useState('');
  const [stage, setStage] = useState<ProgressStage>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdOpportunity, setCreatedOpportunity] = useState<Opportunity | null>(null);
  const [duplicateOpportunity, setDuplicateOpportunity] = useState<DuplicateOpportunityPreview | null>(null);
  const [user, setUser] = useState<{ id: string } | null>(currentUser ?? null);
  const [checkingAuth, setCheckingAuth] = useState(false);

  // Sync user & reset transient modal state when opened
  useEffect(() => {
    if (!isOpen) return;

    setStage('idle');
    setErrorMessage(null);
    setCreatedOpportunity(null);
    setDuplicateOpportunity(null);

    if (currentUser !== undefined) {
      setUser(currentUser);
      setCheckingAuth(false);
      return;
    }

    let active = true;
    setCheckingAuth(true);
    async function checkUser() {
      try {
        const supabase = createClient();
        const { data: { user: u } } = await supabase.auth.getUser();
        if (active) setUser(u ? { id: u.id } : null);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setCheckingAuth(false);
      }
    }
    void checkUser();
    return () => { active = false; };
  }, [isOpen, currentUser]);

  // Handle escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && stage !== 'fetching' && stage !== 'extracting' && stage !== 'validating') {
        onClose();
      }
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, stage, onClose]);

  if (!isOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setDuplicateOpportunity(null);

    const check = prepareUrl(url);
    if (!check.valid) {
      setErrorMessage(check.error || 'Please enter a valid opportunity URL.');
      return;
    }

    if (!user) {
      setErrorMessage('Please sign in to submit an opportunity to the community pool.');
      return;
    }

    setStage('fetching');

    const timer1 = setTimeout(() => {
      setStage('extracting');
    }, 1200);

    const timer2 = setTimeout(() => {
      setStage('validating');
    }, 2500);

    try {
      const res = await fetch('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: check.url,
          category,
          notes: notes.trim()
        })
      });

      clearTimeout(timer1);
      clearTimeout(timer2);

      const payload = await res.json().catch(() => null);

      if (!res.ok) {
        if (res.status === 409 && payload?.duplicate && payload?.existingOpportunity) {
          setDuplicateOpportunity(payload.existingOpportunity as DuplicateOpportunityPreview);
        }
        const msg =
          payload?.message ||
          payload?.error ||
          (res.status === 401
            ? 'Your session expired. Please sign in again to submit an opportunity.'
            : 'Failed to process opportunity submission.');
        throw new Error(msg);
      }

      setStage('done');
      if (payload?.opportunity) {
        setCreatedOpportunity(payload.opportunity as Opportunity);
      }

      if (onSubmitted) {
        onSubmitted(payload?.opportunity as Opportunity | undefined);
      }
    } catch (err) {
      clearTimeout(timer1);
      clearTimeout(timer2);
      setStage('error');
      setErrorMessage(err instanceof Error ? err.message : 'Error processing submission.');
    }
  }

  function handleReset() {
    setUrl('');
    setCategory('Internship');
    setNotes('');
    setStage('idle');
    setErrorMessage(null);
    setCreatedOpportunity(null);
    setDuplicateOpportunity(null);
  }

  const isProcessing = stage === 'fetching' || stage === 'extracting' || stage === 'validating';

  return (
    <div className="modal-backdrop" onClick={isProcessing ? undefined : onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-head">
          <div className="modal-title-wrap">
            <div className="modal-icon-badge">
              <Upload size={18} />
            </div>
            <div>
              <span className="eyebrow">COMMUNITY POOL</span>
              <h2 id="modal-title">Submit an Opportunity</h2>
            </div>
          </div>
          {!isProcessing && (
            <button className="modal-close-btn" onClick={onClose} aria-label="Close modal">
              <X size={18} />
            </button>
          )}
        </div>

        {stage === 'done' ? (
          <div className="modal-success-view">
            <div className="success-icon-badge">
              <CheckCircle2 size={36} />
            </div>
            <h3>Opportunity Added to Community Pool!</h3>
            <p>
              IntelKit has extracted and verified the listing details. It is now live in the
              public community pool for fellow builders and students.
            </p>

            {createdOpportunity && (
              <div className="modal-opp-preview">
                <span className="soft-tag">{createdOpportunity.category}</span>
                <b>{createdOpportunity.title}</b>
                <small>{createdOpportunity.organization}</small>
                {createdOpportunity.url && (
                  <a
                    href={toExternalUrl(createdOpportunity.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-link"
                    style={{ marginTop: 6, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    Official link <ArrowRight size={13} />
                  </a>
                )}
              </div>
            )}

            <div className="modal-success-actions">
              {createdOpportunity ? (
                <Link
                  href={`/opportunities/${encodeURIComponent(createdOpportunity.id)}`}
                  className="button button-primary"
                  onClick={onClose}
                >
                  View listing & fit report <ArrowRight size={15} />
                </Link>
              ) : (
                <button className="button button-primary" onClick={onClose}>
                  Done
                </button>
              )}
              <button className="button button-secondary" onClick={handleReset}>
                Submit another
              </button>
            </div>
          </div>
        ) : isProcessing ? (
          <div className="modal-progress-view">
            <div className="progress-spinner-wrap">
              <Sparkles size={32} className="spin-slow text-mint" />
            </div>
            <h3>IntelKit Agent at Work</h3>
            <p>Our extraction pipeline is reading the page and generating structured criteria.</p>

            <div className="extraction-steps-list">
              <div className={`step-item ${stage === 'fetching' ? 'active' : 'completed'}`}>
                <div className="step-indicator">
                  {stage === 'fetching' ? <Loader2 size={13} className="spin" /> : <Check size={13} />}
                </div>
                <span>Fetching webpage content & metadata</span>
              </div>

              <div className={`step-item ${stage === 'extracting' ? 'active' : stage === 'validating' ? 'completed' : 'pending'}`}>
                <div className="step-indicator">
                  {stage === 'extracting' ? <Loader2 size={13} className="spin" /> : stage === 'validating' ? <Check size={13} /> : '2'}
                </div>
                <span>AI extracting opportunity details & eligibility</span>
              </div>

              <div className={`step-item ${stage === 'validating' ? 'active' : 'pending'}`}>
                <div className="step-indicator">
                  {stage === 'validating' ? <Loader2 size={13} className="spin" /> : '3'}
                </div>
                <span>Validating requirements and publishing to community pool</span>
              </div>
            </div>

            <small className="progress-note">
              Please keep this window open while the listing is verified.
            </small>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="modal-form">
            <p className="modal-intro-text">
              Share a high-quality internship, hackathon, or open-source program. IntelKit will
              crawl the URL and parse requirements automatically.
            </p>

            {errorMessage && (
              <div className="fit-error-alert" role="alert">
                <AlertTriangle size={16} />
                <div>
                  <span>{errorMessage}</span>
                  {duplicateOpportunity && (
                    <div style={{ marginTop: 6 }}>
                      <Link
                        href={`/opportunities/${encodeURIComponent(duplicateOpportunity.id)}`}
                        className="text-link"
                        onClick={onClose}
                      >
                        View existing listing <ArrowRight size={13} />
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            )}

            {!checkingAuth && !user && (
              <div className="fit-auth-callout" style={{ margin: '10px 0' }}>
                <p>You must be signed in to submit an opportunity.</p>
                <Link href="/login" className="button button-secondary" style={{ marginTop: 8 }}>
                  Sign In <ArrowRight size={14} />
                </Link>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="opp-url">
                <Globe size={14} />
                <span>Opportunity URL *</span>
              </label>
              <input
                id="opp-url"
                type="text"
                inputMode="url"
                required
                placeholder="https://company.com/careers/internship-2027"
                value={url}
                onChange={e => setUrl(e.target.value)}
                disabled={!checkingAuth && !user}
              />
              <span className="field-hint">Direct link to official posting, application page, or announcement</span>
            </div>

            <div className="form-field">
              <label htmlFor="opp-category">
                <Tag size={14} />
                <span>Category *</span>
              </label>
              <select
                id="opp-category"
                value={category}
                onChange={e => setCategory(e.target.value)}
                disabled={!checkingAuth && !user}
              >
                {CATEGORIES.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="opp-notes">
                <FileText size={14} />
                <span>Notes & Context (Optional)</span>
              </label>
              <textarea
                id="opp-notes"
                rows={3}
                placeholder="e.g. Requires React & Python, stipend ₹40,000/mo, deadline in 2 weeks"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                disabled={!checkingAuth && !user}
              />
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="button button-light"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="button button-primary"
                disabled={checkingAuth || !user || !url.trim()}
              >
                <Sparkles size={16} />
                {checkingAuth ? 'Checking session...' : 'Extract & Publish'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
