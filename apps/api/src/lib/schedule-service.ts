import { and, asc, eq, lt, ne, notInArray, sql } from 'drizzle-orm';
import type { MatchStatus } from '@karate/core';
import type { Db } from '../db';
import { events, matches } from '../db/schema';
import { ApiError, badRequest, conflict, notFound } from './http';

const SKIPPED_STATUSES: MatchStatus[] = ['walkover', 'empty'];
const TERMINAL_STATUSES: MatchStatus[] = ['completed', 'walkover', 'empty'];

export function isTerminalMatchStatus(status: string): boolean {
  return TERMINAL_STATUSES.includes(status as MatchStatus);
}

export function isSchedulableMatchStatus(status: string): boolean {
  return !SKIPPED_STATUSES.includes(status as MatchStatus);
}

async function competitionOrderStart(
  db: Db,
  competitionId: string,
  tatami: number,
  excludeEventId: string,
): Promise<number> {
  const rows = await db
    .select({ orderNo: matches.orderNo })
    .from(matches)
    .innerJoin(events, eq(matches.eventId, events.id))
    .where(
      and(
        eq(events.competitionId, competitionId),
        eq(matches.tatami, tatami),
        ne(matches.eventId, excludeEventId),
      ),
    );
  return rows.reduce((max, row) => Math.max(max, row.orderNo ?? 0), 0);
}

/**
 * Tempatkan seluruh pertandingan milik satu nomor ke antrean tatami.
 * Match bye tetap menyimpan tatami agar tampil di bagan, tetapi tidak diberi
 * nomor urut sehingga tidak pernah muncul sebagai giliran bertanding.
 */
export async function placeEventOnTatami(
  db: Db,
  eventId: string,
  tatami: number | null,
): Promise<void> {
  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  if (!event) notFound('Nomor pertandingan tidak ditemukan.');

  const eventMatches = await db
    .select()
    .from(matches)
    .where(eq(matches.eventId, eventId))
    .orderBy(asc(matches.matchNo));

  if (eventMatches.some((match) => match.status === 'live')) {
    conflict('Tatami tidak bisa dipindah saat masih ada pertandingan berjalan pada nomor ini.');
  }

  if (tatami == null) {
    await db
      .update(matches)
      .set({ tatami: null, orderNo: null, updatedAt: new Date() })
      .where(eq(matches.eventId, eventId));
    await db.update(events).set({ tatami: null }).where(eq(events.id, eventId));
    return;
  }

  const start = await competitionOrderStart(db, event.competitionId, tatami, eventId);
  let order = start;
  for (const match of eventMatches) {
    if (!isSchedulableMatchStatus(match.status)) {
      await db
        .update(matches)
        .set({ tatami, orderNo: null, updatedAt: new Date() })
        .where(eq(matches.id, match.id));
      continue;
    }
    order += 1;
    await db
      .update(matches)
      .set({ tatami, orderNo: order, updatedAt: new Date() })
      .where(eq(matches.id, match.id));
  }
  await db.update(events).set({ tatami }).where(eq(events.id, eventId));
}

/** Susun ulang satu tatami: urut nomor (sortOrder), lalu urutan bagan. */
export async function autoOrderTatami(
  db: Db,
  competitionId: string,
  tatami: number,
): Promise<number> {
  const [live] = await db
    .select({ id: matches.id })
    .from(matches)
    .innerJoin(events, eq(matches.eventId, events.id))
    .where(
      and(
        eq(events.competitionId, competitionId),
        eq(matches.tatami, tatami),
        eq(matches.status, 'live'),
      ),
    )
    .limit(1);
  if (live) {
    conflict(`Tatami ${tatami} masih memiliki pertandingan berjalan. Selesaikan dulu sebelum mengatur ulang.`);
  }

  const rows = await db
    .select({
      id: matches.id,
      status: matches.status,
    })
    .from(matches)
    .innerJoin(events, eq(matches.eventId, events.id))
    .where(
      and(
        eq(events.competitionId, competitionId),
        eq(matches.tatami, tatami),
        notInArray(matches.status, SKIPPED_STATUSES),
      ),
    )
    .orderBy(
      asc(events.sortOrder),
      asc(events.createdAt),
      asc(matches.matchNo),
    );

  for (let index = 0; index < rows.length; index += 1) {
    await db
      .update(matches)
      .set({ orderNo: index + 1, updatedAt: new Date() })
      .where(eq(matches.id, rows[index].id));
  }
  return rows.length;
}

/** Simpan urutan manual hasil geser operator/admin untuk satu tatami. */
export async function reorderTatami(
  db: Db,
  competitionId: string,
  tatami: number,
  matchIds: string[],
): Promise<number> {
  const [live] = await db
    .select({ id: matches.id })
    .from(matches)
    .innerJoin(events, eq(matches.eventId, events.id))
    .where(
      and(
        eq(events.competitionId, competitionId),
        eq(matches.tatami, tatami),
        eq(matches.status, 'live'),
      ),
    )
    .limit(1);
  if (live) {
    conflict(`Tatami ${tatami} masih memiliki pertandingan berjalan. Selesaikan dulu sebelum mengubah urutan.`);
  }

  const rows = await db
    .select({
      id: matches.id,
      eventId: matches.eventId,
      round: matches.round,
      matchNo: matches.matchNo,
      status: matches.status,
    })
    .from(matches)
    .innerJoin(events, eq(matches.eventId, events.id))
    .where(
      and(
        eq(events.competitionId, competitionId),
        eq(matches.tatami, tatami),
        notInArray(matches.status, SKIPPED_STATUSES),
      ),
    );

  const current = new Set(rows.map((row) => row.id));
  if (matchIds.length !== current.size || new Set(matchIds).size !== matchIds.length) {
    badRequest('Daftar pertandingan tidak sesuai dengan isi antrean tatami ini.');
  }
  for (const id of matchIds) {
    if (!current.has(id)) {
      badRequest('Ada pertandingan yang bukan bagian dari tatami ini.');
    }
  }

  const rowById = new Map(rows.map((row) => [row.id, row]));
  const lastRoundByEvent = new Map<string, number>();
  for (const id of matchIds) {
    const row = rowById.get(id);
    if (!row) continue;
    const previousRound = lastRoundByEvent.get(row.eventId);
    if (previousRound != null && row.round < previousRound) {
      badRequest(
        'Urutan babak tidak boleh dibalik. Pertandingan babak berikutnya harus tetap setelah babak sebelumnya.',
      );
    }
    lastRoundByEvent.set(row.eventId, row.round);
  }

  for (let index = 0; index < matchIds.length; index += 1) {
    await db
      .update(matches)
      .set({ orderNo: index + 1, updatedAt: new Date() })
      .where(eq(matches.id, matchIds[index]));
  }
  return matchIds.length;
}

/**
 * Pastikan pertandingan adalah giliran pertama yang belum selesai pada
 * tataminya. Dipakai oleh start/state/result agar papan skor tidak bisa
 * melompati antrean.
 */
export async function assertMatchQueueHead(
  db: Db,
  match: typeof matches.$inferSelect,
  event: typeof events.$inferSelect,
): Promise<void> {
  if (!isSchedulableMatchStatus(match.status)) {
    throw new ApiError(409, 'Pertandingan bye tidak perlu dijalankan.', 'match_not_scheduled');
  }
  if (event.tatami == null || match.tatami == null || event.tatami !== match.tatami) {
    throw new ApiError(
      409,
      'Nomor pertandingan ini belum ditempatkan pada tatami. Atur dari halaman Jadwal kompetisi.',
      'match_not_scheduled',
    );
  }
  if (match.orderNo == null) {
    throw new ApiError(
      409,
      'Pertandingan ini belum masuk antrean tatami. Atur urutan dari halaman Jadwal kompetisi.',
      'match_not_scheduled',
    );
  }

  const [previous] = await db
    .select({
      id: matches.id,
      matchNo: matches.matchNo,
      status: matches.status,
      eventName: events.name,
    })
    .from(matches)
    .innerJoin(events, eq(matches.eventId, events.id))
    .where(
      and(
        eq(events.competitionId, event.competitionId),
        eq(matches.tatami, match.tatami),
        lt(matches.orderNo, match.orderNo),
        notInArray(matches.status, TERMINAL_STATUSES),
      ),
    )
    .orderBy(asc(matches.orderNo))
    .limit(1);
  if (previous) {
    throw new ApiError(
      409,
      `Selesaikan M${previous.matchNo} (${previous.eventName}) terlebih dahulu. Pertandingan harus mengikuti urutan Tatami ${match.tatami}.`,
      'match_out_of_order',
    );
  }

  const [otherLive] = await db
    .select({ matchNo: matches.matchNo })
    .from(matches)
    .innerJoin(events, eq(matches.eventId, events.id))
    .where(
      and(
        eq(events.competitionId, event.competitionId),
        eq(matches.tatami, match.tatami),
        eq(matches.status, 'live'),
        ne(matches.id, match.id),
      ),
    )
    .limit(1);
  if (otherLive) {
    conflict(`Tatami ${match.tatami} masih dipakai M${otherLive.matchNo}. Selesaikan pertandingan tersebut dulu.`);
  }
}

/** Ringkasan antrean untuk endpoint jadwal. */
export async function scheduleRows(db: Db, competitionId: string) {
  return db
    .select({
      matchId: matches.id,
      eventId: matches.eventId,
      eventName: events.name,
      discipline: events.discipline,
      round: matches.round,
      matchNo: matches.matchNo,
      isBronze: matches.isBronze,
      status: matches.status,
      tatami: matches.tatami,
      orderNo: matches.orderNo,
      startedAt: matches.startedAt,
      completedAt: matches.completedAt,
    })
    .from(matches)
    .innerJoin(events, eq(matches.eventId, events.id))
    .where(
      and(
        eq(events.competitionId, competitionId),
        notInArray(matches.status, SKIPPED_STATUSES),
        sql`${matches.orderNo} IS NOT NULL`,
        sql`${matches.tatami} IS NOT NULL`,
      ),
    )
    .orderBy(asc(matches.tatami), asc(matches.orderNo), asc(matches.matchNo));
}
