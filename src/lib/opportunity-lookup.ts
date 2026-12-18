import type { Opportunity } from './types';
import type { SupabaseClient } from '@supabase/supabase-js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Batch-resolves missing `submitted_by_name` (and missing `submitted_by` via
 * `opportunity_submissions`) for opportunities, checking `profiles` first and
 * falling back to `auth.admin.getUserById`.
 */
export async function enrichOpportunitiesWithContributors(
  db: SupabaseClient | null,
  opps: Opportunity[],
): Promise<Opportunity[]> {
  if (!db || opps.length === 0) return opps;

  // 1. For opportunities missing both submitted_by_name and a UUID submitted_by,
  //    look up user_id in opportunity_submissions by opportunity_id or url.
  const oppIdsNeedingSub = opps
    .filter((o) => !o.submitted_by_name?.trim() && (!o.submitted_by || !UUID_RE.test(o.submitted_by)))
    .map((o) => o.id)
    .filter(Boolean);

  const urlsNeedingSub = opps
    .filter((o) => !o.submitted_by_name?.trim() && (!o.submitted_by || !UUID_RE.test(o.submitted_by)) && o.url)
    .map((o) => o.url)
    .filter(Boolean);

  const subUserByOppId = new Map<string, string>();
  const subUserByUrl = new Map<string, string>();

  if (oppIdsNeedingSub.length > 0 || urlsNeedingSub.length > 0) {
    const [byIdRes, byUrlRes] = await Promise.all([
      oppIdsNeedingSub.length > 0
        ? db
            .from('opportunity_submissions')
            .select('opportunity_id, user_id')
            .in('opportunity_id', oppIdsNeedingSub)
        : Promise.resolve({ data: null }),
      urlsNeedingSub.length > 0
        ? db
            .from('opportunity_submissions')
            .select('url, user_id')
            .in('url', urlsNeedingSub)
        : Promise.resolve({ data: null }),
    ]);

    for (const row of byIdRes.data || []) {
      if (typeof row.opportunity_id === 'string' && typeof row.user_id === 'string' && UUID_RE.test(row.user_id)) {
        subUserByOppId.set(row.opportunity_id, row.user_id);
      }
    }
    for (const row of byUrlRes.data || []) {
      if (typeof row.url === 'string' && typeof row.user_id === 'string' && UUID_RE.test(row.user_id)) {
        subUserByUrl.set(row.url, row.user_id);
      }
    }
  }

  // Attach any recovered submitted_by UUIDs
  const withRecoveredIds = opps.map((o) => {
    if (o.submitted_by && UUID_RE.test(o.submitted_by)) return o;
    const recoveredUid = subUserByOppId.get(o.id) || (o.url ? subUserByUrl.get(o.url) : undefined);
    return recoveredUid ? { ...o, submitted_by: recoveredUid } : o;
  });

  // 2. Batch-resolve all UUIDs missing submitted_by_name
  const missingUuids = Array.from(
    new Set(
      withRecoveredIds
        .filter((o) => !o.submitted_by_name?.trim() && o.submitted_by && UUID_RE.test(o.submitted_by))
        .map((o) => o.submitted_by as string),
    ),
  );

  if (missingUuids.length === 0) return withRecoveredIds;

  const nameMap = new Map<string, string>();
  const { data: profiles } = await db
    .from('profiles')
    .select('id, full_name, display_name')
    .in('id', missingUuids);

  for (const p of profiles || []) {
    const name =
      (typeof p.full_name === 'string' && p.full_name.trim()) ||
      (typeof p.display_name === 'string' && p.display_name.trim()) ||
      null;
    if (name && typeof p.id === 'string') {
      nameMap.set(p.id, name);
    }
  }

  const stillMissing = missingUuids.filter((id) => !nameMap.has(id));
  if (stillMissing.length > 0 && db.auth?.admin?.getUserById) {
    await Promise.all(
      stillMissing.map(async (uid) => {
        try {
          const { data } = await db.auth.admin.getUserById(uid);
          const u = data?.user;
          if (!u) return;
          const metaName =
            (typeof u.user_metadata?.full_name === 'string' && u.user_metadata.full_name.trim()) ||
            (typeof u.user_metadata?.name === 'string' && u.user_metadata.name.trim()) ||
            (u.email ? u.email.split('@')[0] : null);
          if (metaName) nameMap.set(uid, metaName);
        } catch {
          // Ignore auth admin lookup errors
        }
      }),
    );
  }

  return withRecoveredIds.map((o) => {
    if (o.submitted_by_name?.trim()) return o;
    const resolved = o.submitted_by ? nameMap.get(o.submitted_by) : undefined;
    return resolved ? { ...o, submitted_by_name: resolved } : o;
  });
}

/**
 * Resolves a map of opportunity ID -> Opportunity from the Supabase `opportunities` table.
 */
export async function resolveOpportunitiesMap(
  db: SupabaseClient | null,
  ids: Array<string | null | undefined>,
): Promise<Map<string, Opportunity>> {
  const map = new Map<string, Opportunity>();
  const uniqueIds = Array.from(new Set(ids.filter((id): id is string => Boolean(id))));

  if (db && uniqueIds.length > 0) {
    const { data } = await db
      .from('opportunities')
      .select('*')
      .in('id', uniqueIds);

    if (Array.isArray(data)) {
      const enriched = await enrichOpportunitiesWithContributors(db, data as Opportunity[]);
      for (const row of enriched) {
        if (row && typeof row.id === 'string') {
          map.set(row.id, row);
        }
      }
    }
  }

  return map;
}
