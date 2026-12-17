import { describe, expect, it } from 'vitest';
import type { OperatorMatch } from './pack';
import { participantCount, splitBracket } from './bracket';

function entry(index: number) {
  return {
    entryId: `e${index}`,
    athleteId: `a${index}`,
    name: `Atlet ${index}`,
    contingent: `Kontingen ${index}`,
    contingentId: null,
    seed: null,
  };
}

function makeMatch(partial: Partial<OperatorMatch> & Pick<OperatorMatch, 'id' | 'round' | 'index' | 'matchNo'>): OperatorMatch {
  return {
    eventId: 'evt',
    eventName: 'Nomor Uji',
    discipline: 'kumite',
    kataMode: 'wkf',
    judgesCount: 5,
    durationSec: 180,
    isBronze: false,
    label: `M${partial.matchNo}`,
    a: null,
    b: null,
    winner: null,
    status: 'pending',
    scoreA: null,
    scoreB: null,
    result: null,
    tatami: null,
    orderNo: null,
    startedAt: null,
    completedAt: null,
    bracketSize: 8,
    ...partial,
  };
}

function bracket(size: number): OperatorMatch[] {
  const rounds = Math.log2(size);
  const rows: OperatorMatch[] = [];
  let matchNo = 1;
  for (let round = 0; round < rounds; round += 1) {
    const count = size / 2 ** (round + 1);
    for (let index = 0; index < count; index += 1) {
      rows.push(
        makeMatch({
          id: `m${matchNo}`,
          round,
          index,
          matchNo,
          bracketSize: size,
          a: round === 0 ? entry(index * 2) : null,
          b: round === 0 ? entry(index * 2 + 1) : null,
        }),
      );
      matchNo += 1;
    }
  }
  return rows;
}

describe('splitBracket', () => {
  it('splits a 64-slot bracket into two 32-slot pools and keeps the final separate', () => {
    const matches = bracket(64);
    const split = splitBracket(matches);
    expect(split.usePools).toBe(true);
    expect(split.rounds).toBe(6);
    expect(split.poolRounds).toBe(5);
    expect(split.poolSlotCount).toBe(32);
    expect(split.poolCounts).toEqual([32, 32]);
    expect(split.pools[0]).toHaveLength(31);
    expect(split.pools[1]).toHaveLength(31);
    expect(split.finalMatch?.round).toBe(5);
    expect(split.finalMatch?.index).toBe(0);
    // Pool B indices are shifted back to round-local positions so the pool grid
    // can lay them out.
    const poolBRound0 = split.pools[1]
      .filter((match) => match.round === 0)
      .map((match) => match.index)
      .sort((a, b) => a - b);
    expect(poolBRound0).toEqual(Array.from({ length: 16 }, (_, index) => index));
    expect(split.pools[1].every((match) => !split.pools[0].some((other) => other.id === match.id))).toBe(true);
  });

  it('counts 25 and 24 participants across the pools for a 49-entry bracket', () => {
    const matches = bracket(64);
    for (const match of matches) {
      if (match.round !== 0) continue;
      // Seven byes in pool A and eight in pool B.
      const bye = match.index < 7 || (match.index >= 16 && match.index < 24);
      if (bye) {
        match.b = null;
        match.status = 'walkover';
      }
    }
    const split = splitBracket(matches);
    expect(participantCount(matches)).toBe(49);
    expect(split.poolCounts).toEqual([25, 24]);
  });

  it('keeps 32 slots or fewer as a single drawing', () => {
    const split = splitBracket(bracket(32));
    expect(split.usePools).toBe(false);
    expect(split.finalMatch?.round).toBe(4);
  });

  it('keeps the bronze match out of the main bracket', () => {
    const matches = [
      ...bracket(8),
      makeMatch({ id: 'bronze', round: 2, index: 0, matchNo: 99, isBronze: true, label: 'Perebutan Juara 3' }),
    ];
    const split = splitBracket(matches);
    expect(split.usePools).toBe(false);
    expect(split.bronzeMatch?.id).toBe('bronze');
    expect(split.main.some((match) => match.isBronze)).toBe(false);
  });

  it('handles an empty match list without throwing', () => {
    const split = splitBracket([]);
    expect(split.usePools).toBe(false);
    expect(split.rounds).toBe(0);
    expect(split.finalMatch).toBeNull();
    expect(split.poolCounts).toEqual([0, 0]);
  });
});
