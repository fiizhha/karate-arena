import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: {
      sub: string;
      email: string;
      name: string;
      role: 'admin' | 'operator';
    };
    user: {
      sub: string;
      email: string;
      name: string;
      role: 'admin' | 'operator';
    };
  }
}

export function registerAuthGuards(app: FastifyInstance): void {
  app.decorate('authenticate', async function authenticate(request: FastifyRequest, reply: FastifyReply) {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: 'Sesi tidak valid. Silakan login kembali.', code: 'unauthorized' });
    }
  });

  app.decorate('requireAdmin', async function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: 'Sesi tidak valid. Silakan login kembali.', code: 'unauthorized' });
    }
    if (request.user.role !== 'admin') {
      return reply.code(403).send({ error: 'Hanya admin yang dapat melakukan aksi ini.', code: 'forbidden' });
    }
  });
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
    requireAdmin: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
  }
}
