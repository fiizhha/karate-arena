import { asc, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isFestivalDraw, isFestivalEvent, type AthleteRef } from '@karate/core';
import { getDb, type Db } from '../db';
import {
  athletes,
  competitions,
  contingents,
  draws,
  drawSlots,
  entries,
  events,
  results,
  type CompetitionRow,
  type EventRow,
} from '../db/schema';
import { requireCompetitionAccess, requireEventAccess } from '../lib/access';
import { ApiError, badRequest, notFound } from '../lib/http';
import { loadEntries, loadMatchRows, toRef } from '../lib/bracket-service';
import {
  buildBracketSheetPlan,
  invokeBracketSheetWebApp,
  readBracketSheetConfig,
  sheetUrlForGid,
  type BracketSheetCompetitionInput,
  type BracketSheetEventInput,
  type BracketSheetMatch,
  type BracketSheetResult,
  type BracketSheetWebAppConfig,
} from '../lib/bracket-sheet';

interface LoadedEvent {
  event: EventRow;
  draw: (typeof draws.$inferSelect) | null;
  format: 'festival' | 'regular';
  entries: AthleteRef[];
  participants: AthleteRef[];
  slots: Array<AthleteRef | null>;
  matches: BracketSheetMatch[];
  results: BracketSheetResult[];
  bracketSize: number | null;
}

async function loadEventData(db: Db, event: EventRow): Promise<LoadedEvent> {
  const [draw] = await db
    .select()
    .from(draws)
    .where(eq(draws.eventId, event.id))
    .orderBy(desc(draws.version))
    .limit(1);
  const entryMap = await loadEntries(db, event.id);
  // loadEntries is ordered by registration time, so this keeps the festival
  // participant table in NO 1..n order.
  const participants = [...entryMap.values()]
    .map((entry) => toRef(entry))
    .filter((entry): entry is AthleteRef => Boolean(entry));
  const entryRefs = [...participants].sort((a, b) => a.name.localeCompare(b.name, 'id'));

  let slots: Array<AthleteRef | null> = [];
  let matches: BracketSheetMatch[] = [];
  if (draw) {
    const slotRows = await db
      .select()
      .from(drawSlots)
      .where(eq(drawSlots.drawId, draw.id))
      .orderBy(drawSlots.position);
    if (slotRows.length > 0) {
      const size = Math.max(...slotRows.map((slot) => slot.position)) + 1;
      slots = Array.from({ length: size }, () => null);
      for (const slot of slotRows) {
        slots[slot.position] = slot.entryId ? toRef(entryMap.get(slot.entryId)) : null;
      }
    }
    const matchRows = await loadMatchRows(db, draw.id, entryMap);
    matches = matchRows.map((info) => ({
      round: info.row.round,
      index: info.row.index,
      matchNo: info.row.matchNo,
      isBronze: info.row.isBronze,
      status: info.row.status,
      a: info.seed.a,
      b: info.seed.b,
      winner: info.seed.winner,
      loser: info.seed.loser,
      scoreA: info.row.scoreA,
      scoreB: info.row.scoreB,
    }));
  }

  const resultRows = await db
    .select({
      rank: results.rank,
      medal: results.medal,
      entryId: results.entryId,
      name: athletes.name,
      contingent: contingents.name,
    })
    .from(results)
    .innerJoin(entries, eq(results.entryId, entries.id))
    .innerJoin(athletes, eq(entries.athleteId, athletes.id))
    .leftJoin(contingents, eq(athletes.contingentId, contingents.id))
    .where(eq(results.eventId, event.id))
    .orderBy(results.rank);
  const exportResults: BracketSheetResult[] = resultRows.map((row) => ({
    rank: row.rank,
    medal: row.medal,
    name: row.name,
    contingent: row.contingent ?? 'Tanpa Kontingen',
  }));

  const drawSettings = (draw?.settings ?? {}) as Record<string, unknown>;
  const bracketSize =
    Number(drawSettings.bracketSize ?? event.bracketSize ?? 0) > 0
      ? Number(drawSettings.bracketSize ?? event.bracketSize)
      : null;

  return {
    event,
    draw: draw ?? null,
    format:
      isFestivalDraw(draw?.settings) || (!draw && isFestivalEvent(event))
        ? 'festival'
        : 'regular',
    entries: entryRefs,
    participants,
    slots,
    matches,
    results: exportResults,
    bracketSize,
  };
}

function planFor(competition: CompetitionRow, data: LoadedEvent) {
  const competitionInput: BracketSheetCompetitionInput = {
    name: competition.name,
    logoUrl: competition.logoUrl,
  };
  const eventInput: BracketSheetEventInput = {
    id: data.event.id,
    name: data.event.name,
    bracketSize: data.bracketSize,
    thirdPlaceMode: data.event.thirdPlaceMode,
    format: data.format,
    entries: data.entries,
    participants: data.participants,
    slots: data.slots,
    matches: data.matches,
    results: data.results,
  };
  try {
    return buildBracketSheetPlan(competitionInput, eventInput);
  } catch (error) {
    badRequest(error instanceof Error ? error.message : 'Bagan tidak dapat dibuat.');
  }
}

function configFor(competition: CompetitionRow): BracketSheetWebAppConfig {
  const config = readBracketSheetConfig(competition.settings);
  if (!config.webAppUrl) {
    badRequest(
      'Integrasi Google Sheets belum diatur. Buka Pengaturan → Google Sheets untuk menghubungkan spreadsheet panitia.',
      'sheet_not_configured',
    );
  }
  return config;
}

async function callWebApp(
  config: BracketSheetWebAppConfig,
  body: Record<string, unknown>,
): Promise<Awaited<ReturnType<typeof invokeBracketSheetWebApp>>> {
  try {
    return await invokeBracketSheetWebApp(config.webAppUrl as string, body);
  } catch (error) {
    throw new ApiError(
      502,
      error instanceof Error ? error.message : 'Web App Google Apps Script gagal dihubungi.',
      'sheet_webapp_error',
    );
  }
}

function withLastExport(
  settings: Record<string, unknown>,
  exportedAt: string,
): Record<string, unknown> {
  const current = readBracketSheetConfig(settings);
  return {
    ...settings,
    bracketSheet: {
      spreadsheetUrl: current.spreadsheetUrl,
      webAppUrl: current.webAppUrl,
      token: current.token,
      lastExportAt: exportedAt,
      updatedAt: exportedAt,
    },
  };
}

function responseFor(
  config: BracketSheetWebAppConfig,
  plan: ReturnType<typeof buildBracketSheetPlan>,
  result: Awaited<ReturnType<typeof invokeBracketSheetWebApp>>,
) {
  const spreadsheetUrl = result.spreadsheetUrl ?? config.spreadsheetUrl ?? null;
  const gid = typeof result.gid === 'number' ? result.gid : null;
  return {
    ok: true,
    sheetName: result.sheetName ?? plan.sheetName,
    gid,
    spreadsheetUrl,
    sheetUrl: sheetUrlForGid(spreadsheetUrl, gid),
  };
}

const bracketSheetConfigSchema = z.object({
  spreadsheetUrl: z.string().trim().max(600).optional().nullable(),
  webAppUrl: z.string().trim().max(1200).optional().nullable(),
  token: z.string().trim().max(200).optional().nullable(),
});

function normalizeSpreadsheetUrl(value: string | null | undefined): string | null {
  const clean = value?.trim();
  if (!clean) return null;
  let url: URL;
  try {
    url = new URL(clean);
  } catch {
    badRequest('Link spreadsheet tidak valid.');
  }
  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com') {
    badRequest('Link spreadsheet harus berupa URL Google Sheets (docs.google.com).');
  }
  if (!url.pathname.startsWith('/spreadsheets/d/')) {
    badRequest('Link spreadsheet tidak mengenali ID spreadsheet.');
  }
  return clean;
}

function normalizeWebAppUrl(value: string | null | undefined): string | null {
  const clean = value?.trim();
  if (!clean) return null;
  let url: URL;
  try {
    url = new URL(clean);
  } catch {
    badRequest('URL Web App tidak valid.');
  }
  const isLocal =
    url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  if (!isLocal && (url.protocol !== 'https:' || url.hostname !== 'script.google.com')) {
    badRequest('URL Web App harus dari script.google.com (atau localhost saat pengembangan).');
  }
  if (!url.pathname.includes('/macros/s/')) {
    badRequest('URL Web App tidak valid. Gunakan URL deployment yang berakhiran /exec.');
  }
  return clean;
}

export async function exportRoutes(app: FastifyInstance): Promise<void> {
  // ------------------------------------------------------ integration config
  app.get('/competitions/:id/bracket-sheet', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    const access = await requireCompetitionAccess(db, request.user.sub, id);
    const [competition] = await db
      .select({ id: competitions.id, settings: competitions.settings })
      .from(competitions)
      .where(eq(competitions.id, id))
      .limit(1);
    if (!competition) notFound('Kompetisi tidak ditemukan.');
    const config = readBracketSheetConfig(competition.settings);
    return {
      config: {
        ...config,
        // The shared token is only exposed to the competition owner (or a super admin).
        token: access.canManage ? config.token : null,
        hasToken: Boolean(config.token),
        configured: Boolean(config.webAppUrl),
      },
      canManage: access.canManage,
    };
  });

  app.put('/competitions/:id/bracket-sheet', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const body = bracketSheetConfigSchema.parse(request.body ?? {});
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id, {
      ownerOnly: true,
      forbiddenMessage: 'Hanya pemilik kompetisi yang dapat mengatur integrasi Google Sheets.',
    });
    const [competition] = await db
      .select({ id: competitions.id, settings: competitions.settings })
      .from(competitions)
      .where(eq(competitions.id, id))
      .limit(1);
    if (!competition) notFound('Kompetisi tidak ditemukan.');

    const current = readBracketSheetConfig(competition.settings);
    const now = new Date().toISOString();
    const spreadsheetUrl =
      body.spreadsheetUrl !== undefined
        ? normalizeSpreadsheetUrl(body.spreadsheetUrl)
        : current.spreadsheetUrl;
    const webAppUrl =
      body.webAppUrl !== undefined ? normalizeWebAppUrl(body.webAppUrl) : current.webAppUrl;
    const token = body.token !== undefined ? body.token?.trim() || null : current.token;

    const settings: Record<string, unknown> = {
      ...competition.settings,
      bracketSheet: {
        spreadsheetUrl,
        webAppUrl,
        token,
        lastExportAt: webAppUrl ? current.lastExportAt : null,
        updatedAt: now,
      },
    };
    const [updated] = await db
      .update(competitions)
      .set({ settings })
      .where(eq(competitions.id, id))
      .returning({ settings: competitions.settings });
    return { config: readBracketSheetConfig(updated.settings), canManage: true };
  });

  app.post(
    '/competitions/:id/bracket-sheet/test',
    { preHandler: app.authenticate },
    async (request) => {
      const { id } = request.params as { id: string };
      const db = await getDb();
      await requireCompetitionAccess(db, request.user.sub, id, {
        ownerOnly: true,
        forbiddenMessage: 'Hanya pemilik kompetisi yang dapat menguji integrasi Google Sheets.',
      });
      const [competition] = await db
        .select()
        .from(competitions)
        .where(eq(competitions.id, id))
        .limit(1);
      if (!competition) notFound('Kompetisi tidak ditemukan.');
      const config = configFor(competition);
      const result = await callWebApp(config, {
        action: 'ping',
        token: config.token,
      });
      return {
        ok: true,
        spreadsheetName: result.spreadsheetName ?? null,
        spreadsheetUrl: result.spreadsheetUrl ?? config.spreadsheetUrl ?? null,
        time: result.time ?? null,
      };
    },
  );

  // --------------------------------------------------------------- one event
  app.post('/events/:id/export/sheets', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    await requireEventAccess(db, request.user.sub, id);
    const [row] = await db
      .select({ event: events, competition: competitions })
      .from(events)
      .innerJoin(competitions, eq(events.competitionId, competitions.id))
      .where(eq(events.id, id))
      .limit(1);
    if (!row) notFound('Nomor pertandingan tidak ditemukan.');

    const config = configFor(row.competition);
    const data = await loadEventData(db, row.event);
    const plan = planFor(row.competition, data);
    const result = await callWebApp(config, {
      action: 'export',
      token: config.token,
      competition: { name: row.competition.name, logoUrl: row.competition.logoUrl },
      plan,
    });

    const exportedAt = new Date().toISOString();
    await db
      .update(competitions)
      .set({ settings: withLastExport(row.competition.settings, exportedAt) })
      .where(eq(competitions.id, row.competition.id));

    return responseFor(config, plan, result);
  });

  // ---------------------------------------------------------- every event
  app.post(
    '/competitions/:id/export/sheets',
    { preHandler: app.authenticate },
    async (request) => {
      const { id } = request.params as { id: string };
      const db = await getDb();
      await requireCompetitionAccess(db, request.user.sub, id);
      const [competition] = await db
        .select()
        .from(competitions)
        .where(eq(competitions.id, id))
        .limit(1);
      if (!competition) notFound('Kompetisi tidak ditemukan.');

      const config = configFor(competition);
      const eventRows = await db
        .select()
        .from(events)
        .where(eq(events.competitionId, id))
        .orderBy(asc(events.sortOrder), asc(events.createdAt));

      const sheets: Array<{
        eventId: string;
        eventName: string;
        sheetName: string;
        gid: number | null;
        sheetUrl: string | null;
      }> = [];
      const failed: Array<{ eventId: string; eventName: string; error: string }> = [];
      let spreadsheetUrl = config.spreadsheetUrl;

      for (const event of eventRows) {
        try {
          const data = await loadEventData(db, event);
          const plan = planFor(competition, data);
          const result = await callWebApp(config, {
            action: 'export',
            token: config.token,
            competition: { name: competition.name, logoUrl: competition.logoUrl },
            plan,
          });
          const response = responseFor(config, plan, result);
          spreadsheetUrl = response.spreadsheetUrl;
          sheets.push({
            eventId: event.id,
            eventName: event.name,
            sheetName: response.sheetName,
            gid: response.gid,
            sheetUrl: response.sheetUrl,
          });
        } catch (error) {
          failed.push({
            eventId: event.id,
            eventName: event.name,
            error: error instanceof Error ? error.message : 'Gagal mengekspor nomor ini.',
          });
        }
      }

      if (sheets.length === 0 && failed.length > 0) {
        throw new ApiError(
          502,
          `Semua nomor gagal diekspor. ${failed[0]?.error ?? 'Periksa integrasi Google Sheets.'}`,
          'sheet_webapp_error',
        );
      }

      if (sheets.length > 0) {
        const exportedAt = new Date().toISOString();
        await db
          .update(competitions)
          .set({ settings: withLastExport(competition.settings, exportedAt) })
          .where(eq(competitions.id, id));
      }

      return {
        ok: true,
        exported: sheets.length,
        failed,
        sheets,
        spreadsheetUrl,
      };
    },
  );
}
