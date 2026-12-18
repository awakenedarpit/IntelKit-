import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';
import { createClient } from '@/lib/supabase/server';
import { verifyUnsubscribeToken } from '@/lib/unsubscribe-token';

function renderUnsubscribeHtml(title: string, message: string, ok: boolean): NextResponse {
  const safeTitle = title.replace(/[<>&"]/g, '');
  const safeMessage = message.replace(/[<>&"]/g, '');
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle} — IntelKit</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #F8FAF9; color: #11221C; display: grid; place-items: center; min-height: 100vh; padding: 24px; }
    main { max-width: 480px; width: 100%; background: #FFFFFF; border: 1px solid #D5E0D9; border-radius: 16px; padding: 28px; box-shadow: 0 8px 30px rgba(6,61,46,0.06); }
    h1 { margin: 0 0 10px; font-size: 22px; color: #063D2E; }
    p { margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #3F524A; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; margin-bottom: 14px; background: ${ok ? '#EAF7F1' : '#FFF0F0'}; color: ${ok ? '#063D2E' : '#991B1B'}; }
    a { display: inline-block; background: #063D2E; color: #FFFFFF; text-decoration: none; font-weight: 700; font-size: 13px; padding: 10px 16px; border-radius: 9px; }
    a:focus-visible { outline: 3px solid #20BF7A; outline-offset: 2px; }
  </style>
</head>
<body>
  <main>
    <span class="badge">${ok ? 'Unsubscribed' : 'Invalid Request'}</span>
    <h1>${safeTitle}</h1>
    <p>${safeMessage}</p>
    <a href="/settings#notifications">Manage notification preferences</a>
  </main>
</body>
</html>`;

  return new NextResponse(html, {
    status: ok ? 200 : 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

async function applyUnsubscribeForUser(userId: string) {
  const adminDb = getAdminSupabase();
  if (adminDb) {
    // Disable active reminders for this user
    await adminDb
      .from('opportunity_reminders')
      .update({ is_enabled: false, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('is_enabled', true);

    // Update user metadata to record unsubscribe preference
    const { data: userRes } = await adminDb.auth.admin.getUserById(userId);
    const existingMeta = (userRes?.user?.user_metadata || {}) as Record<string, unknown>;
    await adminDb.auth.admin.updateUserById(userId, {
      user_metadata: {
        ...existingMeta,
        email_notifications_enabled: false,
        unsubscribed_at: new Date().toISOString(),
      },
    });
    return true;
  }

  return false;
}

/**
 * GET /api/unsubscribe?uid=...&token=...
 * Supports one-click unsubscribe links from reminder emails/notifications,
 * as well as authenticated session-based unsubscribe.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const uid = searchParams.get('uid') || '';
  const token = searchParams.get('token') || '';
  const wantsJson = req.headers.get('accept')?.includes('application/json');

  if (uid && token) {
    if (!verifyUnsubscribeToken(uid, token)) {
      if (wantsJson) {
        return NextResponse.json({ error: 'Invalid or expired unsubscribe token.' }, { status: 400 });
      }
      return renderUnsubscribeHtml(
        'Invalid unsubscribe link',
        'This unsubscribe link is invalid or has expired. Please sign in to manage your notification preferences in Settings.',
        false,
      );
    }

    await applyUnsubscribeForUser(uid);
    if (wantsJson) {
      return NextResponse.json({ ok: true, unsubscribed: true, userId: uid });
    }
    return renderUnsubscribeHtml(
      'You are unsubscribed',
      'You will no longer receive reminder or deadline email notifications from IntelKit. You can re-enable notifications at any time in Settings.',
      true,
    );
  }

  // Fallback: authenticated user session
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await supabase.auth.updateUser({
        data: {
          email_notifications_enabled: false,
          unsubscribed_at: new Date().toISOString(),
        },
      });
      await supabase
        .from('opportunity_reminders')
        .update({ is_enabled: false, updated_at: new Date().toISOString() })
        .eq('user_id', user.id)
        .eq('is_enabled', true);

      if (wantsJson) {
        return NextResponse.json({ ok: true, unsubscribed: true, userId: user.id });
      }
      return renderUnsubscribeHtml(
        'You are unsubscribed',
        'Your reminder notification preference has been turned off. You can re-enable it anytime in Settings.',
        true,
      );
    }
  } catch {
    // Session unavailable
  }

  if (wantsJson) {
    return NextResponse.json({ error: 'Missing unsubscribe token or authenticated session.' }, { status: 401 });
  }
  return renderUnsubscribeHtml(
    'Sign in required',
    'Please sign in to manage your notification preferences, or use the unsubscribe link provided in your notification.',
    false,
  );
}

/**
 * POST /api/unsubscribe
 * Supports RFC 8058 one-click unsubscribe POSTs and authenticated Settings toggles.
 */
export async function POST(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const uid = searchParams.get('uid') || '';
  const token = searchParams.get('token') || '';

  if (uid && token) {
    if (!verifyUnsubscribeToken(uid, token)) {
      return NextResponse.json({ error: 'Invalid unsubscribe token.' }, { status: 400 });
    }
    await applyUnsubscribeForUser(uid);
    return NextResponse.json({ ok: true, unsubscribed: true });
  }

  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized. Please sign in.' }, { status: 401 });
    }

    let enabled = false;
    try {
      const body = await req.json();
      if (typeof body?.enabled === 'boolean') {
        enabled = body.enabled;
      }
    } catch {
      // Empty body defaults to unsubscribe (enabled = false)
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      data: {
        email_notifications_enabled: enabled,
        ...(enabled ? { resubscribed_at: new Date().toISOString() } : { unsubscribed_at: new Date().toISOString() }),
      },
    });
    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    if (!enabled) {
      await supabase
        .from('opportunity_reminders')
        .update({ is_enabled: false, updated_at: new Date().toISOString() })
        .eq('user_id', user.id)
        .eq('is_enabled', true);
    }

    return NextResponse.json({ ok: true, email_notifications_enabled: enabled });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update notification preferences';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
