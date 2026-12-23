import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildMatches, drawSlots, settleMatches } from '@karate/core';
import { ensureSchema, type Db } from '../db';
import * as schema from '../db/schema';
import { REFERENCE_LAYOUT_SETTING } from './draw-layout';
import { resetCompetition } from './reset-service';

let client: PGlite;
let db: Db;

async function seedDrawnEvent(options: { status?: string; matchStatus?: string } = {}) {
  await db.insert(schema.competitions).values({
    id: 'comp',
    slug: 'comp',
    name: 'Kompetisi Reset',
    status: 'running',
  });
  await db.insert(schema.athletes).values([
    { id: 'ath-1', competitionId: 'comp', name: 'Atlet A' },
    { id: 'ath-2', competitionId: 'comp', name: 'Atlet B' },
  ]);
  await db.insert(schema.events).values({
    id: 'evt',
    competitionId: 'comp',
    name: 'Kelas Reset',
    discipline: 'kumite',
    status: options.status ?? 'completed',
    bracketSize: 2,
    tatami: 1,
  });
  await db.insert(schema.entries).values([
    { id: 'entry-1', eventId: 'evt', athleteId: 'ath-1' },
    { id: 'entry-2', eventId: 'evt', athleteId: 'ath-2' },
  ]);
  await db.insert(schema.draws).values({
    id: 'draw-1',
    eventId: 'evt',
    version: 1,
    status: 'published',
  });
  await db.insert(schema.drawSlots).values([
    { id: 'slot-1', drawId: 'draw-1', position: 1, entryId: 'entry-1' },
    { id: 'slot-2', drawId: 'draw-1', position: 2, entryId: 'entry-2' },
  ]);
  await db.insert(schema.matches).values({
    id: 'match-1',
    drawId: 'draw-1',
    eventId: 'evt',
    round: 1,
    index: 0,
    matchNo: 1,
    entryAId: 'entry-1',
    entryBId: 'entry-2',
    winnerEntryId: 'entry-1',
    loserEntryId: 'entry-2',
    scoreA: 3,
    scoreB: 1,
    status: options.matchStatus ?? 'completed',
    result: { kind: 'kumite', scoreA: 3, scoreB: 1 },
    tatami: 1,
    orderNo: 4,
    startedAt: new Date(),
    completedAt: new Date(),
  });
  await db.insert(schema.results).values({
    id: 'res-1',
    eventId: 'evt',
    entryId: 'entry-1',
    rank: 1,
    medal: 'gold',
  });
}

beforeEach(async () => {
  client = new PGlite();
  await client.waitReady;
  db = drizzle(client, { schema }) as unknown as Db;
  await ensureSchema(db);
});

afterEach(async () => {
  await client.close();
});

describe('competition reset', () => {
  it('clears schedule placement and running order without touching results', async () => {
    await seedDrawnEvent();
    const outcome = await resetCompetition(db, 'comp', { schedule: true });
    expect(outcome.scheduleCleared).toBe(1);

    const [event] = await db.select().from(schema.events).where(eq(schema.events.id, 'evt'));
    const [match] = await db.select().from(schema.matches).where(eq(schema.matches.id, 'match-1'));
    const resultRows = await db.select().from(schema.results);
    expect(event.tatami).toBeNull();
    expect(match.tatami).toBeNull();
    expect(match.orderNo).toBeNull();
    expect(match.status).toBe('completed');
    expect(resultRows).toHaveLength(1);
  });

  it('resets results from the drawn slots while keeping the bracket and queue order', async () => {
    await seedDrawnEvent();
    const outcome = await resetCompetition(db, 'comp', { results: true });
    expect(outcome.resultsReset).toBe(1);

    const [event] = await db.select().from(schema.events).where(eq(schema.events.id, 'evt'));
    const [draw] = await db.select().from(schema.draws).where(eq(schema.draws.id, 'draw-1'));
    const [match] = await db.select().from(schema.matches).where(eq(schema.matches.id, 'match-1'));
    const resultRows = await db.select().from(schema.results);
    expect(event.status).toBe('drawn');
    expect(draw).toBeDefined();
    expect(match.status).toBe('ready');
    expect(match.entryAId).toBe('entry-1');
    expect(match.entryBId).toBe('entry-2');
    expect(match.winnerEntryId).toBeNull();
    expect(match.loserEntryId).toBeNull();
    expect(match.scoreA).toBeNull();
    expect(match.scoreB).toBeNull();
    expect(match.result).toBeNull();
    expect(match.startedAt).toBeNull();
    expect(match.completedAt).toBeNull();
    expect(match.tatami).toBe(1);
    expect(match.orderNo).toBe(4);
    expect(resultRows).toHaveLength(0);
  });

  it('deletes every draw and medal while keeping participants and, when unchecked, tatami placement', async () => {
    await seedDrawnEvent();
    const outcome = await resetCompetition(db, 'comp', { draws: true });
    expect(outcome.drawsReset).toBe(1);

    const [event] = await db.select().from(schema.events).where(eq(schema.events.id, 'evt'));
    const drawRows = await db.select().from(schema.draws);
    const slotRows = await db.select().from(schema.drawSlots);
    const matchRows = await db.select().from(schema.matches);
    const resultRows = await db.select().from(schema.results);
    const entryRows = await db.select().from(schema.entries);
    expect(event.status).toBe('open');
    expect(event.bracketSize).toBeNull();
    expect(event.tatami).toBe(1);
    expect(drawRows).toHaveLength(0);
    expect(slotRows).toHaveLength(0);
    expect(matchRows).toHaveLength(0);
    expect(resultRows).toHaveLength(0);
    expect(entryRows).toHaveLength(2);
  });

  it('supports resetting schedule and draws together', async () => {
    await seedDrawnEvent();
    await resetCompetition(db, 'comp', { schedule: true, draws: true });
    const [event] = await db.select().from(schema.events).where(eq(schema.events.id, 'evt'));
    expect(event.tatami).toBeNull();
    expect(event.status).toBe('open');
  });

  it('refuses to reset while a match is live', async () => {
    await seedDrawnEvent({ status: 'running', matchStatus: 'live' });
    await expect(resetCompetition(db, 'comp', { schedule: true })).rejects.toMatchObject({
      code: 'conflict',
    });
    const [match] = await db.select().from(schema.matches).where(eq(schema.matches.id, 'match-1'));
    expect(match.tatami).toBe(1);
  });

  it('resets a festival draw back to one round plus the waiting bye row', async () => {
    await db.insert(schema.competitions).values({
      id: 'comp-fest',
      slug: 'comp-fest',
      name: 'Kompetisi Festival',
      status: 'completed',
    });
    await db.insert(schema.athletes).values([
      { id: 'fa-1', competitionId: 'comp-fest', name: 'Atlet Satu' },
      { id: 'fa-2', competitionId: 'comp-fest', name: 'Atlet Dua' },
      { id: 'fa-3', competitionId: 'comp-fest', name: 'Atlet Tiga' },
    ]);
    await db.insert(schema.events).values({
      id: 'evt-fest',
      competitionId: 'comp-fest',
      name: 'Festival SMP Kumite -45',
      discipline: 'kumite',
      status: 'completed',
      bracketSize: null,
      tatami: 2,
    });
    await db.insert(schema.entries).values([
      { id: 'fe-1', eventId: 'evt-fest', athleteId: 'fa-1' },
      { id: 'fe-2', eventId: 'evt-fest', athleteId: 'fa-2' },
      { id: 'fe-3', eventId: 'evt-fest', athleteId: 'fa-3' },
    ]);
    await db.insert(schema.draws).values({
      id: 'draw-fest',
      eventId: 'evt-fest',
      version: 1,
      status: 'published',
      settings: { format: 'festival', bracketSize: 4, separateClubs: true },
    });
    await db.insert(schema.drawSlots).values([
      { id: 'fs-1', drawId: 'draw-fest', position: 0, entryId: 'fe-1' },
      { id: 'fs-2', drawId: 'draw-fest', position: 1, entryId: 'fe-2' },
      { id: 'fs-3', drawId: 'draw-fest', position: 2, entryId: 'fe-3' },
      { id: 'fs-4', drawId: 'draw-fest', position: 3, entryId: null },
    ]);
    await db.insert(schema.matches).values([
      {
        id: 'fm-1',
        drawId: 'draw-fest',
        eventId: 'evt-fest',
        round: 0,
        index: 0,
        matchNo: 1,
        entryAId: 'fe-1',
        entryBId: 'fe-2',
        winnerEntryId: 'fe-1',
        loserEntryId: 'fe-2',
        scoreA: 3,
        scoreB: 1,
        status: 'completed',
        result: { kind: 'kumite', scoreA: 3, scoreB: 1 },
        tatami: 2,
        orderNo: 3,
        startedAt: new Date(),
        completedAt: new Date(),
      },
      {
        id: 'fm-2',
        drawId: 'draw-fest',
        eventId: 'evt-fest',
        round: 1,
        index: 0,
        matchNo: 2,
        entryAId: 'fe-3',
        entryBId: 'fe-1',
        winnerEntryId: 'fe-1',
        loserEntryId: 'fe-3',
        scoreA: 0,
        scoreB: 2,
        status: 'completed',
        result: { kind: 'kumite', scoreA: 0, scoreB: 2 },
        tatami: 2,
        orderNo: 4,
        startedAt: new Date(),
        completedAt: new Date(),
      },
    ]);
    await db.insert(schema.results).values([
      { id: 'fr-1', eventId: 'evt-fest', entryId: 'fe-1', rank: 1, medal: 'gold' },
      { id: 'fr-2', eventId: 'evt-fest', entryId: 'fe-2', rank: 2, medal: 'silver' },
      { id: 'fr-3', eventId: 'evt-fest', entryId: 'fe-3', rank: 2, medal: 'silver' },
    ]);

    const outcome = await resetCompetition(db, 'comp-fest', { results: true });
    expect(outcome.resultsReset).toBe(1);

    const [event] = await db
      .select()
      .from(schema.events)
      .where(eq(schema.events.id, 'evt-fest'));
    const matchRows = await db.select().from(schema.matches);
    const m1 = matchRows.find((row) => row.id === 'fm-1')!;
    const bye = matchRows.find((row) => row.id === 'fm-2')!;
    const resultRows = await db.select().from(schema.results);
    expect(event.status).toBe('drawn');
    expect(resultRows).toHaveLength(0);
    expect(matchRows).toHaveLength(2);

    // M1 returns to a ready pair, keeping its tatami placement and queue order.
    expect(m1.status).toBe('ready');
    expect(m1.entryAId).toBe('fe-1');
    expect(m1.entryBId).toBe('fe-2');
    expect(m1.winnerEntryId).toBeNull();
    expect(m1.loserEntryId).toBeNull();
    expect(m1.scoreA).toBeNull();
    expect(m1.scoreB).toBeNull();
    expect(m1.result).toBeNull();
    expect(m1.startedAt).toBeNull();
    expect(m1.completedAt).toBeNull();
    expect(m1.tatami).toBe(2);
    expect(m1.orderNo).toBe(3);

    // The bye row waits again with the bye athlete alone: M1's winner is removed.
    expect(bye.round).toBe(1);
    expect(bye.index).toBe(0);
    expect(bye.matchNo).toBe(2);
    expect(bye.entryAId).toBe('fe-3');
    expect(bye.entryBId).toBeNull();
    expect(bye.status).toBe('pending');
    expect(bye.winnerEntryId).toBeNull();
    expect(bye.loserEntryId).toBeNull();
    expect(bye.scoreA).toBeNull();
    expect(bye.scoreB).toBeNull();
  });

  it('uses natural sides only for draws marked as the reference layout', async () => {
    await db.insert(schema.competitions).values({
      id: 'comp-layout',
      slug: 'comp-layout',
      name: 'Kompetisi Layout',
      status: 'running',
    });
    const variants = [
      { key: 'ref', reference: true },
      { key: 'legacy', reference: false },
    ];
    for (const [variantIndex, variant] of variants.entries()) {
      const eventId = `evt-${variant.key}`;
      const drawId = `draw-${variant.key}`;
      await db.insert(schema.events).values({
        id: eventId,
        competitionId: 'comp-layout',
        name: `Nomor ${variant.key}`,
        discipline: 'kumite',
        status: 'running',
        bracketSize: 8,
        tatami: 1,
        sortOrder: variantIndex,
      });
      const entryInputs = [1, 2, 3].map((number) => {
        const athleteId = `ath-${variant.key}-${number}`;
        const entryId = `entry-${variant.key}-${number}`;
        return { athleteId, entryId, number };
      });
      for (const entry of entryInputs) {
        await db.insert(schema.athletes).values({
          id: entry.athleteId,
          competitionId: 'comp-layout',
          name: `Atlet ${variant.key} ${entry.number}`,
        });
        await db.insert(schema.entries).values({
          id: entry.entryId,
          eventId,
          athleteId: entry.athleteId,
        });
      }
      // 3/8 reference slots (BBBE): the lone lower-half bye sits in round 1
      // match 1, which is on red under natural progression and blue under the
      // legacy forced-blue rule.
      const draw = drawSlots(
        entryInputs.map((entry) => ({
          entryId: entry.entryId,
          athleteId: entry.athleteId,
          name: `Atlet ${variant.key} ${entry.number}`,
          contingent: 'Kontingen',
        })),
        { size: 8, separateClubs: false, random: () => 0.9 },
      );
      await db.insert(schema.draws).values({
        id: drawId,
        eventId,
        version: 1,
        status: 'published',
        settings: variant.reference ? { [REFERENCE_LAYOUT_SETTING]: true } : {},
      });
      await db.insert(schema.drawSlots).values(
        draw.slots.map((slot) => ({
          id: `slot-${variant.key}-${slot.position}`,
          drawId,
          position: slot.position,
          entryId: slot.entry?.entryId ?? null,
        })),
      );
      const seeds = settleMatches(buildMatches(draw.slots), { naturalProgression: true });
      await db.insert(schema.matches).values(
        seeds.map((seed) => ({
          id: `match-${variant.key}-${seed.round}-${seed.index}`,
          drawId,
          eventId,
          round: seed.round,
          index: seed.index,
          matchNo: seed.matchNo,
          isBronze: Boolean(seed.isBronze),
          entryAId: seed.a?.entryId ?? null,
          entryBId: seed.b?.entryId ?? null,
          winnerEntryId: seed.winner?.entryId ?? null,
          loserEntryId: seed.loser?.entryId ?? null,
          scoreA: seed.scoreA ?? null,
          scoreB: seed.scoreB ?? null,
          status: seed.status,
          tatami: 1,
        })),
      );
    }

    const outcome = await resetCompetition(db, 'comp-layout', { results: true });
    expect(outcome.resultsReset).toBe(2);

    const refWalkover = (
      await db
        .select()
        .from(schema.matches)
        .where(eq(schema.matches.id, 'match-ref-1-1'))
    )[0];
    expect(refWalkover.status).toBe('walkover');
    expect(refWalkover.entryAId).toBeTruthy();
    expect(refWalkover.entryBId).toBeNull();
    expect(refWalkover.winnerEntryId).toBe(refWalkover.entryAId);

    const legacyWalkover = (
      await db
        .select()
        .from(schema.matches)
        .where(eq(schema.matches.id, 'match-legacy-1-1'))
    )[0];
    expect(legacyWalkover.status).toBe('walkover');
    expect(legacyWalkover.entryAId).toBeNull();
    expect(legacyWalkover.entryBId).toBeTruthy();
    expect(legacyWalkover.winnerEntryId).toBe(legacyWalkover.entryBId);
  });
});
