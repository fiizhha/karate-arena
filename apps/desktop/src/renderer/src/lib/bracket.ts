import type { OperatorMatch } from './pack';

export const POOL_THRESHOLD = 32;

export type BracketPoolTab = 'a' | 'b' | 'final';

export function isByeMatch(match: OperatorMatch): boolean {
  return match.status === 'walkover' || match.status === 'empty';
}

export function participantCount(matches: OperatorMatch[]): number {
  const ids = new Set<string>();
  for (const match of matches) {
    if (match.round !== 0) continue;
    if (match.a) ids.add(match.a.entryId);
    if (match.b) ids.add(match.b.entryId);
  }
  return ids.size;
}

export interface BracketSplit {
  usePools: boolean;
  rounds: number;
  poolRounds: number;
  poolSlotCount: number;
  /** Pool A keeps the original round-local indices; Pool B is shifted to 0-based indices. */
  pools: [OperatorMatch[], OperatorMatch[]];
  poolCounts: [number, number];
  finalMatch: OperatorMatch | null;
  bronzeMatch: OperatorMatch | null;
  main: OperatorMatch[];
}

/**
 * Splits a bracket with more than 32 participants into two pools that meet in
 * the overall final. Mirrors the web BracketBoard: the draw itself stays a
 * normal single-elimination bracket, only the view splits at the halfway point
 * of every pool round. Pool B carries global indices, so they are shifted back
 * to local indices for the pool grid.
 */
export function splitBracket(matches: OperatorMatch[]): BracketSplit {
  const main = matches
    .filter((match) => !match.isBronze)
    .sort((left, right) => left.round - right.round || left.index - right.index);
  const rounds = main.length > 0 ? Math.max(...main.map((match) => match.round)) + 1 : 0;
  const total = participantCount(matches);
  const usePools = total > POOL_THRESHOLD && rounds >= 2;
  const poolRounds = Math.max(0, rounds - 1);
  const poolSlotCount = 2 ** poolRounds;
  const finalMatch =
    rounds > 0
      ? main.find((match) => match.round === rounds - 1 && match.index === 0) ?? null
      : null;
  const bronzeMatch = matches.find((match) => match.isBronze) ?? null;
  const pools: [OperatorMatch[], OperatorMatch[]] = [[], []];

  if (usePools) {
    for (const match of main) {
      if (match.round >= poolRounds) continue;
      const half = 2 ** (rounds - 2 - match.round);
      if (match.index < half) {
        pools[0].push(match);
      } else {
        pools[1].push({ ...match, index: match.index - half });
      }
    }
  }

  return {
    usePools,
    rounds,
    poolRounds,
    poolSlotCount,
    pools,
    poolCounts: [participantCount(pools[0]), participantCount(pools[1])],
    finalMatch,
    bronzeMatch,
    main,
  };
}
