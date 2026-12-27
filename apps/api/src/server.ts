import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import Fastify from 'fastify';
import { Server as SocketServer } from 'socket.io';
import { ZodError } from 'zod';
import { registerAuthGuards } from './auth';
import { closeDb, ensureSchema, getDb } from './db';
import { seedAll } from './db/seed';
import { env } from './env';
import { normalizeByeBlueSides, normalizeByeBottomOrder } from './lib/bracket-normalize';
import { ApiError } from './lib/http';
import { setRealtime } from './realtime';
import { athleteRoutes } from './routes/athletes';
import { authRoutes } from './routes/auth';
import { competitionRoutes } from './routes/competitions';
import { deviceRoutes } from './routes/devices';
import { drawRoutes } from './routes/draws';
import { exportRoutes } from './routes/export';
import { importRoutes } from './routes/imports';
import { matchRoutes } from './routes/matches';
import { memberRoutes } from './routes/members';
import { publicRoutes } from './routes/public';

export interface BuildServerOptions {
  /** Run startup migrations, seeding and bracket normalisation (default true). */
  bootstrap?: boolean;
  /** Open the Socket.IO server (default follows ENABLE_SOCKET_IO). */
  socketIo?: boolean;
}

export async function buildServer(options: BuildServerOptions = {}) {
  const bootstrap = options.bootstrap ?? true;
  // Vercel rejects request bodies above ~4.5 MB before they reach the function,
  // so keep multipart uploads comfortably below that limit when deployed there.
  const bodyLimit = (env.isServerless ? 4 : 10) * 1024 * 1024;
  const app = Fastify({
    logger: {
      level: env.isProduction ? 'info' : 'warn',
    },
    bodyLimit,
    trustProxy: true,
  });

  const allowedOrigins = env.isProduction
    ? [env.webOrigin, env.publicUrl, 'null', 'file://']
    : true;

  await app.register(cors, {
    origin: allowedOrigins,
    credentials: true,
  });
  await app.register(cookie);
  await app.register(jwt, {
    secret: env.jwtSecret,
    cookie: { cookieName: 'tatami_token', signed: false },
  });
  await app.register(multipart, {
    limits: { fileSize: bodyLimit, files: 1 },
  });

  registerAuthGuards(app);

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      return reply.code(error.statusCode).send({ error: error.message, code: error.code });
    }
    if (error instanceof ZodError) {
      const issue = error.issues[0];
      return reply.code(400).send({
        error: issue?.message ?? 'Data tidak valid.',
        code: 'validation_error',
        issues: error.issues,
      });
    }
    const statusCode = (error as { statusCode?: number }).statusCode;
    if (statusCode && statusCode < 500) {
      const message = error instanceof Error ? error.message : 'Permintaan tidak valid.';
      return reply.code(statusCode).send({ error: message, code: 'request_error' });
    }
    request.log.error(error);
    return reply.code(500).send({ error: 'Terjadi kesalahan pada server.' });
  });

  app.get('/api/health', async () => {
    const db = await getDb();
    await db.execute('select 1');
    return {
      ok: true,
      service: 'tatami-arena-api',
      mode: env.databaseUrl ? 'postgres' : 'pglite',
      time: new Date().toISOString(),
    };
  });

  await app.register(
    async (api) => {
      await api.register(authRoutes);
      await api.register(competitionRoutes);
      await api.register(memberRoutes);
      await api.register(athleteRoutes);
      await api.register(importRoutes);
      await api.register(drawRoutes);
      await api.register(matchRoutes);
      await api.register(deviceRoutes);
      await api.register(publicRoutes);
      await api.register(exportRoutes);
    },
    { prefix: '/api' },
  );

  const io = (options.socketIo ?? env.enableSocketIo)
    ? new SocketServer(app.server, {
        path: '/socket.io',
        cors: {
          origin: allowedOrigins,
          credentials: true,
        },
      })
    : null;
  if (io) {
    setRealtime(io);

    io.on('connection', (socket) => {
      socket.on('join', (room: unknown) => {
        if (typeof room !== 'string') return;
        if (/^(public|comp:[\w-]+|event:[\w-]+|device:[\w-]+)$/.test(room)) {
          socket.join(room);
        }
      });
      socket.on('leave', (room: unknown) => {
        if (typeof room === 'string') socket.leave(room);
      });
    });
  }

  if (bootstrap) {
    if (env.autoMigrate) await ensureSchema();
    if (env.autoSeed) await seedAll();
    try {
      const db = await getDb();
      const normalized = await normalizeByeBlueSides(db);
      const reordered = await normalizeByeBottomOrder(db);
      if (normalized.draws > 0 || reordered.draws > 0) {
        app.log.info(
          { normalized, reordered },
          'Posisi bye pada bagan lama sudah dinormalkan ke sabuk biru dan babak bawah',
        );
      }
    } catch (error) {
      // Never block API startup (or a serverless cold start) when the schema is
      // not ready yet or the database is unreachable; the fix runs next start.
      app.log.warn(error, 'Gagal menormalkan posisi bye pada bagan lama');
    }
  }

  app.addHook('onClose', async () => {
    io?.close();
    await closeDb();
  });

  return { app, io };
}
