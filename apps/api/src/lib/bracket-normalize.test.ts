import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureSchema, type Db } from '../db';
import * as schema from '../db/schema';
import {
  BYE_BLUE_SETTING,
  BYE_BOTTOM_SETTING,
  byeBlueSwapIds,
  byeBottomSwaps,
  normalizeByeBlueSides,
  normalizeByeBottomOrder,
  type ByeSideRow,
  type Round0OrderRow,
} from './bracket-normalize';
import { REFERENCE_LAYOUT_SETTING } from './draw-layout';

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

describe('byeBottomSwaps', () => {
  const round0 = (
    id: string,
    index: number,
    entryAId: string | null,
    entryBId: string | null,
  ): Round0OrderRow => ({ id, round: 0, index, isBronze: false, entryAId, entryBId });

  it('swaps a first-round pair when the bye sits above the real match', () => {
    const rows = [
      round0('m0', 0, 'e1', null),
      round0('m1', 1, 'e2', 'e3'),
      round0('m2', 2, 'e4', 'e5'),
      round0('m3', 3, 'e6', null),
    ];
    expect(byeBottomSwaps(rows)).toEqual([
      { topId: 'm0', bottomId: 'm1', topIndex: 0, bottomIndex: 1 },
    ]);
  });

  it('swaps an empty match above a bye match', () => {
    const rows = [round0('m0', 0, null, null), round0('m1', 1, 'e1', null)];
    expect(byeBottomSwaps(rows)).toEqual([
      { topId: 'm0', bottomId: 'm1', topIndex: 0, bottomIndex: 1 },
    ]);
  });

  it('leaves already-ordered pairs, two byes and later rounds alone', () => {
    const rows: Round0OrderRow[] = [
      round0('m0', 0, 'e1', 'e2'),
      round0('m1', 1, 'e3', null),
      round0('m2', 2, 'e4', null),
      round0('m3', 3, 'e5', null),
      { id: 'r1', round: 1, index: 0, isBronze: false, entryAId: 'e1', entryBId: null },
    ];
    expect(byeBottomSwaps(rows)).toEqual([]);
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

    // New reference-layout draws carry the layout marker; startup
    // normalization must skip them even when a natural later-round walkover
    // sits on the red side (e.g. the lone lower-half bye in a 3/8 bracket).
    await db.insert(schema.draws).values({
      id: 'd2',
      eventId: 'ev1',
      status: 'published',
      settings: { separateClubs: true, [REFERENCE_LAYOUT_SETTING]: true },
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
    await insertMatch({
      id: 'd2-r1m1',
      drawId: 'd2',
      round: 1,
      index: 1,
      matchNo: 3,
      status: 'walkover',
      entryAId: 'e2',
      winnerEntryId: 'e2',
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
    const d2Walk = (await db.select().from(schema.matches).where(eq(schema.matches.id, 'd2-r1m1')))[0];
    expect(d2Walk.entryAId).toBe('e2');
    expect(d2Walk.entryBId).toBeNull();
    const d1 = (await db.select().from(schema.draws).where(eq(schema.draws.id, 'd1')))[0];
    expect(d1.settings[BYE_BLUE_SETTING]).toBe(true);

    const second = await normalizeByeBlueSides(db);
    expect(second).toEqual({ draws: 0, matches: 0 });
  });
});

describe('normalizeByeBottomOrder', () => {
  it('moves the real match above the bye, updates slots, and keeps results intact', async () => {
    await seedDrawBasics();
    await db.insert(schema.draws).values({
      id: 'd1',
      eventId: 'ev1',
      status: 'published',
      settings: { separateClubs: true, [BYE_BLUE_SETTING]: true },
    });
    await insertMatch({
      id: 'r0-bye',
      drawId: 'd1',
      round: 0,
      index: 0,
      matchNo: 1,
      status: 'walkover',
      entryAId: 'e1',
      winnerEntryId: 'e1',
    });
    await insertMatch({
      id: 'r0-real',
      drawId: 'd1',
      round: 0,
      index: 1,
      matchNo: 2,
      status: 'completed',
      entryAId: 'e2',
      entryBId: 'e3',
      winnerEntryId: 'e2',
    });
    await insertMatch({
      id: 'r1-final',
      drawId: 'd1',
      round: 1,
      index: 0,
      matchNo: 3,
      status: 'pending',
      entryAId: 'e2',
      entryBId: 'e1',
    });
    await db.update(schema.matches).set({ scoreA: 3, scoreB: 1 }).where(eq(schema.matches.id, 'r0-real'));
    await db.insert(schema.drawSlots).values([
      { id: 's0', drawId: 'd1', position: 0, entryId: 'e1' },
      { id: 's1', drawId: 'd1', position: 1, entryId: null },
      { id: 's2', drawId: 'd1', position: 2, entryId: 'e2' },
      { id: 's3', drawId: 'd1', position: 3, entryId: 'e3' },
    ]);

    // An already-marked draw keeps its old layout.
    await db.insert(schema.draws).values({
      id: 'd2',
      eventId: 'ev1',
      status: 'published',
      settings: { [BYE_BOTTOM_SETTING]: true },
    });
    await insertMatch({
      id: 'd2-bye',
      drawId: 'd2',
      round: 0,
      index: 0,
      matchNo: 1,
      status: 'walkover',
      entryAId: 'e1',
      winnerEntryId: 'e1',
    });
    await insertMatch({
      id: 'd2-real',
      drawId: 'd2',
      round: 0,
      index: 1,
      matchNo: 2,
      status: 'ready',
      entryAId: 'e2',
      entryBId: 'e3',
    });

    const first = await normalizeByeBottomOrder(db);
    expect(first).toEqual({ draws: 1, matches: 1 });

    const byeRow = (await db.select().from(schema.matches).where(eq(schema.matches.id, 'r0-bye')))[0];
    expect(byeRow.index).toBe(1);
    expect(byeRow.matchNo).toBe(2);
    expect(byeRow.entryAId).toBe('e1');
    expect(byeRow.winnerEntryId).toBe('e1');
    const realRow = (await db.select().from(schema.matches).where(eq(schema.matches.id, 'r0-real')))[0];
    expect(realRow.index).toBe(0);
    expect(realRow.matchNo).toBe(1);
    expect(realRow.status).toBe('completed');
    expect(realRow.scoreA).toBe(3);
    expect(realRow.scoreB).toBe(1);
    expect(realRow.entryAId).toBe('e2');
    expect(realRow.entryBId).toBe('e3');
    const finalRow = (await db.select().from(schema.matches).where(eq(schema.matches.id, 'r1-final')))[0];
    expect(finalRow.entryAId).toBe('e2');
    expect(finalRow.entryBId).toBe('e1');

    const slots = await db
      .select()
      .from(schema.drawSlots)
      .where(eq(schema.drawSlots.drawId, 'd1'))
      .orderBy(schema.drawSlots.position);
    expect(slots.map((slot) => slot.entryId)).toEqual(['e2', 'e3', 'e1', null]);

    const draw = (await db.select().from(schema.draws).where(eq(schema.draws.id, 'd1')))[0];
    expect(draw.settings[BYE_BOTTOM_SETTING]).toBe(true);
    expect(draw.settings[BYE_BLUE_SETTING]).toBe(true);

    // Already-marked draw untouched.
    const d2Bye = (await db.select().from(schema.matches).where(eq(schema.matches.id, 'd2-bye')))[0];
    expect(d2Bye.index).toBe(0);

    const second = await normalizeByeBottomOrder(db);
    expect(second).toEqual({ draws: 0, matches: 0 });
  });
});
