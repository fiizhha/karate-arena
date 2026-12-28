import bcrypt from 'bcryptjs';
import { and, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { issueSession, publicUser } from '../auth';
import { getDb, type Db } from '../db';
import {
  accountInvitations,
  competitionInvitations,
  competitionMembers,
  competitions,
  users,
  type AccountInvitationRow,
  type CompetitionInvitationRow,
  type CompetitionRow,
} from '../db/schema';
import { isSuperAdminRole, requireCompetitionAccess, requireSuperAdmin } from '../lib/access';
import { ApiError, conflict, notFound } from '../lib/http';
import { hashToken, newId, newInvitationToken } from '../lib/ids';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const inviteSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Email tidak valid.')
    .transform((value) => value.toLowerCase()),
});

const acceptSchema = z.object({
  name: z.string().max(200).optional(),
  password: z.string().max(200).optional(),
});

const newAccountSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter.').max(120, 'Nama maksimal 120 karakter.'),
  password: z
    .string()
    .min(6, 'Password minimal 6 karakter.')
    .max(72, 'Password maksimal 72 karakter.'),
});

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function serializeInvitation(row: CompetitionInvitationRow) {
  const expiresAt = toDate(row.expiresAt);
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    expiresAt,
    createdAt: row.createdAt,
    expired: expiresAt.getTime() <= Date.now(),
  };
}

function serializeAccountInvitation(row: AccountInvitationRow) {
  const expiresAt = toDate(row.expiresAt);
  return {
    id: row.id,
    email: row.email,
    expiresAt,
    createdAt: row.createdAt,
    expired: expiresAt.getTime() <= Date.now(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; cause?: { code?: string } } | null;
  return candidate?.code === '23505' || candidate?.cause?.code === '23505';
}

/**
 * A token can point to either a competition invitation (join one competition
 * as Admin) or an account invitation (become an Owner who may create one
 * competition). Competition invitations are checked first; both tables keep
 * tokens hashed and unique.
 */
type ResolvedInvitation =
  | {
      kind: 'competition';
      invitation: CompetitionInvitationRow;
      competition: Pick<CompetitionRow, 'id' | 'slug' | 'name' | 'venue' | 'city' | 'status'>;
    }
  | { kind: 'owner'; invitation: AccountInvitationRow };

function invitationGoneMessage(kind: ResolvedInvitation['kind'], state: 'revoked' | 'expired'): string {
  if (kind === 'owner') {
    return state === 'revoked'
      ? 'Undangan ini sudah dicabut oleh super admin.'
      : 'Undangan ini sudah kedaluwarsa. Minta super admin membuat tautan baru.';
  }
  return state === 'revoked'
    ? 'Undangan ini sudah dicabut oleh pemilik kompetisi.'
    : 'Undangan ini sudah kedaluwarsa. Minta pemilik kompetisi membuat tautan baru.';
}

async function resolveInvitationByToken(db: Db, token: string): Promise<ResolvedInvitation> {
  const hash = hashToken(token);
  const [row] = await db
    .select({
      invitation: competitionInvitations,
      competitionId: competitions.id,
      competitionName: competitions.name,
      competitionSlug: competitions.slug,
      competitionVenue: competitions.venue,
      competitionCity: competitions.city,
      competitionStatus: competitions.status,
    })
    .from(competitionInvitations)
    .innerJoin(competitions, eq(competitionInvitations.competitionId, competitions.id))
    .where(eq(competitionInvitations.tokenHash, hash))
    .limit(1);

  if (row) {
    const invitation = row.invitation;
    if (invitation.revokedAt) {
      throw new ApiError(410, invitationGoneMessage('competition', 'revoked'), 'invitation_revoked');
    }
    if (invitation.acceptedAt) {
      throw new ApiError(410, 'Undangan ini sudah pernah digunakan.', 'invitation_accepted');
    }
    if (toDate(invitation.expiresAt).getTime() <= Date.now()) {
      throw new ApiError(410, invitationGoneMessage('competition', 'expired'), 'invitation_expired');
    }
    return {
      kind: 'competition',
      invitation,
      competition: {
        id: row.competitionId,
        slug: row.competitionSlug,
        name: row.competitionName,
        venue: row.competitionVenue,
        city: row.competitionCity,
        status: row.competitionStatus,
      },
    };
  }

  const [accountInvite] = await db
    .select()
    .from(accountInvitations)
    .where(eq(accountInvitations.tokenHash, hash))
    .limit(1);
  if (accountInvite) {
    if (accountInvite.revokedAt) {
      throw new ApiError(410, invitationGoneMessage('owner', 'revoked'), 'invitation_revoked');
    }
    if (accountInvite.acceptedAt) {
      throw new ApiError(410, 'Undangan ini sudah pernah digunakan.', 'invitation_accepted');
    }
    if (toDate(accountInvite.expiresAt).getTime() <= Date.now()) {
      throw new ApiError(410, invitationGoneMessage('owner', 'expired'), 'invitation_expired');
    }
    return { kind: 'owner', invitation: accountInvite };
  }

  throw new ApiError(
    404,
    'Undangan tidak ditemukan. Periksa kembali tautan yang Anda terima.',
    'invitation_not_found',
  );
}

/** Atomically consume an invitation; false when another request got there first. */
async function claimResolvedInvitation(db: Db, resolved: ResolvedInvitation): Promise<boolean> {
  const now = new Date();
  if (resolved.kind === 'competition') {
    const claimed = await db
      .update(competitionInvitations)
      .set({ acceptedAt: now })
      .where(
        and(
          eq(competitionInvitations.id, resolved.invitation.id),
          isNull(competitionInvitations.acceptedAt),
          isNull(competitionInvitations.revokedAt),
          gt(competitionInvitations.expiresAt, now),
        ),
      )
      .returning({ id: competitionInvitations.id });
    return claimed.length > 0;
  }
  const claimed = await db
    .update(accountInvitations)
    .set({ acceptedAt: now })
    .where(
      and(
        eq(accountInvitations.id, resolved.invitation.id),
        isNull(accountInvitations.acceptedAt),
        isNull(accountInvitations.revokedAt),
        gt(accountInvitations.expiresAt, now),
      ),
    )
    .returning({ id: accountInvitations.id });
  return claimed.length > 0;
}

async function markInvitationAccepted(
  db: Db,
  resolved: ResolvedInvitation,
  userId: string,
): Promise<void> {
  if (resolved.kind === 'competition') {
    await db
      .update(competitionInvitations)
      .set({ acceptedBy: userId })
      .where(eq(competitionInvitations.id, resolved.invitation.id));
    return;
  }
  await db
    .update(accountInvitations)
    .set({ acceptedBy: userId })
    .where(eq(accountInvitations.id, resolved.invitation.id));
}

/** Revoke every other pending invitation of the same kind for this email. */
async function revokeOtherInvitations(
  db: Db,
  resolved: ResolvedInvitation,
  email: string,
): Promise<void> {
  const now = new Date();
  if (resolved.kind === 'competition') {
    await db
      .update(competitionInvitations)
      .set({ revokedAt: now })
      .where(
        and(
          eq(competitionInvitations.competitionId, resolved.invitation.competitionId),
          eq(competitionInvitations.email, email),
          isNull(competitionInvitations.acceptedAt),
          isNull(competitionInvitations.revokedAt),
          ne(competitionInvitations.id, resolved.invitation.id),
        ),
      );
    return;
  }
  await db
    .update(accountInvitations)
    .set({ revokedAt: now })
    .where(
      and(
        eq(accountInvitations.email, email),
        isNull(accountInvitations.acceptedAt),
        isNull(accountInvitations.revokedAt),
        ne(accountInvitations.id, resolved.invitation.id),
      ),
    );
}

function invitationUrl(token: string): string {
  return `/undangan/${token}`;
}

export async function memberRoutes(app: FastifyInstance): Promise<void> {
  // ------------------------------------------------------ members & invites
  app.get('/competitions/:id/members', { preHandler: app.authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const db = await getDb();
    const access = await requireCompetitionAccess(db, request.user.sub, id);

    const members = await db
      .select({
        userId: competitionMembers.userId,
        name: users.name,
        email: users.email,
        role: competitionMembers.role,
        createdAt: competitionMembers.createdAt,
      })
      .from(competitionMembers)
      .innerJoin(users, eq(competitionMembers.userId, users.id))
      .where(eq(competitionMembers.competitionId, id))
      .orderBy(
        sql`CASE WHEN ${competitionMembers.role} = 'owner' THEN 0 ELSE 1 END`,
        competitionMembers.createdAt,
      );

    const invitationRows = access.canManage
      ? await db
          .select()
          .from(competitionInvitations)
          .where(
            and(
              eq(competitionInvitations.competitionId, id),
              isNull(competitionInvitations.acceptedAt),
              isNull(competitionInvitations.revokedAt),
            ),
          )
          .orderBy(desc(competitionInvitations.createdAt))
      : [];

    return {
      members,
      invitations: invitationRows.map(serializeInvitation),
      me: { role: access.role, canManage: access.canManage },
    };
  });

  app.post('/competitions/:id/invitations', { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = inviteSchema.parse(request.body ?? {});
    const db = await getDb();
    await requireCompetitionAccess(db, request.user.sub, id, {
      ownerOnly: true,
      forbiddenMessage: 'Hanya pemilik kompetisi yang dapat mengundang anggota.',
    });

    const email = body.email;
    const [existingMember] = await db
      .select({ userId: users.id })
      .from(competitionMembers)
      .innerJoin(users, eq(competitionMembers.userId, users.id))
      .where(
        and(eq(competitionMembers.competitionId, id), sql`lower(${users.email}) = ${email}`),
      )
      .limit(1);
    if (existingMember) {
      conflict('Email ini sudah menjadi anggota kompetisi.');
    }

    const now = new Date();
    // Only the freshest link for an email should work.
    await db
      .update(competitionInvitations)
      .set({ revokedAt: now })
      .where(
        and(
          eq(competitionInvitations.competitionId, id),
          eq(competitionInvitations.email, email),
          isNull(competitionInvitations.acceptedAt),
          isNull(competitionInvitations.revokedAt),
        ),
      );

    const token = newInvitationToken();
    const invitationId = newId();
    const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);
    const [created] = await db
      .insert(competitionInvitations)
      .values({
        id: invitationId,
        competitionId: id,
        email,
        role: 'admin',
        tokenHash: hashToken(token),
        createdBy: request.user.sub,
        expiresAt,
        createdAt: now,
      })
      .returning();
    reply.code(201);
    return {
      invitation: serializeInvitation(created),
      token,
      path: invitationUrl(token),
    };
  });

  app.post(
    '/competitions/:id/invitations/:invitationId/revoke',
    { preHandler: app.authenticate },
    async (request) => {
      const { id, invitationId } = request.params as { id: string; invitationId: string };
      const db = await getDb();
      await requireCompetitionAccess(db, request.user.sub, id, {
        ownerOnly: true,
        forbiddenMessage: 'Hanya pemilik kompetisi yang dapat mencabut undangan.',
      });
      const [invitation] = await db
        .select()
        .from(competitionInvitations)
        .where(
          and(
            eq(competitionInvitations.id, invitationId),
            eq(competitionInvitations.competitionId, id),
          ),
        )
        .limit(1);
      if (!invitation) notFound('Undangan tidak ditemukan.');
      if (invitation.acceptedAt) conflict('Undangan sudah diterima dan tidak dapat dicabut.');
      if (!invitation.revokedAt) {
        await db
          .update(competitionInvitations)
          .set({ revokedAt: new Date() })
          .where(eq(competitionInvitations.id, invitationId));
      }
      return { ok: true };
    },
  );

  app.post(
    '/competitions/:id/invitations/:invitationId/regenerate',
    { preHandler: app.authenticate },
    async (request) => {
      const { id, invitationId } = request.params as { id: string; invitationId: string };
      const db = await getDb();
      await requireCompetitionAccess(db, request.user.sub, id, {
        ownerOnly: true,
        forbiddenMessage: 'Hanya pemilik kompetisi yang dapat membuat ulang tautan undangan.',
      });
      const [invitation] = await db
        .select()
        .from(competitionInvitations)
        .where(
          and(
            eq(competitionInvitations.id, invitationId),
            eq(competitionInvitations.competitionId, id),
          ),
        )
        .limit(1);
      if (!invitation) notFound('Undangan tidak ditemukan.');
      if (invitation.acceptedAt) conflict('Undangan sudah diterima dan tidak dapat diperbarui.');
      if (invitation.revokedAt) {
        conflict('Undangan sudah dicabut. Buat undangan baru untuk email ini.');
      }
      const token = newInvitationToken();
      const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
      const [updated] = await db
        .update(competitionInvitations)
        .set({ tokenHash: hashToken(token), expiresAt })
        .where(eq(competitionInvitations.id, invitationId))
        .returning();
      return {
        invitation: serializeInvitation(updated),
        token,
        path: invitationUrl(token),
      };
    },
  );

  app.delete(
    '/competitions/:id/members/:userId',
    { preHandler: app.authenticate },
    async (request) => {
      const { id, userId } = request.params as { id: string; userId: string };
      const db = await getDb();
      await requireCompetitionAccess(db, request.user.sub, id, {
        ownerOnly: true,
        forbiddenMessage: 'Hanya pemilik kompetisi yang dapat menghapus anggota.',
      });
      const [member] = await db
        .select()
        .from(competitionMembers)
        .where(
          and(eq(competitionMembers.competitionId, id), eq(competitionMembers.userId, userId)),
        )
        .limit(1);
      if (!member) notFound('Anggota tidak ditemukan.');
      if (member.role === 'owner') {
        conflict('Pemilik kompetisi tidak dapat dihapus.');
      }
      await db
        .delete(competitionMembers)
        .where(
          and(eq(competitionMembers.competitionId, id), eq(competitionMembers.userId, userId)),
        );
      return { ok: true };
    },
  );

  // ------------------------------------------- owner invitations (super admin)
  app.get('/account-invitations', { preHandler: app.authenticate }, async (request) => {
    const db = await getDb();
    await requireSuperAdmin(db, request.user.sub);
    const rows = await db
      .select()
      .from(accountInvitations)
      .where(and(isNull(accountInvitations.acceptedAt), isNull(accountInvitations.revokedAt)))
      .orderBy(desc(accountInvitations.createdAt));
    return { invitations: rows.map(serializeAccountInvitation) };
  });

  app.post('/account-invitations', { preHandler: app.authenticate }, async (request, reply) => {
    const body = inviteSchema.parse(request.body ?? {});
    const db = await getDb();
    await requireSuperAdmin(db, request.user.sub);
    const email = body.email;

    const [existing] = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1);
    if (existing) {
      if (isSuperAdminRole(existing.role)) {
        conflict('Email ini sudah terdaftar sebagai super admin.');
      }
      if (existing.role === 'owner') {
        conflict('Email ini sudah terdaftar sebagai pemilik kompetisi.');
      }
    }

    const now = new Date();
    // Only the freshest link for an email should work.
    await db
      .update(accountInvitations)
      .set({ revokedAt: now })
      .where(
        and(
          eq(accountInvitations.email, email),
          isNull(accountInvitations.acceptedAt),
          isNull(accountInvitations.revokedAt),
        ),
      );

    const token = newInvitationToken();
    const [created] = await db
      .insert(accountInvitations)
      .values({
        id: newId(),
        email,
        tokenHash: hashToken(token),
        createdBy: request.user.sub,
        expiresAt: new Date(now.getTime() + INVITATION_TTL_MS),
        createdAt: now,
      })
      .returning();
    reply.code(201);
    return {
      invitation: serializeAccountInvitation(created),
      token,
      path: invitationUrl(token),
    };
  });

  app.post(
    '/account-invitations/:invitationId/revoke',
    { preHandler: app.authenticate },
    async (request) => {
      const { invitationId } = request.params as { invitationId: string };
      const db = await getDb();
      await requireSuperAdmin(db, request.user.sub);
      const [invitation] = await db
        .select()
        .from(accountInvitations)
        .where(eq(accountInvitations.id, invitationId))
        .limit(1);
      if (!invitation) notFound('Undangan tidak ditemukan.');
      if (invitation.acceptedAt) conflict('Undangan sudah diterima dan tidak dapat dicabut.');
      if (!invitation.revokedAt) {
        await db
          .update(accountInvitations)
          .set({ revokedAt: new Date() })
          .where(eq(accountInvitations.id, invitationId));
      }
      return { ok: true };
    },
  );

  app.post(
    '/account-invitations/:invitationId/regenerate',
    { preHandler: app.authenticate },
    async (request) => {
      const { invitationId } = request.params as { invitationId: string };
      const db = await getDb();
      await requireSuperAdmin(db, request.user.sub);
      const [invitation] = await db
        .select()
        .from(accountInvitations)
        .where(eq(accountInvitations.id, invitationId))
        .limit(1);
      if (!invitation) notFound('Undangan tidak ditemukan.');
      if (invitation.acceptedAt) conflict('Undangan sudah diterima dan tidak dapat diperbarui.');
      if (invitation.revokedAt) {
        conflict('Undangan sudah dicabut. Buat undangan baru untuk email ini.');
      }
      const token = newInvitationToken();
      const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
      const [updated] = await db
        .update(accountInvitations)
        .set({ tokenHash: hashToken(token), expiresAt })
        .where(eq(accountInvitations.id, invitationId))
        .returning();
      return {
        invitation: serializeAccountInvitation(updated),
        token,
        path: invitationUrl(token),
      };
    },
  );

  // ------------------------------------------------- public invitation flow
  app.get('/invitations/:token', async (request) => {
    const { token } = request.params as { token: string };
    const db = await getDb();
    const resolved = await resolveInvitationByToken(db, token);
    const email = resolved.invitation.email.trim().toLowerCase();
    const [account] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1);
    const common = {
      email,
      role: resolved.kind === 'owner' ? 'owner' : resolved.invitation.role,
      expiresAt: resolved.invitation.expiresAt,
      existingAccount: Boolean(account),
    };
    if (resolved.kind === 'owner') {
      return { invitation: { kind: 'owner' as const, ...common } };
    }
    return {
      invitation: {
        kind: 'competition' as const,
        competitionId: resolved.competition.id,
        competitionName: resolved.competition.name,
        competitionSlug: resolved.competition.slug,
        competitionVenue: resolved.competition.venue,
        competitionCity: resolved.competition.city,
        competitionStatus: resolved.competition.status,
        ...common,
      },
    };
  });

  app.post('/invitations/:token/accept', async (request, reply) => {
    const { token } = request.params as { token: string };
    const body = acceptSchema.parse(request.body ?? {});
    const db = await getDb();
    const resolved = await resolveInvitationByToken(db, token);
    const invitation = resolved.invitation;
    const email = invitation.email.trim().toLowerCase();
    const goneMessage =
      resolved.kind === 'owner'
        ? 'Undangan ini sudah tidak berlaku. Minta tautan baru dari super admin.'
        : 'Undangan ini sudah tidak berlaku. Minta tautan baru dari pemilik kompetisi.';

    // Who is currently signed in, if anyone?
    let sessionUserId: string | null = null;
    try {
      await request.jwtVerify();
      sessionUserId = request.user.sub;
    } catch {
      sessionUserId = null;
    }

    let user: typeof users.$inferSelect | null = null;
    if (sessionUserId) {
      const [current] = await db.select().from(users).where(eq(users.id, sessionUserId)).limit(1);
      if (current) {
        if (current.email.trim().toLowerCase() !== email) {
          throw new ApiError(
            409,
            'Anda sedang masuk dengan akun lain. Keluar terlebih dahulu untuk menerima undangan ini.',
            'account_mismatch',
          );
        }
        user = current;
      }
    }

    if (!user) {
      const [existing] = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1);

      if (existing) {
        if (!body.password) {
          throw new ApiError(
            400,
            'Email ini sudah terdaftar. Masukkan password akun Anda untuk masuk dan bergabung.',
            'login_required',
          );
        }
        if (!bcrypt.compareSync(body.password, existing.passwordHash)) {
          throw new ApiError(401, 'Password salah. Periksa kembali password akun Anda.', 'invalid_password');
        }
        user = existing;
      } else {
        const parsed = newAccountSchema.safeParse(body);
        if (!parsed.success) {
          throw new ApiError(
            400,
            parsed.error.issues[0]?.message ?? 'Lengkapi nama dan password terlebih dahulu.',
            'validation_error',
          );
        }
        const userId = newId();
        const passwordHash = bcrypt.hashSync(parsed.data.password, 10);
        let created: typeof users.$inferSelect | null = null;
        try {
          created = await db.transaction(async (tx) => {
            const claimed = await claimResolvedInvitation(tx, resolved);
            if (!claimed) {
              throw new ApiError(410, goneMessage, 'invitation_unavailable');
            }
            const [inserted] = await tx
              .insert(users)
              .values({
                id: userId,
                name: parsed.data.name,
                email,
                passwordHash,
                // Account invitations create Owners; competition invitations
                // create regular Admin accounts.
                role: resolved.kind === 'owner' ? 'owner' : 'user',
              })
              .returning();
            if (resolved.kind === 'competition') {
              await tx.insert(competitionMembers).values({
                competitionId: resolved.invitation.competitionId,
                userId,
                role: 'admin',
              });
            }
            await markInvitationAccepted(tx, resolved, userId);
            await revokeOtherInvitations(tx, resolved, email);
            return inserted;
          });
        } catch (error) {
          if (error instanceof ApiError) throw error;
          if (isUniqueViolation(error)) {
            throw new ApiError(
              409,
              'Akun dengan email ini sudah terdaftar. Muat ulang halaman lalu masuk untuk menerima undangan.',
              'account_exists',
            );
          }
          throw error;
        }
        if (!created) {
          throw new ApiError(500, 'Gagal membuat akun.');
        }
        const loginToken = issueSession(app, reply, created);
        if (resolved.kind === 'owner') {
          return { kind: 'owner' as const, token: loginToken, user: publicUser(created) };
        }
        return {
          kind: 'competition' as const,
          token: loginToken,
          user: publicUser(created),
          competition: resolved.competition,
          joined: true,
        };
      }
    }

    const userId = user.id;
    let joined = false;
    let updatedUser = user;
    await db.transaction(async (tx) => {
      const claimed = await claimResolvedInvitation(tx, resolved);
      if (!claimed) {
        throw new ApiError(410, goneMessage, 'invitation_unavailable');
      }
      if (resolved.kind === 'competition') {
        const inserted = await tx
          .insert(competitionMembers)
          .values({ competitionId: resolved.invitation.competitionId, userId, role: 'admin' })
          .onConflictDoNothing()
          .returning({ userId: competitionMembers.userId });
        joined = inserted.length > 0;
      } else if (!isSuperAdminRole(user.role) && user.role !== 'owner') {
        const [promoted] = await tx
          .update(users)
          .set({ role: 'owner' })
          .where(eq(users.id, userId))
          .returning();
        if (promoted) updatedUser = promoted;
      }
      await markInvitationAccepted(tx, resolved, userId);
      await revokeOtherInvitations(tx, resolved, email);
    });

    const loginToken = issueSession(app, reply, updatedUser);
    if (resolved.kind === 'owner') {
      return { kind: 'owner' as const, token: loginToken, user: publicUser(updatedUser) };
    }
    return {
      kind: 'competition' as const,
      token: loginToken,
      user: publicUser(updatedUser),
      competition: resolved.competition,
      joined,
    };
  });
}
