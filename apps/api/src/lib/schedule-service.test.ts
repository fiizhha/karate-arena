import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureSchema, type Db } from '../db';
import * as schema from '../db/schema';
import {
  assertMatchQueueHead,
  autoOrderTatami,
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
  matches: Array<{ matchNo: number; status: string }>,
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
      round: 1,
      index: index + 1,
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
    expect(schedule.map((row) => row.matchNo)).toEqual([2, 4]);

    const [event] = await db.select().from(schema.events).where(eq(schema.events.id, 'evt'));
    const pending = byNo.get(4)!;
    await expect(assertMatchQueueHead(db, pending, event)).rejects.toMatchObject({
      code: 'match_out_of_order',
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

  it('appends a new event and auto-orders by event sort order', async () => {    await createCompetition('comp');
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
