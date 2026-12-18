import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';
import { createClient } from '@/lib/supabase/server';

const USER_TABLES: Array<{ table: string; column: string }> = [
  { table: 'notification_history', column: 'user_id' },
  { table: 'opportunity_reminders', column: 'user_id' },
  { table: 'user_applications', column: 'user_id' },
  { table: 'applications', column: 'user_id' },
  { table: 'saved_opportunities', column: 'user_id' },
  { table: 'ai_fit_reports', column: 'user_id' },
  { table: 'opportunity_fit_reports', column: 'user_id' },
  { table: 'opportunity_submissions', column: 'submitted_by' },
  { table: 'profiles', column: 'id' },
];

/**
 * POST /api/account/delete
 * Permanently deletes an authenticated user's associated data and auth account
 * (when service role is configured) after explicit confirmation, then signs out.
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized. Please sign in first.' }, { status: 401 });
    }

    let confirmed = false;
    try {
      const body = await req.json();
      confirmed = body?.confirm === true;
    } catch {
      confirmed = false;
    }

    if (!confirmed) {
      return NextResponse.json(
        { error: 'Explicit confirmation is required to delete your account.' },
        { status: 400 },
      );
    }

    const adminDb = getAdminSupabase();
    const dbClient = adminDb || supabase;
    const deletedFrom: string[] = [];
    const warnings: string[] = [];

    for (const { table, column } of USER_TABLES) {
      const { error } = await dbClient.from(table).delete().eq(column, user.id);
      if (error) {
        // Ignore missing table errors across optional/legacy migrations; log others as warnings
        if (!/does not exist|relation/i.test(error.message)) {
          warnings.push(`${table}: ${error.message}`);
        }
      } else {
        deletedFrom.push(table);
      }
    }

    let authUserDeleted = false;
    if (adminDb) {
      const { error: deleteUserError } = await adminDb.auth.admin.deleteUser(user.id);
      if (deleteUserError) {
        warnings.push(`auth.admin.deleteUser: ${deleteUserError.message}`);
      } else {
        authUserDeleted = true;
      }
    } else {
      // No service role key available: record deletion request on metadata before signing out
      await supabase.auth.updateUser({
        data: {
          deletion_requested_at: new Date().toISOString(),
        },
      });
    }

    await supabase.auth.signOut();

    return NextResponse.json({
      ok: true,
      authUserDeleted,
      deletedFrom,
      warnings: warnings.length > 0 ? warnings : undefined,
      message: authUserDeleted
        ? 'Your account and all associated data have been permanently deleted.'
        : 'Your workspace data has been cleared, your deletion request has been recorded, and you have been signed out.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Account deletion failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
