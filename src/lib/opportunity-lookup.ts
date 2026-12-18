import type { Opportunity } from './types';
import type { SupabaseClient } from '@supabase/supabase-js';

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
      for (const row of data) {
        if (row && typeof row.id === 'string') {
          map.set(row.id, row as Opportunity);
        }
      }
    }
  }

  return map;
}
