import { and, asc, count, desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db';
import {
  athletes,
  competitionMembers,
  competitions,
  contingents,
  draws,
  entries,
  events,
  users,
} from '../db/schema';
import {
  isSuperAdminRole,
  requireCompetitionAccess,
  requireEntryAccess,
  requireEventAccess,
} from '../lib/access';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../lib/http';
import { newId } from '../lib/ids';
import { emitCompetition, emitEvent } from '../realtime';
import { placeEventOnTatami } from '../lib/schedule-service';
import { resetCompetition } from '../lib/reset-service';

const competitionSchema = z.object({
  name: z.string().min(3, 'Nama kompetisi minimal 3 karakter.'),
  venue: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  organizer: z.string().optional().nullable(),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
  logoUrl: z.string().optional().nullable(),
  status: z.enum(['draft', 'open', 'running', 'completed']).optional(),
});

const competitionPatchSchema = competitionSchema.partial();

const competitionResetSchema = z
  .object({
    schedule: z.boolean().optional(),
    results: z.boolean().optional(),
    draws: z.boolean().optional(),
  })
  .refine((value) => Boolean(value.schedule || value.results || value.draws), {
    message: 'Pilih minimal satu bagian yang ingin direset.',
  });

const eventSchema = z.object({
  name: z.string().min(3, 'Nama nomor pertandingan minimal 3 karakter.'),
  code: z.string().optional().nullable(),
  discipline: z.enum(['kata', 'kumite']).default('kata'),
  gender: z.enum(['male', 'female', 'mixed']).default('mixed'),
  ageGroup: z.string().optional().nullable(),
  weightClass: z.string().optional().nullable(),
  bracketSize: z.number().int().min(2).max(128).optional().nullable(),
  thirdPlaceMode: z.enum(['two_bronze', 'bronze_match']).default('two_bronze'),
  kataMode: z.enum(['wkf', 'flag']).default('wkf'),
  matchDurationSec: z.number().int().min(30).max(600).default(180),
  judgesCount: z.number().int().min(1).max(7).default(5),
  tatami: z.number().int().min(1).max(20).optional().nullable(),
  status: z.enum(['draft', 'open', 'drawn', 'running', 'completed']).optional(),
  sortOrder: z.number().int().optional(),
});

const eventPatchSchema = eventSchema.partial();

const entrySchema = z.object({
  athleteIds: z.array(z.string().min(1)).min(1, 'Pilih minimal satu atlet.'),
  seed: z.number().int().min(1).optional().nullable(),
});

const entryPatchSchema = z.object({
  seed: z.number().int().min(1).max(128).nullable(),
});

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

async function uniqueSlug(base: string): Promise<string> {
  const db = await getDb();
  const clean = slugify(base) || 'kompetisi';
  let candidate = clean;
  let suffix = 2;
  for (;;) {
    const [existing] = await db
      .select({ id: competitions.id })
      .from(competitions)
      .where(eq(competitions.slug, candidate))
      .limit(1);
    if (!existing) return candidate;
    candidate = `${clean}-${suffix}`;
    suffix += 1;
  }
}

const OWNER_NAME_SQL = sql<string | null>`(SELECT u.name FROM competition_members m INNER JOIN users u ON u.id = m.user_id WHERE m.competition_id = competitions.id AND m.role = 'owner' LIMIT 1)`;

export async function competitionRoutes(app: FastifyInstance): Promise<void> {
  app.get('/competitions', { preHandler: app.authenticate }, async (request) => {
    const db = await getDb();
    const [account] = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.id, request.user.sub))
      .limit(1);
    if (!account) unauthorized();
    const superAdmin = isSuperAdminRole(account.role);

    const baseColumns = {
      ...getTableColumns(competitions),
      eventCount: sql<number>`(SELECT COUNT(*)::int FROM events WHERE events.competition_id = competitions.id)`,
      athleteCount: sql<number>`(SELECT COUNT(*)::int FROM athletes WHERE athletes.competition_id = competitions.id)`,
      ownerName: OWNER_NAME_SQL,
    };

    if (superAdmin) {
      const rows = await db
        .select(baseColumns)
        .from(competitions)
        .orderBy(desc(competitions.createdAt));
      return {
        competitions: rows.map((row) => ({
          ...row,
          myRole: 'super_admin' as const,
          canManage: true,
        })),
        canCreateCompetition: true,
      };
    }

    const rows = await db
      .select({ ...baseColumns, memberRole: competitionMembers.role })
      .from(competitions)
      .innerJoin(
        competitionMembers,
        and(
          eq(competitionMembers.competitionId, competitions.id),
          eq(competitionMembers.userId, account.id),
        ),
      )
      .orderBy(desc(competitions.createdAt));
    const ownsCompetition = rows.some((row) => row.memberRole === 'owner');
    return {
      competitions: rows.map(({ memberRole, ...row }) => ({
        ...row,
        myRole: memberRole === 'owner' ? ('owner' as const) : ('admin' as const),
        canManage: memberRole === 'owner',
      })),
      // Owners may create one competition; Admins (global role 'user') may not.
      canCreateCompetition: account.role === 'owner' && !ownsCompetition,
    };
  });

  app.post('/competitions', { preHandler: app.authenticate }, async (request, reply) => {
    const body = competitionSchema.parse(request.body);
    const db = await getDb();
    const [account] = await db
      .select({ id: users.id, name: users.name, role: users.role })
      .from(users)
      .where(eq(users.id, request.user.sub))
      .limit(1);
    if (!account) unauthorized();
    const superAdmin = isSuperAdminRole(account.role);
    if (!superAdmin && account.role !== 'owner') {
      forbidden('Hanya Pemilik dan Super admin yang dapat membuat kompetisi.');
    }
    const id = newId();
    const slug = await uniqueSlug(body.name);
    const row = await db.transaction(async (tx) => {
      if (!superAdmin) {
        // Serialize creation per Owner so concurrent requests cannot both pass
        // the one-competition limit. Super admins are exempt.
        await tx.select({ id: users.id }).from(users).where(eq(users.id, account.id)).for('update');
        const [owned] = await tx
          .select({ competitionId: competitionMembers.competitionId })
          .from(competitionMembers)
          .where(
            and(eq(competitionMembers.userId, account.id), eq(competitionMembers.role, 'owner')),
          )
          .limit(1);
        if (owned) {
          conflict('Setiap pemilik hanya dapat memiliki satu kompetisi.');
        }
      }
      const [created] = await tx
        .insert(competitions)
        .values({
          id,
          slug,
          name: body.name,
          venue: body.venue ?? null,
          city: body.city ?? null,
          organizer: body.organizer ?? null,
          startDate: body.startDate ?? null,
          endDate: body.endDate ?? null,
          logoUrl: body.logoUrl ?? null,
          status: body.status ?? 'draft',
        })
        .returning();
      // The creator always becomes the competition owner.
      await tx.insert(competitionMembers).values({
        competitionId: id,
        userId: account.id,
        role: 'owner',
      });
      return created;
    });
    reply.code(201);
    return {
      competition: {
        ...row,
        ownerName: account.name,
        myRole: isSuperAdminRole(account.role) ? 'super_admin' : 'owner',
        canManage: true,
      },
    };
  });

  app.get('/competitions/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    const access = await requireCompetitionAccess(db, request.user.sub, id);
    const [competition] = await db
      .select({
        ...getTableColumns(competitions),
        eventCount: sql<number>`(SELECT COUNT(*)::int FROM events WHERE events.competition_id = competitions.id)`,
        athleteCount: sql<number>`(SELECT COUNT(*)::int FROM athletes WHERE athletes.competition_id = competitions.id)`,
        ownerName: OWNER_NAME_SQL,
      })
      .from(competitions)
      .where(eq(competitions.id, id))
      .limit(1);
    if (!competition) notFound('Kompetisi tidak ditemukan.');
    const eventRows = await db
      .select({
        ...getTableColumns(events),
        entryCount: sql<number>`(SELECT COUNT(*)::int FROM entries WHERE entries.event_id = events.id)`,
        drawStatus: sql<string | null>`(SELECT status FROM draws WHERE draws.event_id = events.id ORDER BY version DESC LIMIT 1)`,
        matchCount: sql<number>`(SELECT COUNT(*)::int FROM matches WHERE matches.event_id = events.id AND matches.status NOT IN ('walkover','empty'))`,
        completedCount: sql<number>`(SELECT COUNT(*)::int FROM matches WHERE matches.event_id = events.id AND matches.status = 'completed')`,
      })
      .from(events)
      .where(eq(events.competitionId, id))
      .orderBy(asc(events.sortOrder), asc(events.createdAt));
    return {
      competition: {
        ...competition,
        myRole: access.role,
        canManage: access.canManage,
      },
      events: eventRows,
    };
  });

  app.patch('/competitions/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const body = competitionPatchSchema.parse(request.body);
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id);
    const [updated] = await db
      .update(competitions)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.venue !== undefined ? { venue: body.venue } : {}),
        ...(body.city !== undefined ? { city: body.city } : {}),
        ...(body.organizer !== undefined ? { organizer: body.organizer } : {}),
        ...(body.startDate !== undefined ? { startDate: body.startDate } : {}),
        ...(body.endDate !== undefined ? { endDate: body.endDate } : {}),
        ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
      })
      .where(eq(competitions.id, id))
      .returning();
    if (!updated) notFound('Kompetisi tidak ditemukan.');
    return { competition: updated };
  });

  app.post('/competitions/:id/reset', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const body = competitionResetSchema.parse(request.body ?? {});
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id, {
      ownerOnly: true,
      forbiddenMessage: 'Hanya pemilik kompetisi yang dapat mereset kompetisi.',
    });
    const outcome = await resetCompetition(db, id, body);
    if (body.schedule) {
      emitCompetition(outcome.slug, 'schedule:update', { competitionId: id, reset: true });
    }
    if (body.results || body.draws) {
      emitCompetition(outcome.slug, 'draw:update', { competitionId: id, reset: true });
      emitCompetition(outcome.slug, 'results:update', { competitionId: id, reset: true });
      for (const eventId of outcome.eventIds) {
        emitEvent(eventId, 'draw:update', { eventId, reset: true });
        emitEvent(eventId, 'results:update', { eventId });
      }
    }
    return {
      ok: true,
      scheduleCleared: outcome.scheduleCleared,
      resultsReset: outcome.resultsReset,
      drawsReset: outcome.drawsReset,
    };
  });

  app.delete('/competitions/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id, {
      ownerOnly: true,
      forbiddenMessage: 'Hanya pemilik kompetisi yang dapat menghapus kompetisi.',
    });
    const deleted = await db.delete(competitions).where(eq(competitions.id, id)).returning({ id: competitions.id });
    if (deleted.length === 0) notFound('Kompetisi tidak ditemukan.');
    return { ok: true };
  });

  // ---------------------------------------------------------------- events
  app.get('/competitions/:id/events', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id);
    const rows = await db
      .select({
        ...getTableColumns(events),
        entryCount: sql<number>`(SELECT COUNT(*)::int FROM entries WHERE entries.event_id = events.id)`,
        drawStatus: sql<string | null>`(SELECT status FROM draws WHERE draws.event_id = events.id ORDER BY version DESC LIMIT 1)`,
        drawId: sql<string | null>`(SELECT id FROM draws WHERE draws.event_id = events.id ORDER BY version DESC LIMIT 1)`,
        matchCount: sql<number>`(SELECT COUNT(*)::int FROM matches WHERE matches.event_id = events.id AND matches.status NOT IN ('walkover','empty'))`,
        completedCount: sql<number>`(SELECT COUNT(*)::int FROM matches WHERE matches.event_id = events.id AND matches.status = 'completed')`,
      })
      .from(events)
      .where(eq(events.competitionId, id))
      .orderBy(asc(events.sortOrder), asc(events.createdAt));
    return { events: rows };
  });

  app.post('/competitions/:id/events', { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = eventSchema.parse(request.body);
    if (body.bracketSize && (body.bracketSize & (body.bracketSize - 1)) !== 0) {
      badRequest('Ukuran bagan harus pangkat dua (2, 4, 8, 16, 32, 64, 128).');
    }
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id);
    const [competition] = await db
      .select({ id: competitions.id, slug: competitions.slug })
      .from(competitions)
      .where(eq(competitions.id, id))
      .limit(1);
    if (!competition) notFound('Kompetisi tidak ditemukan.');
    const [{ value: existingCount }] = await db
      .select({ value: count() })
      .from(events)
      .where(eq(events.competitionId, id));
    const eventId = newId();
    const [row] = await db
      .insert(events)
      .values({
        id: eventId,
        competitionId: id,
        name: body.name,
        code: body.code ?? null,
        discipline: body.discipline,
        gender: body.gender,
        ageGroup: body.ageGroup ?? null,
        weightClass: body.weightClass ?? null,
        bracketSize: body.bracketSize ?? null,
        thirdPlaceMode: body.thirdPlaceMode,
        kataMode: body.kataMode,
        matchDurationSec: body.matchDurationSec,
        judgesCount: body.judgesCount,
        tatami: body.tatami ?? null,
        status: body.status ?? 'open',
        sortOrder: body.sortOrder ?? Number(existingCount) + 1,
      })
      .returning();
    emitCompetition(competition.slug, 'schedule:update', {
      competitionId: id,
      eventId,
    });
    reply.code(201);
    return { event: row };
  });

  app.get('/events/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireEventAccess(db, request.user.sub, id);
    const [row] = await db
      .select({
        ...getTableColumns(events),
        competitionName: competitions.name,
        competitionSlug: competitions.slug,
        competitionVenue: competitions.venue,
      })
      .from(events)
      .innerJoin(competitions, eq(events.competitionId, competitions.id))
      .where(eq(events.id, id))
      .limit(1);
    if (!row) notFound('Nomor pertandingan tidak ditemukan.');
    const entryRows = await db
      .select({
        entryId: entries.id,
        athleteId: athletes.id,
        name: athletes.name,
        contingent: contingents.name,
        contingentId: contingents.id,
        seed: entries.seed,
        status: entries.status,
      })
      .from(entries)
      .innerJoin(athletes, eq(entries.athleteId, athletes.id))
      .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
      .where(eq(entries.eventId, id))
      .orderBy(asc(athletes.name));
    return { event: row, entries: entryRows };
  });

  app.patch('/events/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const body = eventPatchSchema.parse(request.body);
    if (body.bracketSize && (body.bracketSize & (body.bracketSize - 1)) !== 0) {
      badRequest('Ukuran bagan harus pangkat dua (2, 4, 8, 16, 32, 64, 128).');
    }
    const db = await getDb();
    await requireEventAccess(db, request.user.sub, id);
    const [current] = await db
      .select({
        tatami: events.tatami,
        competitionId: events.competitionId,
        slug: competitions.slug,
      })
      .from(events)
      .innerJoin(competitions, eq(events.competitionId, competitions.id))
      .where(eq(events.id, id))
      .limit(1);
    if (!current) notFound('Nomor pertandingan tidak ditemukan.');
    if (body.tatami !== undefined && (body.tatami ?? null) !== current.tatami) {
      await placeEventOnTatami(db, id, body.tatami ?? null);
    }
    const changes = {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.code !== undefined ? { code: body.code } : {}),
      ...(body.discipline !== undefined ? { discipline: body.discipline } : {}),
      ...(body.gender !== undefined ? { gender: body.gender } : {}),
      ...(body.ageGroup !== undefined ? { ageGroup: body.ageGroup } : {}),
      ...(body.weightClass !== undefined ? { weightClass: body.weightClass } : {}),
      ...(body.bracketSize !== undefined ? { bracketSize: body.bracketSize } : {}),
      ...(body.thirdPlaceMode !== undefined ? { thirdPlaceMode: body.thirdPlaceMode } : {}),
      ...(body.kataMode !== undefined ? { kataMode: body.kataMode } : {}),
      ...(body.matchDurationSec !== undefined ? { matchDurationSec: body.matchDurationSec } : {}),
      ...(body.judgesCount !== undefined ? { judgesCount: body.judgesCount } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
      ...(body.tatami !== undefined ? { tatami: body.tatami ?? null } : {}),
    };
    // A tatami-only patch is handled by placeEventOnTatami above. Avoid an
    // empty Drizzle update, which throws "No values to set" after the move
    // has already been saved.
    const updated =
      Object.keys(changes).length > 0
        ? (
            await db
              .update(events)
              .set(changes)
              .where(eq(events.id, id))
              .returning()
          )[0]
        : (await db.select().from(events).where(eq(events.id, id)).limit(1))[0];
    if (!updated) notFound('Nomor pertandingan tidak ditemukan.');
    emitCompetition(current.slug, 'schedule:update', {
      competitionId: current.competitionId,
      eventId: id,
    });
    return { event: updated };
  });

  app.delete('/events/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireEventAccess(db, request.user.sub, id);
    const deleted = await db.delete(events).where(eq(events.id, id)).returning({ id: events.id });
    if (deleted.length === 0) notFound('Nomor pertandingan tidak ditemukan.');
    return { ok: true };
  });

  app.post('/events/:id/entries', { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = entrySchema.parse(request.body);
    const db = await getDb();
    await requireEventAccess(db, request.user.sub, id);
    const [event] = await db
      .select({ id: events.id, competitionId: events.competitionId })
      .from(events)
      .where(eq(events.id, id))
      .limit(1);
    if (!event) notFound('Nomor pertandingan tidak ditemukan.');
    const athleteRows = await db
      .select({ id: athletes.id, competitionId: athletes.competitionId })
      .from(athletes)
      .where(inArray(athletes.id, body.athleteIds));
    const valid = athleteRows.filter((row) => row.competitionId === event.competitionId);
    const inserted: string[] = [];
    for (const athlete of valid) {
      const [existing] = await db
        .select({ id: entries.id })
        .from(entries)
        .where(and(eq(entries.eventId, id), eq(entries.athleteId, athlete.id)))
        .limit(1);
      if (existing) continue;
      const entryId = newId();
      await db.insert(entries).values({
        id: entryId,
        eventId: id,
        athleteId: athlete.id,
        seed: body.seed ?? null,
      });
      inserted.push(entryId);
    }
    reply.code(201);
    return { added: inserted.length, entryIds: inserted };
  });

  app.patch('/entries/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const body = entryPatchSchema.parse(request.body);
    const db = await getDb();
    const entry = await requireEntryAccess(db, request.user.sub, id);
    const eventId = entry.eventId;

    const [published] = await db
      .select({ id: draws.id })
      .from(draws)
      .where(and(eq(draws.eventId, eventId), eq(draws.status, 'published')))
      .limit(1);
    if (published) {
      conflict('Bagan sudah terbit. Reset bagan untuk mengubah unggulan.');
    }

    if (body.seed != null) {
      const [duplicate] = await db
        .select({ id: entries.id })
        .from(entries)
        .where(and(eq(entries.eventId, eventId), eq(entries.seed, body.seed)))
        .limit(1);
      if (duplicate && duplicate.id !== id) {
        conflict(`Nomor unggulan #${body.seed} sudah dipakai peserta lain.`);
      }
      const [total] = await db
        .select({ value: count() })
        .from(entries)
        .where(eq(entries.eventId, eventId));
      if (body.seed > Number(total?.value ?? 0)) {
        badRequest(`Nomor unggulan tidak boleh melebihi jumlah peserta (${total?.value ?? 0}).`);
      }
    }

    await db.update(entries).set({ seed: body.seed }).where(eq(entries.id, id));
    return { ok: true, seed: body.seed };
  });

  app.delete('/entries/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireEntryAccess(db, request.user.sub, id);
    const deleted = await db.delete(entries).where(eq(entries.id, id)).returning({ id: entries.id });
    if (deleted.length === 0) notFound('Peserta tidak ditemukan.');
    return { ok: true };
  });
}
