import { describe, expect, it } from 'vitest';
import {
  buildMatches,
  completeMatch,
  drawSlots,
  medalistsFor,
  nextPowerOfTwo,
  seedOrder,
  settleMatches,
} from '../src/bracket';
import type { DrawEntryInput } from '../src/types';

function entries(count: number, club = 'Club'): DrawEntryInput[] {
  return Array.from({ length: count }, (_, i) => ({
    entryId: `e${i + 1}`,
    athleteId: `a${i + 1}`,
    name: `Atlet ${i + 1}`,
    contingent: `${club} ${i + 1}`,
  }));
}

describe('bracket size and seeds', () => {
  it('rounds up to the next power of two', () => {
    expect(nextPowerOfTwo(11)).toBe(16);
    expect(nextPowerOfTwo(16)).toBe(16);
    expect(nextPowerOfTwo(17)).toBe(32);
  });

  it('builds a standard seed order', () => {
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    expect(seedOrder(16)[0]).toBe(1);
    expect(seedOrder(16)[15]).toBe(11);
  });
});

describe('drawSlots', () => {
  it('places 11 athletes in 16 slots with 5 byes and no bye-vs-bye', () => {
    const result = drawSlots(entries(11), { random: () => 0.42 });
    expect(result.bracketSize).toBe(16);
    expect(result.byes).toBe(5);
    expect(result.slots).toHaveLength(16);
    const filled = result.slots.filter((slot) => slot.entry).length;
    expect(filled).toBe(11);
    let pairsWithOne = 0;
    let pairsWithTwo = 0;
    for (let i = 0; i < 8; i += 1) {
      const a = result.slots[i * 2]?.entry;
      const b = result.slots[i * 2 + 1]?.entry;
      expect(Boolean(a) || Boolean(b)).toBe(true);
      if (a && b) pairsWithTwo += 1;
      else pairsWithOne += 1;
    }
    expect(pairsWithTwo).toBe(3);
    expect(pairsWithOne).toBe(5);
  });

  it('gives a bye to the top seed', () => {
    const list = entries(11);
    list[0].seed = 1;
    const result = drawSlots(list, { random: () => 0.3, separateClubs: false, seededCount: 1 });
    expect(result.slots[0].entry?.entryId).toBe('e1');
    expect(result.slots[1].entry).toBeNull();
  });

  it('protects every explicit seed when the seed count is omitted', () => {
    const list = entries(11);
    list[0].seed = 1;
    list[1].seed = 2;
    const result = drawSlots(list, { random: () => 0.3, separateClubs: false });
    expect(result.slots[0].entry?.entryId).toBe('e1');
    expect(result.slots[8].entry?.entryId).toBe('e2');
  });

  it('tries to separate clubs in the first round', () => {
    const list = [
      { entryId: '1', athleteId: 'a1', name: 'A1', contingent: 'Merah' },
      { entryId: '2', athleteId: 'a2', name: 'A2', contingent: 'Merah' },
      { entryId: '3', athleteId: 'a3', name: 'B1', contingent: 'Biru' },
      { entryId: '4', athleteId: 'a4', name: 'B2', contingent: 'Biru' },
    ];
    const result = drawSlots(list, { random: () => 0.1, separateClubs: true });
    for (let i = 0; i < 2; i += 1) {
      const a = result.slots[i * 2]?.entry;
      const b = result.slots[i * 2 + 1]?.entry;
      if (a && b) expect(a.contingent).not.toBe(b.contingent);
    }
  });
});

describe('match progression', () => {
  it('advances a winner into the next round', () => {
    const draw = drawSlots(entries(8, 'Dojo'), { separateClubs: false, random: () => 0.5 });
    let matches = settleMatches(buildMatches(draw.slots));
    const round0 = matches.filter((m) => m.round === 0);
    expect(round0.every((m) => m.status === 'ready')).toBe(true);

    const first = round0[0];
    const second = round0[1];
    matches = completeMatch(matches, first.matchNo, first.a!.entryId, 3, 0);
    matches = completeMatch(matches, second.matchNo, second.a!.entryId, 3, 0);
    const semi = matches.find((m) => m.round === 1 && m.index === 0)!;
    expect(semi.a?.entryId).toBe(first.a!.entryId);
    expect(semi.b?.entryId).toBe(second.a!.entryId);
    expect(semi.status).toBe('ready');
  });

  it('produces gold, silver and two bronze medals', () => {
    const draw = drawSlots(entries(16, 'Dojo'), { separateClubs: false, random: () => 0.5 });
    let matches = settleMatches(buildMatches(draw.slots));
    let guard = 0;
    while (guard < 100) {
      guard += 1;
      const ready = matches.filter((m) => m.status === 'ready' && !m.isBronze);
      if (ready.length === 0) break;
      for (const match of ready) {
        const winner = match.a ?? match.b;
        if (!winner) continue;
        matches = completeMatch(matches, match.matchNo, winner.entryId, 5, 2);
      }
    }
    const medals = medalistsFor(matches, 'two_bronze');
    expect(medals.filter((m) => m.medal === 'gold')).toHaveLength(1);
    expect(medals.filter((m) => m.medal === 'silver')).toHaveLength(1);
    expect(medals.filter((m) => m.medal === 'bronze')).toHaveLength(2);
  });

  it('handles a small 3-person bracket with a bye', () => {
    const draw = drawSlots(entries(3, 'Dojo'), { separateClubs: false, random: () => 0.9 });
    const matches = settleMatches(buildMatches(draw.slots));
    expect(draw.bracketSize).toBe(4);
    expect(matches.filter((m) => m.round === 0 && m.status === 'walkover')).toHaveLength(1);
    const semiWithTwo = matches.find((m) => m.round === 0 && m.status === 'ready');
    expect(semiWithTwo).toBeTruthy();
  });
});
