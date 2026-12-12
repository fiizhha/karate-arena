import type { IncomingMessage, ServerResponse } from 'node:http';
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
