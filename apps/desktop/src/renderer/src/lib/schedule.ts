import type { Discipline } from '@karate/core';
import type { OperatorMatch } from './pack';

export type ScheduleStatusFilter = 'all' | 'live' | 'upcoming' | 'done';
export type ScheduleClassStatus = 'upcoming' | 'partial' | 'live' | 'done';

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

function isFinishedMatchStatus(status: OperatorMatch['status']): boolean {
  return status === 'completed' || status === 'walkover' || status === 'empty';
}

/**
 * Sort key for the read-only schedule: tatami first, then running order. Like
 * the public schedule (where unplaced matches sit in its tatami 0 group),
 * matches without a tatami lead, followed by Tatami 1, 2, ... A bronze match
 * always stays at the end of its tatami, even if it is missing or sharing an
 * order number, and matches without an order fall last inside the tatami.
 */
export function compareScheduleMatches(left: OperatorMatch, right: OperatorMatch): number {
  const tatamiDiff = (left.tatami ?? 0) - (right.tatami ?? 0);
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

export interface ScheduleClassItem {
  eventId: string;
  eventName: string;
  discipline: Discipline;
  /** Matches currently visible under the status filter. */
  matches: OperatorMatch[];
  /** The live match of this class, even when it is hidden by the status filter. */
  liveMatch: OperatorMatch | null;
  totalMatches: number;
  remainingMatches: number;
  allFinished: boolean;
  status: ScheduleClassStatus;
}

export interface ScheduleGroup {
  tatami: number | null;
  classes: ScheduleClassItem[];
  liveClass: ScheduleClassItem | null;
}

/**
 * Groups the schedule the same way the public web schedule does: one card per
 * tatami, one collapsible row per class (event) inside it, ordered by tatami
 * and running order. Status filters only hide matches; each class keeps the
 * status of its full set of matches so a filtered view never relabels it.
 */
export function buildScheduleGroups(
  matches: OperatorMatch[],
  filters: ScheduleFilters,
): ScheduleGroup[] {
  const base = matches
    .filter((match) => match.status !== 'walkover' && match.status !== 'empty')
    .filter((match) => {
      if (filters.tatami === 'all') return true;
      if (filters.tatami === 'unset') return match.tatami == null;
      return match.tatami === filters.tatami;
    })
    .filter((match) => filters.eventId === 'all' || match.eventId === filters.eventId)
    .sort(compareScheduleMatches);

  const byTatami = new Map<number | null, Map<string, OperatorMatch[]>>();
  for (const match of base) {
    const tatami = match.tatami ?? null;
    let classes = byTatami.get(tatami);
    if (!classes) {
      classes = new Map();
      byTatami.set(tatami, classes);
    }
    const list = classes.get(match.eventId);
    if (list) list.push(match);
    else classes.set(match.eventId, [match]);
  }

  const groups: ScheduleGroup[] = [];
  for (const [tatami, classMap] of byTatami) {
    const classes: ScheduleClassItem[] = [];
    for (const [eventId, classMatches] of classMap) {
      const visibleMatches = classMatches.filter((match) =>
        matchesScheduleStatus(match, filters.status),
      );
      if (visibleMatches.length === 0) continue;

      const remainingMatches = classMatches.filter(
        (match) => !isFinishedMatchStatus(match.status),
      ).length;
      const liveMatch = classMatches.find((match) => match.status === 'live') ?? null;
      const allFinished = classMatches.length > 0 && remainingMatches === 0;
      const status: ScheduleClassStatus = liveMatch
        ? 'live'
        : allFinished
          ? 'done'
          : remainingMatches === classMatches.length
            ? 'upcoming'
            : 'partial';

      classes.push({
        eventId,
        eventName: classMatches[0].eventName,
        discipline: classMatches[0].discipline,
        matches: visibleMatches,
        liveMatch,
        totalMatches: classMatches.length,
        remainingMatches,
        allFinished,
        status,
      });
    }
    if (classes.length === 0) continue;
    groups.push({
      tatami,
      classes,
      liveClass: classes.find((item) => item.liveMatch) ?? null,
    });
  }
  return groups;
}
