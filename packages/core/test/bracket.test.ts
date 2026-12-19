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

/** First-round pair types: R = real match, B = bye, E = empty. */
function drawPattern(draw: ReturnType<typeof drawSlots>): string {
  return Array.from({ length: draw.bracketSize / 2 }, (_, index) => {
    const a = draw.slots[index * 2]?.entry;
    const b = draw.slots[index * 2 + 1]?.entry;
    return a && b ? 'R' : a || b ? 'B' : 'E';
  }).join('');
}

function grouped(pattern: string): string {
  return pattern.match(/.{1,4}/g)!.join(' ');
}

function pairCount(draw: ReturnType<typeof drawSlots>, matchIndex: number): number {
  return (
    (draw.slots[matchIndex * 2]?.entry ? 1 : 0) + (draw.slots[matchIndex * 2 + 1]?.entry ? 1 : 0)
  );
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

  it('gives a bye to the top seed inside the reference layout', () => {
    const list = entries(11);
    list[0].seed = 1;
    const result = drawSlots(list, { random: () => 0.3, separateClubs: false, seededCount: 1 });
    // Reference 11/16 layout RBRB RBBB: seed 1 keeps its bye in the bottom
    // match of the fourth 4-slot block, alone on its pair's first slot.
    expect(grouped(drawPattern(result))).toBe('RBRB RBBB');
    expect(result.slots[10].entry?.entryId).toBe('e1');
    expect(result.slots[11].entry).toBeNull();
    expect(pairCount(result, 5)).toBe(1);
  });

  it('protects every explicit seed when the seed count is omitted', () => {
    const list = entries(11);
    list[0].seed = 1;
    list[1].seed = 2;
    const result = drawSlots(list, { random: () => 0.3, separateClubs: false });
    // Top-heavy subtrees can mirror the two seeded bye pairs: #2 sits in the
    // upper half (pair 1) and #1 in the lower half (pair 5). Both keep a bye
    // and stay in opposite halves so they can only meet in the final.
    expect(grouped(drawPattern(result))).toBe('RBRB RBBB');
    expect(result.slots[2].entry?.entryId).toBe('e2');
    expect(result.slots[10].entry?.entryId).toBe('e1');
    expect(pairCount(result, 1)).toBe(1);
    expect(pairCount(result, 5)).toBe(1);
  });

  it('never puts a bye above a real match in any first-round pair', () => {
    const draw = drawSlots(entries(49, 'Dojo'), { separateClubs: false, random: () => 0.42 });
    expect(grouped(drawPattern(draw))).toBe('RRRB RBRB RBRB RBRB RBRB RBRB RBRB RBRB');
    const count = (matchIndex: number) =>
      (draw.slots[matchIndex * 2]?.entry ? 1 : 0) + (draw.slots[matchIndex * 2 + 1]?.entry ? 1 : 0);
    // 49 athletes: every even match is a real match, byes sit on odd matches.
    expect(count(0)).toBe(2);
    for (let matchIndex = 0; matchIndex < 32; matchIndex += 2) {
      expect(count(matchIndex)).toBeGreaterThanOrEqual(count(matchIndex + 1));
      expect(count(matchIndex)).toBe(2);
    }
    const byeIndexes: number[] = [];
    for (let matchIndex = 0; matchIndex < 32; matchIndex += 1) {
      if (count(matchIndex) === 1) {
        expect(matchIndex % 2).toBe(1);
        byeIndexes.push(matchIndex);
      }
    }
    expect(byeIndexes).toHaveLength(15);

    // Every bye winner enters round 2 from below on the blue side and never
    // meets another bye in round 2.
    const matches = settleMatches(buildMatches(draw.slots));
    const round1 = matches.filter((m) => m.round === 1 && !m.isBronze);
    const byeWinners = new Set(
      matches
        .filter((m) => m.round === 0 && m.status === 'walkover')
        .map((m) => m.winner!.entryId),
    );
    let byeOnBlue = 0;
    for (const match of round1) {
      expect(byeWinners.has(match.a?.entryId ?? '')).toBe(false);
      if (match.b && byeWinners.has(match.b.entryId)) {
        byeOnBlue += 1;
        expect(match.a).toBeNull();
      }
    }
    expect(byeOnBlue).toBe(15);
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

/** Reference layout rule: top half gets ceil(n/2) athletes, recursively. */
function referencePattern(participants: number, pairs: number): string {
  if (pairs === 1) return participants >= 2 ? 'R' : participants === 1 ? 'B' : 'E';
  const top = Math.ceil(participants / 2);
  return referencePattern(top, pairs / 2) + referencePattern(participants - top, pairs / 2);
}

describe('reference bracket layout', () => {
  it('matches the guide pages pattern for representative entry counts', () => {
    const cases: Array<[number, number, string]> = [
      [3, 8, 'BBBE'],
      [8, 16, 'BBBB BBBB'],
      [9, 16, 'RBBB BBBB'],
      [11, 16, 'RBRB RBBB'],
      [13, 16, 'RRRB RBRB'],
      [22, 32, 'RBRB RBBB RBRB RBBB'],
      [23, 32, 'RBRB RBRB RBRB RBBB'],
      [24, 32, 'RBRB RBRB RBRB RBRB'],
      [25, 32, 'RRRB RBRB RBRB RBRB'],
      [49, 64, 'RRRB RBRB RBRB RBRB RBRB RBRB RBRB RBRB'],
    ];
    for (const [count, size, expected] of cases) {
      const draw = drawSlots(entries(count, 'Dojo'), {
        size,
        separateClubs: false,
        random: () => 0.42,
      });
      expect(`${count}/${size} ${grouped(drawPattern(draw))}`).toBe(`${count}/${size} ${expected}`);
    }
  });

  it('applies the top-heavy recursive layout to every size and participant count', () => {
    for (let size = 2; size <= 128; size *= 2) {
      for (let count = 1; count <= size; count += 1) {
        const draw = drawSlots(entries(count, 'Dojo'), {
          size,
          separateClubs: false,
          random: () => 0.42,
        });
        expect(`${count}/${size} ${grouped(drawPattern(draw))}`).toBe(
          `${count}/${size} ${grouped(referencePattern(count, size / 2))}`,
        );
        expect(draw.slots.every((slot, index) => slot.position === index)).toBe(true);
        const ids = draw.slots.flatMap((slot) => (slot.entry ? [slot.entry.entryId] : [])).sort();
        expect(ids).toHaveLength(count);
        expect(new Set(ids).size).toBe(count);
      }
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

  it('places a bye winner directly on the blue side of the next round', () => {
    const draw = drawSlots(entries(3, 'Dojo'), { separateClubs: false, random: () => 0.9 });
    let matches = settleMatches(buildMatches(draw.slots));
    const byeMatch = matches.find((m) => m.round === 0 && m.status === 'walkover')!;
    const realMatch = matches.find((m) => m.round === 0 && m.status === 'ready')!;
    expect(byeMatch.winner).toBeTruthy();
    let final = matches.find((m) => m.round === 1 && m.index === 0)!;
    expect(final.a).toBeNull();
    expect(final.b?.entryId).toBe(byeMatch.winner!.entryId);
    expect(final.status).toBe('pending');

    matches = completeMatch(matches, realMatch.matchNo, realMatch.a!.entryId, 3, 0);
    final = matches.find((m) => m.round === 1 && m.index === 0)!;
    expect(final.a?.entryId).toBe(realMatch.a!.entryId);
    expect(final.b?.entryId).toBe(byeMatch.winner!.entryId);
    expect(final.status).toBe('ready');
  });

  it('puts all 15 first-round bye winners on the blue side in a 64-slot bracket', () => {
    const draw = drawSlots(entries(49, 'Dojo'), { separateClubs: false, random: () => 0.42 });
    let matches = settleMatches(buildMatches(draw.slots));
    const round0 = matches.filter((m) => m.round === 0 && !m.isBronze);
    const byes = round0.filter((m) => m.status === 'walkover');
    expect(byes).toHaveLength(15);
    for (const bye of byes) {
      const target = matches.find(
        (m) => m.round === 1 && m.index === Math.floor(bye.index / 2) && !m.isBronze,
      )!;
      expect(target.b?.entryId).toBe(bye.winner!.entryId);
      expect(target.a).toBeNull();
    }

    for (const ready of round0.filter((m) => m.status === 'ready')) {
      matches = completeMatch(matches, ready.matchNo, ready.a!.entryId, 3, 0);
    }
    const round1 = matches.filter((m) => m.round === 1 && !m.isBronze);
    expect(round1).toHaveLength(16);
    expect(round1.every((m) => m.status === 'ready')).toBe(true);
    const byeWinners = new Set(byes.map((m) => m.winner!.entryId));
    let withByeWinner = 0;
    for (const match of round1) {
      expect(match.a && byeWinners.has(match.a.entryId)).toBeFalsy();
      if (match.b && byeWinners.has(match.b.entryId)) withByeWinner += 1;
    }
    // 15 byes each meet a real-match winner in round 2; the remaining match
    // has two real-match winners.
    expect(withByeWinner).toBe(15);
  });

  it('moves an old red-side bye winner to blue without duplicating the athlete', () => {
    const draw = drawSlots(entries(3, 'Dojo'), { separateClubs: false, random: () => 0.9 });
    const matches = settleMatches(buildMatches(draw.slots));
    const byeMatch = matches.find((m) => m.round === 0 && m.status === 'walkover')!;
    const final = matches.find((m) => m.round === 1 && m.index === 0)!;
    final.a = byeMatch.winner!;
    final.b = null;
    final.winner = null;
    final.status = 'pending';
    const settled = settleMatches(matches);
    const nextFinal = settled.find((m) => m.round === 1 && m.index === 0)!;
    expect(nextFinal.a).toBeNull();
    expect(nextFinal.b?.entryId).toBe(byeMatch.winner!.entryId);
  });

  it('keeps bye-vs-bye matches on natural sides: upper pair red, lower pair blue', () => {
    const draw = drawSlots(entries(9, 'Dojo'), { separateClubs: false, random: () => 0.42 });
    expect(grouped(drawPattern(draw))).toBe('RBBB BBBB');
    const matches = settleMatches(buildMatches(draw.slots));
    for (const index of [1, 2, 3]) {
      const upper = matches.find((m) => m.round === 0 && m.index === index * 2)!;
      const lower = matches.find((m) => m.round === 0 && m.index === index * 2 + 1)!;
      const target = matches.find((m) => m.round === 1 && m.index === index)!;
      expect(upper.status).toBe('walkover');
      expect(lower.status).toBe('walkover');
      expect(target?.status).toBe('ready');
      expect(target?.a?.entryId).toBe(upper.winner!.entryId);
      expect(target?.b?.entryId).toBe(lower.winner!.entryId);
    }
  });

  it('keeps a single bye on the blue side when it meets a real-match branch', () => {
    const draw = drawSlots(entries(11, 'Dojo'), { separateClubs: false, random: () => 0.42 });
    expect(grouped(drawPattern(draw))).toBe('RBRB RBBB');
    const matches = settleMatches(buildMatches(draw.slots));
    const round1 = matches.filter((m) => m.round === 1 && !m.isBronze);
    for (const index of [0, 1, 2]) {
      const target = round1.find((m) => m.index === index)!;
      expect(target.status).toBe('pending');
      expect(target.a).toBeNull();
      expect(target.b).toBeTruthy();
      expect(target.b?.entryId).toBe(
        matches.find((m) => m.round === 0 && m.index === index * 2 + 1)!.winner!.entryId,
      );
    }
    const pair6 = matches.find((m) => m.round === 0 && m.index === 6)!;
    const pair7 = matches.find((m) => m.round === 0 && m.index === 7)!;
    const bothByes = round1.find((m) => m.index === 3)!;
    expect(bothByes.status).toBe('ready');
    expect(bothByes.a?.entryId).toBe(pair6.winner!.entryId);
    expect(bothByes.b?.entryId).toBe(pair7.winner!.entryId);
  });

  it('keeps a later-round walkover on its natural side and enters blue against the other half', () => {
    // 3 athletes in an 8-slot bracket follow the reference BBBE layout: one
    // opening bye sits in each half. The lone bye in the lower half waits on
    // red in round 2, then enters the final from below on the blue side.
    const draw = drawSlots(entries(3, 'Dojo'), { separateClubs: false, size: 8, random: () => 0.9 });
    expect(grouped(drawPattern(draw))).toBe('BBBE');
    let matches = settleMatches(buildMatches(draw.slots));
    const round0 = matches.filter((m) => m.round === 0 && !m.isBronze);
    const round1 = matches
      .filter((m) => m.round === 1 && !m.isBronze)
      .sort((a, b) => a.index - b.index);
    expect(round1[0].status).toBe('ready');
    expect(round1[0].a?.entryId).toBe(round0.find((m) => m.index === 0)!.winner!.entryId);
    expect(round1[0].b?.entryId).toBe(round0.find((m) => m.index === 1)!.winner!.entryId);

    const walkover = round1[1];
    expect(walkover.status).toBe('walkover');
    expect(walkover.a?.entryId).toBe(round0.find((m) => m.index === 2)!.winner!.entryId);
    expect(walkover.b).toBeNull();
    expect(walkover.winner?.entryId).toBe(walkover.a?.entryId);

    let final = matches.find((m) => m.round === 2 && !m.isBronze)!;
    expect(final.a).toBeNull();
    expect(final.b?.entryId).toBe(walkover.winner!.entryId);

    const finalist = round1[0].a!;
    matches = completeMatch(matches, round1[0].matchNo, finalist.entryId, 3, 0);
    final = matches.find((m) => m.round === 2 && !m.isBronze)!;
    expect(final.status).toBe('ready');
    expect(final.a?.entryId).toBe(finalist.entryId);
    expect(final.b?.entryId).toBe(walkover.winner!.entryId);
  });

  it('keeps legacy non-reference draws on the old forced-blue progression', () => {
    const ref = (id: string) => ({
      entryId: id,
      athleteId: `a-${id}`,
      name: id,
      contingent: 'Dojo',
    });
    // Old 3/8 layout BEBB (not top-heavy): pair 0 bye, pair 1 empty, pairs 2
    // and 3 byes. Rebuilding this stored legacy draw must not move its sides.
    const slots = [
      { position: 0, entry: ref('e1') },
      { position: 1, entry: null },
      { position: 2, entry: null },
      { position: 3, entry: null },
      { position: 4, entry: ref('e2') },
      { position: 5, entry: null },
      { position: 6, entry: ref('e3') },
      { position: 7, entry: null },
    ];
    const matches = settleMatches(buildMatches(slots));
    const round1 = matches.filter((m) => m.round === 1 && !m.isBronze);
    const walkover = round1.find((m) => m.index === 0)!;
    expect(walkover.status).toBe('walkover');
    expect(walkover.a).toBeNull();
    expect(walkover.b?.entryId).toBe('e1');
    const bothByes = round1.find((m) => m.index === 1)!;
    expect(bothByes.status).toBe('ready');
    expect(bothByes.a?.entryId).toBe('e3');
    expect(bothByes.b?.entryId).toBe('e2');
  });
});
