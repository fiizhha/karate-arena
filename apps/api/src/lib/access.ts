import { and, eq } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { Db } from '../db';
import {
  athletes,
  competitionMembers,
  competitions,
  contingents,
  devices,
  entries,
  events,
  matches,
  users,
} from '../db/schema';
import { forbidden, notFound, unauthorized } from './http';

export type MemberRole = 'owner' | 'admin';
/** Role used for UI/authorization: a super admin always acts as an owner. */
export type CompetitionRole = 'owner' | 'admin' | 'super_admin';

export interface CompetitionAccess {
  competitionId: string;
  role: CompetitionRole;
  /** True when the user may perform owner-only actions for this competition. */
  canManage: boolean;
  isSuperAdmin: boolean;
}

export interface AccessOptions {
  /** Reject competition admins (non-owners) with 403. Super admins always pass. */
  ownerOnly?: boolean;
  /** 404 message used for both missing resources and resources outside the user's competitions. */
  notFoundMessage?: string;
  forbiddenMessage?: string;
}

/**
 * Legacy global `admin` accounts are treated as super admins so databases that
 * have not been migrated yet keep working during rollout.
 */
export function isSuperAdminRole(role: string | null | undefined): boolean {
  return role === 'super_admin' || role === 'admin';
}

export async function requireSuperAdmin(db: Db, userId: string): Promise<void> {
  const [user] = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) unauthorized();
  if (!isSuperAdminRole(user.role)) {
    forbidden('Hanya super admin yang dapat melakukan aksi ini.');
  }
}

/**
 * Resolve the current user's effective access to one competition. Global role
 * and membership are read from the database on every request so role changes
 * and member removal take effect immediately.
 */
export async function requireCompetitionAccess(
  db: Db,
  userId: string,
  competitionId: string,
  options: AccessOptions = {},
): Promise<CompetitionAccess> {
  const notFoundMessage = options.notFoundMessage ?? 'Kompetisi tidak ditemukan.';
  const [user] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) unauthorized();

  if (isSuperAdminRole(user.role)) {
    const [competition] = await db
      .select({ id: competitions.id })
      .from(competitions)
      .where(eq(competitions.id, competitionId))
      .limit(1);
    if (!competition) notFound(notFoundMessage);
    return {
      competitionId,
      role: 'super_admin',
      canManage: true,
      isSuperAdmin: true,
    };
  }

  const [row] = await db
    .select({ competitionId: competitions.id, memberRole: competitionMembers.role })
    .from(competitions)
    .innerJoin(
      competitionMembers,
      and(
        eq(competitionMembers.competitionId, competitions.id),
        eq(competitionMembers.userId, userId),
      ),
    )
    .where(eq(competitions.id, competitionId))
    .limit(1);
  if (!row) notFound(notFoundMessage);

  const role: MemberRole = row.memberRole === 'owner' ? 'owner' : 'admin';
  if (options.ownerOnly && role !== 'owner') {
    forbidden(
      options.forbiddenMessage ?? 'Hanya pemilik kompetisi yang dapat melakukan aksi ini.',
    );
  }
  return {
    competitionId,
    role,
    canManage: role === 'owner',
    isSuperAdmin: false,
  };
}

/** Event -> competition lookup. Returns null when the event does not exist. */
export async function eventCompetitionId(db: Db, eventId: string): Promise<string | null> {
  const [row] = await db
    .select({ competitionId: events.competitionId })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  return row?.competitionId ?? null;
}

export async function requireEventAccess(
  db: Db,
  userId: string,
  eventId: string,
  options: AccessOptions = {},
): Promise<CompetitionAccess> {
  const competitionId = await eventCompetitionId(db, eventId);
  const notFoundMessage = options.notFoundMessage ?? 'Nomor pertandingan tidak ditemukan.';
  if (!competitionId) notFound(notFoundMessage);
  return requireCompetitionAccess(db, userId, competitionId, { ...options, notFoundMessage });
}

/** Match -> competition lookup. Returns null when the match does not exist. */
export async function matchCompetitionId(db: Db, matchId: string): Promise<string | null> {
  const [row] = await db
    .select({ competitionId: events.competitionId })
    .from(matches)
    .innerJoin(events, eq(matches.eventId, events.id))
    .where(eq(matches.id, matchId))
    .limit(1);
  return row?.competitionId ?? null;
}

export async function requireMatchAccess(
  db: Db,
  userId: string,
  matchId: string,
  options: AccessOptions = {},
): Promise<CompetitionAccess> {
  const competitionId = await matchCompetitionId(db, matchId);
  const notFoundMessage = options.notFoundMessage ?? 'Pertandingan tidak ditemukan.';
  if (!competitionId) notFound(notFoundMessage);
  return requireCompetitionAccess(db, userId, competitionId, { ...options, notFoundMessage });
}

export async function athleteCompetitionId(db: Db, athleteId: string): Promise<string | null> {
  const [row] = await db
    .select({ competitionId: athletes.competitionId })
    .from(athletes)
    .where(eq(athletes.id, athleteId))
    .limit(1);
  return row?.competitionId ?? null;
}

export async function requireAthleteAccess(
  db: Db,
  userId: string,
  athleteId: string,
  options: AccessOptions = {},
): Promise<CompetitionAccess> {
  const competitionId = await athleteCompetitionId(db, athleteId);
  const notFoundMessage = options.notFoundMessage ?? 'Atlet tidak ditemukan.';
  if (!competitionId) notFound(notFoundMessage);
  return requireCompetitionAccess(db, userId, competitionId, { ...options, notFoundMessage });
}

export async function contingentCompetitionId(
  db: Db,
  contingentId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ competitionId: contingents.competitionId })
    .from(contingents)
    .where(eq(contingents.id, contingentId))
    .limit(1);
  return row?.competitionId ?? null;
}

export async function requireContingentAccess(
  db: Db,
  userId: string,
  contingentId: string,
  options: AccessOptions = {},
): Promise<CompetitionAccess> {
  const competitionId = await contingentCompetitionId(db, contingentId);
  const notFoundMessage = options.notFoundMessage ?? 'Kontingen tidak ditemukan.';
  if (!competitionId) notFound(notFoundMessage);
  return requireCompetitionAccess(db, userId, competitionId, { ...options, notFoundMessage });
}

export interface EntryContext {
  entryId: string;
  eventId: string;
  competitionId: string;
}

export async function entryContext(db: Db, entryId: string): Promise<EntryContext | null> {
  const [row] = await db
    .select({ eventId: entries.eventId, competitionId: events.competitionId })
    .from(entries)
    .innerJoin(events, eq(entries.eventId, events.id))
    .where(eq(entries.id, entryId))
    .limit(1);
  return row ? { entryId, ...row } : null;
}

export async function requireEntryAccess(
  db: Db,
  userId: string,
  entryId: string,
  options: AccessOptions = {},
): Promise<CompetitionAccess & { eventId: string }> {
  const context = await entryContext(db, entryId);
  const notFoundMessage = options.notFoundMessage ?? 'Peserta tidak ditemukan.';
  if (!context) notFound(notFoundMessage);
  const access = await requireCompetitionAccess(db, userId, context.competitionId, {
    ...options,
    notFoundMessage,
  });
  return { ...access, eventId: context.eventId };
}

export async function deviceCompetitionId(db: Db, deviceId: string): Promise<string | null> {
  const [row] = await db
    .select({ competitionId: devices.competitionId })
    .from(devices)
    .where(eq(devices.id, deviceId))
    .limit(1);
  return row?.competitionId ?? null;
}

export async function requireDeviceAccess(
  db: Db,
  userId: string,
  deviceId: string,
  options: AccessOptions = {},
): Promise<CompetitionAccess> {
  const competitionId = await deviceCompetitionId(db, deviceId);
  const notFoundMessage = options.notFoundMessage ?? 'Perangkat tidak ditemukan.';
  if (!competitionId) notFound(notFoundMessage);
  return requireCompetitionAccess(db, userId, competitionId, { ...options, notFoundMessage });
}

/**
 * Operator-auth routes accept either a paired device token or a web JWT.
 * Devices stay scoped to their own competition; web users must be members of
 * the competition that owns the resource. Call this after checking
 * `assertDeviceScope` for device tokens.
 */
export async function assertOperatorCompetitionMembership(
  db: Db,
  request: FastifyRequest,
  competitionId: string,
  notFoundMessage?: string,
): Promise<void> {
  if (request.device) return;
  await requireCompetitionAccess(db, request.user.sub, competitionId, { notFoundMessage });
}
