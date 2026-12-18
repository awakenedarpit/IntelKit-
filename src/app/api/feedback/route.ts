import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthUserId } from '@/lib/auth-helper';
import { getAdminSupabase } from '@/lib/supabase';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FEEDBACK_CATEGORIES = [
  'Product Review',
  'New Feature Suggestion',
  'Bug Report',
  'UI / UX Improvement',
  'AI Fit Report / Resume Import',
  'General Feedback',
] as const;

const feedbackSchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES).default('General Feedback'),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  message: z
    .string()
    .trim()
    .min(3, 'Please enter at least 3 characters of feedback.')
    .max(2000, 'Feedback message must be 2000 characters or fewer.'),
});

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function resolveUserEmail(userId: string): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (data?.user?.id === userId && data.user.email) {
      return data.user.email;
    }
  } catch {
    // Session may be unavailable in override calls
  }

  try {
    const adminDb = getAdminSupabase();
    if (adminDb) {
      const { data } = await adminDb.auth.admin.getUserById(userId);
      if (data?.user?.email) return data.user.email;
    }
  } catch {
    // Ignore admin lookup failure
  }

  return null;
}

/**
 * POST /api/feedback
 * Stores authenticated user product feedback in public.product_feedback
 * and forwards it via Resend when RESEND_API_KEY is configured.
 */
export async function POST(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json(
      {
        success: false,
        data: null,
        error: { code: 'UNAUTHORIZED', message: 'Unauthorized. Please sign in.' },
      },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      {
        success: false,
        data: null,
        error: { code: 'INVALID_JSON', message: 'Invalid JSON request body.' },
      },
      { status: 400 },
    );
  }

  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'Invalid feedback payload.';
    return NextResponse.json(
      {
        success: false,
        data: null,
        error: { code: 'VALIDATION_ERROR', message: firstIssue },
      },
      { status: 400 },
    );
  }

  const { category, rating, message } = parsed.data;
  const senderEmail = await resolveUserEmail(userId);

  let savedRow: {
    id: string | null;
    category: string;
    rating: number | null;
    created_at: string;
  } | null = null;
  let dbErrorMessage: string | null = null;

  try {
    const adminDb = getAdminSupabase();
    const db = adminDb || (await createClient());

    const { data, error } = await db
      .from('product_feedback')
      .insert({
        user_id: userId,
        category,
        rating: rating ?? null,
        message,
      })
      .select('id, category, rating, created_at')
      .single();

    if (error) {
      dbErrorMessage = error.message;
    } else if (data) {
      savedRow = data;
    }
  } catch (err) {
    dbErrorMessage = err instanceof Error ? err.message : 'Database insert failed.';
  }

  let emailForwarded = false;
  let emailError: string | null = null;
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    const toEmail = process.env.FEEDBACK_TO_EMAIL?.trim() || 'raj2010arpit@gmail.com';
    const configuredFrom =
      process.env.RESEND_FROM_EMAIL?.trim() ||
      process.env.FEEDBACK_FROM_EMAIL?.trim() ||
      'IntelKit Feedback <onboarding@resend.dev>';
    const fallbackFrom = 'IntelKit Feedback <onboarding@resend.dev>';
    const subject = `[IntelKit Feedback] ${category}${rating ? ` (${rating}/5)` : ''}`;
    const ratingLine = rating ? `${rating}/5` : 'Not provided';
    const senderLine = senderEmail ? `${senderEmail} (${userId})` : userId;

    const textBody = [
      `Category: ${category}`,
      `Rating: ${ratingLine}`,
      `From: ${senderLine}`,
      '',
      'Message:',
      message,
    ].join('\n');

    const htmlBody = `
      <div style="font-family:system-ui,-apple-system,sans-serif;color:#11221C;line-height:1.6;">
        <h2 style="margin:0 0 12px;color:#063D2E;">New IntelKit Product Feedback</h2>
        <p style="margin:4px 0;"><strong>Category:</strong> ${escapeHtml(category)}</p>
        <p style="margin:4px 0;"><strong>Rating:</strong> ${escapeHtml(ratingLine)}</p>
        <p style="margin:4px 0;"><strong>From:</strong> ${escapeHtml(senderLine)}</p>
        <hr style="border:0;border-top:1px solid #E1E8E4;margin:16px 0;" />
        <p style="white-space:pre-wrap;margin:0;">${escapeHtml(message)}</p>
      </div>
    `.trim();

    const sendViaResend = async (fromAddress: string) =>
      fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [toEmail],
          ...(senderEmail ? { reply_to: senderEmail } : {}),
          subject,
          text: textBody,
          html: htmlBody,
        }),
      });

    try {
      let resendRes = await sendViaResend(configuredFrom);
      if (!resendRes.ok && configuredFrom !== fallbackFrom) {
        resendRes = await sendViaResend(fallbackFrom);
      }

      if (resendRes.ok) {
        emailForwarded = true;
      } else {
        const errPayload = await resendRes.json().catch(() => null);
        emailError =
          (errPayload && typeof errPayload.message === 'string' && errPayload.message) ||
          `Resend returned HTTP ${resendRes.status}`;
        console.error(`[feedback] Resend forwarding failed (${resendRes.status}): ${emailError}`);
      }
    } catch (err) {
      emailError = err instanceof Error ? err.message : 'Resend request failed';
      console.error('[feedback] Resend forwarding request failed');
    }
  }

  if (!savedRow && !emailForwarded) {
    const isTableMissing = Boolean(
      dbErrorMessage && /could not find the table|pgrst205|42p01|does not exist/i.test(dbErrorMessage),
    );
    return NextResponse.json(
      {
        success: false,
        data: null,
        error: {
          code: isTableMissing ? 'FEEDBACK_TABLE_MISSING' : 'DB_ERROR',
          message: isTableMissing
            ? 'The product_feedback table has not been created in Supabase yet and automated email forwarding failed' +
              (emailError ? ` (${emailError}).` : '.')
            : dbErrorMessage || emailError || 'Could not save or forward feedback.',
        },
      },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        id: savedRow?.id ?? null,
        category: savedRow?.category ?? category,
        rating: savedRow?.rating ?? rating ?? null,
        created_at: savedRow?.created_at ?? new Date().toISOString(),
        emailForwarded,
        emailError,
      },
      error: null,
    },
    { status: 201 },
  );
}
