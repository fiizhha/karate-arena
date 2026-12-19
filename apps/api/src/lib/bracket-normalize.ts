import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { draws, drawSlots as drawSlotTable, matches } from '../db/schema';
import { isReferenceLayout } from './draw-layout';

export const BYE_BLUE_SETTING = 'byeBlue';
export const BYE_BOTTOM_SETTING = 'byeBottom';

export interface ByeSideRow {
  id: string;
  round: number;
  index: number;
  isBronze: boolean;
  status: string;
  entryAId: string | null;
  entryBId: string | null;
  winnerEntryId: string | null;
}

/**
 * Finds matches whose A/B sides must be swapped so an athlete who advanced
 * through a walkover/bye sits on the blue side (AO / B) in the next round.
 * Only pending/ready/walkover matches are considered; live and completed
 * matches keep their sides so recorded scores and results stay valid.
 */
export function byeBlueSwapIds(rows: ByeSideRow[]): string[] {
  const byKey = new Map<string, ByeSideRow>();
  for (const row of rows) {
    if (row.isBronze) continue;
    byKey.set(`${row.round}:${row.index}`, row);
  }
  const swaps: string[] = [];
  const targets = rows
    .filter((row) => !row.isBronze && row.round >= 1)
    .sort((a, b) => a.round - b.round || a.index - b.index);

  for (const row of targets) {
    if (row.status === 'live' || row.status === 'completed') continue;
    // A walkover at any later round is a bye for the lone athlete: keep the
    // athlete on the blue side.
    if (
      row.status === 'walkover' &&
      row.entryAId &&
      !row.entryBId &&
      (!row.winnerEntryId || row.winnerEntryId === row.entryAId)
    ) {
      swaps.push(row.id);
      continue;
    }
    const feederA = byKey.get(`${row.round - 1}:${row.index * 2}`);
    const feederB = byKey.get(`${row.round - 1}:${row.index * 2 + 1}`);
    const byeA = feederA?.status === 'walkover' ? feederA.winnerEntryId : null;
    const byeB = feederB?.status === 'walkover' ? feederB.winnerEntryId : null;
    // Only act when exactly one feeder is a bye; two byes meeting each other
    // have no meaningful side preference.
    if (Boolean(byeA) === Boolean(byeB)) continue;
    const byeWinner = byeA ?? byeB;
    if (!byeWinner) continue;
    if (row.entryAId === byeWinner && row.entryBId !== byeWinner) {
      swaps.push(row.id);
    }
  }

  return swaps;
}

/**
 * Idempotent data fix for draws created before byes were routed to the blue
 * side. Each normalized draw is marked in `settings.byeBlue` so cold starts
 * only scan a single column and skip already-fixed draws.
 */
export async function normalizeByeBlueSides(
  db: Db,
): Promise<{ draws: number; matches: number }> {
  const allDraws = await db.select({ id: draws.id, settings: draws.settings }).from(draws);
  let drawCount = 0;
  let matchCount = 0;

  for (const draw of allDraws) {
    if (draw.settings?.[BYE_BLUE_SETTING] === true || isReferenceLayout(draw.settings)) continue;
    const rows = await db
      .select({
        id: matches.id,
        round: matches.round,
        index: matches.index,
        isBronze: matches.isBronze,
        status: matches.status,
        entryAId: matches.entryAId,
        entryBId: matches.entryBId,
        winnerEntryId: matches.winnerEntryId,
      })
      .from(matches)
      .where(eq(matches.drawId, draw.id))
      .orderBy(matches.round, matches.index);
    const swapIds = byeBlueSwapIds(rows);
    for (const id of swapIds) {
      const row = rows.find((item) => item.id === id);
      if (!row) continue;
      await db
        .update(matches)
        .set({ entryAId: row.entryBId, entryBId: row.entryAId, updatedAt: new Date() })
        .where(eq(matches.id, id));
      matchCount += 1;
    }
    await db
      .update(draws)
      .set({ settings: { ...(draw.settings ?? {}), [BYE_BLUE_SETTING]: true } })
      .where(eq(draws.id, draw.id));
    drawCount += 1;
  }

  return { draws: drawCount, matches: matchCount };
}

export interface Round0OrderRow {
  id: string;
  round: number;
  index: number;
  isBronze: boolean;
  entryAId: string | null;
  entryBId: string | null;
}

export interface Round0Swap {
  topId: string;
  bottomId: string;
  topIndex: number;
  bottomIndex: number;
}

/**
 * Finds first-round match pairs where the top match has fewer athletes than
 * the bottom match (a bye/empty box above a real match). Swapping the two
 * matches puts the real match on top and the bye below it, so the top of
 * Babak 1 is never empty and the bye winner comes from the bottom feeder.
 */
export function byeBottomSwaps(rows: Round0OrderRow[]): Round0Swap[] {
  const byIndex = new Map<number, Round0OrderRow>();
  for (const row of rows) {
    if (row.isBronze || row.round !== 0) continue;
    byIndex.set(row.index, row);
  }
  const count = (row: Round0OrderRow) =>
    (row.entryAId ? 1 : 0) + (row.entryBId ? 1 : 0);
  let maxIndex = -1;
  for (const index of byIndex.keys()) maxIndex = Math.max(maxIndex, index);
  const swaps: Round0Swap[] = [];
  for (let index = 0; index < maxIndex; index += 2) {
    const top = byIndex.get(index);
    const bottom = byIndex.get(index + 1);
    if (!top || !bottom) continue;
    if (count(top) < count(bottom)) {
      swaps.push({
        topId: top.id,
        bottomId: bottom.id,
        topIndex: index,
        bottomIndex: index + 1,
      });
    }
  }
  return swaps;
}

/**
 * Idempotent data fix for draws created before byes were placed below the
 * real match of each first-round pair. The whole match (index, stored match
 * number and slot rows) moves to the other side of its pair while keeping the
 * row id, so recorded results, live state, queue order and references stay
 * valid. Each fixed draw is marked in `settings.byeBottom`.
 */
export async function normalizeByeBottomOrder(
  db: Db,
): Promise<{ draws: number; matches: number }> {
  const allDraws = await db.select({ id: draws.id, settings: draws.settings }).from(draws);
  let drawCount = 0;
  let matchCount = 0;

  for (const draw of allDraws) {
    if (draw.settings?.[BYE_BOTTOM_SETTING] === true || isReferenceLayout(draw.settings)) continue;
    const rows = await db
      .select({
        id: matches.id,
        round: matches.round,
        index: matches.index,
        matchNo: matches.matchNo,
        isBronze: matches.isBronze,
        entryAId: matches.entryAId,
        entryBId: matches.entryBId,
      })
      .from(matches)
      .where(eq(matches.drawId, draw.id))
      .orderBy(matches.round, matches.index);
    const swaps = byeBottomSwaps(rows);
    if (swaps.length > 0) {
      // Read the drawn slots before writing anything so concurrent cold starts
      // apply the same absolute values instead of swapping back and forth.
      const slotRows = await db
        .select()
        .from(drawSlotTable)
        .where(eq(drawSlotTable.drawId, draw.id));
      const slotByPosition = new Map(slotRows.map((slot) => [slot.position, slot]));
      const rowById = new Map(rows.map((row) => [row.id, row]));

      for (const swap of swaps) {
        const top = rowById.get(swap.topId);
        const bottom = rowById.get(swap.bottomId);
        if (!top || !bottom) continue;
        await db
          .update(matches)
          .set({ index: swap.bottomIndex, matchNo: bottom.matchNo, updatedAt: new Date() })
          .where(eq(matches.id, swap.topId));
        await db
          .update(matches)
          .set({ index: swap.topIndex, matchNo: top.matchNo, updatedAt: new Date() })
          .where(eq(matches.id, swap.bottomId));
        for (let offset = 0; offset < 2; offset += 1) {
          const topSlot = slotByPosition.get(swap.topIndex * 2 + offset);
          const bottomSlot = slotByPosition.get(swap.bottomIndex * 2 + offset);
          if (!topSlot || !bottomSlot) continue;
          await db
            .update(drawSlotTable)
            .set({ entryId: bottomSlot.entryId })
            .where(eq(drawSlotTable.id, topSlot.id));
          await db
            .update(drawSlotTable)
            .set({ entryId: topSlot.entryId })
            .where(eq(drawSlotTable.id, bottomSlot.id));
        }
        matchCount += 1;
      }
    }
    await db
      .update(draws)
      .set({ settings: { ...(draw.settings ?? {}), [BYE_BOTTOM_SETTING]: true } })
      .where(eq(draws.id, draw.id));
    drawCount += 1;
  }

  return { draws: drawCount, matches: matchCount };
}
