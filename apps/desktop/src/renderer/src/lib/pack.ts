import {
  FESTIVAL_MATCH_LABEL,
  isFestivalDraw,
  roundLabel,
  type AthleteRef,
  type Discipline,
  type KataMode,
  type MatchStatus,
} from '@karate/core';

export interface PackEvent {
  id: string;
  competitionId: string;
  name: string;
  code: string | null;
  discipline: string;
  gender: string;
  ageGroup: string | null;
  weightClass: string | null;
  bracketSize: number | null;
  thirdPlaceMode: string;
  kataMode: string;
  matchDurationSec: number;
  judgesCount: number;
  status: string;
  sortOrder: number;
  createdAt: string;
}

export interface PackEntry {
  entryId: string;
  eventId: string;
  athleteId: string;
  name: string;
  contingent: string | null;
  contingentId: string | null;
  seed: number | null;
}

export interface PackMatch {
  id: string;
  drawId: string;
  eventId: string;
  round: number;
  index: number;
  matchNo: number;
  isBronze: boolean;
  entryAId: string | null;
  entryBId: string | null;
  winnerEntryId: string | null;
  loserEntryId: string | null;
  scoreA: number | null;
  scoreB: number | null;
  status: string;
  tatami: number | null;
  orderNo: number | null;
  result: Record<string, unknown> | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface PackDraw {
  draw: {
    id: string;
    eventId: string;
    version: number;
    status: string;
    method: string;
    settings?: Record<string, unknown> | null;
    createdAt: string;
    publishedAt: string | null;
  };
  slots: Array<{ position: number; entryId: string | null }>;
  matches: PackMatch[];
  results: Array<{ eventId: string; entryId: string; rank: number; medal: string | null }>;
}

export interface DevicePack {
  generatedAt: string;
  device: { id: string; name: string; tatami: number };
  competition: {
    id: string;
    name: string;
    slug: string;
    venue: string | null;
    city: string | null;
    startDate: string | null;
    endDate: string | null;
  };
  events: PackEvent[];
  entriesByEvent: Record<string, PackEntry[]>;
  drawsByEvent: Record<string, PackDraw>;
}

export interface OperatorMatch {
  id: string;
  eventId: string;
  eventName: string;
  discipline: Discipline;
  kataMode: KataMode;
  judgesCount: number;
  durationSec: number;
  round: number;
  index: number;
  matchNo: number;
  isBronze: boolean;
  label: string;
  a: AthleteRef | null;
  b: AthleteRef | null;
  winner: AthleteRef | null;
  status: MatchStatus;
  scoreA: number | null;
  scoreB: number | null;
  result: Record<string, unknown> | null;
  tatami: number | null;
  orderNo: number | null;
  startedAt: string | null;
  completedAt: string | null;
  bracketSize: number;
}

export interface MatchOverride {
  winnerSide: 'aka' | 'ao';
  scoreA: number;
  scoreB: number;
  result: unknown;
  at: number;
}

const STATUS_ORDER: Record<MatchStatus, number> = {
  live: 0,
  ready: 1,
  pending: 2,
  completed: 3,
  walkover: 3,
  empty: 4,
};

export function isFestivalPackDraw(bundle: PackDraw | null | undefined): boolean {
  return isFestivalDraw(bundle?.draw.settings);
}

function toRef(entry: PackEntry | undefined): AthleteRef | null {
  if (!entry) return null;
  return {
    entryId: entry.entryId,
    athleteId: entry.athleteId,
    name: entry.name,
    contingent: entry.contingent ?? '',
    contingentId: entry.contingentId,
    seed: entry.seed,
  };
}

export function buildMatches(pack: DevicePack | null): OperatorMatch[] {
  if (!pack) return [];
  const eventById = new Map(pack.events.map((event) => [event.id, event]));
  const matches: OperatorMatch[] = [];

  for (const [eventId, bundle] of Object.entries(pack.drawsByEvent)) {
    const event = eventById.get(eventId);
    if (!event || bundle.draw.status !== 'published') continue;
    const entries = pack.entriesByEvent[eventId] ?? [];
    const refs = new Map(entries.map((entry) => [entry.entryId, toRef(entry)]));
    const festival = isFestivalPackDraw(bundle);
    const mainRounds =
      Math.max(
        0,
        ...bundle.matches.filter((match) => !match.isBronze).map((match) => match.round),
      ) + 1;

    for (const match of bundle.matches) {
      const status = match.status as MatchStatus;
      matches.push({
        id: match.id,
        eventId,
        eventName: event.name,
        discipline: event.discipline as Discipline,
        kataMode: (event.kataMode as KataMode) ?? 'wkf',
        judgesCount: event.judgesCount || 5,
        durationSec: event.matchDurationSec || 180,
        round: match.round,
        index: match.index,
        matchNo: match.matchNo,
        isBronze: match.isBronze,
        label: match.isBronze
          ? 'Perebutan Juara 3'
          : festival
            ? FESTIVAL_MATCH_LABEL
            : roundLabel(match.round, mainRounds),
        a: match.entryAId ? refs.get(match.entryAId) ?? null : null,
        b: match.entryBId ? refs.get(match.entryBId) ?? null : null,
        winner: match.winnerEntryId ? refs.get(match.winnerEntryId) ?? null : null,
        status,
        scoreA: match.scoreA,
        scoreB: match.scoreB,
        result: match.result,
        tatami: match.tatami,
        orderNo: match.orderNo,
        startedAt: match.startedAt,
        completedAt: match.completedAt,
        bracketSize: event.bracketSize ?? bundle.slots.length,
      });
    }
  }

  return sortMatches(matches);
}

export function sortMatches(matches: OperatorMatch[]): OperatorMatch[] {
  return [...matches].sort((left, right) => {
    const statusDiff = STATUS_ORDER[left.status] - STATUS_ORDER[right.status];
    if (statusDiff !== 0) return statusDiff;
    const tatamiDiff = (left.tatami ?? 99) - (right.tatami ?? 99);
    if (tatamiDiff !== 0) return tatamiDiff;
    const orderDiff = (left.orderNo ?? 999) - (right.orderNo ?? 999);
    if (orderDiff !== 0) return orderDiff;
    return left.matchNo - right.matchNo;
  });
}

export function applyOverride(
  match: OperatorMatch,
  override: MatchOverride | undefined,
): OperatorMatch {
  if (!override) return match;
  return {
    ...match,
    status: 'completed',
    winner: override.winnerSide === 'aka' ? match.a : match.b,
    scoreA: override.scoreA,
    scoreB: override.scoreB,
    result: (override.result as Record<string, unknown> | null) ?? null,
    completedAt: new Date(override.at).toISOString(),
  };
}

export function eventForMatch(pack: DevicePack | null, match: OperatorMatch): PackEvent | null {
  return pack?.events.find((event) => event.id === match.eventId) ?? null;
}
