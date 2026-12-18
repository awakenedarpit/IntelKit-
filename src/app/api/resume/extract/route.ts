import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/auth-helper';
import { parsePdf, isValidPdfBuffer } from '@/lib/pdf-parser';
import { extractResume, type ExtractedResume } from '@/lib/ai/resume-extractor';
import { getAdminSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Max file size: 10MB (10 * 1024 * 1024 bytes)
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10,485,760 bytes

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json(
    {
      success: false,
      data: null,
      error: {
        code,
        message,
      },
    },
    { status },
  );
}

function dedupeStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = typeof item === 'string' ? item.trim() : '';
    if (!trimmed || trimmed.toLowerCase() === 'undefined' || trimmed.toLowerCase() === 'null') continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

function formatExtractedData(extracted: ExtractedResume) {
  const personal = extracted.personal_info;
  const education = extracted.education ?? [];
  const education_details = extracted.education_details ?? education;
  const skills = extracted.skills;
  const skills_breakdown = extracted.skills_breakdown ?? skills;
  const projects = extracted.projects ?? [];
  const experience = extracted.experience ?? [];
  const certifications = dedupeStrings(extracted.certifications ?? extracted.additional?.certifications ?? []);
  const awards = dedupeStrings(extracted.awards ?? extracted.additional?.awards ?? []);
  const hackathons = dedupeStrings(extracted.hackathons ?? extracted.additional?.hackathons ?? []);
  const extracurriculars = dedupeStrings(extracted.extracurriculars ?? extracted.additional?.extracurriculars ?? []);
  const interests = dedupeStrings(extracted.interests ?? extracted.additional?.interests ?? []);
  const achievements = dedupeStrings([...awards, ...hackathons, ...extracurriculars]);

  return {
    ...extracted,
    personal,
    personal_info: personal,
    education,
    education_details,
    skills,
    skills_breakdown,
    projects,
    experience,
    certifications,
    achievements,
    awards,
    hackathons,
    extracurriculars,
    interests,
  };
}

function safeStr(val: string | null | undefined): string {
  if (val === null || val === undefined) return '';
  const trimmed = String(val).trim();
  if (!trimmed || trimmed.toLowerCase() === 'undefined' || trimmed.toLowerCase() === 'null') return '';
  return trimmed;
}

export async function POST(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || crypto.randomUUID();

  try {
    // 1. Authenticate user
    const userId = await getAuthUserId(req);
    if (!userId) {
      return errorResponse(401, 'UNAUTHORIZED', 'Unauthorized. Please sign in to extract your resume.');
    }

    // 2. Parse FormData
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return errorResponse(
        400,
        'INVALID_FORM_DATA',
        'Invalid form data. Please upload a PDF file via multipart/form-data.',
      );
    }

    const file = (formData.get('file') || formData.get('resume')) as File | null;
    const saveToProfile = formData.get('save_to_profile') === 'true';

    if (!file || typeof file !== 'object' || !('arrayBuffer' in file)) {
      return errorResponse(
        400,
        'MISSING_FILE',
        'No resume file provided. Please attach a PDF file with the field name "file".',
      );
    }

    // 3. Validate File Size (10MB limit)
    if (file.size > MAX_FILE_SIZE) {
      return errorResponse(
        413,
        'FILE_TOO_LARGE',
        `File size exceeds the 10MB limit (uploaded: ${(file.size / (1024 * 1024)).toFixed(2)} MB).`,
      );
    }

    // 4. Validate MIME Type & PDF Header
    const fileName = file.name || 'resume.pdf';
    const mimeType = file.type || '';
    const isPdfMime = mimeType === 'application/pdf' || mimeType === 'application/x-pdf';
    const hasPdfExtension = fileName.toLowerCase().endsWith('.pdf');

    if (!isPdfMime && !hasPdfExtension) {
      return errorResponse(
        400,
        'INVALID_FILE_TYPE',
        'Invalid file type. Only PDF documents are supported (MIME: application/pdf).',
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.length === 0) {
      return errorResponse(400, 'EMPTY_FILE', 'Uploaded file is empty (0 bytes).');
    }

    if (!isValidPdfBuffer(buffer)) {
      return errorResponse(
        400,
        'INVALID_PDF',
        'Corrupted or invalid PDF format. The file does not have a valid %PDF header.',
      );
    }

    console.info(
      `[api/resume/extract][${requestId}] Processing resume upload (size=${buffer.length} bytes, saveToProfile=${saveToProfile})`,
    );

    // 5. Parse PDF structure and extract text
    let parsedPdf;
    try {
      parsedPdf = await parsePdf(buffer, { requestId });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to parse PDF document';
      console.warn(`[api/resume/extract][${requestId}] PDF parse error: ${message}`);
      return errorResponse(422, 'PDF_PARSE_ERROR', `PDF parsing error: ${message}`);
    }

    // 6. Run AI extraction with Fallback Chain
    try {
      const extractionResult = await extractResume({
        parsedPdf,
        pdfBuffer: buffer,
        requestId,
      });

      const formattedData = formatExtractedData(extractionResult.extracted);

      // 7. Optional client-requested profile upsert
      let profileUpdated = false;
      if (saveToProfile) {
        const db = getAdminSupabase();
        if (db) {
          const { personal_info, education, skills_breakdown, projects, experience, certifications, achievements, interests } =
            formattedData;
          const skillsArray = dedupeStrings([
            ...skills_breakdown.languages,
            ...skills_breakdown.frameworks,
            ...skills_breakdown.databases,
            ...skills_breakdown.tools,
            ...skills_breakdown.cloud,
            ...skills_breakdown.ai_ml,
            ...skills_breakdown.other,
          ]);

          const firstEdu = education[0];
          const eduDegree = safeStr(firstEdu?.degree);
          const eduInstitution = safeStr(firstEdu?.institution);
          const educationSummary = eduDegree && eduInstitution
            ? `${eduDegree} at ${eduInstitution}`
            : eduDegree || eduInstitution;

          const { error: dbError } = await db.from('profiles').upsert(
            {
              id: userId,
              full_name: safeStr(personal_info.name),
              headline: safeStr(personal_info.headline),
              phone: safeStr(personal_info.phone),
              location: safeStr(personal_info.location),
              linkedin_url: safeStr(personal_info.linkedin),
              github_url: safeStr(personal_info.github),
              portfolio_url: safeStr(personal_info.portfolio),
              education: educationSummary,
              education_details: education,
              skills: skillsArray.join(', '),
              skills_breakdown,
              projects,
              experience,
              certifications,
              achievements,
              interests: interests.join(', '),
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'id' },
          );
          if (!dbError) {
            profileUpdated = true;
          } else {
            console.warn(`[api/resume/extract][${requestId}] Profile upsert failed: ${dbError.message}`);
          }
        }
      }

      // 8. Return extracted data for client-side review and conflict resolution
      return NextResponse.json({
        success: true,
        data: formattedData,
        extracted: formattedData,
        profile: formattedData,
        error: null,
        metadata: {
          requestId,
          pageCount: extractionResult.pageCount,
          isScanned: extractionResult.isScanned,
          sectionsCount: extractionResult.sectionsCount,
          provider: extractionResult.provider,
          model: extractionResult.model,
        },
        scanned_fallback: extractionResult.isScanned,
        profile_updated: profileUpdated,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error during extraction';
      console.error(`[api/resume/extract][${requestId}] Extraction failed: ${message}`);
      const isTimeout = /timeout|timed out/i.test(message);
      return errorResponse(
        isTimeout ? 504 : 500,
        isTimeout ? 'EXTRACTION_TIMEOUT' : 'EXTRACTION_FAILED',
        `Extraction engine error: ${message}`,
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error';
    console.error(`[api/resume/extract][${requestId}] Unhandled error: ${message}`);
    return errorResponse(500, 'INTERNAL_SERVER_ERROR', `Unexpected server error: ${message}`);
  }
}
