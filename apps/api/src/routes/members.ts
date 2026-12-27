import bcrypt from 'bcryptjs';
import { and, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { issueSession, publicUser } from '../auth';
import { getDb, type Db } from '../db';
import {
  competitionInvitations,
  competitionMembers,
  competitions,
  users,
  type CompetitionInvitationRow,
} from '../db/schema';
import { requireCompetitionAccess } from '../lib/access';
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

function serializeInvitation(row: CompetitionInvitationRow) {
  const expiresAt = row.expiresAt instanceof Date ? row.expiresAt : new Date(row.expiresAt);
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    expiresAt,
    createdAt: row.createdAt,
    expired: expiresAt.getTime() <= Date.now(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; cause?: { code?: string } } | null;
  return candidate?.code === '23505' || candidate?.cause?.code === '23505';
}

async function loadInvitationByToken(db: Db, token: string) {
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
  if (!row) {
    throw new ApiError(404, 'Undangan tidak ditemukan. Periksa kembali tautan yang Anda terima.', 'invitation_not_found');
  }
  const invitation = row.invitation;
  if (invitation.revokedAt) {
    throw new ApiError(410, 'Undangan ini sudah dicabut oleh pemilik kompetisi.', 'invitation_revoked');
  }
  if (invitation.acceptedAt) {
    throw new ApiError(410, 'Undangan ini sudah pernah digunakan.', 'invitation_accepted');
  }
  const expiresAt = invitation.expiresAt instanceof Date ? invitation.expiresAt : new Date(invitation.expiresAt);
  if (expiresAt.getTime() <= Date.now()) {
    throw new ApiError(
      410,
      'Undangan ini sudah kedaluwarsa. Minta pemilik kompetisi membuat tautan baru.',
      'invitation_expired',
    );
  }
  return { ...row, invitation };
}

/** Atomically consume an invitation; false when another request got there first. */
async function claimInvitation(db: Db, invitationId: string): Promise<boolean> {
  const claimed = await db
    .update(competitionInvitations)
    .set({ acceptedAt: new Date() })
    .where(
      and(
        eq(competitionInvitations.id, invitationId),
        isNull(competitionInvitations.acceptedAt),
        isNull(competitionInvitations.revokedAt),
        gt(competitionInvitations.expiresAt, new Date()),
      ),
    )
    .returning({ id: competitionInvitations.id });
  return claimed.length > 0;
}

async function revokeOtherInvitations(
  db: Db,
  competitionId: string,
  email: string,
  keepId: string,
): Promise<void> {
  await db
    .update(competitionInvitations)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(competitionInvitations.competitionId, competitionId),
        eq(competitionInvitations.email, email),
        isNull(competitionInvitations.acceptedAt),
        isNull(competitionInvitations.revokedAt),
        ne(competitionInvitations.id, keepId),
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

  // ------------------------------------------------- public invitation flow
  app.get('/invitations/:token', async (request) => {
    const { token } = request.params as { token: string };
    const db = await getDb();
    const row = await loadInvitationByToken(db, token);
    const email = row.invitation.email.trim().toLowerCase();
    const [account] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1);
    return {
      invitation: {
        competitionId: row.competitionId,
        competitionName: row.competitionName,
        competitionSlug: row.competitionSlug,
        competitionVenue: row.competitionVenue,
        competitionCity: row.competitionCity,
        competitionStatus: row.competitionStatus,
        email,
        role: row.invitation.role,
        expiresAt: row.invitation.expiresAt,
        existingAccount: Boolean(account),
      },
    };
  });

  app.post('/invitations/:token/accept', async (request, reply) => {
    const { token } = request.params as { token: string };
    const body = acceptSchema.parse(request.body ?? {});
    const db = await getDb();
    const row = await loadInvitationByToken(db, token);
    const invitation = row.invitation;
    const email = invitation.email.trim().toLowerCase();
    const competition = {
      id: row.competitionId,
      slug: row.competitionSlug,
      name: row.competitionName,
    };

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
            const claimed = await claimInvitation(tx, invitation.id);
            if (!claimed) {
              throw new ApiError(
                410,
                'Undangan ini sudah tidak berlaku. Minta tautan baru dari pemilik kompetisi.',
                'invitation_unavailable',
              );
            }
            const [inserted] = await tx
              .insert(users)
              .values({
                id: userId,
                name: parsed.data.name,
                email,
                passwordHash,
                role: 'user',
              })
              .returning();
            await tx.insert(competitionMembers).values({
              competitionId: invitation.competitionId,
              userId,
              role: 'admin',
            });
            await tx
              .update(competitionInvitations)
              .set({ acceptedBy: userId })
              .where(eq(competitionInvitations.id, invitation.id));
            await revokeOtherInvitations(tx, invitation.competitionId, email, invitation.id);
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
        return { token: loginToken, user: publicUser(created), competition, joined: true };
      }
    }

    const userId = user.id;
    let joined = false;
    await db.transaction(async (tx) => {
      const claimed = await claimInvitation(tx, invitation.id);
      if (!claimed) {
        throw new ApiError(
          410,
          'Undangan ini sudah tidak berlaku. Minta tautan baru dari pemilik kompetisi.',
          'invitation_unavailable',
        );
      }
      const inserted = await tx
        .insert(competitionMembers)
        .values({ competitionId: invitation.competitionId, userId, role: 'admin' })
        .onConflictDoNothing()
        .returning({ userId: competitionMembers.userId });
      joined = inserted.length > 0;
      await tx
        .update(competitionInvitations)
        .set({ acceptedBy: userId })
        .where(eq(competitionInvitations.id, invitation.id));
      await revokeOtherInvitations(tx, invitation.competitionId, email, invitation.id);
    });

    const loginToken = issueSession(app, reply, user);
    return { token: loginToken, user: publicUser(user), competition, joined };
  });
}
