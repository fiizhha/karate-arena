import type { OperatorMatch } from './pack';

export type ScheduleStatusFilter = 'all' | 'live' | 'upcoming' | 'done';

export interface ScheduleFilters {
  tatami: number | 'all' | 'unset';
  status: ScheduleStatusFilter;
  eventId: string | 'all';
}

export function matchesScheduleStatus(
  match: Pick<OperatorMatch, 'status'>,
  filter: ScheduleStatusFilter,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'live') return match.status === 'live';
  if (filter === 'done') return match.status === 'completed';
  return match.status === 'ready' || match.status === 'pending';
}

/**
 * Sort key for the read-only schedule: tatami first, then running order. A
 * bronze match always stays at the end of its tatami, even if it is missing or
 * sharing an order number, and matches without a tatami/order fall last.
 */
export function compareScheduleMatches(left: OperatorMatch, right: OperatorMatch): number {
  const tatamiDiff = (left.tatami ?? 999) - (right.tatami ?? 999);
  if (tatamiDiff !== 0) return tatamiDiff;
  if (left.isBronze !== right.isBronze) return left.isBronze ? 1 : -1;
  const orderDiff = (left.orderNo ?? 99999) - (right.orderNo ?? 99999);
  if (orderDiff !== 0) return orderDiff;
  return left.matchNo - right.matchNo;
}

/**
 * Filters and orders matches for the read-only schedule. Byes and empty
 * placeholders are left out just like the public schedule; they are not
 * played on a tatami.
 */
export function selectScheduleMatches(
  matches: OperatorMatch[],
  filters: ScheduleFilters,
): OperatorMatch[] {
  return matches
    .filter((match) => match.status !== 'walkover' && match.status !== 'empty')
    .filter((match) => {
      if (filters.tatami === 'all') return true;
      if (filters.tatami === 'unset') return match.tatami == null;
      return match.tatami === filters.tatami;
    })
    .filter((match) => filters.eventId === 'all' || match.eventId === filters.eventId)
    .filter((match) => matchesScheduleStatus(match, filters.status))
    .sort(compareScheduleMatches);
}

export interface ScheduleGroup {
  tatami: number | null;
  matches: OperatorMatch[];
}

export function groupScheduleByTatami(matches: OperatorMatch[]): ScheduleGroup[] {
  const groups: ScheduleGroup[] = [];
  for (const match of matches) {
    const tatami = match.tatami ?? null;
    const last = groups[groups.length - 1];
    if (last && last.tatami === tatami) last.matches.push(match);
    else groups.push({ tatami, matches: [match] });
  }
  return groups;
}
