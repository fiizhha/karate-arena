import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { AthleteRef, MatchStatus } from '@karate/core';
import {
  displayMatchNumberMap,
  FESTIVAL_MATCH_LABEL,
  isFestivalDraw,
  roundLabel,
} from '@karate/core';
import { getDb, type Db } from '../db';
import {
  athletes,
  competitions,
  contingents,
  draws,
  drawSlots,
  entries,
  events,
  matches,
  results,
} from '../db/schema';
import { notFound } from '../lib/http';

async function publicCompetition(db: Db, slug: string) {
  const [competition] = await db
    .select()
    .from(competitions)
    .where(eq(competitions.slug, slug))
    .limit(1);
  if (!competition) notFound('Kompetisi tidak ditemukan.');
  return competition;
}

async function entryRefMap(db: Db, competitionId: string): Promise<Map<string, AthleteRef>> {
  const rows = await db
    .select({
      entryId: entries.id,
      athleteId: athletes.id,
      name: athletes.name,
      contingent: contingents.name,
      contingentId: contingents.id,
    })
    .from(entries)
    .innerJoin(athletes, eq(entries.athleteId, athletes.id))
    .innerJoin(events, eq(entries.eventId, events.id))
    .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
    .where(eq(events.competitionId, competitionId));
  const map = new Map<string, AthleteRef>();
  for (const row of rows) {
    map.set(row.entryId, {
      entryId: row.entryId,
      athleteId: row.athleteId,
      name: row.name,
      contingent: row.contingent ?? 'Tanpa Kontingen',
      contingentId: row.contingentId,
    });
  }
  return map;
}

function latestDrawFormatSql() {
  return sql<string | null>`(SELECT d.settings->>'format' FROM draws d WHERE d.event_id = ${events.id} ORDER BY d.version DESC LIMIT 1)`;
}

async function eventEntryRefs(db: Db, eventId: string): Promise<AthleteRef[]> {
  const rows = await db
    .select({
      entryId: entries.id,
      athleteId: athletes.id,
      name: athletes.name,
      contingent: contingents.name,
      contingentId: contingents.id,
    })
    .from(entries)
    .innerJoin(athletes, eq(entries.athleteId, athletes.id))
    .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
    .where(eq(entries.eventId, eventId))
    .orderBy(asc(entries.createdAt), asc(entries.id));
  return rows.map((row) => ({
    entryId: row.entryId,
    athleteId: row.athleteId,
    name: row.name,
    contingent: row.contingent ?? 'Tanpa Kontingen',
    contingentId: row.contingentId,
  }));
}

async function medalTable(db: Db, competitionId: string, festival: boolean) {
  const format = latestDrawFormatSql();
  const rows = await db
    .select({
      medal: results.medal,
      contingent: contingents.name,
      contingentId: contingents.id,
    })
    .from(results)
    .innerJoin(entries, eq(results.entryId, entries.id))
    .innerJoin(athletes, eq(entries.athleteId, athletes.id))
    .innerJoin(events, eq(results.eventId, events.id))
    .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
    .where(
      and(
        eq(events.competitionId, competitionId),
        festival ? sql`${format} = 'festival'` : sql`coalesce(${format}, '') <> 'festival'`,
      ),
    );
  const table = new Map<
    string,
    { contingent: string; contingentId: string | null; gold: number; silver: number; bronze: number; total: number }
  >();
  for (const row of rows) {
    const key = row.contingentId ?? 'none';
    const current =
      table.get(key) ??
      { contingent: row.contingent ?? 'Tanpa Kontingen', contingentId: row.contingentId, gold: 0, silver: 0, bronze: 0, total: 0 };
    if (row.medal === 'gold') current.gold += 1;
    else if (row.medal === 'silver') current.silver += 1;
    else if (row.medal === 'bronze') current.bronze += 1;
    current.total = current.gold + current.silver + current.bronze;
    table.set(key, current);
  }
  return [...table.values()].sort(
    (a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || a.contingent.localeCompare(b.contingent),
  );
}

function mapPublicMatch(
  row: typeof matches.$inferSelect,
  refs: Map<string, AthleteRef>,
  event: typeof events.$inferSelect,
  mainRounds: number,
  matchNo: number = row.matchNo,
  festival = false,
) {
  return {
    id: row.id,
    eventId: row.eventId,
    eventName: event.name,
    discipline: event.discipline,
    round: row.round,
    index: row.index,
    matchNo,
    isBronze: row.isBronze,
    label: festival
      ? FESTIVAL_MATCH_LABEL
      : row.isBronze
        ? 'Perebutan Juara 3'
        : roundLabel(row.round, mainRounds),
    status: row.status as MatchStatus,
    a: row.entryAId ? refs.get(row.entryAId) ?? null : null,
    b: row.entryBId ? refs.get(row.entryBId) ?? null : null,
    winner: row.winnerEntryId ? refs.get(row.winnerEntryId) ?? null : null,
    loser: row.loserEntryId ? refs.get(row.loserEntryId) ?? null : null,
    scoreA: row.scoreA,
    scoreB: row.scoreB,
    tatami: row.tatami,
    orderNo: row.orderNo,
    result: row.result,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    updatedAt: row.updatedAt,
  };
}

async function publicMatchesForCompetition(db: Db, competitionId: string) {
  const refs = await entryRefMap(db, competitionId);
  const eventRows = await db
    .select()
    .from(events)
    .where(eq(events.competitionId, competitionId));
  const eventById = new Map(eventRows.map((event) => [event.id, event]));
  const rows = await db
    .select({ match: matches, drawSettings: draws.settings })
    .from(matches)
    .innerJoin(events, eq(matches.eventId, events.id))
    .innerJoin(draws, eq(matches.drawId, draws.id))
    .where(and(eq(events.competitionId, competitionId), eq(draws.status, 'published')))
    .orderBy(matches.tatami, matches.orderNo, matches.matchNo);
  const roundsByEvent = new Map<string, number>();
  const matchesByDraw = new Map<string, Array<typeof matches.$inferSelect>>();
  const festivalByDraw = new Map<string, boolean>();
  for (const { match, drawSettings } of rows) {
    const event = eventById.get(match.eventId);
    if (!event) continue;
    festivalByDraw.set(match.drawId, isFestivalDraw(drawSettings));
    const list = matchesByDraw.get(match.drawId);
    if (list) list.push(match);
    else matchesByDraw.set(match.drawId, [match]);
    if (match.isBronze) continue;
    roundsByEvent.set(match.eventId, Math.max(roundsByEvent.get(match.eventId) ?? 0, match.round));
  }
  const numbersByDraw = new Map<string, Map<number, number>>();
  for (const [drawId, list] of matchesByDraw) {
    numbersByDraw.set(drawId, displayMatchNumberMap(list));
  }
  return rows
    .map(({ match }) => {
      const event = eventById.get(match.eventId);
      if (!event) return null;
      const displayNo = numbersByDraw.get(match.drawId)?.get(match.matchNo) ?? match.matchNo;
      return mapPublicMatch(
        match,
        refs,
        event,
        (roundsByEvent.get(match.eventId) ?? 0) + 1,
        displayNo,
        festivalByDraw.get(match.drawId) === true,
      );
    })
    .filter((match): match is NonNullable<typeof match> => Boolean(match));
}

// Keep enough recent/queued matches per tatami so the live page's tatami
// filter can show a complete list for any tatami while the payload stays small.
const LIVE_MATCHES_PER_TATAMI = 8;

function takePerTatami<T extends { tatami: number | null }>(matches: T[], limit: number): T[] {
  const counts = new Map<number, number>();
  const result: T[] = [];
  for (const match of matches) {
    const key = match.tatami ?? 0;
    const count = counts.get(key) ?? 0;
    if (count >= limit) continue;
    counts.set(key, count + 1);
    result.push(match);
  }
  return result;
}

export async function publicRoutes(app: FastifyInstance): Promise<void> {
  app.get('/public/competitions', async () => {
    const db = await getDb();
    const rows = await db
      .select({
        id: competitions.id,
        slug: competitions.slug,
        name: competitions.name,
        venue: competitions.venue,
        city: competitions.city,
        organizer: competitions.organizer,
        startDate: competitions.startDate,
        endDate: competitions.endDate,
        logoUrl: competitions.logoUrl,
        status: competitions.status,
        eventCount: sql<number>`(SELECT COUNT(*)::int FROM events INNER JOIN draws ON draws.event_id = events.id WHERE events.competition_id = competitions.id AND draws.status = 'published')`,
        athleteCount: sql<number>`(SELECT COUNT(*)::int FROM athletes WHERE athletes.competition_id = competitions.id)`,
      })
      .from(competitions)
      .orderBy(asc(competitions.startDate));
    return { competitions: rows };
  });

  app.get('/public/competitions/:slug', async (request) => {
    const { slug } = request.params as { slug: string };
    const db = await getDb();
    const competition = await publicCompetition(db, slug);
    const eventRows = await db
      .select({
        id: events.id,
        name: events.name,
        discipline: events.discipline,
        gender: events.gender,
        ageGroup: events.ageGroup,
        weightClass: events.weightClass,
        status: events.status,
        bracketSize: events.bracketSize,
        entryCount: sql<number>`(SELECT COUNT(*)::int FROM entries WHERE entries.event_id = events.id)`,
        drawStatus: sql<string | null>`(SELECT status FROM draws WHERE draws.event_id = events.id ORDER BY version DESC LIMIT 1)`,
        drawFormat: sql<string | null>`(SELECT settings->>'format' FROM draws WHERE draws.event_id = events.id ORDER BY version DESC LIMIT 1)`,
      })
      .from(events)
      .where(and(eq(events.competitionId, competition.id), inArray(events.status, ['drawn', 'running', 'completed'])))
      .orderBy(asc(events.sortOrder), asc(events.createdAt));
    const publishedEvents = eventRows
      .filter((event) => event.drawStatus === 'published')
      .map(({ drawFormat, ...event }) => ({
        ...event,
        format: drawFormat === 'festival' ? 'festival' : 'regular',
      }));
    const [stats] = await db
      .select({
        athletes: sql<number>`(SELECT COUNT(*)::int FROM athletes WHERE athletes.competition_id = ${competition.id})`,
        contingents: sql<number>`(SELECT COUNT(*)::int FROM contingents WHERE contingents.competition_id = ${competition.id})`,
        matches: sql<number>`(SELECT COUNT(*)::int FROM matches INNER JOIN events ON matches.event_id = events.id INNER JOIN draws ON matches.draw_id = draws.id WHERE events.competition_id = ${competition.id} AND draws.status = 'published' AND matches.status NOT IN ('walkover','empty'))`,
        completed: sql<number>`(SELECT COUNT(*)::int FROM matches INNER JOIN events ON matches.event_id = events.id INNER JOIN draws ON matches.draw_id = draws.id WHERE events.competition_id = ${competition.id} AND draws.status = 'published' AND matches.status = 'completed')`,
      })
      .from(competitions)
      .where(eq(competitions.id, competition.id));
    const allMatches = await publicMatchesForCompetition(db, competition.id);
    const tatamis = [...new Set(allMatches.map((match) => match.tatami).filter((value): value is number => value != null))].sort(
      (a, b) => a - b,
    );
    const resultRows = await db
      .select({
        eventId: results.eventId,
        eventName: events.name,
        rank: results.rank,
        medal: results.medal,
        athleteName: athletes.name,
        contingent: contingents.name,
      })
      .from(results)
      .innerJoin(events, eq(results.eventId, events.id))
      .innerJoin(entries, eq(results.entryId, entries.id))
      .innerJoin(athletes, eq(entries.athleteId, athletes.id))
      .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
      .where(eq(events.competitionId, competition.id))
      .orderBy(events.sortOrder, results.rank);
    return {
      competition,
      events: publishedEvents,
      stats: stats ?? { athletes: 0, contingents: 0, matches: 0, completed: 0 },
      tatamis,
      medalTable: await medalTable(db, competition.id, false),
      festivalMedalTable: await medalTable(db, competition.id, true),
      results: resultRows,
    };
  });

  app.get('/public/competitions/:slug/live', async (request) => {
    const { slug } = request.params as { slug: string };
    const db = await getDb();
    const competition = await publicCompetition(db, slug);
    const all = await publicMatchesForCompetition(db, competition.id);
    const live = all.filter((match) => match.status === 'live');
    const upcoming = takePerTatami(
      all.filter((match) => match.status === 'ready'),
      LIVE_MATCHES_PER_TATAMI,
    );
    const recent = takePerTatami(
      all
        .filter((match) => match.status === 'completed')
        .sort(
          (a, b) =>
            (b.completedAt ?? b.updatedAt).getTime() - (a.completedAt ?? a.updatedAt).getTime(),
        ),
      LIVE_MATCHES_PER_TATAMI,
    );
    return { competition, live, upcoming, recent, updatedAt: new Date().toISOString() };
  });

  app.get('/public/competitions/:slug/schedule', async (request) => {
    const { slug } = request.params as { slug: string };
    const db = await getDb();
    const competition = await publicCompetition(db, slug);
    const all = (await publicMatchesForCompetition(db, competition.id)).filter(
      (match) => match.status !== 'walkover' && match.status !== 'empty',
    );
    const byTatami = new Map<number, typeof all>();
    for (const match of all) {
      const tatami = match.tatami ?? 0;
      (byTatami.get(tatami) ?? byTatami.set(tatami, []).get(tatami)!).push(match);
    }
    return {
      competition,
      tatamis: [...byTatami.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([tatami, list]) => ({ tatami, matches: list })),
    };
  });

  app.get('/public/competitions/:slug/results', async (request) => {
    const { slug } = request.params as { slug: string };
    const db = await getDb();
    const competition = await publicCompetition(db, slug);
    const eventRows = await db
      .select({
        id: events.id,
        name: events.name,
        discipline: events.discipline,
        status: events.status,
        sortOrder: events.sortOrder,
        drawFormat: sql<string | null>`(SELECT settings->>'format' FROM draws WHERE draws.event_id = events.id ORDER BY version DESC LIMIT 1)`,
      })
      .from(events)
      .where(and(eq(events.competitionId, competition.id), inArray(events.status, ['drawn', 'running', 'completed'])))
      .orderBy(events.sortOrder);
    const resultRows = await db
      .select({
        eventId: results.eventId,
        rank: results.rank,
        medal: results.medal,
        athleteName: athletes.name,
        contingent: contingents.name,
      })
      .from(results)
      .innerJoin(events, eq(results.eventId, events.id))
      .innerJoin(entries, eq(results.entryId, entries.id))
      .innerJoin(athletes, eq(entries.athleteId, athletes.id))
      .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
      .where(eq(events.competitionId, competition.id))
      .orderBy(results.rank);
    return {
      competition,
      events: eventRows.map(({ drawFormat, ...event }) => ({
        ...event,
        format: drawFormat === 'festival' ? 'festival' : 'regular',
        results: resultRows.filter((row) => row.eventId === event.id),
      })),
      medalTable: await medalTable(db, competition.id, false),
      festivalMedalTable: await medalTable(db, competition.id, true),
    };
  });

  app.get('/public/events/:id/bracket', async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    const [row] = await db
      .select({ event: events, competition: competitions })
      .from(events)
      .innerJoin(competitions, eq(events.competitionId, competitions.id))
      .where(eq(events.id, id))
      .limit(1);
    if (!row) notFound('Nomor pertandingan tidak ditemukan.');
    const [draw] = await db
      .select()
      .from(draws)
      .where(and(eq(draws.eventId, id), eq(draws.status, 'published')))
      .orderBy(draws.version)
      .limit(1);
    if (!draw) notFound('Bagan belum diterbitkan.');
    const refs = await entryRefMap(db, row.competition.id);
    const slotRows = await db
      .select()
      .from(drawSlots)
      .where(eq(drawSlots.drawId, draw.id))
      .orderBy(drawSlots.position);
    const slots = slotRows.map((slot) => ({
      position: slot.position,
      entry: slot.entryId ? refs.get(slot.entryId) ?? null : null,
    }));
    const matchRows = await db
      .select()
      .from(matches)
      .where(eq(matches.drawId, draw.id))
      .orderBy(matches.round, matches.index);
    const mainRounds = Math.max(...matchRows.filter((match) => !match.isBronze).map((match) => match.round), 0) + 1;
    const displayNumbers = displayMatchNumberMap(matchRows);
    const resultRows = await db
      .select({
        rank: results.rank,
        medal: results.medal,
        entryId: results.entryId,
        athleteName: athletes.name,
        contingent: contingents.name,
      })
      .from(results)
      .innerJoin(entries, eq(results.entryId, entries.id))
      .innerJoin(athletes, eq(entries.athleteId, athletes.id))
      .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
      .where(eq(results.eventId, id))
      .orderBy(results.rank);
    const festival = isFestivalDraw(draw.settings);
    const eventEntries = await eventEntryRefs(db, id);
    return {
      competition: row.competition,
      event: row.event,
      draw,
      format: festival ? 'festival' : 'regular',
      entries: eventEntries,
      slots,
      matches: matchRows.map((match) =>
        mapPublicMatch(
          match,
          refs,
          row.event,
          mainRounds,
          displayNumbers.get(match.matchNo) ?? match.matchNo,
          festival,
        ),
      ),
      results: resultRows,
    };
  });

  app.get('/public/matches/:id', async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    const [row] = await db
      .select({
        match: matches,
        event: events,
        competition: competitions,
        drawSettings: draws.settings,
      })
      .from(matches)
      .innerJoin(events, eq(matches.eventId, events.id))
      .innerJoin(competitions, eq(events.competitionId, competitions.id))
      .leftJoin(draws, eq(matches.drawId, draws.id))
      .where(eq(matches.id, id))
      .limit(1);
    if (!row) notFound('Pertandingan tidak ditemukan.');
    const refs = await entryRefMap(db, row.competition.id);
    const matchRows = await db
      .select({
        matchNo: matches.matchNo,
        round: matches.round,
        index: matches.index,
        isBronze: matches.isBronze,
        status: matches.status,
      })
      .from(matches)
      .where(eq(matches.drawId, row.match.drawId));
    const mainRounds = Math.max(...matchRows.filter((match) => !match.isBronze).map((match) => match.round), 0) + 1;
    const displayNumbers = displayMatchNumberMap(matchRows);
    return {
      competition: row.competition,
      event: row.event,
      match: mapPublicMatch(
        row.match,
        refs,
        row.event,
        mainRounds,
        displayNumbers.get(row.match.matchNo) ?? row.match.matchNo,
        isFestivalDraw(row.drawSettings),
      ),
    };
  });
}
