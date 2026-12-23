import { describe, expect, it } from 'vitest';
import { displayMatchNumberMap } from '../src/bracket';
import {
  buildFestivalMatches,
  completeFestivalMatch,
  drawFestivalSlots,
  FESTIVAL_MATCH_LABEL,
  festivalMedalistsFor,
  isFestivalDraw,
  isFestivalEvent,
  resetFestivalDownstream,
  settleFestivalMatches,
} from '../src/festival';
import type { DrawEntryInput, DrawSlot } from '../src/types';

function entries(count: number, clubs?: string[]): DrawEntryInput[] {
  return Array.from({ length: count }, (_, index) => ({
    entryId: `e${index + 1}`,
    athleteId: `a${index + 1}`,
    name: `Atlet ${index + 1}`,
    contingent: clubs?.[index] ?? `Kontingen ${index + 1}`,
    contingentId: clubs?.[index] ? `c-${clubs[index]}` : `c-${index + 1}`,
  }));
}

/** Deterministic pseudo-random generator so draws are reproducible in tests. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function pairAt(slots: DrawSlot[], row: number): [DrawSlot['entry'], DrawSlot['entry']] {
  const a = slots.find((slot) => slot.position === row * 2)?.entry ?? null;
  const b = slots.find((slot) => slot.position === row * 2 + 1)?.entry ?? null;
  return [a, b];
}

describe('festival detection', () => {
  it('detects the word festival in the name, age group, or weight class', () => {
    expect(isFestivalEvent({ name: 'FESTIVAL SMP/MTS KUMITE -45 KG PUTRA' })).toBe(true);
    expect(isFestivalEvent({ name: 'Kumite -45', ageGroup: 'Festival SD' })).toBe(true);
    expect(isFestivalEvent({ name: 'Kata', weightClass: 'FESTIVAL' })).toBe(true);
    expect(isFestivalEvent({ name: 'Kumite -45 KG PUTRA', ageGroup: 'SMP', weightClass: '-45' })).toBe(false);
    expect(isFestivalEvent({})).toBe(false);
  });

  it('reads the festival format flag from draw settings', () => {
    expect(isFestivalDraw({ format: 'festival' })).toBe(true);
    expect(isFestivalDraw({ format: 'regular' })).toBe(false);
    expect(isFestivalDraw({})).toBe(false);
    expect(isFestivalDraw(null)).toBe(false);
    expect(isFestivalDraw(undefined)).toBe(false);
  });
});

describe('drawFestivalSlots', () => {
  it('rejects fewer than two participants', () => {
    expect(() => drawFestivalSlots([])).toThrow();
    expect(() => drawFestivalSlots(entries(1))).toThrow();
  });

  it('draws a single round of pairs for an even number of athletes', () => {
    const result = drawFestivalSlots(entries(8), { random: seeded(7) });
    expect(result.format).toBe('festival');
    expect(result.bracketSize).toBe(8);
    expect(result.slots).toHaveLength(8);
    expect(result.matchCount).toBe(4);
    expect(result.byes).toBe(0);
    expect(result.rounds).toBe(1);
    expect(result.slots.every((slot) => slot.entry != null)).toBe(true);
    const ids = result.slots.map((slot) => slot.entry?.entryId).sort();
    expect(ids).toEqual(['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8']);
  });

  it('puts the bye athlete on one side of the last row for an odd count', () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const result = drawFestivalSlots(entries(5), { random: seeded(seed) });
      expect(result.slots).toHaveLength(6);
      expect(result.matchCount).toBe(3);
      expect(result.byes).toBe(1);
      expect(result.rounds).toBe(2);
      // Rows 1 and 2 are complete pairs; the last row has exactly one athlete.
      for (const row of [0, 1]) {
        const [a, b] = pairAt(result.slots, row);
        expect(a && b).toBeTruthy();
      }
      const [lastA, lastB] = pairAt(result.slots, 2);
      expect(Boolean(lastA) !== Boolean(lastB)).toBe(true);
      const ids = result.slots.map((slot) => slot.entry?.entryId).filter(Boolean).sort();
      expect(ids).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
    }
  });

  it('handles the smallest draws: 2 athletes and 3 athletes', () => {
    const two = drawFestivalSlots(entries(2), { random: seeded(1) });
    expect(two.slots).toHaveLength(2);
    expect(two.matchCount).toBe(1);
    expect(two.byes).toBe(0);

    const three = drawFestivalSlots(entries(3), { random: seeded(2) });
    expect(three.slots).toHaveLength(4);
    expect(three.matchCount).toBe(2);
    expect(three.byes).toBe(1);
    const [lastA, lastB] = pairAt(three.slots, 1);
    expect(Boolean(lastA) !== Boolean(lastB)).toBe(true);
  });

  it('separates athletes from the same contingent when possible', () => {
    // Four clubs with two athletes each: every pair can be cross-club.
    const clubs = ['A', 'A', 'B', 'B', 'C', 'C', 'D', 'D'];
    const found = new Set<string>();
    for (let seed = 1; seed <= 30; seed += 1) {
      const result = drawFestivalSlots(entries(8, clubs), { random: seeded(seed) });
      for (let row = 0; row < 4; row += 1) {
        const [a, b] = pairAt(result.slots, row);
        expect(a?.contingent).not.toBe(b?.contingent);
        found.add(`${a?.contingent}${b?.contingent}`);
      }
      expect(result.warnings).toEqual([]);
    }
    // AKA/AO sides are not fixed by club order: both orientations appear.
    expect([...found].some((pair) => pair === 'AB' || pair === 'BA')).toBe(true);
    expect([...found].some((pair) => pair === 'AB') && [...found].some((pair) => pair === 'BA')).toBe(true);
  });

  it('keeps unavoidable same-club pairs and reports a warning', () => {
    const clubs = ['A', 'A', 'A', 'A'];
    const result = drawFestivalSlots(entries(4, clubs), { random: seeded(3) });
    expect(result.slots).toHaveLength(4);
    expect(result.warnings.length).toBe(1);
    expect(result.warnings[0]).toContain('babak festival: A.');
  });

  it('keeps the bye athlete out of same-club pairs when a separated draw exists', () => {
    // Three athletes from club A and two from club B: the bye must be an A
    // athlete so the remaining pairs are all A vs B.
    for (let seed = 1; seed <= 40; seed += 1) {
      const result = drawFestivalSlots(entries(5, ['A', 'A', 'A', 'B', 'B']), {
        random: seeded(seed),
      });
      const [byeA, byeB] = pairAt(result.slots, 2);
      const bye = byeA ?? byeB;
      expect(Boolean(byeA) !== Boolean(byeB)).toBe(true);
      expect(bye?.contingent).toBe('A');
      for (const row of [0, 1]) {
        const [a, b] = pairAt(result.slots, row);
        expect(a?.contingent).not.toBe(b?.contingent);
      }
      expect(result.warnings).toEqual([]);
    }
  });
});

describe('buildFestivalMatches', () => {
  it('builds one round of ready matches for an even draw', () => {
    const draw = drawFestivalSlots(entries(4), { random: seeded(4) });
    const seeds = settleFestivalMatches(buildFestivalMatches(draw.slots));
    expect(seeds).toHaveLength(2);
    expect(seeds.every((seed) => seed.round === 0)).toBe(true);
    expect(seeds.map((seed) => seed.matchNo)).toEqual([1, 2]);
    expect(seeds.map((seed) => seed.index)).toEqual([0, 1]);
    expect(seeds.every((seed) => seed.status === 'ready')).toBe(true);
  });

  it('stores the bye row last as round 1 index 0 with the highest match number', () => {
    const draw = drawFestivalSlots(entries(5), { random: seeded(5) });
    const seeds = settleFestivalMatches(buildFestivalMatches(draw.slots));
    expect(seeds).toHaveLength(3);
    const filler = seeds.find((seed) => seed.round === 1);
    expect(filler).toBeTruthy();
    expect(filler?.index).toBe(0);
    expect(filler?.matchNo).toBe(3);
    expect(filler?.status).toBe('pending');
    expect(Boolean(filler?.a) !== Boolean(filler?.b)).toBe(true);
    const regular = seeds.filter((seed) => seed.round === 0);
    expect(regular.map((seed) => seed.matchNo)).toEqual([1, 2]);
    expect(regular.every((seed) => seed.status === 'ready')).toBe(true);
  });

  it('numbers the bye row last in the rest-aware display order', () => {
    const draw = drawFestivalSlots(entries(3), { random: seeded(6) });
    const seeds = settleFestivalMatches(buildFestivalMatches(draw.slots));
    const display = displayMatchNumberMap(seeds);
    for (const seed of seeds) {
      expect(display.get(seed.matchNo)).toBe(seed.matchNo);
    }
    expect(display.get(2)).toBe(2);
  });
});

describe('festival progression', () => {
  function oddDraw() {
    // Five athletes: rows M1, M2, and M3 (bye). Return seed rows plus names.
    const draw = drawFestivalSlots(entries(5), { random: seeded(11) });
    const seeds = settleFestivalMatches(buildFestivalMatches(draw.slots));
    const m1 = seeds.find((seed) => seed.matchNo === 1)!;
    const m2 = seeds.find((seed) => seed.matchNo === 2)!;
    const filler = seeds.find((seed) => seed.matchNo === 3)!;
    return { seeds, m1, m2, filler };
  }

  it('fills the empty side of the bye row with the winner of M1', () => {
    const { seeds, m1, filler } = oddDraw();
    const winner = m1.a!;
    const byeAthlete = filler.a ?? filler.b!;
    const emptySide = filler.a ? 'b' : 'a';
    const next = completeFestivalMatch(seeds, 1, winner.entryId, 3, 1);
    const nextM1 = next.find((seed) => seed.matchNo === 1)!;
    const nextFiller = next.find((seed) => seed.matchNo === 3)!;
    expect(nextM1.status).toBe('completed');
    expect(nextM1.winner?.entryId).toBe(winner.entryId);
    expect(nextM1.loser?.entryId).toBe(m1.b?.entryId);
    expect(nextM1.scoreA).toBe(3);
    expect(nextM1.scoreB).toBe(1);
    expect(nextFiller.status).toBe('ready');
    expect(nextFiller[emptySide]?.entryId).toBe(winner.entryId);
    expect(nextFiller[emptySide === 'a' ? 'b' : 'a']?.entryId).toBe(byeAthlete.entryId);
  });

  it('does not change the other pairs when M1 finishes', () => {
    const { seeds, m1, m2 } = oddDraw();
    const next = completeFestivalMatch(seeds, 1, m1.b!.entryId);
    const nextM2 = next.find((seed) => seed.matchNo === 2)!;
    expect(nextM2.status).toBe('ready');
    expect(nextM2.winner).toBeNull();
    expect(nextM2.a?.entryId).toBe(m2.a?.entryId);
    expect(nextM2.b?.entryId).toBe(m2.b?.entryId);
  });

  it('keeps the bye row pending while M1 is not completed', () => {
    const { seeds, m1, filler } = oddDraw();
    // A result on M2 never feeds the bye row.
    const afterM2 = completeFestivalMatch(seeds, 2, m1.a ? seeds[1].a!.entryId : 'x');
    const nextFiller = afterM2.find((seed) => seed.matchNo === 3)!;
    expect(nextFiller.status).toBe('pending');
    expect(nextFiller.a?.entryId ?? nextFiller.b?.entryId).toBe(filler.a?.entryId ?? filler.b?.entryId);
    // Re-settling does not clear completed M2.
    const settled = settleFestivalMatches(afterM2);
    expect(settled.find((seed) => seed.matchNo === 2)?.status).toBe('completed');
  });

  it('completes the bye row after M1 fills it', () => {
    const { seeds, m1 } = oddDraw();
    const afterM1 = completeFestivalMatch(seeds, 1, m1.a!.entryId);
    const filler = afterM1.find((seed) => seed.matchNo === 3)!;
    const byeSide = filler.a?.entryId === m1.a!.entryId ? filler.b! : filler.a!;
    const afterFiller = completeFestivalMatch(afterM1, 3, byeSide.entryId, 2, 0);
    const done = afterFiller.find((seed) => seed.matchNo === 3)!;
    expect(done.status).toBe('completed');
    expect(done.winner?.entryId).toBe(byeSide.entryId);
    expect(done.loser?.entryId).toBe(m1.a!.entryId);
    expect(done.scoreA).toBe(2);
    expect(done.scoreB).toBe(0);
  });

  it('handles a 3-athlete festival: M1 then the bye row, with no extra rounds', () => {
    const draw = drawFestivalSlots(entries(3), { random: seeded(9) });
    const seeds = settleFestivalMatches(buildFestivalMatches(draw.slots));
    expect(seeds.map((seed) => seed.matchNo)).toEqual([1, 2]);
    const m1 = seeds[0];
    const filler = seeds[1];
    expect(filler.round).toBe(1);
    const afterM1 = completeFestivalMatch(seeds, 1, m1.b!.entryId);
    const readyFiller = afterM1.find((seed) => seed.matchNo === 2)!;
    expect(readyFiller.status).toBe('ready');
    expect(readyFiller.a && readyFiller.b).toBeTruthy();
    const completed = completeFestivalMatch(afterM1, 2, m1.b!.entryId);
    expect(completed.every((seed) => seed.status === 'completed')).toBe(true);
  });

  it('rejects a winner that is not part of the match', () => {
    const { seeds, m2 } = oddDraw();
    expect(() => completeFestivalMatch(seeds, 2, 'nobody')).toThrow();
    expect(() => completeFestivalMatch(seeds, 2, m2.a!.entryId)).not.toThrow();
  });
});

describe('resetFestivalDownstream', () => {
  function completedOdd() {
    const draw = drawFestivalSlots(entries(5), { random: seeded(13) });
    let seeds = settleFestivalMatches(buildFestivalMatches(draw.slots));
    const m1 = seeds.find((seed) => seed.matchNo === 1)!;
    const m2 = seeds.find((seed) => seed.matchNo === 2)!;
    const m1WinnerId = m1.a!.entryId;
    seeds = completeFestivalMatch(seeds, 1, m1WinnerId, 4, 2);
    seeds = completeFestivalMatch(seeds, 2, m2.a!.entryId, 1, 0);
    const withWinner = seeds.find((seed) => seed.matchNo === 1)!.winner!;
    const filler = seeds.find((seed) => seed.matchNo === 3)!;
    const byeId = (filler.a?.entryId === m1WinnerId ? filler.b : filler.a)!.entryId;
    seeds = completeFestivalMatch(seeds, 3, byeId, 5, 3);
    return { seeds, m1WinnerId, byeId };
  }

  it('resetting the completed bye row only clears that row', () => {
    const { seeds, m1WinnerId } = completedOdd();
    const target = seeds.find((seed) => seed.matchNo === 3)!;
    resetFestivalDownstream(seeds, target);
    const settled = settleFestivalMatches(seeds);
    const filler = settled.find((seed) => seed.matchNo === 3)!;
    expect(filler.status).toBe('ready');
    expect(filler.winner).toBeNull();
    expect(filler.scoreA).toBeNull();
    expect(filler.a && filler.b).toBeTruthy();
    expect(filler.winner).toBeNull();
    expect(settled.find((seed) => seed.matchNo === 1)?.status).toBe('completed');
    expect(settled.find((seed) => seed.matchNo === 1)?.winner?.entryId).toBe(m1WinnerId);
    expect(settled.find((seed) => seed.matchNo === 2)?.status).toBe('completed');
  });

  it('resetting M1 removes its winner from the bye row and clears the bye result', () => {
    const { seeds, m1WinnerId } = completedOdd();
    const target = seeds.find((seed) => seed.matchNo === 1)!;
    resetFestivalDownstream(seeds, target);
    const settled = settleFestivalMatches(seeds);
    const nextM1 = settled.find((seed) => seed.matchNo === 1)!;
    const filler = settled.find((seed) => seed.matchNo === 3)!;
    expect(nextM1.status).toBe('ready');
    expect(nextM1.winner).toBeNull();
    expect(nextM1.scoreA).toBeNull();
    expect(nextM1.a && nextM1.b).toBeTruthy();
    expect(filler.a?.entryId === m1WinnerId || filler.b?.entryId === m1WinnerId).toBe(false);
    expect(Boolean(filler.a) !== Boolean(filler.b)).toBe(true);
    expect(filler.status).toBe('pending');
    expect(filler.winner).toBeNull();
    expect(filler.loser).toBeNull();
    expect(filler.scoreA).toBeNull();
    expect(filler.scoreB).toBeNull();
    // M2 stays completed; resetting M1 does not touch other pairs.
    expect(settled.find((seed) => seed.matchNo === 2)?.status).toBe('completed');
  });

  it('resetting another pair has no downstream effect', () => {
    const { seeds, m1WinnerId, byeId } = completedOdd();
    const target = seeds.find((seed) => seed.matchNo === 2)!;
    resetFestivalDownstream(seeds, target);
    const settled = settleFestivalMatches(seeds);
    const filler = settled.find((seed) => seed.matchNo === 3)!;
    expect(filler.status).toBe('completed');
    expect(filler.winner?.entryId).toBe(byeId);
    expect(filler.loser?.entryId).toBe(m1WinnerId);
    expect(settled.find((seed) => seed.matchNo === 1)?.status).toBe('completed');
    expect(settled.find((seed) => seed.matchNo === 2)?.status).toBe('ready');
  });
});

describe('festivalMedalistsFor', () => {
  it('returns no medals until every match is completed', () => {
    const draw = drawFestivalSlots(entries(5), { random: seeded(21) });
    let seeds = settleFestivalMatches(buildFestivalMatches(draw.slots));
    expect(festivalMedalistsFor(seeds)).toEqual([]);
    const m1 = seeds.find((seed) => seed.matchNo === 1)!;
    seeds = completeFestivalMatch(seeds, 1, m1.a!.entryId);
    const m2 = seeds.find((seed) => seed.matchNo === 2)!;
    seeds = completeFestivalMatch(seeds, 2, m2.a!.entryId);
    expect(festivalMedalistsFor(seeds)).toEqual([]);
    const filler = seeds.find((seed) => seed.matchNo === 3)!;
    const fillerWinner = filler.a?.entryId === m1.a!.entryId ? filler.b! : filler.a!;
    seeds = completeFestivalMatch(seeds, 3, fillerWinner.entryId);
    expect(festivalMedalistsFor(seeds)).toHaveLength(5);
  });

  it('gives gold to anyone who won at least once and silver to the rest, with no bronze', () => {
    const draw = drawFestivalSlots(entries(5), { random: seeded(22) });
    let seeds = settleFestivalMatches(buildFestivalMatches(draw.slots));
    const m1 = seeds.find((seed) => seed.matchNo === 1)!;
    const m2 = seeds.find((seed) => seed.matchNo === 2)!;
    const m1WinnerId = m1.a!.entryId;
    const m1LoserId = m1.b!.entryId;
    seeds = completeFestivalMatch(seeds, 1, m1WinnerId, 3, 0);
    seeds = completeFestivalMatch(seeds, 2, m2.a!.entryId, 2, 0);
    const filler = seeds.find((seed) => seed.matchNo === 3)!;
    const byeId = (filler.a?.entryId === m1WinnerId ? filler.b : filler.a)!.entryId;
    // The bye athlete beats the M1 winner in the last row. The M1 winner loses
    // this match (per-match note: silver) but still earned gold overall.
    seeds = completeFestivalMatch(seeds, 3, byeId, 1, 0);
    const medals = festivalMedalistsFor(seeds);
    const byEntry = new Map(medals.map((medalist) => [medalist.entry.entryId, medalist]));
    expect([...byEntry.keys()].sort()).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
    expect(byEntry.get(m1WinnerId)?.medal).toBe('gold');
    expect(byEntry.get(m1WinnerId)?.rank).toBe(1);
    expect(byEntry.get(m2.a!.entryId)?.medal).toBe('gold');
    expect(byEntry.get(byeId)?.medal).toBe('gold');
    expect(byEntry.get(m1LoserId)?.medal).toBe('silver');
    expect(byEntry.get(m1LoserId)?.rank).toBe(2);
    expect(byEntry.get(m2.b!.entryId)?.medal).toBe('silver');
    // Only gold (rank 1) and silver (rank 2), no bronze.
    expect(medals.every((medalist) => medalist.medal === 'gold' || medalist.medal === 'silver')).toBe(true);
    expect(medals.filter((medalist) => medalist.medal === 'gold')).toHaveLength(3);
    expect(medals.filter((medalist) => medalist.medal === 'silver')).toHaveLength(2);
    // Golds are listed before silvers.
    const firstSilver = medals.findIndex((medalist) => medalist.medal === 'silver');
    expect(medals.slice(0, firstSilver).every((medalist) => medalist.medal === 'gold')).toBe(true);
  });

  it('gives the bye athlete silver when losing the bye match, and gold to M1 winner', () => {
    const draw = drawFestivalSlots(entries(3), { random: seeded(23) });
    let seeds = settleFestivalMatches(buildFestivalMatches(draw.slots));
    const m1 = seeds.find((seed) => seed.matchNo === 1)!;
    const m1WinnerId = m1.a!.entryId;
    const m1LoserId = m1.b!.entryId;
    seeds = completeFestivalMatch(seeds, 1, m1WinnerId, 3, 1);
    const filler = seeds.find((seed) => seed.matchNo === 2)!;
    const byeId = (filler.a?.entryId === m1WinnerId ? filler.b : filler.a)!.entryId;
    seeds = completeFestivalMatch(seeds, 2, m1WinnerId, 2, 1);
    const medals = festivalMedalistsFor(seeds);
    const byEntry = new Map(medals.map((medalist) => [medalist.entry.entryId, medalist]));
    expect(byEntry.get(m1WinnerId)?.medal).toBe('gold');
    expect(byEntry.get(byeId)?.medal).toBe('silver');
    expect(byEntry.get(m1LoserId)?.medal).toBe('silver');
    expect(medals).toHaveLength(3);
  });

  it('gives both athletes a medal for a two-athlete festival', () => {
    const draw = drawFestivalSlots(entries(2), { random: seeded(24) });
    let seeds = settleFestivalMatches(buildFestivalMatches(draw.slots));
    const m1 = seeds.find((seed) => seed.matchNo === 1)!;
    seeds = completeFestivalMatch(seeds, 1, m1.b!.entryId, 0, 1);
    const medals = festivalMedalistsFor(seeds);
    expect(medals).toHaveLength(2);
    expect(medals.find((medalist) => medalist.entry.entryId === m1.b!.entryId)?.medal).toBe('gold');
    expect(medals.find((medalist) => medalist.entry.entryId === m1.a!.entryId)?.medal).toBe('silver');
  });

  it('labels every festival match with the festival round label', () => {
    expect(FESTIVAL_MATCH_LABEL).toBe('Babak Festival');
  });
});
