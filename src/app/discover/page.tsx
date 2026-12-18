import { OpportunitiesView } from '@/components/opportunities-view';
import { getAdminSupabase } from '@/lib/supabase';
import { enrichOpportunitiesWithContributors } from '@/lib/opportunity-lookup';
import type { Opportunity } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function DiscoverPage() {
  let items: Opportunity[] = [];
  const db = getAdminSupabase();
  if (db) {
    const { data } = await db
      .from('opportunities')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    if (Array.isArray(data)) {
      items = await enrichOpportunitiesWithContributors(db, data as Opportunity[]);
    }
  }
  return <OpportunitiesView items={items} />;
}
