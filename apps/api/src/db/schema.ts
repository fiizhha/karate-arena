import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  // Global role: 'super_admin' (full access to every competition), 'owner'
  // (may create one competition of their own), or 'user' (competition Admin;
  // access is granted per competition through competition_members).
  role: text('role').notNull().default('user'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const competitions = pgTable(
  'competitions',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    venue: text('venue'),
    city: text('city'),
    organizer: text('organizer'),
    startDate: text('start_date'),
    endDate: text('end_date'),
    logoUrl: text('logo_url'),
    status: text('status').notNull().default('draft'),
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    slugUnique: uniqueIndex('competitions_slug_uq').on(table.slug),
  }),
);

export const contingents = pgTable(
  'contingents',
  {
    id: text('id').primaryKey(),
    competitionId: text('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    shortName: text('short_name'),
    color: text('color'),
    logoUrl: text('logo_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    competitionNameUnique: uniqueIndex('contingents_competition_name_uq').on(
      table.competitionId,
      table.name,
    ),
    competitionIdx: index('contingents_competition_idx').on(table.competitionId),
  }),
);

export const events = pgTable(
  'events',
  {
    id: text('id').primaryKey(),
    competitionId: text('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    code: text('code'),
    discipline: text('discipline').notNull().default('kata'),
    gender: text('gender').notNull().default('mixed'),
    ageGroup: text('age_group'),
    weightClass: text('weight_class'),
    bracketSize: integer('bracket_size'),
    thirdPlaceMode: text('third_place_mode').notNull().default('two_bronze'),
    kataMode: text('kata_mode').notNull().default('wkf'),
    matchDurationSec: integer('match_duration_sec').notNull().default(180),
    judgesCount: integer('judges_count').notNull().default(5),
    tatami: integer('tatami'),
    status: text('status').notNull().default('draft'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    competitionIdx: index('events_competition_idx').on(table.competitionId),
    tatamiIdx: index('events_tatami_idx').on(table.competitionId, table.tatami),
  }),
);

export const athletes = pgTable(
  'athletes',
  {
    id: text('id').primaryKey(),
    competitionId: text('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    contingentId: text('contingent_id').references(() => contingents.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    gender: text('gender'),
    birthDate: text('birth_date'),
    weight: text('weight'),
    bibNo: integer('bib_no'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    competitionIdx: index('athletes_competition_idx').on(table.competitionId),
    nameIdx: index('athletes_name_idx').on(table.name),
  }),
);

export const entries = pgTable(
  'entries',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    athleteId: text('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    seed: integer('seed'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    eventAthleteUnique: uniqueIndex('entries_event_athlete_uq').on(table.eventId, table.athleteId),
    eventIdx: index('entries_event_idx').on(table.eventId),
  }),
);

export const draws = pgTable(
  'draws',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    version: integer('version').notNull().default(1),
    status: text('status').notNull().default('draft'),
    method: text('method').notNull().default('random'),
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
  },
  (table) => ({
    eventIdx: index('draws_event_idx').on(table.eventId),
  }),
);

export const drawSlots = pgTable(
  'draw_slots',
  {
    id: text('id').primaryKey(),
    drawId: text('draw_id')
      .notNull()
      .references(() => draws.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    entryId: text('entry_id').references(() => entries.id, { onDelete: 'set null' }),
  },
  (table) => ({
    drawPositionUnique: uniqueIndex('draw_slots_draw_position_uq').on(table.drawId, table.position),
    drawIdx: index('draw_slots_draw_idx').on(table.drawId),
  }),
);

export const matches = pgTable(
  'matches',
  {
    id: text('id').primaryKey(),
    drawId: text('draw_id')
      .notNull()
      .references(() => draws.id, { onDelete: 'cascade' }),
    eventId: text('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    round: integer('round_index').notNull(),
    index: integer('match_index').notNull(),
    matchNo: integer('match_no').notNull(),
    isBronze: boolean('is_bronze').notNull().default(false),
    entryAId: text('entry_a_id').references(() => entries.id, { onDelete: 'set null' }),
    entryBId: text('entry_b_id').references(() => entries.id, { onDelete: 'set null' }),
    winnerEntryId: text('winner_entry_id').references(() => entries.id, { onDelete: 'set null' }),
    loserEntryId: text('loser_entry_id').references(() => entries.id, { onDelete: 'set null' }),
    scoreA: integer('score_a'),
    scoreB: integer('score_b'),
    status: text('status').notNull().default('pending'),
    tatami: integer('tatami'),
    orderNo: integer('order_no'),
    result: jsonb('result').$type<Record<string, unknown>>(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    drawIdx: index('matches_draw_idx').on(table.drawId),
    eventIdx: index('matches_event_idx').on(table.eventId),
    tatamiIdx: index('matches_tatami_idx').on(table.eventId, table.tatami),
    matchNoIdx: index('matches_match_no_idx').on(table.drawId, table.matchNo),
  }),
);

export const results = pgTable(
  'results',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    entryId: text('entry_id')
      .notNull()
      .references(() => entries.id, { onDelete: 'cascade' }),
    rank: integer('rank_no').notNull(),
    medal: text('medal'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    eventEntryUnique: uniqueIndex('results_event_entry_uq').on(table.eventId, table.entryId),
    eventIdx: index('results_event_idx').on(table.eventId),
  }),
);

export const devices = pgTable(
  'devices',
  {
    id: text('id').primaryKey(),
    competitionId: text('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    tatami: integer('tatami').notNull().default(1),
    pairingCode: text('pairing_code').notNull(),
    tokenHash: text('token_hash'),
    status: text('status').notNull().default('unpaired'),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    pairingUnique: uniqueIndex('devices_pairing_code_uq').on(table.pairingCode),
    competitionIdx: index('devices_competition_idx').on(table.competitionId),
    tokenIdx: index('devices_token_idx').on(table.tokenHash),
  }),
);

export const competitionMembers = pgTable(
  'competition_members',
  {
    competitionId: text('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('admin'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.competitionId, table.userId] }),
    userIdx: index('competition_members_user_idx').on(table.userId),
    // Each competition has exactly one owner.
    oneOwner: uniqueIndex('competition_members_one_owner_uq')
      .on(table.competitionId)
      .where(sql`role = 'owner'`),
  }),
);

export const competitionInvitations = pgTable(
  'competition_invitations',
  {
    id: text('id').primaryKey(),
    competitionId: text('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: text('role').notNull().default('admin'),
    tokenHash: text('token_hash').notNull(),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    acceptedBy: text('accepted_by').references(() => users.id, { onDelete: 'set null' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    tokenUnique: uniqueIndex('competition_invitations_token_uq').on(table.tokenHash),
    competitionIdx: index('competition_invitations_competition_idx').on(table.competitionId),
  }),
);

/**
 * Account-level invitations that create (or promote) an Owner account. Unlike
 * competition_invitations these are not tied to a competition: the invited
 * person gets the right to create one competition of their own.
 */
export const accountInvitations = pgTable(
  'account_invitations',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    tokenHash: text('token_hash').notNull(),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    acceptedBy: text('accepted_by').references(() => users.id, { onDelete: 'set null' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    tokenUnique: uniqueIndex('account_invitations_token_uq').on(table.tokenHash),
    emailIdx: index('account_invitations_email_idx').on(table.email),
  }),
);

export type UserRow = typeof users.$inferSelect;
export type CompetitionRow = typeof competitions.$inferSelect;
export type CompetitionMemberRow = typeof competitionMembers.$inferSelect;
export type CompetitionInvitationRow = typeof competitionInvitations.$inferSelect;
export type AccountInvitationRow = typeof accountInvitations.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type AthleteRow = typeof athletes.$inferSelect;
export type ContingentRow = typeof contingents.$inferSelect;
export type EntryRow = typeof entries.$inferSelect;
export type DrawRow = typeof draws.$inferSelect;
export type MatchRow = typeof matches.$inferSelect;
export type DeviceRow = typeof devices.$inferSelect;
export type ResultRow = typeof results.$inferSelect;
