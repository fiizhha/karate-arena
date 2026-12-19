import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureSchema, type Db } from '../db';
import * as schema from '../db/schema';
import {
  BYE_BLUE_SETTING,
  byeBlueSwapIds,
  normalizeByeBlueSides,
  type ByeSideRow,
} from './bracket-normalize';

function row(partial: Partial<ByeSideRow> & Pick<ByeSideRow, 'id' | 'round' | 'index'>): ByeSideRow {
  return {
    isBronze: false,
    status: 'pending',
    entryAId: null,
    entryBId: null,
    winnerEntryId: null,
    ...partial,
  };
}

describe('byeBlueSwapIds', () => {
  it('swaps a bye winner from red to blue in the next round', () => {
    const rows = [
      row({ id: 'r0m0', round: 0, index: 0, status: 'walkover', entryAId: 'e1', winnerEntryId: 'e1' }),
      row({ id: 'r0m1', round: 0, index: 1, status: 'ready', entryAId: 'e2', entryBId: 'e3' }),
      row({ id: 'r1m0', round: 1, index: 0, status: 'pending', entryAId: 'e1' }),
    ];
    expect(byeBlueSwapIds(rows)).toEqual(['r1m0']);
  });

  it('moves a later-round walkover athlete from red to blue', () => {
    const rows = [
      row({ id: 'e0', round: 0, index: 0, status: 'empty' }),
      row({ id: 'r0', round: 0, index: 1, status: 'ready', entryAId: 'e2', entryBId: 'e3' }),
      row({
        id: 'r1',
        round: 1,
        index: 0,
        status: 'walkover',
        entryAId: 'e2',
        winnerEntryId: 'e2',
      }),
      row({ id: 'r2', round: 2, index: 0, status: 'pending', entryAId: 'e2' }),
    ];
    expect(byeBlueSwapIds(rows)).toEqual(['r1', 'r2']);
  });

  it('leaves already-blue byes, live/completed matches, and two-bye pairs alone', () => {
    const rows = [
      row({ id: 'a0', round: 0, index: 0, status: 'walkover', entryAId: 'e1', winnerEntryId: 'e1' }),
      row({ id: 'a1', round: 0, index: 1, status: 'walkover', entryAId: 'e2', winnerEntryId: 'e2' }),
      row({ id: 'b0', round: 0, index: 2, status: 'ready', entryAId: 'e3', entryBId: 'e4' }),
      // Already on blue.
      row({ id: 'r1m0', round: 1, index: 0, status: 'pending', entryBId: 'e1' }),
      // Live/completed matches keep their sides.
      row({ id: 'r1m1', round: 1, index: 1, status: 'completed', entryAId: 'e2', entryBId: 'e3' }),
      row({ id: 'r1m2', round: 1, index: 2, status: 'live', entryAId: 'e1' }),
    ];
    expect(byeBlueSwapIds(rows)).toEqual([]);
  });
});

let client: PGlite;
let db: Db;

beforeEach(async () => {
  client = new PGlite();
  await client.waitReady;
  db = drizzle(client, { schema }) as unknown as Db;
  await ensureSchema(db);
});

afterEach(async () => {
  await client.close();
});

async function seedDrawBasics() {
  await db.insert(schema.competitions).values({
    id: 'c1',
    slug: 'c1',
    name: 'Kompetisi Uji',
    status: 'running',
  });
  await db.insert(schema.events).values({
    id: 'ev1',
    competitionId: 'c1',
    name: 'Nomor Uji',
    status: 'running',
  });
  for (let i = 1; i <= 4; i += 1) {
    await db.insert(schema.athletes).values({ id: `a${i}`, competitionId: 'c1', name: `Atlet ${i}` });
    await db.insert(schema.entries).values({
      id: `e${i}`,
      eventId: 'ev1',
      athleteId: `a${i}`,
    });
  }
}

async function insertMatch(values: {
  id: string;
  drawId: string;
  round: number;
  index: number;
  matchNo: number;
  status: string;
  entryAId?: string | null;
  entryBId?: string | null;
  winnerEntryId?: string | null;
}) {
  await db.insert(schema.matches).values({
    eventId: 'ev1',
    entryAId: null,
    entryBId: null,
    winnerEntryId: null,
    ...values,
  });
}

describe('normalizeByeBlueSides', () => {
  it('swaps stored sides for pending/walkover targets and marks draws once', async () => {
    await seedDrawBasics();
    await db.insert(schema.draws).values({
      id: 'd1',
      eventId: 'ev1',
      status: 'published',
      settings: { separateClubs: true },
    });
    await insertMatch({
      id: 'd1-r0m0',
      drawId: 'd1',
      round: 0,
      index: 0,
      matchNo: 1,
      status: 'walkover',
      entryAId: 'e1',
      winnerEntryId: 'e1',
    });
    await insertMatch({ id: 'd1-r0m1', drawId: 'd1', round: 0, index: 1, matchNo: 2, status: 'empty' });
    await insertMatch({
      id: 'd1-r0m2',
      drawId: 'd1',
      round: 0,
      index: 2,
      matchNo: 3,
      status: 'ready',
      entryAId: 'e2',
      entryBId: 'e3',
    });
    // Round 1: bye winner from an empty sibling, stored on red by old logic.
    await insertMatch({
      id: 'd1-r1m0',
      drawId: 'd1',
      round: 1,
      index: 0,
      matchNo: 5,
      status: 'walkover',
      entryAId: 'e1',
      winnerEntryId: 'e1',
    });
    // Round 2: that walkover propagated while feeder B is not terminal.
    await insertMatch({
      id: 'd1-r2m0',
      drawId: 'd1',
      round: 2,
      index: 0,
      matchNo: 7,
      status: 'pending',
      entryAId: 'e1',
    });

    // Already-marked draw must be skipped completely.
    await db.insert(schema.draws).values({
      id: 'd2',
      eventId: 'ev1',
      status: 'published',
      settings: { separateClubs: true, [BYE_BLUE_SETTING]: true },
    });
    await insertMatch({
      id: 'd2-r0m0',
      drawId: 'd2',
      round: 0,
      index: 0,
      matchNo: 1,
      status: 'walkover',
      entryAId: 'e1',
      winnerEntryId: 'e1',
    });
    await insertMatch({
      id: 'd2-r1m0',
      drawId: 'd2',
      round: 1,
      index: 0,
      matchNo: 2,
      status: 'pending',
      entryAId: 'e1',
    });

    const first = await normalizeByeBlueSides(db);
    expect(first).toEqual({ draws: 1, matches: 2 });

    const r1 = (await db.select().from(schema.matches).where(eq(schema.matches.id, 'd1-r1m0')))[0];
    expect(r1.entryAId).toBeNull();
    expect(r1.entryBId).toBe('e1');
    expect(r1.winnerEntryId).toBe('e1');
    const r2 = (await db.select().from(schema.matches).where(eq(schema.matches.id, 'd1-r2m0')))[0];
    expect(r2.entryAId).toBeNull();
    expect(r2.entryBId).toBe('e1');
    const d2r1 = (await db.select().from(schema.matches).where(eq(schema.matches.id, 'd2-r1m0')))[0];
    expect(d2r1.entryAId).toBe('e1');
    const d1 = (await db.select().from(schema.draws).where(eq(schema.draws.id, 'd1')))[0];
    expect(d1.settings[BYE_BLUE_SETTING]).toBe(true);

    const second = await normalizeByeBlueSides(db);
    expect(second).toEqual({ draws: 0, matches: 0 });
  });
});
