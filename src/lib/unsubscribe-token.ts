import crypto from 'node:crypto';

function getUnsubscribeSecret(): string {
  return (
    process.env.UNSUBSCRIBE_SECRET ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'intelkit-unsubscribe-token-fallback'
  );
}

/**
 * Generates an HMAC-SHA256 token bound to a user ID for one-click unsubscribe links.
 */
export function createUnsubscribeToken(userId: string): string {
  return crypto
    .createHmac('sha256', getUnsubscribeSecret())
    .update(userId)
    .digest('base64url');
}

/**
 * Verifies an unsubscribe token in constant time.
 */
export function verifyUnsubscribeToken(userId: string, token: string): boolean {
  if (!userId || !token) return false;
  const expected = createUnsubscribeToken(userId);
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(token);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Builds a one-click unsubscribe URL for notification and email footers.
 */
export function buildUnsubscribeUrl(userId: string, baseUrl?: string): string {
  const token = createUnsubscribeToken(userId);
  const vercelOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.replace(/^https?:\/\//, '')}` : '';
  const configuredOrigin =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.APP_BASE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    vercelOrigin ||
    baseUrl ||
    '';
  const origin = configuredOrigin.replace(/\/+$/, '');
  const path = `/api/unsubscribe?uid=${encodeURIComponent(userId)}&token=${encodeURIComponent(token)}`;
  return origin ? `${origin}${path}` : path;
}
