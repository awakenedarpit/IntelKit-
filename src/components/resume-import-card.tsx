'use client';

import {
  useCallback,
  useRef,
  useState,
  type DragEvent,
  type ChangeEvent,
} from 'react';
import {
  Upload,
  FileText,
  X,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Plus,
  Trash2,
  Edit3,
  ArrowLeftRight,
  Loader2,
  RefreshCw,
  Eye,
  EyeOff,
  Link,
  Github,
  Linkedin,
  Globe,
  Phone,
  MapPin,
  GraduationCap,
  Briefcase,
  Code2,
  FolderGit2,
  Award,
  Trophy,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { toExternalUrl } from '@/lib/safe-fetch';
import type {
  ExtractedResumeData,
  ResumeEducationDetail,
  ResumeProject,
  ResumeExperience,
  ResumeSkillsBreakdown,
  ExtendedUserProfile,
  ImportSection,
} from '@/lib/types';

// ─── Constants ────────────────────────────────────────────────────────────────
const MAX_SIZE_MB = 10;
const MAX_SIZE_BYTES = MAX_SIZE_MB * 1024 * 1024;
const ALLOWED_MIME = 'application/pdf';
const ALLOWED_EXT = '.pdf';

type UploadPhase =
  | 'idle'
  | 'validating'
  | 'uploading'
  | 'extracting'
  | 'review'
  | 'conflicts'
  | 'saving'
  | 'done'
  | 'error';

interface ConflictItem {
  field: string;
  label: string;
  existingValue: string;
  extractedValue: string;
  chosen: 'existing' | 'extracted' | 'merged';
  mergedValue?: string;
}

interface ResumeImportCardProps {
  existingProfile: ExtendedUserProfile | null;
  onImportComplete: (updated: Partial<ExtendedUserProfile>) => void;
  onClose?: () => void;
}

interface ExtractionMetadata {
  pageCount?: number;
  isScanned?: boolean;
  sectionsCount?: number;
  provider?: string;
  model?: string;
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

// ─── Helpers ──────────────────────────────────────────────────────────────────
function validateFile(file: File): string | null {
  if (file.type !== ALLOWED_MIME && !file.name.toLowerCase().endsWith(ALLOWED_EXT)) {
    return 'Please upload a PDF file.';
  }
  if (file.size > MAX_SIZE_BYTES) {
    return `File is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum size is ${MAX_SIZE_MB} MB.`;
  }
  return null;
}

function safeDeepClone<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // Fallback to recursive clone below
    }
  }
  if (Array.isArray(value)) {
    return value.map(item => safeDeepClone(item)) as unknown as T;
  }
  const cloned: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (val !== undefined) {
      cloned[key] = safeDeepClone(val);
    }
  }
  return cloned as T;
}

function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map(item => (typeof item === 'string' ? item.trim() : item == null ? '' : String(item).trim()))
    .filter(Boolean);
}

function asNullableString(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s.length > 0 ? s : null;
}

function hasNonEmptyValues(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object') return false;
  return Object.values(obj as Record<string, unknown>).some(v => {
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'string') return v.trim().length > 0;
    return v !== null && v !== undefined;
  });
}

function normalizeExtractedResume(rawInput: unknown): ExtractedResumeData {
  const raw = (rawInput && typeof rawInput === 'object' ? rawInput : {}) as Record<string, unknown>;
  const rawPi = (
    hasNonEmptyValues(raw.personal_info)
      ? raw.personal_info
      : hasNonEmptyValues(raw.personal)
        ? raw.personal
        : raw.personal_info && typeof raw.personal_info === 'object'
          ? raw.personal_info
          : raw.personal && typeof raw.personal === 'object'
            ? raw.personal
            : {}
  ) as Record<string, unknown>;
  const rawAdditional = (raw.additional && typeof raw.additional === 'object'
    ? raw.additional
    : {}) as Record<string, unknown>;

  const rawEdu =
    Array.isArray(raw.education_details) && raw.education_details.length > 0
      ? raw.education_details
      : Array.isArray(raw.education)
        ? raw.education
        : [];

  const rawSkills = (
    hasNonEmptyValues(raw.skills_breakdown)
      ? raw.skills_breakdown
      : hasNonEmptyValues(raw.skills)
        ? raw.skills
        : raw.skills_breakdown && typeof raw.skills_breakdown === 'object'
          ? raw.skills_breakdown
          : raw.skills && typeof raw.skills === 'object'
            ? raw.skills
            : {}
  ) as Record<string, unknown>;

  const skills_breakdown: ResumeSkillsBreakdown = {
    languages: asStringArray(rawSkills.languages),
    frameworks: asStringArray(rawSkills.frameworks),
    databases: asStringArray(rawSkills.databases),
    tools: asStringArray(rawSkills.tools),
    cloud: asStringArray(rawSkills.cloud),
    ai_ml: asStringArray(rawSkills.ai_ml),
    other: asStringArray(rawSkills.other),
  };

  const rawProjects = Array.isArray(raw.projects) ? raw.projects : [];
  const rawExperience = Array.isArray(raw.experience) ? raw.experience : [];

  const awards = asStringArray(raw.awards ?? rawAdditional.awards);
  const hackathons = asStringArray(raw.hackathons ?? rawAdditional.hackathons);
  const extracurriculars = asStringArray(raw.extracurriculars ?? rawAdditional.extracurriculars);
  const fallbackAchievements =
    awards.length === 0 && hackathons.length === 0 && extracurriculars.length === 0
      ? asStringArray(raw.achievements)
      : [];

  return {
    personal_info: {
      name: asNullableString(rawPi.name),
      headline: asNullableString(rawPi.headline),
      email: asNullableString(rawPi.email),
      phone: asNullableString(rawPi.phone),
      location: asNullableString(rawPi.location),
      linkedin: asNullableString(rawPi.linkedin),
      github: asNullableString(rawPi.github),
      portfolio: asNullableString(rawPi.portfolio),
    },
    education_details: rawEdu
      .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
      .map(e => ({
        institution: asNullableString(e.institution) ?? '',
        degree: asNullableString(e.degree) ?? '',
        branch: asNullableString(e.branch),
        start_year: asNullableString(e.start_year),
        grad_year: asNullableString(e.grad_year),
        current_year: asNullableString(e.current_year),
        cgpa: asNullableString(e.cgpa),
        coursework: asStringArray(e.coursework),
      })),
    skills_breakdown,
    projects: rawProjects
      .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
      .map(p => ({
        title: asNullableString(p.title) ?? '',
        desc: asNullableString(p.desc),
        tech: asStringArray(p.tech),
        contributions: asStringArray(p.contributions),
        github: asNullableString(p.github),
        live_url: asNullableString(p.live_url),
      })),
    experience: rawExperience
      .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
      .map(e => ({
        org: asNullableString(e.org) ?? '',
        role: asNullableString(e.role) ?? '',
        type: asNullableString(e.type),
        dates: asNullableString(e.dates),
        responsibilities: asStringArray(e.responsibilities),
        achievements: asStringArray(e.achievements),
      })),
    certifications: asStringArray(raw.certifications ?? rawAdditional.certifications),
    awards: awards.length > 0 ? awards : fallbackAchievements,
    hackathons,
    extracurriculars,
    interests: asStringArray(raw.interests ?? rawAdditional.interests),
  };
}

function sanitizePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

function extractApiErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const obj = payload as Record<string, unknown>;
  if (typeof obj.error === 'string' && obj.error.trim()) return obj.error.trim();
  if (obj.error && typeof obj.error === 'object') {
    const nested = (obj.error as Record<string, unknown>).message;
    if (typeof nested === 'string' && nested.trim()) return nested.trim();
  }
  if (typeof obj.message === 'string' && obj.message.trim()) return obj.message.trim();
  return fallback;
}

function allSkills(sb: ResumeSkillsBreakdown): string[] {
  return [
    ...(sb.languages ?? []),
    ...(sb.frameworks ?? []),
    ...(sb.databases ?? []),
    ...(sb.tools ?? []),
    ...(sb.cloud ?? []),
    ...(sb.ai_ml ?? []),
    ...(sb.other ?? []),
  ];
}

// ─── Skill Tag ────────────────────────────────────────────────────────────────
function SkillTag({ label, onRemove }: { label: string; onRemove?: () => void }) {
  return (
    <span className="ri-skill-tag">
      {label}
      {onRemove && (
        <button
          type="button"
          className="ri-skill-tag-remove"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
        >
          <X size={10} />
        </button>
      )}
    </span>
  );
}

// ─── Section Toggle ──────────────────────────────────────────────────────────
function SectionHeader({
  icon,
  label,
  count,
  selected,
  onToggle,
  expanded,
  onExpand,
  badge,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  selected: boolean;
  onToggle: () => void;
  expanded: boolean;
  onExpand: () => void;
  badge?: string;
}) {
  return (
    <div className="ri-section-header">
      <label className="ri-section-check" htmlFor={`sec-${label}`}>
        <input
          id={`sec-${label}`}
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          aria-label={`Import ${label} section`}
        />
        <div className="ri-section-icon">{icon}</div>
        <span className="ri-section-label">{label}</span>
        {badge && (
          <span
            className="ri-section-count"
            style={{ background: '#FEF3C7', color: '#92400E', marginRight: 6 }}
          >
            {badge}
          </span>
        )}
        {count > 0 && <span className="ri-section-count">{count}</span>}
      </label>
      <button
        type="button"
        className="ri-section-expand"
        onClick={onExpand}
        aria-expanded={expanded}
        aria-label={expanded ? `Collapse ${label}` : `Expand ${label}`}
      >
        {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
      </button>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ResumeImportCard({
  existingProfile,
  onImportComplete,
  onClose,
}: ResumeImportCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Phase
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [error, setError] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [extractionStep, setExtractionStep] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // Extracted data
  const [extractionMeta, setExtractionMeta] = useState<ExtractionMetadata | null>(null);

  // Review state – which sections are selected for import
  const [selectedSections, setSelectedSections] = useState<Set<ImportSection>>(
    new Set(['personal_info', 'education_details', 'skills_breakdown', 'projects', 'experience', 'certifications', 'achievements'])
  );
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(['personal_info']));

  // Edit state for review
  const [editedExtracted, setEditedExtracted] = useState<ExtractedResumeData | null>(null);

  // Conflict resolution
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);

  // ── File validation & selection ─────────────────────────────────────────────
  const handleFileSelect = useCallback((file: File) => {
    setError('');
    setSuccessMsg('');
    setPhase('validating');
    const validationError = validateFile(file);
    if (validationError) {
      setError(validationError);
      setPhase('error');
      return;
    }
    setSelectedFile(file);
    setPhase('idle');
  }, []);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileSelect(file);
    e.target.value = '';
  };

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) handleFileSelect(file);
    },
    [handleFileSelect]
  );

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => setIsDragging(false);

  // ── Upload & extract ────────────────────────────────────────────────────────
  const handleUpload = useCallback(async () => {
    if (!selectedFile) return;

    setError('');
    setUploadProgress(0);
    setPhase('uploading');

    const controller = new AbortController();
    abortRef.current = controller;

    let progressInterval: ReturnType<typeof setInterval> | null = null;
    let stepInterval: ReturnType<typeof setInterval> | null = null;

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      // Simulate progress ticks
      let prog = 0;
      progressInterval = setInterval(() => {
        prog = Math.min(prog + Math.random() * 15, 85);
        setUploadProgress(Math.round(prog));
      }, 350);

      setPhase('extracting');
      setExtractionStep('Parsing PDF structure…');

      const steps = [
        'Detecting text layers…',
        'Running OCR on scanned pages…',
        'Extracting personal information…',
        'Analysing education & skills…',
        'Parsing projects & experience…',
        'Finalising structured output…',
      ];
      let stepIdx = 0;
      stepInterval = setInterval(() => {
        if (stepIdx < steps.length) {
          setExtractionStep(steps[stepIdx++]);
        }
      }, 1800);

      const response = await fetch('/api/resume/extract', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
        credentials: 'same-origin',
      });

      setUploadProgress(100);
      const contentType = (response.headers.get('content-type') || '').toLowerCase();

      if (!response.ok) {
        let errorMessage = `Server error (${response.status})`;
        if (contentType.includes('application/json')) {
          const errData = await response.json().catch(() => null);
          errorMessage = extractApiErrorMessage(errData, errorMessage);
        } else {
          const text = await response.text().catch(() => '');
          const trimmed = text.trim();
          const looksLikeHtml = contentType.includes('text/html') || trimmed.startsWith('<');
          if (looksLikeHtml) {
            errorMessage =
              response.status === 401 || response.status === 403 || response.redirected
                ? 'Your session may have expired. Please refresh or sign in again.'
                : `Server returned an unexpected HTML response (HTTP ${response.status}). Please refresh or sign in again.`;
          } else if (trimmed) {
            errorMessage = trimmed.slice(0, 180);
          }
        }
        throw new Error(errorMessage);
      }

      if (!contentType.includes('application/json')) {
        const msg = contentType.includes('text/html') || response.redirected
          ? `Server returned an unexpected HTML response (HTTP ${response.status}). Please refresh or sign in again.`
          : 'Unexpected response format from server. Please try again.';
        throw new Error(msg);
      }

      const data = await response.json();
      const rawResult = data?.data || data?.extracted || data?.profile;
      if (!rawResult || typeof rawResult !== 'object' || Array.isArray(rawResult)) {
        throw new Error(
          extractApiErrorMessage(
            data,
            'Could not extract structured profile data from this PDF. Please ensure the PDF contains readable text or try another file.'
          )
        );
      }

      const result = normalizeExtractedResume(rawResult);
      setExtractionMeta(data?.metadata && typeof data.metadata === 'object' ? data.metadata : null);
      setEditedExtracted(safeDeepClone(result));

      // Detect conflicts against existing profile
      const detectedConflicts: ConflictItem[] = [];
      if (existingProfile) {
        if (result.personal_info.name && existingProfile.full_name &&
          result.personal_info.name.trim().toLowerCase() !== existingProfile.full_name.trim().toLowerCase()) {
          detectedConflicts.push({
            field: 'full_name',
            label: 'Full Name',
            existingValue: existingProfile.full_name,
            extractedValue: result.personal_info.name,
            chosen: 'extracted',
          });
        }
        if (result.personal_info.headline && existingProfile.headline &&
          result.personal_info.headline.trim().toLowerCase() !== existingProfile.headline.trim().toLowerCase()) {
          detectedConflicts.push({
            field: 'headline',
            label: 'Headline / Title',
            existingValue: existingProfile.headline,
            extractedValue: result.personal_info.headline,
            chosen: 'extracted',
          });
        }
        if (result.personal_info.location && existingProfile.location &&
          result.personal_info.location.trim().toLowerCase() !== existingProfile.location.trim().toLowerCase()) {
          detectedConflicts.push({
            field: 'location',
            label: 'Location',
            existingValue: existingProfile.location,
            extractedValue: result.personal_info.location,
            chosen: 'extracted',
          });
        }
        const extractedSkillsStr = allSkills(result.skills_breakdown).join(', ');
        const existingSkillsStr = Array.isArray(existingProfile.skills)
          ? existingProfile.skills.join(', ')
          : (existingProfile.skills ?? '');
        if (extractedSkillsStr && existingSkillsStr && existingSkillsStr.trim().toLowerCase() !== extractedSkillsStr.trim().toLowerCase()) {
          detectedConflicts.push({
            field: 'skills',
            label: 'Skills (plain text)',
            existingValue: existingSkillsStr,
            extractedValue: extractedSkillsStr,
            chosen: 'merged',
            mergedValue: Array.from(new Set([
              ...existingSkillsStr.split(',').map((s: string) => s.trim()),
              ...allSkills(result.skills_breakdown),
            ])).filter(Boolean).join(', '),
          });
        }
        if (result.education_details[0]?.institution && existingProfile.education &&
          !existingProfile.education.toLowerCase().includes(result.education_details[0].institution.toLowerCase())) {
          detectedConflicts.push({
            field: 'education',
            label: 'Education (plain text)',
            existingValue: existingProfile.education,
            extractedValue: [result.education_details[0].degree, result.education_details[0].institution].filter(Boolean).join(' at '),
            chosen: 'extracted',
          });
        }
      }

      setConflicts(detectedConflicts);

      if (detectedConflicts.length > 0) {
        setPhase('conflicts');
      } else {
        setPhase('review');
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        setPhase('idle');
        setError('Upload cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Extraction failed. Please try again.');
        setPhase('error');
      }
    } finally {
      if (progressInterval) clearInterval(progressInterval);
      if (stepInterval) clearInterval(stepInterval);
    }
  }, [selectedFile, existingProfile]);

  const handleCancel = () => {
    abortRef.current?.abort();
    setPhase('idle');
    setSelectedFile(null);
    setUploadProgress(0);
    setExtractionStep('');
    setError('');
  };

  const handleRetry = () => {
    setPhase('idle');
    setError('');
    setSelectedFile(null);
  };

  // ── Section toggling ────────────────────────────────────────────────────────
  const toggleSection = (section: ImportSection) => {
    setSelectedSections(prev => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  };

  const toggleExpand = (section: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  };

  // ── Edit helpers ────────────────────────────────────────────────────────────
  const setPersonalField = (field: keyof ExtractedResumeData['personal_info'], value: string) => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      personal_info: { ...prev.personal_info, [field]: value },
    } : prev);
  };

  const setEducationField = (idx: number, field: keyof ResumeEducationDetail, value: string) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const edu = [...prev.education_details];
      edu[idx] = { ...edu[idx], [field]: value };
      return { ...prev, education_details: edu };
    });
  };

  const removeEducation = (idx: number) => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      education_details: prev.education_details.filter((_, i) => i !== idx),
    } : prev);
  };

  const addEducation = () => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      education_details: [...prev.education_details, { institution: '', degree: '' }],
    } : prev);
  };

  const setProjectField = (idx: number, field: keyof ResumeProject, value: string | string[]) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const projects = [...prev.projects];
      projects[idx] = { ...projects[idx], [field]: value };
      return { ...prev, projects };
    });
  };

  const removeProject = (idx: number) => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      projects: prev.projects.filter((_, i) => i !== idx),
    } : prev);
  };

  const addProject = () => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      projects: [...prev.projects, { title: '', desc: '', tech: [], contributions: [], github: '', live_url: '' }],
    } : prev);
  };

  const addProjectTech = (idx: number, techItem: string) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const projects = [...prev.projects];
      const existing = projects[idx].tech ?? [];
      if (!existing.includes(techItem)) {
        projects[idx] = { ...projects[idx], tech: [...existing, techItem] };
      }
      return { ...prev, projects };
    });
  };

  const removeProjectTech = (idx: number, techItem: string) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const projects = [...prev.projects];
      projects[idx] = {
        ...projects[idx],
        tech: (projects[idx].tech ?? []).filter(t => t !== techItem),
      };
      return { ...prev, projects };
    });
  };

  const setExperienceField = (idx: number, field: keyof ResumeExperience, value: string | string[]) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const experience = [...prev.experience];
      experience[idx] = { ...experience[idx], [field]: value };
      return { ...prev, experience };
    });
  };

  const removeExperience = (idx: number) => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      experience: prev.experience.filter((_, i) => i !== idx),
    } : prev);
  };

  const addExperience = () => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      experience: [...prev.experience, { org: '', role: '', type: '', dates: '', responsibilities: [], achievements: [] }],
    } : prev);
  };

  const removeSkill = (category: keyof ResumeSkillsBreakdown, skill: string) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const sb = { ...prev.skills_breakdown };
      sb[category] = (sb[category] ?? []).filter(s => s !== skill);
      return { ...prev, skills_breakdown: sb };
    });
  };

  const addSkill = (category: keyof ResumeSkillsBreakdown, skill: string) => {
    setEditedExtracted(prev => {
      if (!prev) return prev;
      const sb = { ...prev.skills_breakdown };
      if (!(sb[category] ?? []).includes(skill)) {
        sb[category] = [...(sb[category] ?? []), skill];
      }
      return { ...prev, skills_breakdown: sb };
    });
  };

  const addListItem = (key: 'certifications' | 'awards' | 'hackathons' | 'extracurriculars' | 'interests', item: string) => {
    const trimmed = item.trim();
    if (!trimmed) return;
    setEditedExtracted(prev => {
      if (!prev) return prev;
      if (prev[key].includes(trimmed)) return prev;
      return { ...prev, [key]: [...prev[key], trimmed] };
    });
  };

  const removeListItem = (key: 'certifications' | 'awards' | 'hackathons' | 'extracurriculars' | 'interests', idx: number) => {
    setEditedExtracted(prev => prev ? {
      ...prev,
      [key]: prev[key].filter((_, i) => i !== idx),
    } : prev);
  };

  // ── Conflict resolution helpers ─────────────────────────────────────────────
  const setConflictChoice = (field: string, choice: 'existing' | 'extracted' | 'merged', mergedValue?: string) => {
    setConflicts(prev => prev.map(c => c.field === field ? { ...c, chosen: choice, mergedValue } : c));
  };

  const proceedFromConflicts = () => setPhase('review');

  // ── Save ────────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!editedExtracted) return;
    setPhase('saving');
    setError('');

    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error('Please sign in again.');

      // Build update payload strictly from selected sections so unselected sections are never overwritten
      const update: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (selectedSections.has('personal_info')) {
        const pi = editedExtracted.personal_info;
        if (pi.name?.trim()) update['full_name'] = pi.name.trim();
        if (pi.headline?.trim()) update['headline'] = pi.headline.trim();
        if (pi.phone?.trim()) update['phone'] = pi.phone.trim();
        if (pi.location?.trim()) update['location'] = pi.location.trim();
        if (pi.linkedin?.trim()) update['linkedin_url'] = pi.linkedin.trim();
        if (pi.github?.trim()) update['github_url'] = pi.github.trim();
        if (pi.portfolio?.trim()) update['portfolio_url'] = pi.portfolio.trim();
      }

      if (selectedSections.has('education_details')) {
        update['education_details'] = editedExtracted.education_details;
        const firstEdu = editedExtracted.education_details[0];
        const eduSummary = firstEdu
          ? [firstEdu.degree, firstEdu.institution].filter(Boolean).join(' at ')
          : '';
        if (eduSummary) {
          update['education'] = eduSummary;
        }
      }

      if (selectedSections.has('skills_breakdown')) {
        update['skills_breakdown'] = editedExtracted.skills_breakdown;
        const extractedSkillsText = allSkills(editedExtracted.skills_breakdown).join(', ');
        const skillsConflict = conflicts.find(c => c.field === 'skills');
        if (skillsConflict) {
          if (skillsConflict.chosen === 'merged' && skillsConflict.mergedValue) {
            update['skills'] = skillsConflict.mergedValue;
          } else if (skillsConflict.chosen === 'extracted' && extractedSkillsText) {
            update['skills'] = extractedSkillsText;
          }
          // 'existing' — preserve existing plain-text skills
        } else if (extractedSkillsText) {
          update['skills'] = extractedSkillsText;
        }
      }

      if (selectedSections.has('projects')) {
        update['projects'] = editedExtracted.projects;
      }

      if (selectedSections.has('experience')) {
        update['experience'] = editedExtracted.experience;
      }

      if (selectedSections.has('certifications')) {
        update['certifications'] = editedExtracted.certifications;
      }

      if (selectedSections.has('achievements')) {
        update['achievements'] = [
          ...editedExtracted.awards,
          ...editedExtracted.hackathons,
          ...editedExtracted.extracurriculars,
        ];
      }

      // Apply conflict choices for personal & education fields
      conflicts.forEach(conflict => {
        if (
          (conflict.field === 'full_name' || conflict.field === 'headline' || conflict.field === 'location') &&
          selectedSections.has('personal_info')
        ) {
          if (conflict.chosen === 'existing') {
            delete update[conflict.field];
          } else if (conflict.chosen === 'merged' && conflict.mergedValue) {
            update[conflict.field] = conflict.mergedValue;
          }
        }
        if (conflict.field === 'education' && selectedSections.has('education_details')) {
          if (conflict.chosen === 'existing') {
            delete update['education'];
          }
        }
      });

      const sanitizedUpdate = sanitizePayload(update);

      const { data: savedProfile, error: upsertError } = await supabase
        .from('profiles')
        .upsert({ id: user.id, ...sanitizedUpdate }, { onConflict: 'id' })
        .select('*')
        .single();

      if (upsertError) throw upsertError;
      if (!savedProfile) {
        throw new Error('Profile update could not be verified. Please try again.');
      }

      setSuccessMsg('Profile updated successfully from your resume!');
      setPhase('done');
      onImportComplete(sanitizedUpdate as Partial<ExtendedUserProfile>);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save profile. Please try again.');
      setPhase('error');
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="ri-card">
      <div className="ri-card-header">
        <div className="ri-card-icon">
          <FileText size={20} />
        </div>
        <div>
          <h2 className="ri-card-title">Import Profile from Resume</h2>
          <p className="ri-card-subtitle">
            Upload your PDF resume and we&apos;ll extract your profile details automatically.
          </p>
        </div>
      </div>

      {/* ─── Error banner ─── */}
      {error && (
        <div className="ri-banner ri-banner-error" role="alert" aria-live="assertive">
          <AlertCircle size={15} />
          <span>{error}</span>
          <button type="button" className="ri-banner-close" onClick={() => setError('')} aria-label="Dismiss error">
            <X size={13} />
          </button>
        </div>
      )}

      {/* ─── Success banner ─── */}
      {successMsg && (
        <div className="ri-banner ri-banner-success" role="status" aria-live="polite">
          <CheckCircle2 size={15} />
          <span>{successMsg}</span>
          <button type="button" className="ri-banner-close" onClick={() => setSuccessMsg('')} aria-label="Dismiss">
            <X size={13} />
          </button>
        </div>
      )}

      {/* ═══ PHASE: idle — drop zone ════════════════════════════════════════════ */}
      {(phase === 'idle' || phase === 'validating' || phase === 'error') && (
        <div
          className={`ri-dropzone${isDragging ? ' ri-dropzone-active' : ''}${selectedFile ? ' ri-dropzone-selected' : ''}`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => !selectedFile && fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          aria-label="Drop PDF here or click to select"
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (!selectedFile) fileInputRef.current?.click();
            }
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ALLOWED_EXT}
            className="sr-only"
            onChange={handleInputChange}
            aria-label="Select PDF resume file"
          />
          {!selectedFile ? (
            <>
              <div className="ri-dropzone-icon">
                <Upload size={28} />
              </div>
              <p className="ri-dropzone-label">
                {isDragging ? 'Drop your PDF here' : 'Drag & drop your resume here'}
              </p>
              <p className="ri-dropzone-hint">PDF only · Max {MAX_SIZE_MB} MB</p>
              <button
                type="button"
                className="button button-secondary ri-browse-btn"
                onClick={e => { e.stopPropagation(); fileInputRef.current?.click(); }}
              >
                Browse files
              </button>
            </>
          ) : (
            <div className="ri-file-selected">
              <div className="ri-file-icon">
                <FileText size={22} />
              </div>
              <div className="ri-file-info">
                <span className="ri-file-name">{selectedFile.name}</span>
                <span className="ri-file-size">{(selectedFile.size / 1024).toFixed(0)} KB</span>
              </div>
              <div className="ri-file-actions">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={e => { e.stopPropagation(); void handleUpload(); }}
                >
                  <Upload size={14} /> Extract profile
                </button>
                <button
                  type="button"
                  className="ri-remove-file"
                  onClick={e => { e.stopPropagation(); setSelectedFile(null); setError(''); }}
                  aria-label="Remove file"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══ PHASE: uploading / extracting ══════════════════════════════════════ */}
      {(phase === 'uploading' || phase === 'extracting') && (
        <div className="ri-progress-panel">
          <div className="ri-progress-icon">
            <Loader2 size={30} className="ri-spin" />
          </div>
          <p className="ri-progress-title">
            {phase === 'uploading' ? 'Uploading resume…' : 'Extracting profile data…'}
          </p>
          <p className="ri-progress-step">{extractionStep || 'Preparing…'}</p>
          <div className="ri-progress-bar-wrap">
            <div className="ri-progress-bar" style={{ width: `${uploadProgress}%` }} />
          </div>
          <p className="ri-progress-pct">{uploadProgress}%</p>
          <button type="button" className="button button-secondary ri-cancel-btn" onClick={handleCancel}>
            <X size={13} /> Cancel
          </button>
        </div>
      )}

      {/* ═══ PHASE: conflicts ════════════════════════════════════════════════════ */}
      {phase === 'conflicts' && conflicts.length > 0 && (
        <div className="ri-conflict-panel">
          <div className="ri-conflict-header">
            <ArrowLeftRight size={18} />
            <div>
              <h3 className="ri-conflict-title">Conflict Resolution</h3>
              <p className="ri-conflict-subtitle">
                We found {conflicts.length} field{conflicts.length > 1 ? 's' : ''} that differ from your existing profile. Choose which value to keep.
              </p>
            </div>
          </div>

          {conflicts.map(conflict => (
            <div key={conflict.field} className="ri-conflict-item">
              <div className="ri-conflict-field-label">{conflict.label}</div>
              <div className="ri-conflict-options">
                {/* Existing */}
                <button
                  type="button"
                  className={`ri-conflict-option${conflict.chosen === 'existing' ? ' ri-conflict-option-selected' : ''}`}
                  onClick={() => setConflictChoice(conflict.field, 'existing')}
                >
                  <div className="ri-conflict-option-label">
                    <Eye size={12} /> Current value
                    {conflict.chosen === 'existing' && <CheckCircle2 size={12} className="ri-conflict-check" />}
                  </div>
                  <div className="ri-conflict-value">{conflict.existingValue || <em>empty</em>}</div>
                </button>
                {/* Extracted */}
                <button
                  type="button"
                  className={`ri-conflict-option${conflict.chosen === 'extracted' ? ' ri-conflict-option-selected' : ''}`}
                  onClick={() => setConflictChoice(conflict.field, 'extracted')}
                >
                  <div className="ri-conflict-option-label">
                    <FileText size={12} /> From resume
                    {conflict.chosen === 'extracted' && <CheckCircle2 size={12} className="ri-conflict-check" />}
                  </div>
                  <div className="ri-conflict-value ri-conflict-value-new">{conflict.extractedValue}</div>
                </button>
                {/* Merged (if applicable) */}
                {conflict.mergedValue && (
                  <button
                    type="button"
                    className={`ri-conflict-option${conflict.chosen === 'merged' ? ' ri-conflict-option-selected' : ''}`}
                    onClick={() => setConflictChoice(conflict.field, 'merged')}
                  >
                    <div className="ri-conflict-option-label">
                      <EyeOff size={12} /> Merge both
                      {conflict.chosen === 'merged' && <CheckCircle2 size={12} className="ri-conflict-check" />}
                    </div>
                    <div className="ri-conflict-value ri-conflict-value-merged">{conflict.mergedValue}</div>
                  </button>
                )}
              </div>
            </div>
          ))}

          <button type="button" className="button button-primary ri-conflict-proceed-btn" onClick={proceedFromConflicts}>
            Continue to Review
          </button>
        </div>
      )}

      {/* ═══ PHASE: review ═══════════════════════════════════════════════════════ */}
      {phase === 'review' && editedExtracted && (
        <div className="ri-review-panel">
          <div className="ri-review-header">
            <h3 className="ri-review-title">Review Extracted Profile</h3>
            <p className="ri-review-subtitle">
              Select the sections to import, review and edit the extracted data, then save.
            </p>
            {(extractionMeta || conflicts.length > 0) && (
              <div className="ri-links-row" style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                {extractionMeta?.pageCount && (
                  <span className="ri-section-count">
                    {extractionMeta.pageCount} page{extractionMeta.pageCount > 1 ? 's' : ''} parsed
                    {extractionMeta.isScanned ? ' (OCR)' : ''}
                  </span>
                )}
                {extractionMeta?.provider && (
                  <span
                    className="ri-section-count"
                    style={
                      extractionMeta.provider === 'heuristic-fallback'
                        ? { background: '#FEF3C7', color: '#92400E' }
                        : undefined
                    }
                  >
                    {extractionMeta.provider === 'heuristic-fallback'
                      ? 'Basic text parser (AI unavailable)'
                      : `AI extracted (${extractionMeta.provider})`}
                  </span>
                )}
                {conflicts.length > 0 && (
                  <button
                    type="button"
                    className="ri-link-pill"
                    onClick={() => setPhase('conflicts')}
                    style={{ background: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A' }}
                  >
                    <ArrowLeftRight size={12} />
                    {conflicts.length} conflict{conflicts.length > 1 ? 's' : ''} resolved · Edit
                  </button>
                )}
              </div>
            )}
            {(extractionMeta?.provider === 'heuristic-fallback' ||
              (Object.values(editedExtracted.personal_info).filter(Boolean).length === 0 &&
                editedExtracted.education_details.length === 0 &&
                allSkills(editedExtracted.skills_breakdown).length === 0 &&
                editedExtracted.projects.length === 0 &&
                editedExtracted.experience.length === 0 &&
                editedExtracted.certifications.length === 0 &&
                editedExtracted.awards.length === 0 &&
                editedExtracted.hackathons.length === 0 &&
                editedExtracted.extracurriculars.length === 0)) && (
              <div
                role="alert"
                style={{
                  marginTop: 8,
                  fontSize: 11,
                  color: '#92400E',
                  background: '#FFFBEB',
                  border: '1px solid #FDE68A',
                  borderRadius: 8,
                  padding: '8px 10px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  {extractionMeta?.provider === 'heuristic-fallback'
                    ? 'AI extraction was unavailable and fell back to basic text parsing, so some details may be incomplete. You can review and add missing items below.'
                    : 'No structured details could be extracted from this PDF (it may be scanned, image-only, or encrypted). Please try a text-based PDF or add your details manually below.'}
                </span>
              </div>
            )}
          </div>

          {/* ── Personal Info ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<Edit3 size={15} />}
              label="Personal Information"
              count={Object.values(editedExtracted.personal_info).filter(Boolean).length}
              selected={selectedSections.has('personal_info')}
              onToggle={() => toggleSection('personal_info')}
              expanded={expandedSections.has('personal_info')}
              onExpand={() => toggleExpand('personal_info')}
              badge={!editedExtracted.personal_info.name ? 'Missing name' : undefined}
            />
            {expandedSections.has('personal_info') && (
              <div className="ri-section-body">
                <div className="ri-fields-grid">
                  {([
                    ['name', 'Full Name', 'text', true],
                    ['headline', 'Headline / Title', 'text', false],
                    ['email', 'Email', 'email', true],
                    ['phone', 'Phone', 'tel', false],
                    ['location', 'Location', 'text', false],
                    ['linkedin', 'LinkedIn URL', 'url', false],
                    ['github', 'GitHub URL', 'url', false],
                    ['portfolio', 'Portfolio URL', 'url', false],
                  ] as [keyof ExtractedResumeData['personal_info'], string, string, boolean][]).map(([field, label, type, recommended]) => {
                    const val = (editedExtracted.personal_info[field] as string) ?? '';
                    return (
                      <label key={field} className="ri-field-label">
                        <span>
                          {label}
                          {recommended && !val && (
                            <span style={{ color: '#B45309', marginLeft: 6, fontWeight: 600 }}>(missing)</span>
                          )}
                        </span>
                        <input
                          type={type}
                          className="ri-field-input"
                          value={val}
                          onChange={e => setPersonalField(field, e.target.value)}
                          placeholder={`Enter ${label.toLowerCase()}`}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* ── Education ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<GraduationCap size={15} />}
              label="Education"
              count={editedExtracted.education_details.length}
              selected={selectedSections.has('education_details')}
              onToggle={() => toggleSection('education_details')}
              expanded={expandedSections.has('education_details')}
              onExpand={() => toggleExpand('education_details')}
              badge={editedExtracted.education_details.length === 0 ? 'None found' : undefined}
            />
            {expandedSections.has('education_details') && (
              <div className="ri-section-body">
                {editedExtracted.education_details.map((edu, idx) => (
                  <div key={idx} className="ri-edu-item">
                    <div className="ri-item-header">
                      <span className="ri-item-title">
                        {edu.institution || edu.degree || `Education ${idx + 1}`}
                      </span>
                      <button type="button" className="ri-item-remove" onClick={() => removeEducation(idx)} aria-label="Remove education">
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="ri-fields-grid">
                      {([
                        ['institution', 'Institution'],
                        ['degree', 'Degree'],
                        ['branch', 'Branch / Major'],
                        ['start_year', 'Start Year'],
                        ['grad_year', 'Graduation Year'],
                        ['cgpa', 'CGPA / Grade'],
                      ] as [keyof ResumeEducationDetail, string][]).map(([f, l]) => (
                        <label key={f} className="ri-field-label">
                          {l}
                          <input
                            type="text"
                            className="ri-field-input"
                            value={(edu[f] as string | null | undefined) ?? ''}
                            onChange={e => setEducationField(idx, f, e.target.value)}
                            placeholder={l}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
                <button type="button" className="ri-add-btn" onClick={addEducation}>
                  <Plus size={13} /> Add education
                </button>
              </div>
            )}
          </div>

          {/* ── Skills ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<Code2 size={15} />}
              label="Technical Skills"
              count={allSkills(editedExtracted.skills_breakdown).length}
              selected={selectedSections.has('skills_breakdown')}
              onToggle={() => toggleSection('skills_breakdown')}
              expanded={expandedSections.has('skills_breakdown')}
              onExpand={() => toggleExpand('skills_breakdown')}
              badge={allSkills(editedExtracted.skills_breakdown).length === 0 ? 'None found' : undefined}
            />
            {expandedSections.has('skills_breakdown') && (
              <div className="ri-section-body">
                {SKILL_CATEGORIES.map(({ key: cat, label }) => {
                  const skills = editedExtracted.skills_breakdown[cat] ?? [];
                  return (
                    <div key={cat} className="ri-skill-category">
                      <span className="ri-skill-cat-label">{label}</span>
                      <div className="ri-skill-tags">
                        {skills.map(s => (
                          <SkillTag key={s} label={s} onRemove={() => removeSkill(cat, s)} />
                        ))}
                        <AddSkillInline onAdd={skill => addSkill(cat, skill)} placeholder={`+ Add ${label.toLowerCase()}`} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── Projects ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<FolderGit2 size={15} />}
              label="Projects"
              count={editedExtracted.projects.length}
              selected={selectedSections.has('projects')}
              onToggle={() => toggleSection('projects')}
              expanded={expandedSections.has('projects')}
              onExpand={() => toggleExpand('projects')}
              badge={editedExtracted.projects.length === 0 ? 'None found' : undefined}
            />
            {expandedSections.has('projects') && (
              <div className="ri-section-body">
                {editedExtracted.projects.map((proj, idx) => (
                  <div key={idx} className="ri-project-item">
                    <div className="ri-item-header">
                      <span className="ri-item-title">{proj.title || `Project ${idx + 1}`}</span>
                      <button type="button" className="ri-item-remove" onClick={() => removeProject(idx)} aria-label="Remove project">
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="ri-fields-grid">
                      <label className="ri-field-label ri-field-full">
                        Title
                        <input type="text" className="ri-field-input" value={proj.title ?? ''} onChange={e => setProjectField(idx, 'title', e.target.value)} placeholder="Project title" />
                      </label>
                      <label className="ri-field-label ri-field-full">
                        Description
                        <textarea className="ri-field-input ri-field-textarea" value={proj.desc ?? ''} onChange={e => setProjectField(idx, 'desc', e.target.value)} placeholder="Project description" rows={2} />
                      </label>
                      <label className="ri-field-label">
                        GitHub URL
                        <input type="url" className="ri-field-input" value={proj.github ?? ''} onChange={e => setProjectField(idx, 'github', e.target.value)} placeholder="https://github.com/…" />
                      </label>
                      <label className="ri-field-label">
                        Live URL
                        <input type="url" className="ri-field-input" value={proj.live_url ?? ''} onChange={e => setProjectField(idx, 'live_url', e.target.value)} placeholder="https://…" />
                      </label>
                    </div>
                    <div className="ri-skill-tags ri-proj-tech" style={{ marginTop: 8 }}>
                      {(proj.tech ?? []).map(t => (
                        <SkillTag key={t} label={t} onRemove={() => removeProjectTech(idx, t)} />
                      ))}
                      <AddSkillInline onAdd={t => addProjectTech(idx, t)} placeholder="+ Tech" />
                    </div>
                  </div>
                ))}
                <button type="button" className="ri-add-btn" onClick={addProject}>
                  <Plus size={13} /> Add project
                </button>
              </div>
            )}
          </div>

          {/* ── Experience ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<Briefcase size={15} />}
              label="Experience"
              count={editedExtracted.experience.length}
              selected={selectedSections.has('experience')}
              onToggle={() => toggleSection('experience')}
              expanded={expandedSections.has('experience')}
              onExpand={() => toggleExpand('experience')}
              badge={editedExtracted.experience.length === 0 ? 'None found' : undefined}
            />
            {expandedSections.has('experience') && (
              <div className="ri-section-body">
                {editedExtracted.experience.map((exp, idx) => (
                  <div key={idx} className="ri-exp-item">
                    <div className="ri-item-header">
                      <span className="ri-item-title">{exp.role || `Experience ${idx + 1}`} {exp.org ? `@ ${exp.org}` : ''}</span>
                      <button type="button" className="ri-item-remove" onClick={() => removeExperience(idx)} aria-label="Remove experience">
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="ri-fields-grid">
                      <label className="ri-field-label">
                        Organisation
                        <input type="text" className="ri-field-input" value={exp.org ?? ''} onChange={e => setExperienceField(idx, 'org', e.target.value)} placeholder="Company / org" />
                      </label>
                      <label className="ri-field-label">
                        Role
                        <input type="text" className="ri-field-input" value={exp.role ?? ''} onChange={e => setExperienceField(idx, 'role', e.target.value)} placeholder="Job title" />
                      </label>
                      <label className="ri-field-label">
                        Type
                        <input type="text" className="ri-field-input" value={exp.type ?? ''} onChange={e => setExperienceField(idx, 'type', e.target.value)} placeholder="Internship / Full-time…" />
                      </label>
                      <label className="ri-field-label">
                        Dates
                        <input type="text" className="ri-field-input" value={exp.dates ?? ''} onChange={e => setExperienceField(idx, 'dates', e.target.value)} placeholder="Jan 2024 – May 2024" />
                      </label>
                      <label className="ri-field-label ri-field-full">
                        Responsibilities (one per line)
                        <textarea
                          className="ri-field-input ri-field-textarea"
                          value={(exp.responsibilities ?? []).join('\n')}
                          onChange={e =>
                            setExperienceField(
                              idx,
                              'responsibilities',
                              e.target.value.split('\n').map(s => s.trim()).filter(Boolean)
                            )
                          }
                          placeholder="Key responsibilities or impact..."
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

          {/* ── Certifications ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<Award size={15} />}
              label="Certifications"
              count={editedExtracted.certifications.length}
              selected={selectedSections.has('certifications')}
              onToggle={() => toggleSection('certifications')}
              expanded={expandedSections.has('certifications')}
              onExpand={() => toggleExpand('certifications')}
              badge={editedExtracted.certifications.length === 0 ? 'None found' : undefined}
            />
            {expandedSections.has('certifications') && (
              <div className="ri-section-body">
                <div className="ri-list-group">
                  {editedExtracted.certifications.map((c, i) => (
                    <div key={i} className="ri-list-item">
                      <span>{c}</span>
                      <button type="button" className="ri-item-remove" onClick={() => removeListItem('certifications', i)} aria-label={`Remove ${c}`}>
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                  <AddSkillInline onAdd={item => addListItem('certifications', item)} placeholder="+ Add certification" />
                </div>
              </div>
            )}
          </div>

          {/* ── Achievements ── */}
          <div className="ri-section">
            <SectionHeader
              icon={<Trophy size={15} />}
              label="Achievements & Activities"
              count={editedExtracted.awards.length + editedExtracted.hackathons.length + editedExtracted.extracurriculars.length}
              selected={selectedSections.has('achievements')}
              onToggle={() => toggleSection('achievements')}
              expanded={expandedSections.has('achievements')}
              onExpand={() => toggleExpand('achievements')}
              badge={
                editedExtracted.awards.length + editedExtracted.hackathons.length + editedExtracted.extracurriculars.length === 0
                  ? 'None found'
                  : undefined
              }
            />
            {expandedSections.has('achievements') && (
              <div className="ri-section-body">
                <div className="ri-list-group">
                  <span className="ri-skill-cat-label">Awards</span>
                  {editedExtracted.awards.map((a, i) => (
                    <div key={i} className="ri-list-item">
                      <span>{a}</span>
                      <button type="button" className="ri-item-remove" onClick={() => removeListItem('awards', i)} aria-label={`Remove ${a}`}>
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                  <AddSkillInline onAdd={item => addListItem('awards', item)} placeholder="+ Add award" />
                </div>

                <div className="ri-list-group">
                  <span className="ri-skill-cat-label">Hackathons</span>
                  {editedExtracted.hackathons.map((h, i) => (
                    <div key={i} className="ri-list-item">
                      <span>{h}</span>
                      <button type="button" className="ri-item-remove" onClick={() => removeListItem('hackathons', i)} aria-label={`Remove ${h}`}>
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                  <AddSkillInline onAdd={item => addListItem('hackathons', item)} placeholder="+ Add hackathon" />
                </div>

                <div className="ri-list-group">
                  <span className="ri-skill-cat-label">Extracurriculars</span>
                  {editedExtracted.extracurriculars.map((ex, i) => (
                    <div key={i} className="ri-list-item">
                      <span>{ex}</span>
                      <button type="button" className="ri-item-remove" onClick={() => removeListItem('extracurriculars', i)} aria-label={`Remove ${ex}`}>
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                  <AddSkillInline onAdd={item => addListItem('extracurriculars', item)} placeholder="+ Add activity" />
                </div>
              </div>
            )}
          </div>

          {/* ── Action bar ── */}
          <div className="ri-action-bar">
            <div className="ri-action-info">
              <span>
                {selectedSections.size} of 7 sections selected
              </span>
            </div>
            <div className="ri-action-buttons">
              <button type="button" className="button button-secondary" onClick={handleCancel}>
                Cancel
              </button>
              <button type="button" className="button button-primary" onClick={() => void handleSave()} disabled={selectedSections.size === 0}>
                <CheckCircle2 size={14} />
                Save selected sections
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ PHASE: saving ═══════════════════════════════════════════════════════ */}
      {phase === 'saving' && (
        <div className="ri-progress-panel">
          <div className="ri-progress-icon">
            <Loader2 size={30} className="ri-spin" />
          </div>
          <p className="ri-progress-title">Saving profile…</p>
        </div>
      )}

      {/* ═══ PHASE: done ═════════════════════════════════════════════════════════ */}
      {phase === 'done' && (
        <div className="ri-done-panel">
          <div className="ri-done-icon">
            <CheckCircle2 size={32} />
          </div>
          <h3 className="ri-done-title">Profile imported!</h3>
          <p className="ri-done-subtitle">{successMsg}</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="button button-secondary" onClick={handleRetry}>
              <RefreshCw size={13} /> Import another resume
            </button>
            {onClose && (
              <button type="button" className="button button-primary" onClick={onClose}>
                <CheckCircle2 size={13} /> Done
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Inline skill / item adder ────────────────────────────────────────────────
function AddSkillInline({ onAdd, placeholder = '+ Add' }: { onAdd: (s: string) => void; placeholder?: string }) {
  const [val, setVal] = useState('');
  const submit = () => {
    const trimmed = val.trim();
    if (trimmed) { onAdd(trimmed); setVal(''); }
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
        aria-label={placeholder}
      />
      {val && (
        <button type="button" className="ri-add-skill-btn" onClick={submit} aria-label="Add item">
          <Plus size={11} />
        </button>
      )}
    </span>
  );
}

// ─── Rich Profile Sections display ───────────────────────────────────────────
export function ProfileRichSections({ profile }: { profile: ExtendedUserProfile }) {
  const hasLinks = profile.linkedin_url || profile.github_url || profile.portfolio_url || profile.location || profile.phone;
  const hasEducation = profile.education_details && profile.education_details.length > 0;
  const hasProjects = profile.projects && profile.projects.length > 0;
  const hasExperience = profile.experience && profile.experience.length > 0;
  const hasSkillsBreakdown = profile.skills_breakdown && Object.values(profile.skills_breakdown).some(a => a && a.length > 0);
  const hasCerts = profile.certifications && profile.certifications.length > 0;
  const hasAchievements = profile.achievements && profile.achievements.length > 0;

  if (!hasLinks && !hasEducation && !hasProjects && !hasExperience && !hasSkillsBreakdown && !hasCerts && !hasAchievements) {
    return null;
  }

  return (
    <div className="ri-rich-sections">
      {/* Links */}
      {hasLinks && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <Link size={14} /> Links
          </h3>
          <div className="ri-links-row">
            {profile.linkedin_url && (
              <a href={toExternalUrl(profile.linkedin_url)} target="_blank" rel="noopener noreferrer" className="ri-link-pill">
                <Linkedin size={13} /> LinkedIn
              </a>
            )}
            {profile.github_url && (
              <a href={toExternalUrl(profile.github_url)} target="_blank" rel="noopener noreferrer" className="ri-link-pill">
                <Github size={13} /> GitHub
              </a>
            )}
            {profile.portfolio_url && (
              <a href={toExternalUrl(profile.portfolio_url)} target="_blank" rel="noopener noreferrer" className="ri-link-pill">
                <Globe size={13} /> Portfolio
              </a>
            )}
            {profile.location && (
              <span className="ri-link-pill ri-link-pill-muted">
                <MapPin size={13} /> {profile.location}
              </span>
            )}
            {profile.phone && (
              <span className="ri-link-pill ri-link-pill-muted">
                <Phone size={13} /> {profile.phone}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Skills Breakdown */}
      {hasSkillsBreakdown && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <Code2 size={14} /> Technical Skills
          </h3>
          {(Object.entries(profile.skills_breakdown!) as [string, string[]][]).map(([cat, skills]) =>
            skills && skills.length > 0 ? (
              <div key={cat} className="ri-skill-category">
                <span className="ri-skill-cat-label">{cat}</span>
                <div className="ri-skill-tags">
                  {skills.map(s => <SkillTag key={s} label={s} />)}
                </div>
              </div>
            ) : null
          )}
        </div>
      )}

      {/* Projects */}
      {hasProjects && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <FolderGit2 size={14} /> Projects
          </h3>
          <div className="ri-projects-grid">
            {profile.projects!.map((p, i) => (
              <div key={i} className="ri-project-card">
                <div className="ri-project-card-header">
                  <span className="ri-project-card-title">{p.title}</span>
                  <div className="ri-project-card-links">
                    {p.github && <a href={toExternalUrl(p.github)} target="_blank" rel="noopener noreferrer" aria-label="GitHub"><Github size={13} /></a>}
                    {p.live_url && <a href={toExternalUrl(p.live_url)} target="_blank" rel="noopener noreferrer" aria-label="Live URL"><Globe size={13} /></a>}
                  </div>
                </div>
                {p.desc && <p className="ri-project-card-desc">{p.desc}</p>}
                {p.tech && p.tech.length > 0 && (
                  <div className="ri-skill-tags">
                    {p.tech.map(t => <SkillTag key={t} label={t} />)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Experience */}
      {hasExperience && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <Briefcase size={14} /> Experience
          </h3>
          {profile.experience!.map((e, i) => (
            <div key={i} className="ri-exp-card">
              <div className="ri-exp-card-header">
                <div>
                  <span className="ri-exp-card-role">{e.role}</span>
                  {e.org && <span className="ri-exp-card-org"> @ {e.org}</span>}
                </div>
                <div className="ri-exp-card-meta">
                  {e.type && <span className="ri-exp-type-badge">{e.type}</span>}
                  {e.dates && <span className="ri-exp-dates">{e.dates}</span>}
                </div>
              </div>
              {e.responsibilities && e.responsibilities.length > 0 && (
                <ul className="ri-exp-list">
                  {e.responsibilities.slice(0, 3).map((r, j) => <li key={j}>{r}</li>)}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Certifications */}
      {hasCerts && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <Award size={14} /> Certifications
          </h3>
          <div className="ri-certs-list">
            {profile.certifications!.map((c, i) => (
              <div key={i} className="ri-cert-item">
                <CheckCircle2 size={13} />
                <span>{c}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Education Details */}
      {hasEducation && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <GraduationCap size={14} /> Education
          </h3>
          {profile.education_details!.map((edu, i) => (
            <div key={i} className="ri-exp-card">
              <div className="ri-exp-card-header">
                <div>
                  <span className="ri-exp-card-role">{edu.degree || 'Degree'}</span>
                  {edu.institution && <span className="ri-exp-card-org"> · {edu.institution}</span>}
                </div>
                <div className="ri-exp-card-meta">
                  {edu.branch && <span className="ri-exp-type-badge">{edu.branch}</span>}
                  {(edu.start_year || edu.grad_year) && (
                    <span className="ri-exp-dates">
                      {[edu.start_year, edu.grad_year].filter(Boolean).join(' – ')}
                    </span>
                  )}
                </div>
              </div>
              {edu.cgpa && <p className="ri-project-card-desc">CGPA / Grade: {edu.cgpa}</p>}
            </div>
          ))}
        </div>
      )}

      {/* Achievements */}
      {hasAchievements && (
        <div className="ri-rich-panel">
          <h3 className="ri-rich-heading">
            <Trophy size={14} /> Achievements &amp; Activities
          </h3>
          <div className="ri-certs-list">
            {profile.achievements!.map((a, i) => (
              <div key={i} className="ri-cert-item">
                <CheckCircle2 size={13} />
                <span>{a}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
