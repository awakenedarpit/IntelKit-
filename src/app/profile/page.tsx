'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Save,
  UserRound,
  FileText,
  Linkedin,
  Github,
  Globe,
  MapPin,
  Phone,
  Briefcase,
  Edit3,
  Sparkles,
  ArrowRight,
  Plus,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { toExternalUrl } from '@/lib/safe-fetch';
import ResumeImportCard, { ProfileRichSections } from '@/components/resume-import-card';
import ProfileExtendedEditor from '@/components/profile-extended-editor';
import type { ExtendedUserProfile } from '@/lib/types';

export default function Profile() {
  const [name, setName] = useState('');
  const [education, setEducation] = useState('');
  const [skills, setSkills] = useState('');
  const [interests, setInterests] = useState('');
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saveError, setSaveError] = useState('');

  // Extended profile fields
  const [extProfile, setExtProfile] = useState<ExtendedUserProfile | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [isEditingExtended, setIsEditingExtended] = useState(false);
  const extendedSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        const supabase = createClient();
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) throw new Error('Please sign in again.');
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();
        if (error) throw error;
        if (!active) return;
        const fullName =
          data?.full_name ||
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          '';
        setName(fullName);
        setEducation(data?.education || '');
        setSkills(data?.skills || '');
        setInterests(data?.interests || '');

        setExtProfile({
          id: user.id,
          full_name: fullName,
          education: data?.education || '',
          skills: data?.skills || '',
          interests: data?.interests || '',
          headline: data?.headline || '',
          phone: data?.phone || '',
          location: data?.location || '',
          linkedin_url: data?.linkedin_url || '',
          github_url: data?.github_url || '',
          portfolio_url: data?.portfolio_url || '',
          education_details: Array.isArray(data?.education_details) ? data.education_details : [],
          skills_breakdown: data?.skills_breakdown || {},
          projects: Array.isArray(data?.projects) ? data.projects : [],
          experience: Array.isArray(data?.experience) ? data.experience : [],
          certifications: Array.isArray(data?.certifications) ? data.certifications : [],
          achievements: Array.isArray(data?.achievements) ? data.achievements : [],
        });
      } catch (error) {
        if (active)
          setSaveError(
            error instanceof Error
              ? error.message
              : 'Could not load profile. Run the Supabase migration first.'
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadProfile();
    return () => {
      active = false;
    };
  }, []);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError('');
    setSaved(false);
    try {
      const supabase = createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('Please sign in again.');
      const cleanName = name.trim();
      const { error: profileError } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            full_name: cleanName,
            education: education.trim(),
            skills: skills.trim(),
            interests: interests.trim(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      if (profileError) throw profileError;
      const { error: authUpdateError } = await supabase.auth.updateUser({
        data: { full_name: cleanName },
      });
      if (authUpdateError) throw authUpdateError;
      setExtProfile(prev => ({
        ...(prev ?? { id: user.id, full_name: cleanName, education: '', skills: '', interests: '' }),
        full_name: cleanName,
        education: education.trim(),
        skills: skills.trim(),
        interests: interests.trim(),
      }));
      setSaved(true);
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Could not save your profile. Check the Supabase migration and try again.'
      );
    }
  }

  function handleImportComplete(updated: Partial<ExtendedUserProfile>) {
    // Immediately reflect imported data in form fields and rich profile sections
    if (typeof updated.full_name === 'string') setName(updated.full_name);
    if (typeof updated.education === 'string') setEducation(updated.education);
    if (typeof updated.skills === 'string') setSkills(updated.skills);
    if (typeof updated.interests === 'string') setInterests(updated.interests);
    setExtProfile(prev =>
      prev ? { ...prev, ...updated } : ({ id: '', full_name: '', education: '', skills: '', interests: '', ...updated } as ExtendedUserProfile)
    );
    setSaveError('');
    setSaved(true);
  }

  const hasSkillsBreakdown = Boolean(
    extProfile?.skills_breakdown &&
      Object.values(extProfile.skills_breakdown).some(arr => Array.isArray(arr) && arr.length > 0)
  );
  const readinessAreas = [
    {
      key: 'name',
      label: 'Name & Headline',
      done: Boolean(name.trim() && (extProfile?.headline?.trim() || name.trim())),
      action: () => {
        setIsEditingExtended(true);
        extendedSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    },
    {
      key: 'links',
      label: 'Links & Contact',
      done: Boolean(
        extProfile?.linkedin_url ||
          extProfile?.github_url ||
          extProfile?.portfolio_url ||
          extProfile?.location ||
          extProfile?.phone
      ),
      action: () => {
        setIsEditingExtended(true);
        extendedSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    },
    {
      key: 'education',
      label: 'Education',
      done: Boolean(education.trim() || (extProfile?.education_details && extProfile.education_details.length > 0)),
      action: () => {
        setIsEditingExtended(true);
        extendedSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    },
    {
      key: 'skills',
      label: 'Technical Skills',
      done: Boolean(skills.trim() || hasSkillsBreakdown),
      action: () => {
        setIsEditingExtended(true);
        extendedSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    },
    {
      key: 'projects',
      label: 'Projects',
      done: Boolean(extProfile?.projects && extProfile.projects.length > 0),
      action: () => {
        setIsEditingExtended(true);
        extendedSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    },
    {
      key: 'experience',
      label: 'Experience',
      done: Boolean(extProfile?.experience && extProfile.experience.length > 0),
      action: () => {
        setIsEditingExtended(true);
        extendedSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    },
    {
      key: 'certs',
      label: 'Certifications & Activities',
      done: Boolean(
        (extProfile?.certifications && extProfile.certifications.length > 0) ||
          (extProfile?.achievements && extProfile.achievements.length > 0)
      ),
      action: () => {
        setIsEditingExtended(true);
        extendedSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    },
  ];
  const completedCount = readinessAreas.filter(a => a.done).length;
  const completenessPct = Math.round((completedCount / readinessAreas.length) * 100);
  const missingAreas = readinessAreas.filter(a => !a.done);

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR STORY, YOUR NEXT STEP</div>
          <h1>Student profile</h1>
          <p>Your profile is saved securely to your account and available across devices.</p>
        </div>

        {/* Import from Resume CTA in page heading */}
        <button
          type="button"
          className="button button-secondary profile-import-btn"
          onClick={() => setShowImport(v => !v)}
          aria-expanded={showImport}
        >
          <FileText size={15} />
          {showImport ? 'Hide import' : 'Import from Resume'}
        </button>
      </div>

      {/* Resume Import Card */}
      {showImport && (
        <div className="profile-import-section">
          <ResumeImportCard
            existingProfile={extProfile}
            onImportComplete={handleImportComplete}
            onClose={() => setShowImport(false)}
          />
        </div>
      )}

      {/* ── Profile Completeness & AI Fit-Readiness Card ── */}
      {!loading && (
        <section
          className="panel"
          aria-label="Profile Completeness and AI Fit-Readiness"
          style={{ marginBottom: 20, padding: '18px 20px' }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              flexWrap: 'wrap',
              marginBottom: 10,
            }}
          >
            <div>
              <div className="eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={12} /> AI FIT-READINESS
              </div>
              <h2 style={{ margin: '4px 0 2px', fontSize: 16, fontWeight: 800, color: '#11221C' }}>
                Profile completeness: {completenessPct}%
              </h2>
              <p style={{ margin: 0, fontSize: 12, color: '#4B5E56' }}>
                {completenessPct >= 85
                  ? 'Your profile is rich and ready for accurate AI Fit Reports.'
                  : `${completedCount} of ${readinessAreas.length} sections completed. Add missing details for sharper AI Fit scoring.`}
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {missingAreas.length > 0 && (
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => {
                    setShowImport(true);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  <FileText size={14} /> Quick-fill via Resume
                </button>
              )}
              <Link href="/ai-reports" className="button button-primary">
                <Sparkles size={14} /> AI Fit Reports <ArrowRight size={14} />
              </Link>
            </div>
          </div>

          <div
            role="progressbar"
            aria-valuenow={completenessPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Profile completeness ${completenessPct}%`}
            style={{
              height: 8,
              width: '100%',
              background: '#E6EFEA',
              borderRadius: 999,
              overflow: 'hidden',
              marginBottom: missingAreas.length > 0 ? 12 : 0,
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${completenessPct}%`,
                background: completenessPct >= 70 ? '#0E7A56' : '#20BF7A',
                borderRadius: 999,
                transition: 'width 0.3s ease',
              }}
            />
          </div>

          {missingAreas.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#4B5E56' }}>Missing:</span>
              {missingAreas.map(area => (
                <button
                  key={area.key}
                  type="button"
                  onClick={area.action}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '4px 10px',
                    borderRadius: 999,
                    border: '1px solid #C8E8D8',
                    background: '#F4FBF7',
                    color: '#063D2E',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={11} /> {area.label}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="profile-layout">
        <div>
          {/* ── Basic Info Form ── */}
          <section className="panel profile-form">
            <div className="panel-title">
              <div className="profile-avatar">
                <UserRound />
              </div>
              <div>
                <h2>Your profile</h2>
                <p>Basic information and career interests</p>
              </div>
            </div>

            {/* Contact / social links quick-view if available */}
            {extProfile && (extProfile.headline || extProfile.phone || extProfile.location) && (
              <div className="profile-quick-info">
                {extProfile.headline && (
                  <span className="profile-quick-pill">
                    <Briefcase size={12} /> {extProfile.headline}
                  </span>
                )}
                {extProfile.location && (
                  <span className="profile-quick-pill">
                    <MapPin size={12} /> {extProfile.location}
                  </span>
                )}
                {extProfile.phone && (
                  <span className="profile-quick-pill">
                    <Phone size={12} /> {extProfile.phone}
                  </span>
                )}
                {extProfile.linkedin_url && (
                  <a
                    href={toExternalUrl(extProfile.linkedin_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="profile-quick-pill profile-quick-link"
                  >
                    <Linkedin size={12} /> LinkedIn
                  </a>
                )}
                {extProfile.github_url && (
                  <a
                    href={toExternalUrl(extProfile.github_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="profile-quick-pill profile-quick-link"
                  >
                    <Github size={12} /> GitHub
                  </a>
                )}
                {extProfile.portfolio_url && (
                  <a
                    href={toExternalUrl(extProfile.portfolio_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="profile-quick-pill profile-quick-link"
                  >
                    <Globe size={12} /> Portfolio
                  </a>
                )}
              </div>
            )}

            <form onSubmit={saveProfile}>
              <label>
                Display name
                <input
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Your name"
                  disabled={loading}
                />
              </label>
              <label>
                Education / current stage
                <input
                  value={education}
                  onChange={e => setEducation(e.target.value)}
                  placeholder="e.g. B.Tech Computer Science, 2nd year"
                  disabled={loading}
                />
              </label>
              <label>
                Skills <span>Separate with commas</span>
                <textarea
                  value={skills}
                  onChange={e => setSkills(e.target.value)}
                  placeholder="Python, React, UI design, public speaking"
                  rows={3}
                  disabled={loading}
                />
              </label>
              <label>
                Interests and goals
                <textarea
                  value={interests}
                  onChange={e => setInterests(e.target.value)}
                  placeholder="Hackathons, AI research, open source, internships…"
                  rows={3}
                  disabled={loading}
                />
              </label>
              <button className="button button-primary" type="submit" disabled={loading}>
                <Save size={16} /> Save profile
              </button>
              {saved && (
                <p className="success-note">
                  <CheckCircle2 size={15} /> Profile saved to your account.
                </p>
              )}
              {saveError && (
                <p className="error-note" role="alert">
                  {saveError}
                </p>
              )}
            </form>
          </section>

          {/* ── Extended Profile Details (edit manually or after resume import) ── */}
          <div ref={extendedSectionRef} style={{ marginTop: 18 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 10,
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#11221C' }}>
                  Extended Profile Details
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: 11, color: '#5E736A' }}>
                  Links, education, technical skills, projects, experience, certifications &amp; activities
                </p>
              </div>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setIsEditingExtended(v => !v)}
                disabled={loading}
                aria-expanded={isEditingExtended}
              >
                <Edit3 size={14} />
                {isEditingExtended ? 'View details' : 'Edit details'}
              </button>
            </div>

            {isEditingExtended ? (
              <ProfileExtendedEditor
                profile={extProfile}
                onSaved={updated => {
                  handleImportComplete(updated);
                  setIsEditingExtended(false);
                }}
                onCancel={() => setIsEditingExtended(false)}
              />
            ) : (
              extProfile && <ProfileRichSections profile={extProfile} />
            )}
          </div>
        </div>

        <aside className="panel profile-aside">
          <div className="eyebrow">PROFILE CHECKLIST</div>
          <h3>Build a profile that works for you</h3>
          <p>More context helps you reflect on your goals and evaluate opportunities.</p>
          <ul>
            <li>
              <CheckCircle2 size={16} /> Add your education
            </li>
            <li>
              <CheckCircle2 size={16} /> List your strongest skills
            </li>
            <li>
              <CheckCircle2 size={16} /> Share your interests
            </li>
            <li>
              <CheckCircle2 size={16} /> Keep your resume up to date
            </li>
            <li style={{ color: extProfile?.projects?.length ? 'var(--violet)' : undefined }}>
              <CheckCircle2 size={16} /> Add projects from resume
            </li>
            <li style={{ color: extProfile?.experience?.length ? 'var(--violet)' : undefined }}>
              <CheckCircle2 size={16} /> Import experience history
            </li>
          </ul>

          <div className="profile-aside-import-cta">
            <p className="profile-aside-import-label">Speed up your profile with AI</p>
            <button
              type="button"
              className="button button-secondary button-full"
              onClick={() => { setShowImport(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            >
              <FileText size={14} /> Import from Resume
            </button>
          </div>
        </aside>
      </div>
    </>
  );
}
