import { GoogleGenerativeAI } from '@google/generative-ai';
import crypto from 'crypto';
import { z } from 'zod';
import type { PdfParseResult } from '../pdf-parser';

// Timeouts & Config matching src/lib/ingest.ts
export const PROVIDER_TIMEOUT_MS = 25_000;
export const EXTRACTION_MAX_TOKENS = 4_096;

// ─── Helpers for lenient Zod coercion ──────────────────────────────────────

const stringOrNull = z.preprocess((val) => {
  if (val === null || val === undefined || val === '') return null;
  const s = String(val).trim();
  if (s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined' || s === 'n/a') return null;
  return s;
}, z.string().nullable().default(null));

const stringOrNumberOrNull = z.preprocess((val) => {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return val;
  const s = String(val).trim();
  if (s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined' || s === 'n/a') return null;
  const num = Number(s);
  return Number.isNaN(num) ? s : num;
}, z.union([z.string(), z.number()]).nullable().default(null));

const stringArray = z.preprocess((val) => {
  if (Array.isArray(val)) {
    return val
      .map((item) => (item === null || item === undefined ? '' : String(item).trim()))
      .filter((s) => s.length > 0);
  }
  if (typeof val === 'string' && val.trim().length > 0) {
    return val
      .split(/[,;\n•|]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
  return [];
}, z.array(z.string()).default([]));

// ─── Strict Zod Schemas ─────────────────────────────────────────────────────

export const PersonalInfoSchema = z.object({
  name: stringOrNull,
  headline: stringOrNull,
  email: stringOrNull,
  phone: stringOrNull,
  location: stringOrNull,
  linkedin: stringOrNull,
  github: stringOrNull,
  portfolio: stringOrNull,
}).default({});

export const EducationItemSchema = z.object({
  institution: stringOrNull,
  degree: stringOrNull,
  branch: stringOrNull,
  start_year: stringOrNumberOrNull,
  grad_year: stringOrNumberOrNull,
  current_year: stringOrNumberOrNull,
  cgpa: stringOrNumberOrNull,
  coursework: stringArray,
});

export const TechnicalSkillsSchema = z.object({
  languages: stringArray,
  frameworks: stringArray,
  databases: stringArray,
  tools: stringArray,
  cloud: stringArray,
  ai_ml: stringArray,
  other: stringArray,
}).default({});

export const ProjectItemSchema = z.object({
  title: stringOrNull,
  desc: stringOrNull,
  tech: stringArray,
  contributions: stringArray,
  github: stringOrNull,
  live_url: stringOrNull,
});

export const ExperienceItemSchema = z.object({
  org: stringOrNull,
  role: stringOrNull,
  type: stringOrNull,
  dates: stringOrNull,
  responsibilities: stringArray,
  achievements: stringArray,
});

export const AdditionalInfoSchema = z.object({
  certifications: stringArray,
  awards: stringArray,
  hackathons: stringArray,
  extracurriculars: stringArray,
  interests: stringArray,
}).default({});

export const ExtractedResumeSchema = z.object({
  personal_info: PersonalInfoSchema,
  education: z.array(EducationItemSchema).default([]),
  education_details: z.array(EducationItemSchema).optional(),
  skills: TechnicalSkillsSchema,
  skills_breakdown: TechnicalSkillsSchema.optional(),
  projects: z.array(ProjectItemSchema).default([]),
  experience: z.array(ExperienceItemSchema).default([]),
  additional: AdditionalInfoSchema,
  certifications: stringArray.optional(),
  awards: stringArray.optional(),
  hackathons: stringArray.optional(),
  extracurriculars: stringArray.optional(),
  interests: stringArray.optional(),
  raw_text_summary: stringOrNull,
});

export type PersonalInfo = z.infer<typeof PersonalInfoSchema>;
export type EducationItem = z.infer<typeof EducationItemSchema>;
export type TechnicalSkills = z.infer<typeof TechnicalSkillsSchema>;
export type ProjectItem = z.infer<typeof ProjectItemSchema>;
export type ExperienceItem = z.infer<typeof ExperienceItemSchema>;
export type AdditionalInfo = z.infer<typeof AdditionalInfoSchema>;
export type ExtractedResume = z.infer<typeof ExtractedResumeSchema>;

export interface ResumeExtractionResult {
  extracted: ExtractedResume;
  provider: 'gemini' | 'gemini-multimodal' | 'groq' | 'openrouter' | 'heuristic-fallback';
  model?: string;
  isScanned: boolean;
  pageCount: number;
  sectionsCount: number;
}

// ─── Network / Utility Functions ────────────────────────────────────────────

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function safeProviderError(error: unknown): string {
  return (error instanceof Error ? error.message : String(error))
    .replace(/https?:\/\/\S+/gi, '[provider-url]')
    .replace(/(api[_-]?key|authorization|bearer|token|secret)\s*[:=]\s*\S+/gi, '$1: [redacted]')
    .replace(/\b(?:AIza[0-9A-Za-z_-]{20,}|gsk_[0-9A-Za-z_-]{16,}|sk-[0-9A-Za-z_-]{16,})\b/g, '[redacted-key]')
    .slice(0, 600);
}

/**
 * Removes trailing commas before `}` or `]` outside of JSON string literals.
 */
function stripTrailingCommas(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === ',') {
      let j = i + 1;
      while (j < input.length && /\s/.test(input[j])) j += 1;
      if (j < input.length && (input[j] === '}' || input[j] === ']')) {
        continue;
      }
    }

    out += ch;
  }

  return out;
}

export function parseProviderJson(text: string): Record<string, unknown> {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('AI provider returned an empty response.');
  }

  // Prefer fenced JSON block if present, otherwise use full trimmed text
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const cleaned = (fenceMatch ? fenceMatch[1] : text)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('AI provider returned invalid JSON (no JSON object found).');
  }

  const candidate = cleaned.slice(start, end + 1);
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    try {
      parsed = JSON.parse(stripTrailingCommas(candidate));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Syntax error';
      throw new Error(`AI provider returned malformed JSON: ${msg}`);
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI provider returned JSON that is not an object.');
  }

  return parsed as Record<string, unknown>;
}

function chatCompletionText(message: unknown): string {
  if (!message || typeof message !== 'object') return '';
  const value = message as { content?: unknown; refusal?: unknown };
  if (typeof value.content === 'string') return value.content.trim();
  if (Array.isArray(value.content)) {
    return value.content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('')
      .trim();
  }
  if (typeof value.refusal === 'string') {
    throw new Error(`AI provider refused extraction: ${value.refusal.slice(0, 240)}`);
  }
  return '';
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function getGeminiStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const status = (error as { status?: unknown; statusCode?: unknown }).status
    ?? (error as { statusCode?: unknown }).statusCode;
  return typeof status === 'number' ? status : undefined;
}

function isTransientGeminiError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const status = getGeminiStatus(error);
  return [429, 500, 502, 503, 504].includes(status ?? -1)
    || /\b(429|500|502|503|504)\b|high demand|overloaded|temporarily unavailable|fetch failed|ECONNRESET|ETIMEDOUT|timed out|timeout/i.test(message);
}

function isModelUnavailableError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return getGeminiStatus(error) === 404 || /model .* not found|model is not available|not supported for generatecontent/i.test(message);
}

function isTimeoutError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /timed out|timeout|AbortError|TimeoutError/i.test(message);
}

function looksGarbledText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) return true;
  const words = trimmed.match(/[a-zA-Z]{2,}/g) || [];
  // If we have very few real alphabetic words relative to length, text is likely CID-garbled
  return words.length < 10 || (trimmed.length > 100 && words.join('').length / trimmed.length < 0.25);
}

// ─── Provider Implementations ───────────────────────────────────────────────

const RESUME_EXTRACTION_PROMPT = `Extract comprehensive structured student resume data into valid JSON matching this schema:
{
  "personal_info": {
    "name": "Full Name or null",
    "headline": "Target role or headline or null",
    "email": "email or null",
    "phone": "phone or null",
    "location": "City, State/Country or null",
    "linkedin": "LinkedIn profile URL or handle or null",
    "github": "GitHub profile URL or handle or null",
    "portfolio": "Portfolio/Website URL or null"
  },
  "education": [
    {
      "institution": "University/College/School name or null",
      "degree": "B.Tech, BS, MS, etc. or null",
      "branch": "Computer Science, Electrical, etc. or null",
      "start_year": 2020 or null,
      "grad_year": 2024 or null,
      "current_year": 3 or null,
      "cgpa": 8.8 or null,
      "coursework": ["Data Structures", "Algorithms"]
    }
  ],
  "skills": {
    "languages": ["Python", "TypeScript", "C++"],
    "frameworks": ["React", "Next.js", "Express"],
    "databases": ["PostgreSQL", "MongoDB", "Redis"],
    "tools": ["Git", "Docker", "VS Code"],
    "cloud": ["AWS", "Vercel", "GCP"],
    "ai_ml": ["PyTorch", "TensorFlow", "HuggingFace"],
    "other": ["System Design", "Agile"]
  },
  "projects": [
    {
      "title": "Project Title or null",
      "desc": "Short project description or null",
      "tech": ["React", "Node.js"],
      "contributions": ["Bullet point contribution 1"],
      "github": "Project GitHub URL or null",
      "live_url": "Live URL or null"
    }
  ],
  "experience": [
    {
      "org": "Organization / Company name or null",
      "role": "Job / Internship title or null",
      "type": "Internship | Full-time | Part-time | Freelance | Open Source | null",
      "dates": "Start - End dates or null",
      "responsibilities": ["Responsibility 1", "Responsibility 2"],
      "achievements": ["Achievement 1"]
    }
  ],
  "additional": {
    "certifications": ["AWS Certified Developer"],
    "awards": ["Hackathon Winner 2024"],
    "hackathons": ["HackMIT 2023"],
    "extracurriculars": ["Coding Club Lead"],
    "interests": ["Distributed Systems", "AI Agents"]
  }
}
Rules:
1. Return ONLY valid JSON.
2. Missing or unknown scalar fields MUST be null (never undefined).
3. Missing or empty list fields MUST be [] (empty array).
4. NEVER fabricate, infer, or guess any facts not explicitly present in the document.
5. Extract accurately and categorize skills into the appropriate buckets.`;

async function callGemini(
  genAI: GoogleGenerativeAI,
  modelName: string,
  prompt: string,
  pdfBuffer?: Buffer,
  isScanned?: boolean,
): Promise<string> {
  const model = genAI.getGenerativeModel({
    model: modelName,
    generationConfig: {
      responseMimeType: 'application/json',
      maxOutputTokens: EXTRACTION_MAX_TOKENS,
      temperature: 0.1,
    },
  });

  // Multimodal inline PDF for scanned OCR or when buffer is provided and scanned is flagged
  const contentParts: (string | { inlineData: { data: string; mimeType: string } })[] = [prompt];
  if (pdfBuffer && pdfBuffer.length > 0 && isScanned) {
    contentParts.push({
      inlineData: {
        data: pdfBuffer.toString('base64'),
        mimeType: 'application/pdf',
      },
    });
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await withTimeout(
        model.generateContent(contentParts),
        PROVIDER_TIMEOUT_MS,
        'Gemini request timed out',
      );
      const text = result.response.text();
      parseProviderJson(text);
      return text;
    } catch (error) {
      lastError = error;
      if (isTimeoutError(error) || !isTransientGeminiError(error) || attempt === 1) break;
      await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function callGroq(prompt: string): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY is not configured');

  const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
  let lastError: Error | undefined;
  let useJsonMode = true;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const payload: Record<string, unknown> = {
        model,
        messages: [
          { role: 'system', content: 'You are an expert resume parsing engine. Return only valid JSON conforming strictly to the requested schema.' },
          { role: 'user', content: prompt },
        ],
        max_tokens: EXTRACTION_MAX_TOKENS,
        temperature: 0.1,
      };
      if (useJsonMode) {
        payload.response_format = { type: 'json_object' };
      }

      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = body?.error?.message || `HTTP ${response.status}`;
        const code = body?.error?.code || '';
        if (response.status === 400 && useJsonMode && /json_validate_failed|response_format/i.test(`${code} ${detail}`)) {
          useJsonMode = false;
          continue;
        }
        const error = new Error(`Groq request failed (${response.status}): ${detail}`);
        if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 2) throw error;
        lastError = error;
      } else {
        const result = chatCompletionText(body?.choices?.[0]?.message);
        if (!result) throw new Error('Groq returned an empty response');
        parseProviderJson(result);
        return result;
      }
    } catch (error) {
      const detail = safeProviderError(error);
      const err = error instanceof Error ? error : new Error(detail);
      const retryable = /\b(429|500|502|503|504)\b|fetch failed|ECONNRESET|ETIMEDOUT|timed out/i.test(err.message);
      if (!retryable || attempt === 2) throw err;
      lastError = err;
    }
    await sleep(1000 * 2 ** attempt);
  }
  throw lastError || new Error('Groq request failed after retries');
}

async function callOpenRouter(prompt: string): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not configured');

  const model = process.env.OPENROUTER_MODEL || 'qwen/qwen3.6-flash';
  let lastError: Error | undefined;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.APP_BASE_URL || 'https://opportunity-kit-v2.vercel.app',
          'X-Title': 'IntelKit Resume Extractor',
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: 'You are an expert resume parsing engine. Return only valid JSON conforming strictly to the requested schema.' },
            { role: 'user', content: prompt },
          ],
          response_format: { type: 'json_object' },
          max_tokens: EXTRACTION_MAX_TOKENS,
          reasoning: { effort: 'none' },
          temperature: 0.1,
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = body?.error?.message || `HTTP ${response.status}`;
        const error = new Error(`OpenRouter request failed (${response.status}): ${detail}`);
        if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 2) throw error;
        lastError = error;
      } else {
        const result = chatCompletionText(body?.choices?.[0]?.message);
        if (!result) throw new Error('OpenRouter returned an empty response');
        parseProviderJson(result);
        return result;
      }
    } catch (error) {
      const detail = safeProviderError(error);
      const err = error instanceof Error ? error : new Error(detail);
      const retryable = /\b(429|500|502|503|504)\b|fetch failed|ECONNRESET|ETIMEDOUT|timed out/i.test(err.message);
      if (!retryable || attempt === 2) throw err;
      lastError = err;
    }
    await sleep(1000 * 2 ** attempt);
  }
  throw lastError || new Error('OpenRouter request failed after retries');
}

// ─── Rule-based Heuristic Fallback (Offline / Zero-Config fallback) ───────────

export function extractResumeHeuristically(text: string): ExtractedResume {
  // Normalize tabs to newlines for header parsing if text is space/tab-separated
  const lines = text
    .split(/[\r\n]+/)
    .flatMap((l) => l.split(/[\t|]+/))
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // Extract Email
  const emailMatch = text.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  const email = emailMatch ? emailMatch[1] : null;

  // Extract Phone (e.g., +1-555-0100, (555) 555-0100, +91 9876543210; avoid matching year ranges like 2020-2024)
  const phoneMatch = text.match(/(?:(?:\+\d{1,3}[-.\s]?)(?:\(?\d{2,4}\)?[-.\s]?)?\d{3,5}[-.\s]?\d{4,5}|\(\d{3}\)[-.\s]?\d{3}[-.\s]?\d{4}|\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b)/);
  const phone = phoneMatch ? phoneMatch[0].trim() : null;

  // Extract LinkedIn
  const linkedinMatch = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/(?:in|pub)\/([a-zA-Z0-9_-]+)/i);
  const linkedin = linkedinMatch ? linkedinMatch[0] : null;

  // Extract GitHub
  const githubMatch = text.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_-]+)/i);
  const github = githubMatch ? githubMatch[0] : null;

  // Extract Portfolio
  const portfolioMatch = text.match(/(?:https?:\/\/)(?!(?:www\.)?(?:linkedin|github)\.com)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?/i);
  const portfolio = portfolioMatch ? portfolioMatch[0] : null;

  // Extract Name (typically first non-empty segment before email/phone)
  let name: string | null = null;
  let headline: string | null = null;
  for (let i = 0; i < Math.min(lines.length, 6); i++) {
    const line = lines[i];
    if (
      line.includes('@') ||
      line.match(/\d{3}/) ||
      line.toLowerCase().startsWith('skills') ||
      line.toLowerCase().startsWith('education')
    ) {
      continue;
    }
    if (!name && line.length > 1 && line.length < 50 && !line.includes('http')) {
      // If line is like "John Doe - Software Engineer", split headline
      if (line.includes(' - ')) {
        const parts = line.split(' - ');
        name = parts[0].trim();
        headline = parts.slice(1).join(' - ').trim();
      } else {
        name = line;
      }
      continue;
    }
    if (name && !headline && line.length > 3 && line.length < 70 && !line.includes('http')) {
      headline = line;
      break;
    }
  }

  // Common Skills Dictionary
  const KNOWN_LANGUAGES = ['JavaScript', 'TypeScript', 'Python', 'Java', 'C++', 'C', 'C#', 'Go', 'Rust', 'Ruby', 'PHP', 'Swift', 'Kotlin', 'SQL', 'HTML', 'CSS'];
  const KNOWN_FRAMEWORKS = ['React', 'Next.js', 'Node.js', 'Express', 'Vue', 'Angular', 'Django', 'Flask', 'FastAPI', 'Spring Boot', 'Tailwind', 'TailwindCSS'];
  const KNOWN_DATABASES = ['PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'SQLite', 'Supabase', 'Firebase', 'Cassandra', 'DynamoDB'];
  const KNOWN_TOOLS = ['Git', 'GitHub', 'Docker', 'Kubernetes', 'Linux', 'Postman', 'Figma', 'Jira', 'Webpack', 'Vite'];
  const KNOWN_CLOUD = ['AWS', 'GCP', 'Azure', 'Vercel', 'Netlify', 'Cloudflare'];
  const KNOWN_AIML = ['PyTorch', 'TensorFlow', 'Scikit-Learn', 'Keras', 'OpenCV', 'HuggingFace', 'Pandas', 'NumPy', 'LLM'];

  const extractedSkills: TechnicalSkills = {
    languages: [],
    frameworks: [],
    databases: [],
    tools: [],
    cloud: [],
    ai_ml: [],
    other: [],
  };

  const findSkills = (dict: string[]) =>
    dict.filter((skill) => new RegExp(`\\b${skill.replace(/[+.]/g, '\\$&')}\\b`, 'i').test(text));

  extractedSkills.languages = findSkills(KNOWN_LANGUAGES);
  extractedSkills.frameworks = findSkills(KNOWN_FRAMEWORKS);
  extractedSkills.databases = findSkills(KNOWN_DATABASES);
  extractedSkills.tools = findSkills(KNOWN_TOOLS);
  extractedSkills.cloud = findSkills(KNOWN_CLOUD);
  extractedSkills.ai_ml = findSkills(KNOWN_AIML);

  const SECTION_BOUNDARY = '(?:\\n\\s*(?:education|academic background|technical skills|skills|work experience|professional experience|experience|projects|technical projects|certifications|certificates|licenses & certifications|awards|honors|achievements|hackathons|extracurriculars|extracurricular activities|activities|interests|hobbies)\\b|$)';

  const extractSectionLines = (headerPattern: string): string[] => {
    const re = new RegExp(`(?:^|\\n)\\s*(?:${headerPattern})[:\\s]*\\n([\\s\\S]*?)(?=${SECTION_BOUNDARY})`, 'i');
    const match = text.match(re);
    if (!match) return [];
    return match[1]
      .split(/\r?\n/)
      .map((l) => l.replace(/^[\s•\-*▪◦·]+/, '').trim())
      .filter((l) => l.length > 0);
  };

  // Extract Education items
  const education: EducationItem[] = [];
  const eduLines = extractSectionLines('education|academic background|academics');
  if (eduLines.length > 0) {
    const eduText = eduLines.join('\n');
    const degreeMatch = eduText.match(/\b(B\.?Tech|B\.?E\.?|B\.?S\.?|B\.?Sc|Bachelor|M\.?Tech|M\.?S\.?|M\.?Sc|Master|Ph\.?D|BCA|MCA|MBA)\b[^\n,]*/i);
    const years = eduText.match(/\b(20\d{2})\b/g) || [];
    const cgpaMatch = eduText.match(/\b(?:cgpa|gpa|percentage)[:\s]*([0-9.]+)/i);

    const firstYear = years[0];
    const lastYear = years[years.length - 1];

    education.push({
      institution: eduLines[0]?.slice(0, 140) || null,
      degree: degreeMatch ? degreeMatch[0].trim() : null,
      branch: eduText.match(/\b(CSE|Computer Science(?: and Engineering)?|ECE|Mechanical|Civil|IT|Data Science|AI)\b/i)?.[0] || null,
      start_year: years.length >= 2 && firstYear ? parseInt(firstYear, 10) : null,
      grad_year: lastYear ? parseInt(lastYear, 10) : null,
      current_year: null,
      cgpa: cgpaMatch ? parseFloat(cgpaMatch[1]) : null,
      coursework: [],
    });
  }

  // Extract Experience items
  const experience: ExperienceItem[] = [];
  const expLines = extractSectionLines('work experience|professional experience|experience|internships');
  if (expLines.length > 0) {
    experience.push({
      org: expLines[0]?.slice(0, 120) || null,
      role: expLines[1]?.slice(0, 120) || null,
      type: null,
      dates: expLines.find((l) => /\b(20\d{2}|present|current)\b/i.test(l)) || null,
      responsibilities: expLines.slice(2, 8),
      achievements: [],
    });
  }

  // Extract Projects items
  const projects: ProjectItem[] = [];
  const projLines = extractSectionLines('projects|technical projects|academic projects|personal projects');
  if (projLines.length > 0) {
    // Group consecutive lines or split by lines that look like titles (short, no leading bullet in original)
    let current: ProjectItem | null = null;
    for (const line of projLines) {
      const gh = line.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)?/i)?.[0] || null;
      if (!current || (line.length < 70 && !line.endsWith('.') && current.contributions.length > 0)) {
        if (current) projects.push(current);
        current = {
          title: line.slice(0, 120),
          desc: null,
          tech: [],
          contributions: [],
          github: gh,
          live_url: null,
        };
      } else {
        if (!current.desc) {
          current.desc = line;
        } else {
          current.contributions.push(line);
        }
        if (gh && !current.github) current.github = gh;
      }
    }
    if (current) projects.push(current);
  }

  const certifications = extractSectionLines('certifications|certificates|licenses & certifications');
  const awards = extractSectionLines('awards|honors|achievements|accomplishments');
  const hackathons = extractSectionLines('hackathons|competitions');
  const extracurriculars = extractSectionLines('extracurriculars|extracurricular activities|leadership|activities');
  const interests = extractSectionLines('interests|hobbies')
    .flatMap((l) => l.split(/[,;|]+/).map((s) => s.trim()))
    .filter((s) => s.length > 0);

  const additional = {
    certifications,
    awards,
    hackathons,
    extracurriculars,
    interests,
  };

  return {
    personal_info: {
      name,
      headline,
      email,
      phone,
      location: null,
      linkedin,
      github,
      portfolio,
    },
    education,
    education_details: education,
    skills: extractedSkills,
    skills_breakdown: extractedSkills,
    projects,
    experience,
    additional,
    certifications: additional.certifications,
    awards: additional.awards,
    hackathons: additional.hackathons,
    extracurriculars: additional.extracurriculars,
    interests: additional.interests,
    raw_text_summary: text.slice(0, 300),
  };
}

// ─── Main Extraction Orchestrator ───────────────────────────────────────────

function validateExtractedPayload(rawJson: Record<string, unknown>): ExtractedResume {
  const parsed = ExtractedResumeSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new Error(`Schema validation failed: ${parsed.error.issues[0]?.message || 'invalid structure'}`);
  }
  return {
    ...parsed.data,
    education_details: parsed.data.education_details || parsed.data.education,
    skills_breakdown: parsed.data.skills_breakdown || parsed.data.skills,
    certifications: parsed.data.certifications?.length ? parsed.data.certifications : parsed.data.additional.certifications,
    awards: parsed.data.awards?.length ? parsed.data.awards : parsed.data.additional.awards,
    hackathons: parsed.data.hackathons?.length ? parsed.data.hackathons : parsed.data.additional.hackathons,
    extracurriculars: parsed.data.extracurriculars?.length ? parsed.data.extracurriculars : parsed.data.additional.extracurriculars,
    interests: parsed.data.interests?.length ? parsed.data.interests : parsed.data.additional.interests,
  };
}

export async function extractResume(input: {
  parsedPdf: PdfParseResult;
  pdfBuffer?: Buffer;
  requestId?: string;
}): Promise<ResumeExtractionResult> {
  const { parsedPdf, pdfBuffer } = input;
  const requestId = input.requestId || crypto.randomUUID();
  const startedAt = Date.now();
  const isScanned = parsedPdf.isScanned;
  const trimmedText = parsedPdf.text.trim();
  const useInlinePdf = Boolean(
    pdfBuffer &&
    pdfBuffer.length > 0 &&
    pdfBuffer.length <= 4 * 1024 * 1024 &&
    (isScanned || trimmedText.length < 400 || looksGarbledText(trimmedText)),
  );

  console.info(
    `[resume-extractor][${requestId}] Starting extraction (pages=${parsedPdf.pageCount}, chars=${parsedPdf.characterCount}, isScanned=${isScanned}, inlinePdf=${useInlinePdf})`,
  );

  const prompt = `${RESUME_EXTRACTION_PROMPT}

Document Text:
${parsedPdf.text.slice(0, 24000)}`;

  let validatedData: ExtractedResume | null = null;
  let activeProvider: ResumeExtractionResult['provider'] = 'gemini';
  let usedModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash';

  const geminiKey = process.env.GEMINI_API_KEY;
  const genAI = geminiKey ? new GoogleGenerativeAI(geminiKey) : null;
  const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.6-flash';

  let geminiError: unknown = new Error('GEMINI_API_KEY is not configured');

  // 1. Primary Gemini (supports inline PDF OCR if scanned or text is sparse)
  if (genAI && (trimmedText.length >= 15 || useInlinePdf)) {
    try {
      const responseText = await callGemini(
        genAI,
        primaryModel,
        prompt,
        pdfBuffer,
        useInlinePdf,
      );
      validatedData = validateExtractedPayload(parseProviderJson(responseText));
      activeProvider = useInlinePdf ? 'gemini-multimodal' : 'gemini';
      usedModel = primaryModel;
    } catch (err) {
      geminiError = err;
      console.warn(`[resume-extractor][${requestId}] Gemini (${primaryModel}) failed: ${safeProviderError(err)}`);
    }

    // Secondary Gemini Model fallback
    if (
      !validatedData &&
      primaryModel !== fallbackModel &&
      (isTransientGeminiError(geminiError) || isModelUnavailableError(geminiError))
    ) {
      try {
        const responseText = await callGemini(
          genAI,
          fallbackModel,
          prompt,
          pdfBuffer,
          useInlinePdf,
        );
        validatedData = validateExtractedPayload(parseProviderJson(responseText));
        activeProvider = useInlinePdf ? 'gemini-multimodal' : 'gemini';
        usedModel = fallbackModel;
      } catch (err) {
        geminiError = err;
        console.warn(`[resume-extractor][${requestId}] Gemini fallback (${fallbackModel}) failed: ${safeProviderError(err)}`);
      }
    }
  }

  // 2. Groq Fallback (openai/gpt-oss-120b) — requires meaningful text
  if (!validatedData && process.env.GROQ_API_KEY && trimmedText.length >= 15) {
    try {
      const groqText = await callGroq(prompt);
      validatedData = validateExtractedPayload(parseProviderJson(groqText));
      activeProvider = 'groq';
      usedModel = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    } catch (err) {
      console.warn(`[resume-extractor][${requestId}] Groq failed: ${safeProviderError(err)}`);
    }
  }

  // 3. OpenRouter Fallback — requires meaningful text
  if (!validatedData && process.env.OPENROUTER_API_KEY && trimmedText.length >= 15) {
    try {
      const openRouterText = await callOpenRouter(prompt);
      validatedData = validateExtractedPayload(parseProviderJson(openRouterText));
      activeProvider = 'openrouter';
      usedModel = process.env.OPENROUTER_MODEL || 'qwen/qwen3.6-flash';
    } catch (err) {
      console.warn(`[resume-extractor][${requestId}] OpenRouter failed: ${safeProviderError(err)}`);
    }
  }

  // 4. Heuristic Fallback (deterministic fallback ensuring zero downtime and zero fabricated data)
  if (!validatedData) {
    const heuristic = extractResumeHeuristically(parsedPdf.text);
    console.info(
      `[resume-extractor][${requestId}] Completed via heuristic-fallback in ${Date.now() - startedAt}ms`,
    );
    return {
      extracted: heuristic,
      provider: 'heuristic-fallback',
      model: 'regex-heuristic-v1',
      isScanned: parsedPdf.isScanned,
      pageCount: parsedPdf.pageCount,
      sectionsCount: parsedPdf.sections.length,
    };
  }

  console.info(
    `[resume-extractor][${requestId}] Completed via ${activeProvider} (${usedModel}) in ${Date.now() - startedAt}ms`,
  );

  return {
    extracted: validatedData,
    provider: activeProvider,
    model: usedModel,
    isScanned: parsedPdf.isScanned,
    pageCount: parsedPdf.pageCount,
    sectionsCount: parsedPdf.sections.length,
  };
}
