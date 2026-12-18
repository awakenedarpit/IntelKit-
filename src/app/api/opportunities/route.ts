import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserId } from '@/lib/auth-helper';
import { getAdminSupabase } from '@/lib/supabase';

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
      return NextResponse.json({ items: data, source: 'supabase' });
    }
  }
  return NextResponse.json({ items: [], source: 'supabase' });
}
