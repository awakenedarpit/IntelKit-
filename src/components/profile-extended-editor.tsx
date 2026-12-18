'use client';

import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  FolderGit2,
  GraduationCap,
  Link as LinkIcon,
  Loader2,
  Plus,
  Save,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type {
  ExtendedUserProfile,
  ResumeEducationDetail,
  ResumeExperience,
  ResumeProject,
  ResumeSkillsBreakdown,
} from '@/lib/types';

interface ProfileExtendedEditorProps {
  profile: ExtendedUserProfile | null;
  onSaved: (updated: Partial<ExtendedUserProfile>) => void;
  onCancel?: () => void;
}

const SKILL_CATEGORIES: { key: keyof ResumeSkillsBreakdown; label: string }[] = [
  { key: 'languages', label: 'Languages' },
  { key: 'frameworks', label: 'Frameworks' },
  { key: 'databases', label: 'Databases' },
  { key: 'tools', label: 'Tools' },
  { key: 'cloud', label: 'Cloud' },
  { key: 'ai_ml', label: 'AI / ML' },
  { key: 'other', label: 'Other' },
];

type EditorSection =
  | 'links'
  | 'education'
  | 'skills'
  | 'projects'
  | 'experience'
  | 'certifications'
  | 'achievements';

function toStrList(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  return items
    .map(item => {
      if (typeof item === 'string') return item.trim();
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        return String(obj.name ?? obj.title ?? obj.label ?? '').trim();
      }
      return '';
    })
    .filter(Boolean);
}

function normalizeSkills(sb: ResumeSkillsBreakdown | undefined): ResumeSkillsBreakdown {
  return {
    languages: toStrList(sb?.languages),
    frameworks: toStrList(sb?.frameworks),
    databases: toStrList(sb?.databases),
    tools: toStrList(sb?.tools),
    cloud: toStrList(sb?.cloud),
    ai_ml: toStrList(sb?.ai_ml),
    other: toStrList(sb?.other),
  };
}

function allSkillsList(sb: ResumeSkillsBreakdown): string[] {
  return Array.from(
    new Set([
      ...(sb.languages ?? []),
      ...(sb.frameworks ?? []),
      ...(sb.databases ?? []),
      ...(sb.tools ?? []),
      ...(sb.cloud ?? []),
      ...(sb.ai_ml ?? []),
      ...(sb.other ?? []),
    ])
  );
}

function InlineTagAdder({
  onAdd,
  placeholder,
  ariaLabel,
}: {
  onAdd: (val: string) => void;
  placeholder: string;
  ariaLabel: string;
}) {
  const [val, setVal] = useState('');
  const submit = () => {
    const trimmed = val.trim();
    if (trimmed) {
      onAdd(trimmed);
      setVal('');
    }
  };
  return (
    <span className="ri-add-skill-inline">
      <input
        type="text"
        className="ri-add-skill-input"
        value={val}
        onChange={e => setVal(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
      />
      {val.trim() && (
        <button
          type="button"
          className="ri-add-skill-btn"
          onClick={submit}
          aria-label={ariaLabel}
        >
          <Plus size={11} />
        </button>
      )}
    </span>
  );
}

function EditorAccordionHeader({
  id,
  icon,
  title,
  count,
  expanded,
  onToggle,
}: {
  id: string;
  icon: React.ReactNode;
  title: string;
  count?: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      id={id}
      className="ri-section-header"
      style={{ width: '100%', border: 0, textAlign: 'left' }}
      onClick={onToggle}
      aria-expanded={expanded}
    >
      <div className="ri-section-check" style={{ cursor: 'pointer' }}>
        <div className="ri-section-icon">{icon}</div>
        <span className="ri-section-label">{title}</span>
        {typeof count === 'number' && count > 0 && (
          <span className="ri-section-count">{count}</span>
        )}
      </div>
      <span className="ri-section-expand" aria-hidden="true">
        {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
      </span>
    </button>
  );
}

export default function ProfileExtendedEditor({
  profile,
  onSaved,
  onCancel,
}: ProfileExtendedEditorProps) {
  const [expanded, setExpanded] = useState<Set<EditorSection>>(
    new Set(['links', 'skills', 'projects', 'experience'])
  );

  // Links & Contact
  const [headline, setHeadline] = useState(profile?.headline ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [location, setLocation] = useState(profile?.location ?? '');
  const [linkedinUrl, setLinkedinUrl] = useState(profile?.linkedin_url ?? '');
  const [githubUrl, setGithubUrl] = useState(profile?.github_url ?? '');
  const [portfolioUrl, setPortfolioUrl] = useState(profile?.portfolio_url ?? '');

  // Structured sections
  const [educationDetails, setEducationDetails] = useState<ResumeEducationDetail[]>(
    () =>
      (profile?.education_details ?? []).map(edu => ({
        institution: edu.institution ?? '',
        degree: edu.degree ?? '',
        branch: edu.branch ?? '',
        start_year: edu.start_year ?? '',
        grad_year: edu.grad_year ?? '',
        current_year: edu.current_year ?? '',
        cgpa: edu.cgpa ?? '',
        coursework: toStrList(edu.coursework),
      }))
  );

  const [skillsBreakdown, setSkillsBreakdown] = useState<ResumeSkillsBreakdown>(() =>
    normalizeSkills(profile?.skills_breakdown)
  );

  const [projects, setProjects] = useState<ResumeProject[]>(() =>
    (profile?.projects ?? []).map(p => ({
      title: p.title ?? '',
      desc: p.desc ?? '',
      tech: toStrList(p.tech),
      contributions: toStrList(p.contributions),
      github: p.github ?? '',
      live_url: p.live_url ?? '',
    }))
  );

  const [experience, setExperience] = useState<ResumeExperience[]>(() =>
    (profile?.experience ?? []).map(exp => ({
      org: exp.org ?? '',
      role: exp.role ?? '',
      type: exp.type ?? '',
      dates: exp.dates ?? '',
      responsibilities: toStrList(exp.responsibilities),
      achievements: toStrList(exp.achievements),
    }))
  );

  const [certifications, setCertifications] = useState<string[]>(() =>
    toStrList(profile?.certifications)
  );

  const [achievements, setAchievements] = useState<string[]>(() =>
    toStrList(profile?.achievements)
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const toggleSection = (sec: EditorSection) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(sec)) next.delete(sec);
      else next.add(sec);
      return next;
    });
  };

  // ── Education helpers ──
  const addEducation = () => {
    setEducationDetails(prev => [
      ...prev,
      {
        institution: '',
        degree: '',
        branch: '',
        start_year: '',
        grad_year: '',
        current_year: '',
        cgpa: '',
        coursework: [],
      },
    ]);
  };

  const updateEducation = (idx: number, field: keyof ResumeEducationDetail, value: string | string[]) => {
    setEducationDetails(prev => prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item)));
  };

  const removeEducation = (idx: number) => {
    setEducationDetails(prev => prev.filter((_, i) => i !== idx));
  };

  // ── Skills helpers ──
  const addSkill = (cat: keyof ResumeSkillsBreakdown, skill: string) => {
    setSkillsBreakdown(prev => {
      const existing = prev[cat] ?? [];
      if (existing.some(s => s.toLowerCase() === skill.toLowerCase())) return prev;
      return { ...prev, [cat]: [...existing, skill] };
    });
  };

  const removeSkill = (cat: keyof ResumeSkillsBreakdown, skill: string) => {
    setSkillsBreakdown(prev => ({
      ...prev,
      [cat]: (prev[cat] ?? []).filter(s => s !== skill),
    }));
  };

  // ── Projects helpers ──
  const addProject = () => {
    setProjects(prev => [
      ...prev,
      { title: '', desc: '', tech: [], contributions: [], github: '', live_url: '' },
    ]);
  };

  const updateProject = (idx: number, field: keyof ResumeProject, value: string | string[]) => {
    setProjects(prev => prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item)));
  };

  const removeProject = (idx: number) => {
    setProjects(prev => prev.filter((_, i) => i !== idx));
  };

  const addProjectTech = (idx: number, tech: string) => {
    setProjects(prev =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const existing = item.tech ?? [];
        if (existing.some(t => t.toLowerCase() === tech.toLowerCase())) return item;
        return { ...item, tech: [...existing, tech] };
      })
    );
  };

  const removeProjectTech = (idx: number, tech: string) => {
    setProjects(prev =>
      prev.map((item, i) =>
        i === idx ? { ...item, tech: (item.tech ?? []).filter(t => t !== tech) } : item
      )
    );
  };

  // ── Experience helpers ──
  const addExperience = () => {
    setExperience(prev => [
      ...prev,
      { org: '', role: '', type: '', dates: '', responsibilities: [], achievements: [] },
    ]);
  };

  const updateExperience = (idx: number, field: keyof ResumeExperience, value: string | string[]) => {
    setExperience(prev => prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item)));
  };

  const removeExperience = (idx: number) => {
    setExperience(prev => prev.filter((_, i) => i !== idx));
  };

  // ── Save handler ──
  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedMsg('');

    try {
      const supabase = createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError || !user) throw new Error('Please sign in again.');

      const cleanedEdu = educationDetails
        .map(edu => ({
          institution: (edu.institution ?? '').trim(),
          degree: (edu.degree ?? '').trim(),
          branch: edu.branch?.trim() || null,
          start_year: edu.start_year?.trim() || null,
          grad_year: edu.grad_year?.trim() || null,
          current_year: edu.current_year?.trim() || null,
          cgpa: edu.cgpa?.trim() || null,
          coursework: toStrList(edu.coursework),
        }))
        .filter(edu => edu.institution || edu.degree || edu.branch);

      const cleanedProjects = projects
        .map(p => ({
          title: (p.title ?? '').trim(),
          desc: p.desc?.trim() || null,
          tech: toStrList(p.tech),
          contributions: toStrList(p.contributions),
          github: p.github?.trim() || null,
          live_url: p.live_url?.trim() || null,
        }))
        .filter(p => p.title || p.desc || p.github || p.live_url);

      const cleanedExperience = experience
        .map(exp => ({
          org: (exp.org ?? '').trim(),
          role: (exp.role ?? '').trim(),
          type: exp.type?.trim() || null,
          dates: exp.dates?.trim() || null,
          responsibilities: toStrList(exp.responsibilities),
          achievements: toStrList(exp.achievements),
        }))
        .filter(exp => exp.org || exp.role);

      const cleanedCerts = toStrList(certifications);
      const cleanedAchievements = toStrList(achievements);
      const mergedSkillsText = allSkillsList(skillsBreakdown).join(', ');

      const rawPayload: Record<string, unknown> = {
        headline: headline.trim(),
        phone: phone.trim(),
        location: location.trim(),
        linkedin_url: linkedinUrl.trim(),
        github_url: githubUrl.trim(),
        portfolio_url: portfolioUrl.trim(),
        education_details: cleanedEdu,
        skills_breakdown: skillsBreakdown,
        projects: cleanedProjects,
        experience: cleanedExperience,
        certifications: cleanedCerts,
        achievements: cleanedAchievements,
        updated_at: new Date().toISOString(),
      };

      if (mergedSkillsText) {
        rawPayload.skills = mergedSkillsText;
      }
      if (cleanedEdu[0]) {
        const eduSummary = [cleanedEdu[0].degree, cleanedEdu[0].institution].filter(Boolean).join(' at ');
        if (eduSummary) rawPayload.education = eduSummary;
      }

      const sanitizedUpdate: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(rawPayload)) {
        if (val !== undefined) {
          sanitizedUpdate[key] = val;
        }
      }

      const { data: savedRow, error: upsertError } = await supabase
        .from('profiles')
        .upsert({ id: user.id, ...sanitizedUpdate }, { onConflict: 'id' })
        .select('*')
        .single();

      if (upsertError) throw upsertError;
      if (!savedRow) throw new Error('Profile update could not be verified. Please try again.');

      setSavedMsg('Extended profile details saved.');
      onSaved(sanitizedUpdate as Partial<ExtendedUserProfile>);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save profile details.');
    } finally {
      setSaving(false);
    }
  }

  const linksCount = [headline, phone, location, linkedinUrl, githubUrl, portfolioUrl].filter(v =>
    v.trim()
  ).length;
  const skillsCount = allSkillsList(skillsBreakdown).length;

  return (
    <form className="ri-card" onSubmit={handleSave} style={{ marginTop: 18 }}>
      <div className="ri-card-header" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h3 className="ri-card-title">Edit Extended Profile Details</h3>
          <p className="ri-card-subtitle">
            Add or update your links, education, technical skills, projects, experience, certifications, and activities.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            className="button button-secondary"
            onClick={onCancel}
            aria-label="Close profile details editor"
          >
            <X size={14} /> Close
          </button>
        )}
      </div>

      {error && (
        <div className="ri-banner ri-banner-error" role="alert">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {savedMsg && (
        <div className="ri-banner ri-banner-success" role="status">
          <CheckCircle2 size={15} />
          <span>{savedMsg}</span>
        </div>
      )}

      {/* 1. Links & Contact */}
      <div className="ri-section">
        <EditorAccordionHeader
          id="edit-sec-links"
          icon={<LinkIcon size={15} />}
          title="Links & Contact"
          count={linksCount}
          expanded={expanded.has('links')}
          onToggle={() => toggleSection('links')}
        />
        {expanded.has('links') && (
          <div className="ri-section-body">
            <div className="ri-fields-grid">
              <label className="ri-field-label">
                Headline / Title
                <input
                  type="text"
                  className="ri-field-input"
                  value={headline}
                  onChange={e => setHeadline(e.target.value)}
                  placeholder="e.g. CS Undergrad · Full-Stack & ML"
                />
              </label>
              <label className="ri-field-label">
                Location
                <input
                  type="text"
                  className="ri-field-input"
                  value={location}
                  onChange={e => setLocation(e.target.value)}
                  placeholder="City, Country"
                />
              </label>
              <label className="ri-field-label">
                Phone
                <input
                  type="tel"
                  className="ri-field-input"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="+1 555 000 0000"
                />
              </label>
              <label className="ri-field-label">
                LinkedIn URL
                <input
                  type="text"
                  className="ri-field-input"
                  value={linkedinUrl}
                  onChange={e => setLinkedinUrl(e.target.value)}
                  placeholder="https://linkedin.com/in/username"
                />
              </label>
              <label className="ri-field-label">
                GitHub URL
                <input
                  type="text"
                  className="ri-field-input"
                  value={githubUrl}
                  onChange={e => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/username"
                />
              </label>
              <label className="ri-field-label">
                Portfolio URL
                <input
                  type="text"
                  className="ri-field-input"
                  value={portfolioUrl}
                  onChange={e => setPortfolioUrl(e.target.value)}
                  placeholder="https://yourwebsite.dev"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* 2. Education */}
      <div className="ri-section">
        <EditorAccordionHeader
          id="edit-sec-education"
          icon={<GraduationCap size={15} />}
          title="Education"
          count={educationDetails.length}
          expanded={expanded.has('education')}
          onToggle={() => toggleSection('education')}
        />
        {expanded.has('education') && (
          <div className="ri-section-body">
            {educationDetails.map((edu, idx) => (
              <div key={idx} className="ri-edu-item">
                <div className="ri-item-header">
                  <span className="ri-item-title">
                    {edu.institution || edu.degree || `Education ${idx + 1}`}
                  </span>
                  <button
                    type="button"
                    className="ri-item-remove"
                    onClick={() => removeEducation(idx)}
                    aria-label={`Remove education ${idx + 1}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="ri-fields-grid">
                  <label className="ri-field-label">
                    Institution
                    <input
                      type="text"
                      className="ri-field-input"
                      value={edu.institution ?? ''}
                      onChange={e => updateEducation(idx, 'institution', e.target.value)}
                      placeholder="University / College"
                    />
                  </label>
                  <label className="ri-field-label">
                    Degree
                    <input
                      type="text"
                      className="ri-field-input"
                      value={edu.degree ?? ''}
                      onChange={e => updateEducation(idx, 'degree', e.target.value)}
                      placeholder="e.g. B.Tech, B.S."
                    />
                  </label>
                  <label className="ri-field-label">
                    Branch / Major
                    <input
                      type="text"
                      className="ri-field-input"
                      value={edu.branch ?? ''}
                      onChange={e => updateEducation(idx, 'branch', e.target.value)}
                      placeholder="Computer Science"
                    />
                  </label>
                  <label className="ri-field-label">
                    Current Year
                    <input
                      type="text"
                      className="ri-field-input"
                      value={edu.current_year ?? ''}
                      onChange={e => updateEducation(idx, 'current_year', e.target.value)}
                      placeholder="e.g. 3rd Year"
                    />
                  </label>
                  <label className="ri-field-label">
                    Start Year
                    <input
                      type="text"
                      className="ri-field-input"
                      value={edu.start_year ?? ''}
                      onChange={e => updateEducation(idx, 'start_year', e.target.value)}
                      placeholder="2022"
                    />
                  </label>
                  <label className="ri-field-label">
                    Graduation Year
                    <input
                      type="text"
                      className="ri-field-input"
                      value={edu.grad_year ?? ''}
                      onChange={e => updateEducation(idx, 'grad_year', e.target.value)}
                      placeholder="2026"
                    />
                  </label>
                  <label className="ri-field-label">
                    CGPA / Grade
                    <input
                      type="text"
                      className="ri-field-input"
                      value={edu.cgpa ?? ''}
                      onChange={e => updateEducation(idx, 'cgpa', e.target.value)}
                      placeholder="8.9 / 10"
                    />
                  </label>
                  <label className="ri-field-label">
                    Coursework (comma-separated)
                    <input
                      type="text"
                      className="ri-field-input"
                      value={(edu.coursework ?? []).join(', ')}
                      onChange={e =>
                        updateEducation(
                          idx,
                          'coursework',
                          e.target.value.split(',').map(s => s.trim()).filter(Boolean)
                        )
                      }
                      placeholder="Algorithms, DBMS, OS"
                    />
                  </label>
                </div>
              </div>
            ))}
            <button type="button" className="ri-add-btn" onClick={addEducation}>
              <Plus size={13} /> Add education
            </button>
          </div>
        )}
      </div>

      {/* 3. Technical Skills */}
      <div className="ri-section">
        <EditorAccordionHeader
          id="edit-sec-skills"
          icon={<Code2 size={15} />}
          title="Technical Skills"
          count={skillsCount}
          expanded={expanded.has('skills')}
          onToggle={() => toggleSection('skills')}
        />
        {expanded.has('skills') && (
          <div className="ri-section-body">
            {SKILL_CATEGORIES.map(({ key, label }) => {
              const items = skillsBreakdown[key] ?? [];
              return (
                <div key={key} className="ri-skill-category">
                  <span className="ri-skill-cat-label">{label}</span>
                  <div className="ri-skill-tags">
                    {items.map(skill => (
                      <span key={skill} className="ri-skill-tag">
                        {skill}
                        <button
                          type="button"
                          className="ri-skill-tag-remove"
                          onClick={() => removeSkill(key, skill)}
                          aria-label={`Remove ${skill}`}
                        >
                          <X size={10} />
                        </button>
                      </span>
                    ))}
                    <InlineTagAdder
                      onAdd={skill => addSkill(key, skill)}
                      placeholder={`+ Add ${label.toLowerCase()}`}
                      ariaLabel={`Add ${label} skill`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Projects */}
      <div className="ri-section">
        <EditorAccordionHeader
          id="edit-sec-projects"
          icon={<FolderGit2 size={15} />}
          title="Projects"
          count={projects.length}
          expanded={expanded.has('projects')}
          onToggle={() => toggleSection('projects')}
        />
        {expanded.has('projects') && (
          <div className="ri-section-body">
            {projects.map((proj, idx) => (
              <div key={idx} className="ri-project-item">
                <div className="ri-item-header">
                  <span className="ri-item-title">{proj.title || `Project ${idx + 1}`}</span>
                  <button
                    type="button"
                    className="ri-item-remove"
                    onClick={() => removeProject(idx)}
                    aria-label={`Remove project ${idx + 1}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="ri-fields-grid">
                  <label className="ri-field-label ri-field-full">
                    Project Title
                    <input
                      type="text"
                      className="ri-field-input"
                      value={proj.title ?? ''}
                      onChange={e => updateProject(idx, 'title', e.target.value)}
                      placeholder="Project name"
                    />
                  </label>
                  <label className="ri-field-label ri-field-full">
                    Description
                    <textarea
                      className="ri-field-input ri-field-textarea"
                      value={proj.desc ?? ''}
                      onChange={e => updateProject(idx, 'desc', e.target.value)}
                      placeholder="What does it do and what did you build?"
                      rows={2}
                    />
                  </label>
                  <label className="ri-field-label ri-field-full">
                    Key Contributions (one per line)
                    <textarea
                      className="ri-field-input ri-field-textarea"
                      value={(proj.contributions ?? []).join('\n')}
                      onChange={e =>
                        updateProject(
                          idx,
                          'contributions',
                          e.target.value.split('\n').map(s => s.trim()).filter(Boolean)
                        )
                      }
                      placeholder="Built REST API, improved latency by 40%..."
                      rows={2}
                    />
                  </label>
                  <label className="ri-field-label">
                    GitHub URL
                    <input
                      type="text"
                      className="ri-field-input"
                      value={proj.github ?? ''}
                      onChange={e => updateProject(idx, 'github', e.target.value)}
                      placeholder="https://github.com/..."
                    />
                  </label>
                  <label className="ri-field-label">
                    Live URL
                    <input
                      type="text"
                      className="ri-field-input"
                      value={proj.live_url ?? ''}
                      onChange={e => updateProject(idx, 'live_url', e.target.value)}
                      placeholder="https://..."
                    />
                  </label>
                </div>
                <div className="ri-skill-tags ri-proj-tech" style={{ marginTop: 8 }}>
                  {(proj.tech ?? []).map(t => (
                    <span key={t} className="ri-skill-tag">
                      {t}
                      <button
                        type="button"
                        className="ri-skill-tag-remove"
                        onClick={() => removeProjectTech(idx, t)}
                        aria-label={`Remove ${t}`}
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))}
                  <InlineTagAdder
                    onAdd={t => addProjectTech(idx, t)}
                    placeholder="+ Tech stack"
                    ariaLabel={`Add technology to project ${idx + 1}`}
                  />
                </div>
              </div>
            ))}
            <button type="button" className="ri-add-btn" onClick={addProject}>
              <Plus size={13} /> Add project
            </button>
          </div>
        )}
      </div>

      {/* 5. Experience */}
      <div className="ri-section">
        <EditorAccordionHeader
          id="edit-sec-experience"
          icon={<Briefcase size={15} />}
          title="Experience"
          count={experience.length}
          expanded={expanded.has('experience')}
          onToggle={() => toggleSection('experience')}
        />
        {expanded.has('experience') && (
          <div className="ri-section-body">
            {experience.map((exp, idx) => (
              <div key={idx} className="ri-exp-item">
                <div className="ri-item-header">
                  <span className="ri-item-title">
                    {exp.role || `Experience ${idx + 1}`} {exp.org ? `@ ${exp.org}` : ''}
                  </span>
                  <button
                    type="button"
                    className="ri-item-remove"
                    onClick={() => removeExperience(idx)}
                    aria-label={`Remove experience ${idx + 1}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="ri-fields-grid">
                  <label className="ri-field-label">
                    Organisation
                    <input
                      type="text"
                      className="ri-field-input"
                      value={exp.org ?? ''}
                      onChange={e => updateExperience(idx, 'org', e.target.value)}
                      placeholder="Company / Organization"
                    />
                  </label>
                  <label className="ri-field-label">
                    Role
                    <input
                      type="text"
                      className="ri-field-input"
                      value={exp.role ?? ''}
                      onChange={e => updateExperience(idx, 'role', e.target.value)}
                      placeholder="Software Engineering Intern"
                    />
                  </label>
                  <label className="ri-field-label">
                    Type
                    <input
                      type="text"
                      className="ri-field-input"
                      value={exp.type ?? ''}
                      onChange={e => updateExperience(idx, 'type', e.target.value)}
                      placeholder="Internship / Full-time / Part-time"
                    />
                  </label>
                  <label className="ri-field-label">
                    Dates
                    <input
                      type="text"
                      className="ri-field-input"
                      value={exp.dates ?? ''}
                      onChange={e => updateExperience(idx, 'dates', e.target.value)}
                      placeholder="May 2024 – Aug 2024"
                    />
                  </label>
                  <label className="ri-field-label ri-field-full">
                    Responsibilities (one per line)
                    <textarea
                      className="ri-field-input ri-field-textarea"
                      value={(exp.responsibilities ?? []).join('\n')}
                      onChange={e =>
                        updateExperience(
                          idx,
                          'responsibilities',
                          e.target.value.split('\n').map(s => s.trim()).filter(Boolean)
                        )
                      }
                      placeholder="Key responsibilities..."
                      rows={2}
                    />
                  </label>
                  <label className="ri-field-label ri-field-full">
                    Achievements (one per line)
                    <textarea
                      className="ri-field-input ri-field-textarea"
                      value={(exp.achievements ?? []).join('\n')}
                      onChange={e =>
                        updateExperience(
                          idx,
                          'achievements',
                          e.target.value.split('\n').map(s => s.trim()).filter(Boolean)
                        )
                      }
                      placeholder="Notable impact or awards..."
                      rows={2}
                    />
                  </label>
                </div>
              </div>
            ))}
            <button type="button" className="ri-add-btn" onClick={addExperience}>
              <Plus size={13} /> Add experience
            </button>
          </div>
        )}
      </div>

      {/* 6. Certifications */}
      <div className="ri-section">
        <EditorAccordionHeader
          id="edit-sec-certifications"
          icon={<Award size={15} />}
          title="Certifications"
          count={certifications.length}
          expanded={expanded.has('certifications')}
          onToggle={() => toggleSection('certifications')}
        />
        {expanded.has('certifications') && (
          <div className="ri-section-body">
            <div className="ri-list-group">
              {certifications.map((cert, idx) => (
                <div key={idx} className="ri-list-item">
                  <span>{cert}</span>
                  <button
                    type="button"
                    className="ri-item-remove"
                    onClick={() => setCertifications(prev => prev.filter((_, i) => i !== idx))}
                    aria-label={`Remove ${cert}`}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
              <InlineTagAdder
                onAdd={cert =>
                  setCertifications(prev =>
                    prev.some(c => c.toLowerCase() === cert.toLowerCase()) ? prev : [...prev, cert]
                  )
                }
                placeholder="+ Add certification"
                ariaLabel="Add certification"
              />
            </div>
          </div>
        )}
      </div>

      {/* 7. Extracurricular Activities & Achievements */}
      <div className="ri-section">
        <EditorAccordionHeader
          id="edit-sec-achievements"
          icon={<Trophy size={15} />}
          title="Extracurricular Activities & Achievements"
          count={achievements.length}
          expanded={expanded.has('achievements')}
          onToggle={() => toggleSection('achievements')}
        />
        {expanded.has('achievements') && (
          <div className="ri-section-body">
            <div className="ri-list-group">
              {achievements.map((item, idx) => (
                <div key={idx} className="ri-list-item">
                  <span>{item}</span>
                  <button
                    type="button"
                    className="ri-item-remove"
                    onClick={() => setAchievements(prev => prev.filter((_, i) => i !== idx))}
                    aria-label={`Remove ${item}`}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
              <InlineTagAdder
                onAdd={item =>
                  setAchievements(prev =>
                    prev.some(a => a.toLowerCase() === item.toLowerCase()) ? prev : [...prev, item]
                  )
                }
                placeholder="+ Add activity or achievement"
                ariaLabel="Add extracurricular activity or achievement"
              />
            </div>
          </div>
        )}
      </div>

      <div className="ri-action-bar" style={{ marginTop: 14 }}>
        <div className="ri-action-info">
          <span>Changes save directly to your profile</span>
        </div>
        <div className="ri-action-buttons">
          {onCancel && (
            <button type="button" className="button button-secondary" onClick={onCancel} disabled={saving}>
              Cancel
            </button>
          )}
          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? <Loader2 size={14} className="ri-spin" /> : <Save size={14} />}
            {saving ? 'Saving…' : 'Save profile details'}
          </button>
        </div>
      </div>
    </form>
  );
}
