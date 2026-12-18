import type { Opportunity } from './types';
import { computeUrgency } from './reminders-calc';

export type ModeFilter = 'All' | 'Online' | 'Offline' | 'Hybrid';
export type CompensationFilter = 'All' | 'Paid' | 'Free';
export type DeadlineFilter = 'All' | 'Closing Soon' | 'This Month' | 'Upcoming' | 'Rolling';
export type SourceFilter = 'All' | 'Community' | 'Curated';

const CATEGORY_ALIASES: Record<string, string> = {
  hackathon: 'Hackathon',
  hackathons: 'Hackathon',
  competition: 'Competition',
  competitions: 'Competition',
  contest: 'Competition',
  contests: 'Competition',
  internship: 'Internship',
  internships: 'Internship',
  fellowship: 'Fellowship',
  fellowships: 'Fellowship',
  scholarship: 'Scholarship',
  scholarships: 'Scholarship',
  grant: 'Grant',
  grants: 'Grant',
  workshop: 'Workshop',
  workshops: 'Workshop',
  program: 'Program',
  programs: 'Program',
  conference: 'Conference',
  conferences: 'Conference',
  bounty: 'Bounty',
  bounties: 'Bounty',
  'open source': 'Open Source',
  opensource: 'Open Source',
  research: 'Research',
  mentorship: 'Mentorship',
  mentorships: 'Mentorship',
};

export function normalizeCategoryLabel(raw?: string | null): string {
  const trimmed = (raw || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (CATEGORY_ALIASES[lower]) return CATEGORY_ALIASES[lower];

  // Fallback: strip trailing 's' for other simple plurals (e.g. "Bootcamps" -> "Bootcamp")
  const singularLower =
    lower.length > 3 && lower.endsWith('s') && !lower.endsWith('ss') && !lower.endsWith('us')
      ? lower.slice(0, -1)
      : lower;
  if (CATEGORY_ALIASES[singularLower]) return CATEGORY_ALIASES[singularLower];

  return singularLower.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function matchesCategory(o: Opportunity, selected: string): boolean {
  if (!selected || selected === 'All opportunities' || selected === 'All categories' || selected === 'All') {
    return true;
  }
  const target = normalizeCategoryLabel(selected);
  if (!target) return true;
  return (
    normalizeCategoryLabel(o.category) === target ||
    normalizeCategoryLabel(o.type) === target
  );
}

export function matchesMode(o: Opportunity, mode: ModeFilter): boolean {
  if (mode === 'All') return true;
  const text = `${o.mode || ''} ${o.location || ''}`.toLowerCase();
  const isHybrid = /\bhybrid\b/.test(text) || /\bhybrid\b/.test((o.description || '').toLowerCase());
  const isOffline = /\b(offline|in[- ]?person|on[- ]?site|campus)\b/.test(text);
  const isOnline = /\b(online|remote|virtual)\b/.test(text);

  if (mode === 'Hybrid') return isHybrid;
  if (mode === 'Offline') return isOffline && !isOnline;
  if (mode === 'Online') return isOnline && !isHybrid;
  return true;
}

export function hasPaidIndicator(o: Opportunity): boolean {
  const stipend = (o.stipend || '').trim();
  if (stipend && !/^(none|unpaid|n\/a|no|0|free)$/i.test(stipend)) {
    return true;
  }
  const haystack = `${(o.tags || []).join(' ')} ${o.type || ''} ${o.description || ''}`;
  if (/\bunpaid\b/i.test(haystack)) return false;
  return /\b(stipend|salary|paid|bounty|prize\s*pool|\$\s*\d+|₹\s*\d+|€\s*\d+)\b/i.test(haystack);
}

export function matchesCompensation(o: Opportunity, filter: CompensationFilter): boolean {
  if (filter === 'All') return true;
  const paid = hasPaidIndicator(o);
  if (filter === 'Paid') return paid;
  return !paid || /\b(free|no fee|unpaid|open[- ]?source)\b/i.test(`${o.stipend || ''} ${(o.tags || []).join(' ')} ${o.description || ''}`);
}

export function matchesDeadlineFilter(o: Opportunity, filter: DeadlineFilter): boolean {
  if (filter === 'All') return true;
  if (!o.deadline || /rolling|open/i.test(o.deadline)) {
    return filter === 'Rolling';
  }
  const { daysRemaining } = computeUrgency(o.deadline);
  if (daysRemaining === null) return filter === 'Rolling';
  if (filter === 'Closing Soon') return daysRemaining >= 0 && daysRemaining <= 7;
  if (filter === 'This Month') return daysRemaining >= 0 && daysRemaining <= 30;
  if (filter === 'Upcoming') return daysRemaining > 30;
  return false;
}

export function matchesSource(o: Opportunity, source: SourceFilter): boolean {
  if (source === 'All') return true;
  const isCommunity = Boolean(o.is_community || o.source === 'Community Submission');
  return source === 'Community' ? isCommunity : !isCommunity;
}
