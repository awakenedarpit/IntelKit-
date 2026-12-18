import { getAdminSupabase } from '@/lib/supabase';
import { enrichOpportunitiesWithContributors } from '@/lib/opportunity-lookup';
import type { Opportunity } from '@/lib/types';
import { SmartFilterView } from '@/components/smart-filter-view';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Smart Filter — IntelKit',
  description: 'View and filter all opportunities automatically organized by deadline urgency.',
};

export default async function SmartFilterPage() {
  let items: Opportunity[] = [];
  const db = getAdminSupabase();
  if (db) {
    const { data } = await db
      .from('opportunities')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (Array.isArray(data)) {
      items = await enrichOpportunitiesWithContributors(db, data as Opportunity[]);
    }
  }
  return <SmartFilterView items={items} />;
}
