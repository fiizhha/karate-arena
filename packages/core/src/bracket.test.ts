import { describe, expect, it } from 'vitest';
import { displayMatchNumberMap, withDisplayMatchNumbers } from './bracket';

function bracketMatches(size: number) {
  const rounds = Math.log2(size);
  const rows: Array<{
    matchNo: number;
    round: number;
    index: number;
    isBronze: boolean;
    status: string;
  }> = [];
  let matchNo = 1;
  for (let round = 0; round < rounds; round += 1) {
    const count = size / 2 ** (round + 1);
    for (let index = 0; index < count; index += 1) {
      rows.push({
        matchNo,
        round,
        index,
        isBronze: false,
        status: round === 0 ? 'ready' : 'pending',
      });
      matchNo += 1;
    }
  }
  return rows;
}

describe('display match numbers', () => {
  it('skips byes and empty slots and renumbers real matches in bracket order', () => {
    const matches = bracketMatches(8);
    for (const match of matches) {
      if (match.round !== 0) continue;
      match.status = match.index === 0 ? 'walkover' : match.index === 1 ? 'ready' : 'walkover';
    }
    const numbers = displayMatchNumberMap(matches);
    expect(numbers.get(2)).toBe(1);
    expect(numbers.get(5)).toBe(2);
    expect(numbers.get(6)).toBe(3);
    expect(numbers.get(7)).toBe(4);
    expect(numbers.has(1)).toBe(false);
    expect(numbers.has(3)).toBe(false);
    expect(numbers.has(4)).toBe(false);
  });

  it('keeps the bronze match after the final and ignores byes there too', () => {
    const matches = bracketMatches(4);
    matches.push({
      matchNo: 4,
      round: 2,
      index: 0,
      isBronze: true,
      status: 'pending',
    });
    matches[0].status = 'empty';
    const numbers = displayMatchNumberMap(matches);
    // M1 (round 0, index 0) is empty; M2 and M3 are real; bronze follows the final.
    expect(numbers.has(1)).toBe(false);
    expect(numbers.get(2)).toBe(1);
    expect(numbers.get(3)).toBe(2);
    expect(numbers.get(4)).toBe(3);
    const renumbered = withDisplayMatchNumbers(matches);
    expect(renumbered.find((match) => match.isBronze)?.matchNo).toBe(3);
  });

  it('numbers a 64-slot bracket with 15 byes as 1..48 and final 48', () => {
    const matches = bracketMatches(64);
    const byeIndexes = new Set([0, 1, 2, 3, 4, 5, 6, 16, 17, 18, 19, 20, 21, 22, 23]);
    for (const match of matches) {
      if (match.round === 0 && byeIndexes.has(match.index)) {
        match.status = 'walkover';
      }
    }
    const real = matches.filter((match) => match.status !== 'walkover');
    expect(real).toHaveLength(48);
    const numbers = displayMatchNumberMap(matches);
    const storedFinal = matches[matches.length - 1];
    expect(storedFinal.round).toBe(5);
    expect(numbers.get(storedFinal.matchNo)).toBe(48);
    expect(Math.max(...numbers.values())).toBe(48);
  });
});
