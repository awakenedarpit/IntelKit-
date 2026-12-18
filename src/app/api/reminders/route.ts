import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthUserId } from '@/lib/auth-helper';
import { getAdminSupabase } from '@/lib/supabase';
import type { Opportunity } from '@/lib/types';
import { resolveOpportunitiesMap } from '@/lib/opportunity-lookup';
import { calculateReminderDateTime, computeUrgency } from '@/lib/reminders-calc';
import { dedupeByOpportunityId } from '@/lib/safe-fetch';

const postSchema = z.object({
  id: z.string().uuid().optional(),
  opportunity_id: z.string().min(1),
  reminder_type: z.enum(['7_days', '3_days', '1_day', 'deadline_day', 'custom']),
  reminder_datetime: z.string().optional(),
  custom_date: z.string().optional(),
  is_enabled: z.boolean().default(true),
});

/**
 * GET /api/reminders?opportunity_id=xyz
 */
export async function GET(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const oppId = searchParams.get('opportunity_id');

  const db = getAdminSupabase();
  if (!db) {
    return NextResponse.json({ reminders: [] });
  }

  let query = db
    .from('opportunity_reminders')
    .select('*')
    .eq('user_id', userId)
    .order('reminder_datetime', { ascending: true });

  if (oppId) {
    query = query.eq('opportunity_id', oppId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Fetch opportunities to enrich reminders
  const oppMap = await resolveOpportunitiesMap(
    db,
    (data || []).map((r) => r.opportunity_id),
  );
  const remindersWithMeta = dedupeByOpportunityId(
    (data || []).map((r) => {
      const opp = oppMap.get(r.opportunity_id);
      const urgencyMeta = computeUrgency(opp?.deadline);
      return {
        ...r,
        opportunity: opp || null,
        ...urgencyMeta,
      };
    }),
  );

  return NextResponse.json({ ok: true, reminders: remindersWithMeta });
}

/**
 * POST /api/reminders
 */
export async function POST(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = postSchema.parse(body);

    const db = getAdminSupabase();
    if (!db) {
      return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
    }

    // Resolve opportunity deadline
    let opp: Opportunity | undefined;
    const { data } = await db.from('opportunities').select('*').eq('id', parsed.opportunity_id).maybeSingle();
    if (data) opp = data as Opportunity;

    const calculatedDateTime =
      parsed.reminder_datetime ||
      calculateReminderDateTime(opp?.deadline, parsed.reminder_type, parsed.custom_date);

    // Check if an existing reminder exists for this user + opportunity (at most one per opportunity)
    let reminderId = parsed.id;
    if (!reminderId) {
      const { data: existing } = await db
        .from('opportunity_reminders')
        .select('id')
        .eq('user_id', userId)
        .eq('opportunity_id', parsed.opportunity_id)
        .limit(1)
        .maybeSingle();

      if (existing?.id) {
        reminderId = existing.id;
      }
    }

    const payload = {
      ...(reminderId ? { id: reminderId } : {}),
      user_id: userId,
      opportunity_id: parsed.opportunity_id,
      reminder_type: parsed.reminder_type,
      reminder_datetime: calculatedDateTime,
      is_enabled: parsed.is_enabled,
      delivery_status: 'pending',
      updated_at: new Date().toISOString(),
    };

    const { data: saved, error } = await db
      .from('opportunity_reminders')
      .upsert(payload)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const urgencyMeta = computeUrgency(opp?.deadline);

    return NextResponse.json({
      ok: true,
      reminder: {
        ...saved,
        opportunity: opp || null,
        ...urgencyMeta,
      },
    }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid request payload';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * DELETE /api/reminders?id=... or ?opportunity_id=...
 */
export async function DELETE(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  const oppId = searchParams.get('opportunity_id');

  const db = getAdminSupabase();
  if (!db) {
    return NextResponse.json({ ok: false, error: 'Database not configured' }, { status: 503 });
  }

  if (id) {
    const { error } = await db
      .from('opportunity_reminders')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (oppId) {
    const { error } = await db
      .from('opportunity_reminders')
      .delete()
      .eq('opportunity_id', oppId)
      .eq('user_id', userId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Provide either id or opportunity_id parameter' }, { status: 400 });
}
