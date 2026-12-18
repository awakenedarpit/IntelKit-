import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getAdminSupabase } from '@/lib/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SignupSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters long.').max(128),
  fullName: z.string().trim().max(80).optional(),
  ageConsent: z.literal(true, {
    errorMap: () => ({
      message: 'Please confirm that you meet the minimum age requirement and agree to the Terms of Service and Privacy Policy.',
    }),
  }),
  redirectOrigin: z.string().url().optional(),
});

function isEmailDeliveryError(message: string): boolean {
  return /error sending confirmation email|email rate limit|over_email_send_rate_limit|smtp|mailer/i.test(message);
}

async function sendVerificationViaResend(email: string, actionLink: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;

  const from = process.env.FEEDBACK_FROM_EMAIL || 'IntelKit <onboarding@resend.dev>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: 'Confirm your IntelKit account',
      text: `Welcome to IntelKit!\n\nConfirm your email address by opening this link:\n${actionLink}\n\nIf you did not create an IntelKit account, you can ignore this email.`,
      html: `<div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0F172A;">
        <h2 style="margin:0 0 12px;color:#0F6593;">Confirm your IntelKit account</h2>
        <p style="margin:0 0 20px;line-height:1.6;color:#475569;">Click the button below to verify your email address and sign in to your IntelKit workspace.</p>
        <a href="${actionLink}" style="display:inline-block;padding:12px 20px;background:#0F6593;color:#FFFFFF;text-decoration:none;border-radius:10px;font-weight:600;">Confirm Email</a>
        <p style="margin:20px 0 0;font-size:12px;color:#64748B;">If you did not request this, you can safely ignore this email.</p>
      </div>`,
    }),
  });

  return res.ok;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = SignupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || 'Invalid sign-up details.' },
        { status: 400 },
      );
    }

    const { email, password, fullName, redirectOrigin } = parsed.data;
    const origin = redirectOrigin || request.nextUrl.origin;
    const emailRedirectTo = `${origin}/auth/callback?next=/`;
    const metadata: Record<string, string> = {
      age_consent_at: new Date().toISOString(),
    };
    if (fullName) {
      metadata.full_name = fullName;
    }

    const supabase = await createClient();
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: metadata,
        emailRedirectTo,
      },
    });

    if (!signUpError) {
      // Supabase returns empty identities array when email already exists and confirmation is enabled
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return NextResponse.json(
          { success: false, error: 'An account with this email already exists. Please sign in instead.' },
          { status: 409 },
        );
      }

      return NextResponse.json({
        success: true,
        requiresVerification: !data.session,
        message: data.session
          ? 'Account created! Redirecting to your workspace…'
          : 'Account created. Check your inbox for the verification link, then sign in.',
      });
    }

    // Handle Supabase built-in emailer rate limit / unconfigured SMTP fallback
    if (isEmailDeliveryError(signUpError.message)) {
      const admin = getAdminSupabase();
      if (admin) {
        // 1. If Resend is configured, generate a real signup link and send via Resend
        if (process.env.RESEND_API_KEY) {
          const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
            type: 'signup',
            email,
            password,
            options: {
              data: metadata,
              redirectTo: emailRedirectTo,
            },
          });

          if (!linkError && linkData?.properties?.action_link) {
            const sent = await sendVerificationViaResend(email, linkData.properties.action_link);
            if (sent) {
              return NextResponse.json({
                success: true,
                requiresVerification: true,
                message: 'Account created. Check your inbox for the verification link, then sign in.',
              });
            }
          }
        }

        // 2. In local development, allow direct account creation when Supabase mailer is rate-limited
        if (process.env.NODE_ENV === 'development') {
          const { data: created, error: createErr } = await admin.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: metadata,
          });

          if (createErr) {
            if (/already been registered|already exists/i.test(createErr.message)) {
              return NextResponse.json(
                { success: false, error: 'An account with this email already exists. Please sign in instead.' },
                { status: 409 },
              );
            }
            return NextResponse.json(
              { success: false, error: createErr.message },
              { status: 400 },
            );
          }

          if (created.user) {
            const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
            return NextResponse.json({
              success: true,
              requiresVerification: Boolean(signInErr),
              message: signInErr
                ? 'Account created. Please sign in with your email and password.'
                : 'Account created! Redirecting to your workspace…',
            });
          }
        }
      }

      return NextResponse.json(
        {
          success: false,
          error:
            'Confirmation email could not be sent (Supabase email rate limit or SMTP not configured). Please configure Resend SMTP in Supabase or use Continue with Google.',
        },
        { status: 429 },
      );
    }

    const status = /already registered|already exists/i.test(signUpError.message) ? 409 : 400;
    return NextResponse.json(
      { success: false, error: signUpError.message },
      { status },
    );
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Unable to create account right now.' },
      { status: 500 },
    );
  }
}
