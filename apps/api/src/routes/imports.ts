import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { guessEventMeta, type ImportedEvent } from '@karate/core';
import { getDb } from '../db';
import { athletes, competitions, contingents, draws, entries, events } from '../db/schema';
import { badRequest, conflict, notFound } from '../lib/http';
import { newId } from '../lib/ids';
import { buildImportTemplate } from '../lib/import-template';
import { placeEventOnTatami } from '../lib/schedule-service';
import {
  fetchGoogleSheets,
  parseCsvRows,
  parseXlsx,
  previewSheets,
  type SheetData,
} from '../lib/sheet-io';

const previewJsonSchema = z.object({
  url: z.string().url().optional(),
  rows: z.array(z.array(z.unknown())).optional(),
  sheetName: z.string().optional(),
});

const importedAthleteSchema = z.object({
  no: z.number().optional().nullable(),
  name: z.string().min(1),
  contingent: z.string().optional().nullable(),
});

const importedEventSchema = z.object({
  name: z.string().min(1),
  discipline: z.enum(['kata', 'kumite']).optional().nullable(),
  gender: z.enum(['male', 'female', 'mixed']).optional().nullable(),
  ageGroup: z.string().optional().nullable(),
  weightClass: z.string().optional().nullable(),
  tatami: z.number().int().min(1).max(20).optional().nullable(),
  athletes: z.array(importedAthleteSchema).min(1),
});

const commitSchema = z.object({
  competitionId: z.string().min(1),
  events: z.array(importedEventSchema).min(1, 'Tidak ada nomor pertandingan untuk diimpor.'),
});

function normalizeName(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export async function importRoutes(app: FastifyInstance): Promise<void> {
  app.get('/import/template', async (_request, reply) => {
    const buffer = await buildImportTemplate();
    reply
      .header(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      )
      .header('Content-Disposition', 'attachment; filename="template-impor-tatami-arena.xlsx"')
      .header('Cache-Control', 'no-store')
      .send(buffer);
  });

  app.post('/import/preview', { preHandler: app.authenticate }, async (request) => {
    const sheets: SheetData[] = [];
    let source = 'rows';

    if (request.isMultipart()) {
      let uploaded: { filename: string; buffer: Buffer } | null = null;
      let sheetName: string | undefined;
      for await (const part of request.parts()) {
        if (part.type === 'file') {
          uploaded = { filename: part.filename ?? 'upload', buffer: await part.toBuffer() };
        } else if (part.fieldname === 'sheetName' && typeof part.value === 'string') {
          sheetName = part.value;
        }
      }
      if (!uploaded) badRequest('File import belum diunggah.');
      const lower = uploaded.filename.toLowerCase();
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        source = 'xlsx';
        sheets.push(...(await parseXlsx(uploaded.buffer)));
      } else if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
        source = 'csv';
        sheets.push({
          name: sheetName ?? uploaded.filename.replace(/\.[^.]+$/, ''),
          rows: parseCsvRows(uploaded.buffer.toString('utf8')),
        });
      } else {
        badRequest('Format file harus XLSX, XLS, atau CSV.');
      }
    } else {
      const body = previewJsonSchema.parse(request.body ?? {});
      if (body.url) {
        source = 'google';
        sheets.push(...(await fetchGoogleSheets(body.url)));
      } else if (body.rows) {
        sheets.push({ name: body.sheetName ?? 'Data', rows: body.rows as unknown[][] });
      } else {
        badRequest('Kirim link Google Sheets, file XLSX/CSV, atau data baris.');
      }
    }

    const previews = previewSheets(sheets).filter(
      (sheet) => sheet.eventCount > 0 || sheet.preview.warnings.length > 0,
    );
    const chosen =
      previews.find((sheet) => sheet.eventCount > 0) ??
      previews[0] ?? {
        name: sheets[0]?.name ?? 'Data',
        eventCount: 0,
        athleteCount: 0,
        preview: { events: [], warnings: ['Tidak ada peserta yang terbaca.'], format: 'unknown' as const },
      };
    return {
      source,
      sheets: previews,
      preview: chosen.preview,
      sheetName: chosen.name,
      warnings: chosen.preview.warnings,
    };
  });

  app.post('/import/commit', { preHandler: app.requireAdmin }, async (request, reply) => {
    const body = commitSchema.parse(request.body);
    const db = await getDb();
    const [competition] = await db
      .select({ id: competitions.id })
      .from(competitions)
      .where(eq(competitions.id, body.competitionId))
      .limit(1);
    if (!competition) notFound('Kompetisi tidak ditemukan.');

    // Refuse to mutate events that already have a published bracket.
    for (const input of body.events) {
      const [existing] = await db
        .select({ id: events.id, status: events.status })
        .from(events)
        .where(
          and(
            eq(events.competitionId, body.competitionId),
            sql`lower(${events.name}) = ${input.name.trim().toLowerCase()}`,
          ),
        )
        .limit(1);
      if (!existing) continue;
      const [published] = await db
        .select({ id: draws.id })
        .from(draws)
        .where(and(eq(draws.eventId, existing.id), eq(draws.status, 'published')))
        .limit(1);
      if (published) {
        conflict(`Nomor "${input.name}" sudah memiliki bagan terbit. Reset bagan sebelum menambah peserta.`);
      }
    }

    let eventsCreated = 0;
    let eventsUpdated = 0;
    let athletesCreated = 0;
    let entriesCreated = 0;
    let skipped = 0;

    for (const input of body.events) {
      const name = normalizeName(input.name);
      const meta = guessEventMeta(name);
      const discipline = input.discipline ?? meta.discipline ?? 'kata';
      const gender = input.gender ?? meta.gender ?? 'mixed';
      const ageGroup = input.ageGroup ?? meta.ageGroup ?? null;
      const weightClass = input.weightClass ?? meta.weightClass ?? null;

      let [event] = await db
        .select()
        .from(events)
        .where(
          and(
            eq(events.competitionId, body.competitionId),
            sql`lower(${events.name}) = ${name.toLowerCase()}`,
          ),
        )
        .limit(1);

      if (!event) {
        const eventId = newId();
        const [created] = await db
          .insert(events)
          .values({
            id: eventId,
            competitionId: body.competitionId,
            name,
            discipline,
            gender,
            ageGroup,
            weightClass,
            bracketSize: null,
            tatami: input.tatami ?? null,
            status: 'open',
            kataMode: 'wkf',
            thirdPlaceMode: 'two_bronze',
            matchDurationSec: discipline === 'kumite' ? 120 : 180,
          })
          .returning();
        event = created;
        eventsCreated += 1;
      } else {
        eventsUpdated += 1;
      }

      if (input.tatami != null && event.tatami !== input.tatami) {
        await placeEventOnTatami(db, event.id, input.tatami);
        event = { ...event, tatami: input.tatami };
      }

      const seen = new Set<string>();
      for (const athleteInput of input.athletes) {
        const athleteName = normalizeName(athleteInput.name);
        if (!athleteName) {
          skipped += 1;
          continue;
        }
        const contingentName = normalizeName(athleteInput.contingent ?? '') || 'Tanpa Kontingen';
        const key = `${athleteName.toLowerCase()}|${contingentName.toLowerCase()}`;
        if (seen.has(key)) {
          skipped += 1;
          continue;
        }
        seen.add(key);

        let [contingent] = await db
          .select({ id: contingents.id })
          .from(contingents)
          .where(
            and(
              eq(contingents.competitionId, body.competitionId),
              sql`lower(${contingents.name}) = ${contingentName.toLowerCase()}`,
            ),
          )
          .limit(1);
        if (!contingent) {
          const contingentId = newId();
          await db.insert(contingents).values({
            id: contingentId,
            competitionId: body.competitionId,
            name: contingentName,
            shortName: contingentName.slice(0, 18),
          });
          contingent = { id: contingentId };
        }

        let [athlete] = await db
          .select({ id: athletes.id })
          .from(athletes)
          .where(
            and(
              eq(athletes.competitionId, body.competitionId),
              eq(athletes.contingentId, contingent.id),
              sql`lower(${athletes.name}) = ${athleteName.toLowerCase()}`,
            ),
          )
          .limit(1);
        if (!athlete) {
          const athleteId = newId();
          await db.insert(athletes).values({
            id: athleteId,
            competitionId: body.competitionId,
            contingentId: contingent.id,
            name: athleteName,
            gender: gender === 'mixed' ? null : gender,
          });
          athlete = { id: athleteId };
          athletesCreated += 1;
        }

        const [existingEntry] = await db
          .select({ id: entries.id })
          .from(entries)
          .where(and(eq(entries.eventId, event.id), eq(entries.athleteId, athlete.id)))
          .limit(1);
        if (existingEntry) {
          skipped += 1;
          continue;
        }
        await db.insert(entries).values({
          id: newId(),
          eventId: event.id,
          athleteId: athlete.id,
        });
        entriesCreated += 1;
      }
    }

    reply.code(201);
    return {
      ok: true,
      eventsCreated,
      eventsUpdated,
      athletesCreated,
      entriesCreated,
      skipped,
    };
  });
}
