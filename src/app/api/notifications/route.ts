import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthUserId } from '@/lib/auth-helper';
import { getAdminSupabase } from '@/lib/supabase';
import { resolveOpportunitiesMap } from '@/lib/opportunity-lookup';
import type { Opportunity } from '@/lib/types';

const postSchema = z.object({
  id: z.string().min(1).optional(),
  all: z.boolean().optional(),
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/notifications?unread_only=true
 */
export async function GET(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const unreadOnly = searchParams.get('unread_only') === 'true';

  const db = getAdminSupabase();
  if (!db) {
    return NextResponse.json({ ok: true, notifications: [], unreadCount: 0 });
  }

  let query = db
    .from('notification_history')
    .select('*')
    .eq('user_id', userId)
    .order('sent_at', { ascending: false })
    .limit(50);

  if (unreadOnly) {
    query = query.eq('delivery_status', 'unread');
  }

  const since14DaysIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();

  const [{ data, error }, { count: unreadCount }, { data: recentOpps }] = await Promise.all([
    query,
    db
      .from('notification_history')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('delivery_status', 'unread'),
    db
      .from('opportunities')
      .select('*')
      .gte('created_at', since14DaysIso)
      .order('created_at', { ascending: false })
      .limit(15),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Enrich DB notifications with opportunity info
  const oppMap = await resolveOpportunitiesMap(
    db,
    (data || []).map((notif) => notif.opportunity_id),
  );

  const dbNotifications = (data || []).map((notif) => {
    const opp = notif.opportunity_id ? oppMap.get(notif.opportunity_id) || null : null;
    return {
      ...notif,
      type: 'deadline_reminder' as const,
      created_at: notif.sent_at || notif.created_at,
      href: notif.opportunity_id ? `/opportunities/${encodeURIComponent(notif.opportunity_id)}` : '/reminders',
      sourceLabel: 'Deadline Reminder',
      opportunity: opp,
    };
  });

  // Resolve contributor names for recent community opportunities if missing
  const recentOppList = (recentOpps || []) as Opportunity[];
  const missingNameUuids = Array.from(
    new Set(
      recentOppList
        .filter((o) => o.is_community && !o.submitted_by_name && o.submitted_by && UUID_RE.test(o.submitted_by))
        .map((o) => o.submitted_by as string),
    ),
  );
  const profileNameMap = new Map<string, string>();
  if (missingNameUuids.length > 0) {
    const { data: profs } = await db
      .from('profiles')
      .select('id, full_name, display_name')
      .in('id', missingNameUuids);
    for (const p of profs || []) {
      const name =
        (typeof p.full_name === 'string' && p.full_name.trim()) ||
        (typeof p.display_name === 'string' && p.display_name.trim()) ||
        null;
      if (name && typeof p.id === 'string') {
        profileNameMap.set(p.id, name);
      }
    }
  }

  const newOppNotifications = recentOppList.map((opp) => {
    const contributorName =
      opp.submitted_by_name?.trim() ||
      (opp.submitted_by ? profileNameMap.get(opp.submitted_by) : undefined) ||
      (opp.submitted_by && !UUID_RE.test(opp.submitted_by) ? opp.submitted_by.trim() : null);

    const attribution = opp.is_community
      ? contributorName
        ? `Pooled by ${contributorName}`
        : 'Community Pool'
      : 'Added by IntelKit Admin';

    const timestamp = opp.created_at || new Date().toISOString();

    return {
      id: `new-opp-${opp.id}`,
      user_id: userId,
      opportunity_id: opp.id,
      notification_channel: 'in_app',
      type: 'new_opportunity' as const,
      title: `New opportunity: ${opp.title}`,
      message: `${opp.organization} • ${attribution}`,
      delivery_status: 'unread' as const,
      sent_at: timestamp,
      created_at: timestamp,
      href: `/opportunities/${encodeURIComponent(opp.id)}`,
      sourceLabel: opp.is_community ? 'Community Pool' : 'Admin',
      opportunity: opp,
    };
  });

  // Merge, deduplicate by id (and avoid duplicate new-opp + DB reminder for identical title/opp), and sort descending
  const seenIds = new Set<string>();
  const seenEvents = new Set<string>();
  const merged = [...newOppNotifications, ...dbNotifications]
    .filter((item) => {
      if (seenIds.has(item.id)) return false;
      const eventKey = `${item.type}:${item.opportunity_id || ''}:${item.title.toLowerCase()}`;
      if (seenEvents.has(eventKey)) return false;
      seenIds.add(item.id);
      seenEvents.add(eventKey);
      return true;
    })
    .sort((a, b) => {
      const ta = new Date(a.created_at || a.sent_at || 0).getTime();
      const tb = new Date(b.created_at || b.sent_at || 0).getTime();
      return tb - ta;
    });

  return NextResponse.json({
    ok: true,
    notifications: merged,
    unreadCount: (unreadCount || 0) + newOppNotifications.length,
  });
}

/**
 * POST /api/notifications
 * Body: { id: "uuid" | "new-opp-...", all: boolean }
 * Marks notifications as read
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
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
    }

    if (parsed.all) {
      const { data, error } = await db
        .from('notification_history')
        .update({ delivery_status: 'read' })
        .eq('user_id', userId)
        .eq('delivery_status', 'unread')
        .select();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, updatedCount: data?.length || 0 });
    }

    if (parsed.id) {
      if (parsed.id.startsWith('new-opp-')) {
        return NextResponse.json({ ok: true, updatedCount: 1 });
      }
      if (!UUID_RE.test(parsed.id)) {
        return NextResponse.json({ error: 'Invalid notification id' }, { status: 400 });
      }

      const { data, error } = await db
        .from('notification_history')
        .update({ delivery_status: 'read' })
        .eq('id', parsed.id)
        .eq('user_id', userId)
        .select();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, updatedCount: data?.length || 0 });
    }

    return NextResponse.json({ error: 'Provide either id or all: true' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid request payload';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * DELETE /api/notifications?id=... or ?all=true
 */
export async function DELETE(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  const all = searchParams.get('all') === 'true';

  const db = getAdminSupabase();
  if (!db) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  if (all) {
    const { error } = await db
      .from('notification_history')
      .delete()
      .eq('user_id', userId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (id) {
    const { error } = await db
      .from('notification_history')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Provide id or all=true parameter' }, { status: 400 });
}
