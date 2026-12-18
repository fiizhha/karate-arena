import { and, asc, eq, lt, ne, notInArray } from 'drizzle-orm';
import { displayMatchNumberMap, type MatchStatus } from '@karate/core';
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

interface QueueMatch {
  id: string;
  round: number;
  index: number;
  isBronze: boolean;
  status: string;
}

/**
 * A match in round r+1 is fed by one match in round r: index / 2. Walkovers can
 * skip a round entirely, so check the whole feeder range instead of only the
 * direct parent.
 */
function isFedBy(feeder: QueueMatch, match: QueueMatch): boolean {
  if (match.round <= feeder.round) return false;
  const span = 2 ** (match.round - feeder.round);
  const start = match.index * span;
  return feeder.index >= start && feeder.index < start + span;
}

/**
 * Order a single event's matches so an athlete who just won does not step back
 * onto the tatami immediately when another match at the same round can run
 * first. The final is left as the last match; there is no alternative there.
 * Match numbers and bracket positions are not changed, only the queue order.
 */
export function orderMatchesForQueue<T extends QueueMatch>(rows: T[]): T[] {
  const main = rows
    .filter((row) => !row.isBronze)
    .sort((a, b) => a.round - b.round || a.index - b.index);
  const bronze = rows
    .filter((row) => row.isBronze)
    .sort((a, b) => a.round - b.round || a.index - b.index);
  if (main.length === 0) return [...bronze];

  const finalRound = Math.max(...main.map((row) => row.round));
  const byRound = new Map<number, T[]>();
  for (const row of main) {
    const list = byRound.get(row.round);
    if (list) list.push(row);
    else byRound.set(row.round, [row]);
  }

  const ordered: T[] = [];
  let previous: T | null = null;
  for (let round = 0; round <= finalRound; round += 1) {
    const list = (byRound.get(round) ?? []).sort((a, b) => a.index - b.index);
    if (list.length === 0) continue;
    const feeder = previous;
    if (feeder && round > 0 && round < finalRound && list.length > 1) {
      if (isFedBy(feeder, list[0])) {
        const alternative = list.findIndex((match) => !isFedBy(feeder, match));
        if (alternative > 0) {
          const [next] = list.splice(alternative, 1);
          list.unshift(next);
        }
      }
    }
    ordered.push(...list);
    previous = list[list.length - 1] ?? previous;
  }

  ordered.push(...bronze);
  return ordered;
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
  const queue = orderMatchesForQueue(
    eventMatches.filter((match) => isSchedulableMatchStatus(match.status)),
  );
  const orderById = new Map(queue.map((match, index) => [match.id, start + index + 1]));
  for (const match of eventMatches) {
    const orderNo = orderById.get(match.id) ?? null;
    await db
      .update(matches)
      .set({ tatami, orderNo, updatedAt: new Date() })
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
      eventId: matches.eventId,
      round: matches.round,
      index: matches.index,
      isBronze: matches.isBronze,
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

  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = groups.get(row.eventId);
    if (group) group.push(row);
    else groups.set(row.eventId, [row]);
  }
  const ordered = [...groups.values()].flatMap((group) => orderMatchesForQueue(group));

  for (let index = 0; index < ordered.length; index += 1) {
    await db
      .update(matches)
      .set({ orderNo: index + 1, updatedAt: new Date() })
      .where(eq(matches.id, ordered[index].id));
  }
  return ordered.length;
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
      drawId: matches.drawId,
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
    const displayNo = await displayMatchNoForDraw(db, previous.drawId, previous.matchNo);
    throw new ApiError(
      409,
      `Selesaikan M${displayNo} (${previous.eventName}) terlebih dahulu. Pertandingan harus mengikuti urutan Tatami ${match.tatami}.`,
      'match_out_of_order',
    );
  }

  const [otherLive] = await db
    .select({ drawId: matches.drawId, matchNo: matches.matchNo })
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
    const displayNo = await displayMatchNoForDraw(db, otherLive.drawId, otherLive.matchNo);
    conflict(`Tatami ${match.tatami} masih dipakai M${displayNo}. Selesaikan pertandingan tersebut dulu.`);
  }
}

async function displayMatchNoForDraw(db: Db, drawId: string, storedMatchNo: number): Promise<number> {
  const rows = await db
    .select({
      matchNo: matches.matchNo,
      round: matches.round,
      index: matches.index,
      isBronze: matches.isBronze,
      status: matches.status,
    })
    .from(matches)
    .where(eq(matches.drawId, drawId));
  return displayMatchNumberMap(rows).get(storedMatchNo) ?? storedMatchNo;
}

/** Ringkasan antrean untuk endpoint jadwal. */
export async function scheduleRows(db: Db, competitionId: string) {
  const rows = await db
    .select({
      matchId: matches.id,
      drawId: matches.drawId,
      eventId: matches.eventId,
      eventName: events.name,
      discipline: events.discipline,
      round: matches.round,
      matchNo: matches.matchNo,
      index: matches.index,
      isBronze: matches.isBronze,
      status: matches.status,
      tatami: matches.tatami,
      orderNo: matches.orderNo,
      startedAt: matches.startedAt,
      completedAt: matches.completedAt,
    })
    .from(matches)
    .innerJoin(events, eq(matches.eventId, events.id))
    .where(eq(events.competitionId, competitionId))
    .orderBy(asc(matches.tatami), asc(matches.orderNo), asc(matches.matchNo));

  const matchesByDraw = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = matchesByDraw.get(row.drawId);
    if (list) list.push(row);
    else matchesByDraw.set(row.drawId, [row]);
  }
  const numbersByDraw = new Map<string, Map<number, number>>();
  for (const [drawId, list] of matchesByDraw) {
    numbersByDraw.set(drawId, displayMatchNumberMap(list));
  }

  return rows
    .filter(
      (row) =>
        !SKIPPED_STATUSES.includes(row.status as MatchStatus) &&
        row.orderNo != null &&
        row.tatami != null,
    )
    .map(({ drawId, index: _index, ...row }) => ({
      ...row,
      matchNo: numbersByDraw.get(drawId)?.get(row.matchNo) ?? row.matchNo,
    }));
}
