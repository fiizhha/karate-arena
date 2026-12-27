import bcrypt from 'bcryptjs';
import { and, eq, sql } from 'drizzle-orm';
import type { BracketMatchSeed, DrawEntryInput } from '@karate/core';
import { buildMatches, completeMatch, drawSlots as drawBracketSlots, settleMatches } from '@karate/core';
import { env } from '../env';
import { getDb, type Db } from './index';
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
  users,
} from './schema';
import { hashToken, newId, pairingCode } from '../lib/ids';
import { REFERENCE_LAYOUT_SETTING } from '../lib/draw-layout';

const SLUG = 'piala-kemenag-bkc-2026';

const KATA_ATHLETES: Array<[string, string]> = [
  ['AFIQA KHAIRUNNISA', 'ISHOKUIKI'],
  ['YASMINE ARUMI FERDIAN', 'DOJO UNIS'],
  ['RAYNATTA ALYSHA RAJABA', 'MIN 6 TANGERANG'],
  ['SOFIA DEWINA NUR MARYAM', 'ALLAYYINAH KARATE TEAM'],
  ['AYSHA ANINDYA INARA WANDAPUTRI', 'HIKARI'],
  ['BILQIS RASENDRIYA SETIADI', 'MIN 5 LEGOK'],
  ['HANA FAIQIHAH NURFAUZI', 'MIN 5 LEGOK'],
  ['MAULIDA RIZQIA', 'MIN 5 LEGOK'],
  ['NISA ALYA FAIHANAH', 'MIN 5 LEGOK'],
  ['JIHAN TALITA HAKAMA', 'MIN 5 LEGOK'],
  ['VIANNI WONOLA', 'SERUT'],
];

const KUMITE_U30_PUTRA: Array<[string, string]> = [
  ['RAFI AHMAD FADILLAH', 'HIKARI'],
  ['BAGAS PRATAMA', 'DOJO UNIS'],
  ['M. ALWI SYAHPUTRA', 'ISHOKUIKI'],
  ['FARHAN NUR HIDAYAT', 'MIN 5 LEGOK'],
  ['RIZKY MAULANA', 'SERUT'],
  ['ANDIKA WIJAYA', 'MIN 6 TANGERANG'],
  ['GILANG RAMADHAN', 'ALLAYYINAH KARATE TEAM'],
  ['SYAIFUL BAHRI', 'HIKARI'],
  ['DIMAS ARDIANSYAH', 'DOJO UNIS'],
  ['HAIKAL FADHIL', 'MIN 5 LEGOK'],
];

const KUMITE_U35_PUTRI: Array<[string, string]> = [
  ['NAJWA AULIA', 'HIKARI'],
  ['SALSABILA PUTRI', 'MIN 5 LEGOK'],
  ['KHAIRA ZAHRA', 'ISHOKUIKI'],
  ['ANINDYA PUTRI', 'DOJO UNIS'],
  ['FATIMAH AZ ZAHRA', 'MIN 6 TANGERANG'],
  ['CINTA RAMADHANI', 'SERUT'],
  ['MUTIARA SARI', 'ALLAYYINAH KARATE TEAM'],
  ['ZAHRA NUR FADILLAH', 'HIKARI'],
];

const KUMITE_O35_PUTRA: Array<[string, string]> = [
  ['YOGA SAPUTRA', 'HIKARI'],
  ['ARIF BUDIMAN', 'DOJO UNIS'],
  ['FAJAR NUGRAHA', 'ISHOKUIKI'],
  ['RENDI KURNIAWAN', 'MIN 5 LEGOK'],
  ['TEGAR PANGESTU', 'SERUT'],
  ['ILHAM MAULANA', 'MIN 6 TANGERANG'],
];

interface SeedContext {
  db: Db;
  competitionId: string;
  contingentIds: Map<string, string>;
}

async function ensureContingent(ctx: SeedContext, name: string): Promise<string> {
  const existing = ctx.contingentIds.get(name);
  if (existing) return existing;
  const id = newId();
  await ctx.db.insert(contingents).values({
    id,
    competitionId: ctx.competitionId,
    name,
    shortName: name.length > 18 ? name.slice(0, 18) : name,
  });
  ctx.contingentIds.set(name, id);
  return id;
}

async function createAthlete(
  ctx: SeedContext,
  name: string,
  contingent: string,
  gender?: string,
): Promise<string> {
  const id = newId();
  const contingentId = await ensureContingent(ctx, contingent);
  await ctx.db.insert(athletes).values({
    id,
    competitionId: ctx.competitionId,
    contingentId,
    name,
    gender: gender ?? null,
  });
  return id;
}

async function createDraw(
  ctx: SeedContext,
  eventId: string,
  event: {
    thirdPlaceMode?: string;
    bracketSize?: number | null;
  },
  entryRows: Array<{
    entryId: string;
    athleteId: string;
    name: string;
    contingent: string;
    contingentId: string | null;
  }>,
  options: { completeOne?: boolean; markLive?: boolean } = {},
): Promise<void> {
  const inputs: DrawEntryInput[] = entryRows.map((entry) => ({
    entryId: entry.entryId,
    athleteId: entry.athleteId,
    name: entry.name,
    contingent: entry.contingent,
    contingentId: entry.contingentId,
    seed: null,
  }));
  const result = drawBracketSlots(inputs, {
    size: event.bracketSize ?? undefined,
    separateClubs: true,
  });
  const drawId = newId();
  await ctx.db.insert(draws).values({
    id: drawId,
    eventId,
    version: 1,
    status: 'published',
    method: 'random',
    settings: {
      separateClubs: true,
      byeBlue: true,
      byeBottom: true,
      [REFERENCE_LAYOUT_SETTING]: true,
    },
    publishedAt: new Date(),
  });
  await ctx.db.insert(drawSlots).values(
    result.slots.map((slot) => ({
      id: newId(),
      drawId,
      position: slot.position,
      entryId: slot.entry?.entryId ?? null,
    })),
  );

  let seeds: BracketMatchSeed[] = settleMatches(
    buildMatches(result.slots, { bronzeMatch: event.thirdPlaceMode === 'bronze_match' }),
    { naturalProgression: true },
  );

  let completedMatchNo: number | null = null;
  if (options.completeOne) {
    const ready = seeds.find((m) => !m.isBronze && m.status === 'ready');
    if (ready?.a && ready.b) {
      seeds = completeMatch(seeds, ready.matchNo, ready.a.entryId, 3, 0, { naturalProgression: true });
      completedMatchNo = ready.matchNo;
    }
  }

  let liveMatchNo: number | null = null;
  if (options.markLive) {
    const ready = seeds.find((m) => !m.isBronze && m.status === 'ready' && m.matchNo !== completedMatchNo);
    if (ready) {
      ready.status = 'live';
      liveMatchNo = ready.matchNo;
    }
  }

  await ctx.db.insert(matches).values(
    seeds.map((seed) => ({
      id: newId(),
      drawId,
      eventId,
      round: seed.round,
      index: seed.index,
      matchNo: seed.matchNo,
      isBronze: Boolean(seed.isBronze),
      entryAId: seed.a?.entryId ?? null,
      entryBId: seed.b?.entryId ?? null,
      winnerEntryId: seed.winner?.entryId ?? null,
      loserEntryId: seed.loser?.entryId ?? null,
      scoreA: seed.scoreA ?? null,
      scoreB: seed.scoreB ?? null,
      status: seed.status,
      startedAt: seed.matchNo === liveMatchNo ? new Date() : null,
      completedAt: seed.matchNo === completedMatchNo ? new Date() : null,
      updatedAt: new Date(),
    })),
  );

  await ctx.db
    .update(events)
    .set({ status: options.completeOne ? 'running' : 'drawn', bracketSize: result.bracketSize })
    .where(eq(events.id, eventId));
}

async function createEventWithEntries(
  ctx: SeedContext,
  event: {
    name: string;
    discipline: 'kata' | 'kumite';
    gender: 'male' | 'female' | 'mixed';
    ageGroup: string;
    weightClass?: string | null;
    kataMode?: 'wkf' | 'flag';
    judgesCount?: number;
    matchDurationSec?: number;
    bracketSize?: number | null;
    thirdPlaceMode?: 'two_bronze' | 'bronze_match';
    sortOrder: number;
  },
  roster: Array<[string, string]>,
  drawOptions?: { completeOne?: boolean; markLive?: boolean } | null,
): Promise<void> {
  const eventId = newId();
  await ctx.db.insert(events).values({
    id: eventId,
    competitionId: ctx.competitionId,
    name: event.name,
    discipline: event.discipline,
    gender: event.gender,
    ageGroup: event.ageGroup,
    weightClass: event.weightClass ?? null,
    bracketSize: event.bracketSize ?? null,
    thirdPlaceMode: event.thirdPlaceMode ?? 'two_bronze',
    kataMode: event.kataMode ?? 'wkf',
    judgesCount: event.judgesCount ?? 5,
    matchDurationSec: event.matchDurationSec ?? 180,
    status: 'open',
    sortOrder: event.sortOrder,
  });

  const entryRows: Array<{
    entryId: string;
    athleteId: string;
    name: string;
    contingent: string;
    contingentId: string | null;
  }> = [];
  for (const [name, contingent] of roster) {
    const athleteId = await createAthlete(ctx, name, contingent, event.gender === 'mixed' ? undefined : event.gender);
    const entryId = newId();
    await ctx.db.insert(entries).values({ id: entryId, eventId, athleteId });
    entryRows.push({
      entryId,
      athleteId,
      name,
      contingent,
      contingentId: ctx.contingentIds.get(contingent) ?? null,
    });
  }

  if (drawOptions) {
    await createDraw(ctx, eventId, event, entryRows, drawOptions);
  }
}

export async function seedAdmin(handle: Db): Promise<void> {
  const existing = await handle
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, env.adminEmail))
    .limit(1);
  if (existing.length > 0) return;
  await handle.insert(users).values({
    id: newId(),
    name: env.adminName,
    email: env.adminEmail,
    passwordHash: bcrypt.hashSync(env.adminPassword, 10),
    role: 'super_admin',
  });
}

/**
 * Ensure every competition has an owner. Competitions created before
 * per-competition ownership existed (or seeded directly) fall back to the
 * earliest super admin so nothing becomes inaccessible.
 */
export async function ensureCompetitionOwners(handle: Db): Promise<void> {
  await handle.execute(sql`
    INSERT INTO competition_members (competition_id, user_id, role)
    SELECT c.id, u.id, 'owner'
    FROM competitions c
    CROSS JOIN LATERAL (
      SELECT id FROM users WHERE role IN ('super_admin', 'admin') ORDER BY created_at ASC, id ASC LIMIT 1
    ) AS u
    WHERE NOT EXISTS (
      SELECT 1 FROM competition_members m WHERE m.competition_id = c.id AND m.role = 'owner'
    )
    ON CONFLICT (competition_id, user_id) DO NOTHING
  `);
}

export async function seedDemo(handle: Db): Promise<void> {
  const existing = await handle
    .select({ id: competitions.id })
    .from(competitions)
    .where(eq(competitions.slug, SLUG))
    .limit(1);
  if (existing.length > 0) return;

  const competitionId = newId();
  await handle.insert(competitions).values({
    id: competitionId,
    slug: SLUG,
    name: 'Piala Kementerian Agama BKC Kab. Tangerang 2026',
    venue: 'GOR BKC Kabupaten Tangerang',
    city: 'Tangerang',
    organizer: 'BKC Kabupaten Tangerang',
    startDate: '2026-02-14',
    endDate: '2026-02-15',
    status: 'running',
    settings: { publicLive: true },
  });

  const ctx: SeedContext = { db: handle, competitionId, contingentIds: new Map() };

  await createEventWithEntries(
    ctx,
    {
      name: 'PRA PEMULA KATA PERORANGAN PUTRI',
      discipline: 'kata',
      gender: 'female',
      ageGroup: 'PRA PEMULA',
      kataMode: 'wkf',
      judgesCount: 5,
      bracketSize: 16,
      sortOrder: 1,
    },
    KATA_ATHLETES,
    {},
  );

  await createEventWithEntries(
    ctx,
    {
      name: 'PRA PEMULA KUMITE -30 KG PUTRA',
      discipline: 'kumite',
      gender: 'male',
      ageGroup: 'PRA PEMULA',
      weightClass: '-30 kg',
      bracketSize: 16,
      matchDurationSec: 120,
      sortOrder: 2,
    },
    KUMITE_U30_PUTRA,
    { completeOne: true, markLive: true },
  );

  await createEventWithEntries(
    ctx,
    {
      name: 'PRA PEMULA KUMITE -35 KG PUTRI',
      discipline: 'kumite',
      gender: 'female',
      ageGroup: 'PRA PEMULA',
      weightClass: '-35 kg',
      bracketSize: 8,
      matchDurationSec: 120,
      sortOrder: 3,
    },
    KUMITE_U35_PUTRI,
    null,
  );

  await createEventWithEntries(
    ctx,
    {
      name: 'PRA PEMULA KUMITE +35 KG PUTRA',
      discipline: 'kumite',
      gender: 'male',
      ageGroup: 'PRA PEMULA',
      weightClass: '+35 kg',
      bracketSize: 8,
      matchDurationSec: 120,
      sortOrder: 4,
    },
    KUMITE_O35_PUTRA,
    null,
  );

  const tatami1Token = 'dev_tatami_1';
  await handle.insert(devices).values([
    {
      id: newId(),
      competitionId,
      name: 'Tatami 1',
      tatami: 1,
      pairingCode: pairingCode(),
      tokenHash: hashToken(tatami1Token),
      status: 'paired',
      lastSeenAt: new Date(),
    },
    {
      id: newId(),
      competitionId,
      name: 'Tatami 2',
      tatami: 2,
      pairingCode: pairingCode(),
      status: 'unpaired',
    },
  ]);

  await ensureCompetitionOwners(handle);
  console.log(`[seed] demo competition ready: /kompetisi/${SLUG}`);
}

export async function seedAll(): Promise<void> {
  const handle = await getDb();
  await seedAdmin(handle);
  if (env.seedDemo) await seedDemo(handle);
  await ensureCompetitionOwners(handle);
  const [demo] = await handle
    .select({ id: competitions.id })
    .from(competitions)
    .where(eq(competitions.slug, SLUG))
    .limit(1);
  if (demo) {
    const [paired] = await handle
      .select({ code: devices.pairingCode, name: devices.name })
      .from(devices)
      .where(and(eq(devices.competitionId, demo.id), eq(devices.status, 'unpaired')))
      .limit(1);
    if (paired) console.log(`[seed] device pairing code (${paired.name}): ${paired.code}`);
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/db/seed.ts')) {
  const { ensureSchema, closeDb } = await import('./index');
  const handle = await getDb();
  await ensureSchema(handle);
  await seedAll();
  await closeDb();
}
