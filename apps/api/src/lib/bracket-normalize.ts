import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { draws, matches } from '../db/schema';

export const BYE_BLUE_SETTING = 'byeBlue';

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
    if (draw.settings?.[BYE_BLUE_SETTING] === true) continue;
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
