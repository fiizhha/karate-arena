import { asc, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { displayMatchNumberMap } from '@karate/core';
import { getDb } from '../db';
import {
  athletes,
  competitions,
  contingents,
  devices,
  draws,
  drawSlots,
  entries,
  events,
  matches,
  results,
} from '../db/schema';
import { requireCompetitionAccess, requireDeviceAccess } from '../lib/access';
import { badRequest, notFound, unauthorized } from '../lib/http';
import { hashToken, newId, newToken, pairingCode } from '../lib/ids';
import { authenticateOperator } from '../lib/operator-auth';
import { emitCompetition } from '../realtime';

const createSchema = z.object({
  name: z.string().min(2, 'Nama perangkat minimal 2 karakter.'),
  tatami: z.number().int().min(1).max(20).default(1),
});

const pairSchema = z.object({
  code: z.string().min(4, 'Kode pairing tidak valid.').max(16),
  name: z.string().optional(),
});

export async function deviceRoutes(app: FastifyInstance): Promise<void> {
  app.get('/competitions/:id/devices', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id);
    const rows = await db
      .select({
        id: devices.id,
        name: devices.name,
        tatami: devices.tatami,
        pairingCode: devices.pairingCode,
        status: devices.status,
        lastSeenAt: devices.lastSeenAt,
        createdAt: devices.createdAt,
      })
      .from(devices)
      .where(eq(devices.competitionId, id))
      .orderBy(asc(devices.tatami), asc(devices.name));
    return { devices: rows };
  });

  app.post('/competitions/:id/devices', { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = createSchema.parse(request.body);
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id);
    let code = pairingCode();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const [existing] = await db
        .select({ id: devices.id })
        .from(devices)
        .where(eq(devices.pairingCode, code))
        .limit(1);
      if (!existing) break;
      code = pairingCode();
    }
    const [row] = await db
      .insert(devices)
      .values({
        id: newId(),
        competitionId: id,
        name: body.name,
        tatami: body.tatami,
        pairingCode: code,
        status: 'unpaired',
      })
      .returning();
    reply.code(201);
    return { device: row };
  });

  app.post('/devices/:id/regenerate', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireDeviceAccess(db, request.user.sub, id);
    const [updated] = await db
      .update(devices)
      .set({
        pairingCode: pairingCode(),
        tokenHash: null,
        status: 'unpaired',
        lastSeenAt: null,
      })
      .where(eq(devices.id, id))
      .returning();
    if (!updated) notFound('Perangkat tidak ditemukan.');
    return { device: updated };
  });

  app.delete('/devices/:id', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireDeviceAccess(db, request.user.sub, id);
    const deleted = await db.delete(devices).where(eq(devices.id, id)).returning({ id: devices.id });
    if (deleted.length === 0) notFound('Perangkat tidak ditemukan.');
    return { ok: true };
  });

  app.post('/devices/pair', async (request) => {
    const body = pairSchema.parse(request.body);
    const db = await getDb();
    const [device] = await db
      .select()
      .from(devices)
      .where(eq(devices.pairingCode, body.code.trim().toUpperCase()))
      .limit(1);
    if (!device) unauthorized('Kode pairing tidak ditemukan. Periksa kembali kode di layar admin.');
    const token = newToken();
    const [updated] = await db
      .update(devices)
      .set({
        tokenHash: hashToken(token),
        status: 'paired',
        lastSeenAt: new Date(),
        ...(body.name?.trim() ? { name: body.name.trim() } : {}),
      })
      .where(eq(devices.id, device.id))
      .returning();
    const [competition] = await db
      .select({
        id: competitions.id,
        name: competitions.name,
        slug: competitions.slug,
        venue: competitions.venue,
        city: competitions.city,
        startDate: competitions.startDate,
        endDate: competitions.endDate,
      })
      .from(competitions)
      .where(eq(competitions.id, device.competitionId))
      .limit(1);
    emitCompetition(competition?.slug ?? '', 'device:update', { deviceId: device.id, status: 'paired' });
    return {
      token,
      device: {
        id: updated.id,
        name: updated.name,
        tatami: updated.tatami,
        status: updated.status,
      },
      competition,
    };
  });

  app.get('/devices/me', { preHandler: authenticateOperator }, async (request) => {
    if (!request.device) unauthorized('Endpoint ini hanya untuk perangkat terpasang.');
    const db = await getDb();
    const [competition] = await db
      .select()
      .from(competitions)
      .where(eq(competitions.id, request.device.competitionId))
      .limit(1);
    return {
      device: {
        id: request.device.id,
        name: request.device.name,
        tatami: request.device.tatami,
        status: request.device.status,
        lastSeenAt: request.device.lastSeenAt,
      },
      competition,
    };
  });

  app.post('/devices/heartbeat', { preHandler: authenticateOperator }, async (request) => {
    if (!request.device) unauthorized('Endpoint ini hanya untuk perangkat terpasang.');
    const db = await getDb();
    await db
      .update(devices)
      .set({ lastSeenAt: new Date(), status: 'paired' })
      .where(eq(devices.id, request.device.id));
    return { ok: true, at: new Date().toISOString() };
  });

  app.get('/devices/pack', { preHandler: authenticateOperator }, async (request) => {
    if (!request.device) unauthorized('Endpoint ini hanya untuk perangkat terpasang.');
    const db = await getDb();
    const [competition] = await db
      .select()
      .from(competitions)
      .where(eq(competitions.id, request.device.competitionId))
      .limit(1);
    if (!competition) notFound('Kompetisi tidak ditemukan.');

    const eventRows = await db
      .select()
      .from(events)
      .where(eq(events.competitionId, competition.id))
      .orderBy(asc(events.sortOrder), asc(events.createdAt));

    const entryRows = await db
      .select({
        entryId: entries.id,
        eventId: entries.eventId,
        athleteId: athletes.id,
        name: athletes.name,
        contingent: contingents.name,
        contingentId: contingents.id,
        seed: entries.seed,
      })
      .from(entries)
      .innerJoin(athletes, eq(entries.athleteId, athletes.id))
      .innerJoin(events, eq(entries.eventId, events.id))
      .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
      .where(eq(events.competitionId, competition.id))
      .orderBy(asc(entries.createdAt), asc(entries.id));

    const drawRows = await db
      .select()
      .from(draws)
      .innerJoin(events, eq(draws.eventId, events.id))
      .where(eq(events.competitionId, competition.id))
      .orderBy(desc(draws.version));

    const slotRows = drawRows.length
      ? await db
          .select()
          .from(drawSlots)
          .innerJoin(draws, eq(drawSlots.drawId, draws.id))
          .innerJoin(events, eq(draws.eventId, events.id))
          .where(eq(events.competitionId, competition.id))
      : [];

    const matchRows = await db
      .select()
      .from(matches)
      .innerJoin(events, eq(matches.eventId, events.id))
      .where(eq(events.competitionId, competition.id))
      .orderBy(matches.round, matches.index);

    const resultRows = await db
      .select({
        eventId: results.eventId,
        entryId: results.entryId,
        rank: results.rank,
        medal: results.medal,
      })
      .from(results)
      .innerJoin(events, eq(results.eventId, events.id))
      .where(eq(events.competitionId, competition.id));

    const entriesByEvent: Record<string, unknown[]> = {};
    for (const entry of entryRows) {
      (entriesByEvent[entry.eventId] ??= []).push(entry);
    }
    const matchesByDraw = new Map<string, Array<typeof matches.$inferSelect>>();
    for (const row of matchRows) {
      const list = matchesByDraw.get(row.matches.drawId);
      if (list) list.push(row.matches);
      else matchesByDraw.set(row.matches.drawId, [row.matches]);
    }
    const drawsByEvent: Record<string, unknown> = {};
    for (const { draws: draw } of drawRows) {
      const drawMatches = matchesByDraw.get(draw.id) ?? [];
      const displayNumbers = displayMatchNumberMap(drawMatches);
      drawsByEvent[draw.eventId] ??= {
        draw,
        slots: slotRows
          .filter((row) => row.draw_slots.drawId === draw.id)
          .map((row) => ({ position: row.draw_slots.position, entryId: row.draw_slots.entryId })),
        matches: drawMatches.map((match) => ({
          ...match,
          matchNo: displayNumbers.get(match.matchNo) ?? match.matchNo,
        })),
        results: resultRows.filter((row) => row.eventId === draw.eventId),
      };
    }

    return {
      generatedAt: new Date().toISOString(),
      device: {
        id: request.device.id,
        name: request.device.name,
        tatami: request.device.tatami,
      },
      competition,
      events: eventRows,
      entriesByEvent,
      drawsByEvent,
    };
  });
}
