import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureSchema, type Db } from '../db';
import * as schema from '../db/schema';
import {
  assertMatchQueueHead,
  autoOrderTatami,
  orderMatchesForQueue,
  placeEventOnTatami,
  reorderTatami,
  scheduleRows,
} from './schedule-service';

let client: PGlite;
let db: Db;

async function createCompetition(id: string): Promise<void> {
  await db.insert(schema.competitions).values({
    id,
    slug: id,
    name: `Kompetisi ${id}`,
    status: 'running',
  });
}

async function createEvent(
  id: string,
  competitionId: string,
  sortOrder: number,
  matches: Array<{ matchNo: number; status: string; round?: number; index?: number }>,
): Promise<void> {
  await db.insert(schema.events).values({
    id,
    competitionId,
    name: `Nomor ${id}`,
    discipline: 'kumite',
    gender: 'male',
    status: 'drawn',
    sortOrder,
  });
  await db.insert(schema.draws).values({ id: `draw-${id}`, eventId: id, status: 'published' });
  for (const [index, match] of matches.entries()) {
    await db.insert(schema.matches).values({
      id: `${id}-m${match.matchNo}`,
      drawId: `draw-${id}`,
      eventId: id,
      round: match.round ?? 1,
      index: match.index ?? index + 1,
      matchNo: match.matchNo,
      status: match.status,
    });
  }
}

async function readMatches(eventId: string) {
  return db.select().from(schema.matches).where(eq(schema.matches.eventId, eventId));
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

describe('queue rest order', () => {
  const row = (id: string, round: number, index: number, extra: { isBronze?: boolean; status?: string } = {}) => ({
    id,
    round,
    index,
    isBronze: extra.isBronze ?? false,
    status: extra.status ?? 'pending',
  });

  it('moves the other semifinal first when byes leave one real first-round match', () => {
    // 5 entrants in an 8 bracket: M1/M3/M4 are byes, so M2 is the only real
    // first-round match and M5 (semi 1) would otherwise follow it immediately.
    const ordered = orderMatchesForQueue([
      row('m7', 2, 0),
      row('m5', 1, 0),
      row('m2', 0, 1),
      row('m6', 1, 1),
    ]);
    expect(ordered.map((match) => match.id)).toEqual(['m2', 'm6', 'm5', 'm7']);
  });

  it('keeps a full bracket in round order and leaves the final last', () => {
    const rows = [
      row('m1', 0, 0),
      row('m2', 0, 1),
      row('m3', 0, 2),
      row('m4', 0, 3),
      row('m5', 1, 0),
      row('m6', 1, 1),
      row('m7', 2, 0),
    ];
    expect(orderMatchesForQueue(rows).map((match) => match.id)).toEqual([
      'm1',
      'm2',
      'm3',
      'm4',
      'm5',
      'm6',
      'm7',
    ]);
  });

  it('places the bronze match after the final', () => {
    const ordered = orderMatchesForQueue([
      row('bronze', 3, 0, { isBronze: true }),
      row('final', 2, 0),
      row('semi-a', 1, 0),
      row('semi-b', 1, 1),
    ]);
    expect(ordered.map((match) => match.id)).toEqual(['semi-a', 'semi-b', 'final', 'bronze']);
  });
});

describe('tatami scheduling', () => {
  it('skips byes, keeps bracket order, and blocks later matches', async () => {
    await createCompetition('comp');
    await createEvent('evt', 'comp', 1, [
      { matchNo: 1, status: 'walkover' },
      { matchNo: 2, status: 'pending' },
      { matchNo: 3, status: 'empty' },
      { matchNo: 4, status: 'pending' },
    ]);

    await placeEventOnTatami(db, 'evt', 2);

    const rows = await readMatches('evt');
    const byNo = new Map(rows.map((row) => [row.matchNo, row]));
    expect(byNo.get(1)?.orderNo).toBeNull();
    expect(byNo.get(3)?.orderNo).toBeNull();
    expect(byNo.get(2)?.orderNo).toBe(1);
    expect(byNo.get(4)?.orderNo).toBe(2);

    const schedule = await scheduleRows(db, 'comp');
    // Byes and empty slots are skipped, so the two real matches are M1 and M2.
    expect(schedule.map((row) => row.matchNo)).toEqual([1, 2]);

    const [event] = await db.select().from(schema.events).where(eq(schema.events.id, 'evt'));
    const pending = byNo.get(4)!;
    await expect(assertMatchQueueHead(db, pending, event)).rejects.toMatchObject({
      code: 'match_out_of_order',
      message: expect.stringContaining('Selesaikan M1 (Nomor evt)'),
    });

    await db
      .update(schema.matches)
      .set({ status: 'completed' })
      .where(eq(schema.matches.id, 'evt-m2'));
    await expect(assertMatchQueueHead(db, pending, event)).resolves.toBeUndefined();

    const bye = byNo.get(1)!;
    await expect(assertMatchQueueHead(db, bye, event)).rejects.toMatchObject({
      code: 'match_not_scheduled',
    });
  });

  it('shows the ready semifinal as M2 before the match waiting for M1', async () => {
    await createCompetition('comp');
    await createEvent('evt', 'comp', 1, [
      { matchNo: 1, status: 'ready', round: 0, index: 0 },
      { matchNo: 2, status: 'walkover', round: 0, index: 1 },
      { matchNo: 3, status: 'walkover', round: 0, index: 2 },
      { matchNo: 4, status: 'walkover', round: 0, index: 3 },
      { matchNo: 5, status: 'pending', round: 1, index: 0 },
      { matchNo: 6, status: 'ready', round: 1, index: 1 },
      { matchNo: 7, status: 'pending', round: 2, index: 0 },
    ]);

    await placeEventOnTatami(db, 'evt', 1);

    const schedule = await scheduleRows(db, 'comp');
    // Stored match 6 (bye-vs-bye semifinal) runs as M2; stored match 5, fed by
    // M1, runs third as M3 so the winner of M1 gets rest first.
    expect(schedule.map((row) => row.matchId)).toEqual([
      'evt-m1',
      'evt-m6',
      'evt-m5',
      'evt-m7',
    ]);
    expect(schedule.map((row) => row.matchNo)).toEqual([1, 2, 3, 4]);

    const rows = await readMatches('evt');
    const m5 = rows.find((row) => row.id === 'evt-m5')!;
    expect(m5.orderNo).toBe(3);
    await db
      .update(schema.matches)
      .set({ status: 'completed' })
      .where(eq(schema.matches.id, 'evt-m1'));
    const [event] = await db.select().from(schema.events).where(eq(schema.events.id, 'evt'));
    await expect(assertMatchQueueHead(db, m5, event)).rejects.toMatchObject({
      code: 'match_out_of_order',
      message: expect.stringContaining('Selesaikan M2 (Nomor evt)'),
    });
  });

  it('appends a new event and auto-orders by event sort order', async () => {
    await createCompetition('comp');
    await createEvent('first', 'comp', 2, [
      { matchNo: 1, status: 'pending' },
      { matchNo: 2, status: 'pending' },
    ]);
    await createEvent('second', 'comp', 1, [{ matchNo: 1, status: 'pending' }]);

    await placeEventOnTatami(db, 'first', 1);
    await placeEventOnTatami(db, 'second', 1);

    expect((await readMatches('first')).map((row) => row.orderNo).sort()).toEqual([1, 2]);
    expect((await readMatches('second'))[0].orderNo).toBe(3);

    const count = await autoOrderTatami(db, 'comp', 1);
    expect(count).toBe(3);
    expect((await readMatches('second'))[0].orderNo).toBe(1);
    expect((await readMatches('first')).map((row) => row.orderNo).sort()).toEqual([2, 3]);
  });

  it('allows reordering within a round but never reverses rounds', async () => {
    await createCompetition('comp');
    await createEvent('evt', 'comp', 1, [
      { matchNo: 1, status: 'pending' },
      { matchNo: 2, status: 'pending' },
      { matchNo: 3, status: 'pending' },
    ]);
    await db
      .update(schema.matches)
      .set({ round: 1 })
      .where(eq(schema.matches.id, 'evt-m1'));
    await db
      .update(schema.matches)
      .set({ round: 1 })
      .where(eq(schema.matches.id, 'evt-m2'));
    await db
      .update(schema.matches)
      .set({ round: 2 })
      .where(eq(schema.matches.id, 'evt-m3'));
    await placeEventOnTatami(db, 'evt', 1);

    await expect(
      reorderTatami(db, 'comp', 1, ['evt-m2', 'evt-m1', 'evt-m3']),
    ).resolves.toBe(3);
    await expect(
      reorderTatami(db, 'comp', 1, ['evt-m3', 'evt-m1', 'evt-m2']),
    ).rejects.toThrow('Urutan babak tidak boleh dibalik');
  });
});
