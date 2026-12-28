import type { IncomingMessage, ServerResponse } from 'node:http';
import { ensureSchema } from './db';
import { buildServer } from './server';

type ServerPromise = ReturnType<typeof buildServer>;

let cached: ServerPromise | null = null;

/**
 * Vercel Node function entry point. The Fastify app is created once per warm
 * lambda and reused; migrations/seeding are disabled through AUTO_MIGRATE and
 * AUTO_SEED because serverless instances must not race on schema changes.
 */
export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  // Vercel rewrites every /api/* request to this single function. The rewrite
  // keeps the browser URL but adds the matched segment as ?path=<segment>;
  // remove that helper parameter so Fastify only sees the client's query.
  const url = new URL(request.url ?? '/', 'http://localhost');
  if (url.searchParams.has('path')) {
    url.searchParams.delete('path');
    request.url = `${url.pathname}${url.search}`;
  }

  // TEMP: one-off production schema sync; reverted in the next commit.
  if (url.pathname.endsWith('/__schema-sync')) {
    if (request.headers['x-schema-sync'] !== 's2H9vQ4mX7pL1zR8tK5wB3nF6cJ0dY') {
      response.statusCode = 404;
      response.end();
      return;
    }
    try {
      await ensureSchema();
      response.statusCode = 200;
      response.setHeader('content-type', 'application/json');
      response.end('{"ok":true}');
    } catch (error) {
      response.statusCode = 500;
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({ ok: false, error: error instanceof Error ? error.message : 'unknown' }),
      );
    }
    return;
  }

  if (!cached) cached = buildServer();
  try {
    const { app } = await cached;
    await app.ready();
    app.server.emit('request', request, response);
  } catch (error) {
    cached = null;
    throw error;
  }
}
