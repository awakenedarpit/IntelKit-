/**
 * Safely parses a Fetch Response as JSON only when the Content-Type header
 * indicates JSON (or is empty in mocked tests), avoiding SyntaxError on HTML error pages.
 */
export async function safeReadJson<T = Record<string, unknown>>(res: Response): Promise<T | null> {
  const contentType = res.headers.get('content-type') || '';
  if (contentType && !contentType.toLowerCase().includes('application/json') && !contentType.toLowerCase().includes('+json')) {
    return null;
  }
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Normalizes a deadline string (YYYY-MM-DD or full ISO timestamp) to a valid ISO timestamp,
 * returning null for empty or unparseable values like "Rolling".
 */
export function normalizeDeadlineIso(deadline: string | null | undefined): string | null {
  if (!deadline) return null;
  const trimmed = deadline.trim();
  if (!trimmed) return null;
  const candidate = trimmed.includes('T') ? trimmed : `${trimmed}T23:59:59Z`;
  const parsed = new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Formats an opportunity deadline for display without producing "Invalid Date"
 * when the string already includes a time component or is non-ISO text.
 */
export function formatDeadlineDisplay(
  deadline: string | null | undefined,
  monthFormat: 'short' | 'long' = 'short',
  fallback = 'Not specified',
): string {
  if (!deadline) return fallback;
  const trimmed = deadline.trim();
  if (!trimmed) return fallback;
  const candidate = trimmed.includes('T') ? trimmed : `${trimmed}T00:00:00Z`;
  const parsed = new Date(candidate);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return parsed.toLocaleDateString('en', {
    month: monthFormat,
    day: 'numeric',
    year: 'numeric',
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Normalizes an external opportunity URL so it always has an explicit http:// or https://
 * protocol and never resolves as a relative internal IntelKit route.
 */
export function toExternalUrl(url: string | null | undefined): string {
  if (!url) return '#';
  const trimmed = url.trim();
  if (!trimmed || trimmed === '#') return '#';
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return '#';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return `https://${trimmed}`;
}

/**
 * Returns a human-readable contributor attribution label for community-pooled opportunities.
 */
export function getContributorLabel(
  submittedByName: string | null | undefined,
  submittedBy: string | null | undefined,
  isCommunity?: boolean,
): string | null {
  const name = submittedByName?.trim();
  if (name) return `Pooled by ${name}`;
  const raw = submittedBy?.trim();
  if (raw && !UUID_RE.test(raw)) return `Pooled by ${raw}`;
  if (isCommunity || raw) return 'Pooled by Community Member';
  return null;
}

/**
 * Deduplicates an array of opportunities by ID and normalized external URL.
 */
export function dedupeOpportunities<T extends { id: string; url?: string | null }>(items: T[]): T[] {
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const result: T[] = [];

  for (const item of items) {
    if (!item || !item.id || seenIds.has(item.id)) continue;
    const normUrl = toExternalUrl(item.url);
    const urlKey = normUrl !== '#' ? normUrl.toLowerCase().replace(/\/+$/, '') : '';
    if (urlKey && seenUrls.has(urlKey)) continue;

    seenIds.add(item.id);
    if (urlKey) seenUrls.add(urlKey);
    result.push(item);
  }

  return result;
}

/**
 * Deduplicates user-linked opportunity records (reminders, applications, saved items)
 * by opportunity_id, falling back to normalized title+deadline or record id.
 */
export function dedupeByOpportunityId<
  T extends {
    id?: string;
    opportunity_id?: string | null;
    opportunity?: { title?: string | null; deadline?: string | null } | null;
  },
>(items: T[]): T[] {
  const seenKeys = new Set<string>();
  const result: T[] = [];

  for (const item of items) {
    const oppId = item.opportunity_id?.trim();
    const title = item.opportunity?.title?.trim().toLowerCase();
    const deadline = item.opportunity?.deadline?.trim() || '';
    const key = oppId
      ? `opp:${oppId}`
      : title
      ? `td:${title}|${deadline}`
      : item.id
      ? `id:${item.id}`
      : '';

    if (key && seenKeys.has(key)) continue;
    if (key) seenKeys.add(key);
    result.push(item);
  }

  return result;
}
