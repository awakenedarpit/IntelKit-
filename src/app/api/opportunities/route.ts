import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/auth-helper';
import { getAdminSupabase } from '@/lib/supabase';
import { enrichOpportunitiesWithContributors } from '@/lib/opportunity-lookup';
import type { Opportunity } from '@/lib/types';

export async function GET(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
  }

  const db = getAdminSupabase();
  if (db) {
    const { data, error } = await db
      .from('opportunities')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (!error && data) {
      const items = await enrichOpportunitiesWithContributors(db, data as Opportunity[]);
      return NextResponse.json({ items, source: 'supabase' });
    }
  }
  return NextResponse.json({ items: [], source: 'supabase' });
}
