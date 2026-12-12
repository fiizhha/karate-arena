import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getDb } from '../db';
import { users } from '../db/schema';
import { env } from '../env';
import { badRequest, unauthorized } from '../lib/http';

const loginSchema = z.object({
  email: z.string().email('Email tidak valid.'),
  password: z.string().min(1, 'Password wajib diisi.'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z
    .string()
    .min(6, 'Password baru minimal 6 karakter.')
    .max(72, 'Password baru maksimal 72 karakter.'),
});

function publicUser(user: typeof users.$inferSelect) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/auth/login', async (request, reply) => {
    const body = loginSchema.parse(request.body);
    const db = await getDb();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, body.email.toLowerCase()))
      .limit(1);
    if (!user || !bcrypt.compareSync(body.password, user.passwordHash)) {
      unauthorized('Email atau password salah.');
    }
    const token = app.jwt.sign(
      { sub: user.id, email: user.email, name: user.name, role: user.role as 'admin' | 'operator' },
      { expiresIn: '7d' },
    );
    reply.setCookie('tatami_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.isProduction,
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return { token, user: publicUser(user) };
  });

  app.post('/auth/logout', async (_request, reply) => {
    reply.clearCookie('tatami_token', { path: '/' });
    return { ok: true };
  });

  app.get('/auth/me', { preHandler: app.authenticate }, async (request) => {
    const db = await getDb();
    const [user] = await db.select().from(users).where(eq(users.id, request.user.sub)).limit(1);
    if (!user) unauthorized();
    return { user: publicUser(user) };
  });

  app.post('/auth/password', { preHandler: app.authenticate }, async (request) => {
    const body = changePasswordSchema.parse(request.body);
    const db = await getDb();
    const [user] = await db.select().from(users).where(eq(users.id, request.user.sub)).limit(1);
    if (!user) unauthorized();
    if (!bcrypt.compareSync(body.currentPassword, user.passwordHash)) {
      // A wrong current password is a validation error, not an expired session:
      // returning 401 here would make the web client clear a still-valid login.
      badRequest('Password saat ini salah.', 'invalid_password');
    }
    if (bcrypt.compareSync(body.newPassword, user.passwordHash)) {
      badRequest('Password baru harus berbeda dari password saat ini.', 'password_unchanged');
    }
    await db
      .update(users)
      .set({ passwordHash: bcrypt.hashSync(body.newPassword, 10) })
      .where(eq(users.id, user.id));
    return { ok: true };
  });
}
