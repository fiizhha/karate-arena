import { asc, desc, eq } from 'drizzle-orm';
import type {
  AthleteRef,
  BracketMatchSeed,
  MatchStatus,
  Medalist,
  SettleOptions,
  ThirdPlaceMode,
} from '@karate/core';
import {
  festivalMedalistsFor,
  isFestivalDraw,
  isTerminalStatus,
  medalistsFor,
  settleMatches,
} from '@karate/core';
import type { Db } from '../db';
import {
  athletes,
  contingents,
  draws,
  entries,
  events,
  matches,
  results,
} from '../db/schema';
import { newId } from './ids';
import { notFound } from './http';

export interface EntryInfo {
  entryId: string;
  athleteId: string;
  name: string;
  contingent: string;
  contingentId: string | null;
  seed: number | null;
}

export async function loadEntries(db: Db, eventId: string): Promise<Map<string, EntryInfo>> {
  const rows = await db
    .select({
      entryId: entries.id,
      athleteId: athletes.id,
      name: athletes.name,
      contingent: contingents.name,
      contingentId: contingents.id,
      seed: entries.seed,
    })
    .from(entries)
    .innerJoin(athletes, eq(entries.athleteId, athletes.id))
    .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
    .where(eq(entries.eventId, eventId))
    .orderBy(asc(entries.createdAt), asc(entries.id));

  const map = new Map<string, EntryInfo>();
  for (const row of rows) {
    map.set(row.entryId, {
      entryId: row.entryId,
      athleteId: row.athleteId,
      name: row.name,
      contingent: row.contingent ?? 'Tanpa Kontingen',
      contingentId: row.contingentId,
      seed: row.seed,
    });
  }
  return map;
}

export function toRef(info: EntryInfo | undefined): AthleteRef | null {
  if (!info) return null;
  return {
    entryId: info.entryId,
    athleteId: info.athleteId,
    name: info.name,
    contingent: info.contingent,
    contingentId: info.contingentId,
    seed: info.seed,
  };
}

export interface MatchRowInfo {
  id: string;
  row: typeof matches.$inferSelect;
  seed: BracketMatchSeed;
}

export async function loadMatchRows(
  db: Db,
  drawId: string,
  entryMap: Map<string, EntryInfo>,
): Promise<MatchRowInfo[]> {
  const rows = await db
    .select()
    .from(matches)
    .where(eq(matches.drawId, drawId))
    .orderBy(matches.round, matches.index);

  return rows.map((row) => ({
    id: row.id,
    row,
    seed: {
      round: row.round,
      index: row.index,
      matchNo: row.matchNo,
      isBronze: row.isBronze,
      a: row.entryAId ? toRef(entryMap.get(row.entryAId)) : null,
      b: row.entryBId ? toRef(entryMap.get(row.entryBId)) : null,
      winner: row.winnerEntryId ? toRef(entryMap.get(row.winnerEntryId)) : null,
      loser: row.loserEntryId ? toRef(entryMap.get(row.loserEntryId)) : null,
      status: row.status as MatchStatus,
      scoreA: row.scoreA,
      scoreB: row.scoreB,
    },
  }));
}

export async function persistMatchRows(
  db: Db,
  rows: MatchRowInfo[],
  seeds: BracketMatchSeed[],
  options: { touchCompletedAt?: boolean } = {},
): Promise<void> {
  const byNo = new Map(seeds.map((seed) => [seed.matchNo, seed]));
  for (const info of rows) {
    const seed = byNo.get(info.row.matchNo);
    if (!seed) continue;
    const nextStatus = seed.status;
    const wasTerminal = isTerminalStatus(info.row.status as MatchStatus);
    const wasActive = wasTerminal || info.row.status === 'live';
    const isTerminal = isTerminalStatus(nextStatus);
    const leavingActive = wasActive && !isTerminal;
    await db
      .update(matches)
      .set({
        entryAId: seed.a?.entryId ?? null,
        entryBId: seed.b?.entryId ?? null,
        winnerEntryId: seed.winner?.entryId ?? null,
        loserEntryId: seed.loser?.entryId ?? null,
        scoreA: seed.scoreA ?? null,
        scoreB: seed.scoreB ?? null,
        status: nextStatus,
        updatedAt: new Date(),
        ...(leavingActive ? { completedAt: null, startedAt: null, result: null } : {}),
        ...(isTerminal && !wasTerminal && options.touchCompletedAt !== false
          ? { completedAt: new Date() }
          : {}),
        ...(isTerminal && !wasTerminal ? { startedAt: info.row.startedAt ?? new Date() } : {}),
      })
      .where(eq(matches.id, info.id));
  }
}

export async function getEventOrThrow(db: Db, eventId: string): Promise<typeof events.$inferSelect> {
  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  if (!event) notFound('Nomor pertandingan tidak ditemukan.');
  return event;
}

export async function syncResults(
  db: Db,
  eventId: string,
): Promise<{ medalists: Medalist[]; completed: boolean }> {
  const event = await getEventOrThrow(db, eventId);
  const entryMap = await loadEntries(db, eventId);
  const [draw] = await db
    .select({ id: draws.id, settings: draws.settings })
    .from(draws)
    .where(eq(draws.eventId, eventId))
    .orderBy(desc(draws.version))
    .limit(1);
  if (!draw) return { medalists: [], completed: false };

  const rows = await loadMatchRows(db, draw.id, entryMap);
  const seeds = rows.map((info) => info.seed);
  const main = seeds.filter((seed) => !seed.isBronze);
  if (main.length === 0) return { medalists: [], completed: false };
  const festival = isFestivalDraw(draw.settings);
  let completed: boolean;
  let medalists: Medalist[];
  if (festival) {
    completed = main.every((seed) => seed.status === 'completed');
    medalists = completed ? festivalMedalistsFor(seeds) : [];
  } else {
    const finalRound = Math.max(...main.map((seed) => seed.round));
    const final = main.find((seed) => seed.round === finalRound && seed.index === 0);
    completed = Boolean(final && isTerminalStatus(final.status) && final.winner);
    medalists = medalistsFor(seeds, event.thirdPlaceMode as ThirdPlaceMode);
  }
  await db.delete(results).where(eq(results.eventId, eventId));
  if (completed && medalists.length > 0) {
    await db.insert(results).values(
      medalists.map((medalist) => ({
        id: newId(),
        eventId,
        entryId: medalist.entry.entryId,
        rank: medalist.rank,
        medal: medalist.medal,
      })),
    );
  }

  let nextStatus = event.status;
  if (completed) nextStatus = 'completed';
  else if (event.status === 'completed' || event.status === 'drawn') nextStatus = 'running';
  if (nextStatus !== event.status) {
    await db.update(events).set({ status: nextStatus }).where(eq(events.id, eventId));
  }

  return { medalists, completed };
}

export function resetDownstream(seeds: BracketMatchSeed[], target: BracketMatchSeed): void {
  if (target.isBronze) {
    target.winner = null;
    target.loser = null;
    target.scoreA = null;
    target.scoreB = null;
    target.status = target.a && target.b ? 'ready' : 'pending';
    return;
  }
  for (const seed of seeds) {
    if (seed.isBronze) continue;
    if (seed.round > target.round) {
      seed.a = null;
      seed.b = null;
      seed.winner = null;
      seed.loser = null;
      seed.scoreA = null;
      seed.scoreB = null;
      seed.status = 'pending';
    }
  }
  target.winner = null;
  target.loser = null;
  target.scoreA = null;
  target.scoreB = null;
  target.status = target.a && target.b ? 'ready' : target.a || target.b ? 'walkover' : 'empty';
  if (target.status === 'walkover') {
    target.winner = target.a ?? target.b;
  }
}

export function settleAfterReset(
  seeds: BracketMatchSeed[],
  options: SettleOptions = {},
): BracketMatchSeed[] {
  return settleMatches(seeds, options);
}

export async function findEventResults(db: Db, eventId: string) {
  const rows = await db
    .select({
      rank: results.rank,
      medal: results.medal,
      entryId: results.entryId,
      athleteId: athletes.id,
      name: athletes.name,
      contingent: contingents.name,
    })
    .from(results)
    .innerJoin(entries, eq(results.entryId, entries.id))
    .innerJoin(athletes, eq(entries.athleteId, athletes.id))
    .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
    .where(eq(results.eventId, eventId))
    .orderBy(results.rank, athletes.name);
  return rows;
}


