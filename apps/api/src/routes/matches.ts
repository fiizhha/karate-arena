import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { MatchStatus, Medalist } from '@karate/core';
import {
  completeFestivalMatch,
  completeMatch,
  displayMatchNumberMap,
  FESTIVAL_MATCH_LABEL,
  isFestivalDraw,
  isTerminalStatus,
  resetFestivalDownstream,
  roundLabel,
  settleFestivalMatches,
} from '@karate/core';
import { getDb, type Db } from '../db';
import { competitions, draws, events, matches } from '../db/schema';
import {
  assertOperatorCompetitionMembership,
  requireCompetitionAccess,
  requireEventAccess,
  requireMatchAccess,
} from '../lib/access';
import { badRequest, conflict, forbidden, notFound } from '../lib/http';
import { isReferenceLayout } from '../lib/draw-layout';
import {
  getEventOrThrow,
  loadEntries,
  loadMatchRows,
  persistMatchRows,
  resetDownstream,
  settleAfterReset,
  syncResults,
  toRef,
  type EntryInfo,
  type MatchRowInfo,
} from '../lib/bracket-service';
import { assertDeviceScope, authenticateOperator } from '../lib/operator-auth';
import {
  assertMatchQueueHead,
  autoOrderTatami,
  reorderTatami,
  scheduleRows,
} from '../lib/schedule-service';
import { emitCompetition, emitEvent } from '../realtime';

const resultSchema = z.object({
  winner: z.enum(['aka', 'ao']),
  scoreA: z.number().int().min(0).max(999).optional().nullable(),
  scoreB: z.number().int().min(0).max(999).optional().nullable(),
  result: z.record(z.unknown()).optional().nullable(),
});

const reorderSchema = z.object({
  matchIds: z.array(z.string().min(1)).max(500),
});

const liveStateSchema = z.object({
  result: z.record(z.unknown()).optional().nullable(),
  scoreA: z.number().int().min(0).max(999).optional().nullable(),
  scoreB: z.number().int().min(0).max(999).optional().nullable(),
});

function assertDeviceTatami(request: FastifyRequest, matchTatami: number | null): void {
  const device = request.device;
  if (!device?.tatami) return;
  if (matchTatami == null || device.tatami !== matchTatami) {
    forbidden(
      `Perangkat ini hanya untuk Tatami ${device.tatami}. Pertandingan berada di ${
        matchTatami == null ? 'tatami yang belum ditentukan' : `Tatami ${matchTatami}`
      }.`,
    );
  }
}

function mapMatch(
  info: MatchRowInfo,
  entryMap: Map<string, EntryInfo>,
  mainRounds: number,
  matchNo: number = info.row.matchNo,
  festival = false,
) {
  const row = info.row;
  return {
    id: row.id,
    eventId: row.eventId,
    drawId: row.drawId,
    round: row.round,
    index: row.index,
    matchNo,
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
    result: row.result,
    tatami: row.tatami,
    orderNo: row.orderNo,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
  };
}

async function competitionSlug(db: Db, competitionId: string): Promise<string | null> {
  const [row] = await db
    .select({ slug: competitions.slug })
    .from(competitions)
    .where(eq(competitions.id, competitionId))
    .limit(1);
  return row?.slug ?? null;
}

async function latestDraw(
  db: Db,
  eventId: string,
): Promise<{ id: string; settings: Record<string, unknown> } | null> {
  const [draw] = await db
    .select({ id: draws.id, settings: draws.settings })
    .from(draws)
    .where(eq(draws.eventId, eventId))
    .orderBy(desc(draws.version))
    .limit(1);
  return draw ?? null;
}

async function matchBundle(db: Db, matchId: string) {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) notFound('Pertandingan tidak ditemukan.');
  const event = await getEventOrThrow(db, match.eventId);
  const [draw] = await db
    .select({ settings: draws.settings })
    .from(draws)
    .where(eq(draws.id, match.drawId))
    .limit(1);
  const entryMap = await loadEntries(db, match.eventId);
  const rows = await loadMatchRows(db, match.drawId, entryMap);
  const mainRounds = Math.max(...rows.filter((info) => !info.row.isBronze).map((info) => info.row.round), 0) + 1;
  const info = rows.find((row) => row.id === matchId);
  if (!info) notFound('Pertandingan tidak ditemukan.');
  const naturalProgression = isReferenceLayout(draw?.settings);
  const festival = isFestivalDraw(draw?.settings);
  return { match, event, entryMap, rows, info, mainRounds, naturalProgression, festival };
}

export async function matchRoutes(app: FastifyInstance): Promise<void> {
  app.get('/events/:id/matches', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireEventAccess(db, request.user.sub, id);
    const event = await getEventOrThrow(db, id);
    const draw = await latestDraw(db, id);
    if (!draw) return { event, matches: [], format: 'regular' };
    const festival = isFestivalDraw(draw.settings);
    const entryMap = await loadEntries(db, id);
    const rows = await loadMatchRows(db, draw.id, entryMap);
    const mainRounds = Math.max(...rows.filter((info) => !info.row.isBronze).map((info) => info.row.round), 0) + 1;
    const displayNumbers = displayMatchNumberMap(rows.map((info) => info.row));
    return {
      event,
      format: festival ? 'festival' : 'regular',
      matches: rows.map((info) =>
        mapMatch(
          info,
          entryMap,
          mainRounds,
          displayNumbers.get(info.row.matchNo) ?? info.row.matchNo,
          festival,
        ),
      ),
    };
  });

  app.get('/matches/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireMatchAccess(db, request.user.sub, id);
    const bundle = await matchBundle(db, id);
    const displayNumbers = displayMatchNumberMap(bundle.rows.map((info) => info.row));
    return {
      event: bundle.event,
      match: mapMatch(
        bundle.info,
        bundle.entryMap,
        bundle.mainRounds,
        displayNumbers.get(bundle.info.row.matchNo) ?? bundle.info.row.matchNo,
        bundle.festival,
      ),
    };
  });

  app.post('/matches/:id/start', { preHandler: authenticateOperator }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    const bundle = await matchBundle(db, id);
    if (!assertDeviceScope(request, bundle.event.competitionId)) {
      forbidden('Perangkat tidak terdaftar pada kompetisi ini.');
    }
    await assertOperatorCompetitionMembership(db, request, bundle.event.competitionId, 'Pertandingan tidak ditemukan.');
    const row = bundle.info.row;
    if (isTerminalStatus(row.status as MatchStatus)) {
      conflict('Pertandingan sudah selesai. Reset terlebih dahulu untuk mengulang.');
    }
    if (!row.entryAId || !row.entryBId) {
      badRequest('Pertandingan belum memiliki dua peserta.');
    }
    assertDeviceTatami(request, row.tatami);
    await assertMatchQueueHead(db, row, bundle.event);
    await db
      .update(matches)
      .set({ status: 'live', startedAt: row.startedAt ?? new Date(), updatedAt: new Date() })
      .where(eq(matches.id, id));
    if (bundle.event.status === 'drawn') {
      await db.update(events).set({ status: 'running' }).where(eq(events.id, bundle.event.id));
    }
    emitEvent(bundle.event.id, 'match:update', {
      eventId: bundle.event.id,
      matchId: id,
      status: 'live',
    });
    const slug = await competitionSlug(db, bundle.event.competitionId);
    if (slug) {
      emitCompetition(slug, 'match:update', {
        eventId: bundle.event.id,
        matchId: id,
        status: 'live',
      });
    }
    return { ok: true, matchId: id };
  });

  app.post('/matches/:id/result', { preHandler: authenticateOperator }, async (request) => {
    const { id } = request.params as { id: string };
    const body = resultSchema.parse(request.body);
    const db = await getDb();
    const bundle = await matchBundle(db, id);
    if (!assertDeviceScope(request, bundle.event.competitionId)) {
      badRequest('Perangkat tidak terdaftar pada kompetisi ini.');
    }
    await assertOperatorCompetitionMembership(db, request, bundle.event.competitionId, 'Pertandingan tidak ditemukan.');
    const row = bundle.info.row;
    if (!row.entryAId || !row.entryBId) {
      badRequest('Pertandingan belum memiliki dua peserta.');
    }
    const winnerEntryId = body.winner === 'aka' ? row.entryAId : row.entryBId;
    if (isTerminalStatus(row.status as MatchStatus)) {
      if (row.winnerEntryId === winnerEntryId) {
        return { ok: true, matchId: id, alreadyCompleted: true };
      }
      conflict('Hasil pertandingan sudah tercatat. Reset pertandingan untuk mengubahnya.');
    }

    assertDeviceTatami(request, row.tatami);
    await assertMatchQueueHead(db, row, bundle.event);

    const seeds = bundle.rows.map((info) => info.seed);
    let nextSeeds;
    try {
      nextSeeds = bundle.festival
        ? completeFestivalMatch(
            seeds,
            row.matchNo,
            winnerEntryId,
            body.scoreA ?? null,
            body.scoreB ?? null,
          )
        : completeMatch(
            seeds,
            row.matchNo,
            winnerEntryId,
            body.scoreA ?? null,
            body.scoreB ?? null,
            { naturalProgression: bundle.naturalProgression },
          );
    } catch (error) {
      badRequest(error instanceof Error ? error.message : 'Gagal menyimpan hasil.');
    }
    await persistMatchRows(db, bundle.rows, nextSeeds);
    await db
      .update(matches)
      .set({
        result: body.result ?? null,
        completedAt: row.completedAt ?? new Date(),
        updatedAt: new Date(),
      })
      .where(eq(matches.id, id));

    const synced = await syncResults(db, bundle.event.id);
    const slug = await competitionSlug(db, bundle.event.competitionId);
    emitEvent(bundle.event.id, 'match:update', {
      eventId: bundle.event.id,
      matchId: id,
      status: 'completed',
      winnerEntryId,
    });
    emitEvent(bundle.event.id, 'results:update', { eventId: bundle.event.id });
    if (slug) {
      emitCompetition(slug, 'match:update', {
        eventId: bundle.event.id,
        matchId: id,
        status: 'completed',
        winnerEntryId,
      });
      emitCompetition(slug, 'results:update', { eventId: bundle.event.id });
    }

    return {
      ok: true,
      matchId: id,
      medalists: synced.medalists as Medalist[],
      eventCompleted: synced.completed,
    };
  });

  app.post('/matches/:id/state', { preHandler: authenticateOperator }, async (request) => {
    const { id } = request.params as { id: string };
    const body = liveStateSchema.parse(request.body);
    const db = await getDb();
    const [row] = await db.select().from(matches).where(eq(matches.id, id)).limit(1);
    if (!row) notFound('Pertandingan tidak ditemukan.');
    const [bundle] = await db
      .select({ event: events, slug: competitions.slug })
      .from(events)
      .innerJoin(competitions, eq(events.competitionId, competitions.id))
      .where(eq(events.id, row.eventId))
      .limit(1);
    const event = bundle?.event;
    if (!event) notFound('Nomor pertandingan tidak ditemukan.');
    if (!assertDeviceScope(request, event.competitionId)) {
      badRequest('Perangkat tidak terdaftar pada kompetisi ini.');
    }
    await assertOperatorCompetitionMembership(db, request, event.competitionId, 'Pertandingan tidak ditemukan.');
    if (isTerminalStatus(row.status as MatchStatus)) {
      return { ok: true, ignored: true };
    }
    assertDeviceTatami(request, row.tatami);
    if (row.status !== 'live' && row.entryAId && row.entryBId) {
      await assertMatchQueueHead(db, row, event);
    }
    await db
      .update(matches)
      .set({
        result: body.result ?? row.result,
        scoreA: body.scoreA ?? row.scoreA,
        scoreB: body.scoreB ?? row.scoreB,
        status: row.status === 'pending' && row.entryAId && row.entryBId ? 'live' : row.status,
        startedAt: row.startedAt ?? new Date(),
        updatedAt: new Date(),
      })
      .where(eq(matches.id, id));
    const statePayload = {
      eventId: row.eventId,
      matchId: id,
      result: body.result ?? row.result,
      scoreA: body.scoreA ?? row.scoreA,
      scoreB: body.scoreB ?? row.scoreB,
      at: new Date().toISOString(),
    };
    emitEvent(row.eventId, 'match:state', statePayload);
    if (bundle?.slug) emitCompetition(bundle.slug, 'match:state', statePayload);
    return { ok: true };
  });

  /**
   * Operator escape hatch for a match that was started by mistake. Unlike
   * /reset (admin-only, keeps the bracket consistent after a saved result),
   * this only clears the in-progress/live state and returns the match to the
   * queue. Saved results must still be reset by an admin from the web app.
   */
  app.post('/matches/:id/cancel', { preHandler: authenticateOperator }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    const bundle = await matchBundle(db, id);
    if (!assertDeviceScope(request, bundle.event.competitionId)) {
      forbidden('Perangkat tidak terdaftar pada kompetisi ini.');
    }
    await assertOperatorCompetitionMembership(db, request, bundle.event.competitionId, 'Pertandingan tidak ditemukan.');
    const row = bundle.info.row;
    if (isTerminalStatus(row.status as MatchStatus)) {
      conflict('Pertandingan sudah selesai. Minta admin mereset hasilnya.');
    }
    assertDeviceTatami(request, row.tatami);
    const nextStatus = row.entryAId && row.entryBId ? 'ready' : 'pending';
    await db
      .update(matches)
      .set({
        status: nextStatus,
        startedAt: null,
        scoreA: null,
        scoreB: null,
        result: null,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, id));
    emitEvent(bundle.event.id, 'match:update', {
      eventId: bundle.event.id,
      matchId: id,
      status: 'reset',
    });
    const slug = await competitionSlug(db, bundle.event.competitionId);
    if (slug) {
      emitCompetition(slug, 'match:update', {
        eventId: bundle.event.id,
        matchId: id,
        status: 'reset',
      });
    }
    return { ok: true, matchId: id, status: nextStatus };
  });

  app.post('/matches/:id/reset', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireMatchAccess(db, request.user.sub, id);
    const bundle = await matchBundle(db, id);
    const seeds = bundle.rows.map((info) => info.seed);
    const target = seeds.find((seed) => seed.matchNo === bundle.info.row.matchNo);
    if (!target) notFound('Pertandingan tidak ditemukan.');
    let settled;
    if (bundle.festival) {
      resetFestivalDownstream(seeds, target);
      settled = settleFestivalMatches(seeds);
    } else {
      resetDownstream(seeds, target);
      settled = settleAfterReset(seeds, { naturalProgression: bundle.naturalProgression });
    }
    await persistMatchRows(db, bundle.rows, settled);
    await db
      .update(matches)
      .set({ result: null, completedAt: null, startedAt: null, updatedAt: new Date() })
      .where(eq(matches.id, id));
    const synced = await syncResults(db, bundle.event.id);
    emitEvent(bundle.event.id, 'match:update', { eventId: bundle.event.id, matchId: id, status: 'reset' });
    emitEvent(bundle.event.id, 'results:update', { eventId: bundle.event.id });
    const slug = await competitionSlug(db, bundle.event.competitionId);
    if (slug) {
      emitCompetition(slug, 'match:update', {
        eventId: bundle.event.id,
        matchId: id,
        status: 'reset',
      });
      emitCompetition(slug, 'results:update', { eventId: bundle.event.id });
    }
    return { ok: true, completed: synced.completed };
  });

  app.get('/competitions/:id/schedule', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id);
    const [competition] = await db
      .select({ id: competitions.id, name: competitions.name })
      .from(competitions)
      .where(eq(competitions.id, id))
      .limit(1);
    if (!competition) notFound('Kompetisi tidak ditemukan.');
    const rows = await scheduleRows(db, id);
    return { competition, matches: rows };
  });

  app.put(
    '/competitions/:id/schedule/:tatami',
    { preHandler: app.authenticate },
    async (request) => {
      const { id, tatami } = request.params as { id: string; tatami: string };
      const body = reorderSchema.parse(request.body);
      const number = Number.parseInt(tatami, 10);
      if (!Number.isInteger(number) || number < 1 || number > 20) {
        badRequest('Nomor tatami tidak valid.');
      }
      const db = await getDb();
      await requireCompetitionAccess(db, request.user.sub, id);
      const [competition] = await db
        .select({ id: competitions.id, slug: competitions.slug })
        .from(competitions)
        .where(eq(competitions.id, id))
        .limit(1);
      if (!competition) notFound('Kompetisi tidak ditemukan.');
      const count = await reorderTatami(db, id, number, body.matchIds);
      emitCompetition(competition.slug, 'schedule:update', {
        competitionId: id,
        tatami: number,
      });
      return { ok: true, count, tatami: number };
    },
  );

  app.post(
    '/competitions/:id/schedule/:tatami/auto',
    { preHandler: app.authenticate },
    async (request) => {
      const { id, tatami } = request.params as { id: string; tatami: string };
      const number = Number.parseInt(tatami, 10);
      if (!Number.isInteger(number) || number < 1 || number > 20) {
        badRequest('Nomor tatami tidak valid.');
      }
      const db = await getDb();
      await requireCompetitionAccess(db, request.user.sub, id);
      const [competition] = await db
        .select({ id: competitions.id, slug: competitions.slug })
        .from(competitions)
        .where(eq(competitions.id, id))
        .limit(1);
      if (!competition) notFound('Kompetisi tidak ditemukan.');
      const count = await autoOrderTatami(db, id, number);
      emitCompetition(competition.slug, 'schedule:update', {
        competitionId: id,
        tatami: number,
      });
      return { ok: true, count, tatami: number };
    },
  );
}
