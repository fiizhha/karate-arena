import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { env } from './env';
import { isSuperAdminRole } from './lib/access';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: {
      sub: string;
      email: string;
      name: string;
      role: string;
    };
    user: {
      sub: string;
      email: string;
      name: string;
      role: string;
    };
  }
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

/** Shape returned to the web client for the signed-in account. */
export function publicUser(user: SessionUser) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isSuperAdmin: isSuperAdminRole(user.role),
  };
}

/** Sign a 7-day session JWT and attach it as the httpOnly cookie. */
export function issueSession(
  app: FastifyInstance,
  reply: FastifyReply,
  user: SessionUser,
): string {
  const token = app.jwt.sign(
    { sub: user.id, email: user.email, name: user.name, role: user.role },
    { expiresIn: '7d' },
  );
  reply.setCookie('tatami_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
  return token;
}

export function registerAuthGuards(app: FastifyInstance): void {
  app.decorate('authenticate', async function authenticate(request: FastifyRequest, reply: FastifyReply) {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: 'Sesi tidak valid. Silakan login kembali.', code: 'unauthorized' });
    }
  });
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
  }
}
