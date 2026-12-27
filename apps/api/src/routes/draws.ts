import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AthleteRef, DrawResult, MatchStatus } from '@karate/core';
import {
  buildFestivalMatches,
  buildMatches,
  displayMatchNumberMap,
  drawFestivalSlots,
  drawSlots,
  FESTIVAL_MATCH_LABEL,
  isFestivalDraw,
  isFestivalEvent,
  roundLabel,
  settleFestivalMatches,
  settleMatches,
  withDisplayMatchNumbers,
  type FestivalDrawResult,
} from '@karate/core';
import { getDb } from '../db';
import { draws, drawSlots as drawSlotTable, events, matches, results } from '../db/schema';
import { requireEventAccess } from '../lib/access';
import { badRequest, conflict, notFound } from '../lib/http';
import { newId } from '../lib/ids';
import { loadEntries, toRef } from '../lib/bracket-service';
import { REFERENCE_LAYOUT_SETTING } from '../lib/draw-layout';
import { placeEventOnTatami } from '../lib/schedule-service';
import { emitEvent } from '../realtime';

const drawSchema = z.object({
  size: z.number().int().min(2).max(128).optional().nullable(),
  separateClubs: z.boolean().optional(),
  publish: z.boolean().optional(),
  force: z.boolean().optional(),
});

async function latestDraw(db: Awaited<ReturnType<typeof getDb>>, eventId: string) {
  const [draw] = await db
    .select()
    .from(draws)
    .where(eq(draws.eventId, eventId))
    .orderBy(desc(draws.version))
    .limit(1);
  return draw ?? null;
}

export async function drawRoutes(app: FastifyInstance): Promise<void> {
  app.get('/events/:id/draw', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireEventAccess(db, request.user.sub, id);
    const [event] = await db.select().from(events).where(eq(events.id, id)).limit(1);
    if (!event) notFound('Nomor pertandingan tidak ditemukan.');
    const draw = await latestDraw(db, id);
    const entryMapAll = await loadEntries(db, id);
    const participants = [...entryMapAll.values()]
      .map((entry) => toRef(entry))
      .filter((entry): entry is AthleteRef => Boolean(entry));
    if (!draw) {
      return { event, draw: null, format: 'regular', participants, slots: [], matches: [], results: [] };
    }
    const entryMap = entryMapAll;
    const slotRows = await db
      .select()
      .from(drawSlotTable)
      .where(eq(drawSlotTable.drawId, draw.id))
      .orderBy(drawSlotTable.position);
    const slots = slotRows.map((slot) => ({
      position: slot.position,
      entry: slot.entryId ? toRef(entryMap.get(slot.entryId)) : null,
    }));

    const matchRows = await db
      .select()
      .from(matches)
      .where(eq(matches.drawId, draw.id))
      .orderBy(matches.round, matches.index);
    const mainRounds = Math.max(
      ...matchRows.filter((row) => !row.isBronze).map((row) => row.round),
      0,
    ) + 1;
    const festival = isFestivalDraw(draw.settings);
    const displayNumbers = displayMatchNumberMap(matchRows);
    const mapped = matchRows.map((row) => ({
      id: row.id,
      round: row.round,
      index: row.index,
      matchNo: displayNumbers.get(row.matchNo) ?? row.matchNo,
      isBronze: row.isBronze,
      label: festival
        ? FESTIVAL_MATCH_LABEL
        : row.isBronze
          ? 'Perebutan Juara 3'
          : roundLabel(row.round, mainRounds),
      a: row.entryAId ? toRef(entryMap.get(row.entryAId)) : null,
      b: row.entryBId ? toRef(entryMap.get(row.entryBId)) : null,
      winner: row.winnerEntryId ? toRef(entryMap.get(row.winnerEntryId)) : null,
      loser: row.loserEntryId ? toRef(entryMap.get(row.loserEntryId)) : null,
      status: row.status as MatchStatus,
      scoreA: row.scoreA,
      scoreB: row.scoreB,
      tatami: row.tatami,
      orderNo: row.orderNo,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
    }));

    const resultRows = await db.select().from(results).where(eq(results.eventId, id));
    return {
      event,
      draw,
      format: festival ? 'festival' : 'regular',
      participants,
      slots,
      matches: mapped,
      results: resultRows,
    };
  });

  app.post('/events/:id/draw', { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = drawSchema.parse(request.body ?? {});
    const db = await getDb();
    await requireEventAccess(db, request.user.sub, id);
    const [event] = await db.select().from(events).where(eq(events.id, id)).limit(1);
    if (!event) notFound('Nomor pertandingan tidak ditemukan.');

    const existing = await latestDraw(db, id);
    if (existing) {
      const live = await db
        .select({ id: matches.id })
        .from(matches)
        .where(and(eq(matches.drawId, existing.id), eq(matches.status, 'live')))
        .limit(1);
      if (live.length > 0) {
        conflict('Masih ada pertandingan berjalan. Selesaikan atau reset pertandingan terlebih dahulu.');
      }
      if (!body.force) {
        conflict('Bagan sudah ada. Kirim force=true untuk mengundi ulang dan menghapus hasil bagan lama.');
      }
    }

    const entryMap = await loadEntries(db, id);
    const entryList = [...entryMap.values()];
    if (entryList.length < 2) {
      badRequest('Minimal 2 peserta untuk membuat bagan.');
    }
    const festival = isFestivalEvent(event) || isFestivalDraw(existing?.settings);
    if (!festival) {
      if (body.size && body.size < entryList.length) {
        badRequest('Ukuran bagan lebih kecil dari jumlah peserta.');
      }
      if (body.size && (body.size & (body.size - 1)) !== 0) {
        badRequest('Ukuran bagan harus pangkat dua.');
      }
    }

    const entryInputs = entryList.map((entry) => ({
      entryId: entry.entryId,
      athleteId: entry.athleteId,
      name: entry.name,
      contingent: entry.contingent,
      contingentId: entry.contingentId,
      seed: entry.seed,
    }));
    let result: DrawResult | FestivalDrawResult;
    try {
      result = festival
        ? drawFestivalSlots(entryInputs, { separateClubs: body.separateClubs ?? true })
        : drawSlots(entryInputs, {
            size: body.size ?? event.bracketSize ?? undefined,
            separateClubs: body.separateClubs ?? true,
          });
    } catch (error) {
      badRequest(error instanceof Error ? error.message : 'Gagal mengundi bagan.');
    }

    const [previous] = await db
      .select({ version: draws.version })
      .from(draws)
      .where(eq(draws.eventId, id))
      .orderBy(desc(draws.version))
      .limit(1);
    const version = (previous?.version ?? 0) + 1;

    if (existing) {
      await db.delete(draws).where(eq(draws.id, existing.id));
      await db.delete(results).where(eq(results.eventId, id));
    }
    const drawId = newId();
    const published = body.publish === true;
    const [draw] = await db
      .insert(draws)
      .values({
        id: drawId,
        eventId: id,
        version,
        status: published ? 'published' : 'draft',
        method: 'random',
        settings: {
          ...(festival ? { format: 'festival' } : {}),
          separateClubs: body.separateClubs ?? true,
          seededCount: festival ? 0 : entryList.filter((entry) => entry.seed != null).length,
          bracketSize: result.bracketSize,
          byeBlue: true,
          byeBottom: true,
          [REFERENCE_LAYOUT_SETTING]: true,
        },
        publishedAt: published ? new Date() : null,
      })
      .returning();

    await db.insert(drawSlotTable).values(
      result.slots.map((slot) => ({
        id: newId(),
        drawId,
        position: slot.position,
        entryId: slot.entry?.entryId ?? null,
      })),
    );

    const seeds = festival
      ? settleFestivalMatches(buildFestivalMatches(result.slots))
      : settleMatches(
          buildMatches(result.slots, { bronzeMatch: event.thirdPlaceMode === 'bronze_match' }),
          { naturalProgression: true },
        );
    await db.insert(matches).values(
      seeds.map((seed) => ({
        id: newId(),
        drawId,
        eventId: id,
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
        updatedAt: new Date(),
      })),
    );

    await db
      .update(events)
      .set({ status: 'drawn', bracketSize: festival ? null : result.bracketSize })
      .where(eq(events.id, id));

    // Nomor yang sudah punya tatami langsung dimasukkan ke antrean tatami
    // mengikuti urutan bagan (babak awal ke final, bye dilewati).
    if (event.tatami != null) {
      await placeEventOnTatami(db, id, event.tatami);
    }

    emitEvent(id, 'draw:update', { eventId: id, drawId, published });
    reply.code(201);
    return {
      draw,
      format: festival ? 'festival' : 'regular',
      slots: result.slots,
      matches: withDisplayMatchNumbers(seeds),
      warnings: result.warnings,
      bracketSize: result.bracketSize,
      byes: result.byes,
    };
  });

  app.post('/events/:id/draw/publish', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireEventAccess(db, request.user.sub, id);
    const draw = await latestDraw(db, id);
    if (!draw) notFound('Bagan belum dibuat.');
    const [updated] = await db
      .update(draws)
      .set({ status: 'published', publishedAt: new Date() })
      .where(eq(draws.id, draw.id))
      .returning();
    const [event] = await db.select().from(events).where(eq(events.id, id)).limit(1);
    if (event && ['draft', 'open', 'drawn'].includes(event.status)) {
      await db.update(events).set({ status: 'drawn' }).where(eq(events.id, id));
    }
    emitEvent(id, 'draw:update', { eventId: id, drawId: draw.id, published: true });
    return { draw: updated };
  });

  app.delete('/events/:id/draw', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireEventAccess(db, request.user.sub, id);
    const draw = await latestDraw(db, id);
    if (!draw) notFound('Bagan belum dibuat.');
    await db.delete(draws).where(eq(draws.id, draw.id));
    await db.delete(results).where(eq(results.eventId, id));
    await db.update(events).set({ status: 'open', bracketSize: null }).where(eq(events.id, id));
    emitEvent(id, 'draw:update', { eventId: id, reset: true });
    return { ok: true };
  });
}

export type DrawBundle = {
  slots: Array<{ position: number; entry: AthleteRef | null }>;
};
