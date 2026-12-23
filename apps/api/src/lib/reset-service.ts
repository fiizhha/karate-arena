import { and, desc, eq, inArray } from 'drizzle-orm';
import type { AthleteRef } from '@karate/core';
import {
  buildFestivalMatches,
  buildMatches,
  isFestivalDraw,
  settleFestivalMatches,
  settleMatches,
} from '@karate/core';
import type { Db } from '../db';
import {
  competitions,
  draws,
  drawSlots as drawSlotTable,
  events,
  matches,
  results,
} from '../db/schema';
import { conflict, notFound } from './http';
import { loadEntries, loadMatchRows, persistMatchRows, toRef } from './bracket-service';
import { isReferenceLayout } from './draw-layout';

export interface CompetitionResetOptions {
  schedule?: boolean;
  results?: boolean;
  draws?: boolean;
}

export interface CompetitionResetOutcome {
  slug: string;
  eventIds: string[];
  scheduleCleared: number;
  resultsReset: number;
  drawsReset: number;
}

/**
 * Reset selected competition data in a safe order:
 * 1. Schedule: clear every tatami placement and running order.
 * 2. Results: rebuild each bracket from its drawn slots, keeping the draw,
 *    participants, tatami placement, and queue order intact.
 * 3. Draws: delete every draw (and its matches/slots) plus medals so every
 *    event is back to "belum diundi". Participants are never touched.
 */
export async function resetCompetition(
  db: Db,
  competitionId: string,
  options: CompetitionResetOptions,
): Promise<CompetitionResetOutcome> {
  const [competition] = await db
    .select({ id: competitions.id, slug: competitions.slug })
    .from(competitions)
    .where(eq(competitions.id, competitionId))
    .limit(1);
  if (!competition) notFound('Kompetisi tidak ditemukan.');

  const eventRows = await db
    .select()
    .from(events)
    .where(eq(events.competitionId, competitionId));
  const eventIds = eventRows.map((event) => event.id);
  if (eventIds.length === 0) {
    return {
      slug: competition.slug,
      eventIds,
      scheduleCleared: 0,
      resultsReset: 0,
      drawsReset: 0,
    };
  }

  const [live] = await db
    .select({ id: matches.id })
    .from(matches)
    .where(and(inArray(matches.eventId, eventIds), eq(matches.status, 'live')))
    .limit(1);
  if (live) {
    conflict(
      'Masih ada pertandingan yang sedang berjalan. Selesaikan atau batalkan pertandingan tersebut sebelum melakukan reset.',
    );
  }

  let scheduleCleared = 0;
  let resultsReset = 0;
  let drawsReset = 0;

  if (options.schedule) {
    const cleared = await db
      .update(events)
      .set({ tatami: null })
      .where(eq(events.competitionId, competitionId))
      .returning({ id: events.id });
    await db
      .update(matches)
      .set({ tatami: null, orderNo: null, updatedAt: new Date() })
      .where(inArray(matches.eventId, eventIds));
    scheduleCleared = cleared.length;
  }

  if (options.results) {
    for (const event of eventRows) {
      const [draw] = await db
        .select()
        .from(draws)
        .where(eq(draws.eventId, event.id))
        .orderBy(desc(draws.version))
        .limit(1);
      if (!draw) continue;

      const entryMap = await loadEntries(db, event.id);
      const slotRows = await db
        .select()
        .from(drawSlotTable)
        .where(eq(drawSlotTable.drawId, draw.id))
        .orderBy(drawSlotTable.position);
      const slots = slotRows.map((slot) => ({
        position: slot.position,
        entry: (slot.entryId ? toRef(entryMap.get(slot.entryId)) : null) as AthleteRef | null,
      }));
      const freshSeeds = isFestivalDraw(draw.settings)
        ? settleFestivalMatches(buildFestivalMatches(slots))
        : settleMatches(
            buildMatches(slots, {
              bronzeMatch: event.thirdPlaceMode === 'bronze_match',
            }),
            { naturalProgression: isReferenceLayout(draw.settings) },
          );
      const rows = await loadMatchRows(db, draw.id, entryMap);
      await persistMatchRows(db, rows, freshSeeds, { touchCompletedAt: false });
      await db
        .update(matches)
        .set({
          result: null,
          startedAt: null,
          completedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(matches.drawId, draw.id));
      await db.delete(results).where(eq(results.eventId, event.id));
      if (event.status === 'running' || event.status === 'completed') {
        await db.update(events).set({ status: 'drawn' }).where(eq(events.id, event.id));
      }
      resultsReset += 1;
    }
  }

  if (options.draws) {
    const drawRows = await db
      .select({ eventId: draws.eventId })
      .from(draws)
      .where(inArray(draws.eventId, eventIds));
    const drawnEventIds = [...new Set(drawRows.map((row) => row.eventId))];
    await db.delete(draws).where(inArray(draws.eventId, eventIds));
    await db.delete(results).where(inArray(results.eventId, eventIds));
    if (drawnEventIds.length > 0) {
      await db
        .update(events)
        .set({ status: 'open', bracketSize: null })
        .where(inArray(events.id, drawnEventIds));
    }
    drawsReset = drawnEventIds.length;
  }

  return {
    slug: competition.slug,
    eventIds,
    scheduleCleared,
    resultsReset,
    drawsReset,
  };
}
