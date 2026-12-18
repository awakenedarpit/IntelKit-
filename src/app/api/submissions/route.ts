import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthUserId } from '@/lib/auth-helper';
import { getAdminSupabase } from '@/lib/supabase';
import { createClient } from '@/lib/supabase/server';
import { isValidHttpUrl } from '@/lib/security';
import { scrapeUrl, extractOpportunity } from '@/lib/ingest';
import type { Opportunity, OpportunitySubmission } from '@/lib/types';

const postSchema = z.object({
  url: z
    .string()
    .trim()
    .url('Please enter a valid URL including http:// or https://')
    .refine(isValidHttpUrl, 'Must be a valid, publicly reachable HTTP(S) URL'),
  category: z.string().trim().max(64).optional(),
  notes: z.string().trim().max(1000).optional(),
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_RE.test(value.trim()));
}

function toExternalUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return trimmed;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.startsWith('//')
      ? `https:${trimmed}`
      : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (['http:', 'https:'].includes(parsed.protocol)) {
      return parsed.toString();
    }
  } catch {
    // Fallback
  }
  return trimmed;
}

function normalizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(toExternalUrl(rawUrl));
    parsed.hash = '';
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    } else if (parsed.pathname === '/') {
      parsed.pathname = '';
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

async function resolveContributorName(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  userId: string,
): Promise<string> {
  try {
    const { data: profile } = await db
      .from('profiles')
      .select('full_name, display_name')
      .eq('id', userId)
      .maybeSingle();

    const profileName =
      (typeof profile?.full_name === 'string' && profile.full_name.trim()) ||
      (typeof profile?.display_name === 'string' && profile.display_name.trim()) ||
      null;
    if (profileName) return profileName;
  } catch {
    // Ignore profile lookup errors
  }

  try {
    const authClient = await createClient();
    const { data: { user } } = await authClient.auth.getUser();
    if (user && user.id === userId) {
      const metaName =
        (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()) ||
        (typeof user.user_metadata?.name === 'string' && user.user_metadata.name.trim()) ||
        (typeof user.email === 'string' && user.email.includes('@') ? user.email.split('@')[0] : null);
      if (metaName) return metaName;
    }
  } catch {
    // Ignore auth metadata fallback errors
  }

  return 'Community Member';
}

async function enrichContributorNames(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  opps: Opportunity[],
): Promise<Opportunity[]> {
  const uuidsToResolve = Array.from(
    new Set(
      opps
        .filter(o => !o.submitted_by_name && isUuid(o.submitted_by))
        .map(o => o.submitted_by as string),
    ),
  );

  const nameMap = new Map<string, string>();
  if (uuidsToResolve.length > 0) {
    try {
      const { data: profiles } = await db
        .from('profiles')
        .select('id, full_name, display_name')
        .in('id', uuidsToResolve);

      for (const p of profiles || []) {
        const name =
          (typeof p.full_name === 'string' && p.full_name.trim()) ||
          (typeof p.display_name === 'string' && p.display_name.trim()) ||
          null;
        if (name && typeof p.id === 'string') {
          nameMap.set(p.id, name);
        }
      }
    } catch {
      // Non-fatal
    }
  }

  return opps.map(o => ({
    ...o,
    url: o.url ? toExternalUrl(o.url) : o.url,
    submitted_by_name:
      o.submitted_by_name ||
      (o.submitted_by && nameMap.get(o.submitted_by)) ||
      (o.submitted_by && !isUuid(o.submitted_by) ? o.submitted_by : null) ||
      'Community Member',
  }));
}

function getUrlVariants(rawUrl: string): string[] {
  const trimmed = rawUrl.trim();
  const normalized = normalizeUrl(trimmed);
  const variants = new Set<string>([trimmed, normalized]);

  try {
    const parsed = new URL(normalized);
    if (parsed.pathname && !parsed.pathname.endsWith('/')) {
      const withSlash = new URL(parsed.toString());
      withSlash.pathname = `${withSlash.pathname}/`;
      variants.add(withSlash.toString());
    } else if (!parsed.pathname || parsed.pathname === '/') {
      const withRootSlash = new URL(parsed.toString());
      withRootSlash.pathname = '/';
      variants.add(withRootSlash.toString());
    }
  } catch {
    // Keep existing variants
  }

  return Array.from(variants);
}

async function getDb() {
  const admin = getAdminSupabase();
  if (admin) return admin;
  try {
    return await createClient();
  } catch {
    return null;
  }
}

/**
 * GET /api/submissions
 * Lists community submitted opportunities and submission records.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const userOnly = searchParams.get('user_only') === 'true';
  const category = searchParams.get('category');
  const search = searchParams.get('search')?.trim().toLowerCase();

  const userId = await getAuthUserId(req);

  if (!userId) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized. Please sign in.' },
      { status: 401 },
    );
  }

  const db = await getDb();
  if (!db) {
    return NextResponse.json({ ok: true, total: 0, opportunities: [], submissions: [] });
  }

  // 1. Fetch from opportunities where is_community = true
  let oppQuery = db
    .from('opportunities')
    .select('*')
    .eq('is_community', true)
    .order('created_at', { ascending: false })
    .limit(100);

  if (userOnly && userId) {
    oppQuery = oppQuery.eq('submitted_by', userId);
  } else {
    oppQuery = oppQuery.eq('visibility_status', 'approved');
  }

  if (category && category !== 'All' && category !== 'All categories') {
    oppQuery = oppQuery.eq('category', category);
  }

  const { data: opportunities, error: oppError } = await oppQuery;
  if (oppError) {
    return NextResponse.json({ ok: false, error: oppError.message }, { status: 500 });
  }

  // 2. Fetch submissions table records (only own or approved)
  let subQuery = db
    .from('opportunity_submissions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (userOnly && userId) {
    subQuery = subQuery.eq('submitted_by', userId);
  } else if (userId) {
    subQuery = subQuery.or(`submission_status.eq.Approved,submitted_by.eq.${userId}`);
  } else {
    subQuery = subQuery.eq('submission_status', 'Approved');
  }

  const { data: submissions } = await subQuery;

  let filteredOpps = (opportunities || []) as Opportunity[];
  if (search) {
    filteredOpps = filteredOpps.filter(
      o =>
        o.title.toLowerCase().includes(search) ||
        o.organization.toLowerCase().includes(search) ||
        (o.description && o.description.toLowerCase().includes(search)) ||
        (o.skills && o.skills.some(s => s.toLowerCase().includes(search))),
    );
  }

  const enrichedOpps = await enrichContributorNames(db, filteredOpps);

  return NextResponse.json({
    ok: true,
    total: enrichedOpps.length,
    opportunities: enrichedOpps,
    submissions: (submissions || []) as OpportunitySubmission[],
  });
}

/**
 * POST /api/submissions
 * Submits a new opportunity URL: authenticates user, validates, checks duplicates,
 * scrapes with Firecrawl, extracts with AI, and persists to Community Pool.
 */
export async function POST(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized. Please sign in to submit an opportunity.' },
      { status: 401 },
    );
  }

  const rawBody = await req.json().catch(() => null);
  if (!rawBody || typeof rawBody !== 'object') {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON request body.' },
      { status: 400 },
    );
  }

  const parsed = postSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      { ok: false, error: firstIssue?.message || 'Invalid submission payload.' },
      { status: 400 },
    );
  }

  const { url, category, notes } = parsed.data;
  const normalized = normalizeUrl(url);
  const urlVariants = getUrlVariants(url);

  const db = await getDb();
  if (!db) {
    return NextResponse.json(
      { ok: false, error: 'Database service is not configured.' },
      { status: 503 },
    );
  }

  try {
    // 1. Check for duplicates in opportunities using .in() (safe for URLs with commas/parens)
    const { data: existingOpp, error: dupCheckError } = await db
      .from('opportunities')
      .select('id, title, organization, url, category')
      .in('url', urlVariants)
      .limit(1)
      .maybeSingle();

    if (dupCheckError) {
      return NextResponse.json(
        { ok: false, error: `Could not verify duplicate status: ${dupCheckError.message}` },
        { status: 500 },
      );
    }

    if (existingOpp) {
      await db.from('opportunity_submissions').insert({
        id: crypto.randomUUID(),
        submitted_by: userId,
        submitted_url: normalized,
        opportunity_id: existingOpp.id,
        category: category || existingOpp.category || 'Opportunity',
        submission_status: 'Duplicate',
        moderation_notes: 'Duplicate: URL already exists in opportunities catalog.',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      return NextResponse.json(
        {
          ok: false,
          duplicate: true,
          message: `This opportunity is already cataloged as "${existingOpp.title}" (${existingOpp.organization}).`,
          existingOpportunity: existingOpp,
        },
        { status: 409 },
      );
    }

    // 2. Check for active pending/processing submissions for the same URL
    const { data: pendingSub } = await db
      .from('opportunity_submissions')
      .select('id, submitted_url, submission_status')
      .in('submitted_url', urlVariants)
      .in('submission_status', ['Pending', 'Processing'])
      .limit(1)
      .maybeSingle();

    if (pendingSub) {
      return NextResponse.json(
        {
          ok: false,
          duplicate: true,
          message: 'This link has already been submitted and is currently being processed.',
        },
        { status: 409 },
      );
    }

    // 3. Scrape webpage with Firecrawl
    let scraped: { markdown: string; title: string; description: string; url: string };
    try {
      scraped = await scrapeUrl(normalized);
    } catch (scrapeErr) {
      const errMessage = scrapeErr instanceof Error ? scrapeErr.message : 'Webpage scraping failed';

      await db.from('opportunity_submissions').insert({
        id: crypto.randomUUID(),
        submitted_by: userId,
        submitted_url: normalized,
        category: category || 'Opportunity',
        submission_status: 'Rejected',
        moderation_notes: `Scrape error: ${errMessage}`,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      return NextResponse.json(
        {
          ok: false,
          error: `Could not retrieve opportunity page content: ${errMessage}. Verify the URL is publicly accessible without login.`,
        },
        { status: 422 },
      );
    }

    // 4. Extract structured opportunity with AI and save to opportunities table
    const contributorName = await resolveContributorName(db, userId);
    let opportunity: Opportunity;
    try {
      opportunity = await extractOpportunity({
        url: normalized,
        markdown: scraped.markdown,
        pageTitle: scraped.title,
        submittedBy: userId,
        submittedByName: contributorName,
        isCommunity: true,
        visibilityStatus: 'approved',
        category: category || undefined,
        db,
      });
      opportunity = {
        ...opportunity,
        url: toExternalUrl(opportunity.url || normalized),
        submitted_by_name: opportunity.submitted_by_name || contributorName,
      };
    } catch (extractErr) {
      const errMessage = extractErr instanceof Error ? extractErr.message : 'AI extraction failed';

      await db.from('opportunity_submissions').insert({
        id: crypto.randomUUID(),
        submitted_by: userId,
        submitted_url: normalized,
        category: category || 'Opportunity',
        submission_status: 'Rejected',
        moderation_notes: `Extraction error: ${errMessage}`,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      return NextResponse.json(
        { ok: false, error: `AI analysis failed: ${errMessage}` },
        { status: 502 },
      );
    }

    // 5. Persist submission tracking record
    const submissionId = crypto.randomUUID();
    const now = new Date().toISOString();
    const submissionRecord: OpportunitySubmission = {
      id: submissionId,
      submitted_by: userId,
      submitted_url: normalized,
      opportunity_id: opportunity.id,
      category: opportunity.category || category || 'Community',
      submission_status: 'Approved',
      moderation_notes: notes ? `User note: ${notes}` : 'Extracted and verified by IntelKit AI',
      created_at: now,
      updated_at: now,
      opportunity,
    };

    const { error: subInsertError } = await db.from('opportunity_submissions').insert({
      id: submissionId,
      submitted_by: userId,
      submitted_url: normalized,
      opportunity_id: opportunity.id,
      category: submissionRecord.category,
      submission_status: 'Approved',
      moderation_notes: submissionRecord.moderation_notes,
      created_at: now,
      updated_at: now,
    });

    if (subInsertError) {
      console.warn('Could not save submission tracking row:', subInsertError.message);
    }

    return NextResponse.json(
      {
        ok: true,
        submission: submissionRecord,
        opportunity,
        message: 'Opportunity successfully extracted and added to Community Pool!',
      },
      { status: 201 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error processing submission';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
