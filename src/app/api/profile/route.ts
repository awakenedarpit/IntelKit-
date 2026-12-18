import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/auth-helper';
import { getAdminSupabase } from '@/lib/supabase';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STRING_FIELDS = [
  'full_name',
  'headline',
  'phone',
  'location',
  'linkedin_url',
  'github_url',
  'portfolio_url',
  'education',
  'skills',
  'interests',
] as const;

const ARRAY_JSONB_FIELDS = [
  'education_details',
  'projects',
  'experience',
  'certifications',
  'achievements',
] as const;

const SKILL_CATEGORIES = [
  'languages',
  'frameworks',
  'databases',
  'tools',
  'cloud',
  'ai_ml',
  'other',
] as const;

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

function isUndefinedLike(val: unknown): boolean {
  if (val === undefined || val === null) return true;
  if (typeof val === 'string') {
    const trimmed = val.trim().toLowerCase();
    return trimmed === 'undefined' || trimmed === 'null';
  }
  return false;
}

function sanitizeStringField(val: unknown): string {
  if (isUndefinedLike(val)) return '';
  if (Array.isArray(val)) {
    return val
      .map((item) => (isUndefinedLike(item) ? '' : String(item).trim()))
      .filter((s) => s.length > 0)
      .join(', ');
  }
  return String(val).trim();
}

function sanitizeJsonValue(val: unknown): unknown {
  if (val === undefined) return null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.toLowerCase() === 'undefined') return null;
    return trimmed;
  }
  if (Array.isArray(val)) {
    return val
      .filter((item) => item !== undefined)
      .map((item) => sanitizeJsonValue(item));
  }
  if (val !== null && typeof val === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v === undefined) continue;
      cleaned[k] = sanitizeJsonValue(v);
    }
    return cleaned;
  }
  return val;
}

function sanitizeSkillsBreakdown(val: unknown): Record<string, string[]> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
  const result: Record<string, string[]> = {};
  for (const [key, rawList] of Object.entries(val as Record<string, unknown>)) {
    if (!SKILL_CATEGORIES.includes(key as (typeof SKILL_CATEGORIES)[number]) && !Array.isArray(rawList)) {
      continue;
    }
    if (Array.isArray(rawList)) {
      result[key] = rawList
        .map((item) => (isUndefinedLike(item) ? '' : String(item).trim()))
        .filter((s) => s.length > 0);
    }
  }
  return result;
}

function sanitizeProfileRow(row: Record<string, unknown>) {
  const sanitized: Record<string, unknown> = {
    id: row.id,
    updated_at: row.updated_at ?? null,
  };
  for (const field of STRING_FIELDS) {
    sanitized[field] = sanitizeStringField(row[field]);
  }
  for (const field of ARRAY_JSONB_FIELDS) {
    const raw = row[field];
    sanitized[field] = Array.isArray(raw) ? sanitizeJsonValue(raw) : [];
  }
  sanitized.skills_breakdown = sanitizeSkillsBreakdown(row.skills_breakdown);
  return sanitized;
}

async function getProfileDbClient() {
  const admin = getAdminSupabase();
  if (admin) return admin;
  try {
    return await createClient();
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || crypto.randomUUID();
  try {
    const userId = await getAuthUserId(req);
    if (!userId) {
      return errorResponse(401, 'UNAUTHORIZED', 'Unauthorized. Please sign in to view your profile.');
    }

    const db = await getProfileDbClient();
    if (!db) {
      return errorResponse(503, 'SUPABASE_NOT_CONFIGURED', 'Database client is not configured.');
    }

    const { data, error } = await db
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error(`[api/profile][${requestId}] GET failed: ${error.message}`);
      return errorResponse(500, 'PROFILE_FETCH_FAILED', `Failed to load profile: ${error.message}`);
    }

    return NextResponse.json({
      success: true,
      data: data ? sanitizeProfileRow(data as Record<string, unknown>) : null,
      error: null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error';
    console.error(`[api/profile][${requestId}] GET unhandled error: ${message}`);
    return errorResponse(500, 'INTERNAL_SERVER_ERROR', `Unexpected server error: ${message}`);
  }
}

export async function PUT(req: NextRequest) {
  const requestId = req.headers.get('x-request-id') || crypto.randomUUID();
  try {
    const userId = await getAuthUserId(req);
    if (!userId) {
      return errorResponse(401, 'UNAUTHORIZED', 'Unauthorized. Please sign in to update your profile.');
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON.');
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return errorResponse(400, 'INVALID_PAYLOAD', 'Request body must be a JSON object.');
    }

    const payload = body as Record<string, unknown>;
    const updateData: Record<string, unknown> = {
      id: userId,
      updated_at: new Date().toISOString(),
    };

    // Support convenient aliases only when canonical keys are omitted
    const aliasedPayload: Record<string, unknown> = { ...payload };
    if (aliasedPayload.full_name === undefined && aliasedPayload.name !== undefined) {
      aliasedPayload.full_name = aliasedPayload.name;
    }
    if (aliasedPayload.linkedin_url === undefined && aliasedPayload.linkedin !== undefined) {
      aliasedPayload.linkedin_url = aliasedPayload.linkedin;
    }
    if (aliasedPayload.github_url === undefined && aliasedPayload.github !== undefined) {
      aliasedPayload.github_url = aliasedPayload.github;
    }
    if (aliasedPayload.portfolio_url === undefined && aliasedPayload.portfolio !== undefined) {
      aliasedPayload.portfolio_url = aliasedPayload.portfolio;
    }

    for (const field of STRING_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(aliasedPayload, field) && aliasedPayload[field] !== undefined) {
        updateData[field] = sanitizeStringField(aliasedPayload[field]);
      }
    }

    for (const field of ARRAY_JSONB_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(aliasedPayload, field) && aliasedPayload[field] !== undefined) {
        const raw = aliasedPayload[field];
        if (raw === null) {
          updateData[field] = [];
        } else if (Array.isArray(raw)) {
          updateData[field] = sanitizeJsonValue(raw);
        } else {
          return errorResponse(400, 'INVALID_FIELD_TYPE', `Field "${field}" must be an array.`);
        }
      }
    }

    if (Object.prototype.hasOwnProperty.call(aliasedPayload, 'skills_breakdown') && aliasedPayload.skills_breakdown !== undefined) {
      const raw = aliasedPayload.skills_breakdown;
      if (raw === null) {
        updateData.skills_breakdown = {};
      } else if (typeof raw === 'object' && !Array.isArray(raw)) {
        updateData.skills_breakdown = sanitizeSkillsBreakdown(raw);
      } else {
        return errorResponse(400, 'INVALID_FIELD_TYPE', 'Field "skills_breakdown" must be an object.');
      }
    }

    const db = await getProfileDbClient();
    if (!db) {
      return errorResponse(503, 'SUPABASE_NOT_CONFIGURED', 'Database client is not configured.');
    }

    const { data, error } = await db
      .from('profiles')
      .upsert(updateData, { onConflict: 'id' })
      .select('*')
      .single();

    if (error) {
      console.error(`[api/profile][${requestId}] PUT failed: ${error.message}`);
      return errorResponse(500, 'PROFILE_UPDATE_FAILED', `Failed to update profile: ${error.message}`);
    }

    return NextResponse.json({
      success: true,
      data: sanitizeProfileRow(data as Record<string, unknown>),
      error: null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error';
    console.error(`[api/profile][${requestId}] PUT unhandled error: ${message}`);
    return errorResponse(500, 'INTERNAL_SERVER_ERROR', `Unexpected server error: ${message}`);
  }
}

export { PUT as POST };
