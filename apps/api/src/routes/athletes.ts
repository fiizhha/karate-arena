import { and, asc, count, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db';
import { athletes, contingents, entries, events } from '../db/schema';
import {
  requireAthleteAccess,
  requireCompetitionAccess,
  requireContingentAccess,
} from '../lib/access';
import { conflict, notFound } from '../lib/http';
import { newId } from '../lib/ids';

const athleteSchema = z.object({
  name: z.string().min(2, 'Nama atlet minimal 2 karakter.'),
  contingentId: z.string().optional().nullable(),
  contingentName: z.string().optional().nullable(),
  gender: z.enum(['male', 'female']).optional().nullable(),
  birthDate: z.string().optional().nullable(),
  weight: z.string().optional().nullable(),
  bibNo: z.number().int().optional().nullable(),
});

const athletePatchSchema = athleteSchema.partial();

const contingentSchema = z.object({
  name: z.string().min(2, 'Nama kontingen minimal 2 karakter.'),
  shortName: z.string().optional().nullable(),
  color: z.string().optional().nullable(),
  logoUrl: z.string().optional().nullable(),
});

async function resolveContingent(
  competitionId: string,
  contingentId?: string | null,
  contingentName?: string | null,
): Promise<string | null> {
  const db = await getDb();
  if (contingentId) {
    const [row] = await db
      .select({ id: contingents.id })
      .from(contingents)
      .where(and(eq(contingents.id, contingentId), eq(contingents.competitionId, competitionId)))
      .limit(1);
    if (!row) notFound('Kontingen tidak ditemukan pada kompetisi ini.');
    return row.id;
  }
  if (contingentName && contingentName.trim()) {
    const name = contingentName.trim();
    const [existing] = await db
      .select({ id: contingents.id })
      .from(contingents)
      .where(and(eq(contingents.competitionId, competitionId), eq(contingents.name, name)))
      .limit(1);
    if (existing) return existing.id;
    const id = newId();
    await db.insert(contingents).values({ id, competitionId, name, shortName: name.slice(0, 18) });
    return id;
  }
  return null;
}

export async function athleteRoutes(app: FastifyInstance): Promise<void> {
  app.get('/competitions/:id/athletes', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const query = request.query as { search?: string; contingentId?: string };
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id);
    const filters = [eq(athletes.competitionId, id)];
    if (query.search?.trim()) {
      const term = `%${query.search.trim()}%`;
      filters.push(or(ilike(athletes.name, term), ilike(contingents.name, term))!);
    }
    if (query.contingentId) {
      filters.push(eq(athletes.contingentId, query.contingentId));
    }
    const rows = await db
      .select({
        id: athletes.id,
        name: athletes.name,
        gender: athletes.gender,
        birthDate: athletes.birthDate,
        weight: athletes.weight,
        bibNo: athletes.bibNo,
        contingentId: athletes.contingentId,
        contingentName: contingents.name,
        entryCount: sql<number>`(SELECT COUNT(*)::int FROM entries WHERE entries.athlete_id = athletes.id)`,
      })
      .from(athletes)
      .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
      .where(and(...filters))
      .orderBy(asc(athletes.name));
    return { athletes: rows };
  });

  app.post('/competitions/:id/athletes', { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = athleteSchema.parse(request.body);
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id);
    const contingentId = await resolveContingent(id, body.contingentId, body.contingentName);
    const athleteId = newId();
    const [row] = await db
      .insert(athletes)
      .values({
        id: athleteId,
        competitionId: id,
        contingentId,
        name: body.name.trim(),
        gender: body.gender ?? null,
        birthDate: body.birthDate ?? null,
        weight: body.weight ?? null,
        bibNo: body.bibNo ?? null,
      })
      .returning();
    reply.code(201);
    return { athlete: row };
  });

  app.patch('/athletes/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const body = athletePatchSchema.parse(request.body);
    const db = await getDb();
    await requireAthleteAccess(db, request.user.sub, id);
    const [athlete] = await db.select().from(athletes).where(eq(athletes.id, id)).limit(1);
    if (!athlete) notFound('Atlet tidak ditemukan.');
    let contingentId = athlete.contingentId;
    if (body.contingentId !== undefined || body.contingentName !== undefined) {
      contingentId = await resolveContingent(
        athlete.competitionId,
        body.contingentId ?? undefined,
        body.contingentName ?? undefined,
      );
    }
    const [updated] = await db
      .update(athletes)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.gender !== undefined ? { gender: body.gender } : {}),
        ...(body.birthDate !== undefined ? { birthDate: body.birthDate } : {}),
        ...(body.weight !== undefined ? { weight: body.weight } : {}),
        ...(body.bibNo !== undefined ? { bibNo: body.bibNo } : {}),
        ...(body.contingentId !== undefined || body.contingentName !== undefined
          ? { contingentId }
          : {}),
      })
      .where(eq(athletes.id, id))
      .returning();
    return { athlete: updated };
  });

  app.delete('/athletes/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireAthleteAccess(db, request.user.sub, id);
    const drawn = await db
      .select({ eventId: entries.eventId, eventName: events.name })
      .from(entries)
      .innerJoin(events, eq(entries.eventId, events.id))
      .where(and(eq(entries.athleteId, id), inArray(events.status, ['drawn', 'running', 'completed'])))
      .limit(1);
    if (drawn.length > 0) {
      conflict(`Atlet sudah masuk bagan ${drawn[0].eventName}. Reset bagan terlebih dahulu.`);
    }
    const deleted = await db.delete(athletes).where(eq(athletes.id, id)).returning({ id: athletes.id });
    if (deleted.length === 0) notFound('Atlet tidak ditemukan.');
    return { ok: true };
  });

  app.get('/competitions/:id/contingents', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id);
    const rows = await db
      .select({
        id: contingents.id,
        name: contingents.name,
        shortName: contingents.shortName,
        color: contingents.color,
        logoUrl: contingents.logoUrl,
        athleteCount: sql<number>`(SELECT COUNT(*)::int FROM athletes WHERE athletes.contingent_id = contingents.id)`,
      })
      .from(contingents)
      .where(eq(contingents.competitionId, id))
      .orderBy(asc(contingents.name));
    return { contingents: rows };
  });

  app.post('/competitions/:id/contingents', { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = contingentSchema.parse(request.body);
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id);
    const [existing] = await db
      .select({ id: contingents.id })
      .from(contingents)
      .where(and(eq(contingents.competitionId, id), eq(contingents.name, body.name.trim())))
      .limit(1);
    if (existing) conflict('Nama kontingen sudah dipakai.');
    const contingentId = newId();
    const [row] = await db
      .insert(contingents)
      .values({
        id: contingentId,
        competitionId: id,
        name: body.name.trim(),
        shortName: body.shortName ?? body.name.trim().slice(0, 18),
        color: body.color ?? null,
        logoUrl: body.logoUrl ?? null,
      })
      .returning();
    reply.code(201);
    return { contingent: row };
  });

  app.patch('/contingents/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const body = contingentSchema.partial().parse(request.body);
    const db = await getDb();
    await requireContingentAccess(db, request.user.sub, id);
    const [updated] = await db
      .update(contingents)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.shortName !== undefined ? { shortName: body.shortName } : {}),
        ...(body.color !== undefined ? { color: body.color } : {}),
        ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl } : {}),
      })
      .where(eq(contingents.id, id))
      .returning();
    if (!updated) notFound('Kontingen tidak ditemukan.');
    return { contingent: updated };
  });

  app.delete('/contingents/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireContingentAccess(db, request.user.sub, id);
    const deleted = await db
      .delete(contingents)
      .where(eq(contingents.id, id))
      .returning({ id: contingents.id });
    if (deleted.length === 0) notFound('Kontingen tidak ditemukan.');
    return { ok: true };
  });
}
